import { fullDateTime, timeAgo } from "../utils";

describe("Afterword dates", () => {
  const created = "2026-03-14T15:09:00Z";

  it("spells out the date and time of a post", () => {
    const date = new Date(created);
    const text = fullDateTime(created);
    expect(text).toContain("2026");
    expect(text).toContain(String(date.getDate()));
    expect(text).toMatch(/\d{1,2}[:.]\d{2}/);
  });

  it("returns an empty string for a bad date", () => {
    expect(fullDateTime("not a date")).toBe("");
    expect(timeAgo("not a date")).toBe("");
  });

  it("keeps the relative time for recent posts", () => {
    const now = new Date(created).getTime();
    expect(timeAgo(created, now + 30_000)).toBe("Just now");
    expect(timeAgo(created, now + 2 * 3_600_000)).toBe("2h ago");
  });
});
