// Pure helpers for the mention composer (MentionInput.jsx). Kept JSX-free so
// scripts/test-agent.mjs can import them under plain node.
//
// Composer value keeps agent.js's token format:
//   #A7                   single token
//   #"Bulk excavation"    multi-word label (quoted)

import {
  wasmAgentMentionsList,
  wasmAtQuery,
  wasmParseSegments,
  wasmSplitAtMentions,
  wasmStripAgentMentions,
  wasmTrailingQuery,
} from '../engine/agentWasmBridge.ts';

export function pillText(label: any) {
  return /\s/.test(label) ? '#"' + label + '"' : '#' + label;
}

/** Picker entities with a title (a P6 WBS by name) -> Map(mention value, lower case -> title): what the pill shows; the value keeps the token. */
export function pillLabels(entities: any) {
  const m = new Map<any, any>();
  for (const en of entities || []) if (en.title) { const v = en.insert.replace(/^#"?|"$/g, ''); m.set(v.toLowerCase(), v === en.title ? v : en.title + ' · ' + v); } // a repeated name keeps its path beside it
  return m;
}
export function pillLabel(value: any, labels: any) { return (labels && labels.get(String(value).toLowerCase())) || value; }

/** Split a composer value into text / mention segments. */
export function parseSegments(text: any) {
  const s = String(text || '');
  const w = wasmParseSegments<Array<{ type: string; value: string }>>(s);
  if (Array.isArray(w)) return w;
  const out: any[] = [];
  let i = 0;
  const push = (type: any, value: any) => {
    const prev = out[out.length - 1];
    if (type === 'text' && prev && prev.type === 'text') prev.value += value;
    else out.push({ type, value });
  };
  while (i < s.length) {
    if (s[i] === '#') {
      const rest = s.slice(i);
      const quoted = rest.match(/^#"([^"\n]+)"/);
      if (quoted) { push('mention', quoted[1]); i += quoted[0].length; continue; }
      // still typing: `#frag` at the very end (no terminator) stays text
      if (/^#[\w&./-]*$/.test(rest)) { push('text', rest); break; }
      const single = rest.match(/^#([A-Za-z0-9](?:[\w&/-]|\.(?=[\w&/-]))*)(?=[\s.,;:!?)\]}])/);
      if (single) { push('mention', single[1]); i += single[0].length; continue; }
      push('text', '#'); i += 1; continue;
    }
    const next = s.indexOf('#', i);
    const end = next === -1 ? s.length : next;
    push('text', s.slice(i, end));
    i = end;
  }
  return out;
}

/** Trailing uncommitted `#frag` → picker query, or null when the picker is closed. */
export function trailingQuery(value: any) {
  const s = String(value || '');
  const w = wasmTrailingQuery<string | null>(s);
  if (typeof w === 'string') return w;
  const m = s.match(/(?:^|[\s([{])#([\w&./-]{0,40})$/);
  if (!m) return null;
  return m[1];
}

/** Replace the trailing `#frag` with the picked entity's insert token. */
export function applyPick(value: any, insert: any) {
  return String(value || '').replace(/#([\w&./-]{0,40})$/, insert + ' ');
}

// ---------------------------------------------------------------- @agent mentions
// `@handle` addresses a roster agent (agent/roster.ts). The '#' helpers above are untouched.
// A handle is [a-z0-9-]; an '@' counts as a mention only at the start or after whitespace / ( [ {,
// so e-mail addresses (name@host) are never read as one.
import { ROSTER } from './roster.ts';

export const atText = (id: any) => '@' + id;

/** Trailing uncommitted `@frag` → picker query, or null when the picker is closed. */
export function atQuery(value: any) {
  const w = wasmAtQuery<string | null>(String(value || ''));
  if (typeof w === 'string') return w;
  const m = String(value || '').match(/(?:^|[\s([{])@([A-Za-z0-9-]{0,40})$/);
  return m ? m[1] : null;
}

/** Roster entries matching what was typed after '@' (id, name, domain), roster order. */
export function atCandidates(frag: any, roster = ROSTER) {
  const f = String(frag || '').toLowerCase().trim();
  return roster.filter(a => !f || a.id.includes(f) || a.name.toLowerCase().includes(f) || String(a.domain || '').toLowerCase().includes(f));
}

/** Replace the trailing `@frag` with the picked handle. */
export function applyAtPick(value: any, id: any) {
  return String(value || '').replace(/(^|[\s([{])@([A-Za-z0-9-]{0,40})$/, (_, pre) => pre + '@' + id + ' ');
}

/** Split text into text / agent segments; only known roster handles become pills, and a trailing `@frag` stays text. */
export function splitAtMentions(text: any, roster = ROSTER) {
  const s = String(text || ''), rIds = roster.map(a => a.id);
  const w = wasmSplitAtMentions<Array<{ type: string; value: string }>>(s, rIds);
  if (Array.isArray(w)) return w;
  const ids = new Set(rIds), out: any[] = [];
  const push = (type: any, value: any) => { const p = out[out.length - 1]; if (type === 'text' && p && p.type === 'text') p.value += value; else out.push({ type, value }); };
  const re = /(^|[\s([{])@([A-Za-z0-9-]+)(?=$|[\s.,;:!?)\]}])/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    const at = m.index + m[1].length;
    if (!ids.has(m[2].toLowerCase()) || at + 1 + m[2].length === s.length) continue; // unknown handle, or still typing at the very end
    push('text', s.slice(last, at)); push('agent', m[2].toLowerCase()); last = at + 1 + m[2].length;
  }
  push('text', s.slice(last));
  return out.filter(x => x.value !== '');
}

/** Handles addressed in a message, in order, deduplicated. A trailing handle (no terminator) counts too. */
export function agentMentions(message: any, roster = ROSTER) {
  const rIds = roster.map(a => a.id);
  const w = wasmAgentMentionsList<string[]>(String(message || ''), rIds);
  if (Array.isArray(w)) return w;
  const ids = new Set(rIds), seen: any[] = [];
  for (const m of String(message || '').matchAll(/(?:^|[\s([{])@([A-Za-z0-9-]+)(?=$|[\s.,;:!?)\]}])/g)) { const id = m[1].toLowerCase(); if (ids.has(id) && !seen.includes(id)) seen.push(id); }
  return seen;
}

/** The message without its agent pills (the rule engine never sees them). */
export function stripAgentMentions(message: any, roster = ROSTER) {
  const rIds = roster.map(a => a.id);
  const w = wasmStripAgentMentions(String(message || ''), rIds);
  if (w !== null) return w;
  const ids = new Set(rIds);
  return String(message || '').replace(/(^|[\s([{])@([A-Za-z0-9-]+)(?=$|[\s.,;:!?)\]}])/g, (all, pre, id) => (ids.has(id.toLowerCase()) ? pre : all)).replace(/[ \t]{2,}/g, ' ').replace(/^[\s,:;-]+/, '').trim();
}
