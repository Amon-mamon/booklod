import { requireAdmin } from "../../../../../../lib/api/auth";
import { parseReportId, parseReportPatch } from "../../../../../../lib/api/admin-validation";
import { handler, json, options, readJson } from "../../../../../../lib/api/http";
import { setReportStatus } from "../../../../../../lib/api/services/reports";

type Context = { params: Promise<{ id: string }> };

export const OPTIONS = options;

/** PATCH /api/v1/admin/reports/:id — { status: "open" | "resolved" } */
export const PATCH = handler(async (request: Request, context: Context) => {
  const { admin } = await requireAdmin(request);
  const id = parseReportId((await context.params).id);
  const { status } = parseReportPatch(await readJson(request));
  return json({ report: await setReportStatus(admin, id, status) });
});
