// A1 turn traces (docs/roadmap/skedy-agentic.md): one sanitized row per agent turn, kept in a local ring buffer
// on this computer only. Opt-in, off by default; never sent anywhere, exported as JSONL from the Models page.
import { STORAGE_KEYS } from '../ids.js';
import { sanitize } from './knowledge/sanitize.js';

export const CAP = 5000;

/** One trace row. mode is the reply's mode tag: 'rules' or 'llm:<via>/<model>'. */
export function traceRow({ ts, sessionId, message, intentKind, args, proposal, mode, elapsedMs }) {
  const m = /^llm:([^/]+)/.exec(mode || '');
  return {
    ts, sessionId: sessionId || null, message: sanitize(message),
    intent: intentKind || 'unknown', args: args || null,
    proposal: proposal ? { id: proposal.id || null, kind: proposal.kind || null, editCount: proposal.editCount ?? (proposal.edits || []).length } : null,
    outcome: 'none', via: m ? m[1] : 'rules', elapsedMs: elapsedMs || 0, path: m ? 'model' : 'rule',
  };
}

export function createTraces(store = globalThis.localStorage) {
  const get = (k) => { try { return store && store.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { store && store.setItem(k, v); } catch { /* full or blocked: tracing is best effort */ } };
  const list = () => { try { return JSON.parse(get(STORAGE_KEYS.traces) || '[]'); } catch { return []; } };
  const save = (rows) => set(STORAGE_KEYS.traces, JSON.stringify(rows.slice(-CAP)));
  const on = () => get(STORAGE_KEYS.tracesOn) === '1';
  return {
    on, list,
    setOn: (v) => set(STORAGE_KEYS.tracesOn, v ? '1' : '0'),
    record(row) { if (on()) save([...list(), row]); },
    outcome(proposalId, outcome) {
      if (!on() || !proposalId) return;
      const rows = list(), i = rows.findLastIndex(r => r.proposal && r.proposal.id === proposalId);
      if (i >= 0) { rows[i] = { ...rows[i], outcome }; save(rows); }
    },
    jsonl: () => list().map(r => JSON.stringify(r)).join('\n') + '\n',
  };
}
