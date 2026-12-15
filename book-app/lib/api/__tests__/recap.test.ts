import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookRecord } from "../../../features/shared/types";

const state = vi.hoisted(() => ({ books: [] as unknown[] }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) =>
        token === "good-token"
          ? { data: { user: { id: "recap-user" } }, error: null }
          : { data: { user: null }, error: { message: "invalid" } },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { books: state.books, revision: 1 }, error: null }) }) }) }),
  }),
}));

import { GET as getRecap } from "../../../app/api/v1/recap/route";
import { GET as getSlide } from "../../../app/api/v1/recap/slides/[index]/route";
import { resetRateLimits } from "../rate-limit";
import { imageSize } from "../images";
import { loadCovers } from "../recap/covers";
import { renderSlide } from "../recap/render";
import { bookGrid, withoutEmoji } from "../recap/slides";
import { buildRecap, describeSlides, periodLabel } from "../services/recap";

const NOW = new Date("2026-09-15T04:00:00Z");
let nextId = 0;
const book = (fields: Partial<BookRecord>): BookRecord => ({ id: `b${(nextId += 1)}`, title: "Book", readingStatus: "done", ...fields });
const recapOf = (books: BookRecord[], tz = "UTC", now = NOW) => buildRecap(books, tz, now);

describe("buildRecap", () => {
  it("runs from January 1 to today, also for books finished before the user joined", () => {
    const recap = recapOf([book({ endDate: "2026-01-01" }), book({ endDate: "2026-09-15" }), book({ endDate: "2025-12-31" })]);
    expect(recap).toMatchObject({ year: 2026, start: "2026-01-01", end: "2026-09-15", totals: { finished: 2 } });
    expect(recap.months).toHaveLength(9);
    expect(periodLabel(recap)).toBe("Jan 1 – Sep 15, 2026");
  });

  it("uses the user's own day and year", () => {
    const newYear = new Date("2026-12-31T17:00:00Z");
    expect(recapOf([], "Asia/Manila", newYear)).toMatchObject({ year: 2027, start: "2027-01-01", end: "2027-01-01" });
    expect(recapOf([], "UTC", newYear)).toMatchObject({ year: 2026, end: "2026-12-31" });
  });

  it("counts history by date, whatever the status is today", () => {
    const recap = recapOf([
      book({ startDate: "2026-02-01", endDate: "2026-03-05", readingStatus: "reading" }),
      book({ startDate: "2025-12-01", endDate: "2026-03-09" }),
      book({ endDate: "2026-12-01" }),
      book({ endDate: "2025-12-31" }),
      book({}),
      book({ readingStatus: "toread", format: "Physical", ownershipStatus: "lent" }),
    ]);
    expect(recap.totals).toEqual({ finished: 2, reading: 1, toRead: 1, lentOut: 1 });
    expect(recap.months[1]).toMatchObject({ label: "Feb", finished: 0, started: 1 });
    expect(recap.months[2]).toMatchObject({ label: "Mar", finished: 2, started: 0 });
    expect(recap.busiestMonths).toEqual([3]);
  });

  it("doesn't claim a busiest month without enough data", () => {
    expect(recapOf([book({ endDate: "2026-03-01" })]).busiestMonths).toEqual([]);
    const each = (months: string[]) => recapOf(months.map((m) => book({ endDate: `2026-${m}-01` }))).busiestMonths;
    expect(each(["02", "05"])).toEqual([2, 5]);
    expect(each(["02", "05", "07"])).toEqual([]);
  });

  it("shows only milestones the data supports", () => {
    expect(recapOf([]).milestones).toEqual([]);
    const a = book({ endDate: "2026-03-01", author: "Ann Lee", pageCount: 200 });
    const b = book({ endDate: "2026-03-02", author: "ann lee", pageCount: "300" });
    expect(recapOf([a, b]).milestones.map((m) => m.value)).toEqual(["2 books", "March", "500 pages", "ann lee"]);
    const labels = recapOf([a, book({ endDate: "2026-03-02", author: "Bo" })]).milestones.map((m) => m.label);
    expect(labels.join()).not.toMatch(/pages|author|Longest|streak|genre/i);
  });
});

it("leaves emoji out of drawn text but keeps real characters", () => {
  expect(withoutEmoji("🔥 Hot 👩‍🚀 Takes 🇵🇭 1984™ #1 ❤️")).toBe("Hot Takes 1984™ #1");
  expect(withoutEmoji("ノルウェイの森 ñ é")).toBe("ノルウェイの森 ñ é");
});

it("fits any number of books on the slide", () => {
  for (let count = 1; count <= 200; count += 1) {
    const { cols, rows, shown } = bookGrid(count);
    expect(shown + (count > shown ? 1 : 0)).toBeLessThanOrEqual(cols * rows);
    if (count <= 30) expect(shown).toBe(count);
  }
});

// Only the headers matter here: covers are measured, never decoded, before the renderer gets them.
function png(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "latin1");
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr.set([8, 2, 0, 0, 0], 16);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(32)]);
}
const segment = (marker: number, body: number[]) => Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body]);
const sof = (marker: number, width: number, height: number) => segment(marker, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);
function jpeg(width: number, height: number, frame = 0xc0): Buffer {
  const app0 = segment(0xe0, [...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, segment(0xdb, Array(65).fill(1)), sof(frame, width, height), Buffer.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
}
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]);

describe("imageSize", () => {
  it("reads PNG and JPEG sizes from the header", () => {
    expect(imageSize(png(200, 300))).toMatchObject({ width: 200, height: 300 });
    expect(imageSize(jpeg(640, 480))).toMatchObject({ width: 640, height: 480 });
    // Progressive JPEG, fill bytes before a marker, and a restart marker without a length.
    expect(imageSize(jpeg(10, 20, 0xc2))).toMatchObject({ width: 10, height: 20 });
    const filled = jpeg(33, 44);
    expect(imageSize(Buffer.concat([filled.subarray(0, 2), Buffer.from([0xff, 0xff, 0xd0]), filled.subarray(2)]))).toMatchObject({ width: 33, height: 44 });
  });

  it("skips segments that aren't frames, even when they look like one", () => {
    // DHT (C4) uses a frame-like marker but is not a frame.
    const dht = segment(0xc4, [0, 0, 7, 0, 9, 0, 0, 0, 0]);
    const real = jpeg(100, 150);
    expect(imageSize(Buffer.concat([real.subarray(0, 2), dht, real.subarray(2)]))).toMatchObject({ width: 100, height: 150 });
    // A fake small frame inside a comment is skipped by its length.
    const fake = sof(0xc0, 50, 50);
    expect(imageSize(Buffer.concat([real.subarray(0, 2), segment(0xfe, [...fake]), real.subarray(2)]))).toMatchObject({ width: 100, height: 150 });
  });

  it("gives up on anything it can't walk cleanly", () => {
    const real = jpeg(100, 150);
    // Two frame headers before the scan: which one a decoder uses is anyone's guess.
    expect(imageSize(Buffer.concat([real.subarray(0, 2), sof(0xc0, 50, 50), real.subarray(2)]))).toBeNull();
    // No scan at all.
    expect(imageSize(Buffer.concat([Buffer.from([0xff, 0xd8]), sof(0xc0, 50, 50), Buffer.from([0xff, 0xd9])]))).toBeNull();
    expect(imageSize(real.subarray(0, 30))).toBeNull();
    expect(imageSize(Buffer.concat([real.subarray(0, 2), Buffer.from([0xff, 0x00]), real.subarray(2)]))).toBeNull();
    expect(imageSize(Buffer.concat([real.subarray(0, 2), Buffer.from([0x12]), real.subarray(2)]))).toBeNull();
    expect(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull();
    expect(imageSize(png(1, 1).subarray(0, 20))).toBeNull();
    expect(imageSize(WEBP)).toBeNull();
    expect(imageSize(Buffer.from("<svg/>"))).toBeNull();
  });
});

describe("loadCover", () => {
  const loadCover = async (url: string) => (await loadCovers([url], { width: 400, height: 300 }))[0];
  const inline = (data: Buffer, type = "png") => `data:image/${type};base64,${data.toString("base64")}`;
  const PNG = png(200, 300);
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>();
  beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset()));
  afterEach(() => vi.unstubAllGlobals());
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

  it("reads uploaded covers without a request and hands the renderer the original with its size", async () => {
    await expect(loadCover(inline(PNG))).resolves.toEqual({ src: `data:image/png;base64,${PNG.toString("base64")}`, width: 200, height: 300 });
    // The type comes from the bytes, not from the data URL.
    await expect(loadCover(inline(jpeg(800, 1200), "png"))).resolves.toMatchObject({ src: expect.stringMatching(/^data:image\/jpeg;base64,/), width: 800, height: 1200 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips WebP covers, which the renderer can't draw", async () => {
    await expect(loadCover(inline(WEBP, "webp"))).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(WEBP)));
    await expect(loadCover("https://covers.openlibrary.org/b/id/1-L.jpg")).resolves.toBeNull();
  });

  it("follows Open Library to archive.org", async () => {
    fetchMock.mockResolvedValueOnce(redirect("https://ia800.us.archive.org/x.jpg")).mockResolvedValueOnce(new Response(new Uint8Array(PNG)));
    await expect(loadCover("https://covers.openlibrary.org/b/id/1-L.jpg")).resolves.toMatchObject({ width: 200 });
  });

  it("downloads covers from this project's storage", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    try {
      fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(jpeg(300, 450))));
      await expect(loadCover("https://project.supabase.co/storage/v1/object/public/book-covers/u/c.jpg")).resolves.toMatchObject({ width: 300 });
      await expect(loadCover("https://other.supabase.co/storage/v1/object/public/book-covers/u/c.jpg")).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps every cover with its book, and asks for smaller files for small covers", async () => {
    fetchMock.mockImplementation(async (url) => (url.href.includes("/2-") ? new Response(null, { status: 404 }) : new Response(new Uint8Array(PNG))));
    const urls = ["https://covers.openlibrary.org/b/id/1-L.jpg", "", "https://covers.openlibrary.org/b/id/2-L.jpg", inline(PNG)];
    const covers = await loadCovers(urls, { width: 140, height: 180 });
    expect(covers.map(Boolean)).toEqual([true, false, false, true]);
    expect(fetchMock.mock.calls.map(([url]) => url.pathname)).toEqual(["/b/id/1-M.jpg", "/b/id/2-M.jpg"]);
  });

  it("never calls other hosts, directly or through a redirect", async () => {
    for (const url of ["http://covers.openlibrary.org/a", "https://169.254.169.254/", "https://evilarchive.org/", "https://u:p@archive.org/", "file:///etc/passwd"]) {
      await expect(loadCover(url)).resolves.toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(redirect("http://localhost:3000/"));
    await expect(loadCover("https://covers.openlibrary.org/b/id/1-L.jpg")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up on oversized, broken and failed covers, and Open Library's 1x1 placeholder", async () => {
    // Over 1 MB, downloaded or inline.
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]))));
    await expect(loadCover("https://covers.openlibrary.org/a")).resolves.toBeNull();
    await expect(loadCover(inline(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)])))).resolves.toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    await expect(loadCover("https://covers.openlibrary.org/a")).resolves.toBeNull();
    await expect(loadCover("data:image/png;base64,AAAA")).resolves.toBeNull();
    await expect(loadCover(inline(png(1, 1)))).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(jpeg(1, 1))));
    await expect(loadCover("https://covers.openlibrary.org/b/id/1-L.jpg")).resolves.toBeNull();
  });

  it("refuses small files that unpack to huge images, and anything that isn't a photo", async () => {
    await expect(loadCover(inline(png(5000, 5000)))).resolves.toBeNull();
    await expect(loadCover(inline(jpeg(5000, 5000)))).resolves.toBeNull();
    // A stray FF 00 and a comment with a fake small size in front of the real header.
    const huge = jpeg(5000, 5000);
    const fake = sof(0xc0, 100, 150);
    const trick = Buffer.concat([huge.subarray(0, 2), Buffer.from([0xff, 0x00]), segment(0xfe, [...fake]), huge.subarray(2)]);
    await expect(loadCover(inline(trick))).resolves.toBeNull();
    // Without the stray byte the comment is skipped and the real (huge) size is found.
    await expect(loadCover(inline(Buffer.concat([huge.subarray(0, 2), segment(0xfe, [...fake]), huge.subarray(2)])))).resolves.toBeNull();
    await expect(loadCover(inline(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"/>')))).resolves.toBeNull();
  });

  it("skips JPEG kinds the renderer can't decode (lossless, arithmetic-coded)", async () => {
    await expect(loadCover(inline(jpeg(300, 450, 0xc1)))).resolves.toMatchObject({ width: 300 });
    await expect(loadCover(inline(jpeg(300, 450, 0xc3)))).resolves.toBeNull();
    await expect(loadCover(inline(jpeg(300, 450, 0xc9)))).resolves.toBeNull();
  });

  it("caps the pixels per cover and per slide, so the rest get title cards", async () => {
    // A mobile portrait cover (1000x1500) fits; anything much larger doesn't.
    await expect(loadCover(inline(jpeg(1000, 1500)))).resolves.toMatchObject({ width: 1000 });
    await expect(loadCover(inline(png(1300, 1300)))).resolves.toBeNull();
    const big = inline(png(1000, 1500));
    const covers = await loadCovers([big, big, big, inline(PNG)], { width: 400, height: 300 });
    // 2 x 1.5 MP fit the 4 MP slide budget, the third doesn't; a small one still does.
    expect(covers.map(Boolean)).toEqual([true, true, false, true]);
  });

  it("counts a 16-bit PNG double", async () => {
    const deep = (width: number, height: number) => {
      const data = png(width, height);
      data[24] = 16;
      return data;
    };
    expect(imageSize(deep(10, 10))).toMatchObject({ bitDepth: 16 });
    // 1 MP is fine at 8 bits, but at 16 bits it unpacks like 2 MP, over the per-cover cap.
    await expect(loadCover(inline(png(1000, 1000)))).resolves.toMatchObject({ width: 1000 });
    await expect(loadCover(inline(deep(1000, 1000)))).resolves.toBeNull();
    // 0.8 MP at 16 bits = 1.6 MP each: two use 3.2 of the 4 MP, a 1 MP cover no longer fits.
    const covers = await loadCovers([inline(deep(800, 1000)), inline(deep(800, 1000)), inline(png(1000, 1000))], { width: 400, height: 300 });
    expect(covers.map(Boolean)).toEqual([true, true, false]);
  });
});

it("still draws the slide, with title cards, when a cover has a valid header but can't be decoded", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  // Header says 300x450 JPEG, body is junk: only the renderer finds out.
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8]), sof(0xc0, 300, 450), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])]);
  const junk = `data:image/jpeg;base64,${bytes.toString("base64")}`;
  const books = [book({ endDate: "2026-03-01", coverUrl: junk }), book({ endDate: "2026-03-02" })];
  const data = Buffer.from(await renderSlide(recapOf(books), 4));
  expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([1080, 1920]);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
}, 20_000);

describe("recap routes", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    resetRateLimits();
    state.books = [];
  });
  afterEach(() => vi.unstubAllEnvs());
  const request = (path: string, token = "good-token") => new Request(`http://localhost/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const slide = (index: string, token?: string, query = "") => getSlide(request(`/recap/slides/${index}${query}`, token), { params: Promise.resolve({ index }) });

  it("describes the five slides", async () => {
    const body = await (await getRecap(request("/recap?tz=Asia/Manila"))).json();
    expect(body.slides.map((s: { index: number }) => s.index)).toEqual([1, 2, 3, 4, 5]);
    expect(describeSlides(recapOf([]))[3].alt).toContain("No finished books");
  });

  it("draws a private 1080x1920 PNG", async () => {
    const response = await slide("2");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const data = Buffer.from(await response.arrayBuffer());
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([1080, 1920]);
  }, 20_000);

  it("rejects signed-out users, unknown slides and bad time zones", async () => {
    expect((await slide("1", "bad")).status).toBe(401);
    expect((await getRecap(request("/recap", "bad"))).status).toBe(401);
    expect((await slide("6")).status).toBe(404);
    expect((await slide("1", "good-token", "?tz=Nowhere/City")).status).toBe(400);
  });
});
