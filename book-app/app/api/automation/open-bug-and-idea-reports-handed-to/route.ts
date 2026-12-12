// Environment variable needed: AUTOMATION_SECRET
// What it is: a private key, so that only your workflow can call this address.
// Already have it? Use that same key and do not make a new one.
// Where to get it: open a terminal, run openssl rand -hex 32, and copy the text it prints. That text is your key.
// No terminal? Use the password generator in a password manager and make one with 64 letters and numbers.
// Where to put it: your app's hosting settings (environment variables), and the same key in your workflow.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "../../../../lib/api/auth";
import { handler } from "../../../../lib/api/http";
import { listReports } from "../../../../lib/api/services/reports";

export const GET = handler(async (request: Request) => {
  const automationSecret = process.env.AUTOMATION_SECRET ?? "";
  if (automationSecret.length < 32) return Response.json({ error: "Not set up" }, { status: 503 });
  const keyHash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(keyHash(request.headers.get("authorization") ?? ""), keyHash(`Bearer ${automationSecret}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await listReports(createServiceClient(), { status: "open", limit: 200, offset: 0 });
  const rows = result.reports.filter((row) => row.kind !== "post").toSorted((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const items = rows.slice(0, 100).map((row) => ({
    kind: row.kind,
    message: row.message,
    platform: row.platform,
    appVersion: row.appVersion,
    createdAt: row.createdAt,
  }));
  return Response.json({ items });
});
