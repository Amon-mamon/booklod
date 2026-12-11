import { useState } from "react";
import { router } from "expo-router";
import { errorMessage } from "@/api/client";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { useToast } from "@/providers/ToastProvider";
import type { AfterwordPost } from "@/types/booklod";
import { useDeletePost } from "../hooks/useAfterword";
import { OptionsSheet } from "./OptionsSheet";
import { ReportPostSheet } from "./ReportPostSheet";

/** Edit / Delete for the viewer's own post, Report for someone else's. `onDeleted` runs after a successful delete. */
export function PostActions({ post, onClose, onDeleted }: { post: AfterwordPost | null; onClose: () => void; onDeleted?: () => void }) {
  const toast = useToast();
  const deletePost = useDeletePost();
  const [confirming, setConfirming] = useState<AfterwordPost | null>(null);

  async function handleDelete() {
    if (!confirming) return;
    try {
      await deletePost.mutateAsync(confirming.id);
      setConfirming(null);
      toast("Post deleted");
      onDeleted?.();
    } catch (error) {
      setConfirming(null);
      toast(errorMessage(error, "Unable to delete this post."), "error");
    }
  }

  return (
    <>
      <OptionsSheet
        visible={Boolean(post?.isMine)}
        title="Your post"
        onClose={onClose}
        onEdit={() => {
          const id = post?.id;
          onClose();
          if (id) router.push(`/afterword/${id}/edit`);
        }}
        onDelete={() => {
          setConfirming(post);
          onClose();
        }}
      />
      <ReportPostSheet post={post && !post.isMine ? post : null} onClose={onClose} />
      <ConfirmSheet
        visible={Boolean(confirming)}
        title="Delete this post?"
        body="Its comments and replies will be deleted too. This can't be undone."
        confirmLabel="Delete"
        danger
        loading={deletePost.isPending}
        onConfirm={handleDelete}
        onClose={() => setConfirming(null)}
      />
    </>
  );
}
