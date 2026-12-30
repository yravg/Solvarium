import { actFinishDay, isFinishMilestone } from '../../util/finishDay.js';
import { solveCPM, wdBetween } from '../../engine/engine.js';
import { calcEngineOptions } from '../../workspace/logic/calcEngine.ts';
import { drivingSet } from '../timecost/crash.ts';
import { findLoops } from '../quality/integrity.ts';
import { scheduleOf, HARD } from '../quality/schedule.ts';
import { runDcma14 } from '../quality/dcma14.ts';
import { outOfSequence } from '../forensics/oos.ts';
import { mostLikely, checkRange } from '../risk/uncertainty.ts';
import type { PrintContext, PrintContextRow, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const cell = (v: unknown): number | string => num(v) ? Math.round(v * 1000) / 1000 : v == null || v === '' || typeof v === 'number' ? 'n/a' : String(v);
const section = (title: string, headers: string[], rows: unknown[][], empty = 'No matching records.'): PrintReportSection => ({ title, headers, rows: rows.map(row => row.map(cell)), empty });
const report = (metrics: Record<string, unknown>, note: string, ...sections: PrintReportSection[]): PrintReportData => ({ metrics: Object.entries(metrics).map(([k, v]) => [k, cell(v)]), note, sections });
const template = (key: string, title: string, description: string, build: (c: PrintContext) => PrintReportData): PrintReportTemplate => ({ id: `deep-${key}`, title, description, build });
const live = (r: PrintContextRow): boolean => r.activity.status !== 'Complete' && !['LOE', 'WBS'].includes(r.activity.kind || '');
const lowFirst = (a: PrintContextRow, b: PrintContextRow): number => (a.tf ?? Infinity) - (b.tf ?? Infinity);
const day = (c: PrintContext, index: unknown): string | null => {
  if (!num(index)) return null;
  const ms = Date.parse(c.startISO) + index * 86400000;
  return num(ms) ? new Date(ms).toISOString().slice(0, 10) : `Day ${index}`;
};
const cutoff = (c: PrintContext): number | null => c.project.dataDate ?? c.cpm?.dataDate ?? (num(Date.parse(c.dataDate)) ? (Date.parse(c.dataDate) - Date.parse(c.startISO)) / 86400000 : null);
const validGrid = ({ project: p, cpm }: PrintContext): boolean => Boolean(cpm?.ok && cpm.ES && cpm.EF && cpm.LS && cpm.TF && (cpm.critical instanceof Set) && p.calendars?.[p.defaultCal]?.idxBefore);
const unavailable = (reason: string): PrintReportData => report({ Result: 'Unavailable' }, reason, section('Inputs required', ['Reason'], [[reason]]));
const isVolume = (p: { spider?: { lagType?: string; lagUnit?: string } }): boolean => p.spider?.lagType === 'Volume' || /volume/i.test(p.spider?.lagUnit || '');
const volumeLinks = (c: PrintContext): boolean => c.rows.some(r => r.activity.preds?.some(isVolume));
const gridOnly = (c: PrintContext): boolean => validGrid(c) && !c.cpm.spiderView && !c.cpm.minuteView && !volumeLinks(c);
const byID = (c: PrintContext): Map<string, PrintContextRow> => new Map(c.rows.map(r => [r.id, r]));
const linksOf = (r: PrintContextRow) => r.activity.preds || [];

function driving(c: PrintContext): PrintReportData {
  if (!gridOnly(c) || c.rows.some(r => typeof r.id !== 'string' || r.id.includes('|'))) return unavailable('Requires day-grid CPM with time lags and simple text IDs.');
  const path = drivingSet(c.project, c.cpm) as Set<string>;
  const pool = c.rows.filter(live).sort((a, b) => c.cpm.ES![a.id] - c.cpm.ES![b.id]);
  const on = pool.filter(r => path.has(r.id)), off = pool.filter(r => !path.has(r.id) && r.critical);
  const detail = (r: PrintContextRow) => [r.id, r.name, r.start, r.finish, r.tf, r.critical ? 'Yes' : 'No'];
  const cols = ['ID', 'Activity', 'Start', 'Finish', 'TF', 'Critical'];
  return report({ Driving: on.length, 'Flagged off path': off.length, 'Unflagged drivers': on.filter(r => !r.critical).length },
    'Trace tight start and finish events backwards from every latest live finish using the day-grid driving network. Parallel branches are included. The critical flag may use a different float threshold.',
    section('Finish-driving activities in early-start order', cols, on.map(detail)), section('Critical flags outside the trace', cols, off.map(detail)));
}

function floats(c: PrintContext): PrintReportData {
  const pool = c.rows.filter(live), known = pool.filter((r): r is PrintContextRow & { tf: number } => num(r.tf)).sort(lowFirst);
  const near = known.filter(r => r.tf <= 10);
  return report({ 'Negative TF': near.filter(r => r.tf < 0).length, 'Zero TF': near.filter(r => !r.tf).length, 'Positive to 10': near.filter(r => r.tf > 0).length, 'Unknown TF': pool.length - known.length },
    'Incomplete work only. Total float (TF) protects completion; free float (FF) protects the next handoff. Screens show TF minus an independent working-day slip, not a CPM re-solve or cumulative delay.',
    section('Buffer exhaustion by independent slip', ['Slip (wd)', 'Positive TF consumed', 'New negative TF', 'Known FF exceeded'], [1, 3, 5, 10].map(d => [d, ...([(r: PrintContextRow & { tf: number }) => r.tf > 0 && r.tf <= d, (r: PrintContextRow & { tf: number }) => r.tf >= 0 && r.tf < d, (r: PrintContextRow & { tf: number }) => num(r.ff) && r.ff < d]).map(f => known.filter(f).length)])),
    section('At risk within 10 working days', ['ID', 'Activity', 'TF', 'FF', 'TF after 5', 'Finish'], near.map(r => [r.id, r.name, r.tf, r.ff, r.tf - 5, r.finish])));
}

function logic(c: PrintContext): PrintReportData {
  const by = byID(c), incoming = new Set<string>(), outgoing = new Set<string>(), bad: unknown[][] = [];
  for (const r of c.rows) {
    const seen = new Set<string>();
    for (const p of linksOf(r)) {
      const key = JSON.stringify([p.id, p.type || 'FS', p.lag ?? 0]);
      if (!by.has(p.id) || seen.has(key)) bad.push([p.id, r.id, p.type || 'FS', p.lag ?? 0, by.has(p.id) ? 'Repeated ID/type/lag' : 'Unknown predecessor']);
      else { incoming.add(r.id); outgoing.add(p.id); }
      seen.add(key);
    }
  }
  const ends = c.rows.filter(r => !incoming.has(r.id) || !outgoing.has(r.id)), loops = findLoops(c.project) as string[][];
  return report({ Sources: by.size - incoming.size, Sinks: by.size - outgoing.size, 'Cyclic groups': loops.length, 'Link issues': bad.length },
    'Counts all known endpoints, including legitimate project boundaries. Tarjan groups identify cycles independently of CPM. Check external dependencies and milestones before adding links.',
    section('Boundary review', ['ID', 'Name', 'Missing side', 'Type'], ends.map(r => [r.id, r.name, !incoming.has(r.id) && !outgoing.has(r.id) ? 'Both' : incoming.has(r.id) ? 'Successor' : 'Predecessor', r.milestone ? 'Milestone' : r.activity.kind || 'Task'])),
    section('Cyclic dependencies', ['Group', 'Member', 'Activity'], loops.flatMap((ids, i) => ids.map(id => [i + 1, id, by.get(id)?.name]))),
    section('Relationship exceptions', ['From', 'To', 'Type', 'Lag', 'Check'], bad));
}

function lags(c: PrintContext): PrintReportData {
  const by = byID(c), stats = new Map<string, [number, number, number, number, number]>(), rows: unknown[][] = [];
  let lead = 0, long = 0, volume = 0;
  for (const r of c.rows.filter(live)) for (const p of linksOf(r)) {
    const type = p.type || 'FS', lag = p.lag ?? 0, vol = isVolume(p);
    const n: [number, number, number, number, number] = stats.get(type) || [0, 0, 0, 0, 0];
    n[0]++; n[vol ? 4 : lag < 0 ? 1 : lag > 0 ? 3 : 2]++; stats.set(type, n);
    if (vol) volume++; else if (lag < 0) lead++; else if (lag > 5) long++;
    if (lag || type !== 'FS' || vol) rows.push([p.id, r.id, type, lag, vol ? 'Volume' : lag < 0 ? 'Lead' : lag > 5 ? 'Long lag' : lag ? 'Wait' : 'Non-FS', by.get(p.id)?.activity.cal || (by.has(p.id) ? c.project.defaultCal : null), r.tf]);
  }
  return report({ Leads: lead, 'Over 5 wd': long, 'Volume links': volume, 'To review': rows.length },
    'All links into unfinished work. Review leads for overlap, waits over five working days for explicit activities and non-FS ties for event coverage. Volume values are raw and excluded from day thresholds.',
    section('Relationship mix', ['Type', 'Links', 'Lead', 'Zero', 'Wait', 'Volume'], [...stats].map(([t, n]) => [t, ...n])),
    section('Nonstandard handoffs', ['From', 'To', 'Type', 'Lag', 'Review', 'Pred. calendar', 'To TF'], rows));
}

function health(c: PrintContext): PrintReportData {
  if (!validGrid(c)) return unavailable('The 14 checks require a solved schedule and working calendars.');
  const s = scheduleOf(c.project, c.cpm) as Parameters<typeof runDcma14>[0] & { byId: Map<string, { name?: string; status?: string }> };
  const a = runDcma14(s, {}, gridOnly(c) ? {} : { cpt: null });
  return report({ Passed: a.counts.pass, Warning: a.counts.warn, Failed: a.counts.fail, 'Not calculated': a.counts['n/c'] },
    `${a.set.text}. ${a.denomNote}. The delay insertion test requires a day-grid time network. Informational and unavailable checks are not passes.`,
    section('DCMA 14-point screening', ['No.', 'Check', 'Value', 'Limit', 'Result', 'Basis'], a.rows.map(r => [r.no, r.name, r.fmt, r.thr, r.result, r.over])),
    section('Records behind the checks', ['No.', 'ID', 'Activity', 'Status'], a.rows.flatMap(r => r.ids.map(id => [r.no, id, s.byId.get(id)?.name, s.byId.get(id)?.status]))));
}

function constraints(c: PrintContext): PrintReportData {
  const rows: Array<[string, number, string, string, string | null, number | null, number | null]> = [], conflicts = c.cpm?.violations || [];
  for (const r of c.rows.filter(live)) for (const [i, v] of [r.activity.cstr, r.activity.cstr2].entries()) {
    if (!v?.type) continue;
    const actual = v.type.includes('F') ? c.cpm?.EF?.[r.id] : c.cpm?.ES?.[r.id];
    const diff = num(actual) && num(v.day) && v.type !== 'ALAP' ? actual - v.day : null;
    const miss = diff == null ? null : ['SNET', 'FNET'].includes(v.type) ? Math.max(0, -diff) : ['SNLT', 'FNLT'].includes(v.type) ? Math.max(0, diff) : Math.abs(diff);
    rows.push([r.id, i + 1, v.type, (HARD as Set<string>).has(v.type) ? 'Hard' : 'Other', day(c, v.day), miss, r.tf]);
  }
  return report({ Slots: rows.length, Hard: rows.filter(r => r[3] === 'Hard').length, 'Date misses': rows.filter(r => (r[5] ?? 0) > 0).length, 'Logic conflicts': conflicts.length },
    'Both slots on unfinished work. Miss is calendar days outside the permitted start or exclusive finish bound, absolute for fixed dates. ALAP has no date test. Mandatory overrides can meet a date yet violate logic.',
    section('Constraint compliance', ['ID', 'Slot', 'Rule', 'Class', 'Bound', 'Miss (d)', 'TF'], rows),
    section('Solver conflict evidence', ['ID', 'Rule', 'Forced', 'Logic permits'], conflicts.map(v => [v.id, v.type, day(c, v.day), day(c, v.logic)])));
}

function overload(c: PrintContext): PrintReportData {
  const { cpm, project } = c;
  if (!cpm?.usage || !project.resources?.length) return unavailable('A CPM demand histogram and resource capacities are required.');
  const runs: unknown[][] = [], summary: Array<[string, string | undefined, number | undefined, number | null, number | null, number | null]> = [];
  for (const r of project.resources) {
    const u = cpm.usage[r.id];
    if (!u || !num(r.cap)) { summary.push([r.id, r.name, r.cap, null, null, null]); continue; }
    let days = 0, peak = 0, total = 0, start: number | null = null, max = 0, excess = 0;
    for (let t = 0; t <= u.length; t++) {
      const demand = u[t] ?? 0;
      peak = Math.max(peak, demand);
      if (t < u.length && demand > r.cap) {
        start ??= t; max = Math.max(max, demand); days++; excess += demand - r.cap;
      } else if (start != null) {
        runs.push([r.id, day(c, start), day(c, t - 1), max, max - r.cap, excess]);
        total += excess; start = null; max = excess = 0;
      }
    }
    summary.push([r.id, r.name, r.cap, peak, days, total]);
  }
  return report({ Resources: summary.length, Overloaded: summary.filter(r => (r[4] ?? 0) > 0).length, Windows: runs.length, 'Missing data': summary.filter(r => r[4] == null).length },
    'CPM daily usage versus nominal capacity, not time-varying limits. Excess unit-days sum positive daily gaps for each resource separately. Runs end on the last overloaded day, inclusive.',
    section('Capacity check', ['ID', 'Resource', 'Capacity', 'Peak', 'Days over', 'Excess unit-days'], summary),
    section('Continuous overload windows', ['Resource', 'From', 'Through', 'Peak', 'Peak gap', 'Unit-days'], runs));
}

function progress(c: PrintContext): PrintReportData {
  const dd = cutoff(c), issues: unknown[][] = [], pool = c.rows.filter(r => !['LOE', 'WBS'].includes(r.activity.kind || ''));
  for (const { id, activity: a } of pool) {
    const s = a.actStart, f = a.actFinish, status = a.status || 'NotStart';
    const flag = (reason: string): void => { issues.push([id, status, day(c, s), day(c, f), a.remain, reason]); };
    if (num(dd) && ((num(s) && s > dd) || (num(f) && f > dd))) flag('Actual beyond cutoff');
    if (num(s) && num(f) && f < s) flag('Finish before start');
    if (status === 'NotStart' && (num(s) || num(f))) flag('Actual on unstarted work');
    if (status !== 'NotStart' && !num(s) && a.dur > 0) flag('Missing actual start');
    if (status === 'Active' && num(f)) flag('Active with actual finish');
    if (status === 'Active' && !((a.remain ?? 0) > 0) && a.dur > 0) flag('Missing or nonpositive remaining');
    if (status === 'Complete' && !num(f)) flag('Missing actual finish');
    if (status === 'Complete' && (a.remain ?? 0) > 0) flag('Complete with work remaining');
  }
  return report({ Cutoff: day(c, dd), Checked: pool.length, Affected: new Set(issues.map(x => x[0])).size, Findings: issues.length },
    'Tests recorded status against actuals and remaining duration, not inferred progress. Finish is exclusive. No future-date check without a numeric data date. One task can fail several tests.',
    section('Status reconciliation', ['ID', 'Status', 'Actual start', 'Finish boundary', 'Rem. wd', 'Finding'], issues));
}

function sequence(c: PrintContext): PrintReportData {
  if (!num(cutoff(c)) || !c.project.calendars?.[c.project.defaultCal] || volumeLinks(c)) return unavailable('Requires a data date, working calendars and time-based relationships.');
  const list = outOfSequence({ ...c.project, dataDate: cutoff(c) }) as Array<{ from: string; to: string; type: string; lag: number; reason: string; allowed: number; actual: number; early: number }>;
  return report({ 'At cutoff': day(c, cutoff(c)), Links: list.length, Successors: new Set(list.map(r => r.to)).size, 'Early events': list.filter(r => r.reason === 'early').length },
    'Compare actual FS, SS, FF and SF events at cutoff using predecessor working-day lags. Undated status supports only the missing-event check. Leads with open predecessors need review. Finish events are exclusive.',
    section('Progress ahead of logic', ['From', 'To', 'Tie', 'Lag', 'Required event', 'Actual event', 'Early wd'], list.map(r => [r.from, r.to, r.type, r.lag, r.reason === 'early' ? day(c, r.allowed) : r.reason === 'notStarted' ? 'Start pending' : 'Finish pending', day(c, r.actual), r.early])));
}

function baseline(c: PrintContext): PrintReportData {
  const rows: Array<[string, string, string, string | null, string, number, string | null]> = [], missing: unknown[][] = [], dd = cutoff(c);
  let due = 0, achieved = 0;
  for (const r of c.rows) {
    const a = r.activity;
    if (['LOE', 'WBS'].includes(a.kind || '')) continue;
    const base = r.baseFinish || day(c, a.blFinish != null ? actFinishDay(a, a.blFinish) : null);
    if (!base || !num(Date.parse(base))) { missing.push([r.id, r.name]); continue; }
    const done = a.status === 'Complete', f = done ? a.actFinish : c.cpm?.F?.[r.id] ?? c.cpm?.EF?.[r.id];
    const current = done ? day(c, f != null ? actFinishDay(a, f) : null) : r.finish || day(c, f != null ? actFinishDay(a, f) : null);
    const delta = (Date.parse(current || '') - Date.parse(base)) / 86400000;
    const boundary = (Date.parse(base) - Date.parse(c.startISO)) / 86400000 + (a.dur > 0 || isFinishMilestone(a) ? 1 : 0);
    const dueNow = num(dd) && boundary <= dd;
    if (dueNow) { due++; if (done && num(f) && f <= dd) achieved++; }
    rows.push([r.id, r.name, base, current, done ? 'Actual' : 'Forecast', delta, dueNow ? 'Yes' : num(dd) ? 'No' : null]);
  }
  return report({ Matched: rows.length, 'No baseline': missing.length, 'Late finishes': rows.filter(r => r[5] > 0).length, 'Verified due completions': due ? `${achieved}/${due}` : null },
    'Positive variance = actual or forecast displayed finish minus selected baseline finish in calendar days. Due means baseline finish by cutoff. Verified completions require complete status and a dated finish by cutoff.',
    section('Finish displacement, largest delay first', ['ID', 'Name', 'Baseline', 'Current', 'Basis', 'Delta d', 'Due'], rows.sort((a, b) => (num(b[5]) ? b[5] : -Infinity) - (num(a[5]) ? a[5] : -Infinity))),
    section('No baseline finish', ['ID', 'Activity'], missing));
}

function sensitivity(c: PrintContext): PrintReportData {
  if (!gridOnly(c)) return unavailable('Requires a day-grid time network for duration perturbations.');
  const pool = c.rows.filter(r => live(r) && (r.activity.status || 'NotStart') === 'NotStart' && r.activity.dur > 0 && num(r.tf)).sort(lowFirst);
  const opts = (calcEngineOptions(c.project) as { opts: Record<string, unknown> }).opts;
  const base = solveCPM(c.project, opts) as { ok: boolean; EF: Record<string, number>; makespan: number };
  if (!base.ok) return unavailable('Base CPM did not solve.');
  const rows: Array<[string, string, number | null, number, number | null, number | null]> = pool.slice(0, 12).map(r => {
    const dur = r.activity.dur;
    const test = solveCPM(c.project, { ...opts, durOverride: { [r.id]: dur + 5 } }) as { ok: boolean; EF: Record<string, number>; makespan: number };
    return [r.id, r.name, r.tf, dur, test.ok ? test.EF[r.id] - base.EF[r.id] : null, test.ok ? test.makespan - base.makespan : null];
  });
  return report({ Eligible: pool.length, Tested: rows.length, 'Finish moved later': rows.filter(r => (r[5] ?? 0) > 0).length, Unsolved: rows.filter(r => r[5] == null).length },
    'First 12 unstarted tasks by lowest known TF, ties in project order. Add five working days to one duration at a time. Compare against a fresh day-grid CPM with saved calculation options, without levelling. Shifts are calendar days and not additive.',
    section('Isolated delay response', ['ID', 'Task', 'TF', 'Base wd', 'Task shift d', 'Project shift d'], rows));
}

function merges(c: PrintContext): PrintReportData {
  const by = byID(c), rows: Array<[string, string, number, number, number, number | null]> = [], details: unknown[][] = [];
  for (const r of c.rows.filter(live)) {
    const incoming = [...new Set(linksOf(r).map(p => p.id))].map(id => by.get(id)).filter((x): x is PrintContextRow => Boolean(x && live(x))).sort(lowFirst);
    if (incoming.length < 2) continue;
    const tight = incoming.filter(x => num(x.tf) && x.tf <= 5).length;
    rows.push([r.id, r.name, incoming.length, tight, incoming.filter(x => !num(x.tf)).length, r.tf]);
    for (const x of incoming) details.push([r.id, x.id, x.name, x.finish, x.tf, x.ff]);
  }
  return report({ Merges: rows.length, 'Multiple tight inputs': rows.filter(r => r[3] >= 2).length, 'Input pairs': details.length },
    'Merge = two or more distinct unfinished predecessors. Tight = predecessor TF at most five working days. All event types count once per pair. This screens convergence exposure, not probability or proof of simultaneous driving.',
    section('Convergence points', ['To', 'Name', 'Inputs', 'Tight', 'Unknown TF', 'To TF'], rows.sort((a, b) => b[3] - a[3])),
    section('Incoming branches', ['To', 'From', 'Predecessor', 'Finish', 'TF', 'FF'], details));
}

function calendars(c: PrintContext): PrintReportData {
  if (!gridOnly(c)) return unavailable('Requires solved day-grid dates and indexed working calendars.');
  const rows: Array<[string, string, number | null, number | null, number | null, number, number | null]> = [], by = byID(c), cross: unknown[][] = [];
  const key = (r: PrintContextRow): string => r.activity.cal || c.project.defaultCal;
  for (const r of c.rows.filter(live)) {
    const cal = c.project.calendars?.[key(r)], s = c.cpm.RS?.[r.id] ?? c.cpm.ES![r.id], f = c.cpm.EF![r.id];
    if (r.activity.dur > 0) {
      const ok = Boolean(cal?.idxBefore && Number.isInteger(s) && Number.isInteger(f) && s >= 0 && f >= s && f < cal.idxBefore.length);
      const wd: number | null = ok ? wdBetween(cal, s, f) : null;
      const ml: number = mostLikely(r.activity);
      rows.push([r.id, key(r), ok ? f - s : null, wd, ok && wd != null ? f - s - wd : null, ml, ok && wd != null ? wd - ml : null]);
    }
    for (const p of linksOf(r)) {
      const x = by.get(p.id);
      if (x && key(x) !== key(r)) cross.push([p.id, key(x), r.id, key(r), p.type || 'FS', p.lag ?? 0]);
    }
  }
  return report({ Tasks: rows.length, 'Cross-calendar ties': cross.length, 'Work span mismatch': rows.filter(r => num(r[6]) && r[6] !== 0).length, 'Not measured': rows.filter(r => r[6] == null).length },
    'Count working days on each task calendar from remaining start to exclusive finish. Off days = elapsed minus working. Delta = working span minus remaining duration. Interruptions and constraints can explain differences; differing calendar IDs may share shifts.',
    section('Calendar span reconciliation', ['ID', 'Calendar', 'Elapsed', 'Working', 'Off', 'Rem. wd', 'Delta'], rows),
    section('Calendar boundaries', ['From', 'Calendar A', 'To', 'Calendar B', 'Tie', 'Lag'], cross));
}

function uncertainty(c: PrintContext): PrintReportData {
  const p = c.project, inputs: Record<string, { o: number; ml: number; p: number }> = { ...p.risk?.inputs, ...p.ext?.F24?.inputs, ...p.ext?.F31?.inputs } as Record<string, { o: number; ml: number; p: number }>;
  const rows: Array<[string, number, number, number, number, number | null, number | null]> = [], gaps: Array<[string, string, number, number | null, string, string]> = [];
  for (const r of c.rows.filter(live).sort(lowFirst)) {
    const a = r.activity, rem: number = mostLikely(a);
    if (!(rem > 0)) continue;
    const v = inputs[r.id], issue: string | null = v ? checkRange(r.id, v) : 'No saved range';
    if (issue) gaps.push([r.id, r.name, rem, r.tf, r.critical ? 'Yes' : 'No', issue]);
    else rows.push([r.id, v.o, v.ml, v.p, rem, r.tf, num(r.tf) ? v.p - rem - r.tf : null]);
  }
  return report({ Valid: rows.length, Gaps: gaps.length, 'Critical gaps': gaps.filter(r => r[4] === 'Yes').length, 'Beyond float': rows.filter(r => (r[6] ?? 0) > 0).length },
    'Saved duration inputs only (F31 over F24 over project risk). Require 0 ≤ optimistic ≤ most likely ≤ pessimistic. Margin = pessimistic minus current remaining days minus TF; positive exceeds buffer. Not a simulation or completion probability.',
    section('Pessimistic duration stress', ['ID', 'Opt.', 'Likely', 'Pess.', 'Rem. wd', 'TF', 'Margin'], rows),
    section('Unquantified work and invalid ranges', ['ID', 'Activity', 'Rem. wd', 'TF', 'Critical', 'Reason'], gaps));
}

export const deepTemplates: PrintReportTemplate[] = [
  template('driving', 'Finish-driving network', 'Trace tight event chains and reconcile them with critical flags.', driving),
  template('float', 'Float exhaustion', 'Test near-critical work against four independent slips.', floats),
  template('logic', 'Network integrity', 'Locate cycles, disconnected ends and suspect ties.', logic),
  template('lags', 'Lead and lag audit', 'Identify overlap assumptions, long waits and non-FS ties.', lags),
  template('health', 'DCMA 14-point assessment', 'Review thresholds, denominators and affected records.', health),
  template('constraints', 'Constraint compliance', 'Check both date rules and mandatory overrides against logic.', constraints),
  template('overload', 'Capacity shortfalls', 'Quantify consecutive overloads and excess unit-days.', overload),
  template('progress', 'Status integrity', 'Reconcile actual dates, remaining work and cutoff.', progress),
  template('sequence', 'Out-of-sequence events', 'Test reported progress against predecessor events and lags.', sequence),
  template('baseline', 'Baseline finish displacement', 'Separate realised delay from forecast slippage and coverage gaps.', baseline),
  template('sensitivity', 'CPM delay sensitivity', 'Re-solve isolated five-day duration shocks.', sensitivity),
  template('merges', 'Merge-point exposure', 'Find converging branches with little float.', merges),
  template('calendars', 'Calendar reconciliation', 'Explain nonworking spans and cross-calendar interfaces.', calendars),
  template('risk', 'Duration uncertainty coverage', 'Compare saved three-point ranges with float protection.', uncertainty),
];
