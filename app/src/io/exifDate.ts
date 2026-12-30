import { requireIoWasm, wasmExifDate } from '../engine/ioWasmBridge.ts';

export type ExifBytesInput = Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined;

export function exifDate(bytes: ExifBytesInput): string | null {
  const b = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes || []);
  return requireIoWasm('exifDate', wasmExifDate(b)) || null;
}
