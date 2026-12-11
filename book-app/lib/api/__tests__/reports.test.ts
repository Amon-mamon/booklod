import { beforeEach, describe, expect, it, vi } from "vitest";

const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER = "1f8fad5b-d9cb-469f-a165-70867728950e";
const POST = "bbbbbbbb-0000-4000-8000-000000000001";
const REPORT_1 = "aaaaaaaa-0000-4000-8000-000000000001";
const REPORT_2 = "aaaaaaaa-0000-4000-8000-000000000002";
const REPORT_3 = "aaaaaaaa-0000-4000-8000-000000000003";

type Row = {
  id: string;
  user_id: string;
  kind: string;
  message: string;
  platform: string;
  app_version: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
};

const state = vi.hoisted(() => ({
  userId: "",
  isAdmin: false,
  rows: [] as Record<string, unknown>[],
  insertError: null as unknown,
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  hits: {} as Record<string, number>,
  keys: [] as string[],
}));

// In-memory stand-in for public.reports and the functions in
// 20261207000002_reports.sql. The SQL itself is not exercised here.
vi.mock("@supabase/supabase-js", () => {
  const toReport = (r: Record<string, unknown>) => ({
    id: r.id,
    kind: r.kind,
    message: r.message,
    platform: r.platform,
    appVersion: r.app_version,
    status: r.status,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    user: { id: r.user_id, email: "reader@example.com", name: null },
  });
  return {
    createClient: (_url: string, key: string) => ({
      auth: {
        getUser: async (token: string) =>
          token === "good-token"
            ? { data: { user: { id: state.userId } }, error: null }
            : { data: { user: null }, error: { message: "invalid" } },
      },
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: async () => {
              if (table !== "reports" || key !== "service") return { data: null, error: { code: "42501" } };
              if (state.insertError) return { data: null, error: state.insertError };
              const saved = { id: "new-report", created_at: "2026-12-07T10:00:00+00:00", ...row };
              state.rows.push(saved);
              return { data: { id: saved.id, created_at: saved.created_at }, error: null };
            },
          }),
        }),
      }),
      rpc: async (name: string, args: Record<string, unknown>) => {
        state.rpcCalls.push({ name, args });
        if (name === "is_admin") return { data: state.isAdmin, error: null };
        if (key !== "service") return { data: null, error: { code: "42501" } };
        if (name === "rate_limit_hit") {
          const hitKey = String(args.p_key);
          state.keys.push(hitKey);
          state.hits[hitKey] = (state.hits[hitKey] ?? 0) + 1;
          return { data: state.hits[hitKey] > Number(args.p_limit) ? 1800 : 0, error: null };
        }
        if (name === "admin_list_reports") {
          const matching = state.rows
            .filter((r) => args.p_status === "all" || r.status === args.p_status)
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          const offset = Number(args.p_offset);
          return {
            data: {
              reports: matching.slice(offset, offset + Number(args.p_limit)).map(toReport),
              total: matching.length,
              openCount: state.rows.filter((r) => r.status === "open").length,
            },
            error: null,
          };
        }
        if (name === "admin_set_report_status") {
          const row = state.rows.find((r) => r.id === args.p_id);
          if (!row) return { data: null, error: null };
          row.status = args.p_status;
          row.resolved_at = args.p_status === "resolved" ? (row.resolved_at ?? "2026-12-07T12:00:00+00:00") : null;
          return { data: toReport(row), error: null };
        }
        return { data: null, error: { code: "42883", message: `unexpected ${name}` } };
      },
    }),
  };
});

import { GET as listReports } from "../../../app/api/v1/admin/reports/route";
import { PATCH as patchReport } from "../../../app/api/v1/admin/reports/[id]/route";
import { POST as postReport } from "../../../app/api/v1/reports/route";
import { parseReportId, parseReportListQuery, parseReportPatch } from "../admin-validation";
import { RATE_LIMITS, resetRateLimits } from "../rate-limit";
import { parseReport } from "../validation";

const valid = { kind: "bug", message: "The shelf does not load.", platform: "ios", appVersion: "1.2.0" };

function req(path: string, init: RequestInit = {}, token: string | null = "good-token") {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}
const send = (body: unknown, token?: string | null) =>
  postReport(req("/api/v1/reports", { method: "POST", body: JSON.stringify(body) }, token));
const list = (query = "", token?: string | null) => listReports(req(`/api/v1/admin/reports${query}`, {}, token));
const patch = (id: string, body: unknown, token?: string | null) =>
  patchReport(req(`/api/v1/admin/reports/${id}`, { method: "PATCH", body: JSON.stringify(body) }, token), {
    params: Promise.resolve({ id }),
  });

function row(id: string, day: number, status = "open"): Row {
  return {
    id,
    user_id: OTHER,
    kind: "idea",
    message: "Please add dark mode.",
    platform: "web",
    app_version: null,
    status,
    created_at: `2026-12-0${day}T00:00:00+00:00`,
    resolved_at: status === "resolved" ? "2026-12-05T00:00:00+00:00" : null,
  };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  Object.assign(state, { userId: USER, isAdmin: false, rows: [], insertError: null, rpcCalls: [], hits: {}, keys: [] });
  resetRateLimits();
});

describe("POST /reports", () => {
  it("needs a valid token", async () => {
    expect((await send({ report: valid }, null)).status).toBe(401);
    expect((await send({ report: valid }, "bad")).status).toBe(401);
    expect(state.rows).toHaveLength(0);
  });

  it("stores the report and returns only id and createdAt, without checking the plan", async () => {
    const res = await send({ report: { ...valid, message: "  <b>It broke</b> again \n" } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ report: { id: "new-report", createdAt: "2026-12-07T10:00:00+00:00" } });
    expect(state.rows[0]).toMatchObject({ user_id: USER, message: "<b>It broke</b> again", app_version: "1.2.0" });
    // Read-Only Mode and plans come from these; the route must never ask.
    const names = state.rpcCalls.map((c) => c.name);
    expect(names).not.toContain("my_plan");
    expect(names).not.toContain("plan_for_user");
  });

  it("takes the user from the token and ignores ids, status and dates in the body", async () => {
    const extra = { user_id: OTHER, userId: OTHER, id: REPORT_1, status: "resolved", resolved_at: "2020-01-01", created_at: "2020-01-01" };
    expect((await send({ ...extra, report: { ...valid, ...extra } })).status).toBe(201);
    expect(state.rows).toEqual([
      {
        id: "new-report",
        created_at: "2026-12-07T10:00:00+00:00",
        user_id: USER,
        kind: "bug",
        message: valid.message,
        platform: "ios",
        app_version: "1.2.0",
      },
    ]);
  });

  it("rejects bad bodies with 400 and oversized ones with 413", async () => {
    for (const body of [null, [], {}, valid, { report: [] }, { report: { ...valid, message: "short" } }]) {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("bad_request");
    }
    expect((await send({ report: { ...valid, message: "x".repeat(70 * 1024) } })).status).toBe(413);
    expect(state.rows).toHaveLength(0);
  });

  it("allows 5 reports an hour per user; invalid ones don't count", async () => {
    expect(RATE_LIMITS.report).toMatchObject({ limit: 5, windowMs: 3_600_000 });
    expect((await send({ report: { ...valid, message: "short" } })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await send({ report: valid })).status).toBe(201);
    const limited = await send({ report: valid });
    expect(limited.status).toBe(429);
    expect((await limited.json()).error).toEqual({
      code: "rate_limited",
      message: "Too many requests. Try again in 30 minutes.",
    });
    expect(state.rows).toHaveLength(5);
    expect(state.keys).toContain(`write:${USER}`);
    expect(state.keys).toContain(`report:${USER}`);

    state.userId = OTHER;
    expect((await send({ report: valid })).status).toBe(201);
  });

  it("never logs or returns the message when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.insertError = { code: "23502", message: "null value", details: `Failing row contains (${valid.message})` };
    const res = await send({ report: valid });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain(valid.message);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(valid.message);
    log.mockRestore();
  });
});

describe("POST /reports about an Afterword post", () => {
  const flag = { kind: "post", postId: POST, reason: "spam", platform: "web" };

  it("needs a valid token", async () => {
    expect((await send({ report: flag }, null)).status).toBe(401);
    expect(state.rows).toHaveLength(0);
  });

  it("stores the post, the reader from the token and the reason", async () => {
    expect((await send({ report: { ...flag, user_id: OTHER, message: "free text is ignored" } })).status).toBe(201);
    expect(state.rows[0]).toMatchObject({ kind: "post", post_id: POST, user_id: USER, message: "Spam or advertising" });
  });

  it("rejects a bad post id or reason", async () => {
    for (const bad of [{ postId: undefined }, { postId: "x" }, { reason: undefined }, { reason: "boring" }]) {
      expect((await send({ report: { ...flag, ...bad } })).status).toBe(400);
    }
    expect(state.rows).toHaveLength(0);
  });

  it("says so when the post was already reported or is gone", async () => {
    state.insertError = { code: "23505" };
    const again = await send({ report: flag });
    expect(again.status).toBe(409);
    expect((await again.json()).error.message).toMatch(/already reported/);
    state.insertError = { code: "23503" };
    expect((await send({ report: flag })).status).toBe(404);
  });
});

describe("admin reports", () => {
  beforeEach(() => {
    state.rows = [row(REPORT_1, 1), row(REPORT_2, 2, "resolved"), row(REPORT_3, 3)];
  });

  it("is admin-only", async () => {
    expect((await list("", null)).status).toBe(401);
    expect((await patch(REPORT_1, { status: "resolved" }, "bad")).status).toBe(401);
    expect((await list()).status).toBe(403);
    expect((await patch(REPORT_1, { status: "resolved" })).status).toBe(403);
    expect(state.rows[0].status).toBe("open");
    expect(state.rpcCalls.some((c) => c.name.startsWith("admin_"))).toBe(false);
  });

  it("filters by status (open by default), newest first, with total and openCount", async () => {
    state.isAdmin = true;
    const ids = async (query: string) => {
      const res = await list(query);
      expect(res.status).toBe(200);
      const body = await res.json();
      return { ids: body.reports.map((r: { id: string }) => r.id), total: body.total, openCount: body.openCount };
    };
    expect(await ids("")).toEqual({ ids: [REPORT_3, REPORT_1], total: 2, openCount: 2 });
    expect(await ids("?status=resolved")).toEqual({ ids: [REPORT_2], total: 1, openCount: 2 });
    expect(await ids("?status=all&limit=1&offset=1")).toEqual({ ids: [REPORT_2], total: 3, openCount: 2 });
    expect(await ids("?offset=50")).toEqual({ ids: [], total: 2, openCount: 2 });
    expect((await list("?status=closed")).status).toBe(400);
    expect((await list("?limit=201")).status).toBe(400);
  });

  it("resolves and reopens, setting and clearing resolvedAt", async () => {
    state.isAdmin = true;
    const resolved = await patch(REPORT_1.toUpperCase(), { status: "resolved" });
    expect(resolved.status).toBe(200);
    expect((await resolved.json()).report).toEqual({
      id: REPORT_1,
      kind: "idea",
      message: "Please add dark mode.",
      platform: "web",
      appVersion: null,
      status: "resolved",
      createdAt: "2026-12-01T00:00:00+00:00",
      resolvedAt: "2026-12-07T12:00:00+00:00",
      user: { id: OTHER, email: "reader@example.com", name: null },
    });
    const reopened = await (await patch(REPORT_1, { status: "open" })).json();
    expect(reopened.report).toMatchObject({ status: "open", resolvedAt: null });
  });

  it("returns 404 for an unknown id and 400 for a malformed id or status", async () => {
    state.isAdmin = true;
    const missing = await patch(USER, { status: "resolved" });
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe("not_found");
    expect((await patch("not-a-uuid", { status: "resolved" })).status).toBe(400);
    for (const body of [null, {}, { status: "all" }, { status: null }]) expect((await patch(REPORT_1, body)).status).toBe(400);
    expect(state.rows[0].status).toBe("open");
  });
});

describe("report validation", () => {
  it("checks message length after trimming, in characters", () => {
    const message = (text: unknown) => parseReport({ ...valid, message: text }).message;
    expect(message(`  ${"x".repeat(10)}  `)).toHaveLength(10);
    expect(message(` ${"x".repeat(2000)} `)).toHaveLength(2000);
    expect(() => message(`${"x".repeat(9)}     `)).toThrow(/10-2000/);
    expect(() => message("x".repeat(2001))).toThrow(/10-2000/);
    // Same count as char_length in Postgres: an emoji is one character.
    expect(() => message("😀".repeat(9))).toThrow(/10-2000/);
    expect(message("😀".repeat(10))).toBe("😀".repeat(10));
    for (const bad of [undefined, null, 1234567890, ["x".repeat(10)]]) expect(() => message(bad)).toThrow(/message/);
  });

  it("rejects text Postgres can't store", () => {
    expect(() => parseReport({ ...valid, message: "hello\u0000 world" })).toThrow(/invalid characters/);
    expect(() => parseReport({ ...valid, message: "hello \ud83d world" })).toThrow(/invalid characters/);
    expect(() => parseReport({ ...valid, appVersion: "1\u00002" })).toThrow(/invalid characters/);
  });

  it("requires a known kind and platform, and caps appVersion", () => {
    for (const kind of ["spam", "", null, undefined]) expect(() => parseReport({ ...valid, kind })).toThrow(/kind/);
    for (const platform of ["tv", "iOS", null, undefined]) expect(() => parseReport({ ...valid, platform })).toThrow(/platform/);
    expect(parseReport({ ...valid, appVersion: "v".repeat(40) }).appVersion).toHaveLength(40);
    expect(() => parseReport({ ...valid, appVersion: "v".repeat(41) })).toThrow(/appVersion/);
    expect(() => parseReport({ ...valid, appVersion: 1 })).toThrow(/appVersion/);
    for (const appVersion of [undefined, null, " "]) expect(parseReport({ ...valid, appVersion }).appVersion).toBeNull();
  });

  it("parses the admin query, id and patch", () => {
    expect(parseReportListQuery(new URLSearchParams())).toEqual({ status: "open", limit: 50, offset: 0 });
    for (const q of ["limit=-1", "limit=1.5", "limit=x", "offset=-1", "status=OPEN"]) {
      expect(() => parseReportListQuery(new URLSearchParams(q))).toThrow();
    }
    expect(parseReportId(REPORT_1.toUpperCase())).toBe(REPORT_1);
    expect(() => parseReportId(`${REPORT_1}x`)).toThrow(/report id/);
    expect(parseReportPatch({ status: "resolved", message: "edited" })).toEqual({ status: "resolved" });
  });
});
