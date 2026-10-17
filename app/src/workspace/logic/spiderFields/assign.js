// RS-FLD.2: Spider's Resource assignments fields and the team fields of Select fields (help idh_operganttcolumns, idh_tabass, idh_dlgassteamprop). Pure.
// Spider writes none of them on the activity row (no activities table of the owner's exports carries one; the Quantity of an activity row would be its
// maximum number of teams, never set there), so the activity cell is blank and the value lives on the assignment rows of the Activity Gantt
// (analysis/gantt/asgTree.js rows q): `asg(a, q)`; Duration of teams total (TeamDur / TeamDurD) is the one activity-row field (teamDurH).
// Read from the assignment model (resModel.js readAssignments: the Spider source, else the day-grid demands and F11), crews and pools from their
// members, teams from F51 / F104. Rules read from the exports' assigns / assignsResourcesMults /
// assignsResourcesSkills / teams tables:
//   resource row: Number, NumberMin, Load, LoadMin, Variable, Prod as assigned; NumPlan = Number while the activity has work left (blank once finished);
//     LoadPlan = Load x the crew's Load / 100 (help: the product of the resource and multiresource workloads); ProdCur = Prod.
//   crew row: Number, NumPlan, Load, LoadMin, Variable; pool row: Number and Load only; team row: Fixed, UnitPercent, FixPercent, Use calendar.
// ASSUMED: ProdCur = Prod (SchedMate has no productivity periods; Spider writes ProdCur only once costs are calculated, then on every
// assignment with a Prod, equal to it); NumPlan of a Variable assignment = Number
// (the exports hold 4 variable rows, all unlevelled); FixPercent = the F104 fixed volume or percentage (no export has a fixed team); Use calendar
// 'By code' when the F51 team has a calendar, else 'By default'. Not computed: AssIndex (Spider's internal index, no rule in the exports).
import { readAssignments, extOf } from '../resModel.js';
import { spiderAnalysis } from '../../../analysis/parity/api.js';

const yn = (b) => (b ? 'Yes' : 'No');
const ASG = ['Load', 'LoadMin', 'LoadPlan', 'Number', 'NumberMin', 'NumPlan', 'Variable', 'Prod', 'ProdCur'], TEAM = ['f_UseCalen', 'UnitPercent', 'Fixed', 'FixPercent'];
const TEXT = new Set(['Variable', 'f_UseCalen', 'UnitPercent', 'Fixed']);
const NAME = { Load: 'Workload', LoadMin: 'Workload [Minimal]', LoadPlan: 'Workload [Scheduled]', Number: 'Quantity', NumberMin: 'Quantity [Minimal]', NumPlan: 'Quantity [Scheduled]', Variable: 'Variable workload and number',
  Prod: 'Productivity', ProdCur: 'Productivity [Current]', f_UseCalen: 'Use calendar', UnitPercent: 'Percent of volume [for teams]', Fixed: 'Fixed [for teams]', FixPercent: 'Fixed volume / Fixed volume percentage [for teams]' };

/** the value of team field `code` on team `id` of activity `act` */
export function teamValue(project, act, id, code) {
  const t = ((((extOf(project, 'F51') || {}).teams || {})[act]) || {})[id] || {}, f = ((((extOf(project, 'F104') || {}).props || {}).team || {})[act + '|' + id]) || {};
  const mode = f.fixedValue > 0 && ['units', 'percent', 'duration'].includes(f.fixedMode) ? f.fixedMode : null;
  if (code === 'Fixed') return yn(mode || t.fixed);
  if (code === 'UnitPercent') return mode === 'percent' ? 'Percent of volume' : t.unitPercent || 'Unit of volume';
  if (code === 'FixPercent') return mode === 'units' || mode === 'percent' ? +f.fixedValue : null;
  if (code === 'f_UseCalen') return t.calendar ? 'By code' : 'By default';
  return null;
}

/** the value of assignment field `code` on Gantt assignment row q of activity a; A = readAssignments(project) */
export function asgValue(project, A, a, q, code) {
  if (q.kind === 'team') return TEAM.includes(code) ? teamValue(project, a.id, q.code, code) : null;
  const list = A.byAct.get(a.id) || [], left = a.status !== 'Complete' && !(a.spider && a.spider.factFin); // a Spider activity keeps its progress in a.spider
  if (q.kind === 'crew') {
    const c = list.find(x => x.kind === 'crew' && x.code === q.code); if (!c) return null;
    const src = ((project.spiderSource || {}).assignsResourcesMults || []).find(r => String(r.OperCode) === a.id && String(r.Code) === q.code) || {};
    const n = (k) => (src[k] != null && src[k] !== '' ? +src[k] : null);
    return { Number: c.number, NumPlan: left ? c.number : null, NumberMin: n('NumberMin'), Load: c.load, LoadMin: n('LoadMin'), Variable: yn(c.variable) }[code] ?? null;
  }
  const rest = q.key.slice(a.id.length + 1), parent = q.kind === 'res' ? rest.slice(0, rest.length - q.code.length - 2) : '';
  if (q.kind === 'pool') { // a skill pool of a crew, or a skill assigned straight to the activity
    const m = list.flatMap(x => x.members || []).find(m => m.kind === 'P' && m.code === q.code);
    return { Number: q.number, Load: m ? m.load : 100 }[code] ?? null;
  }
  const own = list.find(x => !x.members && x.code === q.code), crew = /^c:/.test(parent) ? list.find(x => x.kind === 'crew' && 'c:' + x.code + '/' === parent) : null;
  const m = crew && crew.members.find(x => x.kind === 'R' && x.code === q.code), load = m ? m.load : own ? own.load : 100, prod = q.prod != null ? q.prod : own && own.prod > 0 ? own.prod : null;
  return { Number: q.number, NumberMin: own ? own.numberMin : null, NumPlan: left ? q.number : null, Load: load, LoadMin: own ? own.loadMin : null,
    LoadPlan: load * (crew ? crew.load : 100) / 100, Variable: yn(own ? own.variable : crew && crew.variable), Prod: prod, ProdCur: prod }[code] ?? null;
}

/** Duration of teams total [Remaining] of activity a in hours: every export has one team per activity and writes TeamDur = DurPlan, blank where DurPlan is
 *  0 or blank (ASSUMED: several teams add up, help "the total working time of all the teams"). A Spider project: the remaining duration of the Spider network
 *  (spiderAnalysis, the DurPlan Spider schedules with); else, or when the day grid was edited past the source, the day-grid remaining days x hours per day.
 *  Days = hours / the mean working day of the activity's OWN calendar, not the effective one (an export with a 7 h resource on an 8 h activity calendar writes 2 d for 16 h). */
export function teamDurH(project, a, { rem, hpdOf }) {
  const an = project.spiderSource ? spiderAnalysis(project) : null, row = an && an.ok && !an.stale ? an.byCode.get(a.id) : null, i = row ? row.i : -1;
  const h = i >= 0 ? an.net.tasks[i].dur * an.unit / 3600000 : rem(a) * hpdOf(project, a), d = i >= 0 ? (an.net.calMeta[an.net.tasks[i].plainCal || an.net.tasks[i].cal] || {}).hoursPerDay || 8 : hpdOf(project, a);
  return h > 0 ? { h, d: h / d } : null;
}

/** the catalog fields (tableEngine.js catalog('activities')): blank on the activity row, asg(a, q) on an assignment row; helpers = { rem, hpdOf } of tableEngine */
export function fields(project, ctx, F, helpers) {
  let A = null; const model = () => A || (A = readAssignments(project));
  return [...ASG, ...TEAM].map(code => F('asg.' + code, NAME[code], code, 'other', TEXT.has(code) ? 'text' : 'number', { w: 64, get: () => null, asg: (a, q) => asgValue(project, model(), a, q, code) }))
    .concat([['TeamDur', 'Duration of teams total, hours', 'h'], ['TeamDurD', 'Duration of teams total, days', 'd']].map(([code, name, k]) =>
      F('asg.' + code, name, code, 'primary', 'number', { w: 64, get: (a) => { const t = teamDurH(project, a, helpers); return t ? t[k] : null; } })));
}
