"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { C } from "../../../app/components/theme";
import { useApp } from "../../app/AppShell";
import type { AfterwordBook, AfterwordPost } from "../../shared/types";
import { BookChip } from "../components/BookChip";
import { BookPicker } from "../components/BookPicker";
import { afterwordApi } from "../data/afterword-api";

const MAX_CHARS = 4000;

/** Create a post, or edit one (postId given). Editing changes the text only. */
export function PostComposerPage({ postId }: { postId?: string }) {
  const router = useRouter();
  const { showToast } = useApp();
  const [existing, setExisting] = useState<AfterwordPost | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(Boolean(postId));
  const [body, setBody] = useState("");
  const [book, setBook] = useState<AfterwordBook | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!postId) return;
    let active = true;
    afterwordApi
      .post(postId)
      .then(({ post }) => {
        if (!active) return;
        if (!post.isMine) {
          setLoadError("You can only edit your own posts.");
          return;
        }
        setExisting(post);
        setBody(post.body);
        setBook(post.book);
      })
      .catch((e) => active && setLoadError(e instanceof Error ? e.message : "This post couldn't be found."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [postId]);

  const isEdit = Boolean(postId);
  const canPost = body.trim().length > 0 && Boolean(book) && !saving;
  const close = () => (existing ? router.push(`/app/afterword/${existing.id}`) : router.push("/app/afterword"));

  async function submit() {
    if (!canPost || !book) return;
    setSaving(true);
    try {
      if (existing) {
        await afterwordApi.updatePost(existing.id, body.trim());
        showToast("Post updated");
        router.push(`/app/afterword/${existing.id}`);
      } else {
        const { post } = await afterwordApi.createPost(body.trim(), book);
        showToast("Posted to Afterword");
        router.replace(`/app/afterword/${post.id}`);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to save your post.", "error");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto pb-28">
      <div className="flex items-center mb-5">
        <button onClick={close} aria-label="Close" className="p-2 -ml-2 rounded-full hover:bg-black/5" style={{ color: C.navy }}>
          <X size={20} />
        </button>
        <h2 className="flex-1 text-center text-base font-semibold" style={{ color: C.navy }}>
          {isEdit ? "Edit Post" : "Create Post"}
        </h2>
        <span className="w-9" />
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin" style={{ color: C.green }} />
        </div>
      ) : loadError ? (
        <p role="alert" className="rounded-xl px-3 py-2.5 text-sm" style={{ background: "#FDECEC", color: "#B23A3A" }}>{loadError}</p>
      ) : (
        <>
          <div className="rounded-2xl border bg-white p-3 mb-5" style={{ borderColor: C.tan }}>
            <textarea
              aria-label="Your thoughts"
              className="w-full resize-none text-[15px] leading-relaxed outline-none bg-transparent"
              style={{ color: C.navy, minHeight: 140 }}
              placeholder="Your thoughts?"
              value={body}
              maxLength={MAX_CHARS}
              autoFocus={!isEdit}
              onChange={(e) => setBody(e.target.value)}
            />
            <p className="text-[11px] text-right" style={{ color: "#9A958D" }}>
              {body.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </p>
          </div>

          {isEdit && book ? (
            <div>
              <p className="mb-1.5 text-sm font-medium" style={{ color: C.navy }}>Book</p>
              <BookChip book={book} outlined />
              <p className="text-xs mt-1.5" style={{ color: "#9A958D" }}>The book can&apos;t be changed after posting.</p>
            </div>
          ) : (
            <BookPicker value={book} onChange={setBook} />
          )}

          <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t px-4 py-3" style={{ borderColor: C.tan }}>
            <div className="max-w-xl mx-auto">
              <button
                onClick={submit}
                disabled={!canPost}
                className="w-full rounded-full py-2.5 text-sm font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ background: C.orange }}
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                {isEdit ? "Save" : "Post"}
              </button>
              {!canPost && !saving && (
                <p className="text-xs text-center mt-1.5" style={{ color: "#9A958D" }}>
                  {!body.trim() && !book ? "Write your thoughts and select a book to post." : !body.trim() ? "Write your thoughts to post." : "Select a book to post."}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
