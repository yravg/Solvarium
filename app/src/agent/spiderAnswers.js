// What the chat agent says on a project that runs on the Spider minute engine. The agent must answer from the SAME numbers the Gantt shows
// (state/ganttView.js reads spiderAnalysis(project) rows and runSpiderLevel rows through analysis/gantt/spiderCols.js spiderCell and the header's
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
import { spiderCell, fmtFloatValue } from '../analysis/gantt/spiderCols.js';

const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const other = (u) => (u === 'd' ? 'h' : 'd');
export const DRAG_CAL_LABEL = { activity: "the activity's own calendar", project: 'the project calendar', '24h': 'a 24 h day' };

export function spiderAgentView({ project, sd, fmt, unit = 'h', drag = null, dragCal = 'activity' }) {
  const { a, run } = sd, rsc = sd.kind === 'rsc' && !!run;
  const unitP = unit === 'd' ? 'd' : 'h';
  const row = (id) => a.byCode.get(id) || null, lev = (id) => (run ? run.rows.get(id) || null : null);
  const critical = (id) => (rsc ? !!(lev(id) && lev(id).rcCritical) : !!(row(id) && row(id).critical && !row(id).hammock));
  const both = (r, u1 = unitP) => { const t1 = spiderCell('tf', r, { unit: u1 }).text, t2 = spiderCell('tf', r, { unit: other(u1) }).text; return t1 + ' (' + t2 + ')'; };
  const getDrag = () => (typeof drag === 'function' ? drag() : drag);
  const sum = rsc ? run.summary : a.project;
  const finishMs = rsc ? run.finish : a.finish;
  const view = {
    kind: rsc ? 'rsc' : 'cpm', rsc, label: rsc ? 'Spider RSC leveled' : 'Spider CPM', unit: unitP, run, a, fmt,
    critNote: rsc ? 'Spider RSC plan: resource-constrained float 0' : 'Spider CPM: total float 0 on the effective calendar',
    row, critical,
    start: (id) => { const r = lev(id) || row(id); return r ? fmt.date(rsc && lev(id) ? lev(id).S : row(id).ES) : null; },
    finish: (id) => { const r = lev(id) || row(id); return r ? fmt.date(rsc && lev(id) ? lev(id).F : row(id).EF) : null; },
    /** total float as the Gantt TF column states it, then the other unit: '8h (1d)' */
    tf: (id) => (row(id) ? both(row(id)) : '—'),
    tfCell: (id) => (row(id) ? spiderCell('tf', row(id), { unit: unitP }) : null),
    /** resource-constrained float of the levelled plan (the RC FLT column), '—' without a plan */
    rc: (id) => { const r = row(id); if (!r || !run) return '—'; const o = { rc: run.rows }; return spiderCell('rcf', r, { ...o, unit: unitP }).text + ' (' + spiderCell('rcf', r, { ...o, unit: other(unitP) }).text + ')'; },
    zeroTf: (id) => { const r = row(id); return !!r && r.tfH != null && Math.abs(r.tfH) < 0.005; },
    headline: () => ({ dur: r1(sum.durPlanD), durH: r2(sum.durPlanH), finish: finishMs, finishText: fmt.dateLong(finishMs) }),
    cpmHeadline: () => ({ dur: r1(a.project.durPlanD), durH: r2(a.project.durPlanH), finishText: fmt.dateLong(a.finish) }),
    /** the drag the Gantt column shows: the CPM drag (any view without a plan), the RSC drag of the plan once computed; null when it is not there */
    dragMap: () => (rsc ? run.drag || null : getDrag()),
    dragText: (id) => { const x = (rsc ? run.drag : getDrag()); const r = row(id); if (!x || !r) return null; const o = { unit: unitP, drag: x }; return spiderCell('drag', r, o).text + ' (' + spiderCell('drag', r, { ...o, unit: other(unitP) }).text + ')'; },
    dragCal, project,
  };
  return view;
}

const ids = (list, n = 12) => list.slice(0, n).join(', ') + (list.length > n ? ` (+${list.length - n} more)` : '');

export function answerSpiderQuery(q, view, project, ctx = {}) {
  const acts = project.activities;
  const h = view.headline();
  const durLine = `${h.dur} wd (${h.durH} h of working time)`;
  if (q.type === 'when') {
    const c = q.chip;
    if (c.kind === 'activity') {
      const a = acts.find(x => x.id === c.id);
      if (!a || !view.row(a.id)) return null;
      const s = view.start(a.id), f = view.finish(a.id);
      return { text: `${a.id} ${a.name} ${q.qtype === 'start' ? 'starts' : 'finishes'} on ${q.qtype === 'start' ? s : f} (${view.label}; start ${s}, finish ${f}).`, chips: q.chips };
    }
    const group = ctx.group || [];
    if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
    const rows = group.map(a => view.row(a.id) && { s: view.rsc && view.run.rows.get(a.id) ? view.run.rows.get(a.id).S : view.row(a.id).ES, f: view.rsc && view.run.rows.get(a.id) ? view.run.rows.get(a.id).F : view.row(a.id).EF }).filter(Boolean);
    if (!rows.length) return null;
    return { text: `${c.label}: ${group.length} activities, ${view.fmt.date(Math.min(...rows.map(r => r.s)))} → ${view.fmt.date(Math.max(...rows.map(r => r.f)))} (${view.label}).`, chips: q.chips };
  }
  if (q.type === 'critical') {
    const crit = acts.filter(a => view.critical(a.id));
    return { text: `${crit.length} critical activities (${view.critNote}). Project duration ${durLine}, finish ${h.finishText}.\nCritical: ${ids(crit.map(a => a.id + ' ' + a.name))}` };
  }
  if (q.type === 'duration') return { text: `Project duration is ${durLine}, finishing ${h.finishText} on the ${view.label} schedule.` };
  if (q.type === 'zerofloat') {
    const zero = acts.filter(a => view.zeroTf(a.id));
    return { text: `${zero.length} activities have zero total float (Spider CPM, on the effective calendar): ${ids(zero.map(a => a.id))}.` };
  }
  if (q.type === 'float_of') {
    const c = q.chip;
    if (c.kind === 'activity') {
      const a = acts.find(x => x.id === c.id);
      if (!a || !view.row(a.id)) return { text: `Activity ${c.id} not found.`, chips: q.chips };
      const r = view.row(a.id);
      const crit = view.zeroTf(a.id);
      const rc = view.rsc ? ` Resource-constrained float on the levelled plan: ${view.rc(a.id)}.` : '';
      return { text: `${a.id} ${a.name}: total float is ${view.tf(a.id)}${crit ? ' — critical path' : ` (late start ${view.fmt.date(r.LS)})`}.${rc}`, chips: q.chips };
    }
    const group = ctx.group || [];
    if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
    const tfs = group.filter(a => view.row(a.id) && view.row(a.id).tfH != null).map(a => ({ id: a.id, name: a.name, h: view.row(a.id).tfH })).sort((x, y) => x.h - y.h);
    const rows = tfs.slice(0, 8).map(r => `${r.id} ${r.name}: ${view.tf(r.id)}`).join('\n');
    return { text: `Total float for ${c.label} (${group.length} activities):\n${rows}${tfs.length > 8 ? `\n(+${tfs.length - 8} more)` : ''}`, chips: q.chips };
  }
  if (q.type === 'drag') {
    const m = view.dragMap();
    if (!m) {
      return view.rsc
        ? { text: 'RSC drag is not computed yet for this levelled plan: open Level ▾ and choose Compute RSC drag (one re-levelling per activity, it runs in the background). The Gantt drag column fills in when it is done.' }
        : { text: 'Drag is not available for this project.' };
    }
    const top = acts.map(a => ({ a, x: m.get(a.id) })).filter(r => r.x && r.x.h > 0).sort((p, q2) => q2.x.h - p.x.h).slice(0, 5);
    if (!top.length) return { text: 'No activity carries positive drag right now.' };
    const rows = top.map(r => `${r.a.id} ${r.a.name}: +${view.dragText(r.a.id)}`).join('\n');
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
export function spiderFacts(view) {
  const h = view.headline();
  const head = `${view.label} finish ${h.finishText}; project duration ${h.dur} wd (${h.durH} h of working time). Moments are to the minute on each activity's effective calendar; floats are hours (and days of the activity's own mean working day).\n`;
  const facts = (id) => {
    if (!view.row(id)) return null;
    const crit = view.critical(id) ? ' critical' : '';
    return view.rsc
      ? `start ${view.start(id)} finish ${view.finish(id)} (Spider RSC) · TF ${view.tf(id)} · RC float ${view.rc(id)}${crit}`
      : `ES ${view.start(id)} EF ${view.finish(id)} · TF ${view.tf(id)}${crit}`;
  };
  return { head, facts };
}

/** before / after of a proposal on the Spider engine, the shape AgentTab reads (before, after, delta, unit, finishLabel) */
export function spiderImpact({ before, after, fmt, finishMs }) {
  return { before: r1(before), after: r1(after), delta: r1(after - before), finishLabel: fmt.dateLong(finishMs), unit: 'wd', engine: 'spider' };
}
