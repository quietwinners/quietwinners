// Reads an uploaded PNG, JPEG or WebP file and writes it out again with only the parts that draw the
// picture. A screenshot can carry EXIF data, a location, text notes, a color profile named after the
// screen, or bytes after the end of the image without the user knowing, so all of that is left out.
import { crc32 } from "node:zlib";

export const UPLOAD_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type UploadImageType = (typeof UPLOAD_IMAGE_TYPES)[number];

/** Longest side of an uploaded image in pixels. WebP files cannot be larger, and no screen is. */
export const UPLOAD_IMAGE_MAX_SIDE = 16_384;
/** Pixels of an uploaded image in all: a small file can unpack to more than a reader's browser holds. */
export const UPLOAD_IMAGE_MAX_PIXELS = 50_000_000;

/**
 * Why a file is refused: not one of the three formats (`unsupported`), cut off or broken
 * (`damaged`), a moving picture whose frames cannot be told apart (`animated`), more pixels than the
 * limits above (`dimensions`), or stored on its side with a note to turn it (`turned`).
 */
export type ImageRefusal = "unsupported" | "damaged" | "animated" | "dimensions" | "turned";

export interface CleanImage {
  contentType: UploadImageType;
  extension: "png" | "jpg" | "webp";
  width: number;
  height: number;
  bytes: Uint8Array;
}

interface Drawing {
  width: number;
  height: number;
  parts: readonly Uint8Array[];
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const EXTENSIONS: Readonly<Record<UploadImageType, CleanImage["extension"]>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const CLEANERS: Readonly<Record<UploadImageType, (file: Buffer) => Drawing | ImageRefusal>> = {
  "image/png": cleanPng,
  "image/jpeg": cleanJpeg,
  "image/webp": cleanWebp,
};

/** The format a file starts like, whatever its name or its sender says. */
function imageTypeOf(file: Buffer): UploadImageType | null {
  if (file.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return "image/jpeg";
  if (tag(file, 0) === "RIFF" && tag(file, 8) === "WEBP") return "image/webp";
  return null;
}

/** The image without its metadata, or why the file is refused. */
export function cleanImage(bytes: Uint8Array): CleanImage | ImageRefusal {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const contentType = imageTypeOf(file);
  if (!contentType) return "unsupported";
  const drawing = CLEANERS[contentType](file);
  if (typeof drawing === "string") return drawing;
  const { width, height, parts } = drawing;
  if (width < 1 || height < 1) return "damaged";
  if (Math.max(width, height) > UPLOAD_IMAGE_MAX_SIDE || width * height > UPLOAD_IMAGE_MAX_PIXELS)
    return "dimensions";
  return {
    contentType,
    extension: EXTENSIONS[contentType],
    width,
    height,
    bytes: Buffer.concat(parts),
  };
}

const tag = (file: Buffer, at: number) => file.toString("latin1", at, at + 4);

/**
 * Whether EXIF data says to turn or mirror the picture before showing it. The note goes with the
 * rest of that data, so the picture would come out lying on its side.
 */
function isTurned(exif: Buffer): boolean {
  const data = tag(exif, 0) === "Exif" ? exif.subarray(6) : exif;
  const little = data.toString("latin1", 0, 2) === "II";
  const read = (at: number, bytes: 2 | 4) => {
    if (at + bytes > data.length) return 0;
    return little ? data.readUIntLE(at, bytes) : data.readUIntBE(at, bytes);
  };
  const entries = read(4, 4) + 2;
  for (let left = read(entries - 2, 2), at = entries; left > 0 && at + 12 <= data.length; left -= 1, at += 12) {
    // Orientation: 1 is upright, 2 to 8 are turned or mirrored
    const turn = read(at, 2) === 0x0112 ? read(at + 8, 2) : 0;
    if (turn > 0) return turn > 1 && turn <= 8;
  }
  return false;
}

// ---- PNG ----

/**
 * Chunks that decide what the pixels look like, with the shortest and the longest data the format
 * gives them, so that nothing else travels in one. An animated file keeps its first picture.
 */
const PNG_CHUNKS: ReadonlyMap<string, readonly [number, number]> = new Map([
  ["IHDR", [13, 13]],
  ["PLTE", [3, 768]],
  ["tRNS", [1, 256]],
  ["cHRM", [32, 32]],
  ["gAMA", [4, 4]],
  ["sRGB", [1, 1]],
  ["cICP", [4, 4]],
  ["IDAT", [0, Number.POSITIVE_INFINITY]],
  ["IEND", [0, 0]],
]);

function cleanPng(file: Buffer): Drawing | ImageRefusal {
  const parts: Uint8Array[] = [PNG_SIGNATURE];
  let size = { width: 0, height: 0 };
  let drawn = false;
  let at = PNG_SIGNATURE.length;
  // Each chunk is its length, its name, its data and a checksum of the last two
  while (at + 12 <= file.length) {
    const length = file.readUInt32BE(at);
    const end = at + 12 + length;
    const name = tag(file, at + 4);
    const first = at === PNG_SIGNATURE.length;
    if (end > file.length || first !== (name === "IHDR")) return "damaged";
    const lengths = PNG_CHUNKS.get(name);
    if (lengths) {
      if (length < lengths[0] || length > lengths[1]) return "damaged";
      if (crc32(file.subarray(at + 4, end - 4)) !== file.readUInt32BE(end - 4)) return "damaged";
      parts.push(file.subarray(at, end));
    }
    if (name === "eXIf" && isTurned(file.subarray(at + 8, end - 4))) return "turned";
    if (first) size = { width: file.readUInt32BE(at + 8), height: file.readUInt32BE(at + 12) };
    if (name === "IDAT" && length > 0) drawn = true;
    if (name === "IEND") return drawn ? { ...size, parts } : "damaged";
    at = end;
  }
  return "damaged";
}

// ---- JPEG ----

const JPEG_END = 0xd9;
const JPEG_SCAN = 0xda;
/** Frame headers of the kinds browsers draw: baseline, extended and progressive. */
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2]);
/** The other kinds of frame: lossless, hierarchical and arithmetic-coded. */
const JPEG_OTHER_FRAMES = new Set([0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
/** Huffman tables, quantization tables and the restart interval. */
const JPEG_TABLES = new Set([0xc4, 0xdb, 0xdd]);

function cleanJpeg(file: Buffer): Drawing | ImageRefusal {
  const parts: Uint8Array[] = [file.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  let drawn = false;
  let at = 2;
  while (at < file.length) {
    if (file[at] !== 0xff) return "damaged";
    // A marker may be padded with any number of 0xff
    while (file[at] === 0xff) at += 1;
    const marker = file[at] ?? 0;
    at += 1;
    if (marker === JPEG_END)
      return size && drawn ? { ...size, parts: [...parts, Buffer.from([0xff, JPEG_END])] } : "damaged";
    // Markers without a length belong inside a scan or at the start of the file only
    if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return "damaged";
    if (at + 2 > file.length) return "damaged";
    const end = at + file.readUInt16BE(at);
    if (end < at + 2 || end > file.length) return "damaged";
    if (JPEG_OTHER_FRAMES.has(marker)) return "unsupported";
    if (marker === 0xe1 && isTurned(file.subarray(at + 2, end))) return "turned";
    if (JPEG_FRAMES.has(marker)) {
      if (size || end < at + 8) return "damaged";
      size = { width: file.readUInt16BE(at + 5), height: file.readUInt16BE(at + 3) };
    }
    if (JPEG_FRAMES.has(marker) || JPEG_TABLES.has(marker) || marker === JPEG_SCAN)
      parts.push(Buffer.from([0xff, marker]), file.subarray(at, end));
    else parts.push(...colorNote(marker, file.subarray(at, end)));
    at = end;
    if (marker === JPEG_SCAN) {
      if (!size) return "damaged";
      const scanEnd = endOfScan(file, at);
      if (scanEnd > at) drawn = true;
      parts.push(file.subarray(at, scanEnd));
      at = scanEnd;
    }
  }
  return "damaged";
}

/**
 * The two application segments that say how the colors are stored, at their fixed length: `JFIF`
 * without its thumbnail, and `Adobe`. Everything else in application segments is metadata.
 */
function colorNote(marker: number, segment: Buffer): Uint8Array[] {
  const starts = (name: string) => segment.toString("latin1", 2, 2 + name.length) === name;
  if (marker === 0xe0 && segment.length >= 16 && starts("JFIF\0"))
    return [Buffer.from([0xff, marker, 0, 16]), segment.subarray(2, 14), Buffer.from([0, 0])];
  if (marker === 0xee && segment.length >= 14 && starts("Adobe"))
    return [Buffer.from([0xff, marker, 0, 14]), segment.subarray(2, 14)];
  return [];
}

/** Where the picture data that starts at `at` ends: at the next marker that is not part of it. */
function endOfScan(file: Buffer, at: number): number {
  for (let next = file.indexOf(0xff, at); next !== -1; next = file.indexOf(0xff, next + 1)) {
    const follows = file[next + 1] ?? 0xff;
    // Inside a scan 0xff is written as 0xff 0x00, and 0xd0 to 0xd7 mark restarts
    if (follows !== 0 && !(follows >= 0xd0 && follows <= 0xd7)) return next;
  }
  return file.length;
}

// ---- WebP ----

const WEBP_ALPHA = 0x10;
const WEBP_ANIMATION = 0x02;

function cleanWebp(file: Buffer): Drawing | ImageRefusal {
  const total = file.readUInt32LE(4) + 8;
  if (total > file.length) return "damaged";
  const chunks: Uint8Array[] = [];
  let canvas: { width: number; height: number } | null = null;
  let picture: { width: number; height: number } | null = null;
  const keep = (name: string, data: Uint8Array) => {
    const head = Buffer.alloc(8);
    head.write(name, "latin1");
    head.writeUInt32LE(data.length, 4);
    chunks.push(head, data, ...(data.length % 2 ? [Buffer.alloc(1)] : []));
  };
  let at = 12;
  while (at + 8 <= total) {
    const name = tag(file, at);
    const end = at + 8 + file.readUInt32LE(at + 4);
    if (end > total) return "damaged";
    const data = file.subarray(at + 8, end);
    if (name === "ANIM" || name === "ANMF") return "animated";
    if (name === "EXIF" && isTurned(data)) return "turned";
    if (name === "VP8X") {
      if (chunks.length || data.length < 10) return "damaged";
      const flags = data[0] ?? 0;
      if (flags & WEBP_ANIMATION) return "animated";
      canvas = { width: data.readUIntLE(4, 3) + 1, height: data.readUIntLE(7, 3) + 1 };
      // The other flags announce the profile and the metadata that are left out
      keep(name, Buffer.concat([Buffer.from([flags & WEBP_ALPHA, 0, 0, 0]), data.subarray(4, 10)]));
    } else if (name === "ALPH") {
      keep(name, data);
    } else if (name === "VP8 " || name === "VP8L") {
      if (picture) return "damaged";
      picture = name === "VP8 " ? lossySize(data) : losslessSize(data);
      if (!picture) return "damaged";
      keep(name, data);
    }
    at = end + (end % 2);
  }
  if (!picture) return "damaged";
  if (canvas && (canvas.width !== picture.width || canvas.height !== picture.height))
    return "damaged";
  const body = Buffer.concat(chunks);
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return { ...picture, parts: [head, body] };
}

function lossySize(data: Buffer): { width: number; height: number } | null {
  const keyFrame = data.length >= 10 && ((data[0] ?? 1) & 1) === 0;
  if (!keyFrame || data.readUIntBE(3, 3) !== 0x9d012a) return null;
  return { width: data.readUInt16LE(6) & 0x3fff, height: data.readUInt16LE(8) & 0x3fff };
}

function losslessSize(data: Buffer): { width: number; height: number } | null {
  if (data.length < 5 || data[0] !== 0x2f) return null;
  const bits = data.readUInt32LE(1);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}
