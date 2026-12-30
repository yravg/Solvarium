import { requireIoWasm, wasmXlsxNamesParse, wasmXlsxNamesPatch, wasmXlsxNamesRemap } from '../engine/ioWasmBridge.ts';

export interface NamedRef {
  name: string;
  ref: string;
}

export interface DefinedNameEntry extends NamedRef {
  localSheetId: number | null;
}

export interface BarSpan {
  key: string;
  row: number;
  col: number;
  colEnd: number;
}

export interface OrphanNamedRef extends NamedRef {
  reason: string;
}

export interface RemapNamesInput {
  names: NamedRef[];
  sheet: string;
  oldSpans: BarSpan[];
  newSpans: BarSpan[];
}

export interface RemapNamesResult {
  names: NamedRef[];
  moved: number;
  kept: number;
  orphans: OrphanNamedRef[];
}

export function remapNames({ names, sheet, oldSpans, newSpans }: RemapNamesInput): RemapNamesResult {
  return requireIoWasm('remapNames', wasmXlsxNamesRemap<RemapNamesResult>({ names, sheet, oldSpans, newSpans }));
}

export function parseDefinedNames(wb: string): DefinedNameEntry[] {
  return requireIoWasm('parseDefinedNames', wasmXlsxNamesParse<DefinedNameEntry[]>(wb));
}

export function patchWorkbookXml(wb: string, refs: ReadonlyArray<string | null | undefined>): string {
  return requireIoWasm('patchWorkbookXml', wasmXlsxNamesPatch(wb, refs.map((r) => (r == null ? null : r))));
}
