// validateProject: the one pure check of a day-grid project before the engine sees it (D2). Reads only, never changes the project.
//   errors    the engine would crash, loop or compute a wrong plan silently: the edit / import must not go on as if all is well
//   warnings  the engine runs but part of the input is ignored or clipped (an unknown link, a demand above capacity, a horizon too short)
// Each issue is { code, id?, message }. `cpm` (optional) is a solveCPM result of the same project: it lets the horizon check see a plan that reaches the end of the grid.
// Entry points: state/commit.ts (every edit), state/io.js (import summary), agent/scheduleApi.js + projects/planApi.js (plan API).
import { findCycle, cycleMessage } from './engine.js';

export interface ValidationIssue {
  code: string;
  id?: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  nErrors: number;
  nWarnings: number;
}

export interface CalendarCheckLike {
  workList?: unknown[];
  horizon?: number;
}

export interface ResourceCheckLike {
  id?: string | null;
  cap?: unknown;
}

export interface PredCheckLike {
  id?: string | null;
  type?: string | null;
  lag?: unknown;
}

export interface ActivityCheckLike {
  id?: string | null;
  name?: string;
  dur?: unknown;
  cal?: string;
  preds?: unknown;
  req?: Record<string, unknown> | null;
}

export interface ValidatableProject {
  horizon?: unknown;
  defaultCal?: string;
  calendars?: Record<string, CalendarCheckLike> | null;
  resources?: ReadonlyArray<ResourceCheckLike | null | undefined>;
  activities?: ReadonlyArray<ActivityCheckLike | null | undefined>;
}

export interface CpmCheckLike {
  ok?: boolean;
  makespan?: number;
}

export interface ValidateProjectOptions {
  cpm?: CpmCheckLike | null;
}

const LINK_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
const CAP = 200; // issues kept per list; a column of 100,000 bad cells must not become 100,000 messages
const bad = (n: unknown): boolean => typeof n !== 'number' || !Number.isFinite(n) || n < 0;

export function validateProject(
  project: ValidatableProject | null | undefined,
  { cpm }: ValidateProjectOptions = {},
): ValidationResult {
  const errors: ValidationIssue[] = [], warnings: ValidationIssue[] = [];
  const count = { errors: 0, warnings: 0 };
  const add = (list: ValidationIssue[], key: 'errors' | 'warnings', code: string, id: string | null | undefined, message: string): void => {
    count[key]++;
    if (list.length < CAP) list.push(id == null ? { code, message } : { code, id, message });
  };
  const err = (code: string, id: string | null | undefined, message: string): void => add(errors, 'errors', code, id, message);
  const warn = (code: string, id: string | null | undefined, message: string): void => add(warnings, 'warnings', code, id, message);
  const done = (): ValidationResult => ({ ok: count.errors === 0, errors, warnings, nErrors: count.errors, nWarnings: count.warnings });

  if (!project || !Array.isArray(project.activities)) { err('project', null, 'The project has no activity list.'); return done(); }
  const H = project.horizon;
  if (typeof H !== 'number' || !Number.isInteger(H) || H < 1) err('horizon', null, 'The horizon must be a whole number of days of at least 1 (found ' + H + ').');
  const cals = project.calendars || {};
  const defaultCal = project.defaultCal ?? '';
  if (!cals[defaultCal]) err('calendar', null, 'The default calendar "' + project.defaultCal + '" does not exist.');
  const calUsed = new Set<string>();

  const resCap = new Map<string, number>();
  for (const r of project.resources || []) {
    if (!r || r.id == null || r.id === '') { err('resource-id', null, 'A resource has no id.'); continue; }
    if (resCap.has(r.id)) err('resource-dup', r.id, 'Resource ' + r.id + ' appears more than once.');
    if (bad(r.cap)) err('capacity', r.id, 'Resource ' + r.id + ' has capacity ' + r.cap + ': it must be a number of at least 0.');
    resCap.set(r.id, r.cap as number);
  }

  const ids = new Set<string>();
  for (const a of project.activities) {
    if (!a || a.id == null || a.id === '') { err('id', null, 'An activity has no id' + (a && a.name ? ' (' + a.name + ')' : '') + '.'); continue; }
    if (ids.has(a.id)) err('id-dup', a.id, 'Activity id ' + a.id + ' appears more than once.');
    ids.add(a.id);
  }

  for (const a of project.activities) {
    if (!a || a.id == null || a.id === '') continue;
    const id = a.id;
    if (bad(a.dur)) err('duration', id, id + ': duration ' + a.dur + ' is not valid (a number of at least 0).');
    const calId = a.cal || defaultCal;
    if (!cals[calId]) err('calendar', id, id + ': calendar "' + (a.cal || project.defaultCal) + '" does not exist.');
    else if (typeof a.dur === 'number' && a.dur > 0 && !calUsed.has(calId)) {
      calUsed.add(calId);
      const c = cals[calId];
      if (c.workList && c.workList.length === 0) err('calendar-empty', id, 'Calendar "' + calId + '" has no working day, so ' + id + ' can never be scheduled.');
      if (typeof H === 'number' && Number.isInteger(H) && typeof c.horizon === 'number' && c.horizon < H) warn('calendar-short', id, 'Calendar "' + calId + '" covers ' + c.horizon + ' days but the horizon is ' + H + ': work after day ' + c.horizon + ' is clipped.');
    }
    if (!Array.isArray(a.preds)) { err('preds', id, id + ': the predecessor list is missing.'); }
    else {
      const seen = new Set<string>();
      for (const rawP of a.preds) {
        const p = rawP as PredCheckLike | null | undefined;
        const t = p && p.type;
        if (!p || p.id == null) { err('link', id, id + ': a predecessor link has no id.'); continue; }
        if (t != null && !LINK_TYPES.has(t)) err('link-type', id, id + ': link from ' + p.id + ' has type ' + t + ' (use FS, SS, FF or SF).');
        if (p.lag != null && (typeof p.lag !== 'number' || !Number.isFinite(p.lag))) err('lag', id, id + ': link from ' + p.id + ' has lag ' + p.lag + ' (a number of days).');
        if (!ids.has(p.id)) warn('link-unknown', id, id + ': predecessor ' + p.id + ' is not in the project; the link is ignored.');
        const key = p.id + '|' + (t || 'FS');
        if (seen.has(key)) warn('link-dup', id, id + ': the ' + (t || 'FS') + ' link from ' + p.id + ' is listed more than once.');
        seen.add(key);
      }
    }
    for (const [rid, u] of Object.entries(a.req || {})) {
      if (bad(u)) { err('demand', id, id + ': demand ' + u + ' on ' + rid + ' is not valid (a number of at least 0).'); continue; }
      const demand = u as number;
      if (!resCap.has(rid)) { if (demand > 0) warn('demand-unknown', id, id + ': needs ' + rid + ', which is not a resource of the project; the demand is ignored.'); continue; }
      const cap = resCap.get(rid)!;
      if (demand > cap) warn('demand-over-cap', id, id + ' needs ' + demand + ' ' + rid + ' but only ' + cap + ' exist: it can never be levelled.');
    }
  }

  if (!(cpm && cpm.ok) && !errors.some((e) => e.code === 'preds' || e.code === 'id' || e.code === 'id-dup')) {
    const cyc: string[] | null = findCycle(project.activities);
    if (cyc) err('cycle', cyc[0], cycleMessage(cyc));
  }
  if (cpm && cpm.ok && typeof H === 'number' && Number.isInteger(H) && typeof cpm.makespan === 'number' && cpm.makespan >= H) {
    warn('horizon', null, 'The plan reaches day ' + cpm.makespan + ' of the ' + H + '-day horizon: dates past the end of the grid are clipped. Extend the horizon.');
  }
  return done();
}

export function issueText(list: ReadonlyArray<ValidationIssue>, n = 3, total = list.length): string {
  const shown = list.slice(0, n).map((i) => i.message);
  return shown.join(' ') + (total > shown.length ? ' (+' + (total - shown.length) + ' more)' : '');
}

export function issueLines(v: Pick<ValidationResult, 'errors' | 'warnings'>): string[] {
  const lines = (list: ReadonlyArray<ValidationIssue>, prefix: string): string[] => {
    const by = new Map<string, ValidationIssue[]>();
    for (const i of list) by.set(i.code, [...(by.get(i.code) || []), i]);
    return [...by.values()].map((g) => prefix + g[0].message + (g.length > 1 ? ' (+' + (g.length - 1) + ' more)' : ''));
  };
  return [...lines(v.errors, 'Error: '), ...lines(v.warnings, '')];
}

export function newIssues(
  before: Pick<ValidationResult, 'errors' | 'warnings'> | null | undefined,
  after: Pick<ValidationResult, 'errors' | 'warnings'>,
  kind: 'errors' | 'warnings' = 'errors',
): ValidationIssue[] {
  const had = new Set((before ? before[kind] : []).map((e) => e.code + '|' + e.id));
  return after[kind].filter((e) => !had.has(e.code + '|' + e.id));
}
