import { useState } from "react";
import { Linking, View } from "react-native";
import { errorMessage } from "@/api/client";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { ReportForm } from "@/features/reports/components/ReportForm";
import { useSendReport } from "@/features/reports/hooks/useReports";
import { EMPTY_REPORT } from "@/features/reports/report-rules";
import { C, radius } from "@/theme";

interface SheetProps {
  visible: boolean;
  onClose: () => void;
}

export function DeleteDataSheet({ visible, onClose, onConfirm }: SheetProps & { onConfirm: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canDelete = text.trim().toUpperCase() === "DELETE";

  function close() {
    setText("");
    setError("");
    onClose();
  }

  return (
    <Sheet visible={visible} onClose={close} dismissable={!busy}>
      <AppText weight="semibold" size={16} style={{ marginBottom: 8 }}>
        Delete your Booklod data?
      </AppText>
      <AppText color={C.muted} style={{ lineHeight: 21, marginBottom: 12 }}>
        This permanently removes your library, reading history, and profile. Your Google/Apple account is not affected. Type DELETE below to confirm.
      </AppText>
      <View accessibilityRole="alert" style={{ backgroundColor: C.orangeT, borderRadius: radius.sm, padding: 10, marginBottom: 12 }}>
        <AppText size={12} style={{ lineHeight: 18 }}>
          Deleting your account does not cancel a Booklod Premium subscription. Cancel it first in your App Store or Google Play account, or you may still be charged.
        </AppText>
      </View>
      <TextField value={text} onChangeText={setText} placeholder="DELETE" autoCapitalize="characters" accessibilityLabel="Type DELETE to confirm" />
      {error ? (
        <AppText size={12} color={C.danger} style={{ marginTop: 8 }}>
          {error}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 20 }}>
        <Button label="Cancel" variant="outline" onPress={close} disabled={busy} style={{ flex: 1 }} />
        <Button
          label="Delete"
          variant="danger"
          disabled={!canDelete}
          loading={busy}
          style={{ flex: 1 }}
          onPress={async () => {
            setBusy(true);
            setError("");
            try {
              await onConfirm();
            } catch (e) {
              setError(errorMessage(e, "Unable to delete your Booklod data."));
              setBusy(false);
            }
          }}
        />
      </View>
    </Sheet>
  );
}

const HELP_ITEMS = [
  { title: "Adding a book", body: "Tap the + button, search by title, and select a match — or enter details manually." },
  { title: "Tracking what you own", body: "Set a book's ownership to Have It, Lent Out, Given Away, or No Longer Have It from its detail page." },
  { title: "Your reading digest", body: "The Digest tab shows what you've finished, what's in progress, and a month-by-month view." },
];

export type SupportView = "help" | "report";

interface SupportSheetProps extends SheetProps {
  view: SupportView;
  onReport: () => void;
  supportEmail?: string;
}

/**
 * Help & Support and "Report a problem". They share one sheet because iOS can fail to
 * open a second modal while the first is closing.
 */
export function SupportSheet({ visible, onClose, view, onReport, supportEmail }: SupportSheetProps) {
  // Kept here so an unsent report is still there after closing the sheet.
  const [draft, setDraft] = useState(EMPTY_REPORT);
  const send = useSendReport();
  return (
    <Sheet visible={visible} onClose={onClose} dismissable={!send.isPending}>
      {view === "report" ? (
        <ReportForm draft={draft} onDraftChange={setDraft} onSend={send.mutateAsync} sending={send.isPending} onClose={onClose} />
      ) : (
        <HelpContent onClose={onClose} onReport={onReport} supportEmail={supportEmail} />
      )}
    </Sheet>
  );
}

function HelpContent({ onClose, onReport, supportEmail }: Pick<SupportSheetProps, "onClose" | "onReport" | "supportEmail">) {
  return (
    <>
      <AppText weight="semibold" size={16} style={{ marginBottom: 12 }}>
        Help & Support
      </AppText>
      <View style={{ gap: 12 }}>
        {HELP_ITEMS.map((it) => (
          <View key={it.title}>
            <AppText weight="medium">{it.title}</AppText>
            <AppText size={12} color={C.muted} style={{ marginTop: 2 }}>
              {it.body}
            </AppText>
          </View>
        ))}
        {supportEmail ? (
          <View>
            <AppText weight="medium">Still stuck?</AppText>
            <AppText size={12} color={C.green} style={{ marginTop: 2 }} onPress={() => Linking.openURL(`mailto:${supportEmail}`)}>
              Email {supportEmail}
            </AppText>
          </View>
        ) : null}
      </View>
      <Button label="Report a problem" variant="outline" onPress={onReport} style={{ marginTop: 20 }} />
      <Button label="Close" variant="navy" onPress={onClose} style={{ marginTop: 8 }} />
    </>
  );
}
