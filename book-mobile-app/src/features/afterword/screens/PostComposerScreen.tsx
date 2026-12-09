import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { X } from "lucide-react-native";
import { errorMessage } from "@/api/client";
import { Screen } from "@/components/layout/Screen";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Banner, LoadingView } from "@/components/ui/primitives";
import { useToast } from "@/providers/ToastProvider";
import { C, fonts, radius } from "@/theme";
import type { AfterwordBook, AfterwordPost } from "@/types/booklod";
import { BookChip } from "../components/BookChip";
import { BookPicker } from "../components/BookPicker";
import { useAfterwordPost, useCreatePost, useUpdatePost } from "../hooks/useAfterword";

const MAX_CHARS = 4000;

/** Route wrapper: /afterword/new, or /afterword/:id/edit once the post has loaded. */
export function PostComposerScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, isLoading, error } = useAfterwordPost(id);
  if (id && isLoading) return <LoadingView />;
  if (id && !data) {
    return (
      <Screen>
        <ComposerHeader title="Edit Post" />
        <Banner message={errorMessage(error, "This post couldn't be found. It may have been deleted.")} />
      </Screen>
    );
  }
  if (id && data && !data.post.isMine) {
    return (
      <Screen>
        <ComposerHeader title="Edit Post" />
        <Banner message="You can only edit your own posts." />
      </Screen>
    );
  }
  return <Composer key={id || "new"} existing={data?.post} />;
}

function ComposerHeader({ title }: { title: string }) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/afterword"))}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={styles.close}
      >
        <X size={20} color={C.navy} />
      </Pressable>
      <AppText weight="semibold" size={16} style={styles.title}>
        {title}
      </AppText>
      <View style={styles.close} />
    </View>
  );
}

function Composer({ existing }: { existing?: AfterwordPost }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const createPost = useCreatePost();
  const updatePost = useUpdatePost();
  const [body, setBody] = useState(existing?.body || "");
  const [book, setBook] = useState<AfterwordBook | null>(existing?.book || null);
  const isEdit = Boolean(existing);
  const saving = createPost.isPending || updatePost.isPending;
  const canPost = body.trim().length > 0 && Boolean(book) && !saving;

  async function submit() {
    if (!canPost || !book) return;
    try {
      if (existing) {
        await updatePost.mutateAsync({ id: existing.id, body: body.trim() });
        toast("Post updated");
        router.back();
      } else {
        const { post } = await createPost.mutateAsync({ body: body.trim(), book });
        toast("Posted to Afterword");
        router.replace(`/afterword/${post.id}`);
      }
    } catch (error) {
      toast(errorMessage(error, "Unable to save your post."), "error");
    }
  }

  return (
    <Screen>
      <ComposerHeader title={isEdit ? "Edit Post" : "Create Post"} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top}>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.thoughts}>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder="Your thoughts?"
              placeholderTextColor={C.faint}
              multiline
              maxLength={MAX_CHARS}
              textAlignVertical="top"
              accessibilityLabel="Your thoughts"
              style={styles.input}
              autoFocus={!isEdit}
            />
            <AppText size={11} color={C.subtle} style={{ textAlign: "right" }}>
              {body.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </AppText>
          </View>

          {isEdit && book ? (
            <View>
              <AppText weight="medium" size={14} style={{ marginBottom: 6 }}>
                Book
              </AppText>
              <BookChip book={book} style={{ backgroundColor: C.white, borderWidth: 1, borderColor: C.tan }} />
              <AppText size={12} color={C.subtle} style={{ marginTop: 6 }}>
                The book can&apos;t be changed after posting.
              </AppText>
            </View>
          ) : (
            <BookPicker value={book} onChange={setBook} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={{ paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
        <Button label={isEdit ? "Save" : "Post"} onPress={submit} loading={saving} disabled={!canPost} pill />
        {!canPost && !saving ? (
          <AppText size={12} color={C.subtle} style={{ textAlign: "center", marginTop: 6 }}>
            {!body.trim() && !book ? "Write your thoughts and select a book to post." : !body.trim() ? "Write your thoughts to post." : "Select a book to post."}
          </AppText>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  close: { width: 36, padding: 8, marginLeft: -8 },
  title: { flex: 1, textAlign: "center" },
  thoughts: { backgroundColor: C.white, borderWidth: 1, borderColor: C.tan, borderRadius: radius.lg, padding: 12, marginBottom: 20 },
  input: { minHeight: 140, fontFamily: fonts.regular, fontSize: 15, color: C.navy, lineHeight: 22, padding: 0 },
});
