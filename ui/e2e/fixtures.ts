import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** An 8×6 black JPEG (made with `vips black tiny.jpg 8 6`). */
const TINY_JPEG = Buffer.from(
  "/9j/4QC8RXhpZgAASUkqAAgAAAAGABIBAwABAAAAAQAAABoBBQABAAAAVgAAABsBBQABAAAAXgAAACgBAwABAAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAZgAAAAAAAAA4YwAA6AMAADhjAADoAwAABgAAkAcABAAAADAyMTABkQcABAAAAAECAwAAoAcABAAAADAxMDABoAMAAQAAAP//AAACoAQAAQAAAAgAAAADoAQAAQAAAAYAAAAAAAAA/9sAQwAIBgYHBgUIBwcHCQkICgwUDQwLCwwZEhMPFB0aHx4dGhwcICQuJyAiLCMcHCg3KSwwMTQ0NB8nOT04MjwuMzQy/8AACwgABgAIAQERAP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/aAAgBAQAAPwD5/r//2Q==",
  "base64",
);

/** A JPEG whose bytes differ per `seed` (trailing bytes after the image data). */
export function jpeg(seed: number): Buffer {
  return Buffer.concat([
    TINY_JPEG,
    Buffer.from([seed & 0xff, (seed >> 8) & 0xff]),
  ]);
}

/** Camera details written into a test JPEG's EXIF. */
export interface Gear {
  make: string;
  model: string;
  lens?: string;
  /** Focal length in millimetres. */
  focal?: number;
  /** Exposure time as a fraction of a second. */
  shutter?: [numerator: number, denominator: number];
  /** The f-number. */
  aperture?: number;
  iso?: number;
}

/** When and where a test photo was taken, written into its EXIF. */
export interface Taken {
  /** The camera's local time, `YYYY-MM-DDTHH:MM:SS`. */
  at: string;
  /** Its offset from UTC, such as `+09:00`. */
  offset?: string;
  /** Latitude and longitude in degrees. */
  gps?: [latitude: number, longitude: number];
}

/** A little-endian TIFF block with the IFD0, Exif and GPS tags of `gear`
 * and `taken`. */
function exifBlock(gear: Partial<Gear>, taken?: Taken): Buffer {
  type Entry = { tag: number; type: number; count: number; data: Buffer };
  const ascii = (tag: number, text: string): Entry => {
    const data = Buffer.from(`${text}\0`, "latin1");
    return { tag, type: 2, count: data.length, data };
  };
  // Entries go in the order of their tags.
  const ifd0: Entry[] = [];
  if (gear.make) ifd0.push(ascii(0x010f, gear.make));
  if (gear.model) ifd0.push(ascii(0x0110, gear.model));
  const exif: Entry[] = [];
  const rational = (tag: number, numerator: number, denominator: number) => {
    const data = Buffer.alloc(8);
    data.writeUInt32LE(numerator, 0);
    data.writeUInt32LE(denominator, 4);
    return { tag, type: 5, count: 1, data };
  };
  if (gear.shutter) exif.push(rational(0x829a, ...gear.shutter));
  if (gear.aperture !== undefined)
    exif.push(rational(0x829d, Math.round(gear.aperture * 10), 10));
  if (gear.iso !== undefined) {
    const data = Buffer.alloc(4);
    data.writeUInt16LE(gear.iso, 0);
    exif.push({ tag: 0x8827, type: 3, count: 1, data });
  }
  if (taken) {
    const at = taken.at.replace("T", " ").replace(/-/g, ":");
    exif.push(ascii(0x9003, at));
    if (taken.offset) exif.push(ascii(0x9011, taken.offset));
  }
  if (gear.focal !== undefined)
    exif.push(rational(0x920a, Math.round(gear.focal * 10), 10));
  if (gear.lens) exif.push(ascii(0xa434, gear.lens));
  const gps: Entry[] = [];
  /** Degrees, minutes and seconds, as rationals. */
  const angle = (tag: number, degrees: number): Entry => {
    const data = Buffer.alloc(24);
    const hundredths = Math.round(Math.abs(degrees) * 360_000);
    const parts = [
      [Math.floor(hundredths / 360_000), 1],
      [Math.floor((hundredths % 360_000) / 6000), 1],
      [hundredths % 6000, 100],
    ];
    parts.flat().forEach((n, i) => data.writeUInt32LE(n, i * 4));
    return { tag, type: 5, count: 3, data };
  };
  if (taken?.gps) {
    const [latitude, longitude] = taken.gps;
    gps.push(
      ascii(1, latitude < 0 ? "S" : "N"),
      angle(2, latitude),
      ascii(3, longitude < 0 ? "W" : "E"),
      angle(4, longitude),
    );
  }

  const ifdSize = (n: number) => 2 + n * 12 + 4;
  // Header, IFD0 (with the pointers to the others), Exif IFD, GPS IFD when
  // there is one, then long values.
  const ifd0At = 8;
  const pointers = gps.length > 0 ? 2 : 1;
  const exifAt = ifd0At + ifdSize(ifd0.length + pointers);
  const gpsAt = exifAt + ifdSize(exif.length);
  let dataAt = gpsAt + (gps.length > 0 ? ifdSize(gps.length) : 0);
  const out: Buffer[] = [Buffer.from("II*\0"), Buffer.alloc(4)];
  out[1]!.writeUInt32LE(ifd0At, 0);
  const extra: Buffer[] = [];
  const ifd = (entries: Entry[]) => {
    const head = Buffer.alloc(ifdSize(entries.length));
    head.writeUInt16LE(entries.length, 0);
    entries.forEach((e, i) => {
      const at = 2 + i * 12;
      head.writeUInt16LE(e.tag, at);
      head.writeUInt16LE(e.type, at + 2);
      head.writeUInt32LE(e.count, at + 4);
      if (e.data.length <= 4) e.data.copy(head, at + 8);
      else {
        head.writeUInt32LE(dataAt, at + 8);
        extra.push(e.data);
        dataAt += e.data.length;
      }
    });
    return head;
  };
  const pointer = (tag: number, to: number): Entry => {
    const data = Buffer.alloc(4);
    data.writeUInt32LE(to, 0);
    return { tag, type: 4, count: 1, data };
  };
  ifd0.push(pointer(0x8769, exifAt));
  if (gps.length > 0) ifd0.push(pointer(0x8825, gpsAt));
  out.push(ifd(ifd0), ifd(exif));
  if (gps.length > 0) out.push(ifd(gps));
  out.push(...extra);
  return Buffer.concat(out);
}

/**
 * Like `jpeg(seed)`, with `gear` in its EXIF: make, model and, when given,
 * lens and settings.
 */
export function jpegWithGear(seed: number, gear: Gear): Buffer {
  return withExif(seed, exifBlock(gear));
}

/** Like `jpeg(seed)`, with when and where it was taken in its EXIF. */
export function jpegTaken(seed: number, taken: Taken): Buffer {
  return withExif(seed, exifBlock({}, taken));
}

function withExif(seed: number, tiff: Buffer): Buffer {
  const app1 = Buffer.alloc(4);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(2 + 6 + tiff.length, 2);
  // Where the tiny JPEG's own EXIF segment (right after SOI) ends.
  const afterExif = 4 + TINY_JPEG.readUInt16BE(4);
  return Buffer.concat([
    TINY_JPEG.subarray(0, 2),
    app1,
    Buffer.from("Exif\0\0", "latin1"),
    tiff,
    TINY_JPEG.subarray(afterExif),
    Buffer.from([seed & 0xff, (seed >> 8) & 0xff]),
  ]);
}

/** Creates a temporary folder containing `files` (name → contents). */
export function folder(files: Record<string, Buffer>): string {
  const dir = mkdtempSync(join(tmpdir(), "picturesque-e2e-"));
  for (const [name, contents] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, contents);
  }
  return dir;
}
