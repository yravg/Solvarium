// MOD-002 (home-hub PRD 5.4): the declarative view a SolvaMod's worker returns. Solvarium renders it (views/mods/ModView.jsx) as React text
// nodes, so no mod HTML or script ever reaches the page: "<script>" in a view shows as text. Pure: node tests import it.
//
//   normalizeView(input)  -> { ok, view?: [node], errors }   a node or a list of nodes; every string trimmed to its cap, numbers become text
//     text   { type: 'text', text, tone?: 'muted' | 'strong' }
//     badge  { type: 'badge', text, tone?: 'info' | 'ok' | 'warn' | 'bad' }
//     list   { type: 'list', items: [string | text | badge], ordered?: bool }
//     table  { type: 'table', columns: [string], rows: [[string | number | badge]] }
//     button { type: 'button', label, propose: { label, edits } }   a button can only ask for a proposal (MOD-003)
//   normalizeResult(r)    -> { kind: 'text' | 'view' | 'proposal' | 'empty' | 'error', text?, view?, proposal?, error? }   what a run returned:
//                            a string or { text } | { view } | { proposal } | a bare node or node list
//   viewText(view)        -> string   the view as plain lines (the Assist thread, a status item)
// Refusals: an unknown type, a missing field or a view over its caps refuses the whole view with one sentence per problem; nothing throws.
import { wasmPluginViewTree } from '../engine/agentWasmBridge.ts';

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

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const cell = (v: unknown, max: number): string | null => (typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' ? v.slice(0, max) : null);

export function normalizeView(input: unknown): { ok: true; view: ModViewNode[]; errors: string[] } | { ok: false; errors: string[] } {
  const w = wasmPluginViewTree<{ view?: { ok: true; view: ModViewNode[]; errors: string[] } | { ok: false; errors: string[] } }>({ view: input ?? null });
  if (w && w.view && typeof w.view.ok === 'boolean') return w.view;
  const errors: string[] = [];
  let count = 0;
  const node = (n: unknown, at: string, allow: string[] = VIEW_TYPES): ModViewNode | null => {
    if (++count > CAPS.nodes) { if (count === CAPS.nodes + 1) errors.push('the view has more than ' + CAPS.nodes + ' parts'); return null; }
    if (typeof n === 'string' && allow.includes('text')) return { type: 'text', text: n.slice(0, CAPS.text) };
    if (!isObj(n)) { errors.push(at + ' must be an object with a type'); return null; }
    if (!allow.includes(n.type)) { errors.push(at + ': unknown view type "' + String(n.type) + '" (one of ' + allow.join(', ') + ')'); return null; }
    const tone = (t: 'text' | 'badge') => (n.tone != null && TONES[t].includes(n.tone) ? { tone: n.tone } : {});
    if (n.type === 'text' || n.type === 'badge') {
      const text = cell(n.text, n.type === 'text' ? CAPS.text : CAPS.label);
      if (text == null) { errors.push(at + '.text must be text'); return null; }
      return { type: n.type, text, ...tone(n.type) } as ModViewNode;
    }
    if (n.type === 'list') {
      if (!Array.isArray(n.items)) { errors.push(at + '.items must be a list'); return null; }
      if (n.items.length > CAPS.items) errors.push(at + '.items: at most ' + CAPS.items);
      return { type: 'list', ordered: n.ordered === true, items: n.items.slice(0, CAPS.items).map((x, i) => node(x, at + '.items[' + i + ']', ['text', 'badge'])).filter(Boolean) as ModViewNode[] };
    }
    if (n.type === 'table') {
      if (!Array.isArray(n.columns) || !n.columns.every((c) => cell(c, CAPS.label) != null)) { errors.push(at + '.columns must be a list of texts'); return null; }
      if (!Array.isArray(n.rows) || !n.rows.every(Array.isArray)) { errors.push(at + '.rows must be a list of rows (lists)'); return null; }
      if (n.columns.length > CAPS.columns) errors.push(at + '.columns: at most ' + CAPS.columns);
      if (n.rows.length > CAPS.rows) errors.push(at + '.rows: at most ' + CAPS.rows);
      const cols = n.columns.slice(0, CAPS.columns).map((c) => cell(c, CAPS.label)!);
      const rows: ModViewNode[][] = n.rows.slice(0, CAPS.rows).map((r: any[], ri: number) => cols.map((_, ci) => {
        const v = r[ci];
        if (v == null) return { type: 'text' as const, text: '' };
        const t = cell(v, CAPS.label * 4);
        return t != null ? { type: 'text' as const, text: t } : node(v, at + '.rows[' + ri + '][' + ci + ']', ['badge']) || { type: 'text' as const, text: '' };
      }));
      return { type: 'table', columns: cols, rows };
    }
    // button: a proposal and nothing else
    const label = cell(n.label, CAPS.label), p = n.propose;
    if (!label) { errors.push(at + '.label must be text'); return null; }
    if (!isObj(p) || typeof p.label !== 'string' || !p.label.trim() || !Array.isArray(p.edits) || !p.edits.length) {
      errors.push(at + '.propose must be a change set { label, edits } (a button can only ask for a proposal)'); return null;
    }
    for (const k of Object.keys(n)) if (!['type', 'label', 'propose'].includes(k)) errors.push(at + ': a button takes only label and propose, not "' + k + '"');
    let edits: any[]; try { edits = JSON.parse(JSON.stringify(p.edits)); } catch { errors.push(at + '.propose.edits must be plain data'); return null; }
    return { type: 'button', label, propose: { label: p.label.slice(0, CAPS.label * 2), edits } };
  };
  const list = Array.isArray(input) ? input : [input];
  if (input == null || !list.length) return { ok: false, errors: ['the view is empty'] };
  if (list.length > CAPS.top) errors.push('the view has more than ' + CAPS.top + ' top-level parts');
  const view = list.slice(0, CAPS.top).map((n, i) => node(n, 'view[' + i + ']')).filter(Boolean) as ModViewNode[];
  return errors.length ? { ok: false, errors } : { ok: true, view, errors: [] };
}

export function normalizeResult(r: unknown): NormalizedModResult {
  if (r == null || r === '') return { kind: 'empty' };
  if (typeof r === 'string' || typeof r === 'number') return { kind: 'text', text: String(r).slice(0, CAPS.text) };
  if (isObj(r) && r.proposal != null) {
    const p = r.proposal;
    return isObj(p) && typeof p.label === 'string' && Array.isArray(p.edits) && p.edits.length ? { kind: 'proposal', proposal: { label: p.label, edits: p.edits } } : { kind: 'error', error: 'proposal must be a change set { label, edits }' };
  }
  if (isObj(r) && r.view != null) { const v = normalizeView(r.view); return v.ok ? { kind: 'view', view: v.view } : { kind: 'error', error: v.errors.join('; ') }; }
  if (isObj(r) && !r.type && r.text != null) { const t = cell(r.text, CAPS.text); return t != null ? { kind: 'text', text: t } : { kind: 'error', error: 'text must be text' }; }
  const v = normalizeView(r);
  return v.ok ? { kind: 'view', view: v.view } : { kind: 'error', error: v.errors.join('; ') };
}

export function viewText(view: ModViewNode[] | null | undefined): string {
  const out: string[] = [];
  const one = (n: ModViewNode): string => (n.type === 'badge' ? '[' + n.text + ']' : n.type === 'text' ? n.text : '');
  for (const n of view || []) {
    if (n.type === 'text' || n.type === 'badge') out.push(one(n));
    else if (n.type === 'list') n.items.forEach((x, i) => out.push((n.ordered ? (i + 1) + '. ' : '- ') + one(x)));
    else if (n.type === 'table') { out.push(n.columns.join(' | ')); for (const r of n.rows) out.push(r.map(one).join(' | ')); }
    else if (n.type === 'button') out.push('(' + n.label + ')');
  }
  return out.join('\n');
}
