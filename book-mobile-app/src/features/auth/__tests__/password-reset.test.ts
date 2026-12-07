import { createPasswordReset } from "../password-reset";

const input = { email: "reader@example.com", code: "12345678", password: "new-password" };
const ok = { data: {}, error: null };
const failure = (code: string) => ({ data: {}, error: Object.assign(new Error(code), { code, status: 422 }) });

function setup(codeType: "recovery" | "email" = "recovery") {
  const calls: string[] = [];
  const track = (name: string, result: unknown = ok) =>
    jest.fn(async (..._args: unknown[]) => {
      calls.push(name);
      return result;
    });
  const auth = {
    verifyOtp: track("verifyOtp"),
    updateUser: track("updateUser"),
    signInWithPassword: track("proveCurrentPassword"),
    signOut: jest.fn(async ({ scope }: { scope: string }): Promise<unknown> => {
      calls.push(`signOut:${scope}`);
      return ok;
    }),
  };
  const createTemporaryAuth = jest.fn(() => auth as never);
  const signIn = jest.fn(async () => {
    calls.push("signIn");
  });
  return { calls, auth, createTemporaryAuth, signIn, reset: createPasswordReset({ codeType, createTemporaryAuth, signIn }) };
}

describe("createPasswordReset", () => {
  it("verifies, saves the password, ends old sessions, then signs in on the main client", async () => {
    const { calls, auth, signIn, reset } = setup();
    await expect(reset.submit(input)).resolves.toBe("signed-in");
    expect(calls).toEqual(["verifyOtp", "updateUser", "signOut:global", "signIn"]);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: input.email, token: input.code, type: "recovery" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: input.password });
    expect(signIn).toHaveBeenCalledWith(input.email, input.password);
    expect(reset.isVerified()).toBe(false);
  });

  it("stops at a wrong code and verifies again next time", async () => {
    const { calls, auth, reset } = setup();
    auth.verifyOtp.mockResolvedValueOnce(failure("otp_expired"));
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "otp_expired" });
    expect(calls).toEqual([]);
    expect(reset.isVerified()).toBe(false);
    await expect(reset.submit(input)).resolves.toBe("signed-in");
    expect(auth.verifyOtp).toHaveBeenCalledTimes(2);
  });

  it("retries with another password without using the code twice", async () => {
    const { auth, createTemporaryAuth, reset } = setup();
    auth.updateUser.mockResolvedValueOnce(failure("weak_password"));
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "weak_password" });
    expect(reset.isVerified()).toBe(true);
    await expect(reset.submit({ ...input, code: "", password: "better-password" })).resolves.toBe("signed-in");
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(createTemporaryAuth).toHaveBeenCalledTimes(1);
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password: "better-password" });
  });

  it.each(["discard", "email change"])("drops the verified client on %s", async (reason) => {
    const { calls, auth, reset } = setup();
    auth.updateUser.mockResolvedValueOnce(failure("same_password"));
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "same_password" });
    if (reason === "discard") reset.discard();
    await reset.submit(reason === "discard" ? input : { ...input, email: "other@example.com" });
    expect(auth.verifyOtp).toHaveBeenCalledTimes(2);
    expect(calls).toContain("signOut:local");
  });

  it("doesn't keep the client when cancelled during the request", async () => {
    const { auth, reset } = setup();
    auth.updateUser.mockImplementationOnce(async () => {
      reset.discard();
      return failure("weak_password");
    });
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "weak_password" });
    expect(reset.isVerified()).toBe(false);
  });

  it("asks for a new code when the temporary session is gone", async () => {
    const { auth, reset } = setup();
    auth.updateUser.mockResolvedValueOnce(failure("session_not_found"));
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "session_not_found" });
    expect(reset.isVerified()).toBe(false);
  });

  it("doesn't sign in when cancelled after the password was saved", async () => {
    const { auth, signIn, reset } = setup();
    auth.signOut.mockImplementationOnce(async () => {
      reset.discard();
      return ok;
    });
    await expect(reset.submit(input)).resolves.toBe("sign-in-needed");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("confirming a sign-up sets the typed password before signing in", async () => {
    const { calls, auth, reset } = setup("email");
    await expect(reset.submit(input)).resolves.toBe("signed-in");
    expect(calls).toEqual(["verifyOtp", "updateUser", "signOut:global", "signIn"]);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: input.email, token: input.code, type: "email" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: input.password });
  });

  it("accepts an unchanged password when confirming a sign-up", async () => {
    const { auth, reset } = setup("email");
    auth.updateUser.mockResolvedValueOnce(failure("same_password"));
    await expect(reset.submit(input)).resolves.toBe("signed-in");
  });

  it("keeps an older weak password when confirming, if it is really the account's password", async () => {
    const { calls, auth, reset } = setup("email");
    auth.updateUser.mockResolvedValueOnce(failure("weak_password"));
    await expect(reset.submit({ ...input, password: "old123" })).resolves.toBe("signed-in");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: input.email, password: "old123" });
    expect(calls.slice(-2)).toEqual(["signOut:global", "signIn"]);
  });

  it("doesn't finish confirming with a weak password when someone else's is set", async () => {
    const { auth, signIn, reset } = setup("email");
    auth.updateUser.mockResolvedValueOnce(failure("weak_password"));
    auth.signInWithPassword.mockResolvedValueOnce(failure("invalid_credentials"));
    await expect(reset.submit(input)).rejects.toMatchObject({ code: "weak_password" });
    expect(signIn).not.toHaveBeenCalled();
    expect(reset.isVerified()).toBe(true);
  });

  it("reports a saved password when the sign-in afterwards fails", async () => {
    const { signIn, reset } = setup();
    signIn.mockRejectedValueOnce(new Error("offline"));
    await expect(reset.submit(input)).resolves.toBe("sign-in-needed");
  });

  it.each(["returns an error", "throws"])("says old sessions may remain when the global sign-out %s", async (how) => {
    const { auth, signIn, reset } = setup();
    if (how === "throws") auth.signOut.mockRejectedValueOnce(new Error("offline"));
    else auth.signOut.mockResolvedValueOnce({ error: new Error("offline") });
    await expect(reset.submit(input)).resolves.toBe("old-sessions-may-remain");
    expect(signIn).not.toHaveBeenCalled();
    expect(reset.isVerified()).toBe(false);
  });
});
