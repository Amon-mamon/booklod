import { oauthErrorMessage } from "@/features/auth/auth-errors";

const mockGoogle = { configure: jest.fn(), hasPlayServices: jest.fn(), signOut: jest.fn(), signIn: jest.fn() };
const mockEnv = { googleWebClientId: "" };
const mockPlatform = { OS: "android" };
const mockGetModule = jest.fn();
const mockPackageLoaded = jest.fn();

jest.mock("@/config/env", () => ({ env: mockEnv }));
jest.mock("react-native", () => ({ Platform: mockPlatform, TurboModuleRegistry: { get: mockGetModule } }));
jest.mock("@react-native-google-signin/google-signin", () => {
  mockPackageLoaded();
  return {
    GoogleSignin: mockGoogle,
    isErrorWithCode: (e: unknown) => typeof e === "object" && e !== null && "code" in e,
    statusCodes: { PLAY_SERVICES_NOT_AVAILABLE: "PLAY_SERVICES_NOT_AVAILABLE" },
  };
});

function load() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("../google-sign-in") as typeof import("../google-sign-in")).getGoogleIdToken;
}

beforeEach(() => {
  jest.resetModules();
  jest.resetAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  mockEnv.googleWebClientId = "web-client";
  mockPlatform.OS = "android";
  mockGetModule.mockReturnValue({});
  mockGoogle.hasPlayServices.mockResolvedValue(true);
  mockGoogle.signOut.mockResolvedValue(null);
});

describe("getGoogleIdToken", () => {
  it("returns the ID token and clears Google's saved account before and after", async () => {
    mockGoogle.signIn.mockResolvedValue({ type: "success", data: { idToken: "id-token" } });
    const getGoogleIdToken = load();
    await expect(getGoogleIdToken()).resolves.toEqual({ type: "success", idToken: "id-token" });
    await getGoogleIdToken();
    expect(mockGoogle.configure).toHaveBeenCalledTimes(1);
    expect(mockGoogle.configure).toHaveBeenCalledWith({ webClientId: "web-client" });
    expect(mockGoogle.signOut).toHaveBeenCalledTimes(4);
  });

  it("reports a cancelled picker", async () => {
    mockGoogle.signIn.mockResolvedValue({ type: "cancelled", data: null });
    await expect(load()()).resolves.toEqual({ type: "cancelled" });
  });

  it.each([
    ["on iOS", () => (mockPlatform.OS = "ios")],
    ["without a web client ID", () => (mockEnv.googleWebClientId = "")],
    ["when the build has no native module", () => mockGetModule.mockReturnValue(null)],
  ])("falls back to the browser %s, without loading the package", async (_name, arrange) => {
    arrange();
    await expect(load()()).resolves.toEqual({ type: "unavailable" });
    expect(mockPackageLoaded).not.toHaveBeenCalled();
  });

  it("falls back to the browser without Play services", async () => {
    mockGoogle.hasPlayServices.mockRejectedValue({ code: "PLAY_SERVICES_NOT_AVAILABLE" });
    await expect(load()()).resolves.toEqual({ type: "unavailable" });
    expect(mockGoogle.signIn).not.toHaveBeenCalled();
  });

  it("falls back to the browser on a Google Cloud mismatch only in released apps", async () => {
    mockGoogle.signIn.mockRejectedValue({ code: "10" });
    await expect(load()()).rejects.toEqual({ code: "10" });
    const globals = globalThis as unknown as { __DEV__: boolean };
    globals.__DEV__ = false;
    try {
      await expect(load()()).resolves.toEqual({ type: "unavailable" });
    } finally {
      globals.__DEV__ = true;
    }
  });

  it("shows the connection message when offline", async () => {
    mockGoogle.signIn.mockRejectedValue({ code: "7" });
    const error: unknown = await load()().catch((e: unknown) => e);
    expect(oauthErrorMessage(error)).toContain("Check your connection");
  });

  it("throws other errors and a missing token", async () => {
    mockGoogle.signIn.mockRejectedValueOnce({ code: "8" });
    await expect(load()()).rejects.toEqual({ code: "8" });
    mockGoogle.signIn.mockResolvedValueOnce({ type: "success", data: { idToken: null } });
    await expect(load()()).rejects.toThrow("ID token");
  });
});
