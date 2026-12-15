import { describe, expect, it } from "vitest";
import { ApiError } from "../http";
import { displayNameError, parseBook, parseLibraryReplace, parseProfilePatch, parseYear, requireEbookSource } from "../validation";

describe("parseBook", () => {
  it("keeps known fields and applies defaults", () => {
    const book = parseBook({ title: "  Dune ", author: "Frank Herbert", unknown: "x" }, "b_1", 5);
    expect(book).toMatchObject({
      id: "b_1",
      title: "Dune",
      author: "Frank Herbert",
      format: "Physical",
      readingStatus: "toread",
      ownershipStatus: "have",
      createdAt: 5,
    });
    expect(book).not.toHaveProperty("unknown");
  });

  it("requires a title", () => {
    expect(() => parseBook({ title: "  " }, "b_1")).toThrow(ApiError);
    expect(() => parseBook(null, "b_1")).toThrow(/book/);
  });

  it("rejects invalid enums, dates, and numbers", () => {
    expect(() => parseBook({ title: "A", format: "Scroll" }, "b")).toThrow(/format/);
    expect(() => parseBook({ title: "A", startDate: "05/11/2026" }, "b")).toThrow(/startDate/);
    expect(() => parseBook({ title: "A", pageCount: -2 }, "b")).toThrow(/pageCount/);
  });

  it("accepts predefined categories, allows clearing, and rejects others", () => {
    expect(parseBook({ title: "A", category: "Mystery & Thriller" }, "b").category).toBe("Mystery & Thriller");
    expect(parseBook({ title: "A", category: "" }, "b").category).toBe("");
    expect(parseBook({ title: "A" }, "b").category).toBeUndefined();
    expect(() => parseBook({ title: "A", category: "Cookbooks" }, "b")).toThrow(/category/);
  });

  it("validates ebook source fields and keeps them when the format changes", () => {
    const ebook = parseBook({ title: "A", format: "E-book", ebookSourceType: "app", ebookSourceReference: " Kobo " }, "b");
    expect(ebook.ebookSourceType).toBe("app");
    expect(ebook.ebookSourceReference).toBe("Kobo");
    expect(() => parseBook({ title: "A", ebookSourceType: "nook" }, "b")).toThrow(/ebookSourceType/);
    const physical = parseBook({ title: "A", format: "Physical", ebookSourceType: "website", ebookSourceReference: "https://x.y" }, "b");
    expect(physical.ebookSourceType).toBe("website");
    expect(physical.ebookSourceReference).toBe("https://x.y");
  });

  it("requires an ebook source on single-book saves of E-books only", () => {
    expect(() => requireEbookSource(parseBook({ title: "A", format: "E-book" }, "b"))).toThrow(/ebookSourceType/);
    expect(() => requireEbookSource(parseBook({ title: "A", format: "E-book", ebookSourceType: "" }, "b"))).toThrow(/ebookSourceType/);
    expect(requireEbookSource(parseBook({ title: "A", format: "E-book", ebookSourceType: "kindle" }, "b")).ebookSourceType).toBe("kindle");
    expect(() => requireEbookSource(parseBook({ title: "A", format: "Physical" }, "b"))).not.toThrow();
    // Legacy Kindle books are still accepted.
    expect(() => requireEbookSource(parseBook({ title: "A", format: "Kindle" }, "b"))).not.toThrow();
  });

  it("clears ownership for non-physical formats", () => {
    const book = parseBook({ title: "A", format: "Kindle", ownershipStatus: "lent", ownershipDetail: "Sam" }, "b");
    expect(book.ownershipStatus).toBe("");
    expect(book.ownershipDetail).toBe("");
  });

  it("accepts data-URL and https covers but not other schemes", () => {
    expect(parseBook({ title: "A", coverUrl: "data:image/jpeg;base64,AAA" }, "b").coverUrl).toBeTruthy();
    expect(parseBook({ title: "A", coverUrl: "https://covers.openlibrary.org/x.jpg" }, "b").coverUrl).toBeTruthy();
    expect(() => parseBook({ title: "A", coverUrl: "javascript:alert(1)" }, "b")).toThrow(/coverUrl/);
  });

  it("lets WebP data URLs through parsing (the services allow only an unchanged stored one)", () => {
    expect(parseBook({ title: "A", coverUrl: "data:image/png;base64,AAA" }, "b").coverUrl).toBeTruthy();
    expect(parseBook({ title: "A", coverUrl: "data:image/webp;base64,AAA" }, "b").coverUrl).toBeTruthy();
    expect(parseProfilePatch({ photoUrl: "data:image/webp;base64,AAA" }).photoUrl).toBeTruthy();
    expect(() => parseBook({ title: "A", coverUrl: "data:image/svg+xml;base64,AAA" }, "b")).toThrow(/coverUrl/);
  });
});

describe("parseProfilePatch", () => {
  it("only accepts editable fields", () => {
    expect(parseProfilePatch({ name: " Ana ", notifications: { bookUpdates: false } })).toEqual({
      name: "Ana",
      notifications: { bookUpdates: false },
    });
    expect(() => parseProfilePatch({ shareCode: "X" })).toThrow(/Nothing to update/);
    expect(() => parseProfilePatch({ plan: "Gold Plan!" })).toThrow(/plan/);
    expect(() => parseProfilePatch({ plan: "premium" })).toThrow(/Plans are purchased in the Booklod app/);
  });

  it("rejects a saved name with spaces inside", () => {
    expect(parseProfilePatch({ name: " vince.david " })).toEqual({ name: "vince.david" });
    expect(() => parseProfilePatch({ name: "Vince David" })).toThrow(/can't contain spaces/);
    // Existing Google names with spaces still pass the display check.
    expect(displayNameError("Vince David")).toBeNull();
  });

  it("accepts namePromptDone only as true, alone or with a name", () => {
    expect(parseProfilePatch({ namePromptDone: true })).toEqual({ namePromptDone: true });
    expect(parseProfilePatch({ name: "Ana", namePromptDone: true })).toEqual({ name: "Ana", namePromptDone: true });
    expect(() => parseProfilePatch({ namePromptDone: false })).toThrow(/only be set to true/);
    expect(() => parseProfilePatch({ namePromptDone: "true" })).toThrow(/only be set to true/);
  });

  it("drops other server-owned or unknown fields", () => {
    const patch = parseProfilePatch({ name: "Ana", avatarInitial: "Z", email: "x@y.z", nameConfirmed: true, bookLimit: 999 });
    expect(patch).toEqual({ name: "Ana" });
    expect(() => parseProfilePatch({ avatarInitial: "Z", email: "x@y.z" })).toThrow(/Nothing to update/);
  });
});

describe("displayNameError", () => {
  it("checks length in code points, @ and control characters", () => {
    expect(displayNameError("Al")).toBeNull();
    expect(displayNameError("José 📚")).toBeNull();
    expect(displayNameError("👨‍👩‍👧 family")).toBeNull();
    expect(displayNameError("A")).toMatch(/2-40/);
    expect(displayNameError("a".repeat(41))).toMatch(/2-40/);
    expect(displayNameError("me@x")).toMatch(/@/);
    expect(displayNameError("tab\there")).toMatch(/aren't allowed/);
    expect(displayNameError("rtl\u2066x")).toMatch(/aren't allowed/);
  });

  it("rejects invisible and blank-looking names", () => {
    expect(displayNameError("\u3164\u3164")).toMatch(/aren't allowed/);
    expect(displayNameError("\u200B\u200B")).toMatch(/aren't allowed/);
    expect(displayNameError("Booklod\u200BTeam")).toMatch(/aren't allowed/);
    expect(displayNameError("ab\u200Fcd")).toMatch(/aren't allowed/);
    expect(displayNameError("--")).toMatch(/aren't allowed/);
    expect(displayNameError("📚📚")).toBeNull();
  });
});

describe("parseLibraryReplace", () => {
  it("keeps existing E-books without a source and legacy Kindle books", () => {
    const { books } = parseLibraryReplace({
      books: [
        { id: "b_1", title: "A", format: "E-book" },
        { id: "b_2", title: "B", format: "Kindle" },
      ],
      expectedRevision: 1,
    });
    expect(books.map((b) => b.format)).toEqual(["E-book", "Kindle"]);
  });

  it("rejects duplicate ids and bad revisions", () => {
    expect(() => parseLibraryReplace({ books: [{ id: "a", title: "x" }, { id: "a", title: "y" }], expectedRevision: 0 })).toThrow(/duplicated/);
    expect(() => parseLibraryReplace({ books: [], expectedRevision: -1 })).toThrow(/expectedRevision/);
  });
});

describe("parseYear", () => {
  it("defaults to the current year and validates input", () => {
    expect(parseYear(null)).toBe(new Date().getFullYear());
    expect(parseYear("2025")).toBe(2025);
    expect(() => parseYear("20x5")).toThrow(ApiError);
  });
});
