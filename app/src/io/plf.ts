import { requireIoWasm, wasmPlfParse, wasmPlfParseBytes, wasmPlfWrite, wasmPlfWriteBytes } from '../engine/ioWasmBridge.ts';

export interface PlfNode {
  num: string;
  label: string;
  labelRaw?: string;
  pairs: [string, string | null][];
  rawKeys?: (string | undefined)[];
  rawVals?: (string | undefined)[];
  children: PlfNode[];
}

export type PlfDoc =
  | { kind: 'paren'; root: PlfNode; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { kind: 'xml'; root: { text: string }; text: string; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { kind: 'empty'; root: null; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { error: string; offset: number; kind?: undefined; root?: undefined };

export function parsePlf(input: unknown): PlfDoc {
  if (typeof input === 'string') {
    const w = requireIoWasm('parsePlf', wasmPlfParse(input));
    return (w.ok && w.doc ? w.doc : { error: w.error || 'parse error', offset: w.offset ?? 0 }) as PlfDoc;
  }
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const w = requireIoWasm('parsePlf', wasmPlfParseBytes(input));
    return (w.ok && w.doc ? w.doc : { error: w.error || 'parse error', offset: w.offset ?? 0 }) as PlfDoc;
  }
  return { error: 'expected text or bytes', offset: 0 };
}

export function writePlf(doc: PlfDoc | null | undefined): string {
  if (!doc || 'error' in doc) return '';
  return requireIoWasm('writePlf', wasmPlfWrite(doc));
}

export function writePlfBytes(doc: PlfDoc | null | undefined): Uint8Array {
  if (!doc || 'error' in doc) return new Uint8Array(0);
  return requireIoWasm('writePlfBytes', wasmPlfWriteBytes(doc));
}

export function findNode(node: PlfNode | null | undefined, path: string | string[]): PlfNode | null {
  if (!node) return null;
  const segs = Array.isArray(path) ? path : String(path).split('/').filter(s => s !== '');
  let cur: PlfNode = node;
  let i = segs.length && segs[0] === cur.label ? 1 : 0;
  for (; i < segs.length; i++) {
    const next = (cur.children || []).find(c => c.label === segs[i]);
    if (!next) return null;
    cur = next;
  }
  return cur;
}

export function getPair(node: PlfNode | null | undefined, key: string): string | null | undefined {
  if (!node || !node.pairs) return undefined;
  const p = node.pairs.find(x => x[0] === key);
  return p ? p[1] : undefined;
}

export function setPair(node: PlfNode | null | undefined, key: string, value: string | null): PlfNode | null | undefined {
  if (!node || !Array.isArray(node.pairs)) return node;
  const i = node.pairs.findIndex(p => p[0] === key);
  if (i < 0) {
    node.pairs.push([key, value]);
    if (!node.rawKeys) node.rawKeys = [];
    if (!node.rawVals) node.rawVals = [];
    node.rawKeys.push(undefined);
    node.rawVals.push(undefined);
    return node;
  }
  node.pairs[i][1] = value;
  if (!node.rawVals) node.rawVals = [];
  node.rawVals[i] = undefined;
  return node;
}
