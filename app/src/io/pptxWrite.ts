import { requireIoWasm, wasmPptxParts, wasmPptxToBytes } from '../engine/ioWasmBridge.ts';

export interface PptxKpiItem {
  label: string;
  value: string | number;
}

export interface PptxSectionModel {
  heading?: string;
  note?: string;
  kpis?: ReadonlyArray<PptxKpiItem>;
  cols?: ReadonlyArray<string>;
  rows?: ReadonlyArray<ReadonlyArray<unknown>>;
  bullets?: ReadonlyArray<string>;
  image?: { alt: string } | null;
}

export interface PptxReportModel {
  title: string;
  subtitle?: string;
  sections: ReadonlyArray<PptxSectionModel>;
}

export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function pptxParts(m: PptxReportModel): Record<string, string> {
  return requireIoWasm('pptxParts', wasmPptxParts(m));
}

export const toPptx = (m: PptxReportModel): Uint8Array =>
  requireIoWasm('toPptx', wasmPptxToBytes(m));
