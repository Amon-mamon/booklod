import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "0123456789abcdef0123456789abcdef";

const state = vi.hoisted(() => ({ rpcCalls: [] as { name: string; args: unknown }[], listed: [] as string[] }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (name: string, args: unknown) => {
      state.rpcCalls.push({ name, args });
      if (name === "storage_image_refs") return Promise.resolve({ data: [], error: null });
      if (name === "image_backfill_candidates") return Promise.resolve({ data: { users: [], remaining: 0 }, error: null });
      return Promise.resolve({ data: 0, error: null }); // rate_limit_hit
    },
    storage: {
      from: (bucket: string) => ({
        list: async () => {
          state.listed.push(bucket);
          return { data: [], error: null };
        },
        remove: async () => ({ data: [], error: null }),
      }),
    },
  }),
}));

import { POST as migrate } from "../../../app/api/v1/automation/migrate-images/route";
import { POST as cleanup } from "../../../app/api/v1/automation/storage-cleanup/route";
import { resetRateLimits } from "../rate-limit";

const call = (route: typeof migrate, path: string, auth: string | null = `Bearer ${SECRET}`) =>
  route(new Request(`http://localhost${path}`, { method: "POST", headers: auth === null ? {} : { Authorization: auth } }));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
  vi.stubEnv("AUTOMATION_SECRET", SECRET);
  state.rpcCalls = [];
  state.listed = [];
  resetRateLimits();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /automation/migrate-images and /automation/storage-cleanup", () => {
  for (const [name, route, path] of [
    ["migrate-images", migrate, "/api/v1/automation/migrate-images"],
    ["storage-cleanup", cleanup, "/api/v1/automation/storage-cleanup"],
  ] as const) {
    it(`${name}: refuses without the automation key, and when it isn't configured`, async () => {
      expect((await call(route, path, null)).status).toBe(401);
      expect((await call(route, path, `Bearer ${"x".repeat(32)}`)).status).toBe(401);
      expect((await call(route, path, SECRET)).status).toBe(401);
      vi.stubEnv("AUTOMATION_SECRET", "short");
      expect((await call(route, path, "Bearer short")).status).toBe(500);
      const work = state.rpcCalls.filter((c) => c.name !== "rate_limit_hit");
      expect(work).toEqual([]);
      expect(state.listed).toEqual([]);
    });
  }

  it("migrate-images validates the query and returns the batch result", async () => {
    expect((await call(migrate, "/api/v1/automation/migrate-images?after=nope")).status).toBe(400);
    expect((await call(migrate, "/api/v1/automation/migrate-images?limit=500")).status).toBe(400);
    const res = await call(migrate, "/api/v1/automation/migrate-images?limit=5");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ users: 0, coversConverted: 0, photosConverted: 0, failed: 0, remaining: 0, nextCursor: null });
    expect(state.rpcCalls.find((c) => c.name === "image_backfill_candidates")?.args).toEqual({ p_after: null, p_limit: 5 });
  });

  it("storage-cleanup lists both buckets and reports counts", async () => {
    const res = await call(cleanup, "/api/v1/automation/storage-cleanup");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ objects: 0, referenced: 0, tooNew: 0, deleted: 0, remaining: 0 });
    expect(state.listed).toEqual(["book-covers", "profile-photos"]);
  });
});
