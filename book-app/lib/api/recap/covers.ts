import { imageSize, imageType } from "../images";
import { allowedImageHost } from "../validation";

export interface Cover {
  /** The original JPEG/PNG as a data URL. */
  src: string;
  /** Pixel size read from the file's header; the slide scales it to fit its box. */
  width: number;
  height: number;
}

// Same as the upload cap. Open Library's large covers are well under it.
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 4;

// Open Library answers with a redirect to archive.org. Every hop is checked, so a
// stored URL can't make the server call anything else. Uploaded covers live in
// this project's Supabase Storage, which allowedImageHost already accepts.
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

interface Box {
  width: number;
  height: number;
}

/** The original file: an uploaded cover, or one downloaded from an allowed host. */
async function readCover(coverUrl: string, box: Box, signal: AbortSignal): Promise<Buffer | null> {
  const inline = /^data:image\/[a-z]+;base64,(.+)$/i.exec(coverUrl);
  if (inline) {
    const data = Buffer.from(inline[1], "base64");
    return data.length <= MAX_BYTES ? data : null;
  }
  // Open Library's medium size is 180 px wide: enough for small covers, and much quicker.
  const url = box.width <= 180 ? coverUrl.replace(/^(https:\/\/covers\.openlibrary\.org\/.+)-L\.jpg$/, "$1-M.jpg") : coverUrl;
  return download(url, signal);
}

// The slide renderer decodes every cover at full size (there's no resizing step
// any more), so a tiny file that unpacks to a huge image is refused here, from
// its header, before it reaches the renderer. The per-cover cap fits an uploaded
// portrait cover (web: <= 1000 px long side; mobile: 1000 px wide, so ~1000x1500)
// and Open Library's large covers (~0.4 MP). The total keeps a whole slide inside
// a Worker's 128 MB; covers past it get a title card. A 16-bit PNG unpacks to
// twice the memory, so it counts double.
const MAX_PIXELS = 1_600_000;
const MAX_TOTAL_PIXELS = 4_000_000;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;

interface Budget {
  pixels: number;
  bytes: number;
}

/** The cover as the renderer gets it, or null to draw a title card instead. */
export function toCover(data: Buffer, budget: Budget = { pixels: 0, bytes: 0 }): Cover | null {
  // JPEG and PNG only: never SVG, PDF or other formats, and not WebP, which the renderer can't draw.
  const type = imageType(data);
  if (!type || type.ext === "webp") return null;
  const size = imageSize(data);
  // Open Library sends a 1x1 image when it has no cover.
  if (!size || size.width < 10 || size.height < 10) return null;
  // Baseline, extended and progressive JPEG only: the renderer can't decode lossless or arithmetic-coded ones.
  if (size.frame !== undefined && size.frame > 0xc2) return null;
  const pixels = size.width * size.height * (size.bitDepth === 16 ? 2 : 1);
  if (pixels > MAX_PIXELS) return null;
  if (budget.pixels + pixels > MAX_TOTAL_PIXELS || budget.bytes + data.length > MAX_TOTAL_BYTES) return null;
  budget.pixels += pixels;
  budget.bytes += data.length;
  return { src: `data:${type.contentType};base64,${data.toString("base64")}`, width: size.width, height: size.height };
}

const DOWNLOADS_AT_ONCE = 10;
const ALL_COVERS_MS = 12_000;

/**
 * The user's own covers with their sizes. null when a book has none, or when it
 * can't be loaded in time, so a slow cover host never holds up the whole slide.
 */
export async function loadCovers(urls: string[], box: Box): Promise<Array<Cover | null>> {
  const covers: Array<Cover | null> = urls.map(() => null);
  const deadline = AbortSignal.timeout(ALL_COVERS_MS);
  const budget: Budget = { pixels: 0, bytes: 0 };
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(DOWNLOADS_AT_ONCE, urls.length) }, async () => {
      while (next < urls.length && !deadline.aborted) {
        const i = next++;
        if (!urls[i]) continue;
        try {
          const data = await readCover(urls[i], box, deadline);
          if (data) covers[i] = toCover(data, budget);
        } catch {
          // This book gets a plain title card.
        }
      }
    }),
  );
  return covers;
}
