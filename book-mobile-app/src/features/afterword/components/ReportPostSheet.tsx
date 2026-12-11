import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Banner, Choice } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { useSendPostReport } from "@/features/reports/hooks/useReports";
import { POST_REPORT_REASONS, reportSendError } from "@/features/reports/report-rules";
import { useToast } from "@/providers/ToastProvider";
import type { AfterwordPost, PostReportReason } from "@/types/booklod";

/** Asks why, then reports someone else's post to the moderators. */
export function ReportPostSheet({ post, onClose }: { post: AfterwordPost | null; onClose: () => void }) {
  const toast = useToast();
  const report = useSendPostReport();
  const [reason, setReason] = useState<PostReportReason | null>(null);

  function close() {
    setReason(null);
    report.reset();
    onClose();
  }

  async function send() {
    if (!post || !reason) return;
    try {
      await report.mutateAsync({ postId: post.id, reason });
      close();
      toast("Thanks. We'll review this post.");
    } catch {
      // Shown in the sheet below.
    }
  }

  return (
    <Sheet visible={Boolean(post)} onClose={close} dismissable={!report.isPending}>
      <AppText weight="semibold" size={16} style={{ marginBottom: 4 }}>
        Report post
      </AppText>
      <AppText style={{ marginBottom: 12 }}>What&apos;s wrong with it?</AppText>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {POST_REPORT_REASONS.map(({ value, label }) => (
          <Choice key={value} label={label} active={reason === value} onPress={() => setReason(value)} role="radio" style={styles.choice} />
        ))}
      </View>
      {report.error ? (
        <View style={{ marginTop: 12 }}>
          <Banner message={reportSendError(report.error)} />
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button label="Cancel" variant="outline" onPress={close} disabled={report.isPending} style={{ flex: 1 }} />
        <Button label="Report" variant="danger" onPress={send} disabled={!reason} loading={report.isPending} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  choice: { minHeight: 44 },
  actions: { flexDirection: "row", gap: 8, marginTop: 20 },
});
