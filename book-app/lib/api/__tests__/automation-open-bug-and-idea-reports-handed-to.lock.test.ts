import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../lib/api/services/reports", () => ({ AdminReport: vi.fn(), createReport: vi.fn(), FlaggedPost: vi.fn(), listFlaggedPosts: vi.fn(), listReports: vi.fn(), setReportStatus: vi.fn(), }));
vi.mock("../../../lib/api/validation", () => ({ allowedImageHost: vi.fn(), isValidBookId: vi.fn(), generateBookId: vi.fn(), parseBook: vi.fn(), requireEbookSource: vi.fn(), ProfilePatch: vi.fn(), displayNameError: vi.fn(), parseProfilePatch: vi.fn(), ReportInput: vi.fn(), parseReport: vi.fn(), parseLibraryReplace: vi.fn(), parseYear: vi.fn(), parseTimeZone: vi.fn(), parseSlideIndex: vi.fn(), RevenueCatWebhookEvent: vi.fn(), parseRevenueCatWebhook: vi.fn(), isUuid: vi.fn(), AfterwordBookInput: vi.fn(), parseAfterwordBook: vi.fn(), parseAfterwordPost: vi.fn(), parseAfterwordPostPatch: vi.fn(), parseAfterwordComment: vi.fn(), parseAfterwordCommentPatch: vi.fn(), }));
vi.mock("../../../lib/api/auth", () => ({ AuthContext: vi.fn(), createAnonClient: vi.fn(), readBearerToken: vi.fn(), requireUser: vi.fn(), requireUserForWrite: vi.fn(), createServiceClient: vi.fn(), isServiceRoleConfigured: vi.fn(), AdminContext: vi.fn(), requireAdmin: vi.fn(), checkIsAdmin: vi.fn(), }));
vi.mock("../../../lib/api/admin-validation", () => ({ parseUserId: vi.fn(), parsePlanId: vi.fn(), PlanRow: vi.fn(), parsePlanInput: vi.fn(), AdminUserCreate: vi.fn(), parseAdminUserCreate: vi.fn(), AdminUserPatch: vi.fn(), parseAdminUserPatch: vi.fn(), UserListQuery: vi.fn(), parseUserListQuery: vi.fn(), ReportStatus: vi.fn(), ReportListQuery: vi.fn(), parseReportId: vi.fn(), parseReportListQuery: vi.fn(), parseReportPatch: vi.fn(), SettingKey: vi.fn(), AppSettings: vi.fn(), parseSettingsPatch: vi.fn(), }));
vi.mock("../../../lib/api/services/admin", () => ({ AdminUserSummary: vi.fn(), listUsers: vi.fn(), getUser: vi.fn(), writeSubscription: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), deleteUser: vi.fn(), listAllPlans: vi.fn(), getPlan: vi.fn(), createPlan: vi.fn(), updatePlan: vi.fn(), deletePlan: vi.fn(), updateSettings: vi.fn(), }));

import { GET } from "../../../app/api/automation/open-bug-and-idea-reports-handed-to/route";

const url = "http://localhost/api/automation/open-bug-and-idea-reports-handed-to";
const key = "a".repeat(32);
const call = (authorization?: string) =>
  GET(new Request(url, authorization === undefined ? {} : { headers: { authorization } }));

describe("/api/automation/open-bug-and-idea-reports-handed-to key check", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("answers 503 when AUTOMATION_SECRET is not set", async () => {
    vi.stubEnv("AUTOMATION_SECRET", "");
    expect((await call(`Bearer ${key}`)).status).toBe(503);
  });

  it("answers 503 when AUTOMATION_SECRET is shorter than 32 characters", async () => {
    vi.stubEnv("AUTOMATION_SECRET", "a".repeat(31));
    expect((await call(`Bearer ${"a".repeat(31)}`)).status).toBe(503);
  });

  it("answers 401 without the authorization header", async () => {
    vi.stubEnv("AUTOMATION_SECRET", key);
    expect((await call()).status).toBe(401);
  });

  it("answers 401 with a wrong key", async () => {
    vi.stubEnv("AUTOMATION_SECRET", key);
    expect((await call(`Bearer ${"b".repeat(32)}`)).status).toBe(401);
  });

  it("answers 401 with the key but without Bearer", async () => {
    vi.stubEnv("AUTOMATION_SECRET", key);
    expect((await call(key)).status).toBe(401);
  });
});
