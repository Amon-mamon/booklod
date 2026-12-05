// Jest-only stub for react-native-purchases (no native module in tests).
const PURCHASES_ERROR_CODE = { PURCHASE_CANCELLED_ERROR: "1" };
const PRODUCT_CATEGORY = { NON_SUBSCRIPTION: "NON_SUBSCRIPTION", SUBSCRIPTION: "SUBSCRIPTION", UNKNOWN: "UNKNOWN" };
const Purchases = {
  configure: jest.fn(),
  logIn: jest.fn(async () => ({ customerInfo: {}, created: false })),
  logOut: jest.fn(async () => ({})),
  isAnonymous: jest.fn(async () => true),
  getAppUserID: jest.fn(async () => "$RCAnonymousID:test"),
  getOfferings: jest.fn(async () => ({ all: {}, current: null })),
  getProducts: jest.fn(async () => []),
  purchasePackage: jest.fn(async () => ({})),
  purchaseStoreProduct: jest.fn(async () => ({})),
  restorePurchases: jest.fn(async () => ({})),
  showManageSubscriptions: jest.fn(async () => undefined),
  PURCHASES_ERROR_CODE,
  PRODUCT_CATEGORY,
};
module.exports = { __esModule: true, default: Purchases, PURCHASES_ERROR_CODE, PRODUCT_CATEGORY };
