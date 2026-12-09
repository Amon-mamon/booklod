import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { afterwordApi } from "@/api/endpoints";
import type { AfterwordBook } from "@/types/booklod";

export const afterwordKeys = {
  all: ["afterword"] as const,
  feed: ["afterword", "feed"] as const,
  post: (id: string) => ["afterword", "post", id] as const,
};

/** Community posts, newest first, loaded 20 at a time. */
export function useAfterwordFeed() {
  return useInfiniteQuery({
    queryKey: afterwordKeys.feed,
    queryFn: ({ pageParam }) => afterwordApi.feed(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useAfterwordPost(id: string | undefined) {
  return useQuery({
    queryKey: afterwordKeys.post(id || ""),
    queryFn: () => afterwordApi.post(id as string),
    enabled: Boolean(id),
  });
}

/** Every Afterword write refreshes the feed and any open post (counts, edits). */
function useAfterwordMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: afterwordKeys.all }),
  });
}

export const useCreatePost = () =>
  useAfterwordMutation(({ body, book }: { body: string; book: AfterwordBook }) => afterwordApi.createPost(body, book));
export const useUpdatePost = () =>
  useAfterwordMutation(({ id, body }: { id: string; body: string }) => afterwordApi.updatePost(id, body));
export const useDeletePost = () => useAfterwordMutation((id: string) => afterwordApi.deletePost(id));
export const useAddComment = () =>
  useAfterwordMutation(({ postId, body, parentId }: { postId: string; body: string; parentId?: string | null }) =>
    afterwordApi.addComment(postId, body, parentId),
  );
export const useUpdateComment = () =>
  useAfterwordMutation(({ id, body }: { id: string; body: string }) => afterwordApi.updateComment(id, body));
export const useDeleteComment = () => useAfterwordMutation((id: string) => afterwordApi.deleteComment(id));
