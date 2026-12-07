import { signUpResult } from "../sign-up-result";

const respond = (user: unknown, session: unknown = null, code?: string) =>
  signUpResult({ data: { user, session }, error: code ? Object.assign(new Error(code), { code }) : null } as never);

describe("signUpResult", () => {
  it("recognises an email that is already registered", () => {
    expect(respond({ identities: [] })).toBe("already-registered");
    expect(respond(null, null, "user_already_exists")).toBe("already-registered");
    expect(respond(null, null, "email_exists")).toBe("already-registered");
  });

  it("asks for a code for new and unconfirmed emails", () => {
    expect(respond({ identities: [{ id: "1" }] })).toBe("needs-code");
    expect(respond({})).toBe("needs-code");
  });

  it("is done when there is a session, and throws other errors", () => {
    expect(respond({ identities: [{ id: "1" }] }, {})).toBe("signed-in");
    expect(() => respond(null, null, "weak_password")).toThrow("weak_password");
  });
});
