import { NAME_MAX, nameHint, nameProblem } from "../name-rules";

describe("nameProblem", () => {
  it("accepts 2 to 40 characters without @", () => {
    expect(nameProblem("Jo")).toBe("");
    expect(nameProblem("jane.doe")).toBe("");
    expect(nameProblem("a".repeat(NAME_MAX))).toBe("");
  });

  it("ignores surrounding spaces", () => {
    expect(nameProblem("  Jo  ")).toBe("");
    expect(nameProblem("  J  ")).not.toBe("");
  });

  it("rejects too short, too long and @", () => {
    expect(nameProblem("")).toMatch(/at least 2/);
    expect(nameProblem("J")).toMatch(/at least 2/);
    expect(nameProblem("a".repeat(NAME_MAX + 1))).toMatch(/40 characters or fewer/);
    expect(nameProblem("jane@example.com")).toMatch(/@/);
  });

  it("rejects spaces inside the name", () => {
    expect(nameProblem("vince.david")).toBe("");
    expect(nameProblem("Vince David")).toMatch(/can't contain spaces/);
    expect(nameProblem("vince\tdavid")).toMatch(/can't contain spaces/);
  });

  it("counts trimmed characters in the hint", () => {
    expect(nameHint(" Jane ")).toBe("4/40 characters");
  });
});
