import { useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { MessageCircle, MessagesSquare, MoreHorizontal, Send, X } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { BackHeader, Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Banner, EmptyState, LoadingView } from "@/components/ui/primitives";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { useProfile } from "@/features/profile/hooks/useProfile";
import { useToast } from "@/providers/ToastProvider";
import { C, fonts, radius } from "@/theme";
import type { AfterwordComment, AfterwordPost, AfterwordThread } from "@/types/booklod";
import { Avatar } from "../components/Avatar";
import { OptionsSheet } from "../components/OptionsSheet";
import { PostActions } from "../components/PostActions";
import { PostCard } from "../components/PostCard";
import { useAddComment, useAfterwordPost, useDeleteComment, useUpdateComment } from "../hooks/useAfterword";
import { fullDateTime, timeAgo, wasEdited } from "../utils";

const MAX_CHARS = 2000;

/** What the bottom composer is doing: a new comment, a reply to a comment, or an edit. */
type ComposeMode = { kind: "comment" } | { kind: "reply"; to: AfterwordThread } | { kind: "edit"; comment: AfterwordComment };

export function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, isLoading, error, refetch, isRefetching } = useAfterwordPost(id);
  const { data: me } = useProfile();
  const addComment = useAddComment();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteComment();

  const [text, setText] = useState("");
  const [mode, setMode] = useState<ComposeMode>({ kind: "comment" });
  const [postMenu, setPostMenu] = useState<AfterwordPost | null>(null);
  const [commentMenu, setCommentMenu] = useState<AfterwordComment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AfterwordComment | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const sending = addComment.isPending || updateComment.isPending;

  if (isLoading) return <LoadingView />;
  if (!data) {
    return (
      <Screen>
        <BackHeader title="Afterword" />
        <Banner message={errorMessage(error, "This post couldn't be found. It may have been deleted.")} onRetry={() => void refetch()} />
      </Screen>
    );
  }
  const { post, comments } = data;

  function startReply(thread: AfterwordThread) {
    setMode({ kind: "reply", to: thread });
    setText("");
    inputRef.current?.focus();
  }

  function startEdit(comment: AfterwordComment) {
    setMode({ kind: "edit", comment });
    setText(comment.body);
    inputRef.current?.focus();
  }

  function resetComposer() {
    setMode({ kind: "comment" });
    setText("");
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    try {
      if (mode.kind === "edit") {
        await updateComment.mutateAsync({ id: mode.comment.id, body });
        toast(mode.comment.parentId ? "Reply updated" : "Comment updated");
      } else {
        await addComment.mutateAsync({ postId: post.id, body, parentId: mode.kind === "reply" ? mode.to.id : null });
      }
      resetComposer();
    } catch (e) {
      toast(errorMessage(e, "Unable to send that."), "error");
    }
  }

  async function handleDeleteComment() {
    if (!confirmDelete) return;
    try {
      await deleteComment.mutateAsync(confirmDelete.id);
      toast(confirmDelete.parentId ? "Reply deleted" : "Comment deleted");
      if (mode.kind === "edit" && mode.comment.id === confirmDelete.id) resetComposer();
      if (mode.kind === "reply" && mode.to.id === confirmDelete.id) resetComposer();
    } catch (e) {
      toast(errorMessage(e, "Unable to delete that."), "error");
    } finally {
      setConfirmDelete(null);
    }
  }

  const modeLabel =
    mode.kind === "reply" ? `Replying to ${mode.to.author.name}` : mode.kind === "edit" ? (mode.comment.parentId ? "Editing your reply" : "Editing your comment") : "";

  return (
    <Screen>
      <BackHeader title="Afterword" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.green} />}
        >
          <PostCard post={post} onMore={() => setPostMenu(post)} />

          <View style={styles.countRow}>
            <MessageCircle size={15} color={C.muted} />
            <AppText weight="medium" size={13} color={C.muted}>
              {post.commentCount === 1 ? "1 comment" : `${post.commentCount} comments`}
            </AppText>
          </View>

          {comments.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="No comments yet" subtitle="Start the conversation about this book." />
          ) : (
            comments.map((thread) => (
              <View key={thread.id} style={{ marginBottom: 14 }}>
                <CommentRow comment={thread} onMore={() => setCommentMenu(thread)} onReply={() => startReply(thread)} />
                {thread.replies.length > 0 ? (
                  <View style={styles.replies}>
                    {thread.replies.map((reply) => (
                      // Replies have no Reply button: discussions stop at two levels.
                      <CommentRow key={reply.id} comment={reply} small onMore={() => setCommentMenu(reply)} />
                    ))}
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>

        <View style={[styles.composer, { paddingBottom: insets.bottom + 10 }]}>
          {modeLabel ? (
            <View style={styles.modeBar}>
              <AppText size={12} color={C.muted} numberOfLines={1} style={{ flex: 1 }}>
                {modeLabel}
              </AppText>
              <Pressable onPress={resetComposer} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel">
                <X size={14} color={C.muted} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.inputRow}>
            <Avatar name={me?.name || "B"} photoUrl={me?.photoUrl || ""} size={30} />
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder={mode.kind === "reply" ? "Write a reply..." : "Write a comment..."}
              placeholderTextColor={C.faint}
              multiline
              maxLength={MAX_CHARS}
              style={styles.input}
              accessibilityLabel={mode.kind === "reply" ? "Write a reply" : "Write a comment"}
            />
            <Pressable
              onPress={send}
              disabled={!text.trim() || sending}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={mode.kind === "edit" ? "Save" : "Send"}
              style={{ opacity: text.trim() ? 1 : 0.4 }}
            >
              {sending ? <ActivityIndicator size="small" color={C.green} /> : <Send size={20} color={C.green} />}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <PostActions post={postMenu} onClose={() => setPostMenu(null)} onDeleted={() => (router.canGoBack() ? router.back() : router.replace("/afterword"))} />
      <OptionsSheet
        visible={Boolean(commentMenu)}
        title={commentMenu?.parentId ? "Your reply" : "Your comment"}
        onClose={() => setCommentMenu(null)}
        onEdit={() => {
          if (commentMenu) startEdit(commentMenu);
          setCommentMenu(null);
        }}
        onDelete={() => {
          setConfirmDelete(commentMenu);
          setCommentMenu(null);
        }}
      />
      <ConfirmSheet
        visible={Boolean(confirmDelete)}
        title={confirmDelete?.parentId ? "Delete this reply?" : "Delete this comment?"}
        body={confirmDelete?.parentId ? "This can't be undone." : "Its replies will be deleted too. This can't be undone."}
        confirmLabel="Delete"
        danger
        loading={deleteComment.isPending}
        onConfirm={handleDeleteComment}
        onClose={() => setConfirmDelete(null)}
      />
    </Screen>
  );
}

function CommentRow({ comment, small, onReply, onMore }: { comment: AfterwordComment; small?: boolean; onReply?: () => void; onMore: () => void }) {
  return (
    <View style={styles.comment}>
      <Avatar name={comment.author.name} photoUrl={comment.author.photoUrl} size={small ? 26 : 32} />
      <View style={{ flex: 1 }}>
        <View style={styles.bubble}>
          <View style={styles.commentHeader}>
            <AppText weight="semibold" size={13} numberOfLines={1} style={{ flexShrink: 1 }}>
              {comment.author.name}
            </AppText>
            <AppText size={11} color={C.subtle} accessibilityLabel={`Posted ${fullDateTime(comment.createdAt)}${wasEdited(comment) ? ", edited" : ""}`}>
              {timeAgo(comment.createdAt)}
              {wasEdited(comment) ? " · edited" : ""}
            </AppText>
            <View style={{ flex: 1 }} />
            {comment.isMine ? (
              <Pressable onPress={onMore} hitSlop={10} accessibilityRole="button" accessibilityLabel={comment.parentId ? "Reply options" : "Comment options"}>
                <MoreHorizontal size={16} color={C.muted} />
              </Pressable>
            ) : null}
          </View>
          <AppText size={13} style={{ lineHeight: 19, marginTop: 2 }}>
            {comment.body}
          </AppText>
        </View>
        {onReply ? (
          <Pressable onPress={onReply} hitSlop={6} style={styles.replyButton} accessibilityRole="button" accessibilityLabel={`Reply to ${comment.author.name}`}>
            <AppText weight="medium" size={12} color={C.green}>
              Reply
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  countRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12, marginTop: 4 },
  comment: { flexDirection: "row", gap: 8, marginBottom: 8 },
  bubble: { backgroundColor: C.white, borderRadius: radius.md, borderWidth: 1, borderColor: C.tan, paddingHorizontal: 12, paddingVertical: 8 },
  commentHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  replyButton: { alignSelf: "flex-start", paddingVertical: 4, paddingHorizontal: 4 },
  replies: { marginLeft: 40, borderLeftWidth: 2, borderLeftColor: C.tan, paddingLeft: 10 },
  composer: { borderTopWidth: 1, borderTopColor: C.tan, paddingTop: 10, marginHorizontal: -16, paddingHorizontal: 16, backgroundColor: C.cream },
  modeBar: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: {
    flex: 1,
    maxHeight: 110,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.tan,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: C.navy,
  },
});
