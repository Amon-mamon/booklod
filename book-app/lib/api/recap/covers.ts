import sharp from "sharp";
import { allowedImageHost } from "../validation";

export interface Cover {
  src: string;
  width: number;
  height: number;
}

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 4;

// Open Library answers with a redirect to archive.org. Every hop is checked, so a
// stored URL can't make the server call anything else.
function allowedUrl(value: string, base?: string): URL | null {
  try {
    const url = new URL(value, base);
    const host = url.host;
    const ok = allowedImageHost(host) || host === "archive.org" || host.endsWith(".archive.org");
    return url.protocol === "https:" && !url.username && !url.password && ok ? url : null;
  } catch {
    return null;
  }
}

async function readCapped(response: Response): Promise<Buffer | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
}

async function download(coverUrl: string, deadline: AbortSignal): Promise<Buffer | null> {
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(TIMEOUT_MS)]);
  let url = allowedUrl(coverUrl);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(url, { redirect: "manual", signal });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      url = allowedUrl(response.headers.get("location") || "", url.href);
      continue;
    }
    return response.ok ? readCapped(response) : null;
  }
  return null;
}

// Checked before decoding, so sharp never opens SVG, PDF or other formats.
function isPhoto(data: Buffer): boolean {
  return (
    data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
    (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP")
  );
}

// A tiny file can unpack to gigabytes. sharp refuses anything above this before unpacking it.
const MAX_PIXELS = 16_000_000;

interface Box {
  width: number;
  height: number;
}

/** The original file: an uploaded cover, or one downloaded from an allowed host. */
async function readCover(coverUrl: string, box: Box, signal: AbortSignal): Promise<Buffer | null> {
  const inline = /^data:image\/[a-z]+;base64,(.+)$/i.exec(coverUrl);
  if (inline) return Buffer.from(inline[1], "base64");
  // Open Library's medium size is 180 px wide: enough for small covers, and much quicker.
  const url = box.width <= 180 ? coverUrl.replace(/^(https:\/\/covers\.openlibrary\.org\/.+)-L\.jpg$/, "$1-M.jpg") : coverUrl;
  return download(url, signal);
}

/** Always re-encoded: the slide renderer never gets the original bytes. */
async function fitCover(data: Buffer, box: Box): Promise<Cover | null> {
  if (!isPhoto(data)) return null;
  const image = sharp(data, { limitInputPixels: MAX_PIXELS });
  const original = await image.metadata();
  // Open Library sends a 1x1 image when it has no cover.
  if ((original.width ?? 0) < 10 || (original.height ?? 0) < 10) return null;
  const { data: jpeg, info } = await image
    .autoOrient()
    .resize({ ...box, fit: "inside" })
    .flatten({ background: "#FFFFFF" })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return { src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, width: info.width, height: info.height };
}

const DOWNLOADS_AT_ONCE = 10;
const ALL_COVERS_MS = 12_000;

/**
 * The user's own covers, scaled to fit the box. null when a book has none, or when it
 * can't be loaded in time, so a slow cover host never holds up the whole slide.
 */
export async function loadCovers(urls: string[], box: Box): Promise<Array<Cover | null>> {
  const covers: Array<Cover | null> = urls.map(() => null);
  const deadline = AbortSignal.timeout(ALL_COVERS_MS);
  let next = 0;
  // Unpacking needs far more memory than downloading, so that happens one by one.
  let unpacking: Promise<unknown> = Promise.resolve();
  await Promise.all(
    Array.from({ length: Math.min(DOWNLOADS_AT_ONCE, urls.length) }, async () => {
      while (next < urls.length && !deadline.aborted) {
        const i = next++;
        if (!urls[i]) continue;
        try {
          const data = await readCover(urls[i], box, deadline);
          if (!data) continue;
          const turn = unpacking.then(() => fitCover(data, box));
          unpacking = turn.catch(() => undefined);
          covers[i] = await turn;
        } catch {
          // This book gets a plain title card.
        }
      }
    }),
  );
  return covers;
}
