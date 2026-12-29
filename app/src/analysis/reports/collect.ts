// F38 findings collector: reads each module's latest saved result for one Projects-store version (cid) and turns
// it into cited narrative lines. Modules with nothing saved are listed in `missing`; nothing is re-run here.
// US-AI01: every line carries its module, the revision it reads and the module's status (run / stale / not run).
// The wording is built here from saved numbers; rewrite.ts may only re-word it, never change a figure.
import { RESULT_KIND, staleReason } from '../risk/sensitivity.ts';
import { HALFSTEP_KIND } from '../forensics/halfStep.ts';
import { SNAPSHOT_KIND } from '../forensics/trend.ts';
import { milestoneGrid } from '../forensics/history.ts';
import { CLEANSE_KINDS } from '../quality/cleanse.ts';
import { benchValues, positionAll, narrative as benchNarrative, MIN_SET } from '../quality/benchmark.ts';
import { registerTotals, ldDate, calOf, withNoticeDefault } from '../forensics/eot.ts';
import { isoAdd, dmy } from './portfolio.ts';

export type FindingModule = 'Monte Carlo' | 'Half-step' | 'TIA' | 'Trend' | 'Milestones' | 'Cleanse' | 'EoT register' | 'Benchmark';
export type FindingStatus = 'run' | 'stale' | 'not run';

export interface FindingLine {
  text: string;
  cite: string;
  status: 'run' | 'stale';
}

export interface FoundModuleFinding {
  module: FindingModule;
  section: string;
  status: 'run' | 'stale';
  ranAt: string | null;
  lines: FindingLine[];
}

export interface FindingsStore {
  loadRecords: (cid: string, kind: string) => Array<Record<string, unknown>>;
}

export interface BenchmarkCollectInput {
  s?: unknown;
  library?: Array<{ sector?: string; contractor?: string; [key: string]: unknown }> | null;
  scheme?: unknown;
  set?: { sector?: string; contractor?: string } | null;
}

export interface EotCollectInput {
  milestones?: Array<{ id: string; name: string; contract?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface LdCollectInput {
  milestone?: { id: string } | null;
  rate?: number | null;
  placeholder?: boolean;
  text?: string;
}

export interface CollectFindingsOptions {
  rev?: string;
  startDate?: string;
  sched?: unknown;
  revs?: unknown[] | null;
  benchmark?: BenchmarkCollectInput | null;
  eot?: EotCollectInput | null;
  ld?: LdCollectInput | null;
}

export interface BenchCollectSummary {
  state: 'none' | 'thin' | 'run';
  n: number;
  pos: unknown;
}

export interface CollectFindingsResult {
  found: FoundModuleFinding[];
  missing: FindingModule[];
  ranAt: Record<string, string | null>;
  status: Record<FindingModule, FindingStatus>;
  bench: BenchCollectSummary;
}

export const MODULES: readonly FindingModule[] = ['Monte Carlo', 'Half-step', 'TIA', 'Trend', 'Milestones', 'Cleanse', 'EoT register', 'Benchmark'];
export const STATUSES: readonly FindingStatus[] = ['run', 'stale', 'not run'];
const newest = <T extends { at?: string | null; id?: string | number }>(rows: T[]): T | null =>
  rows.slice().sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || ((a.id ?? '') > (b.id ?? '') ? 1 : -1)).pop() || null;
const sg = (v: number): string => (v > 0 ? '+' : '') + v;
const dmyIso = (iso: unknown): string => (iso ? dmy(String(iso).slice(0, 10)) : '—');

// store: Projects store (sync loadRecords).
// opts: { rev, startDate,
//   sched: schedule signature of the open project (a saved Monte Carlo run on another one is stale),
//   revs: loaded revisions of the project, oldest first (forensics useRevisions) → Milestones,
//   benchmark: { s (quality/schedule scheduleOf), library: [entries], scheme?, set? } → Benchmark,
//   eot: the EoT register (readRegister) and ld: ldContext() → EoT register }
// → { found: [{ module, section, status: 'run' | 'stale', ranAt, lines: [{ text, cite, status }] }], missing: [module],
//     ranAt: { module: ISO }, status: { module: 'run' | 'stale' | 'not run' }, bench: { state: 'none' | 'thin' | 'run', n, pos } }
export function collectFindings(
  store: FindingsStore,
  cid: string,
  { rev, startDate, sched = null, revs = null, benchmark = null, eot = null, ld = null }: CollectFindingsOptions = {},
): CollectFindingsResult {
  const load = (kind: string): Array<Record<string, unknown>> => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const found: FoundModuleFinding[] = [];
  const put = (module: FindingModule, section: string, ranAt: string | null | undefined, lines: string[], status: 'run' | 'stale' = 'run'): void => {
    found.push({ module, section, status, ranAt: ranAt || null, lines: lines.map(text => ({ text, cite: module + ' · ' + rev, status })) });
  };

  interface McRecord {
    id?: string;
    at?: string;
    stamp?: { rev?: string; [key: string]: unknown };
    confidence?: { iterations?: number; seed?: number; rows?: Array<{ p: Record<number, number | null | undefined> }> };
  }
  const mc = load(RESULT_KIND) as McRecord[];
  const run = mc.find(r => r.id === 'post') || mc.find(r => r.id === 'pre');
  const row0 = run && run.confidence && run.confidence.rows && run.confidence.rows[0];
  if (run && row0) {
    const day = (t: number): string => (startDate ? dmy(isoAdd(startDate, Math.max(0, t - 1))) : 'day ' + t);
    const st = run.stamp || {};
    const stale = (st.rev && rev && st.rev !== rev) || !!staleReason(st, { cid, sched });
    const ps = [10, 50, 80, 90].filter(q => row0.p[q] != null).map(q => `P${q} ${day(row0.p[q]!)}`).join(', ');
    put('Monte Carlo', 'Risk', run.at, [`The saved ${run.id === 'post' ? 'post-mitigation' : 'pre-mitigation'} run gives ${ps} from ${run.confidence!.iterations} iterations, seed ${run.confidence!.seed}.`], stale ? 'stale' : 'run');
  }
  interface HsRecord {
    id?: string | number;
    at?: string;
    baseline: { label: string };
    current: { label: string };
    finish?: { total: number; progress: number; revision: number } | null;
  }
  const hs = newest(load(HALFSTEP_KIND) as unknown as HsRecord[]);
  if (hs && hs.finish) put('Half-step', 'Progress and slip', hs.at, [`Half-step ${hs.baseline.label} → ${hs.current.label}: the finish moved ${sg(hs.finish.total)} wd, ${sg(hs.finish.progress)} from progress and ${sg(hs.finish.revision)} from revisions.`], hs.current && hs.current.label && rev && hs.current.label !== rev ? 'stale' : 'run');
  interface TiaRecord { id?: string | number; at?: string; name: string; events: unknown[]; total: number }
  const tia = newest(load('tia-analysis') as unknown as TiaRecord[]);
  if (tia) put('TIA', 'Progress and slip', tia.at, [`${tia.name}: ${tia.events.length} delay event${tia.events.length === 1 ? '' : 's'} add ${sg(tia.total)} wd to completion.`]);
  interface SnapRecord { v?: number; at?: string; label?: string; complete: number; total: number; critical: unknown[] }
  const snap = (load(SNAPSHOT_KIND) as unknown as SnapRecord[]).find(x => x.v === 1);
  if (snap) put('Trend', 'Progress and slip', snap.at || null, [`${snap.complete} of ${snap.total} activities are complete and ${snap.critical.length} are critical.`], snap.label && rev && snap.label !== rev ? 'stale' : 'run');

  // Milestone shifts: the milestone × revision grid (forensics/history.ts), last revision against the one before it.
  if (revs && revs.length > 1) {
    try {
      const g = milestoneGrid(revs as Parameters<typeof milestoneGrid>[0], null, revs.length - 2);
      const moved = g.rows.filter(r => r.delta).sort((a, b) => Math.abs(b.delta || 0) - Math.abs(a.delta || 0) || (a.id < b.id ? -1 : 1));
      const at = g.rows.length;
      const lines = at ? [moved.length
        ? `${moved.length} of ${at} milestone${at === 1 ? '' : 's'} moved since ${g.vs}: ${moved.slice(0, 3).map(r => `${r.id} ${r.name} ${sg(r.delta || 0)} wd to ${dmyIso(r.cells[r.cells.length - 1].iso)}`).join(', ')}${moved.length > 3 ? ' and ' + (moved.length - 3) + ' more' : ''}.`
        : `None of the ${at} milestone${at === 1 ? '' : 's'} moved since ${g.vs}.`] : [];
      if (lines.length) put('Milestones', 'Progress and slip', null, lines);
    } catch { /* a revision the engine cannot solve: the grid is left out, not guessed */ }
  }

  // Cleanse: proposals saved on this version by Assurance · Cleanse, with what the planner decided.
  interface CleanseProposal { id?: string | number; at?: string; status?: string; source?: { rev?: string } }
  const cl = load(CLEANSE_KINDS.proposal) as unknown as CleanseProposal[];
  if (cl.length) {
    const n = (s: string): number => cl.filter(p => (p.status || 'pending') === s).length;
    const srcRev = (cl.find(p => p.source && p.source.rev) || {}).source;
    const acc = n('accepted'), rej = n('rejected'), pen = cl.length - acc - rej;
    put('Cleanse', 'Quality', newest(cl.map(p => ({ at: p.at, id: p.id })))?.at || null, [`Schedule cleanse proposed ${cl.length} repair${cl.length === 1 ? '' : 's'}: ${acc} accepted, ${rej} rejected, ${pen} still open.`], srcRev && srcRev.rev && rev && srcRev.rev !== rev ? 'stale' : 'run');
  }

  // EoT register and LD: contract dates and awards as entered, never computed from the schedule.
  if (eot && eot.milestones && eot.milestones.length) {
    const reg = withNoticeDefault(eot), t = registerTotals(reg);
    const gov = ld && ld.milestone ? eot.milestones.find(m => m.id === ld.milestone!.id) : null;
    const lines = [`The EoT register holds ${t.milestones} milestone${t.milestones === 1 ? '' : 's'}: ${t.awarded} wd awarded of ${t.claimed} wd claimed, ${t.pending} claim${t.pending === 1 ? '' : 's'} pending and ${t.excluded} excluded as time-barred or non-compliant.`];
    if (gov) lines.push(`${gov.id} ${gov.name} has contract date ${dmyIso(gov.contract)} and LD date ${dmyIso(ldDate(gov, calOf(reg)).iso)}.`);
    if (ld) lines.push(ld.rate != null ? `The LD rate for ${ld.milestone ? ld.milestone.id : 'the governing milestone'} is ${ld.rate} per day${ld.placeholder ? ' (placeholder rate, not confirmed)' : ''}.` : (ld.text || '') + '.');
    put('EoT register', 'Progress and slip', null, lines);
  }

  // Benchmark: the saved library positions this schedule against its quartiles (quality/benchmark.js), or says why not.
  const lib = benchmark && benchmark.library ? benchmark.library : null;
  let bench: BenchCollectSummary = { state: 'none', n: lib ? lib.length : 0, pos: null };
  if (benchmark && benchmark.s && lib && lib.length) {
    const entries = benchmark.set ? lib.filter(e => (!benchmark.set!.sector || e.sector === benchmark.set!.sector) && (!benchmark.set!.contractor || e.contractor === benchmark.set!.contractor)) : lib;
    if (entries.length >= MIN_SET) {
      const pos = positionAll((benchValues as (s: unknown, scheme: unknown) => { values: Record<string, number> })(benchmark.s, benchmark.scheme || null).values, entries);
      const nar = benchNarrative(pos, rev);
      bench = { state: 'run', n: entries.length, pos };
      put('Benchmark', 'Benchmark', null, [...nar.lines, `Quartiles describe position among ${pos.n} past schedules${pos.thin ? ' (a thin set)' : ''}; they are not contract thresholds.`]);
    } else bench = { state: 'thin', n: entries.length, pos: null };
  }

  const status = Object.fromEntries(MODULES.map(m => [m, (found.find(f => f.module === m) || { status: 'not run' as const }).status])) as Record<FindingModule, FindingStatus>;
  return { found, missing: MODULES.filter(m => !found.some(f => f.module === m)), ranAt: Object.fromEntries(found.map(f => [f.module, f.ranAt])), status, bench };
}
