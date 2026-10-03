// F34 Apply over the Projects store: transfer the input to the schedule, append the period to the archive, move the data date to the period end,
// re-solve, and save the result as the NEXT version (CODE.VER+1, lifecycle Updated). The base version is never written. A base that is no
// longer the project's latest version is refused (stale), like the progress rounds do (analysis/reports/progressStore.js acceptProposals).
import { applyInput, readRecord } from './perfInput.js';
import { setState, versionFileName } from './versions.js';
import { versionLabel } from '../../projects/store.js';

export async function applyPeriod(store, E, { cid, project, startDate, endIso, ids, label = '' }) {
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
  if (!cpm.ok) throw new Error('The progressed schedule cannot be solved: ' + cpm.error);
  const cutoff = await store.saveVersion(cid, { project: out.project, startDate, cutoff_date: endIso, label: label || versionLabel(ver) });
  setState(store, cutoff.id, 'Updated');
  return { ...out, cutoff, row, cpm, file: versionFileName(row.code, cutoff.ver) };
}
