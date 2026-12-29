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
import { requireAgentWasm, requireAgentWasmNullable, wasmAgentSpiderAnswers } from '../engine/agentWasmBridge.ts';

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

function toSpiderViewInput(view: SpiderAgentView, project: Record<string, any>, includeDrag = false) {
  const h = view.headline();
  const cpmH = view.cpmHeadline();
  const dragMap = includeDrag ? view.dragMap() : null;
  const acts: Array<Record<string, any>> = project.activities || [];
  const rows = acts.map((a) => {
    const r = view.row(a.id);
    if (!r) return null;
    const d = dragMap ? dragMap.get(a.id) : null;
    return {
      id: a.id,
      name: a.name || '',
      start_text: view.start(a.id) || '',
      finish_text: view.finish(a.id) || '',
      ls_text: r.LS != null ? view.fmt.date(r.LS) : '',
      tf_text: view.tf(a.id),
      rc_text: view.rc(a.id),
      tf_h: r.tfH ?? null,
      critical: view.critical(a.id),
      drag_h: d ? d.h : null,
      drag_text: d ? view.dragText(a.id) : null,
    };
  }).filter(Boolean);
  return {
    rsc: view.rsc,
    dur_plan_d: h.dur,
    dur_plan_h: h.durH,
    finish_text: h.finishText,
    cpm_dur_d: cpmH.dur,
    cpm_dur_h: cpmH.durH,
    has_run: Boolean(view.run),
    has_drag: Boolean(dragMap),
    drag_cal: view.dragCal || 'activity',
    rows,
  };
}

export function answerSpiderQuery(q: Record<string, any>, view: SpiderAgentView, project: Record<string, any>, ctx: { group?: Array<Record<string, any>> | null } = {}): { text: string; chips?: unknown[] } | null {
  if (q.type === 'when' && q.chip?.kind !== 'activity') {
    const group = ctx.group || [];
    if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
    const rows = group.map((a) => {
      const cr = view.row(a.id);
      if (!cr) return null;
      const lr = view.rsc && view.run ? view.run.rows.get(a.id) : null;
      return { s: lr ? lr.S : cr.ES, f: lr ? lr.F : cr.EF };
    }).filter((x): x is { s: number; f: number } => Boolean(x));
    if (!rows.length) return null;
    return { text: `${q.chip.label}: ${group.length} activities, ${view.fmt.date(Math.min(...rows.map((r) => r.s)))} → ${view.fmt.date(Math.max(...rows.map((r) => r.f)))} (${view.label}).`, chips: q.chips };
  }
  const qPayload = ctx.group ? { ...q, groupIds: ctx.group.map((a) => a.id) } : q;
  const text = requireAgentWasmNullable(
    'answerSpiderQuery',
    wasmAgentSpiderAnswers<string | null>({ fn: 'answer_spider_query', q: qPayload, view: toSpiderViewInput(view, project, q.type === 'drag') }),
    () => null,
  );
  if (text == null) return null;
  return q.chips ? { text, chips: q.chips } : { text };
}

export function spiderFacts(view: SpiderAgentView): { head: string; facts: (id: string) => string | null } {
  const input = toSpiderViewInput(view, view.project);
  const head = requireAgentWasm('spiderFactsHead', wasmAgentSpiderAnswers<string>({ fn: 'spider_facts_head', view: input }));
  const facts = (id: string): string | null =>
    requireAgentWasmNullable('spiderFactLine', wasmAgentSpiderAnswers<string | null>({ fn: 'spider_fact_line', view: input, id }), () => null);
  return { head, facts };
}

export function spiderImpact({ before, after, fmt, finishMs }: { before: number; after: number; fmt: SpiderFmt; finishMs: number }): SpiderImpactResult {
  return requireAgentWasm(
    'spiderImpact',
    wasmAgentSpiderAnswers<SpiderImpactResult>({ fn: 'spider_impact', before, after, finishLabel: fmt.dateLong(finishMs) }),
  );
}
