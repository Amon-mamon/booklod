import { ImageResponse } from "next/og";
import { onCloudflare } from "../hosting";
import { ApiError } from "../http";
import type { Recap } from "../services/recap";
import { loadCovers } from "./covers";
import { bold, medium, semiBold } from "./fonts.generated";
import { bookGrid, HEIGHT, slideElement, WIDTH } from "./slides";

type Font = { name: string; data: ArrayBuffer; weight: 500 | 600 | 700; style: "normal" };

let fonts: Font[] | undefined;

// Embedded in the code (scripts/embed-fonts.mjs) rather than read from disk, so this
// works on Cloudflare Workers too. Decoded once per server instance.
function loadFonts(): Font[] {
  const decode = (base64: string) => {
    const bytes = Buffer.from(base64, "base64");
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  };
  fonts ??= [
    { name: "Poppins", data: decode(medium), weight: 500, style: "normal" },
    { name: "Poppins", data: decode(semiBold), weight: 600, style: "normal" },
    { name: "Poppins", data: decode(bold), weight: 700, style: "normal" },
  ];
  return fonts;
}

async function draw(recap: Recap, index: number): Promise<ArrayBuffer> {
  const grid = bookGrid(recap.finished.length);
  const urls = index === 4 ? recap.finished.slice(0, grid.shown).map((b) => b.coverUrl) : [];
  const covers = await loadCovers(urls, grid.cover);
  const image = (shown: typeof covers) =>
    new ImageResponse(slideElement(recap, index, shown), { width: WIDTH, height: HEIGHT, fonts: loadFonts() }).arrayBuffer();
  if (!covers.some(Boolean)) return image(covers);
  try {
    return await image(covers);
  } catch (error) {
    // Covers reach the renderer as the original files (only their headers are checked),
    // so one that can't be decoded must not break the slide: draw title cards instead.
    console.error("[api] recap slide with covers failed, drawing without them", (error as Error)?.message);
    return image(covers.map(() => null));
  }
}

// Drawing needs a lot of memory, so each server instance does two at a time and the
// rest wait. A Worker isolate has 128 MB, so there it is one at a time.
const maxDrawing = () => (onCloudflare() ? 1 : 2);
let drawing = 0;
const waiting: Array<() => void> = [];

async function drawInTurn(recap: Recap, index: number): Promise<ArrayBuffer> {
  if (drawing >= maxDrawing()) await new Promise<void>((resolve) => waiting.push(resolve));
  else drawing += 1;
  try {
    return await draw(recap, index);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else drawing -= 1;
  }
}

const TIMEOUT_MS = 25_000;

/**
 * Draws one slide (1-5) as a 1080x1920 PNG. For letters Poppins doesn't have (Japanese,
 * Cyrillic, ...), next/og asks Google Fonts for them, sending just those letters.
 */
export async function renderSlide(recap: Recap, index: number): Promise<ArrayBuffer> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError("upstream_error", "This slide took too long to make. Please try again.")), TIMEOUT_MS);
  });
  try {
    return await Promise.race([drawInTurn(recap, index), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
