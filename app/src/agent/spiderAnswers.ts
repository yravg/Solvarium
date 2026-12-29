// What the chat agent says on a project that runs on the Spider minute engine. The agent must answer from the SAME numbers the Gantt shows
// (state/ganttView.js reads spiderAnalysis(project) rows and runSpiderLevel rows through analysis/gantt/spiderCols.ts spiderCell and the header's
// moment format), so every figure here is read from those rows and formatted by the same functions: no second calculation.
//
//   spiderAgentView({ project, sd, fmt, unit, drag })  -> the view the answers read: { kind: 'cpm' | 'rsc', label, rows, headline(), when(id), tf(id), rc(id), critical(id), ... }
//        sd = { a: spiderAnalysis(project), run: runSpiderLevel result | null, kind }  (state/spider.js spiderDisplay)
//        fmt = { date(ms), dateLong(ms) } (the header's display unit: Days / hh:mm / hh:mm:ss), unit = 'h' | 'd' (the Gantt float unit), drag = Map code -> { h, d } | null,
//        or a function returning it (asked for only when the question is about drag: the CPM drag costs one CPM per activity)
//   answerSpiderQuery(q, view, project, ctx) -> { text, chips } | null    when, critical, duration, zerofloat, float_of, drag, rc_duration; null = not a Spider-specific answer
//   spiderFacts(view)  -> { head, facts(id) }     the activity catalog line the model is grounded on (models.js activityLines)
//   spiderImpact(...)                             before / after of a proposal on the Spider engine (state/spider.js builds the edited sources)
//
// Floats are stated with their unit (h, and the same in days of the activity's own mean working day); dates carry the time of day.
import { spiderCell } from '../analysis/gantt/spiderCols.ts';

export interface SpiderFmt {
  date: (ms: number) => string;
  dateLong: (ms: number) => string;
}

export interface SpiderAgentViewInput {
  project: Record<string, any>;
  sd: { a: Record<string, any>; run: Record<string, any> | null; kind: 'cpm' | 'rsc' };
  fmt: SpiderFmt;
  unit?: string;
  drag?: Map<string, { h: number; d: number }> | (() => Map<string, { h: number; d: number }> | null) | null;
  dragCal?: string;
}

export interface SpiderAgentView {
  kind: 'cpm' | 'rsc';
  rsc: boolean;
  label: string;
  unit: 'h' | 'd';
  run: Record<string, any> | null;
  a: Record<string, any>;
  fmt: SpiderFmt;
  critNote: string;
  row: (id: string) => Record<string, any> | null;
  critical: (id: string) => boolean;
  start: (id: string) => string | null;
  finish: (id: string) => string | null;
  tf: (id: string) => string;
  tfCell: (id: string) => any;
  rc: (id: string) => string;
  zeroTf: (id: string) => boolean;
  headline: () => { dur: number; durH: number; finish: number; finishText: string };
  cpmHeadline: () => { dur: number; durH: number; finishText: string };
  dragMap: () => Map<string, { h: number; d: number }> | null;
  dragText: (id: string) => string | null;
  dragCal: string;
  project: Record<string, any>;
}

export interface SpiderImpactResult {
  before: number;
  after: number;
  delta: number;
  finishLabel: string;
  unit: 'wd';
  engine: 'spider';
}

const r1 = (x: number): number => Math.round(x * 10) / 10, r2 = (x: number): number => Math.round(x * 100) / 100;
const other = (u: 'h' | 'd'): 'h' | 'd' => (u === 'd' ? 'h' : 'd');
export const DRAG_CAL_LABEL: Record<string, string> = { activity: "the activity's own calendar", project: 'the project calendar', '24h': 'a 24 h day' };

export function spiderAgentView({ project, sd, fmt, unit = 'h', drag = null, dragCal = 'activity' }: SpiderAgentViewInput): SpiderAgentView {
  const { a, run } = sd, rsc = sd.kind === 'rsc' && !!run;
  const unitP: 'h' | 'd' = unit === 'd' ? 'd' : 'h';
  const row = (id: string): Record<string, any> | null => a.byCode.get(id) || null;
  const lev = (id: string): Record<string, any> | null => (run ? run.rows.get(id) || null : null);
  const critical = (id: string): boolean => (rsc ? !!(lev(id) && lev(id)!.rcCritical) : !!(row(id) && row(id)!.critical && !row(id)!.hammock));
  const both = (r: Record<string, any>, u1: 'h' | 'd' = unitP): string => { const t1 = spiderCell('tf', r, { unit: u1 }).text, t2 = spiderCell('tf', r, { unit: other(u1) }).text; return t1 + ' (' + t2 + ')'; };
  const getDrag = (): Map<string, { h: number; d: number }> | null => (typeof drag === 'function' ? drag() : drag);
  const sum = rsc ? run!.summary : a.project;
  const finishMs: number = rsc ? run!.finish : a.finish;
  const view: SpiderAgentView = {
    kind: rsc ? 'rsc' : 'cpm', rsc, label: rsc ? 'Spider RSC leveled' : 'Spider CPM', unit: unitP, run, a, fmt,
    critNote: rsc ? 'Spider RSC plan: resource-constrained float 0' : 'Spider CPM: total float 0 on the effective calendar',
    row, critical,
    start: (id: string) => { const lr = lev(id), cr = row(id); const r = lr || cr; return r ? fmt.date(rsc && lr ? lr.S : cr!.ES) : null; },
    finish: (id: string) => { const lr = lev(id), cr = row(id); const r = lr || cr; return r ? fmt.date(rsc && lr ? lr.F : cr!.EF) : null; },
    /** total float as the Gantt TF column states it, then the other unit: '8h (1d)' */
    tf: (id: string) => (row(id) ? both(row(id)!) : '—'),
    tfCell: (id: string) => (row(id) ? spiderCell('tf', row(id), { unit: unitP }) : null),
    /** resource-constrained float of the levelled plan (the RC FLT column), '—' without a plan */
    rc: (id: string) => { const r = row(id); if (!r || !run) return '—'; const o = { rc: run.rows }; return spiderCell('rcf', r, { ...o, unit: unitP }).text + ' (' + spiderCell('rcf', r, { ...o, unit: other(unitP) }).text + ')'; },
    zeroTf: (id: string) => { const r = row(id); return !!r && r.tfH != null && Math.abs(r.tfH) < 0.005; },
    headline: () => ({ dur: r1(sum.durPlanD), durH: r2(sum.durPlanH), finish: finishMs, finishText: fmt.dateLong(finishMs) }),
    cpmHeadline: () => ({ dur: r1(a.project.durPlanD), durH: r2(a.project.durPlanH), finishText: fmt.dateLong(a.finish) }),
    /** the drag the Gantt column shows: the CPM drag (any view without a plan), the RSC drag of the plan once computed; null when it is not there */
    dragMap: () => (rsc ? run!.drag || null : getDrag()),
    dragText: (id: string) => { const x = (rsc ? run!.drag : getDrag()); const r = row(id); if (!x || !r) return null; const o = { unit: unitP, drag: x }; return spiderCell('drag', r, o).text + ' (' + spiderCell('drag', r, { ...o, unit: other(unitP) }).text + ')'; },
    dragCal, project,
  };
  return view;
}

const ids = (list: readonly string[], n = 12): string => list.slice(0, n).join(', ') + (list.length > n ? ` (+${list.length - n} more)` : '');

export function answerSpiderQuery(q: Record<string, any>, view: SpiderAgentView, project: Record<string, any>, ctx: { group?: Array<Record<string, any>> | null } = {}): { text: string; chips?: unknown[] } | null {
  const acts: Array<Record<string, any>> = project.activities;
  const h = view.headline();
  const durLine = `${h.dur} wd (${h.durH} h of working time)`;
  if (q.type === 'when') {
    const c = q.chip;
    if (c.kind === 'activity') {
      const a = acts.find((x) => x.id === c.id);
      if (!a || !view.row(a.id)) return null;
      const s = view.start(a.id), f = view.finish(a.id);
      return { text: `${a.id} ${a.name} ${q.qtype === 'start' ? 'starts' : 'finishes'} on ${q.qtype === 'start' ? s : f} (${view.label}; start ${s}, finish ${f}).`, chips: q.chips };
    }
    const group = ctx.group || [];
    if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
    const rows = group.map((a) => {
      const cr = view.row(a.id);
      if (!cr) return null;
      const lr = view.rsc && view.run ? view.run.rows.get(a.id) : null;
      return { s: lr ? lr.S : cr.ES, f: lr ? lr.F : cr.EF };
    }).filter((x): x is { s: number; f: number } => Boolean(x));
    if (!rows.length) return null;
    return { text: `${c.label}: ${group.length} activities, ${view.fmt.date(Math.min(...rows.map((r) => r.s)))} → ${view.fmt.date(Math.max(...rows.map((r) => r.f)))} (${view.label}).`, chips: q.chips };
  }
  if (q.type === 'critical') {
    const crit = acts.filter((a) => view.critical(a.id));
    return { text: `${crit.length} critical activities (${view.critNote}). Project duration ${durLine}, finish ${h.finishText}.\nCritical: ${ids(crit.map((a) => a.id + ' ' + a.name))}` };
  }
  if (q.type === 'duration') return { text: `Project duration is ${durLine}, finishing ${h.finishText} on the ${view.label} schedule.` };
  if (q.type === 'zerofloat') {
    const zero = acts.filter((a) => view.zeroTf(a.id));
    return { text: `${zero.length} activities have zero total float (Spider CPM, on the effective calendar): ${ids(zero.map((a) => a.id))}.` };
  }
  if (q.type === 'float_of') {
    const c = q.chip;
    if (c.kind === 'activity') {
      const a = acts.find((x) => x.id === c.id);
      const r = a ? view.row(a.id) : null;
      if (!a || !r) return { text: `Activity ${c.id} not found.`, chips: q.chips };
      const crit = view.zeroTf(a.id);
      const rc = view.rsc ? ` Resource-constrained float on the levelled plan: ${view.rc(a.id)}.` : '';
      return { text: `${a.id} ${a.name}: total float is ${view.tf(a.id)}${crit ? ' — critical path' : ` (late start ${view.fmt.date(r.LS)})`}.${rc}`, chips: q.chips };
    }
    const group = ctx.group || [];
    if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
    const tfs = group.filter((a) => view.row(a.id) && view.row(a.id)!.tfH != null).map((a) => ({ id: a.id as string, name: a.name as string, h: view.row(a.id)!.tfH as number })).sort((x, y) => x.h - y.h);
    const rows = tfs.slice(0, 8).map((r) => `${r.id} ${r.name}: ${view.tf(r.id)}`).join('\n');
    return { text: `Total float for ${c.label} (${group.length} activities):\n${rows}${tfs.length > 8 ? `\n(+${tfs.length - 8} more)` : ''}`, chips: q.chips };
  }
  if (q.type === 'drag') {
    const m = view.dragMap();
    if (!m) {
      return view.rsc
        ? { text: 'RSC drag is not computed yet for this levelled plan: open Level ▾ and choose Compute RSC drag (one re-levelling per activity, it runs in the background). The Gantt drag column fills in when it is done.' }
        : { text: 'Drag is not available for this project.' };
    }
    const top = acts.map((a) => ({ a, x: m.get(a.id) })).filter((r): r is { a: Record<string, any>; x: { h: number; d: number } } => Boolean(r.x && r.x.h > 0)).sort((p, q2) => q2.x.h - p.x.h).slice(0, 5);
    if (!top.length) return { text: 'No activity carries positive drag right now.' };
    const rows = top.map((r) => `${r.a.id} ${r.a.name}: +${view.dragText(r.a.id)}`).join('\n');
    const how = view.rsc ? 'Spider RSC, removal and re-levelling' : `Spider CPM, drag counted in ${DRAG_CAL_LABEL[view.dragCal] || DRAG_CAL_LABEL.activity}`;
    return { text: `Highest removal-based drag (${how}):\n${rows}\nThe same values are in the Gantt drag column.` };
  }
  if (q.type === 'rc_duration') {
    if (view.run) {
      const rh = { dur: r1(view.run.summary.durPlanD), durH: r2(view.run.summary.durPlanH) };
      return { text: `Resource-constrained duration (Spider RSC): ${rh.dur} wd (${rh.durH} h of working time), finishing ${view.fmt.dateLong(view.run.finish)}. Spider CPM logic bound: ${view.cpmHeadline().dur} wd.` };
    }
    return { text: `No Spider RSC plan yet. The Spider CPM logic bound is ${view.cpmHeadline().dur} wd (${view.cpmHeadline().durH} h of working time). Open Level ▾ and choose Spider RSC to get the resource-constrained duration.` };
  }
  return null;
}

/** the catalog line of the model grounding: moments to the minute, floats with their unit, nothing in day-grid numbers */
export function spiderFacts(view: SpiderAgentView): { head: string; facts: (id: string) => string | null } {
  const h = view.headline();
  const head = `${view.label} finish ${h.finishText}; project duration ${h.dur} wd (${h.durH} h of working time). Moments are to the minute on each activity's effective calendar; floats are hours (and days of the activity's own mean working day).\n`;
  const facts = (id: string): string | null => {
    if (!view.row(id)) return null;
    const crit = view.critical(id) ? ' critical' : '';
    return view.rsc
      ? `start ${view.start(id)} finish ${view.finish(id)} (Spider RSC) · TF ${view.tf(id)} · RC float ${view.rc(id)}${crit}`
      : `ES ${view.start(id)} EF ${view.finish(id)} · TF ${view.tf(id)}${crit}`;
  };
  return { head, facts };
}

/** before / after of a proposal on the Spider engine, the shape AgentTab reads (before, after, delta, unit, finishLabel) */
export function spiderImpact({ before, after, fmt, finishMs }: { before: number; after: number; fmt: SpiderFmt; finishMs: number }): SpiderImpactResult {
  return { before: r1(before), after: r1(after), delta: r1(after - before), finishLabel: fmt.dateLong(finishMs), unit: 'wd', engine: 'spider' };
}
