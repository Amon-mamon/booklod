import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookRecord } from "../../../features/shared/types";
import { addBookOp, deleteBookOp, mutateLibrary, replaceBookOp, replaceLibrary } from "../services/library";
import { backfillImages, sweepUnusedImages, SWEEP_GRACE_MS } from "../services/image-maintenance";
import { MAX_UPLOADS_PER_REQUEST, ownStoragePath, purgeUser, referencedPath, uploadDataUrl } from "../services/storage";
import { avatarUrl } from "../services/afterword";
import { deleteUser } from "../services/admin";
import { parseImageBackfillQuery } from "../validation";

const ORIGIN = "https://example.supabase.co";
const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER = "1f8fad5b-d9cb-469f-a165-70867728950e";
const PREMIUM = { id: "premium", bookLimit: 100, readOnly: false };

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64")}`;
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]).toString("base64")}`;
const WEBP_BYTES = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]);
const WEBP = `data:image/webp;base64,${WEBP_BYTES.toString("base64")}`;
const SVG = `data:image/png;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const coverPath = (owner: string, n: number) => `${owner}/${uuid(n)}.jpg`;
const coverUrl = (owner: string, n: number) => `${ORIGIN}/storage/v1/object/public/book-covers/${coverPath(owner, n)}`;
const photoUrl = (owner: string, n: number) => `${ORIGIN}/storage/v1/object/public/profile-photos/${owner}/${uuid(n)}.jpg`;

interface Fake {
  library: { books: BookRecord[]; revision: number };
  profilePhoto: string | null;
  plan: unknown;
  /** "bucket/path" -> created time (ms) */
  objects: Map<string, number>;
  removed: string[];
  uploads: { bucket: string; path: string; contentType: string; cacheControl: string }[];
  /** Results to return from save_library_snapshot before falling back to the real check. */
  saveOverrides: Array<"stale" | "error">;
  refs: { bucket: string; owner_id: string; url: string }[];
  refsError: boolean;
  listError: boolean;
  /** Server-side page cap of list(), below the requested limit. */
  listCap: number;
  candidates: string[];
  rpcCalls: string[];
}

function fakeDb(fake: Fake): SupabaseClient {
  const storageFrom = (bucket: string) => ({
    upload: async (path: string, _bytes: Buffer, options: { contentType: string; cacheControl: string }) => {
      fake.uploads.push({ bucket, path, contentType: options.contentType, cacheControl: options.cacheControl });
      fake.objects.set(`${bucket}/${path}`, Date.now());
      return { data: { path }, error: null };
    },
    remove: async (paths: string[]) => {
      for (const path of paths) {
        fake.removed.push(`${bucket}/${path}`);
        fake.objects.delete(`${bucket}/${path}`);
      }
      return { data: [], error: null };
    },
    list: async (prefix: string, options: { limit: number; offset: number }) => {
      if (fake.listError) return { data: null, error: { message: "down" } };
      const entries = new Map<string, { name: string; id: string | null; created_at?: string }>();
      for (const [key, created] of fake.objects) {
        if (!key.startsWith(`${bucket}/`)) continue;
        const path = key.slice(bucket.length + 1);
        const rest = prefix ? (path.startsWith(`${prefix}/`) ? path.slice(prefix.length + 1) : null) : path;
        if (rest === null) continue;
        const [first, ...more] = rest.split("/");
        entries.set(
          first,
          more.length > 0 ? { name: first, id: null } : { name: first, id: "x", created_at: new Date(created).toISOString() },
        );
      }
      const sorted = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
      const cap = Math.min(options.limit, fake.listCap);
      return { data: sorted.slice(options.offset, options.offset + cap), error: null };
    },
  });

  return {
    storage: { from: storageFrom },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === "libraries"
              ? { data: structuredClone(fake.library), error: null }
              : { data: { photo: fake.profilePhoto }, error: null },
        }),
      }),
    }),
    rpc: (name: string, args: Record<string, unknown>) => {
      fake.rpcCalls.push(name);
      return (async () => {
        if (name === "storage_image_refs") {
          return fake.refsError
            ? { data: null, error: { message: "down" } }
            : { data: fake.refs.map((r) => [r.bucket, r.owner_id, r.url]), error: null };
        }
        if (name === "plan_for_user") return { data: fake.plan, error: null };
        if (name === "image_backfill_candidates") {
          const after = args.p_after as string | null;
          const pending = fake.candidates.filter((id) => !after || id > after);
          return { data: { users: pending.slice(0, args.p_limit as number), remaining: pending.length }, error: null };
        }
        if (name === "replace_profile_photo") {
          if (fake.profilePhoto !== args.p_old) return { data: false, error: null };
          fake.profilePhoto = args.p_new as string;
          return { data: true, error: null };
        }
        if (name === "save_library_snapshot") {
          const override = fake.saveOverrides.shift();
          if (override === "error") return { data: null, error: { message: "timeout" } };
          if (override === "stale" || args.p_expected_revision !== fake.library.revision) return { data: null, error: null };
          fake.library = { books: args.p_books as BookRecord[], revision: fake.library.revision + 1 };
          return { data: fake.library.revision, error: null };
        }
        return { data: null, error: { code: "42883", message: "no such function" } };
      })();
    },
    auth: {
      admin: {
        deleteUser: vi.fn(async () => {
          fake.rpcCalls.push("auth.deleteUser");
          return { error: null };
        }),
      },
    },
  } as unknown as SupabaseClient;
}

function newFake(books: BookRecord[] = [], objects: string[] = []): Fake {
  return {
    library: { books, revision: 1 },
    profilePhoto: null,
    plan: PREMIUM,
    objects: new Map(objects.map((key) => [key, Date.now() - 2 * SWEEP_GRACE_MS])),
    removed: [],
    uploads: [],
    saveOverrides: [],
    refs: [],
    refsError: false,
    listError: false,
    listCap: 1000,
    candidates: [],
    rpcCalls: [],
  };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", ORIGIN);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("ownStoragePath", () => {
  it("accepts only this project's public URL, in the right bucket, in the user's own folder", () => {
    expect(ownStoragePath(coverUrl(USER, 1), "book-covers", USER)).toBe(coverPath(USER, 1));
    expect(ownStoragePath(coverUrl(OTHER, 1), "book-covers", USER)).toBeNull();
    expect(ownStoragePath(coverUrl(USER, 1), "profile-photos", USER)).toBeNull();
    expect(ownStoragePath(photoUrl(USER, 1), "book-covers", USER)).toBeNull();
    expect(ownStoragePath(coverUrl(USER, 1).replace(ORIGIN, "https://evil.example.com"), "book-covers", USER)).toBeNull();
    expect(ownStoragePath(`${coverUrl(USER, 1)}?x=1`, "book-covers", USER)).toBeNull();
    // Traversal, nested folders, made-up names, empty user.
    expect(ownStoragePath(`${ORIGIN}/storage/v1/object/public/book-covers/${USER}/../${OTHER}/${uuid(1)}.jpg`, "book-covers", USER)).toBeNull();
    expect(ownStoragePath(`${ORIGIN}/storage/v1/object/public/book-covers/${USER}/a/${uuid(1)}.jpg`, "book-covers", USER)).toBeNull();
    expect(ownStoragePath(`${ORIGIN}/storage/v1/object/public/book-covers/${USER}/cover.svg`, "book-covers", USER)).toBeNull();
    expect(ownStoragePath(coverUrl(USER, 1), "book-covers", "")).toBeNull();
    expect(ownStoragePath("https://covers.openlibrary.org/b/id/1-L.jpg", "book-covers", USER)).toBeNull();
    expect(ownStoragePath(PNG, "book-covers", USER)).toBeNull();
  });

  it("referencedPath is host-agnostic (only used to keep files)", () => {
    expect(referencedPath(coverUrl(USER, 1).replace(ORIGIN, "https://cdn.example.com"), "book-covers")).toBe(coverPath(USER, 1));
    expect(referencedPath(PNG, "book-covers")).toBeNull();
  });
});

describe("uploadDataUrl", () => {
  it("uploads into the user's folder with the type taken from the bytes", async () => {
    const fake = newFake();
    const { url, path } = await uploadDataUrl(fakeDb(fake), "book-covers", USER, PNG.replace("image/png", "image/jpeg"));
    expect(path).toMatch(new RegExp(`^${USER}/[0-9a-f-]{36}\\.png$`));
    expect(url).toBe(`${ORIGIN}/storage/v1/object/public/book-covers/${path}`);
    expect(fake.uploads[0]).toMatchObject({ bucket: "book-covers", contentType: "image/png" });
  });

  it("caches covers for a year but photos only for an hour", async () => {
    const fake = newFake();
    await uploadDataUrl(fakeDb(fake), "book-covers", USER, PNG);
    await uploadDataUrl(fakeDb(fake), "profile-photos", USER, PNG);
    expect(fake.uploads.map((u) => u.cacheControl)).toEqual(["31536000", "3600"]);
  });

  it("rejects non-images and oversized images without uploading", async () => {
    const fake = newFake();
    await expect(uploadDataUrl(fakeDb(fake), "book-covers", USER, SVG)).rejects.toMatchObject({ code: "bad_request" });
    const big = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1024 * 1024)]).toString("base64")}`;
    await expect(uploadDataUrl(fakeDb(fake), "book-covers", USER, big)).rejects.toMatchObject({ code: "bad_request" });
    await expect(uploadDataUrl(fakeDb(fake), "book-covers", "", PNG)).rejects.toThrow();
    expect(fake.uploads).toHaveLength(0);
  });

  it("rejects WebP, declared or disguised, because the recap can't draw it", async () => {
    const fake = newFake();
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]).toString("base64");
    await expect(uploadDataUrl(fakeDb(fake), "book-covers", USER, `data:image/webp;base64,${webp}`)).rejects.toMatchObject({ code: "bad_request" });
    await expect(uploadDataUrl(fakeDb(fake), "book-covers", USER, `data:image/jpeg;base64,${webp}`)).rejects.toMatchObject({ code: "bad_request" });
    expect(fake.uploads).toHaveLength(0);
  });
});

describe("library cover lifecycle", () => {
  it("keeps saving an old WebP cover sent back unchanged, but refuses a new or changed one", async () => {
    const other = `data:image/webp;base64,${Buffer.concat([WEBP_BYTES, Buffer.from([1, 2, 3])]).toString("base64")}`;
    const disguised = `data:image/jpeg;base64,${Buffer.concat([WEBP_BYTES, Buffer.from([4])]).toString("base64")}`;
    const fake = newFake([{ id: "a", title: "A", coverUrl: WEBP }]);
    const db = fakeDb(fake);

    // Same book, same bytes: saved as it is, nothing uploaded (single book and full replace).
    await mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A2", coverUrl: WEBP }), [{ id: "a", title: "A2", coverUrl: WEBP }]);
    expect(fake.library.books[0]).toMatchObject({ title: "A2", coverUrl: WEBP });
    const replaced = await replaceLibrary(db, USER, [{ id: "a", title: "A3", coverUrl: WEBP }, { id: "b", title: "B" }], fake.library.revision);
    expect(replaced?.books[0].coverUrl).toBe(WEBP);
    expect(fake.uploads).toHaveLength(0);

    // A different WebP, the same WebP on another book, or one declared as JPEG: refused, nothing saved.
    const revision = fake.library.revision;
    const attempts = [
      () => mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: other }), [{ id: "a", title: "A", coverUrl: other }]),
      () => mutateLibrary(db, USER, replaceBookOp({ id: "b", title: "B", coverUrl: WEBP }), [{ id: "b", title: "B", coverUrl: WEBP }]),
      () => mutateLibrary(db, USER, addBookOp({ id: "c", title: "C", coverUrl: disguised }), [{ id: "c", title: "C", coverUrl: disguised }]),
      () => replaceLibrary(db, USER, [{ id: "a", title: "A", coverUrl: WEBP }, { id: "b", title: "B", coverUrl: WEBP }], revision),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "bad_request" });
    expect(fake.library.revision).toBe(revision);
    expect(fake.uploads).toHaveLength(0);
  });

  it("uploads a new cover once and saves only the Storage URL", async () => {
    const fake = newFake();
    const result = await mutateLibrary(fakeDb(fake), USER, addBookOp({ id: "a", title: "A", coverUrl: PNG }), [
      { id: "a", title: "A", coverUrl: PNG },
    ]);
    expect(fake.uploads).toHaveLength(1);
    expect(result.books[0].coverUrl).toBe(`${ORIGIN}/storage/v1/object/public/book-covers/${fake.uploads[0].path}`);
    expect(JSON.stringify(fake.library.books)).not.toContain("data:");
    expect(fake.removed).toEqual([]);
  });

  it("deletes a replaced cover, but keeps one another book still uses", async () => {
    const fake = newFake([
      { id: "a", title: "A", coverUrl: coverUrl(USER, 1) },
      { id: "b", title: "B", coverUrl: coverUrl(USER, 2) },
      { id: "c", title: "C", coverUrl: coverUrl(USER, 2) },
    ]);
    const db = fakeDb(fake);

    // Replace a's cover: 1 is no longer used anywhere.
    await mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: JPEG }), [{ id: "a", title: "A", coverUrl: JPEG }]);
    expect(fake.removed).toEqual([`book-covers/${coverPath(USER, 1)}`]);

    // Remove b's cover: 2 is still used by c.
    await mutateLibrary(db, USER, replaceBookOp({ id: "b", title: "B", coverUrl: "" }), [{ id: "b", title: "B", coverUrl: "" }]);
    expect(fake.removed).toHaveLength(1);

    // Delete c: now 2 is unused.
    await mutateLibrary(db, USER, deleteBookOp("c"));
    expect(fake.removed).toEqual([`book-covers/${coverPath(USER, 1)}`, `book-covers/${coverPath(USER, 2)}`]);
  });

  it("deletes the old cover when switching to an Open Library cover", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: coverUrl(USER, 1) }]);
    const ol = "https://covers.openlibrary.org/b/id/1-L.jpg";
    await mutateLibrary(fakeDb(fake), USER, replaceBookOp({ id: "a", title: "A", coverUrl: ol }), [{ id: "a", title: "A", coverUrl: ol }]);
    expect(fake.removed).toEqual([`book-covers/${coverPath(USER, 1)}`]);
  });

  it("diffs against the snapshot that was actually saved after a conflict", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: coverUrl(USER, 1) }]);
    const db = fakeDb(fake);
    // First attempt is stale; meanwhile another device gave book "b" cover 1 too.
    fake.saveOverrides = ["stale"];
    const original = fake.library;
    let loads = 0;
    const from = db.from.bind(db);
    (db as unknown as { from: typeof db.from }).from = ((table: string) => {
      if (table === "libraries" && loads++ === 1) {
        fake.library = { books: [...original.books, { id: "b", title: "B", coverUrl: coverUrl(USER, 1) }], revision: 2 };
      }
      return from(table);
    }) as typeof db.from;
    await mutateLibrary(db, USER, deleteBookOp("a"));
    expect(fake.library.books.map((b) => b.id)).toEqual(["b"]);
    expect(fake.removed).toEqual([]);
  });

  it("never deletes covers that aren't the user's own", async () => {
    const foreign = coverUrl(OTHER, 9);
    const fake = newFake([{ id: "a", title: "A", coverUrl: foreign }]); // e.g. saved before this check existed
    await mutateLibrary(fakeDb(fake), USER, deleteBookOp("a"));
    expect(fake.removed).toEqual([]);
  });

  it("rejects another user's Storage URL, a photo URL and unknown own URLs", async () => {
    const fake = newFake([{ id: "a", title: "A" }]);
    const db = fakeDb(fake);
    const save = (cover: string) =>
      mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: cover }), [{ id: "a", title: "A", coverUrl: cover }]);
    await expect(save(coverUrl(OTHER, 1))).rejects.toMatchObject({ code: "bad_request" });
    await expect(save(photoUrl(USER, 1))).rejects.toMatchObject({ code: "bad_request" });
    await expect(save(`${ORIGIN}/rest/v1/anything`)).rejects.toMatchObject({ code: "bad_request" });
    // Own folder, but not in the library (e.g. already deleted): a stale client.
    await expect(save(coverUrl(USER, 5))).rejects.toMatchObject({ code: "conflict" });
    expect(fake.library.revision).toBe(1);
    expect(fake.removed).toEqual([]);
  });

  it("removes fresh uploads when the save fails, and none before it commits", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: coverUrl(USER, 1) }]);
    fake.saveOverrides = ["stale", "stale", "stale"];
    const db = fakeDb(fake);
    await expect(
      mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: PNG }), [{ id: "a", title: "A", coverUrl: PNG }]),
    ).rejects.toMatchObject({ code: "conflict" });
    // Only the fresh upload; the cover the library still uses is untouched.
    expect(fake.removed).toEqual([`book-covers/${fake.uploads[0].path}`]);
  });

  it("keeps the old cover and removes the upload when the operation throws", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: coverUrl(USER, 1) }], [`book-covers/${coverPath(USER, 1)}`]);
    await expect(
      mutateLibrary(fakeDb(fake), USER, addBookOp({ id: "a", title: "Dup", coverUrl: PNG }), [{ id: "a", title: "Dup", coverUrl: PNG }]),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(fake.removed).toEqual([`book-covers/${fake.uploads[0].path}`]);
    expect(fake.objects.has(`book-covers/${coverPath(USER, 1)}`)).toBe(true);
  });

  it("keeps the upload when a failed save actually committed", async () => {
    const fake = newFake([{ id: "a", title: "A" }]);
    const db = fakeDb(fake);
    const rpc = db.rpc.bind(db);
    // The save goes through, but the response is lost.
    (db as unknown as { rpc: unknown }).rpc = (name: string, args: Record<string, unknown>) =>
      name === "save_library_snapshot"
        ? (rpc(name, args) as unknown as Promise<unknown>).then(() => ({ data: null, error: { message: "timeout" } }))
        : rpc(name, args);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: PNG }), [{ id: "a", title: "A", coverUrl: PNG }]),
    ).rejects.toMatchObject({ code: "internal_error" });
    expect(fake.removed).toEqual([]);
  });

  it("caps new uploads per request, before uploading anything", async () => {
    const fake = newFake();
    const many = Array.from({ length: MAX_UPLOADS_PER_REQUEST + 1 }, (_, i) => ({
      id: `b${i}`,
      title: "T",
      coverUrl: `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, i]).toString("base64")}`,
    }));
    await expect(replaceLibrary(fakeDb(fake), USER, many, 1)).rejects.toMatchObject({ code: "bad_request", message: /At most 20/ });
    expect(fake.uploads).toEqual([]);
    // The same image on many books is one upload.
    const same = many.map((b) => ({ ...b, coverUrl: PNG }));
    expect(await replaceLibrary(fakeDb(fake), USER, same, 1)).not.toBeNull();
    expect(fake.uploads).toHaveLength(1);
  });

  it("saves the canonical cover URL, never a /../ or backslash variant", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: coverUrl(USER, 1) }]);
    const db = fakeDb(fake);
    for (const variant of [
      `${ORIGIN}/storage/v1/object/x/../public/book-covers/${coverPath(USER, 1)}`,
      `${ORIGIN}/storage\\v1\\object\\public\\book-covers\\${USER}\\${uuid(1)}.jpg`,
      `https://EXAMPLE.supabase.co/storage/v1/object/public/book-covers/${coverPath(USER, 1)}`,
    ]) {
      const result = await mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: variant }), [
        { id: "a", title: "A", coverUrl: variant },
      ]);
      expect(result.books[0].coverUrl).toBe(coverUrl(USER, 1));
      expect(fake.library.books[0].coverUrl).toBe(coverUrl(USER, 1));
    }
    // A variant that resolves into another user's folder is still refused.
    const sneaky = `${ORIGIN}/storage/v1/object/public/book-covers/${USER}/../${OTHER}/${uuid(1)}.jpg`;
    await expect(
      mutateLibrary(db, USER, replaceBookOp({ id: "a", title: "A", coverUrl: sneaky }), [{ id: "a", title: "A", coverUrl: sneaky }]),
    ).rejects.toMatchObject({ code: "bad_request" });
    expect(fake.removed).toEqual([]);
  });

  it("does not upload anything in Read-Only Mode", async () => {
    const fake = newFake([{ id: "a", title: "A" }]);
    fake.plan = { ...PREMIUM, readOnly: true };
    await expect(
      mutateLibrary(fakeDb(fake), USER, addBookOp({ id: "b", title: "B", coverUrl: PNG }), [{ id: "b", title: "B", coverUrl: PNG }]),
    ).rejects.toMatchObject({ code: "read_only" });
    expect(fake.uploads).toEqual([]);
  });

  it("PUT /library: uploads, diffs the whole library, and refuses a stale revision before uploading", async () => {
    const fake = newFake([
      { id: "a", title: "A", coverUrl: coverUrl(USER, 1) },
      { id: "b", title: "B", coverUrl: coverUrl(USER, 2) },
    ]);
    const db = fakeDb(fake);
    expect(await replaceLibrary(db, USER, [{ id: "a", title: "A", coverUrl: PNG }], 0)).toBeNull();
    expect(fake.uploads).toEqual([]);

    const saved = await replaceLibrary(
      db,
      USER,
      [
        { id: "a", title: "A", coverUrl: coverUrl(USER, 1) },
        { id: "c", title: "C", coverUrl: PNG },
      ],
      1,
    );
    expect(saved?.revision).toBe(2);
    expect(saved?.books[1].coverUrl).toContain("/book-covers/");
    expect(fake.removed).toEqual([`book-covers/${coverPath(USER, 2)}`]);

    await expect(replaceLibrary(db, USER, [{ id: "x", title: "X", coverUrl: coverUrl(OTHER, 1) }], 2)).rejects.toMatchObject({
      code: "bad_request",
    });
  });
});

describe("account deletion", () => {
  it("purgeUser removes everything in the user's folder in both buckets, and nothing else", async () => {
    const fake = newFake([], [
      `book-covers/${coverPath(USER, 1)}`,
      `book-covers/${coverPath(USER, 2)}`,
      `profile-photos/${USER}/${uuid(3)}.jpg`,
      `book-covers/${coverPath(OTHER, 1)}`,
    ]);
    expect(await purgeUser(fakeDb(fake), USER)).toBe(3);
    expect([...fake.objects.keys()]).toEqual([`book-covers/${coverPath(OTHER, 1)}`]);
    expect(await purgeUser(fakeDb(fake), "")).toBe(0);
    expect(fake.objects.size).toBe(1);
  });

  it("admin deleteUser deletes the auth user first, then purges Storage", async () => {
    const fake = newFake([], [`book-covers/${coverPath(USER, 1)}`, `book-covers/${coverPath(OTHER, 1)}`]);
    const db = fakeDb(fake);
    const remove = vi.fn();
    const storageFrom = db.storage.from.bind(db.storage);
    (db.storage as unknown as { from: unknown }).from = (bucket: string) => {
      const api = storageFrom(bucket);
      return { ...api, remove: async (paths: string[]) => (remove(fake.rpcCalls.includes("auth.deleteUser")), api.remove(paths)) };
    };
    await deleteUser(db, OTHER, USER);
    expect(db.auth.admin.deleteUser).toHaveBeenCalledWith(USER);
    expect(remove).toHaveBeenCalledWith(true); // only after the auth user was gone
    expect([...fake.objects.keys()]).toEqual([`book-covers/${coverPath(OTHER, 1)}`]);
  });

  it("admin deleteUser keeps the images when deleting the auth user fails", async () => {
    const fake = newFake([], [`book-covers/${coverPath(USER, 1)}`]);
    const db = fakeDb(fake);
    (db.auth.admin.deleteUser as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ error: { message: "boom" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(deleteUser(db, OTHER, USER)).rejects.toMatchObject({ code: "internal_error" });
    expect(fake.objects.size).toBe(1);
  });

  it("still deletes the account when Storage is down", async () => {
    const fake = newFake([], [`book-covers/${coverPath(USER, 1)}`]);
    fake.listError = true;
    const db = fakeDb(fake);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await deleteUser(db, OTHER, USER);
    expect(db.auth.admin.deleteUser).toHaveBeenCalledWith(USER);
  });
});

describe("storage-cleanup sweeper", () => {
  it("deletes only unreferenced objects older than the grace period", async () => {
    const now = Date.now();
    const fake = newFake([], [
      `book-covers/${coverPath(USER, 1)}`, // referenced
      `book-covers/${coverPath(USER, 2)}`, // unused, old
      `book-covers/${coverPath(OTHER, 3)}`, // only "referenced" by USER: doesn't count
      `profile-photos/${USER}/${uuid(4)}.jpg`, // referenced
    ]);
    fake.objects.set(`book-covers/${coverPath(USER, 5)}`, now - 5 * 60_000); // unused, too new
    fake.refs = [
      { bucket: "book-covers", owner_id: USER, url: coverUrl(USER, 1) },
      { bucket: "book-covers", owner_id: USER, url: coverUrl(OTHER, 3) },
      { bucket: "profile-photos", owner_id: USER, url: photoUrl(USER, 4) },
    ];
    fake.listCap = 1; // Storage returning fewer entries than asked must not hide any
    const result = await sweepUnusedImages(fakeDb(fake), now);
    expect(result).toEqual({ objects: 5, referenced: 2, tooNew: 1, deleted: 2, remaining: 0 });
    expect(fake.removed.sort()).toEqual([`book-covers/${coverPath(OTHER, 3)}`, `book-covers/${coverPath(USER, 2)}`].sort());
  });

  it("deletes nothing when the references can't be loaded", async () => {
    const fake = newFake([], [`book-covers/${coverPath(USER, 2)}`]);
    fake.refsError = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(sweepUnusedImages(fakeDb(fake))).rejects.toMatchObject({ code: "internal_error" });
    expect(fake.removed).toEqual([]);
  });

  it("deletes nothing when Storage can't be listed", async () => {
    const fake = newFake([], [`book-covers/${coverPath(USER, 2)}`]);
    fake.listError = true;
    await expect(sweepUnusedImages(fakeDb(fake))).rejects.toMatchObject({ code: "upstream_error" });
    expect(fake.removed).toEqual([]);
  });
});

describe("image backfill", () => {
  it("converts covers through save_library_snapshot and the photo by compare-and-set", async () => {
    const fake = newFake([
      { id: "a", title: "A", coverUrl: PNG },
      { id: "b", title: "B", coverUrl: PNG },
      { id: "c", title: "C", coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" },
    ]);
    fake.profilePhoto = JPEG;
    fake.candidates = [USER];
    const result = await backfillImages(fakeDb(fake), null, 10);
    expect(result).toEqual({ users: 1, coversConverted: 2, photosConverted: 1, failed: 0, remaining: 0, nextCursor: null });
    expect(fake.rpcCalls).toContain("save_library_snapshot");
    expect(fake.uploads.filter((u) => u.bucket === "book-covers")).toHaveLength(1); // identical images: one object
    expect(fake.library.books[0].coverUrl).toBe(fake.library.books[1].coverUrl);
    expect(fake.profilePhoto).toContain("/profile-photos/");
    expect(fake.removed).toEqual([]);
  });

  it("skips Read-Only users and invalid images, and moves the cursor on", async () => {
    const fake = newFake([{ id: "a", title: "A", coverUrl: PNG }]);
    fake.plan = { ...PREMIUM, readOnly: true };
    fake.profilePhoto = SVG;
    fake.candidates = [OTHER, USER].sort();
    const first = await backfillImages(fakeDb(fake), null, 1);
    expect(first).toMatchObject({ users: 1, failed: 1, remaining: 1, nextCursor: fake.candidates[0] });
    expect(fake.uploads).toEqual([]);
    const second = await backfillImages(fakeDb(fake), first.nextCursor, 1);
    expect(second).toMatchObject({ users: 1, remaining: 0, nextCursor: null });
  });

  it("converts more covers than the per-request cap in several saves", async () => {
    const books = Array.from({ length: MAX_UPLOADS_PER_REQUEST * 2 + 1 }, (_, i) => ({
      id: `b${i}`,
      title: "T",
      coverUrl: `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, i]).toString("base64")}`,
    }));
    const fake = newFake(books);
    fake.candidates = [USER];
    const result = await backfillImages(fakeDb(fake), null, 1);
    expect(result).toMatchObject({ coversConverted: books.length, failed: 0 });
    expect(fake.rpcCalls.filter((c) => c === "save_library_snapshot")).toHaveLength(3);
    expect(JSON.stringify(fake.library.books)).not.toContain("data:");
  });

  it("stops starting new users when the time budget is used up", async () => {
    const fake = newFake();
    fake.candidates = [USER, OTHER].sort();
    const result = await backfillImages(fakeDb(fake), null, 10, -1);
    expect(result).toMatchObject({ users: 1, remaining: 1, nextCursor: fake.candidates[0] });
  });

  it("removes the uploaded photo when the user changed it meanwhile", async () => {
    const fake = newFake();
    fake.profilePhoto = JPEG;
    fake.candidates = [USER];
    const db = fakeDb(fake);
    const rpc = db.rpc.bind(db);
    (db as unknown as { rpc: unknown }).rpc = (name: string, args: Record<string, unknown>) => {
      if (name === "replace_profile_photo") fake.profilePhoto = "https://lh3.googleusercontent.com/a/x";
      return rpc(name, args);
    };
    const result = await backfillImages(db, null, 10);
    expect(result.photosConverted).toBe(0);
    expect(fake.profilePhoto).toBe("https://lh3.googleusercontent.com/a/x");
    expect(fake.removed).toEqual([`profile-photos/${fake.uploads[0].path}`]);
  });

  it("validates the batch query", () => {
    expect(parseImageBackfillQuery(new URLSearchParams())).toEqual({ after: null, limit: 2 });
    expect(parseImageBackfillQuery(new URLSearchParams({ after: USER.toUpperCase(), limit: "5" }))).toEqual({ after: USER, limit: 5 });
    expect(() => parseImageBackfillQuery(new URLSearchParams({ after: "x' or 1=1" }))).toThrow(/after/);
    expect(() => parseImageBackfillQuery(new URLSearchParams({ limit: "0" }))).toThrow(/limit/);
    expect(() => parseImageBackfillQuery(new URLSearchParams({ limit: "21" }))).toThrow(/limit/);
    expect(() => parseImageBackfillQuery(new URLSearchParams({ limit: "2.5" }))).toThrow(/limit/);
  });
});

describe("Afterword avatar URLs", () => {
  it("only shows allowed hosts and the author's own uploaded photo, canonicalised", () => {
    expect(avatarUrl(USER, photoUrl(USER, 1))).toBe(photoUrl(USER, 1));
    expect(avatarUrl(USER, `${ORIGIN}/storage/v1/object/x/../public/profile-photos/${USER}/${uuid(1)}.jpg`)).toBe(photoUrl(USER, 1));
    expect(avatarUrl(USER, "https://lh3.googleusercontent.com/a/x")).toBe("https://lh3.googleusercontent.com/a/x");
    expect(avatarUrl(USER, photoUrl(OTHER, 1))).toBe(""); // someone else's photo
    expect(avatarUrl(USER, coverUrl(USER, 1))).toBe(""); // a cover, not a photo
    expect(avatarUrl(USER, `${ORIGIN}/rest/v1/profiles`)).toBe("");
    expect(avatarUrl(USER, "https://tracker.example.com/pixel.gif")).toBe("");
    expect(avatarUrl(USER, "https://user:pw@lh3.googleusercontent.com/a")).toBe("");
    expect(avatarUrl(USER, "javascript:alert(1)")).toBe("");
    expect(avatarUrl(USER, PNG)).toMatch(new RegExp(`^/api/v1/afterword/avatars/${USER}\\?v=`));
  });
});
