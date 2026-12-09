"use client";
import { useParams } from "next/navigation";
import { PostDetailPage } from "../../../../features/afterword/pages/PostDetailPage";

export default function PostRoute() {
  const { postId } = useParams<{ postId: string }>();
  return <PostDetailPage key={postId} postId={decodeURIComponent(postId)} />;
}
