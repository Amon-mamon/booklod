import { Pressable, StyleSheet } from "react-native";
import { Pencil, Trash2 } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Sheet } from "@/components/ui/Sheet";
import { C, radius } from "@/theme";

/** Edit / Delete menu for the viewer's own post, comment or reply. */
export function OptionsSheet({
  visible,
  title,
  onEdit,
  onDelete,
  onClose,
}: {
  visible: boolean;
  title: string;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <AppText weight="semibold" size={16} style={{ marginBottom: 8 }}>
        {title}
      </AppText>
      <Pressable onPress={onEdit} style={styles.row} accessibilityRole="button">
        <Pencil size={16} color={C.navy} />
        <AppText weight="medium">Edit</AppText>
      </Pressable>
      <Pressable onPress={onDelete} style={styles.row} accessibilityRole="button">
        <Trash2 size={16} color={C.danger} />
        <AppText weight="medium" color={C.danger}>
          Delete
        </AppText>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.md },
});
