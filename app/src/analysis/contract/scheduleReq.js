// Contract tab (CT-04): Exhibit C schedule-requirement defaults per form family, and the excChecks pack built from them.
// Pure data. Values are common-practice defaults (docs/research/contract-tab-research.md section 2.2, all to verify against the
// project's own exhibit); each is tagged 'common' or 'form-specific'. A machine check maps to an existing excChecks KIND;
// a requirement the schedule file cannot show is kind 'manual' (evidence attached by hand).
// scheduleReqFor(contractId) -> { key: { value, tag } } | null; exhibitCFor(contractId) -> { auto, manual, submissions } | null
// exhibitCFor(contractId, over = {}) -> same, with the values in `over` (key -> value) replacing the defaults in the check texts and submission rules
// (the caller adds dataDate, anchors { ED } and facts, then runs autoChecks / manualChecks / submissionCalendar).

const COMMON = {
  baselineName: 'Baseline programme (Level 3)', baselineLevel: 3, baselineDueDays: 60, ownerReviewDays: 14, updateInterval: 'monthly',
  dataDateRule: 'month end', floatOwner: 'silent', progressMethod: 'weighted physical % by discipline', recoveryTriggerDays: 14,
  software: 'Classic Layout', nativeFormat: 'xer',
};
// overrides per profile; an overridden key and floatOwner (always recorded per contract) are tagged form-specific
const PROFILES = {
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
const profileOf = (id) => /^fidic-/.test(id) ? 'fidic' : /^nec4-/.test(id) ? 'nec' : id === 'jct-sbc-2016' ? 'jct' : id === 'aia-a201-2017' ? 'aia'
  : /^epc/.test(id) || id === 'unit-rate' ? 'epc' : PROFILES[id] ? id : id === 'marine-charter' ? 'charter' : null;

export function scheduleReqFor(contractId) {
  const p = profileOf(contractId);
  if (!p) return null;
  const over = PROFILES[p], out = {};
  for (const k of Object.keys(COMMON)) out[k] = { value: k in over ? over[k] : COMMON[k], tag: k in over || k === 'floatOwner' ? 'form-specific' : 'common' };
  return out;
}

const INTERVAL_DAYS = { daily: 1, weekly: 7, monthly: 30 };

export function exhibitCFor(contractId, over = {}) {
  const r = scheduleReqFor(contractId);
  if (!r) return null;
  const v = (k) => (over[k] != null && over[k] !== '' ? over[k] : r[k].value); // the project's own values (Contract tab form) win over the defaults
  const rule = (id, clause, req, kind, extra = {}) => ({ id, clause, req, kind, severity: 'fail', ...extra });
  const man = (id, clause, req) => ({ id, clause, req, kind: 'manual', evidence: [] });
  const all = [
    rule('EC-01', 'WBS and codes', 'Every activity carries a WBS code to level 4, aligned to the Owner\'s coding', 'wbsLevel', { min: 4 }),
    rule('EC-02', 'WBS and codes', 'Roll-up codes on every activity', 'rollup', { severity: 'warn' }),
    rule('EC-03', 'Calendars', 'Working calendars are defined in the schedule', 'calendars'),
    rule('EC-04', 'Float', 'Free and total float on every activity', 'floats'),
    rule('EC-05', 'Critical path', 'A critical path is identified and the method stated', 'critical'),
    rule('EC-06', 'Logic', 'No open ends beyond the milestones', 'openEnds', { max: 0, severity: 'warn' }),
    rule('EC-07', 'Time basis', 'Durations in days, no hour-only tasks', 'timeBasis', { severity: 'warn' }),
    rule('EC-08', 'Format', `Native ${v('software')} file (${v('nativeFormat')}) with each issue`, 'native', { format: v('nativeFormat') }),
    rule('EC-09', 'Look-ahead', 'Look-ahead issued with the latest update', 'lookAheadAge', { maxDays: 7, severity: 'warn' }),
    man('EC-10', 'Baseline', `${v('baselineName')} issued within ${v('baselineDueDays')} days of the effective date, reviewed by the Owner within ${v('ownerReviewDays')} days`),
    man('EC-11', 'Update', `Updated ${v('updateInterval')}, data date at ${v('dataDateRule')}`),
    man('EC-12', 'Float', `Float ownership stated (${v('floatOwner')})`),
    man('EC-13', 'Progress', `Progress measured by ${v('progressMethod')}`),
    man('EC-14', 'Recovery', `Recovery plan when forecast completion slips more than ${v('recoveryTriggerDays')} days`),
  ];
  return {
    auto: all.filter((x) => x.kind !== 'manual'),
    manual: all.filter((x) => x.kind === 'manual').map(({ kind, ...m }) => m),
    submissions: [
      { id: 'S-01', label: v('baselineName'), basis: 'ED', offset: Number(v('baselineDueDays')) },
      { id: 'S-02', label: `${v('updateInterval')} update`, basis: 'ED', every: INTERVAL_DAYS[v('updateInterval')] || 30 },
    ],
  };
}
