"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, MessageCircle, MessagesSquare, Send, X } from "lucide-react";
import { C } from "../../../app/components/theme";
import { ConfirmModal } from "../../../app/components/ui/ConfirmModal";
import { useApp } from "../../app/AppShell";
import { EmptyState } from "../../library/components/ReadingDigest";
import type { AfterwordComment, AfterwordPost, AfterwordThread } from "../../shared/types";
import { Avatar } from "../components/Avatar";
import { OwnerMenu } from "../components/OwnerMenu";
import { PostCard } from "../components/PostCard";
import { afterwordApi } from "../data/afterword-api";
import { commentLabel, fullDateTime, timeAgo, wasEdited } from "../utils";

const MAX_CHARS = 2000;

/** What the composer is doing: a new comment, a reply to a comment, or an edit. */
type ComposeMode = { kind: "comment" } | { kind: "reply"; to: AfterwordThread } | { kind: "edit"; comment: AfterwordComment };

export function PostDetailPage({ postId }: { postId: string }) {
  const router = useRouter();
  const { profile, showToast } = useApp();
  const [post, setPost] = useState<AfterwordPost | null>(null);
  const [comments, setComments] = useState<AfterwordThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [mode, setMode] = useState<ComposeMode>({ kind: "comment" });
  const [sending, setSending] = useState(false);
  const [deletePost, setDeletePost] = useState(false);
  const [deleteComment, setDeleteComment] = useState<AfterwordComment | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const apply = useCallback((data: { post: AfterwordPost; comments: AfterwordThread[] }) => {
    setPost(data.post);
    setComments(data.comments);
    setError("");
    setLoading(false);
  }, []);
  const applyError = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : "This post couldn't be found.");
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    afterwordApi
      .post(postId)
      .then((data) => active && apply(data))
      .catch((e) => active && applyError(e));
    return () => {
      active = false;
    };
  }, [postId, apply, applyError]);

  /** Re-fetches after a write so counts, edits and new comments show. */
  async function load() {
    try {
      apply(await afterwordApi.post(postId));
    } catch (e) {
      applyError(e);
    }
  }

  function resetComposer() {
    setMode({ kind: "comment" });
    setText("");
  }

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

  async function send() {
    const body = text.trim();
    if (!body || sending || !post) return;
    setSending(true);
    try {
      if (mode.kind === "edit") {
        await afterwordApi.updateComment(mode.comment.id, body);
        showToast(mode.comment.parentId ? "Reply updated" : "Comment updated");
      } else {
        await afterwordApi.addComment(post.id, body, mode.kind === "reply" ? mode.to.id : null);
      }
      resetComposer();
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to send that.", "error");
    } finally {
      setSending(false);
    }
  }

  async function confirmDeletePost() {
    if (!post) return;
    setDeletePost(false);
    try {
      await afterwordApi.deletePost(post.id);
      showToast("Post deleted");
      router.push("/app/afterword");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to delete this post.", "error");
    }
  }

  async function confirmDeleteComment() {
    const target = deleteComment;
    setDeleteComment(null);
    if (!target) return;
    try {
      await afterwordApi.deleteComment(target.id);
      showToast(target.parentId ? "Reply deleted" : "Comment deleted");
      if ((mode.kind === "edit" && mode.comment.id === target.id) || (mode.kind === "reply" && mode.to.id === target.id)) resetComposer();
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to delete that.", "error");
    }
  }

  const modeLabel =
    mode.kind === "reply" ? `Replying to ${mode.to.author.name}` : mode.kind === "edit" ? (mode.comment.parentId ? "Editing your reply" : "Editing your comment") : "";

  return (
    <div className="max-w-xl mx-auto pb-36">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => router.push("/app/afterword")} aria-label="Back to Afterword" className="p-2 -ml-2 rounded-full hover:bg-black/5" style={{ color: C.navy }}>
          <ArrowLeft size={20} />
        </button>
        <h2 className="text-xl font-semibold" style={{ color: C.navy }}>Afterword</h2>
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin" style={{ color: C.green }} />
        </div>
      ) : !post ? (
        <p role="alert" className="rounded-xl px-3 py-2.5 text-sm" style={{ background: "#FDECEC", color: "#B23A3A" }}>{error}</p>
      ) : (
        <>
          <PostCard post={post} onEdit={() => router.push(`/app/afterword/${post.id}/edit`)} onDelete={() => setDeletePost(true)} />

          <p className="flex items-center gap-1.5 text-sm font-medium mb-3" style={{ color: C.muted }}>
            <MessageCircle size={15} /> {commentLabel(post.commentCount)}
          </p>

          {comments.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="No comments yet" subtitle="Start the conversation about this book." />
          ) : (
            <ul className="flex flex-col gap-3.5">
              {comments.map((thread) => (
                <li key={thread.id}>
                  <CommentRow comment={thread} onReply={() => startReply(thread)} onEdit={() => startEdit(thread)} onDelete={() => setDeleteComment(thread)} />
                  {thread.replies.length > 0 && (
                    <ul className="ml-10 mt-1 pl-2.5 flex flex-col gap-2" style={{ borderLeft: `2px solid ${C.tan}` }}>
                      {/* Replies have no Reply button: discussions stop at two levels. */}
                      {thread.replies.map((reply) => (
                        <li key={reply.id}>
                          <CommentRow comment={reply} small onEdit={() => startEdit(reply)} onDelete={() => setDeleteComment(reply)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="fixed bottom-0 left-0 right-0 border-t px-4 py-3" style={{ background: C.cream, borderColor: C.tan }}>
            <div className="max-w-xl mx-auto">
              {modeLabel && (
                <div className="flex items-center gap-2 mb-2 text-xs" style={{ color: C.muted }}>
                  <span className="flex-1 truncate">{modeLabel}</span>
                  <button onClick={resetComposer} aria-label="Cancel" className="p-0.5"><X size={14} /></button>
                </div>
              )}
              <div className="flex items-center gap-2.5">
                <Avatar name={profile.name || "B"} photoUrl={profile.photoUrl} size={30} />
                <textarea
                  ref={inputRef}
                  rows={1}
                  aria-label={mode.kind === "reply" ? "Write a reply" : "Write a comment"}
                  className="flex-1 resize-none rounded-2xl border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#5B8467]"
                  style={{ borderColor: C.tan, color: C.navy, maxHeight: 110 }}
                  placeholder={mode.kind === "reply" ? "Write a reply..." : "Write a comment..."}
                  value={text}
                  maxLength={MAX_CHARS}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <button
                  onClick={send}
                  disabled={!text.trim() || sending}
                  aria-label={mode.kind === "edit" ? "Save" : "Send"}
                  className="p-1.5 disabled:opacity-40"
                  style={{ color: C.green }}
                >
                  {sending ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {deletePost && (
        <ConfirmModal
          title="Delete this post?"
          body="Its comments and replies will be deleted too. This can't be undone."
          confirmLabel="Delete"
          danger
          onConfirm={confirmDeletePost}
          onClose={() => setDeletePost(false)}
        />
      )}
      {deleteComment && (
        <ConfirmModal
          title={deleteComment.parentId ? "Delete this reply?" : "Delete this comment?"}
          body={deleteComment.parentId ? "This can't be undone." : "Its replies will be deleted too. This can't be undone."}
          confirmLabel="Delete"
          danger
          onConfirm={confirmDeleteComment}
          onClose={() => setDeleteComment(null)}
        />
      )}
    </div>
  );
}

function CommentRow({
  comment,
  small,
  onReply,
  onEdit,
  onDelete,
}: {
  comment: AfterwordComment;
  small?: boolean;
  onReply?: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex gap-2">
      <Avatar name={comment.author.name} photoUrl={comment.author.photoUrl} size={small ? 26 : 32} />
      <div className="min-w-0 flex-1">
        <div className="rounded-xl border bg-white px-3 py-2" style={{ borderColor: C.tan }}>
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold truncate" style={{ color: C.navy }}>{comment.author.name}</span>
            <time className="text-[11px] shrink-0" style={{ color: "#9A958D" }} dateTime={comment.createdAt} title={fullDateTime(comment.createdAt)}>
              {timeAgo(comment.createdAt)}
              {wasEdited(comment) ? " · edited" : ""}
            </time>
            <span className="flex-1" />
            {comment.isMine && <OwnerMenu label={comment.parentId ? "Reply options" : "Comment options"} onEdit={onEdit} onDelete={onDelete} />}
          </div>
          <p className="text-[13px] leading-relaxed mt-0.5" style={{ color: C.navy, whiteSpace: "pre-wrap" }}>{comment.body}</p>
        </div>
        {onReply && (
          <button onClick={onReply} className="text-xs font-medium px-1 py-1" style={{ color: C.green }} aria-label={`Reply to ${comment.author.name}`}>
            Reply
          </button>
        )}
      </div>
    </div>
  );
}
