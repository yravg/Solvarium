// WF-T13 (UPDATE-18): the date a site photo was taken, read from its EXIF block (JPEG APP1 "Exif", TIFF IFD0 -> Exif IFD tag 0x9003
// DateTimeOriginal, else 0x9004 DateTimeDigitized, else IFD0 0x0132 DateTime). Pure, bounded reads; nothing is decoded but the tags.
//
// Contract: exifDate(bytes) -> 'YYYY-MM-DD' | null   (null for a PNG / HEIC / a JPEG without EXIF or with an unreadable block; never throws)

import { wasmExifDate } from '../engine/ioWasmBridge.ts';

export type ExifBytesInput = Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined;

interface TiffEntry {
  type: number;
  count: number;
  value: number;
}

export function exifDate(bytes: ExifBytesInput): string | null {
  const b = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes || []);
  const w = wasmExifDate(b);
  if (w !== null) return w || null;
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xFF) {
    const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xDA || len < 2) return null; // image data starts: no EXIF before it
    if (marker === 0xE1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66 && b[i + 8] === 0 && b[i + 9] === 0) return tiffDate(b, i + 10, Math.min(b.length, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

function tiffDate(b: Uint8Array, t: number, end: number): string | null {
  const le = b[t] === 0x49 && b[t + 1] === 0x49;
  if (!le && !(b[t] === 0x4D && b[t + 1] === 0x4D)) return null;
  const u16 = (o: number): number => (o + 2 > end ? -1 : le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number): number => (o + 4 > end ? -1 : le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216 : b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
  const ifd = (off: number): Map<number, TiffEntry> => { const at = t + off, n = u16(at), out = new Map<number, TiffEntry>(); if (n < 0 || n > 512) return out; for (let k = 0; k < n; k++) { const e = at + 2 + k * 12; if (e + 12 > end) break; out.set(u16(e), { type: u16(e + 2), count: u32(e + 4), value: u32(e + 8) }); } return out; };
  const ascii = (e: TiffEntry | undefined): string | null => { if (!e || e.type !== 2 || e.count < 10 || e.count > 64) return null; const at = t + e.value; if (at + e.count > end) return null; return String.fromCharCode(...b.subarray(at, at + 19)); };
  const day = (s: string | null): string | null => { const m = s && /^(\d{4}):(\d{2}):(\d{2})/.exec(s); return m && m[1] !== '0000' && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : null; };
  const first = u32(t + 4); if (first < 8) return null;
  const ifd0 = ifd(first), ex = ifd0.get(0x8769), sub = ex ? ifd(ex.value) : new Map<number, TiffEntry>();
  return day(ascii(sub.get(0x9003))) || day(ascii(sub.get(0x9004))) || day(ascii(ifd0.get(0x0132)));
}
