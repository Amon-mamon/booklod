"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessagesSquare, PenLine } from "lucide-react";
import { C } from "../../../app/components/theme";
import { ConfirmModal } from "../../../app/components/ui/ConfirmModal";
import { useApp } from "../../app/AppShell";
import { EmptyState } from "../../library/components/ReadingDigest";
import type { AfterwordPost } from "../../shared/types";
import { Avatar } from "../components/Avatar";
import { PostCard } from "../components/PostCard";
import { afterwordApi } from "../data/afterword-api";

export function AfterwordFeedPage() {
  const router = useRouter();
  const { profile, showToast } = useApp();
  const [posts, setPosts] = useState<AfterwordPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<AfterwordPost | null>(null);

  const applyFirstPage = useCallback((page: { posts: AfterwordPost[]; nextCursor: string | null }) => {
    setPosts(page.posts);
    setCursor(page.nextCursor);
    setError("");
    setLoading(false);
  }, []);
  const applyError = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : "Unable to load Afterword.");
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    afterwordApi
      .feed()
      .then((page) => active && applyFirstPage(page))
      .catch((e) => active && applyError(e));
    return () => {
      active = false;
    };
  }, [applyFirstPage, applyError]);

  function retry() {
    setLoading(true);
    afterwordApi.feed().then(applyFirstPage).catch(applyError);
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await afterwordApi.feed(cursor);
      setPosts((current) => [...current, ...page.posts.filter((p) => !current.some((c) => c.id === p.id))]);
      setCursor(page.nextCursor);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to load more posts.", "error");
    } finally {
      setLoadingMore(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    try {
      await afterwordApi.deletePost(id);
      setPosts((current) => current.filter((p) => p.id !== id));
      showToast("Post deleted");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Unable to delete this post.", "error");
    }
  }

  return (
    <div className="max-w-xl mx-auto pb-6">
      <h2 className="text-xl font-semibold" style={{ color: C.navy }}>Afterword</h2>
      <p className="text-sm mt-0.5 mb-4" style={{ color: C.muted }}>Thoughts and conversations about books.</p>

      <button
        onClick={() => router.push("/app/afterword/new")}
        className="w-full flex items-center gap-2.5 rounded-2xl border bg-white px-3 py-2.5 mb-4 text-left hover:shadow-sm transition"
        style={{ borderColor: C.tan }}
      >
        <Avatar name={profile.name || "B"} photoUrl={profile.photoUrl} size={32} />
        <span className="flex-1 text-sm" style={{ color: "#B0AA9C" }}>Share your thoughts about a book…</span>
        <PenLine size={16} style={{ color: C.orange }} />
      </button>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin" style={{ color: C.green }} />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl px-3 py-2.5 text-sm flex items-center justify-between gap-3" style={{ background: "#FDECEC", color: "#B23A3A" }}>
          {error}
          <button onClick={retry} className="font-semibold underline">Retry</button>
        </div>
      ) : posts.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No posts yet" subtitle="Be the first to share what you're reading and what it made you think." />
      ) : (
        <>
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              clamp
              onOpen={() => router.push(`/app/afterword/${post.id}`)}
              onEdit={() => router.push(`/app/afterword/${post.id}/edit`)}
              onDelete={() => setPendingDelete(post)}
            />
          ))}
          {cursor && (
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full rounded-xl border py-2.5 text-sm font-medium flex justify-center items-center gap-2"
              style={{ borderColor: C.tan, color: C.navy }}
            >
              {loadingMore && <Loader2 size={14} className="animate-spin" />} Load more
            </button>
          )}
        </>
      )}

      {pendingDelete && (
        <ConfirmModal
          title="Delete this post?"
          body="Its comments and replies will be deleted too. This can't be undone."
          confirmLabel="Delete"
          danger
          onConfirm={confirmDelete}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
