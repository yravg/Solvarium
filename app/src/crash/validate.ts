// Crash input validator: checks the time-cost inputs (costs.js shape) against the schedule
import { tr } from '../i18n/index.ts';

export interface CrashIssue {
  id?: string;
  msg: string;
}

export interface CrashValidationResult {
  errors: CrashIssue[];
  warnings: CrashIssue[];
  ok: boolean;
}

export interface DataCrashActivityInput {
  crashCut?: string | number | null;
  crashCost?: string | number | null;
}

export interface CrashActivityCostInput {
  normal?: number | null;
  slope?: number | null;
}

export interface CrashOptionInput {
  optionId?: string;
  act?: string;
  daysSaved?: number;
  totalCost?: number | null;
}

export interface CrashInputsLike {
  money?: {
    ldRate?: number | null;
    ldCap?: number | null;
    indirectRateWeek?: number | null;
    [k: string]: unknown;
  };
  crashLimitPct?: number | null;
  indirectEndMilestone?: string | null;
  activities?: Record<string, CrashActivityCostInput | null | undefined>;
  crashOptions?: Array<CrashOptionInput | null | undefined>;
}

export interface CrashProjectLike {
  activities?: Array<{ id: string; status?: string; kind?: string }>;
}

const num = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

export function dataCrashError(a: DataCrashActivityInput, dur: number): string {
  const blank = (x: unknown): boolean => x === '' || x == null;
  const cut = Number(a.crashCut), cost = Number(a.crashCost);
  if (blank(a.crashCut) && blank(a.crashCost)) return '';
  if (blank(a.crashCut) || blank(a.crashCost)) return tr('data.crash_need_both');
  if (!num(cut) || !num(cost) || cut < 0 || cost < 0) return tr('data.crash_invalid');
  return cut > dur ? tr('data.crash_cut_over_dur', { dur }) : '';
}

export function validateCrashInputs(project: CrashProjectLike | null | undefined, inputs: CrashInputsLike = {}): CrashValidationResult {
  const errors: CrashIssue[] = [], warnings: CrashIssue[] = [];
  const E = (msg: string, id?: string) => errors.push({ id, msg });
  const W = (msg: string, id?: string) => warnings.push({ id, msg });
  const acts = new Map((project?.activities || []).map(a => [a.id, a]));
  const money = inputs.money || {};

  const pct = inputs.crashLimitPct;
  if (pct != null && (!num(pct) || pct < 0 || pct > 100)) E(`The crash limit must be a percentage between 0 and 100; it is ${pct}.`);
  else if (pct === 0) W('The crash limit is 0%, so no activity can be shortened.');

  for (const [k, label] of [['ldRate', 'LD rate'], ['ldCap', 'LD cap'], ['indirectRateWeek', 'indirect rate per week']] as const) {
    const v = money[k];
    if (v != null && (!num(v) || v < 0)) E(`The ${label} must be zero or more; it is ${v}.`);
  }
  if (inputs.indirectEndMilestone && !acts.has(inputs.indirectEndMilestone)) E(`The indirect end milestone ${inputs.indirectEndMilestone} is not in this schedule.`);
  else if (!inputs.indirectEndMilestone) W('No indirect end milestone is set, so the curve shows no least-cost point.');

  for (const [id, a] of Object.entries(inputs.activities || {})) {
    const s = a?.slope, act = acts.get(id);
    if (a?.normal != null && (!num(a.normal) || a.normal < 0)) E(`${id}: the normal cost must be zero or more; it is ${a.normal}.`, id);
    if (s == null) continue;
    if (!num(s) || s < 0) { E(`${id}: the cost slope must be zero or more per day; it is ${s}.`, id); continue; }
    if (!act) W(`${id} has a cost slope but is not in this schedule; it is ignored.`, id);
    else if (act.status === 'Complete') W(`${id} is complete, so its cost slope is ignored.`, id);
    else if (act.kind === 'LOE') W(`${id} is a level-of-effort activity and cannot be crashed; its cost slope is ignored.`, id);
  }

  (inputs.crashOptions || []).forEach((o, i) => {
    const tag = o?.optionId || `Option ${i + 1}`;
    if (!o?.act || !acts.has(o.act)) E(`${tag} points at activity ${o?.act ?? '(none)'}, which is not in this schedule.`, o?.act);
    if (!num(o?.daysSaved) || o.daysSaved <= 0) E(`${tag} must save at least one day; it saves ${o?.daysSaved}.`, o?.act);
    if (o?.totalCost != null && (!num(o.totalCost) || o.totalCost < 0)) E(`${tag} must cost zero or more; it costs ${o.totalCost}.`, o?.act);
  });
  return { errors, warnings, ok: !errors.length };
}
