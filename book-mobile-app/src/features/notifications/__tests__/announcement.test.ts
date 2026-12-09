import { currentAnnouncement, hasUnseenAnnouncement } from "../announcement";

const on = (text: string) => ({ announcement_enabled: true, announcement_text: text });

describe("announcement dot", () => {
  it("shows for an announcement that was never opened", () => {
    expect(hasUnseenAnnouncement(on("New feature"), "")).toBe(true);
    expect(hasUnseenAnnouncement(on("New feature"), null)).toBe(true);
  });

  it("hides once that text was opened", () => {
    expect(hasUnseenAnnouncement(on("New feature"), "New feature")).toBe(false);
    expect(hasUnseenAnnouncement(on("  New feature "), "New feature")).toBe(false);
  });

  it("shows again when the text changes", () => {
    expect(hasUnseenAnnouncement(on("Another update"), "New feature")).toBe(true);
  });

  it("never shows when the announcement is off or empty", () => {
    expect(hasUnseenAnnouncement({ announcement_enabled: false, announcement_text: "Hidden" }, "")).toBe(false);
    expect(hasUnseenAnnouncement(on("   "), "")).toBe(false);
    expect(hasUnseenAnnouncement(undefined, "")).toBe(false);
    expect(currentAnnouncement(null)).toBe("");
  });
});
