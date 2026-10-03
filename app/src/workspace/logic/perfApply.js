// F34 Apply over the Projects store: transfer the input to the schedule, append the period to the archive, move the data date to the period end,
// re-solve, and save the result as the NEXT version (CODE.VER+1, lifecycle Updated). The base version is never written. A base that is no
// longer the project's latest version is refused (stale), like the progress rounds do (analysis/reports/progressStore.js acceptProposals).
import { applyInput, readRecord } from './perfInput.js';
import { evaCompute } from './eva.js';
import { setState, versionFileName } from './versions.js';
import { versionLabel } from '../../projects/store.js';

// The Apply options of the dialog: Reschedule (F9) re-solves the progressed schedule and refuses one that cannot be solved; "level as well" (Ctrl+F9) is
// the same plus a resource levelling of the new version once it is open; "Recalculate cost / EVA" (F8) computes the earned-value indicators of the
// new data date against the schedule that was open (its planned values). Level needs Reschedule; nothing is applied by a dry run.
export const defaultApply = () => ({ reschedule: true, level: false, eva: true });
export const normalizeApply = (o) => { const x = { ...defaultApply(), ...(o || {}) }; x.reschedule = !!x.reschedule; x.eva = !!x.eva; x.level = !!x.level && x.reschedule; return x; };
const finishOf = (p, r) => (r && r.ok ? (p.defaultCal === 'wd5' ? r.makespanWd : r.makespan) : null);
/** EVA of the progressed project at its data date against the one before (cost basis): { ok, bac, bcws, bcwp, acwp, spi, cpi, eac } or { ok: false, reason } */
export function evaAfter(project, next, startDate) {
  try {
    const r = evaCompute({ project: next, baseline: project, startDate, param: { kind: 'cost' } });
    if (!r.ok) return { ok: false, reason: r.reason };
    const x = r.project; return { ok: true, bac: x.bac, bcws: x.bcws, bcwp: x.bcwp, acwp: x.acwp, spi: x.spi, cpi: x.cpi, eac: x.eac, dd: r.dd };
  } catch (e) { return { ok: false, reason: String(e.message || e) }; }
}
/**
 * Dry run: everything Apply would do, with nothing written (no version, no change to the project, no archive entry).
 * -> { written: false, errors, flags, rows, changes: [{ id, status, pct }], finishBefore, finishAfter, wd, eva | null, options }
 */
export function dryRun(E, { project, rec, startDate, startIso, endIso, ids, fromVer = null, toVer = null }, options) {
  const opts = normalizeApply(options);
  const out = applyInput(project, rec, { startDate, startIso, endIso, ids, fromVer, toVer });
  const before = E.solveCPM(project), wd = project.defaultCal === 'wd5';
  if (out.errors.length) return { written: false, errors: out.errors, flags: out.flags, rows: out.results.length, changes: [], finishBefore: finishOf(project, before), finishAfter: null, wd, eva: null, options: opts };
  const after = opts.reschedule ? E.solveCPM(out.project) : null;
  return { written: false, errors: [], flags: out.flags, rows: out.results.length, changes: out.results.filter(r => r.changed).map(r => ({ id: r.id, status: r.status, pct: r.pct })),
    finishBefore: finishOf(project, before), finishAfter: after ? finishOf(out.project, after) : finishOf(project, before), wd, eva: opts.eva ? evaAfter(project, out.project, startDate) : null, options: opts };
}

export async function applyPeriod(store, E, { cid, project, startDate, endIso, ids, label = '', options = null }) {
  const opts = normalizeApply(options);
  const rows = await store.projects();
  const row = rows.find(p => p.cutoffs.some(c => c.id === cid));
  if (!row) throw new Error('The open schedule is not a stored version: Apply needs a project in the store (use Save as first).');
  const base = row.cutoffs.find(c => c.id === cid);
  const latest = row.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b));
  if (latest.id !== cid) throw Object.assign(new Error('Stale base version: ' + latest.label + ' is newer than ' + base.label + '. Open ' + latest.label + ' and enter the period there.'), { code: 'stale' });
  if (row.cutoffs.some(c => c.cutoff_date === endIso)) throw Object.assign(new Error('A version already exists for ' + endIso), { code: 'exists' });
  const ver = Math.max(...row.cutoffs.map(c => c.ver)) + 1;
  const rec = readRecord(project);
  const out = applyInput(project, rec, { startDate, startIso: base.cutoff_date, endIso, ids, fromVer: base.ver, toVer: ver });
  if (out.errors.length) throw Object.assign(new Error(out.errors.map(e => (e.id ? e.id + ': ' : '') + e.text).join('; ')), { code: 'invalid', errors: out.errors });
  const cpm = E.solveCPM(out.project);
  if (opts.reschedule && !cpm.ok) throw new Error('The progressed schedule cannot be solved: ' + cpm.error);
  const cutoff = await store.saveVersion(cid, { project: out.project, startDate, cutoff_date: endIso, label: label || versionLabel(ver) });
  setState(store, cutoff.id, 'Updated');
  return { ...out, cutoff, row, cpm, file: versionFileName(row.code, cutoff.ver), baseFile: versionFileName(row.code, base.ver), baseCid: cid, options: opts, eva: opts.eva ? evaAfter(project, out.project, startDate) : null };
}
