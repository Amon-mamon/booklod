import { createServiceClient, requireUserForWrite } from "../../../../lib/api/auth";
import { handler, json, options, readJson } from "../../../../lib/api/http";
import { RATE_LIMITS, rateLimit } from "../../../../lib/api/rate-limit";
import { createReport } from "../../../../lib/api/services/reports";
import { parseReport } from "../../../../lib/api/validation";

export const OPTIONS = options;

// A 2000-character message is at most ~24 KB of JSON, even fully escaped.
const REPORT_BODY_BYTES = 64 * 1024;

/**
 * POST /api/v1/reports — { report: { kind, message, platform, appVersion? } }.
 * To report an Afterword post: { report: { kind: "post", postId, reason, platform, appVersion? } }.
 * Open to every signed-in user: no plan or Read-Only Mode check on purpose.
 * Invalid reports don't count towards the hourly limit.
 */
export const POST = handler(async (request: Request) => {
  const { user } = await requireUserForWrite(request);
  const body = (await readJson(request, REPORT_BODY_BYTES)) as { report?: unknown } | null;
  const report = parseReport(body?.report);
  await rateLimit(RATE_LIMITS.report, user.id);
  return json({ report: await createReport(createServiceClient(), user.id, report) }, 201);
});
