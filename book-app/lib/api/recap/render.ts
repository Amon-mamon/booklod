import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { ApiError } from "../http";
import type { Recap } from "../services/recap";
import { loadCovers } from "./covers";
import { bookGrid, HEIGHT, slideElement, WIDTH } from "./slides";

const FONTS = [
  { file: "Poppins-Medium.ttf", weight: 500 },
  { file: "Poppins-SemiBold.ttf", weight: 600 },
  { file: "Poppins-Bold.ttf", weight: 700 },
] as const;

let fonts: Promise<Array<{ name: string; data: Buffer; weight: 500 | 600 | 700; style: "normal" }>> | undefined;

// Read once per server instance. next.config.ts makes sure the files are deployed.
function loadFonts() {
  fonts ??= Promise.all(
    FONTS.map(async ({ file, weight }) => ({
      name: "Poppins",
      data: await readFile(path.join(process.cwd(), "assets/fonts", file)),
      weight,
      style: "normal" as const,
    })),
  ).catch((error: unknown) => {
    fonts = undefined;
    throw error;
  });
  return fonts;
}

async function draw(recap: Recap, index: number): Promise<ArrayBuffer> {
  const grid = bookGrid(recap.finished.length);
  const urls = index === 4 ? recap.finished.slice(0, grid.shown).map((b) => b.coverUrl) : [];
  const [fontData, covers] = await Promise.all([loadFonts(), loadCovers(urls, grid.cover)]);
  return new ImageResponse(slideElement(recap, index, covers), { width: WIDTH, height: HEIGHT, fonts: fontData }).arrayBuffer();
}

// Drawing needs a lot of memory, so each server instance does two at a time and the rest wait.
const MAX_DRAWING = 2;
let drawing = 0;
const waiting: Array<() => void> = [];

async function drawInTurn(recap: Recap, index: number): Promise<ArrayBuffer> {
  if (drawing >= MAX_DRAWING) await new Promise<void>((resolve) => waiting.push(resolve));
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
