"use client";
import { useState } from "react";
import { Flag, MessageCircle } from "lucide-react";
import { C } from "../../../app/components/theme";
import type { AfterwordPost } from "../../shared/types";
import { commentLabel, fullDateTime, timeAgo, wasEdited } from "../utils";
import { Avatar } from "./Avatar";
import { BookChip } from "./BookChip";
import { OwnerMenu } from "./OwnerMenu";
import { ReportPostModal } from "./ReportPostModal";

interface PostCardProps {
  post: AfterwordPost;
  /** Opens the post (feed). Omit on the post's own page. */
  onOpen?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  clamp?: boolean;
}

export function PostCard({ post, onOpen, onEdit, onDelete, clamp }: PostCardProps) {
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <article
        onClick={onOpen}
        onKeyDown={(e) => onOpen && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && (e.preventDefault(), onOpen())}
        tabIndex={onOpen ? 0 : undefined}
        aria-label={onOpen ? `Post by ${post.author.name} about ${post.book.title}` : undefined}
        className={`bg-white rounded-2xl border p-3.5 mb-3 ${onOpen ? "cursor-pointer hover:shadow-sm transition" : ""}`}
        style={{ borderColor: C.tan }}
      >
        <div className="flex items-center gap-2.5 mb-2.5">
          <Avatar name={post.author.name} photoUrl={post.author.photoUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate" style={{ color: C.navy }}>{post.author.name}</p>
            <p className="text-xs" style={{ color: "#9A958D" }}>
              <time dateTime={post.createdAt} title={fullDateTime(post.createdAt)}>
                {timeAgo(post.createdAt)}
                {/* The post's own page also spells out the date and time. */}
                {!onOpen && ` · ${fullDateTime(post.createdAt)}`}
              </time>
              {wasEdited(post) ? " · edited" : ""}
            </p>
          </div>
          {post.isMine ? (
            <OwnerMenu label="Post options" onEdit={onEdit} onDelete={onDelete} />
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setReporting(true);
              }}
              aria-label="Report post"
              title="Report post"
              className="p-1.5 rounded-full hover:bg-black/5"
              style={{ color: C.muted }}
            >
              <Flag size={16} />
            </button>
          )}
        </div>

        <BookChip book={post.book} />

        <p className={`text-sm mt-2.5 leading-relaxed ${clamp ? "line-clamp-5" : ""}`} style={{ color: C.navy, whiteSpace: "pre-wrap" }}>
          {post.body}
        </p>

        <p className="flex items-center gap-1.5 text-xs mt-3" style={{ color: C.muted }}>
          <MessageCircle size={14} /> {commentLabel(post.commentCount)}
        </p>
      </article>
      {/* Outside the card, so clicks in it don't open the post. */}
      {reporting && <ReportPostModal postId={post.id} onClose={() => setReporting(false)} />}
    </>
  );
}
