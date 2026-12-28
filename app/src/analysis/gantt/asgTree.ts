// The assignment rows under an activity of the Activity Gantt (owner ask, SDPM Layout's Activity window): crew -> its resources, skill pool -> the
// member it picked, then the resources assigned straight to the activity. Pure and read-only: it reads project.spiderSource (or the day grid demands) through
// workspace/logic/resModel.js readAssignments and changes nothing.
//
//   asgTree(project, actId, A?)   -> [{ key, lvl 1 | 2, kind 'crew' | 'pool' | 'res', code, name, number, cost, start, fin, prod, unit, tint 'crew' | 'pool' }]
//   asgExpenses(rows)             -> the activity's Expenses: the sum of its first-level rows (a crew row already holds its members)
//   asgVolume(project, actId)     -> { vol, unit } the remaining volume cell (VolPlan of the Spider file, else the F11 volume), vol null when none
//   isAsgOpen(gs, id)             -> is the activity expanded (gs.asgRows = expand all, gs.asgShut = the exceptions; else gs.asgOpen)
//
// Where the file's figures are kept (io/spider.js KEEP_COLS: assigns Start / Fin / CostTotal / Prod, crew and skill CostTotal) they are shown as Spider
// shows them; an older saved version or a day-grid project falls back to hours x rate of resModel. In Spider the `assigns` table lists the members of a
// crew and the member a pool picked as plain resource rows too: they are matched to the crew / pool first (units used up per resource), what is left is a
// resource of its own. ASSUMED: a pool picks the first of its members that has units left in `assigns`, else the member the levelling model resolves.
import { readAssignments, srcOf, num, str, volumeOf } from '../../workspace/logic/resModel.js';
import { readSkills, readTeams } from '../../workspace/logic/crews.js';
import { parseSpiderDate } from '../../io/spider.js';

export type AsgTreeKind = 'crew' | 'pool' | 'res' | 'team';
export type AsgTreeTint = 'crew' | 'pool';

export interface AsgTreeRow {
  key: string;
  lvl: 1 | 2;
  kind: AsgTreeKind;
  code: string;
  name: string;
  color?: string | null;
  number: number;
  cost: number;
  start: number | null;
  fin: number | null;
  prod: number | null;
  unit: string;
  tint: AsgTreeTint;
}

export interface AsgOpenSettings {
  asgRows?: boolean;
  asgShut?: Record<string, boolean>;
  asgOpen?: Record<string, boolean>;
}

export interface AsgVolumeResult {
  vol: number | null;
  unit: string;
}

interface AssignmentMember {
  kind?: string;
  code: string;
  units: number;
  cost: number;
  res?: string | null;
}

interface AssignmentRecord {
  code: string;
  name: string;
  kind?: string;
  number: number;
  cost: number;
  unit?: string;
  team?: string;
  members?: AssignmentMember[];
}

interface AssignmentsBundle {
  byAct: Map<string, AssignmentRecord[]>;
  res: Map<string, { name?: string }>;
}

interface FileAssignStats {
  start: number | null;
  fin: number | null;
  cost: number | null;
  prod: number | null;
}

const has = (v: unknown): boolean => v !== undefined && v !== null && v !== '';
const msOf = (s: unknown): number | null => { const d = parseSpiderDate(s); return d ? d.getTime() : null; };
const EPS = 1e-9;
const lo = (a: number | null, b: number | null): number | null => (a == null ? b : b == null ? a : Math.min(a, b));
const hi = (a: number | null, b: number | null): number | null => (a == null ? b : b == null ? a : Math.max(a, b));

export function isAsgOpen(gs: AsgOpenSettings, id: string): boolean {
  return gs.asgRows ? !(gs.asgShut || {})[id] : !!(gs.asgOpen || {})[id];
}

export function asgTree(project: unknown, actId: string, A?: AssignmentsBundle | null): AsgTreeRow[] {
  const bundle: AssignmentsBundle = A || (readAssignments(project) as AssignmentsBundle);
  const list = bundle.byAct.get(actId) || [], src = srcOf(project) as Record<string, Array<Record<string, unknown>>> | null;
  if (!list.length) return [];
  const unit = list[0].unit || '';
  const mine = (t: string): Array<Record<string, unknown>> => ((src && src[t]) || []).filter(r => str(r.OperCode) === actId);
  const file = new Map<string, FileAssignStats>(); // resource -> { start, fin, cost, prod } of its `assigns` row(s)
  for (const r of mine('assigns')) {
    const k: string = str(r.ResCode), f = file.get(k) || { start: null, fin: null, cost: null, prod: null };
    f.start = lo(f.start, msOf(r.Start)); f.fin = hi(f.fin, msOf(r.Fin));
    if (has(r.CostTotal)) f.cost = (f.cost || 0) + num(r.CostTotal);
    if (has(r.Prod) && num(r.Prod) > 0) f.prod = num(r.Prod);
    file.set(k, f);
  }
  const costOf = (rows: Array<Record<string, unknown>>, key: string, computed: number): number => {
    const r = rows.find(x => str(x.Code) === key && has(x.CostTotal));
    return r ? num(r.CostTotal) : computed;
  };
  const crewFile = mine('assignsResourcesMults'), poolFile = mine('assignsResourcesSkills');
  const left = new Map<string, number>(); // resource -> units not yet matched to a crew or a pool
  for (const r of list) if (!r.members) left.set(r.code, (left.get(r.code) || 0) + r.number);
  const take = (code: string, n: number): void => { const have = left.get(code) || 0; if (have > EPS) left.set(code, Math.max(0, have - n)); };
  const skills = new Map<string, { code: string; name?: string; resolves?: string[] }>(
    (readSkills(project) as Array<{ code: string; name?: string; resolves?: string[] }>).map(s => [s.code, s]),
  );
  const nameOf = (code: string): string => (bundle.res.get(code) || {}).name || code;
  const leaf = (parent: string, code: string, number: number, computed: number, whole = true): AsgTreeRow => {
    const f = (whole && file.get(code)) || ({} as Partial<FileAssignStats>);
    return { key: actId + '|' + parent + 'r:' + code, lvl: parent ? 2 : 1, kind: 'res', code, name: nameOf(code), number, cost: f.cost != null ? f.cost : computed, start: f.start ?? null, fin: f.fin ?? null, prod: f.prod ?? null, unit, tint: 'crew' };
  };
  const rows: AsgTreeRow[] = [], pools: Array<{ m: AssignmentMember; r: AssignmentRecord }> = [];
  for (const r of list) {
    if (!r.members) continue;
    const kids: AsgTreeRow[] = [];
    for (const m of r.members) {
      if (m.kind === 'P') { pools.push({ m, r }); continue; }
      take(m.code, m.units);
      kids.push(leaf('c:' + r.code + '/', m.code, m.units, m.cost));
    }
    if (r.kind === 'skill') continue; // a skill assigned straight to the activity is a pool row only
    rows.push({ key: actId + '|c:' + r.code, lvl: 1, kind: 'crew', code: r.code, name: r.name, number: r.number, cost: costOf(crewFile, r.code, r.cost), start: kids.reduce<number | null>((m, k) => lo(m, k.start), null), fin: kids.reduce<number | null>((m, k) => hi(m, k.fin), null), prod: null, unit, tint: 'crew' }, ...kids);
  }
  for (const { m, r } of pools) {
    const sk = skills.get(m.code) || { code: m.code }, pick = (sk.resolves || []).find(c => (left.get(c) || 0) > EPS) || m.res || null, f = (pick && file.get(pick)) || ({} as Partial<FileAssignStats>);
    if (pick) take(pick, m.units);
    rows.push({ key: actId + '|p:' + m.code, lvl: 1, kind: 'pool', code: m.code, name: sk.name || (r.kind === 'skill' ? r.name : m.code), number: m.units, cost: costOf(poolFile, m.code, pick ? (f.cost != null ? f.cost : m.cost) : 0), start: f.start ?? null, fin: f.fin ?? null, prod: null, unit, tint: 'pool' });
    if (pick) rows.push(leaf('p:' + m.code + '/', pick, m.units, m.cost));
  }
  // F51 teams (help 298): the resources labelled with a team go under a team row (kind 'team', key act|t:team), the others stay first-level rows
  const tms = new Map<string, { id: string; name: string; color?: string | null }>(
    (readTeams(project, actId) as Array<{ id: string; name: string; color?: string | null }>).map(t => [t.id, t]),
  );
  const teamName = new Map([...tms].map(([id, t]) => [id, t.name]));
  const teams = new Map<string, { tail: AsgTreeRow[] }>();
  for (const r of list) {
    if (r.members) continue;
    const n = left.get(r.code) || 0;
    if (!(n > EPS)) continue;
    left.set(r.code, 0);
    if (r.team && teamName.has(r.team)) {
      let g = teams.get(r.team);
      if (!g) { g = { tail: [] }; teams.set(r.team, g); }
      g.tail.push(leaf('t:' + r.team + '/', r.code, n, r.cost * (n / r.number), n >= r.number - EPS));
    } else rows.push(leaf('', r.code, n, r.cost * (n / r.number), n >= r.number - EPS));
  }
  for (const [id, g] of teams) rows.push({ key: actId + '|t:' + id, lvl: 1, kind: 'team', code: id, name: teamName.get(id)!, color: tms.get(id)!.color || null, number: g.tail.length, cost: g.tail.reduce((s, k) => s + (k.cost || 0), 0), start: g.tail.reduce<number | null>((m, k) => lo(m, k.start), null), fin: g.tail.reduce<number | null>((m, k) => hi(m, k.fin), null), prod: null, unit, tint: 'crew' }, ...g.tail);
  return rows;
}

export const asgExpenses = (rows: Array<{ lvl: number; cost?: number }>): number =>
  rows.reduce((s, r) => s + (r.lvl === 1 ? r.cost || 0 : 0), 0);

export function asgVolume(project: unknown, actId: string): AsgVolumeResult {
  const src = srcOf(project) as { activities?: Array<Record<string, unknown>> } | null;
  const row = src && (src.activities || []).find(r => str(r.Code) === actId);
  if (row) return has(row.VolPlan) && str(row.DPH) !== 'Milestone' ? { vol: num(row.VolPlan), unit: str(row.Unit) } : { vol: null, unit: str(row.Unit) };
  const v = volumeOf(project, actId) as { vol: number | null; unit: string } | null;
  return v ? { vol: v.vol, unit: v.unit } : { vol: null, unit: '' };
}

/** "2 795 219.12" the way Spider writes a sum: digit groups, two decimals */
export const fmtAmount = (n: number | null | undefined, locale?: string): string =>
  n == null || !Number.isFinite(n) ? '' : n.toLocaleString(locale || 'en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
