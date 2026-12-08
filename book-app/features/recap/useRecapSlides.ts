import { useCallback, useEffect, useRef, useState } from "react";
import { loadRecapSlide, recapErrorMessage } from "./data/recap-repository";
import { slidesToLoad } from "./slide-queue";
import type { Recap } from "./types";

export type SlideImage = { status: "ready"; blob: Blob; url: string } | { status: "error"; message: string };

/** Loads the slide images and keeps them in memory until the viewer closes. No entry = still loading. */
export function useRecapSlides(recap: Recap, current: number) {
  const [images, setImages] = useState<Record<number, SlideImage>>({});
  const loading = useRef(new Set<number>());
  const visit = useRef<AbortController | null>(null);

  // Must stay above the loading effect, which needs the controller.
  useEffect(() => {
    const controller = new AbortController();
    const inFlight = loading.current;
    visit.current = controller;
    return () => {
      controller.abort();
      inFlight.clear();
    };
  }, []);

  useEffect(() => {
    const signal = visit.current?.signal;
    if (!signal) return;
    const settle = (index: number, image: SlideImage) => {
      loading.current.delete(index);
      setImages((previous) => ({ ...previous, [index]: image }));
    };
    const next = slidesToLoad({
      all: recap.slides.map((slide) => slide.index),
      current,
      settled: new Set(Object.keys(images).map(Number)),
      loading: loading.current,
    });
    for (const index of next) {
      loading.current.add(index);
      loadRecapSlide(index, signal).then(
        (blob) => {
          if (signal.aborted) return;
          const url = URL.createObjectURL(blob);
          signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
          settle(index, { status: "ready", blob, url });
        },
        (error: unknown) => {
          if (!signal.aborted) settle(index, { status: "error", message: recapErrorMessage(error) });
        },
      );
    }
  }, [recap, current, images]);

  const retry = useCallback((index: number) => {
    setImages((previous) => {
      const next = { ...previous };
      delete next[index];
      return next;
    });
  }, []);

  return { images, retry };
}
