import type PurchasesType from "react-native-purchases";

// Make purchases "available": a key, a native platform, not Expo Go.
jest.mock("@/config/env", () => ({ env: { revenueCatIosKey: "appl_test", revenueCatAndroidKey: "goog_test" } }));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "standalone", expoConfig: {} },
  ExecutionEnvironment: { StoreClient: "storeClient", Standalone: "standalone", Bare: "bare" },
}));

let mocked: jest.Mocked<typeof PurchasesType>;
const pkg = { identifier: "$rc_annual", product: { identifier: "bookload_premium_yearly" } } as never;

type PurchasesModule = typeof import("../purchases");
function loadModule(): PurchasesModule {
  let mod!: PurchasesModule;
  // Fresh module state (configured/identity) per test, sharing one SDK mock with it.
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    mocked = require("react-native-purchases").default;
    mod = require("../purchases");
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return mod;
}


describe("purchase identity checks", () => {
  it("refuses to open the store sheet when RevenueCat stays on another user", async () => {
    const p = loadModule();
    expect(p.purchasesAvailable).toBe(true);
    await p.setPurchasesUser("user-a");
    // Switching to B fails, so RevenueCat is still A.
    mocked.logIn.mockRejectedValue(new Error("network"));
    mocked.getAppUserID.mockResolvedValue("user-a");
    await p.setPurchasesUser("user-b");

    await expect(p.buy({ kind: "premium", pkg }, "user-b")).rejects.toThrow(p.ACCOUNT_MISMATCH_MESSAGE);
    expect(mocked.logIn).toHaveBeenLastCalledWith("user-b"); // retried once
    expect(mocked.logIn).toHaveBeenCalledTimes(2);
    expect(mocked.purchasePackage).not.toHaveBeenCalled();
    await expect(p.restore("user-b")).rejects.toThrow(p.ACCOUNT_MISMATCH_MESSAGE);
    expect(mocked.restorePurchases).not.toHaveBeenCalled();
  });

  it("purchases after a successful logIn retry", async () => {
    const p = loadModule();
    await p.setPurchasesUser("user-a");
    let current = "user-a";
    mocked.getAppUserID.mockImplementation(async () => current);
    mocked.logIn.mockImplementation(async (id: string) => {
      current = id;
      return { customerInfo: {}, created: false } as never;
    });

    await expect(p.buy({ kind: "premium", pkg }, "user-b")).resolves.toBe(true);
    expect(mocked.logIn).toHaveBeenCalledWith("user-b");
    expect(mocked.purchasePackage).toHaveBeenCalledTimes(1);
  });

  it("blocks purchases and restore while signed out", async () => {
    const p = loadModule();
    await p.setPurchasesUser(null);
    await expect(p.buy({ kind: "premium", pkg }, null)).rejects.toThrow(p.SIGNED_OUT_MESSAGE);
    await expect(p.restore(undefined)).rejects.toThrow(p.SIGNED_OUT_MESSAGE);
    expect(mocked.getAppUserID).not.toHaveBeenCalled();
    expect(mocked.purchasePackage).not.toHaveBeenCalled();
    expect(mocked.restorePurchases).not.toHaveBeenCalled();
  });

  it("treats a cancelled store sheet as not an error", async () => {
    const p = loadModule();
    await p.setPurchasesUser("user-a");
    mocked.getAppUserID.mockResolvedValue("user-a");
    mocked.purchasePackage.mockRejectedValueOnce({ code: "1", userCancelled: true });
    await expect(p.buy({ kind: "premium", pkg }, "user-a")).resolves.toBe(false);
  });
});
