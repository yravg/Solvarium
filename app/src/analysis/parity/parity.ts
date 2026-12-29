// P6 parity gate (F02): preconditions on the reference file, then a zero-tolerance
// comparison of the analysis CPM's ES/EF/LS/LF/TF with the dates stored in the file.
//
//   checkPreconditions(net)          -> { ok, items: [{ key, label, ok, note }], reason }
//   compareParity(net, res)          -> { compared, fields, activities, mismatches: [...], counts }
//   runParity(xerTextOrParsed, o)    -> { state: 'passed'|'failed'|'rejected'|'loop', mismatches, net, res, pre, cmp, reason }
//     a failed run's reason counts the mismatches whose stored value the file itself contradicts (certify.ts) per certificate class
import { networkFromXer } from './network.js';
import { solveTimeCpm } from './timeCpm.js';
import { engineApi } from '../../engine/engineApi.js';
import { p6Certificates } from './certify.ts';
import { fmtDate, fmtHours } from './units.js';

export interface ParityCal {
  idx: (t: number) => number;
  [k: string]: unknown;
}

export interface ParityTaskP6 {
  ES?: number | null;
  EF?: number | null;
  LS?: number | null;
  LF?: number | null;
  RS?: number | null;
  RF?: number | null;
  TFh?: number | null;
  FFh?: number | null;
  [k: string]: unknown;
}

export interface ParityTask {
  code: string;
  name: string;
  status: string;
  type: string;
  dur: number;
  cal: string;
  cstr: Array<{ type: string; [k: string]: unknown }>;
  expEnd?: number | null;
  suspended?: boolean;
  p6?: ParityTaskP6 | null;
  [k: string]: unknown;
}

export interface ParityLink {
  from: number;
  to: number;
  lag?: number;
  [k: string]: unknown;
}

export interface ParityNetwork {
  tasks: ParityTask[];
  links: ParityLink[];
  cals: Record<string, ParityCal>;
  calMeta?: Record<string, { missing?: boolean; bare?: boolean; name?: string }>;
  dataDate: number | null;
  unit: number;
  options: {
    multiPath?: boolean;
    progress?: string;
    floatType?: string;
    lagCal?: string;
    useProjectEnd?: boolean;
    projectEnd?: number | null;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface ParityCpmResult {
  ok: boolean;
  loops?: number[];
  ES: Array<number | null>;
  EF: Array<number | null>;
  LS: Array<number | null>;
  LF: Array<number | null>;
  TF: Array<number | null>;
  FF?: Array<number | null>;
  [k: string]: unknown;
}

export interface PreconditionItem {
  key: string;
  label: string;
  ok: boolean;
  note: string;
}

export interface PreconditionsResult {
  ok: boolean;
  met: number;
  items: PreconditionItem[];
  reason: string | null;
}

export interface ParityMismatch {
  i?: number;
  code: string;
  name: string;
  field: 'ES' | 'EF' | 'LS' | 'LF' | 'TF' | 'FF' | string;
  p6: number;
  ours: number;
  deltaUnits: number;
  cal: string;
}

export interface CompareParityResult {
  activities: number;
  activeActs: number;
  fields: number;
  exactActs: number;
  mismatches: ParityMismatch[];
  counts: Record<string, number>;
}

export interface RunParityOptions {
  scoreActive?: boolean;
  scoreFF?: boolean;
  [k: string]: unknown;
}

export interface RunParityResult {
  state: 'passed' | 'failed' | 'rejected' | 'loop';
  mismatches: number | null;
  net: ParityNetwork;
  res: ParityCpmResult;
  pre?: PreconditionsResult;
  cmp?: CompareParityResult;
  reason: string | null;
}

export interface ParityMarkdownModel {
  dataDate?: number | string | null;
  state: string;
  mismatches?: number | null;
  reason?: string | null;
  finish?: number | string | null;
  finishCode?: string | null;
  mism?: Array<{ id?: string; code?: string; name: string; field: string; p6: unknown; ours: unknown; delta?: unknown; deltaUnits?: unknown; cal: string; option?: string }>;
  rows?: Array<{ id?: string; code?: string; name: string; cal: string; es: number | null; ef: number | null; ls: number | null; lf: number | null; tfh: number | null; tfwd: number | null; p6: unknown }>;
  [k: string]: unknown;
}

const FIELDS = ['ES', 'EF', 'LS', 'LF'] as const;
const scored = (t: ParityTask): boolean => t.status === 'NotStart' && t.type !== 'loe' && t.type !== 'wbs';
// In-progress activities: the early start is the actual start (an input, not a result) and P6's late start for remaining work is not a
// field the XER defines for them, so only the remaining early finish, late finish and float are compared (the dates the solver derives).
const scoredActive = (t: ParityTask): boolean => t.status === 'Active' && t.type !== 'loe' && t.type !== 'wbs';
const FIELDS_ACTIVE = ['EF', 'LF'] as const;

export function checkPreconditions(net: ParityNetwork, res: ParityCpmResult | null = null): PreconditionsResult {
  const tasks = net.tasks, dd = net.dataDate;
  const ns = tasks.filter(scored);
  // With the solver result in hand, an activity whose stored dates and total float the solver reproduces exactly cannot be hiding a stale
  // or levelled schedule: the "edited after the last schedule" and "levelled" checks only count the activities that also disagree.
  const ix = new Map(tasks.map((t, i) => [t, i])), hr = net.unit / 3600000;
  const agrees = (t: ParityTask): boolean => {
    if (!res || !t.p6) return false;
    const i = ix.get(t)!, cal = net.cals[t.cal];
    return FIELDS.every((f) => t.p6![f] == null || res[f][i] == null || same(cal, res[f][i]!, t.p6![f]!))
      && (t.p6.TFh == null || res.TF[i] == null || Math.round(res.TF[i]! * hr * 100) === Math.round(t.p6.TFh * 100));
  };
  // a not-started activity whose stored early start is before the data date means the file was not rescheduled
  const early = ns.filter((t) => dd != null && t.p6 && t.p6.ES != null && net.cals[t.cal].idx(t.p6.ES) < net.cals[t.cal].idx(dd));
  const undated = ns.filter((t) => !t.p6 || t.p6.ES == null || t.p6.EF == null);
  // P6 writes late dates and float on every scheduled activity; a file without any (SDPM Layout
  // writes XER 5.0 this way) was not scheduled by P6, so there is nothing to score it against
  const noLate = ns.length > 0 && !ns.some((t) => t.p6 && (t.p6.LS != null || t.p6.LF != null || t.p6.TFh != null));
  // P6 leaves the float of a completed activity blank and writes it on every unfinished one. An in-progress activity without it was complete
  // when the file was last scheduled and reopened after (a real P6 23.12 file: 47 such, early dates on the data date, remaining dates before
  // it): the dates P6 gave its successors came from finish dates the file no longer has, so they cannot be reproduced.
  const reopened = noLate ? [] : tasks.filter((t) => scoredActive(t) && t.p6 && t.p6.TFh == null);
  // same start but a different finish in the stored early and remaining dates: the activity was
  // edited after the last schedule, so the stored early dates are stale
  const stale = ns.filter((t) => t.p6 && t.p6.RS != null && t.p6.RS === t.p6.ES && t.p6.RF != null && t.p6.EF != null && t.p6.RF !== t.p6.EF && !agrees(t)).length;
  // The stored early start and finish of a plain activity span exactly its remaining duration in working time of its own calendar. When
  // they do not for more than 5 % of the activities, the dates were not produced from the calendars exported with them (a holiday
  // added or an exception ignored after the last schedule), so no recalculation can reproduce them.
  const spans = ns.filter((t) => t.type === 'task' && t.dur > 0 && t.p6 && t.p6.ES != null && t.p6.EF != null && !t.cstr.some((k) => /ALAP|MAND|MSO|MEO|MFO/.test(k.type)));
  const calStale = spans.filter((t) => { const c = net.cals[t.cal]; return c.idx(t.p6!.EF!) - c.idx(t.p6!.ES!) !== t.dur; }).length;
  const calOff = calStale > spans.length * 0.05;
  // An unconstrained activity whose successors all carry the late dates the solver reproduces exactly cannot have a stored late finish
  // earlier than the one the solver derives from them. When it does, P6 scheduled it under a constraint the file no longer has (removed
  // after the last schedule, e.g. project P7): the stored late dates and float cannot be reproduced from the logic in
  // the file. Over about 80,000 such activities, no file that passes has one.
  const succOf = new Map<number, ParityLink[]>();
  if (res && res.LF) for (const l of net.links) { if (!succOf.has(l.from)) succOf.set(l.from, []); succOf.get(l.from)!.push(l); }
  const lateStale = ns.filter((t) => {
    const i = ix.get(t)!, ls = succOf.get(i);
    if (!res || !ls || !t.p6 || t.p6.LF == null || res.LF[i] == null || t.cstr.length || t.expEnd != null) return false;
    if (!ls.every((l) => { const j = l.to, s = tasks[j], c = net.cals[s.cal]; return scored(s) && s.p6 && s.p6.LS != null && s.p6.LF != null && res.LS[j] != null && res.LF[j] != null && same(c, res.LS[j]!, s.p6.LS) && same(c, res.LF[j]!, s.p6.LF); })) return false;
    const c = net.cals[t.cal];
    return c.idx(t.p6.LF) < c.idx(res.LF[i]!);
  });
  // Resource levelling: P6 keeps the levelled start in the remaining early start (restart_date); the early start stays the
  // unlevelled forward-pass date. A not-started activity whose two differ was moved by the levelling, so the stored late dates and
  // float (which follow the levelled dates unless "preserve scheduled early and late dates" was set) can no longer be reproduced by an
  // unlevelled recalculation. PRD US-P003: compare unlevelled dates, or levelled dates only when levelling was applied in P6; this
  // solver does not level, so such a file is rejected, not scored.
  const levelledActs = ns.filter((t) => t.p6 && t.p6.RS != null && t.p6.ES != null && t.p6.RS !== t.p6.ES && !agrees(t));
  const levelled = levelledActs.length;
  const loe = tasks.filter((t) => t.type === 'loe').length, wbs = tasks.filter((t) => t.type === 'wbs').length;
  const o = net.options;
  const items: PreconditionItem[] = [
    { key: 'resched', label: 'Exported right after a reschedule', ok: early.length === 0 && undated.length === 0 && !noLate && !stale && !calOff && !lateStale.length && !reopened.length,
      note: noLate ? 'no late dates or float stored: not scheduled by P6 (e.g. a Spider export)' : reopened.length ? reopened.length + ' in-progress activit' + (reopened.length === 1 ? 'y' : 'ies') + ' (' + reopened.slice(0, 3).map((t) => t.code).join(', ') + (reopened.length > 3 ? ', …' : '') + ') ' + (reopened.length === 1 ? 'has' : 'have') + ' no stored float: ' + (reopened.length === 1 ? 'it was' : 'they were') + ' complete at the last schedule and reopened after it, so the dates of ' + (reopened.length === 1 ? 'its' : 'their') + ' successors cannot be reproduced' : lateStale.length ? lateStale.length + ' not-started activit' + (lateStale.length === 1 ? 'y' : 'ies') + ' without a constraint (' + lateStale.slice(0, 3).map((t) => t.code).join(', ') + (lateStale.length > 3 ? ', …' : '') + ') ' + (lateStale.length === 1 ? 'has' : 'have') + ' a stored late finish earlier than ' + (lateStale.length === 1 ? 'its' : 'their') + ' successors allow: P6 scheduled ' + (lateStale.length === 1 ? 'it' : 'them') + ' under a constraint the file no longer has (removed after the last schedule), so the stored late dates and float cannot be reproduced' : stale ? stale + ' not-started activities finish differently in their early and remaining dates: edited after the last schedule' : calOff ? calStale + ' of ' + spans.length + ' not-started activities have a stored early span that is not their duration on their calendar: the stored dates ignore the exported calendars (e.g. holidays)' : early.length ? early.length + ' not-started activities start before the data date' : undated.length ? undated.length + ' not-started activities have no stored dates' : 'no stored start before the data date' },
    { key: 'dd', label: 'Same data date both sides', ok: dd != null, note: dd != null ? fmtMoment(dd) : 'no data date in the file' },
    { key: 'level', label: 'Unlevelled dates compared', ok: levelled === 0,
      note: levelled ? 'levelling applied to ' + levelled + ' not-started activit' + (levelled === 1 ? 'y' : 'ies') + ' (' + levelledActs.slice(0, 3).map((t) => t.code).join(', ') + (levelled > 3 ? ', …' : '') + '): remaining early start differs from early start; export an unlevelled schedule (level off, then F9)' : 'no levelling in file' },
    { key: 'multi', label: 'Multiple-float-path setting honoured', ok: true, note: o.multiPath ? 'on · float and dates unaffected' : 'off' },
    { key: 'loe', label: 'LOE and WBS-summary rules applied', ok: true, note: loe + ' LOE · ' + wbs + ' WBS summary' },
    { key: 'hours', label: "Hours converted on each activity's calendar", ok: true, note: 'no global h/day' },
  ];
  // an activity on a calendar the file does not carry, or carries without a work pattern, has no working time to schedule on
  const noCal = tasks.filter((t) => net.calMeta && net.calMeta[t.cal] && (net.calMeta[t.cal].missing || net.calMeta[t.cal].bare));
  if (noCal.length && net.calMeta) items.unshift({ key: 'cal', label: 'Every activity calendar in the file', ok: false,
    note: [...new Set(noCal.map((t) => t.cal))].map((c) => 'calendar ' + c + (net.calMeta![c].bare ? ' (' + net.calMeta![c].name + ')' : '')).join(', ') + ' ' + (noCal.some((t) => net.calMeta![t.cal].missing) ? 'missing' : 'has no work pattern (clndr_data empty)') + ' · used by ' + noCal.length + ' activit' + (noCal.length === 1 ? 'y' : 'ies') + ' (' + noCal.slice(0, 3).map((t) => t.code).join(', ') + (noCal.length > 3 ? ', …' : '') + ')' });
  // Scheduling options with a date effect that the solver does not model (HANDOFF.md, timeCpm.js header): a file that uses one is rejected, not scored.
  const codes = (a: ParityTask[]): string => a.slice(0, 3).map((t) => t.code).join(', ') + (a.length > 3 ? ', …' : '');
  const active = tasks.filter((t) => t.status === 'Active'), resumed = tasks.filter((t) => t.status !== 'Complete' && t.suspended);
  const unsup: string[] = [];
  if (o.progress === 'Actual dates' && active.length) unsup.push('progress option "Actual dates" with ' + active.length + ' in-progress activit' + (active.length === 1 ? 'y' : 'ies') + ' (' + codes(active) + '): P6 places out-of-sequence remaining work from the actual dates, which this solver does not reproduce');
  if (resumed.length) unsup.push(resumed.length + ' unfinished activit' + (resumed.length === 1 ? 'y has a' : 'ies have a') + ' suspend or resume date (' + codes(resumed) + '): the remaining work restarts at the resume date, which the solver applies but no P6 reference file has certified yet');
  if (unsup.length) items.unshift({ key: 'opts', label: 'Scheduling options supported', ok: false, note: unsup.join(' · ') });
  if (!ns.length) items.push({ key: 'none', label: 'Not-started activities to compare', ok: false, note: 'none in the file' });
  const bad = items.find((i) => !i.ok);
  return { ok: !bad, met: items.filter((i) => i.ok).length, items, reason: bad ? bad.label.replace(/^Exported right after/, 'Exported without') + ': ' + bad.note : null };
}

// Same working moment counts as equal: Fri 17:00 = Mon 08:00 on a 5-day calendar.
function same(cal: ParityCal, a: number, b: number): boolean { return a === b || cal.idx(a) === cal.idx(b); }

export function compareParity(net: ParityNetwork, res: ParityCpmResult, { active = true, ff = false }: { active?: boolean; ff?: boolean } = {}): CompareParityResult {
  const mismatches: ParityMismatch[] = [];
  const counts: Record<string, number> = {};
  let activities = 0, fields = 0, exactActs = 0, activeActs = 0;
  const hr = net.unit / 3600000;
  net.tasks.forEach((t, i) => {
    const act = active && scoredActive(t);
    if ((!scored(t) && !act) || !t.p6) return;
    activities++; if (act) activeActs++;
    const cal = net.cals[t.cal];
    let ok = true;
    for (const f of act ? FIELDS_ACTIVE : FIELDS) {
      const p6 = t.p6[f];
      if (p6 == null || res[f][i] == null) continue;
      fields++;
      if (same(cal, res[f][i]!, p6)) { counts[f + '=0'] = (counts[f + '=0'] || 0) + 1; continue; }
      ok = false;
      mismatches.push({ i, code: t.code, name: t.name, field: f, p6, ours: res[f][i]!, deltaUnits: cal.idx(res[f][i]!) - cal.idx(p6), cal: t.cal });
    }
    if (t.p6.TFh != null && res.TF[i] != null) {
      fields++;
      const oursH = Math.round(res.TF[i]! * hr * 100) / 100;
      if (oursH === Math.round(t.p6.TFh * 100) / 100) counts['TF=0'] = (counts['TF=0'] || 0) + 1;
      else { ok = false; mismatches.push({ i, code: t.code, name: t.name, field: 'TF', p6: t.p6.TFh, ours: oursH, deltaUnits: Math.round((oursH - t.p6.TFh) / hr), cal: t.cal }); }
    }
    // Free float: always counted ('FF=0' exact, 'FF!=0' off); it only counts as a mismatch when the caller asks (ff: true), because
    // a few percent of the stored values in real P6 files are 0 where the rule gives the successor gap (see HANDOFF.md)
    if (!act && t.p6.FFh != null && res.FF && res.FF[i] != null) {
      const oursH = Math.round(res.FF[i]! * hr * 100) / 100;
      if (oursH === Math.round(t.p6.FFh * 100) / 100) counts['FF=0'] = (counts['FF=0'] || 0) + 1;
      else {
        counts['FF!=0'] = (counts['FF!=0'] || 0) + 1;
        if (ff) { ok = false; mismatches.push({ i, code: t.code, name: t.name, field: 'FF', p6: t.p6.FFh, ours: oursH, deltaUnits: Math.round((oursH - t.p6.FFh) / hr), cal: t.cal }); }
      }
      if (ff) fields++;
    }
    if (ok) exactActs++;
  });
  return { activities, activeActs, fields, exactActs, mismatches, counts };
}

// Which option most likely explains a mismatch (shown in the "Option in play" column).
export function optionInPlay(net: ParityNetwork, m: ParityMismatch): string {
  const idx = m.i ?? net.tasks.findIndex((x) => x.code === m.code);
  const t = net.tasks[idx];
  const inLinks = net.links.filter((l) => l.to === idx);
  const ftMap: Record<string, string> = { FT_FF: 'finish float', FT_SF: 'start float', FT_Smallest: 'smallest float' };
  if (m.field === 'TF') return 'Total float = ' + (ftMap[net.options.floatType || ''] || 'finish float');
  if ((t.cstr || []).length) return 'Constraint ' + t.cstr.map((k: { type: string }) => k.type.replace('CS_', '')).join(' + ');
  if (inLinks.some((l) => l.lag) && (m.field === 'ES' || m.field === 'EF')) return 'Lag calendar = ' + (net.options.lagCal || 'rcal_Predecessor').replace('rcal_', '').toLowerCase();
  if (inLinks.some((l) => net.tasks[l.from].status !== 'NotStart')) return net.options.progress + ' · progressed predecessor';
  if (m.field === 'LS' || m.field === 'LF') return net.options.useProjectEnd && net.options.projectEnd != null ? 'Float to must-finish-by date' : 'Backward pass from project finish';
  return 'Calendar ' + ((net.calMeta && net.calMeta[t.cal] && net.calMeta[t.cal].name) || t.cal);
}

// A rejected file whose stored dates and floats match P6 exactly once the calendar exceptions (holidays) are left out was calculated
// before those holidays were added to its calendars: say so, so the user knows to press F9 in P6 and export again.
function holidayCause(input: unknown, o: RunParityOptions): string {
  if (typeof input !== 'string' || !/\(d\|\d+\)/.test(input)) return '';
  try {
    const net = networkFromXer(input.replace(/\(d\|(\d+)\)/g, '(x|$1)'), o as Record<string, unknown>) as unknown as ParityNetwork;
    const res = engineApi.p6Cpm(net, {}, solveTimeCpm) as ParityCpmResult;
    if (!res.ok) return '';
    const cmp = compareParity(net, res, { active: false, ff: false });
    return cmp.counts['TF=0'] && !cmp.mismatches.length ? ' · the stored dates and floats of all ' + cmp.activities + ' compared not-started activities match P6 exactly when the calendar exceptions are ignored: they were calculated before the holidays were added to the calendars (press F9 in P6 and export again)' : '';
  } catch { return ''; }
}

export function runParity(input: string | ParityNetwork, o: RunParityOptions = {}): RunParityResult {
  const net = typeof input === 'object' && input && 'tasks' in input ? input : (networkFromXer(input, o as Record<string, unknown>) as unknown as ParityNetwork);
  const res = engineApi.p6Cpm(net, {}, solveTimeCpm) as ParityCpmResult;
  if (!res.ok) return { state: 'loop', mismatches: null, net, res, reason: 'circular logic ' + (res.loops || []).slice(0, 3).map((i) => net.tasks[i].code).join(' → ') };
  const pre = checkPreconditions(net, res);
  if (!pre.ok) return { state: 'rejected', mismatches: null, net, res, pre, reason: (pre.reason || '') + holidayCause(input, o) };
  const cmp = compareParity(net, res, { active: o.scoreActive !== false, ff: o.scoreFF === true });
  return { state: cmp.mismatches.length ? 'failed' : 'passed', mismatches: cmp.mismatches.length, net, res, pre, cmp, reason: cmp.mismatches.length ? certifiedReason(net, cmp.mismatches) : null };
}

const CERT_WHY: Record<string, string> = {
  link: 'a stored late date later than the date P6 stored on one of its own relationships, e.g. an SS link whose stored predecessor late dates contradict its arls',
  chain: 'a stored late date that needs the contradicted late date of a successor',
  early: 'a stored early start later than the data date and every relationship date',
  late: 'stored late dates earlier than every limit P6 stored',
  calendar: 'its calendar holds a stored date in non-working time',
  derived: 'a value set only by relationships of certified activities',
};
function certifiedReason(net: ParityNetwork, mism: ParityMismatch[]): string | null {
  let cert: Map<number, Map<string, string>>;
  try { ({ cert } = p6Certificates(net as never) as { cert: Map<number, Map<string, string>> }); } catch { return null; }
  const by: Record<string, number> = {};
  for (const m of mism) { const idx = m.i ?? -1; const k = cert.get(idx) && cert.get(idx)!.get(m.field); if (k) by[k] = (by[k] || 0) + 1; }
  const n = Object.values(by).reduce((a, b) => a + b, 0);
  if (!n) return null;
  return (n === mism.length ? 'all ' + n + ' mismatches are' : n + ' of ' + mism.length + ' mismatches are') + ' values P6 stored that the file itself contradicts, so no calculation can reproduce them: '
    + Object.entries(by).map(([k, c]) => c + ' ' + k + ': ' + CERT_WHY[k]).join('; ');
}

const pad = (n: number): string => String(n).padStart(2, '0');
export function fmtMoment(t: number | null | undefined, withYear4 = true): string {
  if (t == null) return '—';
  const d = new Date(t);
  const y = withYear4 ? d.getUTCFullYear() : pad(d.getUTCFullYear() % 100);
  return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + y + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}

/** Markdown parity report from the Parity screen model (rows, mism) and the open version's meta. */
export function parityMarkdown(model: ParityMarkdownModel | Record<string, any>, meta: { name?: string; rev?: string }, display = 'h:mm'): string {
  const esc = (x: unknown): string => String(x ?? '—').replace(/\|/g, '\|').replace(/\r?\n/g, ' ');
  const d = (t: number | string | null | undefined): string => fmtDate(t as number | null | undefined, display) as string;
  const mism: Array<Record<string, any>> = model.mism || [];
  const rows: Array<Record<string, any>> = model.rows || [];
  return [
    `# P6 parity report · ${esc(meta.name)}`, '',
    `- Version: ${esc(meta.rev)}`, `- Data date: ${d(model.dataDate)}`,
    `- Parity: ${model.state}${model.mismatches != null ? ' · ' + model.mismatches + ' mismatches' : ''}${model.reason ? ' · ' + esc(model.reason) : ''}`,
    `- Finish: ${d(model.finish)}${model.finishCode ? ' (' + esc(model.finishCode) + ')' : ''}`, '',
    '## Mismatches', '',
    ...(mism.length
      ? ['| ID | Activity | Field | P6 value | Solvarium | Delta | Calendar | Option in play |', '|---|---|---|---|---|---|---|---|',
        ...mism.map((m) => `| ${esc(m.id)} | ${esc(m.name)} | ${esc(m.field)} | ${esc(m.p6)} | ${esc(m.ours)} | ${esc(m.delta)} | ${esc(m.cal)} | ${esc(m.option)} |`)]
      : ['None: every compared date and float matches the file.']), '',
    '## Activities', '',
    '| ID | Activity | Calendar | ES | EF | LS | LF | TF h | TF wd | P6 |', '|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${esc(r.id)} | ${esc(r.name)} | ${esc(r.cal)} | ${d(r.es)} | ${d(r.ef)} | ${d(r.ls)} | ${d(r.lf)} | ${fmtHours(r.tfh)} | ${r.tfwd == null ? '—' : r.tfwd.toFixed(1)} | ${esc(r.p6)} |`), '',
  ].join('\n');
}
