// Synthetic standards library of the add-in (XLG-187..206, boards 66-70): Contractor A Engineering (company) > Operator B Client (client) >
// PFCC Contract (project), the PFDD contract pack and the shipped field / report packs. Every name, code and number is invented; the
// numbers are the boards'. A standard stores only its own rules and the rules it overrides (`replaces` is worked out by rulesStd.ts).
// Shapes: see the header of rulesStd.ts (standard, rule, binding, vector) and rulesApply.ts (state, source, build).
import type { StandardBinding, StandardDef, StandardRule, StandardTestVector, RuleSection } from './rulesStd.ts';
import type { BuildSpec, DriverSource } from './rulesApply.ts';

type RuleRowTuple = [string, string, number | string, string, [number, number] | string[] | null, string, Record<string, unknown>?];
type BindingRowTuple = [string, string | null, string, Record<string, unknown>, string];

// rule row: [id, label, value, unit, range ([lo, hi] numbers | [options] strings | null), clause, extra?]
const R = (section: RuleSection, rows: RuleRowTuple[]): StandardRule[] => rows.map(([id, label, value, unit, range, clause, extra]) => ({ id, section, label, value, unit, range, clause, ...(extra || {}) }));
// binding row: [id, rule, engine, value, source]
const B = (rows: BindingRowTuple[]): StandardBinding[] => rows.map(([id, rule, engine, value, source]) => ({ id, rule, engine, value, source }));
const ADJ = (id: string, code: string, label: string, days: number, unit: string, hi: number, clause: string, extra?: Record<string, unknown>): RuleRowTuple => [id, label, days, unit, [0, hi], clause, { code, ...extra }];
const KD = (n: number, label: string, months: number, clause: string): RuleRowTuple => ['KD-' + String(n).padStart(2, '0'), label, months, 'months from NTP', [1, 24], clause];
const SUB = (n: number, label: string, days: number, clause: string, hi = 120): RuleRowTuple => ['SUB-' + String(n).padStart(2, '0'), label, days, 'd from NTP', [1, hi], clause];
const RIGHTS = { editors: ['planning lead', 'contracts engineer'], viewers: ['Operator B planning', 'project planner'] };
const SHIPPED = { editors: [] as string[], viewers: ['planning lead', 'contracts engineer', 'Operator B planning', 'project planner'] };

export const COMPANY: StandardDef = {
  id: 'ca-eng', name: 'Contractor A Engineering', level: 'company', tenant: 'Contractor A', version: '3.1.0', effective: '2026-01-01',
  owner: 'Contractor A', sources: ['PLN-001 planning procedure', 'QA-014 schedule quality'], rights: RIGHTS, pins: '9 projects',
  rules: [
    ...R('cd', [
      ['CD-03', 'Month arithmetic', 'EDATE', 'clamp end', ['EDATE'], 'PLN-001 4.2'],
      ['CD-04', 'Day count', 'working', 'enum', ['calendar', 'working'], 'PLN-001 4.3'],
      ['CD-05', 'Each further platform', 10, 'd', [0, 60], 'PLN-001 4.4', { code: 'O' }],
    ]),
    ...R('adj', [
      ADJ('ADJ-01', 'P', 'Pipeline over 7 km', 1, 'd / km', 5, 'book col P', { round: 'nearest' }),
      ADJ('ADJ-02', 'Q', 'Topside reuse', 7, 'd each', 30, 'book col Q'),
      ADJ('ADJ-03', 'R', 'Total reuse', 14, 'd each', 30, 'book col R'),
      ADJ('ADJ-04', 'S', 'WYE / PLEM', 7, 'd each', 30, 'book col S'),
      ADJ('ADJ-05', 'T', 'Post-installed riser', 4, 'd each', 30, 'book col T'),
      ADJ('ADJ-06', 'U', 'Tie-in spool', 1, 'd each', 10, 'book col U'),
      ADJ('ADJ-07', 'V', 'Cold cut + mech flange', 3, 'd / loc', 10, 'book col V'),
      ADJ('ADJ-08', 'W', 'Stand-alone pipeline', 1, 'd / km', 5, 'book col W'),
      ADJ('ADJ-09', 'X', 'Pipeline + tie-in test', 6, 'd', 30, 'book col X'),
    ]),
    ...R('kd', [
      KD(1, 'Vendor PO acceptance', 3, ''), KD(2, 'Critical items delivered', 12, 'PLN-001 5.1'), KD(3, 'Jacket steel cut', 5, ''),
      KD(4, 'First steel cut', 6, 'PLN-001 5.2'), KD(5, 'Upper deck lift', 13, ''), KD(6, 'Load-out', 15, ''), KD(7, 'Sail-away', 16, ''),
      KD(8, 'Hook-up items', 15, ''), KD(9, 'Mechanical completion', 17, ''), KD(10, 'RFSU', 18, 'PLN-001 5.3'), KD(11, 'Handover dossier', 19, 'PLN-001 5.4'),
      KD(13, 'Close-out report', 20, 'PLN-001 5.5'),
    ]),
    ...R('sub', [
      SUB(1, 'Look-ahead issue', 7, '', 30), SUB(2, 'Consolidated DWTS', 60, 'PLN-001 6.1'), ['SUB-03', 'Look-ahead window', 28, 'd', [7, 90], 'PLN-001 6.2'],
      SUB(4, 'Monthly progress report', 30, 'PLN-001 6.3'), SUB(5, 'Interface register', 30, 'PLN-001 6.4'), SUB(6, 'Risk register', 30, 'PLN-001 6.5'),
      SUB(7, 'Resource histograms', 45, 'PLN-001 6.6'), SUB(8, 'S-curves', 45, 'PLN-001 6.7'), SUB(9, 'Level 1 summary', 30, 'PLN-001 6.8'),
    ]),
    ...R('chk', [
      ['CHK-01', 'No CD 1 Nov - 28 Feb', 'warning', 'severity', ['warning', 'error'], 'ExC4-20', { draft: 'clause of another package (inherited)', kind: 'seasonal', from: '11-01', to: '02-28' }],
      ['CHK-02', 'DCMA 14 + Fuse set', 'Contractor A default', 'scheme', null, 'QA-014 2', { kind: 'param' }],
      ['CHK-04', 'DCMA high float', 44, 'd', [1, 120], 'QA-014 3', { kind: 'param' }],
      ['CHK-05', 'Float to open CDs', 0, 'd min', [-30, 30], 'QA-014 4', { kind: 'cd-float' }],
      ['CHK-06', 'Missing logic limit', 3, '% max', [0, 20], 'QA-014 5', { kind: 'metric', metric: 'missingLogic' }],
      ['CHK-07', 'Interface float', 3, 'd min', [0, 30], 'QA-014 5a', { kind: 'metric', metric: 'interfaceFloat', min: true }],
      ['CHK-08', 'CDs achieved in the period met', 180, 'd period', [30, 365], 'QA-014 6', { kind: 'cd-met' }],
      ['CHK-09', 'High float share limit', 15, '% max', [0, 50], 'QA-014 7', { kind: 'metric', metric: 'highFloat' }],
      ['CHK-10', 'Open ends', 0, 'count max', [0, 50], 'QA-014 8', { kind: 'metric', metric: 'openEnds' }],
      ['CHK-11', 'Hard constraints', 5, '% max', [0, 20], 'QA-014 9', { kind: 'metric', metric: 'hardConstraints' }],
      ['CHK-12', 'Negative float', 0, 'count max', [0, 50], 'QA-014 10', { kind: 'metric', metric: 'negFloat' }],
      ['CHK-13', 'Lags', 5, '% max', [0, 20], 'QA-014 11', { kind: 'metric', metric: 'lags' }],
      ['CHK-14', 'Leads', 0, 'count max', [0, 10], 'QA-014 12', { kind: 'metric', metric: 'leads' }],
    ]),
    ...R('eng', [
      ['ENG-01', 'CPM profile', 'Spider minute CPM', 'profile', null, 'PLN-001 7.1'],
      ['ENG-02', 'Levelling', 'priority least float · forward · 1 variant', 'Spider RSC', null, 'PLN-001 7.2'],
      ['ENG-03', 'Critical (Spider)', 'total float ≤ 0 h', 'effective cal.', null, 'PLN-001 7.3'],
      ['ENG-04', 'P6 critical', 'total float ≤ 0', 'P6 option', ['total float ≤ 0', 'longest path'], 'PLN-001 7.4'],
      ['ENG-05', 'P6 out of sequence', 'progress override', 'P6 option', ['progress override', 'retained logic', 'actual dates'], 'PLN-001 7.5'],
      ['ENG-06', 'Driver per CD', 'latest approved DWTS', 'register', null, 'PLN-001 7.6'],
    ]),
    ...R('risk', [
      ['RSK-01', 'Iterations and seed', 500, 'iterations', [100, 10000], 'QA-014 13', { seed: null }],
      ['RSK-02', 'P-level that counts', 50, 'P', [10, 95], 'QA-014 14'],
    ]),
    ...R('rpt', [
      ['RPT-01', 'CD book export', 'live EDATE + SUM', 'xlsx', null, 'book R1 layout B-X'],
      ['RPT-02', 'Evidence report', 'per CD + check', 'pdf, xlsx', null, 'F-STD-12'],
    ]),
  ],
  bindings: B([
    ['ENG-01', 'ENG-01', 'spider-cpm', { profile: 'spider', calendar: 'effective' }, 'Spider source'],
    ['ENG-02', 'ENG-02', 'spider-rsc', { field: 'alapFinish', direction: 'asc', variant: 'advance' }, 'Spider source'],
    ['ENG-03', 'ENG-03', 'spider-cpm', { critical: 'tf<=0h' }, 'Spider source'],
    ['ENG-04', 'ENG-04', 'p6', { critical: 'CT_TotFloat', progress: 'Progress override' }, 'P6 driver'],
    ['ENG-05', 'ENG-05', 'p6', { floatType: 'FT_FF' }, 'P6 driver'],
    ['ENG-06', 'ENG-06', 'register', { driver: 'latest approved DWTS' }, 'register'],
    ['ENG-07', null, 'airl', { on: true, rule: 'LST' }, 'Excel book + AIRL plan'],
    ['CHK-02', 'CHK-02', 'fuse', { scheme: 'Contractor A default' }, 'all sources'],
    ['CHK-04', 'CHK-04', 'fuse', { scheme: 'Contractor A default', metric: '6. High Float' }, 'driver only'],
    ['CHK-01', 'CHK-01', 'custom', { window: '11-01..02-28' }, 'register'],
    ['RSK-01', 'RSK-01', 'risk', { iterations: 500 }, 'driver'],
    ['RSK-02', 'RSK-02', 'risk', { p: 50 }, 'driver'],
    ['RSK-03', null, 'risk', { shape: 'tri', min: -5, max: 15 }, 'driver'],
    ['RSK-04', null, 'risk', { hindcast: '2015-2024, Nov-Feb weighted' }, 'driver'],
    ['RPT-01', 'RPT-01', 'report', { format: 'cd-book' }, 'CD book R1'],
    ['RPT-02', 'RPT-02', 'report', { format: 'evidence' }, 'all'],
    ['RPT-03', null, 'report', { format: 'lookahead', days: 28 }, 'driver'],
  ]),
  tests: [
    { id: 'TV-A1', kind: 'edate', input: { date: '2024-01-31', months: 1 }, expected: '2024-02-29', note: 'leap-year month end' },
    { id: 'TV-A2', kind: 'edate', input: { date: '2025-01-31', months: 1 }, expected: '2025-02-28', note: 'month end' },
    { id: 'TV-A3', kind: 'rule', input: { rule: 'CD-03' }, expected: 'EDATE', note: 'month arithmetic' },
  ],
};

export const CLIENT: StandardDef = {
  id: 'opb-client', name: 'Operator B Client', level: 'client', tenant: 'Contractor A', folder: 'Operator B', version: '2.0.0', effective: '2026-02-15',
  owner: 'Operator B', parent: { id: 'ca-eng', version: '3.1.0' }, sources: ['Operator B planning spec', 'Operator B DWTS 2026'], rights: RIGHTS, pins: '5 projects',
  rules: [
    ...R('kd', [KD(2, 'Critical items delivered', 14, 'Op. B spec 3.2'), KD(4, 'First steel cut', 7, 'Op. B spec 3.3')]),
    ...R('sub', [['SUB-03', 'Look-ahead window', 60, 'd, A4 Excel', [7, 90], 'Op. B spec 4.1', { effect: 'weekly 60 d sheet' }], SUB(4, 'Monthly progress report', 25, 'Op. B spec 4.2')]),
    ...R('chk', [
      ['CHK-02', 'DCMA 14 + Fuse set', 'Operator B DWTS 2026', 'scheme', null, 'Op. B planning spec', { kind: 'param', effect: '18 metrics' }],
      ['CHK-06', 'Missing logic limit', 5, '% max', [0, 20], 'Op. B spec 5.1', { kind: 'metric', metric: 'missingLogic' }],
      ['CHK-09', 'High float share limit', 5, '% max', [0, 50], 'Op. B spec 5.2', { kind: 'metric', metric: 'highFloat' }],
    ]),
    ...R('eng', [
      ['ENG-04', 'P6 critical', 'longest path', 'P6 option', ['total float ≤ 0', 'longest path'], 'Op. B spec 6.1', { effect: '1 more critical activity' }],
      ['ENG-05', 'P6 out of sequence', 'retained logic', 'P6 option', ['progress override', 'retained logic', 'actual dates'], 'Op. B spec 6.2'],
    ]),
    ...R('risk', [
      ['RSK-01', 'Iterations and seed', 1000, 'iterations', [100, 10000], 'Op. B spec 7.1', { seed: 42 }],
      ['RSK-02', 'P-level that counts', 80, 'P', [10, 95], 'Op. B spec 7.2', { effect: 'CD risk at P80' }],
    ]),
  ],
  bindings: B([
    ['ENG-04', 'ENG-04', 'p6', { critical: 'CT_DrivPath', progress: 'Retained logic' }, 'P6 driver'],
    ['CHK-02', 'CHK-02', 'fuse', { scheme: 'Operator B DWTS 2026' }, 'all sources'],
    ['CHK-04', 'CHK-04', 'fuse', { scheme: 'Operator B DWTS 2026', metric: '6. High Float' }, 'driver only'],
    ['CHK-07', 'CHK-07', 'fuse', { scheme: 'Operator B DWTS 2026', metric: 'IF-03 float ≥ 3 d' }, 'all sources'],
    ['RSK-01', 'RSK-01', 'risk', { iterations: 1000, seed: 42 }, 'driver'],
    ['RSK-02', 'RSK-02', 'risk', { p: 80 }, 'driver'],
    ['RPT-03', null, 'report', { format: 'lookahead', days: 60 }, 'driver'],
  ]),
  tests: [
    { id: 'TV-B1', kind: 'rule', input: { rule: 'RSK-02' }, expected: 80, note: 'P80 counts' },
    { id: 'TV-B2', kind: 'rule', input: { rule: 'CHK-02' }, expected: 'Operator B DWTS 2026', note: 'metric set' },
  ],
};

const PFCC_TESTS: StandardTestVector[] = [
  { id: 'TV-1', kind: 'cd', input: { effective: '2024-03-08', phase: 'E', first: [['P', 5], ['S', 1]] }, expected: { cd1: '2025-05-20' }, note: 'NTP#1 CD1' },
  { id: 'TV-2', kind: 'cd', input: { effective: '2024-03-08', phase: 'E', first: [['P', 5], ['S', 1]], further: [['O', 1], ['V', 1], ['O', 1], ['Q', 1], ['Q', 1], ['O', 1], ['P', 3], ['Q', 1], ['V', 1], ['O', 1]], struck: [4] }, expected: { cd2: '2025-08-11' }, note: 'NTP#1 CD2 (+83 d)' },
  { id: 'TV-3', kind: 'chain', input: { stated: '2024-03-08', interval: 110 }, expected: '2024-06-26', note: 'NTP#2 effective, E = 110 d' },
  { id: 'TV-4', kind: 'edate', input: { date: '2024-12-31', months: 'CD-01' }, expected: '2026-02-28', note: '31 Dec 2024 + 14 m' },
  { id: 'TV-5', kind: 'edate', input: { date: '2024-07-31', months: 'CD-02' }, expected: '2026-02-28', note: '31 Jul 2024 + 19 m' },
  { id: 'TV-6', kind: 'cd', input: { effective: '2025-02-26', phase: 'E', first: [['P', 5], ['S', 1]], further: [['O', 1], ['P', 3], ['O', 1], ['V', 1], ['R', 1], ['O', 1], ['T', 1], ['O', 1], ['T', 1]], struck: [6] }, expected: { cd2: '2026-07-31' }, note: 'Ph E NTP#5 CD2, Option 2' },
];
const PFCC_RULES: StandardRule[] = [
  ...R('cd', [
    ['CD-01', 'CD1 base, Phase E', 14, 'months', [1, 36], 'book col G · ExC3-01', { phase: 'E' }],
    ['CD-02', 'CD1 base, Phase F', 19, 'months', [1, 36], 'book col G · ExC3-01', { phase: 'F' }],
    ['CD-04', 'Day count', 'calendar', 'enum', ['calendar', 'working'], 'ExC3-02'],
    ['CD-05', 'Each further platform', 15, 'd', [0, 60], 'book col O · ExC3-02', { code: 'O' }],
    ['CD-06', 'Next NTP effective', 'prev + E', 'chain', null, 'book col D · ExC3-04'],
    ['CD-07', 'Contract basis', 'Option 2', 'enum', ['Option 1', 'Option 2'], 'book table (d)'],
  ]),
  ...R('adj', [ADJ('ADJ-03', 'R', 'Total reuse', 14, 'd each', 30, 'book col R · disputed', {
    readings: [{ party: 'Operator B', days: 14, ref: 'OB-CA-0388', default: true }, { party: 'Contractor A', days: 21, ref: 'CA-OB-0412' }] })]),
  ...R('kd', [['KD-12', 'CD1 as key date', '= CD-01', 'link', null, 'ExC3-01']]),
  ...R('sub', [SUB(2, 'Consolidated DWTS', 600, 'Contractor A PLN-001')]),
  ...R('chk', [['CHK-03', 'Stated vs computed CD', 0, 'd tol.', [0, 5], 'ExC3-06', { kind: 'cd-stated' }]]),
  ...R('risk', [
    ['LD-01', 'LD rate per CD', 45000, 'USD / d', [1, 1e7], 'Art. 16.2, per CD', { money: true }],
    ['LD-02', 'LD cap (10 % of 420 M)', 42000000, 'USD', [0, 42000000], '', { money: true, cap: true }],
  ]),
];
const PFCC_BINDINGS: StandardBinding[] = B([
  ['LD-01', 'LD-01', 'ld', { rate: 45000, currency: 'USD' }, 'register'],
  ['LD-02', 'LD-02', 'ld', { cap: 42000000, currency: 'USD' }, 'register'],
]);

export const PFCC_STD: StandardDef = {
  id: 'pfcc-contract', name: 'PFCC Contract', level: 'project', tenant: 'Contractor A', folder: 'Operator B', field: 'PFCC', kind: 'contract',
  version: '1.2.0', effective: '2026-09-10', owner: 'Operator B', parent: { id: 'opb-client', version: '2.0.0' }, origin: 'row 13',
  sources: ['CD book R1', 'CO-38', 'INS-12'], rights: RIGHTS, rules: PFCC_RULES, bindings: PFCC_BINDINGS, tests: PFCC_TESTS,
};
const swap = (rules: StandardRule[], id: string, patch: Partial<StandardRule>): StandardRule[] => rules.map((r) => (r.id === id ? { ...r, ...patch } : r));
// 1.3.0: pipeline km rounded up, the Contractor A letter named on ADJ-03, the seasonal window confirmed as an error (and a vector for the rounding)
export const PFCC_STD_13: StandardDef = {
  ...PFCC_STD, version: '1.3.0', effective: '2026-09-18',
  rules: [
    ...swap(PFCC_RULES, 'ADJ-03', { clause: 'book col R · letter CA-OB-0412' }),
    ...R('adj', [ADJ('ADJ-01', 'P', 'Pipeline over 7 km', 1, 'd / km', 5, 'CD book R1 col P', { round: 'up' })]),
    ...R('chk', [['CHK-01', 'No CD 1 Nov - 28 Feb', 'error', 'severity', ['warning', 'error'], 'company pack ExC4-20', { kind: 'seasonal', from: '11-01', to: '02-28' }]]),
  ],
  tests: [...PFCC_TESTS, { id: 'TV-7', kind: 'km', input: { km: 9.4 }, expected: 3, note: '9.4 km = 3 d, rounded up' }],
};
export const PFCC_STD_11: StandardDef = { ...PFCC_STD, version: '1.1.0', effective: '2026-09-03', state: 'superseded' };
export const CLIENT_14: StandardDef = { ...CLIENT, version: '1.4.2', effective: '2025-06-01', parent: { id: 'ca-eng', version: '3.1.0' }, state: 'superseded', pins: 'P1 PFBB (closed)' };

export const PFDD_STD: StandardDef = {
  id: 'pfdd-contract', name: 'PFDD Contract', level: 'project', tenant: 'Contractor A', folder: 'Operator B', field: 'PFDD', kind: 'contract',
  version: '0.9.0-draft', effective: '2026-09-01', owner: 'Operator B', parent: { id: 'opb-client', version: '2.0.0' }, origin: 'row 13', state: 'tender Rev 00',
  sources: ['Exhibit C CFT Rev 00', 'CTR-PFDD-01'], rights: RIGHTS,
  rules: R('cd', [['CD-01', 'CD1 base', 22, 'months', [1, 36], 'ExC4-03', { phase: 'A' }], ['CD-04', 'Day count', 'calendar', 'enum', ['calendar', 'working'], 'ExC4-04']])
    .concat(R('risk', [['LD-01', 'LD rate CD1', 45000, 'USD / d', [1, 1e7], 'ExC4-61', { money: true }], ['LD-03', 'LD rate CD2', 20000, 'USD / d', [1, 1e7], 'ExC4-61', { money: true }],
      ['LD-02', 'LD cap', 10, '% of price', [0, 10], 'ExC4-62', { money: true, cap: true }]])),
  bindings: B([
    ['LD-01', 'LD-01', 'ld', { rate: 45000, currency: 'USD' }, 'register'], ['LD-03', 'LD-03', 'ld', { rate: 20000, currency: 'USD' }, 'register'],
    ['LD-02', 'LD-02', 'ld', { cap: 10, currency: '%' }, 'register'],
  ]),
  tests: [
    { id: 'TV-D1', kind: 'edate', input: { date: '2025-09-24', months: 'CD-01' }, expected: '2027-07-24', note: 'CD1 = NTP#1 + 22 m' },
    { id: 'TV-D2', kind: 'edate', input: { date: '2025-08-31', months: 'CD-01' }, expected: '2027-06-30', note: 'month-end clamp' },
    { id: 'TV-D3', kind: 'rule', input: { rule: 'LD-03' }, expected: 20000, note: 'LD CD2' },
    { id: 'TV-D4', kind: 'rule', input: { rule: 'CD-04' }, expected: 'calendar', note: 'calendar days' },
  ],
};

// shipped field and report packs (rows 6-12): rules and bindings only, the books' own cores do the work
const vectors = (prefix: string, n: number, rules: StandardRule[]): StandardTestVector[] => Array.from({ length: n }, (_, i) => { const r = rules[i % rules.length]; return { id: `${prefix}-${i + 1}`, kind: 'rule', input: { rule: r.id }, expected: r.value, note: r.label }; });
const pack = (id: string, name: string, origin: string, rules: RuleRowTuple[], bindings: BindingRowTuple[], n: number, extra: Partial<StandardDef> = {}): StandardDef => {
  const rs = R('rpt', rules);
  return { id, name, level: 'shipped', tenant: 'shipped', version: '1.0.0', effective: '2026-03-01', owner: 'Solvarium', origin, kind: 'field', sources: ['Solvarium report standard'], rights: SHIPPED,
    rules: rs, bindings: B(bindings), tests: vectors(id.toUpperCase().slice(0, 3), n, rs), ...extra };
};
export const REPORT_STD: StandardDef = pack('report-std', 'Solvarium Report Standard', 'row 12', [
  ['RS-01', 'DPR core sections', 14, 'sections', [1, 30], 'Report Std 1.0 s.2'], ['RS-02', 'MOM items', 9, 'items', [1, 20], 'Report Std 1.0 s.3'],
  ['RS-03', 'Sign-off roles', 3, 'roles', [1, 5], 'Report Std 1.0 s.4'], ['RS-04', 'POB table', 'per vessel', 'layout', null, 'Report Std 1.0 s.5'],
], [['RS-01', 'RS-01', 'report', { format: 'dpr' }, 'all'], ['RS-02', 'RS-02', 'report', { format: 'mom' }, 'all']], 12, { pins: '6 vessels' });
const field = (id: string, name: string, rules: RuleRowTuple[], bindings: BindingRowTuple[], n: number, pins: string): StandardDef => pack(id, name, 'rows 6-9', rules, bindings, n, { parent: { id: 'report-std', version: '1.0.0' }, pins });
export const DSV_STD: StandardDef = field('dsv-book', 'DSV book standard', [['DSV-01', 'Grid', 4, 'h columns', [1, 24], 'Report Std 1.0 s.6'], ['DSV-02', 'Day starts', '06:00', 'clock', null, 'Report Std 1.0 s.6'], ['DSV-03', 'Charter classes', 6, 'classes', [1, 12], 'Report Std 1.0 s.7']],
  [['DSV-01', 'DSV-01', 'spider-cpm', { profile: 'spider', calendar: 'effective' }, 'DSV book'], ['DSV-03', 'DSV-03', 'fuse', { scheme: 'Contractor A default' }, 'DSV book'], ['DSV-02', 'DSV-02', 'report', { format: 'dsv-book' }, 'DSV book']], 9, 'P1 DSV Petrel');
export const HLV_STD: StandardDef = field('hlv-book', 'HLV book standard', [['HLV-01', 'Grid', 6, 'h columns', [1, 24], 'Report Std 1.0 s.8'], ['HLV-02', '2WLA print', 16, 'days', [7, 28], 'Report Std 1.0 s.8']],
  [['HLV-01', 'HLV-01', 'spider-cpm', { profile: 'spider', calendar: 'effective' }, 'HLV book'], ['HLV-02', 'HLV-02', 'p6', { progress: 'Retained logic' }, 'P6 plan'],
    ['HLV-03', null, 'fuse', { scheme: 'Contractor A default' }, 'HLV book'], ['HLV-04', null, 'report', { format: 'hlv-book' }, 'HLV book']], 7, 'P1 HLV Aurora');
export const PLV_STD: StandardDef = field('plv-book', 'PLV book standard', [['PLV-01', 'KP Gantt per line', 'on', 'layout', ['on', 'off'], 'Report Std 1.0 s.9'], ['PLV-02', 'Downtime base', 'calendar hours', 'basis', null, 'Report Std 1.0 s.9']],
  [['PLV-01', 'PLV-01', 'spider-cpm', { profile: 'spider', calendar: 'effective' }, 'PLV book'], ['PLV-03', null, 'fuse', { scheme: 'Contractor A default' }, 'PLV book'], ['PLV-02', 'PLV-02', 'report', { format: 'plv-book' }, 'PLV book']], 6, 'P1 PLB Kestrel');

// another tenant's standards (never listed, never applicable here)
const OTHER = { editors: ['Contractor C planner'], viewers: [] as string[] };
export const FOREIGN: StandardDef[] = [
  { id: 'cc-eng', name: 'Contractor C Engineering', level: 'company', tenant: 'Contractor C', version: '1.0.0', effective: '2026-01-01', owner: 'Contractor C', sources: [], rights: OTHER, rules: [], bindings: [], tests: [] },
  { id: 'cc-pfdd', name: 'Contractor C PFDD', level: 'project', tenant: 'Contractor C', version: '0.1.0', effective: '2026-05-01', owner: 'Contractor C', sources: [], rights: OTHER, rules: [], bindings: [], tests: [] },
];

export const LIBRARY: StandardDef[] = [COMPANY, REPORT_STD, DSV_STD, HLV_STD, PLV_STD, CLIENT, CLIENT_14, PFCC_STD, PFCC_STD_13, PFCC_STD_11, PFDD_STD, ...FOREIGN];

// project versions and the standard version each pins (a project never follows a new version by itself)
export const PINS = [
  { project: 'PFCC Phase E', version: 'Update 14', std: 'pfcc-contract', pinned: '1.2.0', since: '2026-09-15' },
  { project: 'PFCC Phase F', version: 'Update 9', std: 'pfcc-contract', pinned: '1.2.0', since: '2026-09-15' },
  { project: 'PFDD tender', version: 'Update 1', std: 'pfdd-contract', pinned: '0.9.0-draft', since: '2026-09-02' },
  { project: 'P1 PFBB DSV Petrel', version: 'Final', std: 'opb-client', pinned: '1.4.2', since: '2025-12-20', closed: true },
];

// Fuse metric sets the checks bind to (names of the installed Fuse library, analysis/quality/fuseLibrary.js)
export const DCMA_NAMES = ['1. Logic', '2. Leads', '3. Lags', '4. SS/FF Relations', '4. SF Relations', '5. Hard Constraint', '6. High Float', '7. Negative Float',
  '8. High Duration', '9. Invalid Forecast Dates', '9. Invalid Actual Dates', '10. Resources', '11. Missed Activities', '12. Critical Path Test', '13. CPLI', '14. BEI'];
export const SCHEMES: Record<string, string[]> = {
  'Contractor A default': ['Missing Logic', 'Logic Density™', 'Critical', 'Hard Constraints', 'Negative Float', 'Insufficient Detail™', 'Number of Lags', 'Number of Leads', 'Merge Hotspot', '6. High Float'],
  'Operator B DWTS 2026': [...DCMA_NAMES, 'Missing Logic', 'Merge Hotspot'],
};

// the add-in builds: one core, one build per client (board 70)
export const BUILDS: BuildSpec[] = [
  { id: 'opb-contract', name: 'Solvarium Contract for Operator B', core: '2026.10', tenant: 'Contractor A', base: { id: 'opb-client', version: '2.0.0' },
    packs: [{ id: 'pfcc-contract', version: '1.2.0' }, { id: 'pfdd-contract', version: '0.9.0-draft' }, { id: 'report-std', version: '1.0.0' }, { id: 'hlv-book', version: '1.0.0' }],
    storage: 'tenant Contractor A / Operator B', ribbon: ['Solvarium', 'Field', 'Contract'] },
  { id: 'ca-fleet', name: 'Solvarium Field for Contractor A fleet', core: '2026.10', tenant: 'Contractor A', base: { id: 'ca-eng', version: '3.1.0' },
    packs: [{ id: 'dsv-book', version: '1.0.0' }, { id: 'hlv-book', version: '1.0.0' }, { id: 'plv-book', version: '1.0.0' }, { id: 'report-std', version: '1.0.0' }],
    storage: 'tenant Contractor A', ribbon: ['Solvarium', 'Field'] },
];

// pipeline lengths of the scope tree (km) where the book typed a rounded quantity: the ADJ-01 rounding works them out
export const SCOPE_KM: Record<string, number> = { 'PC-20': 12.4, 'PC-22': 10.3 };

// the schedules that can drive a CD (ids as contractDemo.ts PFCC.sources); the driver = the latest approved DWTS
export const SOURCES: DriverSource[] = [
  { id: 'p6', label: 'P6 R14', file: 'PFCC_DWTS_R14.xer', approved: '2026-09-02' },
  { id: 'p6r13', label: 'P6 R13', file: 'PFCC_DWTS_R13.xer', approved: '2026-08-05' },
  { id: 'spider', label: 'Spider', file: 'PFCC_PhEF.json' },
  { id: 'excel', label: 'Excel', file: 'P3-HLV_Condor_2WLA_R0.xlsm' },
  { id: 'airl', label: 'AIRL', file: 'AIRL levelled plan' },
];
// schedule check facts of the driver (Fuse / DCMA results, % of activities)
export const FACTS: Record<string, number> = { highFloat: 12, missingLogic: 3.1, openEnds: 0, hardConstraints: 2, lags: 4, leads: 0 };
// the project versions a standard applies to: their base standard (the state before Apply) and the phases they hold
export const TARGETS = {
  E: { project: 'PFCC Phase E', version: 'Update 14', phases: ['E'], base: { id: 'ca-eng', version: '3.1.0' } },
  F: { project: 'PFCC Phase F', version: 'Update 9', phases: ['F'], base: { id: 'ca-eng', version: '3.1.0' } },
};
// one standard over many sources (board 69): each run reads its own schedule as the driver; two cannot be solved and stay as rows with their error
export const RUN_SOURCES = [
  { id: 'e-p6', label: 'Phase E · P6 R14', field: 'PFCC', phases: ['E'], driver: 'p6' },
  { id: 'f-p6', label: 'Phase F · P6 R14', field: 'PFCC', phases: ['F'], driver: 'p6' },
  { id: 'ef-spider', label: 'Phase E/F · Spider json', field: 'PFCC', phases: ['E', 'F'], driver: 'spider' },
  { id: 'condor', label: 'Condor 2WLA · Excel R0', field: 'PFCC', phases: ['F'], driver: 'excel', note: 'AIRL stale' },
  { id: 'e-r13', label: 'Phase E · P6 R13', field: 'PFCC', phases: ['E'], driver: 'p6r13', calendar: 'PFCC 7d', calendars: ['PFCC 6d'] },
  { id: 'pfdd', label: 'PFDD tender', field: 'PFDD', phases: [], driver: 'p6' },
];
