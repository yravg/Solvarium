// Synthetic EPC sample schedule for docs/design/p6-classic-chrome-canvas/ (zero client names).
export const SAMPLE_PROJECT = {
  code: 'HTE-2026',
  name: 'Harbor Terminal Expansion — Phase 2',
  user: 'Planner (Lead)',
  dataDate: '2026-11-16',
  dataDateDisplay: '16-Nov-26',
  duration: '148d',
  bac: '$4.82M',
  overloads: '3 over',
  finishDate: '12-Jun-27',
  engine: 'WASM',
  selectedId: 'A1040',
  selectedName: 'Quay Wall Sheet Piling — Berth B',
  selectedWbs: 'HTE.2.1 Marine Civil Works',
  selectedCalendar: '6d Marine Standard (10h/d)',
  activities: [
    { kind: 'wbs', lvl: 0, id: 'HTE-2026', name: 'Harbor Terminal Expansion — Phase 2', orig: '148d', rem: '94d', start: '14-Sep-26', finish: '12-Jun-27', tf: '0d', crit: true },
    { kind: 'wbs', lvl: 1, id: 'HTE.1', name: 'Site Mobilisation & Dredging', orig: '32d', rem: '0d', start: '14-Sep-26', finish: '21-Oct-26', tf: '0d', crit: false },
    { kind: 'wbs', lvl: 2, id: 'HTE.2.1', name: 'Marine Civil Works', orig: '64d', rem: '48d', start: '22-Oct-26', finish: '15-Jan-27', tf: '0d', crit: true },
    { kind: 'act', id: 'A1030', name: 'Vibro-Hammer Mobilisation', orig: '8d', rem: '0d', start: '22-Oct-26 A', finish: '31-Oct-26 A', tf: '0d', crit: false, status: 'done', pct: '100%' },
    { kind: 'act', id: 'A1040', name: 'Quay Wall Sheet Piling — Berth B', orig: '22d', rem: '14d', start: '02-Nov-26 A', finish: '02-Dec-26', tf: '0d', crit: true, status: 'inprog', pct: '36%', selected: true },
    { kind: 'act', id: 'A1050', name: 'Tie-Rod & Anchor Wall Installation', orig: '16d', rem: '16d', start: '03-Dec-26', finish: '22-Dec-26', tf: '0d', crit: true, status: 'notstart', pct: '0%' },
    { kind: 'act', id: 'A1060', name: 'Capping Beam Rebar & Pour', orig: '18d', rem: '18d', start: '23-Dec-26', finish: '15-Jan-27', tf: '6d', crit: false, status: 'notstart', pct: '0%' },
    { kind: 'ms', id: 'M1070', name: 'Berth B Marine Structure Ready', orig: '0d', rem: '0d', start: '15-Jan-27', finish: '15-Jan-27', tf: '0d', crit: true, status: 'notstart', pct: '0%' },
  ],
  predecessors: [
    { id: 'A1030', name: 'Vibro-Hammer Mobilisation', rel: 'FS', lag: '0d', driving: true, freeFloat: '0d' },
    { id: 'A1025', name: 'Bathymetric Survey & Clearances', rel: 'SS', lag: '2d', driving: false, freeFloat: '4d' },
  ],
  successors: [
    { id: 'A1050', name: 'Tie-Rod & Anchor Wall Installation', rel: 'FS', lag: '0d', driving: true, freeFloat: '0d' },
    { id: 'A1060', name: 'Capping Beam Rebar & Pour', rel: 'SS', lag: '10d', driving: false, freeFloat: '6d' },
  ],
  resources: [
    { id: 'CRN-120T', name: 'Crawler Crane 120T (Barge)', role: 'Heavy Lift', budUnits: '220h', actUnits: '80h', remUnits: '140h', rate: '$380/h' },
    { id: 'CREW-PIL', name: 'Marine Piling Crew (6-man)', role: 'Civil Crew', budUnits: '1320h', actUnits: '480h', remUnits: '840h', rate: '$95/h' },
  ],
  propertyGrid: [
    {
      category: 'General',
      rows: [
        ['Activity ID', 'A1040'],
        ['Activity Name', 'Quay Wall Sheet Piling — Berth B'],
        ['Activity Type', 'Task Dependent'],
        ['Duration Type', 'Fixed Duration & Units'],
        ['WBS Code', 'HTE.2.1 Marine Civil Works'],
        ['Calendar', '6d Marine Standard (10h/d)'],
      ],
    },
    {
      category: 'Dates & Float',
      rows: [
        ['Actual Start', '02-Nov-26 07:00'],
        ['Early Finish', '02-Dec-26 17:00'],
        ['Original Duration', '22d'],
        ['Remaining Duration', '14d'],
        ['Total Float', '0d (Critical)'],
        ['Free Float', '0d'],
      ],
    },
    {
      category: 'Cost & Earned Value',
      rows: [
        ['Budgeted Total Cost', '$209,000'],
        ['Actual Total Cost', '$76,000'],
        ['Remaining Cost', '$133,000'],
        ['Schedule % Complete', '36.4%'],
      ],
    },
  ],
};
