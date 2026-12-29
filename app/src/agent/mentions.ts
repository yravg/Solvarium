import {
  requireAgentWasm,
  requireAgentWasmNullable,
  wasmAgentMentionsList,
  wasmAtQuery,
  wasmParseSegments,
  wasmSplitAtMentions,
  wasmStripAgentMentions,
  wasmTrailingQuery,
} from '../engine/agentWasmBridge.ts';
import { ROSTER } from './roster.ts';

export function pillText(label: any) {
  return /\s/.test(label) ? '#"' + label + '"' : '#' + label;
}

export function pillLabels(entities: any) {
  const m = new Map<any, any>();
  for (const en of entities || []) if (en.title) { const v = en.insert.replace(/^#"?|"$/g, ''); m.set(v.toLowerCase(), v === en.title ? v : en.title + ' · ' + v); }
  return m;
}
export function pillLabel(value: any, labels: any) { return (labels && labels.get(String(value).toLowerCase())) || value; }

export function parseSegments(text: any): any[] {
  const s = String(text || '');
  return requireAgentWasm(
    'parseSegments',
    wasmParseSegments<any[]>(s),
    () => (s ? [{ type: 'text', value: s }] : []),
  );
}

export function trailingQuery(value: any) {
  const s = String(value || '');
  return requireAgentWasmNullable('trailingQuery', wasmTrailingQuery<string | null>(s), () => null);
}

export function applyPick(value: any, insert: any) {
  return String(value || '').replace(/#([\w&./-]{0,40})$/, insert + ' ');
}

export const atText = (id: any) => '@' + id;

export function atQuery(value: any) {
  return requireAgentWasmNullable('atQuery', wasmAtQuery<string | null>(String(value || '')), () => null);
}

export function atCandidates(frag: any, roster = ROSTER) {
  const f = String(frag || '').toLowerCase().trim();
  return roster.filter(a => !f || a.id.includes(f) || a.name.toLowerCase().includes(f) || String(a.domain || '').toLowerCase().includes(f));
}

export function applyAtPick(value: any, id: any) {
  return String(value || '').replace(/(^|[\s([{])@([A-Za-z0-9-]{0,40})$/, (_, pre) => pre + '@' + id + ' ');
}

export function splitAtMentions(text: any, roster = ROSTER): any[] {
  const s = String(text || ''), rIds = roster.map(a => a.id);
  return requireAgentWasm(
    'splitAtMentions',
    wasmSplitAtMentions<any[]>(s, rIds),
    () => (s ? [{ type: 'text', value: s }] : []),
  );
}

export function agentMentions(message: any, roster = ROSTER) {
  const rIds = roster.map(a => a.id);
  return requireAgentWasm('agentMentions', wasmAgentMentionsList<string[]>(String(message || ''), rIds), () => []);
}

export function stripAgentMentions(message: any, roster = ROSTER) {
  const s = String(message || ''), rIds = roster.map(a => a.id);
  return requireAgentWasm('stripAgentMentions', wasmStripAgentMentions(s, rIds), () => s.trim());
}
