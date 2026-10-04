// Scheduled progress pulls (ADM-001): a source says where progress comes from and how often; a pull reads it through an adapter and returns a
// PREVIEW from statusUpdate (never a silent commit: the planner or a policy commits it, as one named undoable change). Built here: the cadence, the
// adapter interface and the CSV parser. P6, OPC and SharePoint are adapters the host supplies; a source naming one that is not registered is refused.
//   source: { id, kind: 'csv' | 'api' | 'p6' | 'opc' | 'sharepoint', url?, cadence: { every, ... }, mode: 'full' | 'auto' | 'partial', lastAt? }
//   adapter: async (source) => { rows: [{ id, pct?, actStart?, actFinish?, remain?, asOf? }], statusDay }   (day indices, as statusUpdate takes them)
import { statusUpdate } from './status.js';
import { nextDue } from '../reports/distribution.js';

export const KINDS = ['csv', 'api', 'p6', 'opc', 'sharepoint'];
export const pullsDue = (sources, now) => sources.filter(s => { const t = s.cadence && nextDue(s.cadence, s.lastAt ?? 0); return t != null && t <= now; }).map(s => s.id);

/** CSV text -> { rows, bad }. Header names (any case): id (or activity, task), pct (percent), start, finish, remain; start / finish are day indices. Bad rows are listed, not guessed. */
export function parseProgressCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return { rows: [], bad: [], error: 'the file is empty' };
  const head = lines[0].split(',').map(h => h.trim().toLowerCase()), at = (...n) => head.findIndex(h => n.includes(h));
  const ci = at('id', 'activity', 'task', 'activity id'), cp = at('pct', 'percent', '%', 'percent complete'), cs = at('start', 'actstart', 'actual start'), cf = at('finish', 'actfinish', 'actual finish'), cr = at('remain', 'remaining');
  if (ci < 0) return { rows: [], bad: [], error: 'no id column' };
  const rows = [], bad = [];
  lines.slice(1).forEach((l, i) => {
    const c = l.split(',').map(x => x.trim()), r = { id: c[ci], source: 'import' };
    for (const [k, idx] of [['pct', cp], ['actStart', cs], ['actFinish', cf], ['remain', cr]]) if (idx >= 0 && c[idx] !== undefined && c[idx] !== '') r[k] = Number(c[idx]);
    const wrong = !r.id || ['pct', 'actStart', 'actFinish', 'remain'].some(k => k in r && !Number.isFinite(r[k]));
    if (wrong) bad.push({ line: i + 2, text: l }); else rows.push(r);
  });
  return { rows, bad };
}

/** Run one pull. adapters: { kind: adapter }. -> { ok, preview (the statusUpdate result), source, pulledAt } or { ok: false, error }. The caller sets the source's lastAt after a good pull. */
export async function runPull(source, adapters, project, now) {
  if (!KINDS.includes(source.kind)) return { ok: false, error: 'unknown source kind ' + source.kind };
  const adapter = adapters && adapters[source.kind];
  if (typeof adapter !== 'function') return { ok: false, error: `no ${source.kind} connector is set up on this installation` };
  let got; try { got = await adapter(source); } catch (e) { return { ok: false, error: 'pull failed: ' + e.message }; }
  if (!got || !Array.isArray(got.rows)) return { ok: false, error: 'the connector returned no rows' };
  const preview = statusUpdate(project, got.rows, { mode: source.mode || 'partial', statusDay: got.statusDay, label: `Scheduled pull from ${source.id}` });
  return preview.ok ? { ok: true, preview, source: source.id, pulledAt: now } : { ok: false, error: preview.error };
}
