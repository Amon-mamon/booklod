import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth", () => ({ createAnonClient: vi.fn(), readBearerToken: vi.fn(), requireUser: vi.fn(), requireUserForWrite: vi.fn(), createServiceClient: vi.fn(), isServiceRoleConfigured: vi.fn(), requireAdmin: vi.fn(), checkIsAdmin: vi.fn(), }));

import { GET } from "../../../app/api/automation/the-bookkeeping-sheet-records-refunded/route";

const url = "http://localhost/api/automation/the-bookkeeping-sheet-records-refunded";
const key = "a".repeat(32);
const call = (authorization?: string) =>
  GET(new Request(url, authorization === undefined ? {} : { headers: { authorization } }));

describe("/api/automation/the-bookkeeping-sheet-records-refunded key check", () => {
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
