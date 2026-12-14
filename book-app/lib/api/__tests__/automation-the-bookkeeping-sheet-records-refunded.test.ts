import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth", () => ({
  createServiceClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          gt: vi.fn(() => ({
            gte: vi.fn(() => ({
              lte: vi.fn(() => ({
                order: vi.fn(() => ({
                  order: vi.fn(() => ({
                    limit: vi.fn(async () => ({
                      data: [{
                        id: "11111111-1111-4111-8111-111111111111",
                        transaction_id: "transaction-101",
                        plan_id: "slots_15",
                        slots: 15,
                        store: "app_store",
                        purchased_at: "2026-01-15T09:00:00.000Z",
                        refunded_at: "2026-01-16T09:00:00.000Z",
                      }],
                      error: null,
                    })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
    })),
  })),
}));

import { GET } from "../../../app/api/automation/the-bookkeeping-sheet-records-refunded/route";

describe("GET /api/automation/the-bookkeeping-sheet-records-refunded", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the data", async () => {
    vi.stubEnv("AUTOMATION_SECRET", "a".repeat(32));
    const url = "http://localhost/api/automation/the-bookkeeping-sheet-records-refunded";
    const response = await GET(new Request(url, { headers: { authorization: `Bearer ${"a".repeat(32)}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [{
        id: "11111111-1111-4111-8111-111111111111",
        transactionId: "transaction-101",
        planId: "slots_15",
        slots: 15,
        store: "app_store",
        purchasedAt: "2026-01-15T09:00:00.000Z",
        refundedAt: "2026-01-16T09:00:00.000Z",
      }],
    });
  });
});
