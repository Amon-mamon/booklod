import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const MISSING = "1f8fad5b-d9cb-469f-a165-70867728950e";
const SECRET = "0123456789abcdef0123456789abcdef";

const state = vi.hoisted(() => ({ clientKeys: [] as string[], libraryUserIds: [] as string[], authDown: false }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string) => {
    state.clientKeys.push(key);
    return {
      rpc: async () => ({ data: 0, error: null }),
      auth: {
        admin: {
          getUserById: async (id: string) => {
            if (state.authDown) return { data: { user: null }, error: { status: 500 } };
            return id === USER
              ? { data: { user: { id, email: "reader@example.com" } }, error: null }
              : { data: { user: null }, error: { status: 404 } };
          },
        },
      },
      from: () => ({
        select: () => ({
          eq: (_column: string, id: string) => ({
            maybeSingle: async () => {
              state.libraryUserIds.push(id);
              return {
                data: { books: [{ id: "b1", title: "Dune", readingStatus: "done", endDate: "2026-03-02" }], revision: 1 },
                error: null,
              };
            },
          }),
        }),
      }),
    };
  },
}));

import { GET } from "../../../app/api/v1/automation/digest/route";

function call(query: string, auth: string | null = `Bearer ${SECRET}`) {
  return GET(
    new Request(`http://localhost/api/v1/automation/digest${query}`, { headers: auth === null ? {} : { Authorization: auth } }),
  );
}

describe("GET /automation/digest", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    vi.stubEnv("AUTOMATION_SECRET", SECRET);
    state.clientKeys = [];
    state.libraryUserIds = [];
    state.authDown = false;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns that user's digest and sign-in email", async () => {
    const res = await call(`?userId=${USER}&year=2026`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({
      email: "reader@example.com",
      year: 2026,
      totals: { finished: 1, reading: 0, toRead: 0, lentOut: 0 },
    });
    expect(state.libraryUserIds).toEqual([USER]);
    expect(new Set(state.clientKeys)).toEqual(new Set(["service"]));
  });

  it("rejects a missing or wrong key without reading anything", async () => {
    for (const auth of [null, "", SECRET, "Bearer wrong", `Bearer ${SECRET}x`, "Bearer service"]) {
      expect((await call(`?userId=${USER}`, auth)).status).toBe(401);
    }
    expect(state.libraryUserIds).toEqual([]);
  });

  it("refuses everything when the key is unset or too short", async () => {
    for (const secret of ["", "short"]) {
      vi.stubEnv("AUTOMATION_SECRET", secret);
      expect((await call(`?userId=${USER}`, `Bearer ${secret}`)).status).toBe(500);
    }
    expect(state.libraryUserIds).toEqual([]);
  });

  it("returns 400 for a bad user id and 404 for an unknown one", async () => {
    for (const query of ["", "?userId=", "?userId=all"]) expect((await call(query)).status).toBe(400);
    expect((await call(`?userId=${MISSING}`)).status).toBe(404);
    expect(state.libraryUserIds).toEqual([]);
  });

  it("reports an auth outage as an error, not as a missing user", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.authDown = true;
    expect((await call(`?userId=${USER}`)).status).toBe(500);
  });
});
