// ALICE operation settings (docs/roadmap/alice-parity.md G9, G19, G14), over projects built by recipeMatrix.js (a.alice.hours = crew hours).
// G9 Operation Continuity: the engine's un-interruptible flag (a.intr.continuous, F69) plus ALICE's warning when the hours do not fit in one
// working period of the operation's calendar ("if the duration is 10 hours, but I only have 8 hour days ... will not be able to fit").
// G19 calendar override per operation: the hours are re-cut into whole days with that workweek's hours; the crew keeps its own calendar on other
// operations. ASSUMED workweek hours (the videos name the calendars, not their hours): Default and Night Shift = the project's hours per day,
// Overtime = 10 h. G14 overtime for one crew: every operation of that crew on the Overtime Calendar; premiumHours = hours worked beyond the
// normal day (ALICE's workweek overtime factor 1.5 applies to them; shortcut: the premium is reported, not added to the engine cost).
import { hoursToDays } from './formula.ts';
import { wasmAliceOperationsBatch } from '../../engine/analysisWasmBridge.ts';

export type WorkweekName = 'Default Calendar' | 'Night Shift Calendar' | 'Overtime Calendar';

export interface OperationActivity {
  id: string;
  name?: string;
  dur: number;
  intr?: { continuous?: boolean; [k: string]: unknown };
  req?: Record<string, number>;
  alice?: {
    hours?: number;
    calendar?: string;
    continuous?: boolean;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface OperationProject {
  activities: OperationActivity[];
  alice?: { hoursPerDay?: number; [k: string]: unknown };
  [k: string]: unknown;
}

export interface ContinuityWarning {
  id: string;
  message: string;
}

export interface OvertimeResult {
  project: OperationProject;
  changed: string[];
  premiumHours: number;
}

export const WORKWEEKS: Record<WorkweekName, number | null> = { 'Default Calendar': null, 'Night Shift Calendar': null, 'Overtime Calendar': 10 };
const hpdOf = (project: OperationProject, cal: string | null | undefined): number =>
  (cal && (WORKWEEKS as Record<string, number | null>)[cal]) || (project.alice && project.alice.hoursPerDay) || 8;

export function continuityCheck(project: OperationProject): ContinuityWarning[] {
  const acts = project.activities, n = acts.length;
  const isCont = new Uint8Array(n), hrs = new Float64Array(n), calHpd = new Float64Array(n), reqU = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = acts[i];
    isCont[i] = a.intr && a.intr.continuous ? 1 : 0;
    hrs[i] = a.alice && typeof a.alice.hours === 'number' && Number.isFinite(a.alice.hours) ? a.alice.hours : NaN;
    calHpd[i] = hpdOf(project, a.alice?.calendar);
  }
  const w = wasmAliceOperationsBatch(isCont, hrs, calHpd, hpdOf(project, null), WORKWEEKS['Overtime Calendar']!, reqU);
  if (w) {
    const out: ContinuityWarning[] = [];
    for (let i = 0; i < n; i++) {
      if (w[i * 3] === 1) out.push({ id: acts[i].id, message: `${acts[i].name}: ${hrs[i]} h continuous does not fit in one ${calHpd[i]} h working day` });
    }
    return out;
  }
  const out: ContinuityWarning[] = [];
  for (const a of acts) {
    if (!(a.intr && a.intr.continuous) || !a.alice || typeof a.alice.hours !== 'number' || !Number.isFinite(a.alice.hours)) continue;
    const hpd = hpdOf(project, a.alice.calendar);
    if (a.alice.hours > hpd) out.push({ id: a.id, message: `${a.name}: ${a.alice.hours} h continuous does not fit in one ${hpd} h working day` });
  }
  return out;
}

const edit = (project: OperationProject, id: string, fn: (a: OperationActivity) => OperationActivity): OperationProject =>
  ({ ...project, activities: project.activities.map((a) => (a.id === id ? fn(a) : a)) });

export const setContinuity = (project: OperationProject, id: string, on: boolean): OperationProject =>
  edit(project, id, (a) => ({ ...a, intr: { ...(a.intr || {}), continuous: !!on }, alice: { ...a.alice, continuous: !!on } }));

/** -> a copy with the operation on that workweek (duration re-cut from its hours), or null for an unknown workweek. */
export function setOperationCalendar(project: OperationProject, id: string, cal: string): OperationProject | null {
  if (!Object.hasOwn(WORKWEEKS, cal)) return null;
  return edit(project, id, (a) => {
    const hours = a.alice && a.alice.hours;
    return { ...a, dur: typeof hours === 'number' && Number.isFinite(hours) ? hoursToDays(hours, hpdOf(project, cal)) : a.dur, alice: { ...a.alice, calendar: cal === 'Default Calendar' ? undefined : cal } };
  });
}

export function overtimeFor(project: OperationProject, resId: string): OvertimeResult {
  let p = project, premiumHours = 0;
  const changed: string[] = [], base = hpdOf(project, null), ot = WORKWEEKS['Overtime Calendar']!;
  for (const a of project.activities) {
    if (!(a.req && a.req[resId]) || !a.alice || typeof a.alice.hours !== 'number' || !Number.isFinite(a.alice.hours)) continue;
    p = setOperationCalendar(p, a.id, 'Overtime Calendar')!;
    const days = hoursToDays(a.alice.hours, ot);
    premiumHours += Math.max(0, a.alice.hours - days * base) * a.req[resId];
    changed.push(a.id);
  }
  return { project: p, changed, premiumHours };
}
