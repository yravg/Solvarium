import { requireAgentWasm, wasmAgentDocsBlock } from '../engine/agentWasmBridge.ts';

export interface DocumentOcrInfo {
  confidence: number;
  lowPages: number[];
}

export interface DocumentFacts {
  dated?: { iso: string } | null;
  periods?: Array<{ text: string; due?: { iso: string; rule: string } | null }>;
  clauses?: string[];
}

export interface ChatDocRef {
  name?: string;
  kind?: string;
  text?: string;
  pages?: number;
  ocr?: DocumentOcrInfo | null;
  facts?: DocumentFacts | null;
  sheets?: unknown[];
}

export const DOCS_MAX_CHARS = 20000;

export function refsNote(refs: Array<ChatDocRef | null | undefined> | null | undefined): string {
  const w = requireAgentWasm(
    'refsNote',
    wasmAgentDocsBlock<{ refsNote?: string }>({ refs: refs || [], max: DOCS_MAX_CHARS }),
    () => ({ refsNote: '' }),
  );
  return w.refsNote || '';
}

export function docsBlock(refs: Array<ChatDocRef | null | undefined> | null | undefined, max = DOCS_MAX_CHARS): string {
  const w = requireAgentWasm(
    'docsBlock',
    wasmAgentDocsBlock<{ docsCut?: string }>({ refs: refs || [], max }),
    () => ({ docsCut: '' }),
  );
  return w.docsCut || '';
}
