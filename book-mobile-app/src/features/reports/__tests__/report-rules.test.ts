import type { AdminReport, AdminReportList } from "@/types/booklod";
import { applyReportUpdate, mailtoUrl, reportLength, reportMessageError, reportSendError, reportsTabLabel } from "../report-rules";

const apiError = (code: string, message: string) => Object.assign(new Error(message), { name: "ApiRequestError", code });

const report = (id: string, status: AdminReport["status"] = "open"): AdminReport => ({
  id,
  kind: "bug",
  message: "The app closes by itself",
  platform: "android",
  appVersion: "1.0.0",
  status,
  createdAt: "2026-12-01T10:00:00Z",
  resolvedAt: status === "resolved" ? "2026-12-02T10:00:00Z" : null,
  user: { id: "u1", email: "sam@example.com", name: "Sam" },
});

describe("reportMessageError", () => {
  it("counts the message without the spaces around it", () => {
    expect(reportLength("  123456789 \n")).toBe(9);
    expect(reportMessageError("   ")).toMatch(/what happened/);
    expect(reportMessageError("  123456789 \n")).toMatch(/at least 10/);
    expect(reportMessageError(" 1234567890 ")).toBe("");
  });

  it("counts an emoji as one character", () => {
    expect(reportLength("📚📚")).toBe(2);
  });

  it("allows up to 2000 characters", () => {
    expect(reportMessageError(`${"a".repeat(2000)}  `)).toBe("");
    expect(reportMessageError("a".repeat(2001))).toMatch(/2000/);
  });
});

describe("reportSendError", () => {
  it("explains the hourly limit", () => {
    expect(reportSendError(apiError("rate_limited", "Too many requests. Try again in 40 minutes."))).toBe(
      "You can send up to 5 reports an hour. Too many requests. Try again in 40 minutes.",
    );
  });

  it("shows the API's own message for other API errors", () => {
    expect(reportSendError(apiError("invalid_request", "message is too short."))).toBe("message is too short.");
  });

  it("doesn't show a raw network error", () => {
    expect(reportSendError(new TypeError("Failed to fetch"))).toMatch(/Check your connection/);
  });
});

describe("mailtoUrl", () => {
  it("links to a normal address", () => {
    expect(mailtoUrl("sam@example.com")).toBe("mailto:sam@example.com");
    expect(mailtoUrl("sam+books@example.com")).toBe("mailto:sam%2Bbooks@example.com");
  });

  it("can't be used to add recipients or headers", () => {
    expect(mailtoUrl("a?bcc=x&body=y,z@example.com")).toBe("mailto:a%3Fbcc%3Dx%26body%3Dy%2Cz@example.com");
    expect(mailtoUrl("a@example.com?subject=hi")).toBe("mailto:a@example.com%3Fsubject%3Dhi");
    expect(mailtoUrl("a@example.com,b@example.com")).toBeNull();
    expect(mailtoUrl("a@example.com\r\nBcc: b")).toBeNull();
  });

  it("gives no link without an address", () => {
    expect(mailtoUrl(null)).toBeNull();
    expect(mailtoUrl("")).toBeNull();
    expect(mailtoUrl("not an email")).toBeNull();
  });
});

describe("reportsTabLabel", () => {
  it("adds the count once it's known", () => {
    expect([undefined, 0, 3, 250].map(reportsTabLabel)).toEqual(["Reports", "Reports (0)", "Reports (3)", "Reports (99+)"]);
  });
});

describe("applyReportUpdate", () => {
  const list: AdminReportList = { reports: [report("a"), report("b")], total: 30, openCount: 30 };

  it("drops a resolved report from the open list", () => {
    const next = applyReportUpdate(list, "open", report("a", "resolved"));
    expect(next.reports.map((r) => r.id)).toEqual(["b"]);
    expect(next).toMatchObject({ total: 29, openCount: 29 });
  });

  it("updates it in place in the full list", () => {
    const next = applyReportUpdate(list, "all", report("a", "resolved"));
    expect(next.reports.map((r) => r.status)).toEqual(["resolved", "open"]);
    expect(next).toMatchObject({ total: 30, openCount: 29 });
  });

  it("drops a reopened report from the resolved list and counts it as open", () => {
    const resolved: AdminReportList = { reports: [report("a", "resolved")], total: 1, openCount: 0 };
    expect(applyReportUpdate(resolved, "resolved", report("a"))).toEqual({ reports: [], total: 0, openCount: 1 });
  });

  it("only changes the open count of a page that doesn't have the report", () => {
    expect(applyReportUpdate(list, "open", report("z", "resolved"))).toEqual({ ...list, openCount: 29 });
  });
});
