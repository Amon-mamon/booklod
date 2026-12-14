// Environment variable needed: AUTOMATION_SECRET
// What it is: a private key, so that only your workflow can call this address.
// Already have it? Use that same key and do not make a new one.
// Where to get it: open a terminal, run openssl rand -hex 32, and copy the text it prints. That text is your key.
// No terminal? Use the password generator in a password manager and make one with 64 letters and numbers.
// Where to put it: your app's hosting settings (environment variables), and the same key in your workflow.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "../../../../lib/api/auth";
import { handler, fromDatabaseError } from "../../../../lib/api/http";

export const GET = handler(async (request: Request) => {
  const automationKey = request.headers.get("authorization") ?? "";
  const automationSecret = process.env.AUTOMATION_SECRET ?? "";
  if (automationSecret.length < 32) return Response.json({ error: "Not set up" }, { status: 503, headers: { "Cache-Control": "private, no-store, max-age=0" } });
  const keyHash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(keyHash(automationKey), keyHash(`Bearer ${automationSecret}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "private, no-store, max-age=0" } });
  }

  const now = Date.now();
  const { data, error } = await createServiceClient()
    .from("purchases")
    .select("id, transaction_id, plan_id, slots, store, purchased_at, refunded_at")
    .eq("is_sandbox", false)
    .gt("slots", 0)
    .gte("refunded_at", new Date(now - 24 * 60 * 60 * 1000).toISOString())
    .lte("refunded_at", new Date(now).toISOString())
    .order("refunded_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(100);
  if (error) throw fromDatabaseError({ code: error.code }, "Unable to list refunded purchases.");
  const rows = data ?? [];
  const items = rows.slice(0, 100).map((row) => ({
    id: row.id,
    transactionId: row.transaction_id,
    planId: row.plan_id,
    slots: row.slots,
    store: row.store,
    purchasedAt: row.purchased_at,
    refundedAt: row.refunded_at,
  }));
  return Response.json({ items }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
});
