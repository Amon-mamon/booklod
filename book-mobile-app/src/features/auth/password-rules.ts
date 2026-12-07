// Matches the Supabase password setting "lowercase, uppercase letters, digits and symbols",
// minimum length 8. ASCII only, and exactly these symbols. Same file in both apps.
const SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (password: string) => [...password].length >= 8 },
  { id: "upper", label: "One capital letter (A-Z)", test: (password: string) => /[A-Z]/.test(password) },
  { id: "lower", label: "One small letter (a-z)", test: (password: string) => /[a-z]/.test(password) },
  { id: "digit", label: "One number", test: (password: string) => /[0-9]/.test(password) },
  {
    id: "symbol",
    label: "One special character, like ! or ?",
    test: (password: string) => [...password].some((character) => SYMBOLS.includes(character)),
  },
];

export const meetsPasswordRules = (password: string) => PASSWORD_RULES.every((rule) => rule.test(password));

/** Supabase rejects passwords over 72 bytes. */
export const isPasswordTooLong = (password: string) => new TextEncoder().encode(password).length > 72;

/** Read once by screen readers when the field gets focus. */
export const PASSWORD_HINT = `Password must contain: ${PASSWORD_RULES.map((rule) => rule.label.toLowerCase()).join("; ")}.`;
