"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Loader2, Share2, X } from "lucide-react";
import { C } from "../../../app/components/theme";
import type { ToastMessage } from "../../shared/types";
import { canShareImages, downloadFile, downloadFiles, shareFiles } from "../save-images";
import { slideFileName } from "../slide-queue";
import type { Recap } from "../types";
import { useRecapSlides } from "../useRecapSlides";
import { RecapError } from "./RecapError";

interface RecapViewerProps {
  recap: Recap;
  showToast: (message: string, type?: ToastMessage["type"]) => void;
}

type Action = "share" | "share-all" | "download-all";

export function RecapViewer({ recap, showToast }: RecapViewerProps) {
  const router = useRouter();
  const total = recap.slides.length;
  const [position, setPosition] = useState(0);
  const [busy, setBusy] = useState<Action | null>(null);
  const [canShare] = useState(() => canShareImages(1));
  const [canShareAll] = useState(() => canShareImages(total));
  const scroller = useRef<HTMLDivElement | null>(null);
  const current = recap.slides[position].index;
  const { images, retry } = useRecapSlides(recap, current);

  const goTo = useCallback(
    (next: number) => {
      const element = scroller.current;
      if (!element || next < 0 || next >= total) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollTo({ left: next * element.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
    },
    [total],
  );
  const close = useCallback(() => router.replace("/app/digest"), [router]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Alt/Cmd + arrow is the browser's own back and forward.
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft") goTo(position - 1);
      else if (event.key === "ArrowRight") goTo(position + 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, goTo, position]);

  // Follows swipes, buttons and keys alike.
  const onScroll = () => {
    const element = scroller.current;
    if (!element || !element.clientWidth) return;
    setPosition(Math.min(total - 1, Math.max(0, Math.round(element.scrollLeft / element.clientWidth))));
  };

  const files = recap.slides.flatMap(({ index }) => {
    const image = images[index];
    return image?.status === "ready"
      ? [{ index, file: new File([image.blob], slideFileName(recap.year, index), { type: "image/png" }) }]
      : [];
  });
  const currentFile = files.find(({ index }) => index === current)?.file;
  const allFiles = files.length === total ? files.map(({ file }) => file) : null;
  const failed = recap.slides.some(({ index }) => images[index]?.status === "error");

  async function run(action: Action, work: () => Promise<void>) {
    setBusy(action);
    try {
      await work();
    } catch {
      showToast(
        action === "download-all" ? "Couldn't download the images. Please try again." : "Couldn't share. Try downloading instead.",
        "error",
      );
    } finally {
      setBusy(null);
    }
  }

  function download() {
    if (!currentFile) return;
    downloadFile(currentFile);
    showToast("Your image is downloading");
  }

  function share() {
    if (!currentFile) return;
    if (!canShare) {
      downloadFile(currentFile);
      showToast("This browser can't share images, so it's downloading instead");
      return;
    }
    void run("share", async () => void (await shareFiles([currentFile])));
  }

  function downloadAll() {
    if (!allFiles) return;
    void run("download-all", async () => {
      await downloadFiles(allFiles);
      showToast(`Your ${total} images are downloading. Allow this if your browser asks.`);
    });
  }

  function shareAll() {
    if (allFiles) void run("share-all", async () => void (await shareFiles(allFiles)));
  }

  return (
    <div className="flex h-full flex-col" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <header className="flex shrink-0 items-center justify-between px-2 py-1">
        <button
          type="button"
          onClick={close}
          aria-label="Close recap"
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ color: C.navy }}
        >
          <X size={22} aria-hidden />
        </button>
        <div>
          <h1 className="text-sm font-semibold" style={{ color: C.navy }}>
            Your Year in Books
          </h1>
          <div aria-hidden className="mt-1.5 flex justify-center gap-1.5">
            {recap.slides.map((slide, i) => (
              <span
                key={slide.index}
                className={`h-1.5 rounded-full transition-all ${i === position ? "w-4" : "w-1.5"}`}
                style={{ background: i === position ? C.orange : C.muted }}
              />
            ))}
          </div>
        </div>
        <p role="status" className="w-11 text-center text-sm font-semibold" style={{ color: C.navy }}>
          <span aria-hidden>
            {position + 1}/{total}
          </span>
          <span className="sr-only">
            Slide {position + 1} of {total}
          </span>
        </p>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          onScroll={onScroll}
          className="flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {recap.slides.map((slide, i) => {
            const image = images[slide.index];
            return (
              <div
                key={slide.index}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${total}`}
                className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center px-4 py-1"
                style={{ containerType: "size" }}
              >
                {/* The largest 9:16 box that fits, so nothing is stretched or cut off. */}
                <div
                  className="flex items-center justify-center overflow-hidden rounded-2xl bg-white"
                  style={{ width: "min(100cqw, 100cqh * 9 / 16)", aspectRatio: "9 / 16", boxShadow: `0 0 0 1px ${C.tan}` }}
                >
                  {image?.status === "ready" ? (
                    <img src={image.url} alt={`${slide.title}. ${slide.alt}`} className="h-full w-full object-contain" />
                  ) : image ? (
                    <div className="p-4">
                      <RecapError message={image.message} onRetry={() => retry(slide.index)} />
                    </div>
                  ) : (
                    <p className="flex flex-col items-center gap-2 p-4 text-center text-xs" style={{ color: C.navy }}>
                      <Loader2 size={22} className="animate-spin" style={{ color: C.green }} aria-hidden />
                      Creating your slide…
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <ArrowButton side="left" disabled={position === 0} onClick={() => goTo(position - 1)} />
        <ArrowButton side="right" disabled={position === total - 1} onClick={() => goTo(position + 1)} />
      </div>

      <footer className="mx-auto w-full max-w-md shrink-0 px-4 pb-3 pt-2">
        <div className="flex gap-2">
          <ActionButton primary disabled={!currentFile || busy !== null} onClick={download} icon={<Download size={16} aria-hidden />}>
            Download Image
          </ActionButton>
          <ActionButton disabled={!currentFile || busy !== null} busy={busy === "share"} onClick={share} icon={<Share2 size={16} aria-hidden />}>
            Share
          </ActionButton>
        </div>
        <div className="mt-2 flex gap-2">
          <ActionButton disabled={!allFiles || busy !== null} busy={busy === "download-all"} onClick={downloadAll}>
            Download all {total}
          </ActionButton>
          {canShareAll && (
            <ActionButton disabled={!allFiles || busy !== null} busy={busy === "share-all"} onClick={shareAll}>
              Share all
            </ActionButton>
          )}
        </div>
        {/* Says why the "all" buttons are off. Keeps its height so the slide doesn't jump. */}
        <p className="mt-1.5 h-4 text-center text-xs" style={{ color: C.navy }}>
          {allFiles ? "" : failed ? "Some slides didn't load. Go to them to try again." : `${files.length} of ${total} slides ready`}
        </p>
      </footer>
    </div>
  );
}

function ArrowButton({ side, disabled, onClick }: { side: "left" | "right"; disabled: boolean; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Previous slide" : "Next slide"}
      className={`absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border bg-white disabled:opacity-40 sm:flex ${side === "left" ? "left-4" : "right-4"}`}
      style={{ borderColor: C.tan, color: C.navy }}
    >
      <Icon size={22} aria-hidden />
    </button>
  );
}

interface ActionButtonProps {
  children: ReactNode;
  onClick: () => void;
  disabled: boolean;
  busy?: boolean;
  primary?: boolean;
  icon?: ReactNode;
}

function ActionButton({ children, onClick, disabled, busy = false, primary = false, icon }: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50 ${primary ? "flex-[3]" : "flex-[2]"}`}
      style={primary ? { background: C.orange, borderColor: C.orange, color: "white" } : { background: "white", borderColor: C.tan, color: C.navy }}
    >
      {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
