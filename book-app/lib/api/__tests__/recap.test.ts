import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import { loadCovers } from "../recap/covers";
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

describe("loadCover", () => {
  const make = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#f00" } });
  const loadCover = async (url: string) => (await loadCovers([url], { width: 400, height: 300 }))[0];
  const inline = (data: Buffer) => `data:image/png;base64,${data.toString("base64")}`;
  let PNG: Buffer;
  beforeAll(async () => {
    PNG = await make(200, 300).png().toBuffer();
  });
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>();
  beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset()));
  afterEach(() => vi.unstubAllGlobals());
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

  it("reads uploaded covers without a request", async () => {
    await expect(loadCover(inline(PNG))).resolves.toMatchObject({ width: 200, height: 300 });
    // Scaled to the box without changing the proportions.
    await expect(loadCover(inline(await make(800, 1200).webp().toBuffer()))).resolves.toMatchObject({ width: 200, height: 300 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows Open Library to archive.org", async () => {
    fetchMock.mockResolvedValueOnce(redirect("https://ia800.us.archive.org/x.jpg")).mockResolvedValueOnce(new Response(new Uint8Array(PNG)));
    await expect(loadCover("https://covers.openlibrary.org/b/id/1-L.jpg")).resolves.toMatchObject({ width: 200 });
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

  it("gives up on oversized, broken and failed covers", async () => {
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(4 * 1024 * 1024)));
    await expect(loadCover("https://covers.openlibrary.org/a")).resolves.toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    await expect(loadCover("https://covers.openlibrary.org/a")).resolves.toBeNull();
    await expect(loadCover("data:image/png;base64,AAAA")).resolves.toBeNull();
    await expect(loadCover(inline(await make(1, 1).png().toBuffer()))).resolves.toBeNull();
  });

  it("refuses small files that unpack to huge images, and anything that isn't a photo", async () => {
    await expect(loadCover(inline(await make(5000, 5000).png().toBuffer()))).resolves.toBeNull();
    // A stray FF 00 and a comment with a fake small size in front of the real header.
    const huge = await make(5000, 5000).jpeg().toBuffer();
    const fake = Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 150, 0, 100, 1, 1, 0x11, 0]);
    const trick = Buffer.concat([huge.subarray(0, 2), Buffer.from([0xff, 0x00, 0xff, 0xfe, 0, fake.length + 2]), fake, huge.subarray(2)]);
    await expect(loadCover(inline(trick))).resolves.toBeNull();
    await expect(loadCover(inline(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"/>')))).resolves.toBeNull();
  });
});

describe("recap routes", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY_DEV", "");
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
