import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, ChevronDown } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { C, radius } from "@/theme";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> {
  value: T | "";
  options: readonly SelectOption<T>[];
  onChange: (value: T | "") => void;
  placeholder: string;
  /** Heading shown at the top of the selection sheet. */
  sheetTitle: string;
  /** Accessible name for the field, e.g. "Category". */
  label: string;
  /** Show a Clear button in the sheet (for optional fields). */
  clearable?: boolean;
  invalid?: boolean;
  disabled?: boolean;
}

/** Tappable field that opens a sheet listing the options; one selection. */
export function SelectField<T extends string>({
  value,
  options,
  onChange,
  placeholder,
  sheetTitle,
  label,
  clearable,
  invalid,
  disabled,
}: SelectFieldProps<T>) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((o) => o.value === value)?.label || "";

  function select(next: T | "") {
    onChange(next);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        style={[styles.field, invalid && { borderColor: "#D64545" }, disabled && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        accessibilityLabel={selectedLabel ? `${label}: ${selectedLabel}. Tap to change.` : `${label}: none selected. Tap to choose.`}
      >
        <AppText color={selectedLabel ? C.navy : C.faint} style={{ flex: 1 }} numberOfLines={1}>
          {selectedLabel || placeholder}
        </AppText>
        <ChevronDown size={16} color={C.muted} />
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)}>
        <AppText weight="semibold" size={16} style={{ marginBottom: 12 }}>
          {sheetTitle}
        </AppText>
        <View>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                onPress={() => select(option.value)}
                style={[styles.option, selected && styles.optionSelected]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
              >
                <AppText weight={selected ? "semibold" : "regular"} color={selected ? C.green : C.navy} style={{ flex: 1 }}>
                  {option.label}
                </AppText>
                {selected ? <Check size={16} color={C.green} /> : null}
              </Pressable>
            );
          })}
        </View>
        <View style={styles.actions}>
          {clearable ? <Button label="Clear" variant="outline" onPress={() => select("")} disabled={!value} style={{ flex: 1 }} /> : null}
          <Button label="Done" variant="navy" onPress={() => setOpen(false)} style={{ flex: 1 }} />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.tan,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  optionSelected: { backgroundColor: C.greenT },
  actions: { flexDirection: "row", gap: 8, marginTop: 16 },
});
