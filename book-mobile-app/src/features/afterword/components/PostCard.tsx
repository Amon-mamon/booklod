import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { MessageCircle, MoreHorizontal } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { C, radius } from "@/theme";
import type { AfterwordPost } from "@/types/booklod";
import { fullDateTime, timeAgo, wasEdited } from "../utils";
import { Avatar } from "./Avatar";
import { BookChip } from "./BookChip";

interface PostCardProps {
  post: AfterwordPost;
  /** Opens the post (feed). Omit on the post's own screen. */
  onPress?: () => void;
  /** Edit / Delete on the viewer's own posts, Report on others. */
  onMore?: () => void;
  /** Feed cards clamp long posts. */
  clamp?: boolean;
}

export const PostCard = memo(function PostCard({ post, onPress, onMore, clamp }: PostCardProps) {
  const count = post.commentCount;
  const postedAt = fullDateTime(post.createdAt);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, pressed && onPress ? { opacity: 0.92 } : null]}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? `Post by ${post.author.name} about ${post.book.title}, posted ${postedAt}` : undefined}
    >
      <View style={styles.header}>
        <Avatar name={post.author.name} photoUrl={post.author.photoUrl} />
        <View style={{ flex: 1 }}>
          <AppText weight="semibold" numberOfLines={1}>
            {post.author.name}
          </AppText>
          <AppText size={12} color={C.subtle} accessibilityLabel={`Posted ${postedAt}${wasEdited(post) ? ", edited" : ""}`}>
            {timeAgo(post.createdAt)}
            {/* The post's own screen also spells out the date and time (the feed keeps it in the label). */}
            {onPress ? "" : ` · ${postedAt}`}
            {wasEdited(post) ? " · edited" : ""}
          </AppText>
        </View>
        {onMore ? (
          <Pressable onPress={onMore} hitSlop={10} accessibilityRole="button" accessibilityLabel="Post options" style={styles.more}>
            <MoreHorizontal size={18} color={C.muted} />
          </Pressable>
        ) : null}
      </View>

      <BookChip book={post.book} style={{ marginBottom: 10 }} />

      <AppText style={{ lineHeight: 21 }} numberOfLines={clamp ? 5 : undefined}>
        {post.body}
      </AppText>

      <View style={styles.footer}>
        <MessageCircle size={15} color={C.muted} />
        <AppText size={12} color={C.muted}>
          {count === 1 ? "1 comment" : `${count} comments`}
        </AppText>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: C.white, borderRadius: radius.lg, borderWidth: 1, borderColor: C.tan, padding: 14, marginBottom: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  more: { padding: 4 },
  footer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },
});
