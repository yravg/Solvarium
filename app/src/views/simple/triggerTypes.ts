import { CADENCES, dueNow, routinesForEvents } from '../../workspace/logic/routines.js';
import { dcmaHealthScore } from '../../agent/dcma.js';

export type BlueprintTriggerKind = 'import' | 'schedule-update' | 'cadence' | 'watchdog';

export type ImportFormatKind = 'xer' | 'sprj' | 'slv';

export type CadenceUnit = 'hourly' | 'daily' | 'weekly' | 'monthly';

export type WatchdogMetricKind =
  | 'float_erosion_days'
  | 'finish_slip_days'
  | 'resource_overloads'
  | 'dcma_score_below';

export interface BlueprintTriggerRule {
  id: string;
  bpId: string;
  label: string;
  kind: BlueprintTriggerKind;
  enabled: boolean;
  formats?: ImportFormatKind[];
  cadence?: CadenceUnit;
  dayOfWeek?: string;
  timeOfDay?: string;
  metric?: WatchdogMetricKind;
  threshold?: number;
  lastFiredAt?: string;
  lastRunId?: string;
  createdAt: string;
}

export interface WatchdogEvalResult {
  triggered: boolean;
  metric: WatchdogMetricKind;
  metricLabel: string;
  currentValue: number;
  threshold: number;
  unit: string;
  detail: string;
}

export interface WatchdogLogEntry {
  id: string;
  triggerId: string;
  triggerLabel: string;
  triggerKind: BlueprintTriggerKind;
  bpId: string;
  bpLabel: string;
  runId: string;
  runStatus: string;
  mode: 'test' | 'event' | 'cadence' | 'watchdog';
  breached: boolean;
  summary: string;
  detail: string;
  at: string;
}

export interface TriggerStoreState {
  version: number;
  rules: BlueprintTriggerRule[];
  logs: WatchdogLogEntry[];
  updatedAt: string;
}

export interface ServerTriggerEvent {
  id: number;
  kind: string;
  ref?: string;
  at?: string;
}

export interface RoutineBridgeItem {
  id: string;
  name: string;
  trigger: 'cadence' | 'schedule-update' | 'email';
  cadence: CadenceUnit | null;
  steps: Array<{ tool: string; args: Record<string, unknown> }>;
  maxTier: string;
  enabled: boolean;
  bpId: string;
  ruleId: string;
}

export const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const IMPORT_FORMATS: ImportFormatKind[] = ['xer', 'sprj', 'slv'];

export const WATCHDOG_METRICS: Array<{
  id: WatchdogMetricKind;
  label: string;
  operator: '>' | '<';
  unit: string;
  defaultThreshold: number;
}> = [
  { id: 'float_erosion_days', label: 'Float erosion > N days', operator: '>', unit: 'days', defaultThreshold: 3 },
  { id: 'finish_slip_days', label: 'Finish slip vs baseline > N days', operator: '>', unit: 'days', defaultThreshold: 5 },
  { id: 'resource_overloads', label: 'Resource overloads > N', operator: '>', unit: 'overloads', defaultThreshold: 0 },
  { id: 'dcma_score_below', label: 'DCMA health score < N', operator: '<', unit: 'pts', defaultThreshold: 80 },
];

export const TRIGGER_KIND_LABELS: Record<BlueprintTriggerKind, string> = {
  import: 'On XER / SPRJ / SLV import',
  'schedule-update': 'On schedule save (schedule-update)',
  cadence: 'Scheduled cadence',
  watchdog: 'Threshold watchdog',
};

export function formatTriggerSummary(rule: BlueprintTriggerRule): string {
  if (rule.kind === 'import') {
    const fmts = (rule.formats && rule.formats.length ? rule.formats : IMPORT_FORMATS)
      .map((f) => f.toUpperCase())
      .join(' / ');
    return `On ${fmts} import`;
  }
  if (rule.kind === 'schedule-update') {
    return 'On schedule save (schedule-update)';
  }
  if (rule.kind === 'cadence') {
    const unit = rule.cadence || 'weekly';
    const cap = unit.charAt(0).toUpperCase() + unit.slice(1);
    if (unit === 'weekly') {
      return `${cap} ${rule.dayOfWeek || 'Monday'} ${rule.timeOfDay || '08:00'}`;
    }
    if (unit === 'daily') {
      return `${cap} at ${rule.timeOfDay || '08:00'}`;
    }
    if (unit === 'monthly') {
      return `${cap} 1st at ${rule.timeOfDay || '08:00'}`;
    }
    return `${cap} cadence`;
  }
  const metric = rule.metric || 'float_erosion_days';
  const thr = Number.isFinite(Number(rule.threshold)) ? Number(rule.threshold) : 3;
  if (metric === 'float_erosion_days') return `Float erosion > ${thr} days`;
  if (metric === 'finish_slip_days') return `Finish slip > ${thr} days`;
  if (metric === 'resource_overloads') return `Resource overloads > ${thr}`;
  return `DCMA score < ${thr}`;
}

export function computeWatchdogMetrics(input: {
  project?: Record<string, any> | null;
  cpm?: Record<string, any> | null;
  kpis?: Record<string, any> | null;
  health?: Array<Record<string, any>> | null;
}): Record<WatchdogMetricKind, number> {
  const acts = Array.isArray(input.project?.activities) ? input.project.activities : [];
  const tfMap = (input.cpm && typeof input.cpm.TF === 'object' ? input.cpm.TF : {}) as Record<string, number>;
  const finMap = (input.cpm && typeof input.cpm.F === 'object' ? input.cpm.F : {}) as Record<string, number>;

  let maxErosion = 0;
  for (const a of acts) {
    if (!a || !a.id) continue;
    const tf = Number(tfMap[String(a.id)]);
    if (Number.isFinite(tf) && tf < 0) {
      maxErosion = Math.max(maxErosion, Math.abs(Math.round(tf)));
    }
    const blFinish = Number(a.blFinish);
    const curFinish = Number(finMap[String(a.id)]);
    if (Number.isFinite(blFinish) && Number.isFinite(curFinish) && curFinish > blFinish) {
      maxErosion = Math.max(maxErosion, Math.round(curFinish - blFinish));
    }
  }
  const varDays = Number(input.kpis?.varianceDays);
  const finishSlip = Number.isFinite(varDays) ? Math.max(0, Math.round(varDays)) : 0;
  maxErosion = Math.max(maxErosion, finishSlip);

  const overloads = Number.isFinite(Number(input.kpis?.overloads))
    ? Math.max(0, Number(input.kpis?.overloads))
    : Array.isArray(input.cpm?.overloads)
      ? input.cpm.overloads.length
      : 0;

  const dcmaRaw = Array.isArray(input.health) && input.health.length
    ? dcmaHealthScore(input.health as never)
    : null;
  const dcmaScore = typeof dcmaRaw === 'number' && Number.isFinite(dcmaRaw) ? Math.round(dcmaRaw) : 100;

  return {
    float_erosion_days: maxErosion,
    finish_slip_days: finishSlip,
    resource_overloads: overloads,
    dcma_score_below: dcmaScore,
  };
}

export function evaluateWatchdogRule(
  rule: BlueprintTriggerRule,
  input: {
    project?: Record<string, any> | null;
    cpm?: Record<string, any> | null;
    kpis?: Record<string, any> | null;
    health?: Array<Record<string, any>> | null;
  },
): WatchdogEvalResult {
  const metric = rule.metric || 'float_erosion_days';
  const meta = WATCHDOG_METRICS.find((m) => m.id === metric) || WATCHDOG_METRICS[0];
  const threshold = Number.isFinite(Number(rule.threshold)) ? Number(rule.threshold) : meta.defaultThreshold;
  const values = computeWatchdogMetrics(input);
  const currentValue = values[metric];
  const triggered = meta.operator === '<' ? currentValue < threshold : currentValue > threshold;
  const verb = triggered ? 'BREACHED' : 'within limit';
  return {
    triggered,
    metric,
    metricLabel: meta.label,
    currentValue,
    threshold,
    unit: meta.unit,
    detail: `${currentValue} ${meta.unit} (${verb}; rule ${meta.operator} ${threshold} ${meta.unit})`,
  };
}

export function mapTriggerToRoutine(rule: BlueprintTriggerRule): RoutineBridgeItem | null {
  if (rule.kind !== 'cadence' && rule.kind !== 'schedule-update') return null;
  const cadence = rule.kind === 'cadence' && CADENCES.includes(rule.cadence || 'weekly')
    ? (rule.cadence || 'weekly')
    : null;
  return {
    id: 'bp-trigger:' + rule.id,
    name: rule.label || formatTriggerSummary(rule),
    trigger: rule.kind,
    cadence,
    steps: [{ tool: 'run_blueprint', args: { bpId: rule.bpId, ruleId: rule.id } }],
    maxTier: 'T1',
    enabled: rule.enabled,
    bpId: rule.bpId,
    ruleId: rule.id,
  };
}

export function matchServerTriggerEvents(
  rules: BlueprintTriggerRule[],
  events: ServerTriggerEvent[],
  lastRuns: Record<string, number> = {},
  nowMs: number = Date.now(),
): { matchedRules: BlueprintTriggerRule[]; takeIds: number[] } {
  const routines = rules
    .map(mapTriggerToRoutine)
    .filter((r): r is RoutineBridgeItem => r !== null);
  const res = routinesForEvents(routines as never, events as never, lastRuns, nowMs) as {
    run: RoutineBridgeItem[];
    ids: number[];
  };
  const ruleMap = new Map(rules.map((r) => [r.id, r]));
  const matchedRules = res.run
    .map((rt) => ruleMap.get(rt.ruleId))
    .filter((r): r is BlueprintTriggerRule => Boolean(r));
  return { matchedRules, takeIds: res.ids };
}

export function isCadenceRuleDue(rule: BlueprintTriggerRule, lastRunMs: number | null, nowMs: number = Date.now()): boolean {
  const rt = mapTriggerToRoutine(rule);
  if (!rt || rt.trigger !== 'cadence') return false;
  return Boolean(dueNow(rt as never, lastRunMs, nowMs));
}
