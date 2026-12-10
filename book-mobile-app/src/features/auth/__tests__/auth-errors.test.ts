import {
  accessRequestMailto,
  describeAuthError,
  isCancelledSignIn,
  isCompleteCode,
  mayRevealAccount,
  normalizeCode,
  oauthErrorMessage,
  redirectErrorCode,
} from "../auth-errors";

describe("codes", () => {
  it("keeps digits only and accepts 6 to 10 of them", () => {
    expect(normalizeCode(" 123 456\n")).toBe("123456");
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode("1234567890")).toBe(true);
  });
});

describe("auth errors", () => {
  const explain = (error: unknown) => describeAuthError(error, "fallback");

  it.each([
    ["invalid_credentials", undefined, /Wrong email or password.*Forgot password.*Google/],
    ["otp_expired", "code", /wrong or has expired/],
    ["session_not_found", "code", /no longer valid/],
    ["same_password", "password", /already your password/],
    ["email_address_invalid", "email", /can't be used/],
    ["email_address_not_authorized", "email", /can't send emails/],
    ["over_email_send_rate_limit", undefined, /Too many emails/],
    ["over_request_rate_limit", undefined, /Too many attempts/],
    ["signup_disabled", undefined, /invite-only/],
    ["email_provider_disabled", undefined, /email is turned off/],
    ["provider_disabled", undefined, /turned off/],
    ["user_banned", undefined, /suspended/],
  ])("%s has its own message and field", (code, field, message) => {
    const problem = explain({ code, status: 400, message: "raw" });
    expect(problem.field).toBe(field);
    expect(problem.message).toMatch(message);
  });

  it("explains why a password was refused", () => {
    const weak = (reasons?: string[]) => explain({ code: "weak_password", reasons, message: "raw" });
    expect(weak(["characters", "pwned"])).toMatchObject({ field: "password", message: expect.stringMatching(/data leak/) });
    expect(weak(["length"]).message).toMatch(/too short/);
    expect(weak(["characters"]).message).toMatch(/special character/);
    expect(weak().message).toMatch(/too easy to guess/);
  });

  it("blames the email only for email validation errors", () => {
    const invalid = (message: string) => explain({ code: "validation_failed", status: 400, message });
    expect(invalid("Unable to validate email address: invalid format").field).toBe("email");
    expect(invalid("Something else").field).toBeUndefined();
  });

  it("never shows raw text for unknown errors", () => {
    expect(explain(new Error("JSON parse failed at 0")).message).toBe("fallback");
    expect(explain({ code: "brand_new_code", status: 400, message: "raw" }).message).toBe("fallback");
    expect(explain(null).message).toBe("fallback");
  });

  it("says how long to wait between two emails", () => {
    const message = "For security purposes, you can only request this after 24 seconds.";
    expect(explain({ code: "over_email_send_rate_limit", status: 429, message }).message).toMatch(/Wait 24 seconds/);
  });

  it("blames the connection only when there was no response", () => {
    const name = "AuthRetryableFetchError";
    expect(explain({ name, status: 0, message: "raw" }).message).toMatch(/Check your connection/);
    expect(explain({ name, status: 500, message: "raw" }).message).toMatch(/on our side/);
  });

  it("hides only reset errors that would show an account exists", () => {
    expect(mayRevealAccount({ status: 500, name: "AuthRetryableFetchError" })).toBe(true);
    expect(mayRevealAccount({ status: 429, code: "over_email_send_rate_limit" })).toBe(false);
    expect(mayRevealAccount({ status: 0, name: "AuthRetryableFetchError" })).toBe(false);
    expect(mayRevealAccount({ status: 400, code: "validation_failed" })).toBe(false);
  });
});

describe("redirects from Google, Apple and email links", () => {
  it("prefers the specific code, so a refusal isn't taken for a cancel", () => {
    expect(redirectErrorCode({})).toBe("");
    expect(isCancelledSignIn(redirectErrorCode({ error: "access_denied" }))).toBe(true);
    expect(isCancelledSignIn(redirectErrorCode({ error: "access_denied", error_code: "user_banned" }))).toBe(false);
  });

  it("maps codes to our own copy", () => {
    expect(oauthErrorMessage({ code: "access_denied" })).toMatch(/cancelled/);
    expect(oauthErrorMessage({ code: "otp_expired" })).toMatch(/link has expired/);
    expect(oauthErrorMessage({ code: "bad_oauth_state" })).toMatch(/try again/);
    expect(oauthErrorMessage({ code: "signup_disabled" })).toMatch(/invite-only/);
    expect(oauthErrorMessage({ code: "<b>call 555</b>" })).toMatch(/We couldn't sign you in that way/);
  });
});

describe("accessRequestMailto", () => {
  it("builds a mailto to the support address only", () => {
    expect(accessRequestMailto("hello@booklod.app")).toMatch(/^mailto:hello@booklod\.app\?subject=Booklod%20access%20request&body=/);
    expect(accessRequestMailto("a?cc=x@y.z")).toMatch(/^mailto:a%3Fcc%3Dx@y\.z\?subject=/);
    expect(accessRequestMailto("")).toBeNull();
    expect(accessRequestMailto(undefined)).toBeNull();
  });
});
