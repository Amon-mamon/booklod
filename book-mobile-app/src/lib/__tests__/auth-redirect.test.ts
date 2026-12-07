import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { getAuthRedirectUrl } from "../auth-redirect";

jest.mock("expo", () => ({ isRunningInExpoGo: jest.fn() }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { executionEnvironment: "bare", expoConfig: {} } }));
jest.mock("expo-linking", () => ({ createURL: (path: string) => `booklod://${path}` }));

function setup(expoGo: boolean, hostUri?: string) {
  jest.mocked(isRunningInExpoGo).mockReturnValue(expoGo);
  (Constants.expoConfig as { hostUri?: string }).hostUri = hostUri;
}

describe("getAuthRedirectUrl", () => {
  it("uses the app scheme outside Expo Go, even with a dev server", () => {
    setup(false, "192.168.1.2:8081");
    expect(getAuthRedirectUrl()).toBe("booklod://auth/callback");
  });

  it("uses exps for an Expo Go tunnel that reports itself as bare", () => {
    setup(true, "c-booklod-x.on.expo.app");
    expect(getAuthRedirectUrl()).toBe("exps://c-booklod-x.on.expo.app/--/auth/callback");
  });

  it("uses exp for an Expo Go LAN address", () => {
    setup(true, "192.168.1.2:8081");
    expect(getAuthRedirectUrl()).toBe("exp://192.168.1.2:8081/--/auth/callback");
  });
});
