import { PASSWORD_RULES, isPasswordTooLong, meetsPasswordRules } from "../password-rules";

const met = (password: string) => PASSWORD_RULES.filter((rule) => rule.test(password)).map((rule) => rule.id);

describe("password rules", () => {
  it("checks each rule on its own", () => {
    expect(met("")).toEqual([]);
    expect(met("aaaaaaa")).toEqual(["lower"]);
    expect(met("aaaaaaaa")).toEqual(["length", "lower"]);
    expect(met("A")).toEqual(["upper"]);
    expect(met("7")).toEqual(["digit"]);
    expect(meetsPasswordRules("Abcdef1!")).toBe(true);
    expect(meetsPasswordRules("Abcdefg1")).toBe(false);
  });

  it("accepts every symbol Supabase accepts", () => {
    const symbols = [..."!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~"];
    expect(symbols).toHaveLength(32);
    for (const symbol of symbols) expect(met(symbol)).toEqual(["symbol"]);
  });

  it("doesn't count other scripts, spaces or emoji", () => {
    for (const character of ["É", "é", "٣", " ", "€", "£", "§"]) expect(met(character)).toEqual([]);
    expect(met("😀")).toEqual([]);
  });

  it("measures the maximum length in bytes", () => {
    expect(isPasswordTooLong("a".repeat(72))).toBe(false);
    expect(isPasswordTooLong("a".repeat(73))).toBe(true);
    expect(isPasswordTooLong("é".repeat(37))).toBe(true);
  });
});
