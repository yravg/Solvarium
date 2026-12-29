// Contract tab (CT-04): Exhibit C schedule-requirement defaults per form family, and the excChecks pack built from them.
// Pure data. Values are common-practice defaults (docs/research/contract-tab-research.md section 2.2, all to verify against the
// project's own exhibit); each is tagged 'common' or 'form-specific'. A machine check maps to an existing excChecks KIND;
// a requirement the schedule file cannot show is kind 'manual' (evidence attached by hand).
// scheduleReqFor(contractId) -> { key: { value, tag } } | null; exhibitCFor(contractId) -> { auto, manual, submissions } | null
// exhibitCFor(contractId, over = {}) -> same, with the values in `over` (key -> value) replacing the defaults in the check texts and submission rules
// (the caller adds dataDate, anchors { ED } and facts, then runs autoChecks / manualChecks / submissionCalendar).

export type ScheduleReqTag = 'common' | 'form-specific';

export interface ScheduleReqValues {
  baselineName: string;
  baselineLevel: number;
  baselineDueDays: number;
  ownerReviewDays: number;
  updateInterval: string;
  dataDateRule: string;
  floatOwner: string;
  progressMethod: string;
  recoveryTriggerDays: number;
  software: string;
  nativeFormat: string;
}

export type ScheduleReqKey = keyof ScheduleReqValues;

export interface ScheduleReqEntry<V = string | number> {
  value: V;
  tag: ScheduleReqTag;
}

export type ScheduleReqMap = { [K in ScheduleReqKey]: ScheduleReqEntry<ScheduleReqValues[K]> };

export interface ExhibitCAutoRule {
  id: string;
  clause: string;
  req: string;
  kind: string;
  severity: 'fail' | 'warn';
  min?: number;
  max?: number;
  format?: string;
  maxDays?: number;
  [k: string]: unknown;
}

export interface ExhibitCManualRule {
  id: string;
  clause: string;
  req: string;
  evidence: unknown[];
}

export interface ExhibitCSubmission {
  id: string;
  label: string;
  basis: string;
  offset?: number;
  every?: number;
}

export interface ExhibitCSpec {
  auto: ExhibitCAutoRule[];
  manual: ExhibitCManualRule[];
  submissions: ExhibitCSubmission[];
}

const COMMON: ScheduleReqValues = {
  baselineName: 'Baseline programme (Level 3)', baselineLevel: 3, baselineDueDays: 60, ownerReviewDays: 14, updateInterval: 'monthly',
  dataDateRule: 'month end', floatOwner: 'silent', progressMethod: 'weighted physical % by discipline', recoveryTriggerDays: 14,
  software: 'Classic Layout', nativeFormat: 'xer',
};
// overrides per profile; an overridden key and floatOwner (always recorded per contract) are tagged form-specific
const PROFILES: Record<string, Partial<ScheduleReqValues>> = {
  fidic: { baselineName: 'Programme (8.3)', baselineDueDays: 28 },
  nec: { baselineName: 'Accepted Programme (cl 31)', floatOwner: 'contractor' },
  jct: { baselineName: 'Master programme' },
  aia: { baselineName: 'Construction schedule (3.10)' },
  epc: {},
  reimbursable: { updateInterval: 'weekly', floatOwner: 'employer' },
  alliance: { updateInterval: 'weekly', floatOwner: 'shared' },
  ipd: { updateInterval: 'weekly', floatOwner: 'shared' },
  charter: { baselineName: 'Vessel booking schedule', baselineLevel: 4, updateInterval: 'daily', progressMethod: 'days on hire' },
};
const profileOf = (id: string): string | null => /^fidic-/.test(id) ? 'fidic' : /^nec4-/.test(id) ? 'nec' : id === 'jct-sbc-2016' ? 'jct' : id === 'aia-a201-2017' ? 'aia'
  : /^epc/.test(id) || id === 'unit-rate' ? 'epc' : PROFILES[id] ? id : id === 'marine-charter' ? 'charter' : null;

export function scheduleReqFor(contractId: string): ScheduleReqMap | null {
  const p = profileOf(contractId);
  if (!p) return null;
  const over = PROFILES[p], out = {} as Record<string, ScheduleReqEntry>;
  for (const k of Object.keys(COMMON) as ScheduleReqKey[]) {
    out[k] = { value: k in over ? over[k]! : COMMON[k], tag: k in over || k === 'floatOwner' ? 'form-specific' : 'common' };
  }
  return out as ScheduleReqMap;
}

const INTERVAL_DAYS: Record<string, number> = { daily: 1, weekly: 7, monthly: 30 };

export function exhibitCFor(contractId: string, over: Record<string, unknown> = {}): ExhibitCSpec | null {
  const r = scheduleReqFor(contractId);
  if (!r) return null;
  const v = (k: ScheduleReqKey): string | number => (over[k] != null && over[k] !== '' ? (over[k] as string | number) : r[k].value); // the project's own values (Contract tab form) win over the defaults
  const rule = (id: string, clause: string, req: string, kind: string, extra: Partial<ExhibitCAutoRule> = {}): ExhibitCAutoRule => ({ id, clause, req, kind, severity: 'fail', ...extra });
  const man = (id: string, clause: string, req: string): ExhibitCManualRule & { kind: 'manual' } => ({ id, clause, req, kind: 'manual', evidence: [] });
  const all: Array<ExhibitCAutoRule | (ExhibitCManualRule & { kind: 'manual' })> = [
    rule('EC-01', 'WBS and codes', 'Every activity carries a WBS code to level 4, aligned to the Owner\'s coding', 'wbsLevel', { min: 4 }),
    rule('EC-02', 'WBS and codes', 'Roll-up codes on every activity', 'rollup', { severity: 'warn' }),
    rule('EC-03', 'Calendars', 'Working calendars are defined in the schedule', 'calendars'),
    rule('EC-04', 'Float', 'Free and total float on every activity', 'floats'),
    rule('EC-05', 'Critical path', 'A critical path is identified and the method stated', 'critical'),
    rule('EC-06', 'Logic', 'No open ends beyond the milestones', 'openEnds', { max: 0, severity: 'warn' }),
    rule('EC-07', 'Time basis', 'Durations in days, no hour-only tasks', 'timeBasis', { severity: 'warn' }),
    rule('EC-08', 'Format', `Native ${v('software')} file (${v('nativeFormat')}) with each issue`, 'native', { format: String(v('nativeFormat')) }),
    rule('EC-09', 'Look-ahead', 'Look-ahead issued with the latest update', 'lookAheadAge', { maxDays: 7, severity: 'warn' }),
    man('EC-10', 'Baseline', `${v('baselineName')} issued within ${v('baselineDueDays')} days of the effective date, reviewed by the Owner within ${v('ownerReviewDays')} days`),
    man('EC-11', 'Update', `Updated ${v('updateInterval')}, data date at ${v('dataDateRule')}`),
    man('EC-12', 'Float', `Float ownership stated (${v('floatOwner')})`),
    man('EC-13', 'Progress', `Progress measured by ${v('progressMethod')}`),
    man('EC-14', 'Recovery', `Recovery plan when forecast completion slips more than ${v('recoveryTriggerDays')} days`),
  ];
  return {
    auto: all.filter((x): x is ExhibitCAutoRule => x.kind !== 'manual'),
    manual: all.filter((x): x is ExhibitCManualRule & { kind: 'manual' } => x.kind === 'manual').map(({ kind: _k, ...m }) => m),
    submissions: [
      { id: 'S-01', label: String(v('baselineName')), basis: 'ED', offset: Number(v('baselineDueDays')) },
      { id: 'S-02', label: `${v('updateInterval')} update`, basis: 'ED', every: INTERVAL_DAYS[String(v('updateInterval'))] || 30 },
    ],
  };
}
