// Riverside · 30 risk figures exactly as the Risk, Exposure and CostRisk boards draw them (design note s4).
// Screens show these before any run on the demo project. Money is index / placeholder only.

export interface DemoRiskRunMeta {
  iterations: number;
  seed: number;
  delta: number;
  window: number;
  converged: boolean;
}

export interface DemoRiskPath {
  n: number;
  path: string;
  terminal: string;
  remaining: number;
  tf: number;
  index: number;
  flag?: 'critical' | 'hidden';
}

export interface DemoRegisterRow {
  id: string;
  title: string;
  acts: string[];
  prob: number;
  postProb: number;
  o?: number;
  ml?: number;
  p?: number;
  weather?: boolean;
  owner: string;
  due: string;
  mitigation: string;
  score: number;
  postScore: number;
  status: string;
}

export interface DemoProposedRisk {
  id: string;
  kind: string;
  text: string;
  acts: string[];
}

export const DEMO_RUN: DemoRiskRunMeta = { iterations: 5000, seed: 42, delta: 0.4, window: 1000, converged: true };

export const DEMO_CONF = {
  cols: ['M060 Handover', 'M040 Structure', 'M050 Mech. compl.'],
  rows: [
    ['P10', '03/12 11:30', '22/10 15:00', '08/11 14:20'], ['P20', '05/12 09:15', '23/10 16:10', '11/11 10:30'],
    ['P30', '06/12 12:40', '24/10 14:40', '12/11 11:10'], ['P40', '09/12 10:05', '25/10 11:20', '13/11 10:40'],
    ['P50', '09/12 16:20', '25/10 16:50', '13/11 16:05'], ['P60', '10/12 14:10', '28/10 13:30', '14/11 15:50'],
    ['P70', '11/12 15:45', '29/10 10:45', '15/11 16:30'], ['P80', '12/12 16:30', '29/10 16:40', '19/11 11:40'],
    ['P90', '17/12 13:50', '31/10 12:15', '20/11 15:20'],
  ] as Array<[string, string, string, string]>,
  cpm: ['06/12 17:00', '24/10 17:00', '11/11 17:00'],
  detP: 36,
  contract: ['29/11 · LD 05/12', '25/10 17:00', '15/11 17:00'],
  meet: [['M060 contract', 0.08], ['M060 LD date', 0.24], ['M040', 0.51], ['M050', 0.71]] as Array<[string, number]>,
};

export const DEMO_EVENTS: Array<[string, string, number]> = [
  ['R-09 MEP design change', 'A1220 MEP second fix · p 40%', 0.36], ['R-14 Commissioning defects', 'A1260 Commissioning · p 35%', 0.29],
  ['R-02 Wet weather on cladding', 'A1200 Cladding · p 45%', 0.21], ['R-05 Utility connection slips', 'A1240 External works · p 30%', 0.13],
  ['R-11 Wind on roof sheeting', 'A1210 Roof sheeting · p 30%', 0.07], ['R-16 O&M manuals late', 'A1290 Documentation · p 25%', 0.04],
];

export const DEMO_SSI: Array<[string, string, number]> = [
  ['A1220 MEP second fix', '12 / 15 / 21 · CI 61%', 0.34], ['A1260 Commissioning', '6 / 8 / 13 · CI 61%', 0.27],
  ['A1200 Cladding', '6 / 8 / 13 · CI 35%', 0.17], ['A1250 Testing', '4 / 5 / 8 · CI 61%', 0.12],
  ['A1240 External works', '11 / 15 / 20 · CI 27%', 0.10], ['A1230 Fit-out', '14 / 17 / 21 · CI 11%', 0.04],
];

export const DEMO_PATHS: DemoRiskPath[] = [
  { n: 1, path: 'A1220 › A1250 › A1260 › A1270 › A1290 › A1300', terminal: 'A1300 Handover', remaining: 39, tf: 0, index: 0.61, flag: 'critical' },
  { n: 2, path: 'A1200 › A1240 › A1270 › A1290 › A1300', terminal: 'A1300 Handover', remaining: 34, tf: 5, index: 0.27, flag: 'hidden' },
  { n: 3, path: 'A1200 › M040 › A1230 › A1290 › A1300', terminal: 'A1300 Handover', remaining: 30, tf: 9, index: 0.08 },
  { n: 4, path: 'A1210 › A1230 › A1270 › A1300', terminal: 'A1300 Handover', remaining: 29, tf: 10, index: 0.03 },
];

// Risk register (Exposure board). imp = most-likely impact wd for the 5×5 map; prob/post in %.
export const DEMO_REGISTER: DemoRegisterRow[] = [
  { id: 'R-09', title: 'MEP design change after freeze', acts: ['A1220'], prob: 40, postProb: 20, o: 2, ml: 5, p: 9, owner: 'Design manager', due: '25/10', mitigation: 'Freeze sign-off before second fix', score: 9, postScore: 6, status: 'accepted' },
  { id: 'R-14', title: 'Commissioning defects on plant', acts: ['A1260'], prob: 35, postProb: 20, o: 2, ml: 4, p: 8, owner: 'MEP lead', due: '15/11', mitigation: 'Witnessed pre-commissioning tests', score: 6, postScore: 4, status: 'accepted' },
  { id: 'R-02', title: 'Wet weather stops cladding', acts: ['A1200'], prob: 45, postProb: 45, weather: true, owner: 'Site manager', due: '—', mitigation: 'Modelled from hindcast v1', score: 8, postScore: 8, status: 'accepted' },
  { id: 'R-05', title: 'Utility connection date slips', acts: ['A1240'], prob: 30, postProb: 15, o: 3, ml: 6, p: 12, owner: 'Planner', due: '25/10', mitigation: 'Early application, weekly chase', score: 9, postScore: 6, status: 'accepted' },
  { id: 'R-19', title: 'Barge standby beyond weather allowance', acts: ['A1240'], prob: 45, postProb: 45, weather: true, owner: 'Marine lead', due: '—', mitigation: 'Modelled from hindcast v1', score: 8, postScore: 8, status: 'accepted' },
  { id: 'R-11', title: 'Wind stops roof sheeting', acts: ['A1210'], prob: 30, postProb: 30, o: 1, ml: 2, p: 4, owner: 'Roofing lead', due: '—', mitigation: 'Accepted · weekend catch-up', score: 6, postScore: 6, status: 'accepted' },
  { id: 'R-16', title: 'O&M manuals late for handover', acts: ['A1290'], prob: 25, postProb: 10, o: 1, ml: 3, p: 6, owner: 'Doc. controller', due: '22/11', mitigation: 'Manual tracker from 01/11', score: 4, postScore: 2, status: 'accepted' },
];
// Heatmap cells as drawn: row (VH..VL) → col (<2 .. 20+) → ids.
export const DEMO_HEAT: Record<string, string[]> = { 'H:1': ['R-02', 'R-19'], 'M:1': ['R-14', 'R-11'], 'M:2': ['R-09', 'R-05'], 'L:1': ['R-16'] };

export const DEMO_PROPOSED: DemoProposedRisk[] = [
  { id: 'P-01', kind: 'near-critical path', text: 'Path A1200 › A1240 › A1270 can close its +5 wd float (index 27%)', acts: ['A1200', 'A1240'] },
  { id: 'P-02', kind: 'constrained milestone', text: 'M040 Structure complete carries FNLT 25/10 and meets it in 51% of iterations', acts: ['A1200', 'A1210'] },
  { id: 'P-03', kind: 'resource conflict', text: 'MEP crew over-allocated in weeks 44–45 (A1220 and A1230 overlap)', acts: ['A1220', 'A1230'] },
];

// Demo run on the engine's construction dataset: Riverside register rows mapped by activity name.
export const DEMO_ACT_MAP: Record<string, string> = { A1200: 'A18', A1210: 'A17', A1220: 'A25', A1230: 'A26', A1240: 'A28', A1250: 'A29', A1260: 'A29', A1290: 'A29' };

export const DEMO_LD = {
  hist: [[1200, 93, 'b'], [1400, 108, 'r', 'P50'], [950, 73, 'r'], [700, 54, 'r', 'P80'], [300, 23, 'r', 'P90'], [250, 19, 'r'], [125, 10, 'r'], [75, 6, 'r']] as Array<[number, number, string, string?]>,
  bins: ['0', '1–2', '3–4', '5–6', '7–8', '9–10', '11–12', '13+'],
  rows: [['P50', '0 d · none', 2], ['P80', 2, 5], ['P90', 4, 8]] as Array<[string, string | number, number]>,
  pLd: ['49%', '76%'] as [string, string],
};
export const DEMO_STANDBY = { revs: [['rev 05', 62, 18, '#A3A3A3'], ['rev 06', 69, 20, '#4A6E62'], ['rev 07', 76, 22, '#171717']] as Array<[string, number, number, string]>, p: [4, 8, 11] };
// Acceleration options for the exposure comparison (T-51-03), demo values in k; P80 whole-works LD-days = 5.
export const DEMO_ACCEL = { p80Days: 5, options: [{ name: 'Extra crew on A1240', saved: 3, price: 20 }, { name: 'Second barge', saved: 6, price: 75 }, { name: 'Weekend working', saved: 2, price: 10 }] };
export const DEMO_WEATHER = { months: [['Sep', '71%'], ['Oct', '58%'], ['Nov', '44%'], ['Dec', '36%'], ['Jan', '33%']] as Array<[string, string]>, down: [6, 11] as [number, number], net: [2, 7] as [number, number], allowance: 4 };

export const DEMO_COST = {
  rows: [
    ['A1200', 'Cladding', 8, 6.4, 9.0, 'R-03'], ['A1210', 'Roof sheeting', 5, 4.0, 5.5, 'R-03'], ['A1220', 'MEP second fix', 14, 11.2, 14.0, 'R-01'],
    ['A1230', 'Fit-out', 12, 9.6, 10.5, null], ['A1240', 'External works', 10, 5.0, 6.0, 'R-04'], ['A1250', 'Testing', 5, 3.0, 2.0, null],
    ['A1260', 'Commissioning', 6, 4.8, 3.5, 'R-02'], ['A1270', 'Snagging', 4, 2.4, 1.0, null], ['A1290', 'Documentation', 3, 1.2, 0.9, null],
    ['A1300', 'Handover (M060)', 0, null, 0.0, null],
  ] as Array<[string, string, number, number | null, number, string | null]>,
  events: [['R-01', 'Late MEP equipment · A1220', '40%', '+3.5', '+3–6 wd'], ['R-02', 'Commissioning re-test · A1260', '30%', '+2.0', '+2–4 wd'],
    ['R-03', 'Weather on envelope · A1200, A1210', '35%', '+1.5', '+2–5 wd'], ['R-04', 'Ground conditions · A1240', '20%', '+1.2', '+1–3 wd']] as Array<[string, string, string, string, string]>,
  p: { budget: 100, p50: 104, p80: 109, p90: 113, pBudget: 0.14 },
  jcl: { date: '12/12/2024 17:00', budget: 109, value: 0.71, table: [['09/12 17:00', '35%', '48%', '50%'], ['12/12 17:00', '46%', '71%', '77%'], ['17/12 17:00', '47%', '75%', '83%']], budgets: [104, 109, 113] },
  ld: [['Determ.', '06/12', 1], ['P50', '09/12', 2], ['P80', '12/12', 5], ['P90', '17/12', 8]] as Array<[string, string, number]>,
  late: [['on time', 24, '#2F6B4F'], ['1–2', 29, '#C08A1E'], ['3–5', 28, '#C08A1E'], ['6–8', 11, '#C2410C'], ['9+', 8, '#C2410C']] as Array<[string, number, string]>,
};

export const DEMO_SCATTER: Array<[number, number, number]> = [[489.6,84.9,0],[361.4,88.9,0],[214.6,179.7,1],[206.7,143.4,1],[419.8,104,0],[180.8,116.7,1],[90.1,167.3,1],[239.8,136,1],[426.8,152.5,0],[265.4,126,1],[202.7,155.9,1],[325.2,161.6,1],[186.8,157.7,1],[282.6,127.7,1],[518.4,41.5,0],[339.1,144.5,1],[385.1,136.6,0],[492.8,49.1,0],[73.4,190.4,1],[286.9,147.4,1],[192.7,178,1],[362.8,134.3,1],[94.3,164.5,1],[399,44.1,0],[314.1,140.6,1],[220.6,159.9,1],[347.5,70.7,0],[447.7,110.8,0],[378.1,86.9,0],[343.3,181.5,1],[305.7,141.1,1],[461.6,109.9,0],[341.9,111.6,1],[454.6,72.7,0],[412.9,51.7,0],[392,78.8,0],[278.3,134.9,1],[515.2,74.7,0],[344.7,120.9,1],[271.9,193.9,1],[502.4,133.6,0],[216.6,105.7,1],[52.5,166.8,1],[244,186.8,1],[354.4,142.3,1],[304,146.3,1],[355.8,31.4,0],[194.7,129.4,1],[226.9,153.7,1],[77.6,188.6,1],[254.7,114.2,1],[328,108.2,1],[364.2,157.1,1],[483.2,109.1,0],[360,120.1,1],[329.4,104.9,1],[60.9,113.3,1],[323.8,97.3,1],[326.6,121.8,1],[184.8,163.4,1],[69.2,169.1,1],[496,154.8,0],[229.1,154.2,1],[433.7,56.7,0],[315.5,125.1,1],[293.3,149.1,1],[252.6,153.1,1],[295.4,131.9,1],[235.5,122.6,1],[309.9,115.8,1],[165.9,167.9,1],[318.3,118.4,1],[289,76.7,0],[284.7,90.9,0],[473.6,68.6,0],[340.5,103.2,1],[299.7,162.2,1],[250.5,158.2,1],[256.9,159.4,1],[208.6,148.5,1],[480,128.5,0],[81.7,172.6,1],[196.7,176.2,1],[188.8,158.8,1],[346.1,33.9,0],[200.7,185,1],[291.1,138.8,1],[499.2,39,0],[231.2,192.1,1],[351.7,135.4,1],[468.5,107.4,0],[297.6,165.1,1],[308.5,99.8,1],[218.6,141.7,1],[237.6,115,1],[307.1,117.5,1],[333.6,151.4,1],[204.7,112.5,1],[261.2,162.8,1],[233.3,93,0],[319.7,99,1],[56.7,106.6,1],[316.9,82.8,0],[267.6,139.4,1],[367,36.5,0],[322.4,148,1],[405.9,28.9,0],[182.8,170.9,1],[357.2,130.2,1],[65,165.6,1],[330.8,102.3,1],[476.8,142.8,0],[246.2,144,1],[337.7,145.1,1],[311.3,152,1],[371.1,59.3,0],[224.8,126.8,1],[210.6,140,1],[138.1,150.8,1],[440.7,64.3,0],[85.9,160.5,1],[263.3,96.4,1],[336.4,61.8,0],[248.3,166.2,1],[48.3,163.9,1],[276.2,124.3,1],[301.8,123.4,1],[486.4,137.7,0],[350.3,66.6,0],[348.9,46.6,0],[269.7,131,1],[274,145.7,1],[505.6,137.1,0],[241.9,156.5,1],[312.7,138.3,1],[358.6,101.5,1],[512,54.2,0],[212.6,183.3,1],[259,155.4,1],[280.4,98.1,1],[335,161.1,1],[222.6,100.6,1],[198.7,132.7,1],[365.6,150.2,1],[190.8,146.8,1],[332.2,95,0],[353,149.7,1],[508.8,80.8,0],[321,119.2,1],[110.3,174.4,1]]; // [x, y, meets both] as drawn
