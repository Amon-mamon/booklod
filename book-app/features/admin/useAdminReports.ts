"use client";
import { useCallback, useEffect, useState } from "react";
import { applyReportUpdate } from "../reports/report-rules";
import type { AdminReportList, ReportFilter, ReportStatus } from "../reports/types";
import { ApiRequestError } from "../shared/api-client";
import { getErrorMessage } from "../shared/types";
import { adminApi } from "./admin-api";
import { PAGE_SIZE } from "./admin-ui";

interface View {
  filter: ReportFilter;
  offset: number;
}

/** Lives in AdminPage, not in the tab, so the tab can show the open count before it's opened. */
export function useAdminReports() {
  const [{ filter, offset }, setView] = useState<View>({ filter: "open", offset: 0 });
  const [loaded, setLoaded] = useState<(AdminReportList & View) | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    adminApi
      .listReports(filter, PAGE_SIZE, offset)
      .then((list) => {
        if (!active) return;
        setError("");
        // The last report on this page is gone: step back a page.
        if (list.reports.length === 0 && offset > 0) setView({ filter, offset: Math.max(0, offset - PAGE_SIZE) });
        else setLoaded({ ...list, filter, offset });
      })
      .catch((e: unknown) => {
        if (!active) return;
        // No longer an admin: don't leave people's reports on screen.
        if (e instanceof ApiRequestError && e.status === 403) setLoaded(null);
        setError(getErrorMessage(e, "Unable to load reports."));
      });
    return () => {
      active = false;
    };
  }, [filter, offset, reloadKey]);

  const reload = useCallback(() => {
    setError("");
    setReloadKey((k) => k + 1);
  }, []);

  const show = (next: View) => {
    setError("");
    setView(next);
  };

  /** Changes the list right away, then reloads it quietly to fill the page. Throws if it fails. */
  const setStatus = async (id: string, status: ReportStatus) => {
    const { report } = await adminApi.setReportStatus(id, status);
    setLoaded((list) => list && applyReportUpdate(list, list.filter, report));
    reload();
  };

  // What's loaded may still be the previous filter or page, or a page that was just emptied.
  const isCurrent = loaded?.filter === filter && loaded.offset === offset;
  const list = loaded && isCurrent && (loaded.reports.length > 0 || loaded.total === 0) ? loaded : null;

  return {
    filter,
    offset,
    list,
    loading: !list && !error,
    error,
    openCount: loaded?.openCount,
    setFilter: (next: ReportFilter) => next !== filter && show({ filter: next, offset: 0 }),
    setOffset: (next: number) => show({ filter, offset: next }),
    setStatus,
    reload,
  };
}

export type AdminReports = ReturnType<typeof useAdminReports>;
