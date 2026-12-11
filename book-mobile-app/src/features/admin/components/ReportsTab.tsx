import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Flag } from "lucide-react-native";
import { ApiRequestError, errorMessage } from "@/api/client";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Banner, Card, Choice, EmptyState, LoadingView, Pill } from "@/components/ui/primitives";
import { REPORT_FILTERS, REPORT_KIND_LABELS, REPORT_PLATFORM_LABELS, mailtoUrl } from "@/features/reports/report-rules";
import { useToast } from "@/providers/ToastProvider";
import { C, radius } from "@/theme";
import type { AdminReport, ReportFilter } from "@/types/booklod";
import { ADMIN_PAGE_SIZE, useAdminReports, useSetReportStatus } from "../hooks/useAdmin";

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ReportsTab() {
  const [filter, setFilter] = useState<ReportFilter>("open");
  const [offset, setOffset] = useState(0);
  const { data, error, refetch } = useAdminReports(filter, offset);
  const total = data?.total ?? 0;

  // The last report on this page is gone: step back a page.
  if (data && data.reports.length === 0 && offset > 0) setOffset(Math.max(0, offset - ADMIN_PAGE_SIZE));

  // A page that was just emptied is about to be refilled, so it isn't "no reports".
  // No longer an admin: don't leave people's reports on screen.
  const forbidden = error instanceof ApiRequestError && error.status === 403;
  const list = data && !forbidden && (data.reports.length > 0 || data.total === 0) ? data : null;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.filters}>
        {REPORT_FILTERS.map(({ value, label }) => (
          <Choice
            key={value}
            label={label}
            active={filter === value}
            onPress={() => {
              setFilter(value);
              setOffset(0);
            }}
            rounded="pill"
            small
          />
        ))}
      </View>
      {error ? <Banner message={errorMessage(error, "Unable to load reports.")} onRetry={refetch} /> : null}
      {!list ? (
        error ? null : <LoadingView />
      ) : list.reports.length === 0 ? (
        <EmptyState icon={Flag} title={REPORT_FILTERS.find((f) => f.value === filter)?.empty ?? ""} />
      ) : (
        list.reports.map((report) => <ReportCard key={report.id} report={report} />)
      )}
      {list && total > ADMIN_PAGE_SIZE ? (
        <View style={styles.pager}>
          <Button label="Prev" variant="outline" small disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - ADMIN_PAGE_SIZE))} />
          <AppText size={12} color={C.muted}>
            {offset + 1}–{Math.min(offset + ADMIN_PAGE_SIZE, total)} of {total}
          </AppText>
          <Button label="Next" variant="outline" small disabled={offset + ADMIN_PAGE_SIZE >= total} onPress={() => setOffset(offset + ADMIN_PAGE_SIZE)} />
        </View>
      ) : null}
    </ScrollView>
  );
}

function ReportCard({ report }: { report: AdminReport }) {
  const toast = useToast();
  const setStatus = useSetReportStatus();
  const isOpen = report.status === "open";
  const { name, email } = report.user;
  const mailto = mailtoUrl(email);

  async function toggle() {
    try {
      await setStatus.mutateAsync({ id: report.id, status: isOpen ? "resolved" : "open" });
      toast(isOpen ? "Report marked as resolved" : "Report reopened");
    } catch {
      // Shown on the card below.
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.pills}>
        <Pill color={report.kind === "bug" ? C.orangeT : C.navyT} textColor={C.navy}>
          {REPORT_KIND_LABELS[report.kind]}
        </Pill>
        {!isOpen ? (
          <Pill color={C.greenT} textColor={C.navy}>
            Resolved
          </Pill>
        ) : null}
      </View>
      {/* Written by a user: plain text only. */}
      <AppText selectable style={{ lineHeight: 21 }}>
        {report.message}
      </AppText>
      {report.post ? (
        <View style={styles.post}>
          <AppText weight="semibold" size={12}>
            Post by {report.post.authorName || "No name"} about {report.post.bookTitle}
          </AppText>
          <AppText selectable style={{ lineHeight: 21, marginTop: 4 }}>
            {report.post.body}
          </AppText>
        </View>
      ) : null}
      <View style={{ marginTop: 12 }}>
        <AppText size={12}>
          {report.kind === "post" ? "Reported by " : ""}
          {name || "No name"}
        </AppText>
        {mailto ? (
          <Pressable
            onPress={() => Linking.openURL(mailto).catch(() => toast("Couldn't open an email app.", "error"))}
            accessibilityRole="link"
            accessibilityLabel={`Email ${email}`}
            style={styles.email}
          >
            <AppText size={12} style={{ textDecorationLine: "underline" }}>
              {email}
            </AppText>
          </Pressable>
        ) : (
          <AppText size={12}>{email || "No email"}</AppText>
        )}
        <AppText size={12}>
          {REPORT_PLATFORM_LABELS[report.platform]}
          {report.appVersion ? ` ${report.appVersion}` : ""} · {fmtDateTime(report.createdAt)}
        </AppText>
        {report.resolvedAt ? <AppText size={12}>Resolved {fmtDateTime(report.resolvedAt)}</AppText> : null}
      </View>
      <View style={{ marginTop: 12 }}>
        {setStatus.error ? <Banner message={errorMessage(setStatus.error, "Unable to update that report.")} /> : null}
        <Button label={isOpen ? "Mark as resolved" : "Reopen"} variant="outline" onPress={toggle} loading={setStatus.isPending} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", gap: 8, marginBottom: 12 },
  card: { padding: 16, marginBottom: 12 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  post: { marginTop: 8, padding: 12, borderRadius: radius.md, backgroundColor: C.cream },
  email: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
});
