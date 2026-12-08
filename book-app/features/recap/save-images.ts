// Saving and sharing slide images with what the browser offers.

/** The browser drops downloads that start at the same moment. */
const DOWNLOAD_GAP_MS = 400;

export function downloadFile(file: File) {
  // Its own URL: the viewer's are revoked when it closes, which could cut off the download.
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFiles(files: File[]) {
  for (const [i, file] of files.entries()) {
    if (i > 0) await new Promise((resolve) => window.setTimeout(resolve, DOWNLOAD_GAP_MS));
    downloadFile(file);
  }
}

/** Whether the browser can hand this many PNG files to the share sheet. */
export function canShareImages(count: number): boolean {
  if (typeof navigator === "undefined" || !navigator.share || !navigator.canShare) return false;
  const files = Array.from({ length: count }, (_, i) => new File(["x"], `${i + 1}.png`, { type: "image/png" }));
  return navigator.canShare({ files });
}

/** Opens the share sheet. Needs a recent tap, so call it with files that are already loaded. */
export async function shareFiles(files: File[]): Promise<"shared" | "cancelled"> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    throw error;
  }
}
