import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../lib/api/auth", () => ({ createServiceClient: vi.fn(() => ({})) }));
vi.mock("../../../lib/api/services/reports", () => ({
  listReports: vi.fn(async () => ({
    reports: [
      { kind: "bug", message: "The app crashes on launch.", platform: "ios", appVersion: "1.2.3", status: "open", createdAt: "2026-01-15T09:00:00.000Z" },
      { kind: "idea", message: "Please add dark mode to the reader.", platform: "android", appVersion: null, status: "open", createdAt: "2026-01-16T09:00:00.000Z" },
      { kind: "post", message: "Spam or advertising", platform: "web", appVersion: null, status: "open", createdAt: "2026-01-17T09:00:00.000Z" },
    ],
    total: 3,
    openCount: 3,
  })),
}));

import { GET } from "../../../app/api/automation/open-bug-and-idea-reports-handed-to/route";

describe("GET /api/automation/open-bug-and-idea-reports-handed-to", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the data", async () => {
    vi.stubEnv("AUTOMATION_SECRET", "a".repeat(32));
    const url = "http://localhost/api/automation/open-bug-and-idea-reports-handed-to";
    const response = await GET(new Request(url, { headers: { authorization: `Bearer ${"a".repeat(32)}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [
      { kind: "idea", message: "Please add dark mode to the reader.", platform: "android", appVersion: null, createdAt: "2026-01-16T09:00:00.000Z" },
      { kind: "bug", message: "The app crashes on launch.", platform: "ios", appVersion: "1.2.3", createdAt: "2026-01-15T09:00:00.000Z" },
    ] });
  });
});
