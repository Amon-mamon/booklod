import { useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { Check } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Banner, Choice, FieldLabel } from "@/components/ui/primitives";
import { TextField, type TextFieldRef } from "@/components/ui/TextField";
import { C, radius } from "@/theme";
import {
  EMPTY_REPORT,
  REPORT_KINDS,
  REPORT_KIND_LABELS,
  REPORT_MESSAGE_MAX,
  REPORT_MESSAGE_MIN,
  reportLength,
  reportMessageError,
  reportSendError,
  type ReportDraft,
} from "../report-rules";

interface ReportFormProps {
  draft: ReportDraft;
  onDraftChange: (draft: ReportDraft) => void;
  onSend: (draft: ReportDraft) => Promise<unknown>;
  sending: boolean;
  onClose: () => void;
}

const THANKS = "Your report was sent. It helps us make Booklod better.";

/** "Report a problem", shown inside a Sheet. */
export function ReportForm({ draft, onDraftChange, onSend, sending, onClose }: ReportFormProps) {
  const [sent, setSent] = useState(false);
  const [tried, setTried] = useState(false);
  const [sendError, setSendError] = useState("");
  const inFlight = useRef(false);
  const inputRef = useRef<TextFieldRef>(null);
  const messageError = tried ? reportMessageError(draft.message) : "";

  async function submit() {
    if (inFlight.current) return;
    setTried(true);
    setSendError("");
    const problem = reportMessageError(draft.message);
    if (problem) {
      inputRef.current?.focus();
      AccessibilityInfo.announceForAccessibility(problem);
      return;
    }
    inFlight.current = true;
    try {
      await onSend(draft);
      onDraftChange(EMPTY_REPORT);
      setSent(true);
      AccessibilityInfo.announceForAccessibility(`Thank you! ${THANKS}`);
    } catch (e) {
      const message = reportSendError(e);
      setSendError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      inFlight.current = false;
    }
  }

  if (sent) {
    return (
      <View style={{ paddingTop: 16 }}>
        <View style={styles.sentIcon}>
          <Check size={18} color={C.green} />
        </View>
        <AppText weight="semibold" size={16} accessibilityRole="header" style={{ textAlign: "center" }}>
          Thank you!
        </AppText>
        <AppText style={{ textAlign: "center", marginTop: 4 }}>{THANKS}</AppText>
        <Button label="Close" variant="navy" onPress={onClose} style={{ marginTop: 20 }} />
      </View>
    );
  }

  return (
    <>
      <AppText weight="semibold" size={16} accessibilityRole="header" style={{ marginBottom: 12 }}>
        Report a problem
      </AppText>
      <FieldLabel>What is it about?</FieldLabel>
      <View accessibilityRole="radiogroup" accessibilityLabel="What is it about?" style={{ gap: 6, marginBottom: 14 }}>
        {REPORT_KINDS.map((kind) => (
          <Choice
            key={kind}
            role="radio"
            label={REPORT_KIND_LABELS[kind]}
            active={draft.kind === kind}
            onPress={() => !sending && onDraftChange({ ...draft, kind })}
            style={{ minHeight: 44 }}
          />
        ))}
      </View>

      <FieldLabel>Your message</FieldLabel>
      <TextField
        ref={inputRef}
        multiline
        value={draft.message}
        onChangeText={(message) => onDraftChange({ ...draft, message })}
        editable={!sending}
        invalid={!!messageError}
        placeholder="What happened, and what did you expect to happen?"
        accessibilityLabel="Your message"
        accessibilityHint={`At least ${REPORT_MESSAGE_MIN} characters`}
        style={{ minHeight: 110, maxHeight: 180 }}
      />
      {messageError ? (
        <AppText size={12} color={C.danger} style={{ marginTop: 4 }}>
          {messageError}
        </AppText>
      ) : null}
      <View style={styles.count}>
        <AppText size={12}>At least {REPORT_MESSAGE_MIN} characters</AppText>
        <AppText size={12}>
          {reportLength(draft.message)} / {REPORT_MESSAGE_MAX}
        </AppText>
      </View>

      <View style={styles.note}>
        <AppText size={12} style={{ lineHeight: 18 }}>
          We&apos;ll also get your account email, app version and phone type (iPhone or Android). Please don&apos;t include passwords or codes.
        </AppText>
      </View>
      {sendError ? <Banner message={sendError} /> : null}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <Button label="Cancel" variant="outline" onPress={onClose} disabled={sending} style={{ flex: 1 }} />
        <Button label="Send" onPress={submit} loading={sending} style={{ flex: 1 }} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  sentIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.greenT, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 12 },
  count: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 4 },
  note: { backgroundColor: C.cream, borderRadius: radius.sm, padding: 10, marginVertical: 12 },
});
