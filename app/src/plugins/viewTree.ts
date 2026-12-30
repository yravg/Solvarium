import { requireAgentWasm, wasmPluginViewTree } from '../engine/agentWasmBridge.ts';

export type ModViewNode =
  | { type: 'text'; text: string; tone?: 'muted' | 'strong' }
  | { type: 'badge'; text: string; tone?: 'info' | 'ok' | 'warn' | 'bad' }
  | { type: 'list'; ordered: boolean; items: ModViewNode[] }
  | { type: 'table'; columns: string[]; rows: ModViewNode[][] }
  | { type: 'button'; label: string; propose: { label: string; edits: any[] } };

export type NormalizedModResult =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'view'; view: ModViewNode[] }
  | { kind: 'proposal'; proposal: { label: string; edits: any[] } }
  | { kind: 'error'; error: string };

export const VIEW_TYPES = ['text', 'list', 'table', 'badge', 'button'];
export const TONES: Record<'text' | 'badge', string[]> = { text: ['muted', 'strong'], badge: ['info', 'ok', 'warn', 'bad'] };
export const CAPS = { nodes: 400, top: 50, text: 2000, label: 80, items: 100, columns: 12, rows: 200 };

interface WasmViewTreeOut {
  normalizedView: { ok: true; view: ModViewNode[]; errors: string[] } | { ok: false; errors: string[] };
  viewText: string;
  normalizedResult: NormalizedModResult;
}

const EMPTY_VIEW_TREE: WasmViewTreeOut = {
  normalizedView: { ok: false, errors: ['engine loading'] },
  viewText: '',
  normalizedResult: { kind: 'empty' },
};

export function normalizeView(input: unknown): { ok: true; view: ModViewNode[]; errors: string[] } | { ok: false; errors: string[] } {
  const w = requireAgentWasm(
    'normalizeView',
    wasmPluginViewTree<WasmViewTreeOut>({ view: input ?? null }),
    () => EMPTY_VIEW_TREE,
  );
  return w.normalizedView;
}

export function normalizeResult(r: unknown): NormalizedModResult {
  const w = requireAgentWasm(
    'normalizeResult',
    wasmPluginViewTree<WasmViewTreeOut>({ result: r ?? null }),
    () => EMPTY_VIEW_TREE,
  );
  return w.normalizedResult;
}

export function viewText(view: ModViewNode[] | null | undefined): string {
  if (!view || !view.length) return '';
  const raw = view.map((n) =>
    n.type === 'table'
      ? { ...n, rows: n.rows.map((r) => r.map((c) => (c && c.type === 'text' ? c.text : c))) }
      : n,
  );
  const w = requireAgentWasm(
    'viewText',
    wasmPluginViewTree<WasmViewTreeOut>({ view: raw }),
    () => EMPTY_VIEW_TREE,
  );
  return w.viewText;
}
