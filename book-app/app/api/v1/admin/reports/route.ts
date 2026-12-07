import { requireAdmin } from "../../../../../lib/api/auth";
import { parseReportListQuery } from "../../../../../lib/api/admin-validation";
import { handler, json, options } from "../../../../../lib/api/http";
import { listReports } from "../../../../../lib/api/services/reports";

export const OPTIONS = options;

/** GET /api/v1/admin/reports?status=open|resolved|all&limit=&offset= — newest first. */
export const GET = handler(async (request: Request) => {
  const { admin } = await requireAdmin(request);
  const query = parseReportListQuery(new URL(request.url).searchParams);
  return json(await listReports(admin, query));
});
