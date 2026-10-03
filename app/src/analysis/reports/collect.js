// F38 findings collector: reads each module's latest saved result for one Projects-store version (cid) and turns
// it into cited narrative lines. Modules with nothing saved are listed in `missing`; nothing is re-run here.
// US-AI01: every line carries its module, the revision it reads and the module's status (run / stale / not run).
// The wording is built here from saved numbers; rewrite.js may only re-word it, never change a figure.
import { RESULT_KIND, staleReason } from '../risk/sensitivity.js';
import { HALFSTEP_KIND } from '../forensics/halfStep.js';
import { SNAPSHOT_KIND } from '../forensics/trend.js';
import { milestoneGrid } from '../forensics/history.js';
import { CLEANSE_KINDS } from '../quality/cleanse.js';
import { benchValues, positionAll, narrative as benchNarrative, MIN_SET } from '../quality/benchmark.js';
import { registerTotals, ldDate, calOf, withNoticeDefault } from '../forensics/eot.js';
import { isoAdd, dmy } from './portfolio.js';

export const MODULES = ['Monte Carlo', 'Half-step', 'TIA', 'Trend', 'Milestones', 'Cleanse', 'EoT register', 'Benchmark'];
export const STATUSES = ['run', 'stale', 'not run'];
const newest = (rows) => rows.slice().sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || (a.id > b.id ? 1 : -1)).pop() || null;
const sg = (v) => (v > 0 ? '+' : '') + v;
const dmyIso = (iso) => (iso ? dmy(String(iso).slice(0, 10)) : '—');

// store: Projects store (sync loadRecords).
// opts: { rev, startDate,
//   sched: schedule signature of the open project (a saved Monte Carlo run on another one is stale),
//   revs: loaded revisions of the project, oldest first (forensics useRevisions) → Milestones,
//   benchmark: { s (quality/schedule scheduleOf), library: [entries], scheme?, set? } → Benchmark,
//   eot: the EoT register (readRegister) and ld: ldContext() → EoT register }
// → { found: [{ module, section, status: 'run' | 'stale', ranAt, lines: [{ text, cite, status }] }], missing: [module],
//     ranAt: { module: ISO }, status: { module: 'run' | 'stale' | 'not run' }, bench: { state: 'none' | 'thin' | 'run', n, pos } }
export function collectFindings(store, cid, { rev, startDate, sched = null, revs = null, benchmark = null, eot = null, ld = null } = {}) {
  const load = (kind) => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const found = [];
  const put = (module, section, ranAt, lines, status = 'run') => found.push({ module, section, status, ranAt: ranAt || null, lines: lines.map(text => ({ text, cite: module + ' · ' + rev, status })) });

  const mc = load(RESULT_KIND);
  const run = mc.find(r => r.id === 'post') || mc.find(r => r.id === 'pre');
  const row0 = run && run.confidence && run.confidence.rows && run.confidence.rows[0];
  if (row0) {
    const day = (t) => (startDate ? dmy(isoAdd(startDate, Math.max(0, t - 1))) : 'day ' + t);
    const st = run.stamp || {};
    const stale = (st.rev && rev && st.rev !== rev) || !!staleReason(st, { cid, sched });
    const ps = [10, 50, 80, 90].filter(q => row0.p[q] != null).map(q => `P${q} ${day(row0.p[q])}`).join(', ');
    put('Monte Carlo', 'Risk', run.at, [`The saved ${run.id === 'post' ? 'post-mitigation' : 'pre-mitigation'} run gives ${ps} from ${run.confidence.iterations} iterations, seed ${run.confidence.seed}.`], stale ? 'stale' : 'run');
  }
  const hs = newest(load(HALFSTEP_KIND));
  if (hs && hs.finish) put('Half-step', 'Progress and slip', hs.at, [`Half-step ${hs.baseline.label} → ${hs.current.label}: the finish moved ${sg(hs.finish.total)} wd, ${sg(hs.finish.progress)} from progress and ${sg(hs.finish.revision)} from revisions.`], hs.current && hs.current.label && rev && hs.current.label !== rev ? 'stale' : 'run');
  const tia = newest(load('tia-analysis'));
  if (tia) put('TIA', 'Progress and slip', tia.at, [`${tia.name}: ${tia.events.length} delay event${tia.events.length === 1 ? '' : 's'} add ${sg(tia.total)} wd to completion.`]);
  const snap = load(SNAPSHOT_KIND).find(x => x.v === 1);
  if (snap) put('Trend', 'Progress and slip', snap.at || null, [`${snap.complete} of ${snap.total} activities are complete and ${snap.critical.length} are critical.`], snap.label && rev && snap.label !== rev ? 'stale' : 'run');

  // Milestone shifts: the milestone × revision grid (forensics/history.js), last revision against the one before it.
  if (revs && revs.length > 1) {
    try {
      const g = milestoneGrid(revs, null, revs.length - 2);
      const moved = g.rows.filter(r => r.delta).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || (a.id < b.id ? -1 : 1));
      const at = g.rows.length;
      const lines = at ? [moved.length
        ? `${moved.length} of ${at} milestone${at === 1 ? '' : 's'} moved since ${g.vs}: ${moved.slice(0, 3).map(r => `${r.id} ${r.name} ${sg(r.delta)} wd to ${dmyIso(r.cells[r.cells.length - 1].iso)}`).join(', ')}${moved.length > 3 ? ' and ' + (moved.length - 3) + ' more' : ''}.`
        : `None of the ${at} milestone${at === 1 ? '' : 's'} moved since ${g.vs}.`] : [];
      if (lines.length) put('Milestones', 'Progress and slip', null, lines);
    } catch { /* a revision the engine cannot solve: the grid is left out, not guessed */ }
  }

  // Cleanse: proposals saved on this version by Assurance · Cleanse, with what the planner decided.
  const cl = load(CLEANSE_KINDS.proposal);
  if (cl.length) {
    const n = (s) => cl.filter(p => (p.status || 'pending') === s).length, srcRev = (cl.find(p => p.source && p.source.rev) || {}).source;
    const acc = n('accepted'), rej = n('rejected'), pen = cl.length - acc - rej;
    put('Cleanse', 'Quality', newest(cl.map(p => ({ at: p.at, id: p.id })))?.at || null, [`Schedule cleanse proposed ${cl.length} repair${cl.length === 1 ? '' : 's'}: ${acc} accepted, ${rej} rejected, ${pen} still open.`], srcRev && srcRev.rev && rev && srcRev.rev !== rev ? 'stale' : 'run');
  }

  // EoT register and LD: contract dates and awards as entered, never computed from the schedule.
  if (eot && eot.milestones && eot.milestones.length) {
    const reg = withNoticeDefault(eot), t = registerTotals(reg);
    const gov = ld && ld.milestone ? eot.milestones.find(m => m.id === ld.milestone.id) : null;
    const lines = [`The EoT register holds ${t.milestones} milestone${t.milestones === 1 ? '' : 's'}: ${t.awarded} wd awarded of ${t.claimed} wd claimed, ${t.pending} claim${t.pending === 1 ? '' : 's'} pending and ${t.excluded} excluded as time-barred or non-compliant.`];
    if (gov) lines.push(`${gov.id} ${gov.name} has contract date ${dmyIso(gov.contract)} and LD date ${dmyIso(ldDate(gov, calOf(reg)).iso)}.`);
    if (ld) lines.push(ld.rate != null ? `The LD rate for ${ld.milestone ? ld.milestone.id : 'the governing milestone'} is ${ld.rate} per day${ld.placeholder ? ' (placeholder rate, not confirmed)' : ''}.` : ld.text + '.');
    put('EoT register', 'Progress and slip', null, lines);
  }

  // Benchmark: the saved library positions this schedule against its quartiles (quality/benchmark.js), or says why not.
  const lib = benchmark && benchmark.library ? benchmark.library : null;
  let bench = { state: 'none', n: lib ? lib.length : 0, pos: null };
  if (benchmark && benchmark.s && lib && lib.length) {
    const entries = benchmark.set ? lib.filter(e => (!benchmark.set.sector || e.sector === benchmark.set.sector) && (!benchmark.set.contractor || e.contractor === benchmark.set.contractor)) : lib;
    if (entries.length >= MIN_SET) {
      const pos = positionAll(benchValues(benchmark.s, benchmark.scheme || null).values, entries), nar = benchNarrative(pos, rev);
      bench = { state: 'run', n: entries.length, pos };
      put('Benchmark', 'Benchmark', null, [...nar.lines, `Quartiles describe position among ${pos.n} past schedules${pos.thin ? ' (a thin set)' : ''}; they are not contract thresholds.`]);
    } else bench = { state: 'thin', n: entries.length, pos: null };
  }

  const status = Object.fromEntries(MODULES.map(m => [m, (found.find(f => f.module === m) || { status: 'not run' }).status]));
  return { found, missing: MODULES.filter(m => !found.some(f => f.module === m)), ranAt: Object.fromEntries(found.map(f => [f.module, f.ranAt])), status, bench };
}
