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
// RS-FLD.8: assignInput gathers the JSON-only facts (the assignment list of resModel.js, the Gantt rows q, the team props, the remaining duration);
// assignRows holds the rules and is the reference: engine-rs solvarium-fields assign.rs is the same rules, engineApi.fieldsAssign runs one or the other
// over a block of activities, every cell reads that batch.
import { readAssignments, extOf } from '../resModel.js';
import { spiderAnalysis } from '../../../analysis/parity/api.ts';
import { asgTree } from '../../../analysis/gantt/asgTree.ts';
import { engineApi } from '../../../engine/engineApi.js';

export interface AssignFieldInput {
  acts: any[];
}

const yn = (b: unknown): 'Yes' | 'No' => (b ? 'Yes' : 'No');
const ASG = ['Load', 'LoadMin', 'LoadPlan', 'Number', 'NumberMin', 'NumPlan', 'Variable', 'Prod', 'ProdCur'], TEAM = ['f_UseCalen', 'UnitPercent', 'Fixed', 'FixPercent'];
/** the codes of an assignment row's values, in order */
export const ASSIGN_CODES: string[] = [...ASG, ...TEAM];
const TEXT = new Set(['Variable', 'f_UseCalen', 'UnitPercent', 'Fixed']);
const NAME: Record<string, string> = { Load: 'Workload', LoadMin: 'Workload [Minimal]', LoadPlan: 'Workload [Scheduled]', Number: 'Quantity', NumberMin: 'Quantity [Minimal]', NumPlan: 'Quantity [Scheduled]', Variable: 'Variable workload and number',
  Prod: 'Productivity', ProdCur: 'Productivity [Current]', f_UseCalen: 'Use calendar', UnitPercent: 'Percent of volume [for teams]', Fixed: 'Fixed [for teams]', FixPercent: 'Fixed volume / Fixed volume percentage [for teams]' };

// the F51 team and the F104 team props of team `id` of activity `act`, as read
function teamFact(project: any, act: string, id: string): Record<string, any> {
  const t = ((((extOf(project, 'F51') || {}).teams || {})[act]) || {})[id] || {}, f = ((((extOf(project, 'F104') || {}).props || {}).team || {})[act + '|' + id]) || {};
  return { fixed: t.fixed, unitPercent: t.unitPercent, calendar: t.calendar, fixedMode: f.fixedMode, fixedValue: f.fixedValue };
}
function teamCell(t: Record<string, any>, code: string): any {
  const mode = t.fixedValue > 0 && ['units', 'percent', 'duration'].includes(t.fixedMode) ? t.fixedMode : null;
  if (code === 'Fixed') return yn(mode || t.fixed);
  if (code === 'UnitPercent') return mode === 'percent' ? 'Percent of volume' : t.unitPercent || 'Unit of volume';
  if (code === 'FixPercent') return mode === 'units' || mode === 'percent' ? +t.fixedValue : null;
  if (code === 'f_UseCalen') return t.calendar ? 'By code' : 'By default';
  return null;
}

/** the value of team field `code` on team `id` of activity `act` */
export function teamValue(project: any, act: string, id: string, code: string): any {
  return teamCell(teamFact(project, act, id), code);
}

/** the facts of activities `acts` (A = readAssignments(project)); qs[k] = the Gantt rows of acts[k] (default asgTree); h = { rem, hpdOf } adds Duration of teams total */
export function assignInput(project: any, A: any, acts: any[], h?: any, qs?: any[][] | null): AssignFieldInput {
  const mults: any[] = (project.spiderSource || {}).assignsResourcesMults || [];
  const an: any = h && project.spiderSource ? spiderAnalysis(project) : null, sp = an && an.ok && !an.stale ? an : null;
  return {
    acts: acts.map((a, k) => {
      const rows = (qs ? qs[k] : asgTree(project, a.id, A)).map((q: any) => {
        const r: any = { key: q.key, kind: q.kind, code: q.code, number: q.number, prod: q.prod };
        if (q.kind === 'crew') { const s = mults.find(x => String(x.OperCode) === a.id && String(x.Code) === q.code) || {}; r.src = { NumberMin: s.NumberMin, LoadMin: s.LoadMin }; }
        if (q.kind === 'team') r.team = teamFact(project, a.id, q.code);
        return r;
      });
      const o: any = {
        id: a.id, status: a.status, factFin: a.spider ? a.spider.factFin : undefined, rows,
        list: (A.byAct.get(a.id) || []).map((x: any) => ({ kind: x.kind, code: x.code, number: x.number, load: x.load, numberMin: x.numberMin, loadMin: x.loadMin, variable: x.variable, prod: x.prod,
          members: x.members ? x.members.map((m: any) => ({ kind: m.kind, code: m.code, load: m.load })) : null })),
      };
      if (h) {
        const row = sp ? sp.byCode.get(a.id) : null, t = row && row.i >= 0 ? sp.net.tasks[row.i] : null;
        o.td = t ? { sp: true, dur: t.dur, unit: sp.unit, hpd: (sp.net.calMeta[t.plainCal || t.cal] || {}).hoursPerDay } : { sp: false, rem: h.rem(a), hpd: h.hpdOf(project, a) };
      }
      return o;
    }),
  };
}

/** per activity of the input: [TeamDur, TeamDurD, the ASSIGN_CODES values of each row]. Duration of teams total [Remaining] in hours: every export has one
 *  team per activity and writes TeamDur = DurPlan, blank where DurPlan is 0 or blank (ASSUMED: several teams add up, help "the total working time of all the
 *  teams"). A Spider project: the remaining duration of the Spider network (spiderAnalysis, the DurPlan Spider schedules with); else, or when the day grid
 *  was edited past the source, the day-grid remaining days x hours per day. Days = hours / the mean working day of the activity's OWN calendar, not the
 *  effective one (an export with a 7 h resource on an 8 h activity calendar writes 2 d for 16 h). */
export function assignRows(inp: AssignFieldInput): any[] {
  return inp.acts.map((x: any) => {
    const list: any[] = x.list, left = x.status !== 'Complete' && !x.factFin; // a Spider activity keeps its progress in a.spider
    const cell = (q: any, code: string): any => {
      if (q.kind === 'team') return TEAM.includes(code) ? teamCell(q.team, code) : null;
      if (q.kind === 'crew') {
        const c = list.find(y => y.kind === 'crew' && y.code === q.code); if (!c) return null;
        const src = q.src, n = (k: string) => (src[k] != null && src[k] !== '' ? +src[k] : null);
        return ({ Number: c.number, NumPlan: left ? c.number : null, NumberMin: n('NumberMin'), Load: c.load, LoadMin: n('LoadMin'), Variable: yn(c.variable) } as Record<string, any>)[code] ?? null;
      }
      const rest = q.key.slice(x.id.length + 1), parent = q.kind === 'res' ? rest.slice(0, rest.length - q.code.length - 2) : '';
      if (q.kind === 'pool') { // a skill pool of a crew, or a skill assigned straight to the activity
        const m = list.flatMap(y => y.members || []).find((m: any) => m.kind === 'P' && m.code === q.code);
        return ({ Number: q.number, Load: m ? m.load : 100 } as Record<string, any>)[code] ?? null;
      }
      const own = list.find(y => !y.members && y.code === q.code), crew = /^c:/.test(parent) ? list.find(y => y.kind === 'crew' && 'c:' + y.code + '/' === parent) : null;
      const m = crew && crew.members.find((y: any) => y.kind === 'R' && y.code === q.code), load = m ? m.load : own ? own.load : 100, prod = q.prod != null ? q.prod : own && own.prod > 0 ? own.prod : null;
      return ({ Number: q.number, NumberMin: own ? own.numberMin : null, NumPlan: left ? q.number : null, Load: load, LoadMin: own ? own.loadMin : null,
        LoadPlan: load * (crew ? crew.load : 100) / 100, Variable: yn(own ? own.variable : crew && crew.variable), Prod: prod, ProdCur: prod } as Record<string, any>)[code] ?? null;
    };
    const t = x.td, th = !t ? 0 : t.sp ? t.dur * t.unit / 3600000 : t.rem * t.hpd, d = t && t.sp ? t.hpd || 8 : t && t.hpd;
    return [th > 0 ? th : null, th > 0 ? th / d : null, x.rows.map((q: any) => ASSIGN_CODES.map(c => cell(q, c)))];
  });
}

/** the value of assignment field `code` on Gantt assignment row q of activity a; A = readAssignments(project) */
export function asgValue(project: any, A: any, a: any, q: any, code: string): any {
  return assignRows(assignInput(project, A, [a], null, [[q]]))[0][2][0][ASSIGN_CODES.indexOf(code)];
}

// Duration of teams total in blocks of activities, each block one engineApi call (as attrs.js); the assignment rows of an activity in one call when the
// first of its cells is read (its Gantt rows, asgTree, exist only once the activity is expanded)
const BLOCK = 64, batch = new WeakMap<object, any>(); // per project: activity -> its values for one assignment model A and helpers
function slot(project: any, A: any, h: any): any {
  let hit = batch.get(project);
  if (!hit || hit.A !== A || hit.h !== h) batch.set(project, hit = { A, h, td: new WeakMap(), asg: new WeakMap() });
  return hit;
}
function teamDur(project: any, A: any, h: any, a: any): any {
  const hit = slot(project, A, h); const r = hit.td.get(a); if (r) return r;
  const acts: any[] = project.activities || [], i = acts.indexOf(a);
  if (i < 0) return assignRows(assignInput(project, A, [a], h, [[]]))[0]; // an activity outside the project: on its own
  const from = i - (i % BLOCK), block = acts.slice(from, from + BLOCK), rows = engineApi.fieldsAssign(assignInput(project, A, block, h, block.map(() => [])), assignRows);
  block.forEach((y, k) => hit.td.set(y, rows[k]));
  return rows[i - from];
}
// the batch value when q is one of the activity's own Gantt rows, else q on its own
function asgCell(project: any, A: any, h: any, a: any, q: any, code: string): any {
  const hit = slot(project, A, h); let e = hit.asg.get(a);
  if (!e) { const qs = asgTree(project, a.id, A); hit.asg.set(a, e = { qs, rows: engineApi.fieldsAssign(assignInput(project, A, [a], null, [qs]), assignRows)[0][2] }); }
  const k = e.qs.findIndex((y: any) => y.key === q.key), c = k >= 0 ? e.qs[k] : null;
  return c && c.kind === q.kind && c.code === q.code && Object.is(c.number, q.number) && Object.is(c.prod, q.prod) ? e.rows[k][ASSIGN_CODES.indexOf(code)] : asgValue(project, A, a, q, code);
}

/** the catalog fields (tableEngine.js catalog('activities')): blank on the activity row, asg(a, q) on an assignment row; helpers = { rem, hpdOf } of tableEngine */
export function fields(project: any, _ctx: any, F: any, helpers: any): any[] {
  let A: any = null; const model = () => A || (A = readAssignments(project));
  return ASSIGN_CODES.map(code => F('asg.' + code, NAME[code], code, 'other', TEXT.has(code) ? 'text' : 'number', { w: 64, get: () => null, asg: (a: any, q: any) => asgCell(project, model(), helpers, a, q, code) }))
    .concat(([['TeamDur', 'Duration of teams total, hours', 0], ['TeamDurD', 'Duration of teams total, days', 1]] as Array<[string, string, number]>).map(([code, name, k]) =>
      F('asg.' + code, name, code, 'primary', 'number', { w: 64, get: (a: any) => teamDur(project, model(), helpers, a)[k] })));
}
