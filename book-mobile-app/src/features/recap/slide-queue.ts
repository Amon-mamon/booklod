// The same rules live in book-app/features/recap/slide-queue.ts.
const MAX_AT_ONCE = 2;

interface QueueState {
  /** Every slide number, in order. */
  all: number[];
  current: number;
  /** Loaded or failed. A failed slide waits for the user to retry it. */
  settled: ReadonlySet<number>;
  loading: ReadonlySet<number>;
}

/**
 * Slides to start loading now. Drawing one takes the server seconds, so the slide
 * on screen goes first and alone, then the others two at a time.
 */
export function slidesToLoad({ all, current, settled, loading }: QueueState): number[] {
  if (loading.has(current)) return [];
  if (!settled.has(current)) return [current];
  return all.filter((index) => !settled.has(index) && !loading.has(index)).slice(0, Math.max(0, MAX_AT_ONCE - loading.size));
}

export const slideFileName = (year: number, index: number) => `booklod-${year}-year-in-books-${index}.png`;

/** The largest 9:16 box that fits, so a slide is never stretched or cut off. */
export function fitSlide(width: number, height: number) {
  const fitted = Math.max(0, Math.min(width, (height * 9) / 16));
  return { width: fitted, height: (fitted * 16) / 9 };
}
