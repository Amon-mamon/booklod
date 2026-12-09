"use client";
import { useParams } from "next/navigation";
import { PostComposerPage } from "../../../../../features/afterword/pages/PostComposerPage";

export default function EditPostRoute() {
  const { postId } = useParams<{ postId: string }>();
  return <PostComposerPage key={postId} postId={decodeURIComponent(postId)} />;
}
