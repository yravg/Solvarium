// Monthly report period + control-log storage (T-38-06). Runs under npm run test:analysis.
import * as E from '../src/engine/engine.js';
import { ok, done, riverside, rev, edit, mem } from './forensics-fixture.mjs';
import { prep, startIso, addDaysIso, wdDiff } from '../src/analysis/forensics/rev.js';
import { createStore } from '../src/projects/store.js';
import * as MO from '../src/analysis/forensics/monthly.js';

const base = riverside(), pb = prep(rev('m0', base)), c0 = pb.cpm;
// updates that progress exactly as planned at day D
const asPlanned = (D, label, options) => rev(label, edit(base, (q) => {
  q.dataDate = D;
  for (const a of q.activities) {
    const S = c0.S[a.id], F = c0.F[a.id];
    if (F <= D) Object.assign(a, { status: 'Complete', actStart: S, actFinish: F });
    else if (S < D) Object.assign(a, { status: 'Active', actStart: S, remain: Math.max(1, a.dur - wdDiff(pb, startIso(pb, a.id), addDaysIso('2024-07-15', D), a.cal)) });
  }
}), options || { retainedLogic: true });
const chain = [asPlanned(16, 'm1'), asPlanned(30, 'm2'), asPlanned(47, 'm3'), asPlanned(77, 'm4', { progressOverride: true })];

const ls = mem();
const S = createStore({ E, fetchText: async () => '', storage: ls });
const pr = await S.createProject({ project: base, cutoff_date: '2024-09-30' });
const cid = pr.cutoffs[0].id;

console.log('T-38-06 period records');
const r2 = MO.runPeriod(chain, 1), r3 = MO.runPeriod(chain, 2);
const rec3 = MO.periodRecord(r3, { at: '2026-09-30T10:00:00Z' });
ok(rec3.id === '2024-09' && rec3.label === 'Sep 2024' && rec3.rev === 'm4' && rec3.base === 'm3', 'a period record is keyed by its month and names both revisions');
ok(Object.keys(rec3.values).length === r3.this.metrics.length && rec3.values.spit === r3.this.metrics.find(m => m.key === 'spit').v, 'it keeps every metric value of the period');
ok(rec3.log.rev === 'm4' && rec3.log.same === false && rec3.log.acts === base.activities.length, 'it keeps the control log row: file, data date, activity count, options match');
MO.savePeriod(S, cid, MO.periodRecord(r2, { at: '2026-09-30T09:00:00Z' }));
MO.savePeriod(S, cid, rec3);
ok(MO.loadPeriods(S, cid).map(r => r.ym).join() === '2024-08,2024-09', 'periods list oldest first');
MO.savePeriod(S, cid, { ...rec3, at: '2026-09-30T11:00:00Z' });
ok(MO.loadPeriods(S, cid).length === 2 && MO.getPeriod(S, cid, '2024-09').at === '2026-09-30T11:00:00Z', 'saving a month again replaces it (one row per period)');
ok(MO.loadControlLog(S, cid).map(r => r.ym + ' ' + r.rev + ' ' + r.same).join() === '2024-08 m3 true,2024-09 m4 false', 'the stored control log has one row per period with the options match');

console.log('T-38-06 kept across versions and reloads');
const v2 = await S.saveVersion(cid, {});
ok(MO.loadPeriods(S, v2.id).length === 2, 'a new version carries the period history');
MO.savePeriod(S, v2.id, { ...rec3, id: '2024-10', ym: '2024-10', label: 'Oct 2024' });
ok(MO.loadPeriods(S, cid).length === 2 && MO.loadPeriods(S, v2.id).length === 3, 'a period added on the new version leaves the older version as it was');
const S2 = createStore({ E, fetchText: async () => '', storage: ls });
ok(JSON.stringify(MO.loadPeriods(S2, v2.id)) === JSON.stringify(MO.loadPeriods(S, v2.id)), 'periods survive a reload of the store');
ok(MO.deletePeriod(S, v2.id, '2024-10') === true && MO.getPeriod(S, v2.id, '2024-10') === null && MO.deletePeriod(S, v2.id, '2024-10') === false, 'delete removes one period; a second delete reports nothing removed');

console.log('T-38-06 storage full');
{
  const full = mem(), real = full.setItem;
  const SF = createStore({ E, fetchText: async () => '', storage: full });
  const p = await SF.createProject({ project: base, cutoff_date: '2024-09-30' });
  full.setItem = () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
  let msg = '';
  try { MO.savePeriod(SF, p.cutoffs[0].id, rec3); } catch (e) { msg = e.message; }
  full.setItem = real;
  ok(/Storage is full/.test(msg) && MO.loadPeriods(SF, p.cutoffs[0].id).length === 0, 'full storage: a clear error and nothing half-written');
  full.setItem = () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
  const bad = MO.storeRun(SF, p.cutoffs[0].id, r3);
  full.setItem = real;
  ok(/Storage is full/.test(bad.err || '') && bad.n === undefined, 'T-38-09 the screen save reports the storage error instead of throwing');
}

console.log('T-38-09 Monthly screen stores each run');
{
  const ls3 = mem(), S3 = createStore({ E, fetchText: async () => '', storage: ls3 });
  const p3 = await S3.createProject({ project: base, cutoff_date: '2024-09-30' }), c3 = p3.cutoffs[0].id;
  ok(MO.storeRun(S3, c3, r2).n === 1 && MO.storeRun(S3, c3, r3).n === 2, 'each run shown is saved as its month; the count grows');
  ok(MO.storeRun(S3, c3, r3).n === 2 && MO.getPeriod(S3, c3, '2024-09').rev === 'm4', 'running the same month again replaces it');
}

done('monthly periods');
