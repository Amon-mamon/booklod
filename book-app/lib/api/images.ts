// Image type and size detection from the file's bytes. No image library here:
// this module is imported by every library/profile write and by the recap
// renderer, and it has to run on Node (Vercel) and on Cloudflare Workers.

export interface ImageType {
  ext: "jpg" | "png" | "webp";
  contentType: "image/jpeg" | "image/png" | "image/webp";
}

/** JPEG, PNG or WebP by the file's first bytes (never by a declared type), else null. */
export function imageType(data: Buffer): ImageType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { ext: "jpg", contentType: "image/jpeg" };
  if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return { ext: "png", contentType: "image/png" };
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

export function isPhoto(data: Buffer): boolean {
  return imageType(data) !== null;
}

/**
 * New uploads: JPEG or PNG only. WebP is still recognised (old data, the recap
 * skips it) but not accepted, because the recap renderer can't draw it. Both
 * clients only send JPEG.
 */
export function isUploadableType(type: ImageType | null): type is ImageType {
  return type !== null && type.ext !== "webp";
}

export interface ImageSize {
  width: number;
  height: number;
  /** JPEG only: the start-of-frame marker (C0 baseline, C1 extended, C2 progressive, ...). */
  frame?: number;
  /** PNG only: bits per channel (1, 2, 4, 8 or 16). */
  bitDepth?: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Width and height from the IHDR chunk, which must come first. */
function pngSize(data: Buffer): ImageSize | null {
  if (data.length < 25 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (data.readUInt32BE(8) !== 13 || data.toString("latin1", 12, 16) !== "IHDR") return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), bitDepth: data[24] };
}

// Start-of-frame markers carry the size. C4 (DHT), C8 (JPG) and CC (DAC) share
// the range but aren't frames.
const isFrameMarker = (marker: number) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
// Markers without a length field: TEM and RST0-7. SOI/EOI are handled separately.
const isStandalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/**
 * Walks the JPEG segments by their length fields up to the scan (SOS), and
 * requires exactly one frame header before it. Anything unexpected (bytes
 * outside a segment, a second SOI, EOI, a second frame, no frame or no scan, a
 * truncated segment) gives null, so a crafted file can't show a fake size to
 * this parser and a different one to the decoder.
 */
function jpegSize(data: Buffer): ImageSize | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let found: ImageSize | null = null;
  let at = 2;
  while (at < data.length) {
    if (data[at] !== 0xff) return null;
    // Any number of FF fill bytes may come before a marker.
    while (at < data.length && data[at] === 0xff) at += 1;
    if (at >= data.length) return null;
    const marker = data[at];
    at += 1;
    if (marker === 0xda) return found;
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9) return null;
    if (isStandalone(marker)) continue;
    if (at + 2 > data.length) return null;
    const length = data.readUInt16BE(at);
    if (length < 2 || at + length > data.length) return null;
    if (isFrameMarker(marker)) {
      if (found || length < 7) return null;
      found = { height: data.readUInt16BE(at + 3), width: data.readUInt16BE(at + 5), frame: marker };
    }
    at += length;
  }
  return null;
}

/** Pixel size of a JPEG or PNG read from its header, without decoding it. null for anything else. */
export function imageSize(data: Buffer): ImageSize | null {
  const type = imageType(data);
  if (type?.ext === "png") return pngSize(data);
  if (type?.ext === "jpg") return jpegSize(data);
  return null;
}
