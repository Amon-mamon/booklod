// Display name rule, checked again by the API (PATCH /me). Same file in both apps.
export const NAME_MIN = 2;
export const NAME_MAX = 40;

/** Length in characters as the API counts them (an emoji is 1). */
function charCount(text: string): number {
  return Array.from(text.trim()).length;
}

/** The problem with a name, or "" when it's fine. Leading/trailing spaces don't count. */
export function nameProblem(name: string): string {
  const trimmed = name.trim();
  const length = charCount(trimmed);
  if (length < NAME_MIN) return `Use at least ${NAME_MIN} characters.`;
  if (length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
  if (trimmed.includes("@")) return 'Your name can\'t include "@".';
  if (/\s/.test(trimmed)) return "Your name can't contain spaces. Try something like vince.david.";
  return "";
}

/** Live hint under a name field, e.g. "5/40 characters". */
export function nameHint(name: string): string {
  return `${charCount(name)}/${NAME_MAX} characters`;
}
