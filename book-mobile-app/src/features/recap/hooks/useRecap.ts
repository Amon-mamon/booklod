import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiRequestError } from "@/api/client";
import { recapApi } from "@/api/endpoints";
import type { Recap } from "@/types/booklod";
import { AppUpdateNeededError, openSlideFolder, type SlideFolder } from "../recap-files";
import { slideFileName, slidesToLoad } from "../slide-queue";

/** The API's message or ours. Errors from the phone itself are too technical to show. */
export function recapErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError || error instanceof AppUpdateNeededError ? error.message : fallback;
}

/** Fresh on every visit, then unchanged until the viewer closes, so it matches the images. */
export function useRecap() {
  return useQuery({ queryKey: ["recap"], queryFn: recapApi.get, staleTime: Infinity, gcTime: 0 });
}

export type SlideImage = { status: "ready"; uri: string } | { status: "error"; message: string };

/** Loads the slide images and deletes them when the viewer closes. No entry = still loading. */
export function useRecapSlides(recap: Recap, current: number) {
  const [images, setImages] = useState<Record<number, SlideImage>>({});
  const loading = useRef(new Set<number>());
  const visit = useRef<{ signal: AbortSignal; folder: SlideFolder } | null>(null);

  // Must stay above the loading effect, which needs the folder.
  useEffect(() => {
    const controller = new AbortController();
    const folder = openSlideFolder();
    const inFlight = loading.current;
    visit.current = { signal: controller.signal, folder };
    return () => {
      controller.abort();
      inFlight.clear();
      folder.remove();
    };
  }, []);

  useEffect(() => {
    if (!visit.current) return;
    const { signal, folder } = visit.current;

    const load = async (index: number) => {
      let image: SlideImage;
      try {
        const bytes = await recapApi.slide(index, signal);
        if (signal.aborted) return;
        image = { status: "ready", uri: await folder.save(slideFileName(recap.year, index), bytes) };
      } catch (error: unknown) {
        image = { status: "error", message: recapErrorMessage(error, "Couldn't load this slide. Please try again.") };
      }
      if (signal.aborted) return;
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
      void load(index);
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
