// Shared synthetic sample schedule for Classic Primavera P6 Table & Gantt Canvas.
// Fictional project: "Meranti Terminal Tie-In — Update 14" (zero client names, zero lorem ipsum).
// 5-level WBS hierarchy (L0..L4) so every Classic P6 WBS band, bar, milestone, baseline, and logic link is represented.

export const SAMPLE_PROJECT = {
  code: 'MRTI-U14',
  name: 'Meranti Terminal Tie-In — Update 14',
  dataDate: '2026-11-16',
  dataDateDisplay: '16-Nov-26 08:00',
  dataDatePct: 48, // % along visible 8-week Gantt window (12-Oct-26 .. 14-Dec-26)
  forecastFinish: '10-Dec-26',
  totalActivities: 148,
  criticalCount: 19,
  p6SkinDefault: 'classic',
};

// Flat ordered rows showing L0..L4 WBS bands + realistic activities & milestones
// xStart/xEnd/xActEnd/xBlStart/xBlEnd are % across the Gantt track (0..100)
export const SAMPLE_ROWS = [
  {
    kind: 'wbs', level: 0, code: 'MRTI-U14', name: 'Meranti Terminal Tie-In — Update 14',
    origDur: '52d', remDur: '24d', start: '12-Oct-26 A', finish: '10-Dec-26', tf: '-5d', cost: '$584,000',
    xStart: 4, xEnd: 92, expanded: true,
  },
  {
    kind: 'wbs', level: 1, code: '1.1', name: 'Engineering & Shop Fabrication',
    origDur: '34d', remDur: '6d', start: '12-Oct-26 A', finish: '24-Nov-26', tf: '-5d', cost: '$224,000',
    xStart: 4, xEnd: 62, expanded: true,
  },
  {
    kind: 'act', rowNum: 1, id: 'MT-1010', wbs: '1.1', name: 'Final Tie-In Isometric AFC Issue',
    origDur: '10d', remDur: '0d', start: '12-Oct-26 A', finish: '23-Oct-26 A', tf: '0d', cost: '$48,000',
    status: 'complete', critical: false,
    xStart: 4, xActEnd: 22, xEnd: 22, xBlStart: 4, xBlEnd: 22,
  },
  {
    kind: 'wbs', level: 2, code: '1.1.2', name: 'Piping Spool Prefabrication',
    origDur: '22d', remDur: '6d', start: '26-Oct-26 A', finish: '24-Nov-26', tf: '-5d', cost: '$176,000',
    xStart: 24, xEnd: 62, expanded: true,
  },
  {
    kind: 'act', rowNum: 2, id: 'MT-1020', wbs: '1.1.2', name: '24-inch Spool Prefab & NDT (Shop B)',
    origDur: '18d', remDur: '6d', start: '26-Oct-26 A', finish: '24-Nov-26', tf: '-5d', cost: '$124,000',
    status: 'in_progress', critical: true, selected: true,
    xStart: 24, xActEnd: 48, xEnd: 62, xBlStart: 22, xBlEnd: 54,
  },
  {
    kind: 'act', rowNum: 3, id: 'MT-1030', wbs: '1.1.2', name: 'Pipe Support Steel Galvanizing',
    origDur: '12d', remDur: '5d', start: '02-Nov-26 A', finish: '21-Nov-26', tf: '4d', cost: '$52,000',
    status: 'in_progress', critical: false,
    xStart: 32, xActEnd: 48, xEnd: 58, xBlStart: 32, xBlEnd: 55,
  },
  {
    kind: 'wbs', level: 3, code: '1.1.2.1', name: 'Offshore Tie-In Execution Package',
    origDur: '28d', remDur: '12d', start: '29-Oct-26 A', finish: '09-Dec-26', tf: '-5d', cost: '$248,000',
    xStart: 28, xEnd: 88, expanded: true,
  },
  {
    kind: 'wbs', level: 4, code: '1.1.2.1.1', name: 'Hot-Tap & Hydrotest Loop A',
    origDur: '12d', remDur: '12d', start: '25-Nov-26', finish: '09-Dec-26', tf: '-5d', cost: '$160,000',
    xStart: 63, xEnd: 88, expanded: true,
  },
  {
    kind: 'act', rowNum: 4, id: 'MT-1050', wbs: '1.1.2.1.1', name: 'Night-Shift Hot-Tap Tie-In (22:00-06:00)',
    origDur: '4d', remDur: '4d', start: '25-Nov-26', finish: '29-Nov-26', tf: '-5d', cost: '$96,000',
    status: 'not_started', critical: true,
    xStart: 63, xActEnd: 63, xEnd: 72, xBlStart: 56, xBlEnd: 65,
  },
  {
    kind: 'act', rowNum: 5, id: 'MT-1060', wbs: '1.1.2.1.1', name: 'Hydrotest & Reinstatement Loop A',
    origDur: '8d', remDur: '8d', start: '30-Nov-26', finish: '09-Dec-26', tf: '-5d', cost: '$64,000',
    status: 'not_started', critical: true,
    xStart: 73, xActEnd: 73, xEnd: 88, xBlStart: 66, xBlEnd: 81,
  },
  {
    kind: 'act', rowNum: 6, id: 'MT-1065', wbs: '1.1.2.1.1', name: 'Valve Actuator Cold-Loop Calibration',
    origDur: '5d', remDur: '5d', start: '26-Nov-26', finish: '02-Dec-26', tf: '6d', cost: '$28,000',
    status: 'not_started', critical: false,
    xStart: 65, xActEnd: 65, xEnd: 76, xBlStart: 64, xBlEnd: 75,
  },
  {
    kind: 'mile', rowNum: 7, id: 'MT-1070', wbs: '1.1.2.1.1', name: 'Mechanical Completion Certificate',
    origDur: '0d', remDur: '0d', start: '10-Dec-26', finish: '10-Dec-26', tf: '-5d', cost: '$0',
    status: 'not_started', critical: true,
    xStart: 91, xEnd: 91, xBlStart: 84, xBlEnd: 84,
  },
];

export const SAMPLE_TIMESCALE = {
  major: [
    { label: 'Oct 2026', widthPct: 33.3 },
    { label: 'Nov 2026', widthPct: 44.5 },
    { label: 'Dec 2026', widthPct: 22.2 },
  ],
  minor: ['12', '19', '26', '02', '09', '16', '23', '30', '07'],
  weekends: [8.5, 19.6, 30.7, 41.8, 52.9, 64.0, 75.1, 86.2],
};

export const SAMPLE_BAND_PALETTES = [
  { level: 'L0 (Project Root)', bg: '#1B3B6F', ink: '#FFFFFF', ratio: '11.04:1 AAA', token: '--p6c-wbs-l0-bg' },
  { level: 'L1 (Steel Blue)', bg: '#2E5B88', ink: '#FFFFFF', ratio: '7.08:1 AAA', token: '--p6c-wbs-l1-bg' },
  { level: 'L2 (Soft Cyan)', bg: '#D6EEF8', ink: '#0F2942', ratio: '12.32:1 AAA', token: '--p6c-wbs-l2-bg' },
  { level: 'L3 (Pale Mint)', bg: '#D9F2E1', ink: '#10331D', ratio: '11.72:1 AAA', token: '--p6c-wbs-l3-bg' },
  { level: 'L4 (Pale Cream)', bg: '#FCF3C6', ink: '#3B2E00', ratio: '11.91:1 AAA', token: '--p6c-wbs-l4-bg' },
];
