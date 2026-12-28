// F41 demo analysis inputs for Riverside · 30. One seeded generator, so every screen shows the same
// numbers. Every generated value carries demo: true and the UI shows a "demo value" tag next to it.
// Real projects never get generated values: inputsFor() returns empty inputs marked "set in project setup".
import { RIVERSIDE } from '../demo/riverside.ts';

export interface DemoValue<T = number | string> {
  value: T;
  unit?: string;
  demo: true;
}

export interface InputValueBox<T = number | string> {
  value: T | null;
  unit?: string;
  demo?: boolean;
  setup?: boolean;
}

export interface DemoRevisionEntry {
  rev: string;
  dataDate: string;
  progressPct: number;
  m060: string;
  parity: { state: 'passed'; mismatches: number } | { state: 'failed'; failed: string };
  demo: true;
}

export interface DemoContractMilestone {
  id: string;
  name: string;
  contractDate: string;
  demo: true;
}

export interface DemoEotEntry {
  id: string;
  event: string;
  claimedWd: number;
  awardedWd: number | null;
  status: string;
  demo: true;
}

export interface DemoMoneyInputs {
  unit: string;
  ldRatePerWd: DemoValue<number>;
  ldCapPct: DemoValue<number>;
  vesselDayRate: DemoValue<number>;
  indirectWeekly: DemoValue<number>;
  direct: DemoValue<number>;
  indirect: DemoValue<number>;
  normal: DemoValue<number>;
  split: { timeDependentPct: DemoValue<number>; fixedPct: DemoValue<number> };
  indirectEndMilestone: string;
}

export interface DemoCrashEntry {
  id: string;
  maxCutWd: number;
  slope: DemoValue<number> | null;
  demo: true;
}

export interface DemoThreePointEntry {
  id: string;
  min: number;
  ml: number;
  max: number;
  demo: true;
}

export interface DemoRiskEntry {
  id: string;
  title: string;
  prob: number;
  impactWd: [number, number, number];
  acts: string[];
  cost: DemoValue<number>;
  demo: true;
}

export interface DemoInputsBundle {
  seed: number;
  project: string;
  rev: string;
  dataDate: string;
  revisions: DemoRevisionEntry[];
  contract: {
    milestones: DemoContractMilestone[];
    eot: DemoEotEntry[];
    ldFrom: DemoValue<string>;
  };
  money: DemoMoneyInputs;
  crash: DemoCrashEntry[];
  threePoint: DemoThreePointEntry[];
  riskRegister: DemoRiskEntry[];
}

export interface RealProjectSetup {
  ldRatePerWd?: number | null;
  vesselDayRate?: number | null;
  indirectWeekly?: number | null;
  ldFrom?: string | null;
}

export interface RealInputsBundle {
  real: true;
  money: {
    ldRatePerWd: InputValueBox<number>;
    vesselDayRate: InputValueBox<number>;
    indirectWeekly: InputValueBox<number>;
  };
  contract: {
    ldFrom: InputValueBox<string>;
    milestones: DemoContractMilestone[];
    eot: DemoEotEntry[];
  };
  crash: DemoCrashEntry[];
  threePoint: DemoThreePointEntry[];
  riskRegister: DemoRiskEntry[];
  revisions: DemoRevisionEntry[];
}

export const DEMO_TAG = 'demo value';
export const SETUP_TAG = 'set in project setup';

function rng(seed: number): () => number { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dv = <T,>(value: T, unit?: string): DemoValue<T> => ({ value, unit, demo: true });
const r1 = (x: number): number => Math.round(x * 10) / 10;

// Parity preconditions (F02 task 1): each earlier revision fails exactly one, rev 07 passes all.
export const PARITY_PRECONDITIONS: readonly string[] = ['exported after a reschedule', 'same data date', 'levelling state matches', 'multiple-float-path setting', 'LOE and WBS-summary rules', 'hours convert on own calendar'];

export function generateDemoInputs(seed = 42): DemoInputsBundle {
  const R = rng(seed);
  const D = RIVERSIDE;
  const dataDates = ['16/07/2024 08:00', '13/08/2024 08:00', '03/09/2024 08:00', '17/09/2024 08:00', '01/10/2024 08:00', '08/10/2024 08:00', D.dataDate];
  const progress = [0, 8, 19, 31, 42, 49, 56];
  const revisions: DemoRevisionEntry[] = D.revisions.map((rev, i) => ({
    rev, dataDate: dataDates[i], progressPct: progress[i], m060: D.m060History[i],
    parity: i === D.revisions.length - 1 ? { state: 'passed', mismatches: 0 } : { state: 'failed', failed: PARITY_PRECONDITIONS[i % PARITY_PRECONDITIONS.length] },
    demo: true,
  }));
  const contract = {
    milestones: D.milestones.map((m, i) => ({ id: m.id, name: m.name, contractDate: ['09/07/2024', '13/08/2024', '17/09/2024', '25/10/2024', '15/11/2024', D.contract.contractDate][i], demo: true as const })),
    eot: [
      { id: 'EOT-01', event: 'Late access to elevation A', claimedWd: 6, awardedWd: 3, status: 'awarded', demo: true as const },
      { id: 'EOT-02', event: 'Utility diversion', claimedWd: 2, awardedWd: 1, status: 'awarded', demo: true as const },
      { id: 'EOT-03', event: 'Design change to MEP risers', claimedWd: 5, awardedWd: null, status: 'pending', demo: true as const },
    ],
    ldFrom: dv(D.contract.ldFrom),
  };
  // Money: placeholder-scaled, unit "k". Sums match RIVERSIDE.money (normal 546.5 = 410.0 + 136.5).
  const money: DemoMoneyInputs = {
    unit: 'k',
    ldRatePerWd: dv(r1(4 + R() * 4), 'k/wd'),
    ldCapPct: dv(10, '%'),
    vesselDayRate: dv(r1(10 + R() * 8), 'k/d'),
    indirectWeekly: dv(r1(136.5 / 13), 'k/week'),
    direct: dv(D.money.direct, 'k'), indirect: dv(D.money.indirect, 'k'), normal: dv(D.money.normal, 'k'),
    split: { timeDependentPct: dv(35, '%'), fixedPct: dv(65, '%') },
    indirectEndMilestone: 'M060',
  };
  const acts = (D.activities as Array<{ id: string; dur: number }>).filter(a => a.dur > 0);
  const crash: DemoCrashEntry[] = acts.map(a => {
    const maxCut = Math.max(0, Math.min(Math.floor(a.dur * 0.3), 3));
    return { id: a.id, maxCutWd: maxCut, slope: maxCut ? dv(r1(0.8 + R() * 3.2), 'k/wd') : null, demo: true as const };
  }).filter(c => c.maxCutWd > 0);
  const three: DemoThreePointEntry[] = acts.map(a => ({ id: a.id, min: r1(a.dur * (0.85 + R() * 0.1)), ml: a.dur, max: r1(a.dur * (1.15 + R() * 0.35)), demo: true as const }));
  const riskRegister: DemoRiskEntry[] = ([
    { id: 'R01', title: 'Cladding supply late', prob: 0.35, impactWd: [2, 5, 9] as [number, number, number], acts: ['A1200'], cost: dv(r1(12 + R() * 10), 'k') },
    { id: 'R02', title: 'MEP second fix rework', prob: 0.3, impactWd: [1, 3, 6] as [number, number, number], acts: ['A1220'], cost: dv(r1(8 + R() * 8), 'k') },
    { id: 'R03', title: 'Commissioning defects', prob: 0.25, impactWd: [1, 2, 5] as [number, number, number], acts: ['A1260'], cost: dv(r1(5 + R() * 6), 'k') },
    { id: 'R04', title: 'Wet weather on external works', prob: 0.4, impactWd: [1, 3, 7] as [number, number, number], acts: ['A1240'], cost: dv(r1(4 + R() * 5), 'k') },
  ]).map(r => ({ ...r, demo: true as const }));
  return { seed, project: D.name, rev: D.rev, dataDate: D.dataDate, revisions, contract, money, crash, threePoint: three, riskRegister };
}

let cache: DemoInputsBundle | null = null;
export const DEMO_INPUTS = (): DemoInputsBundle => (cache || (cache = generateDemoInputs()));

// Inputs for the open project: generated for the demo, empty ("set in project setup") for real projects.
export function inputsFor(ctx?: { isDemo?: boolean } | null, setup?: RealProjectSetup | null): DemoInputsBundle | RealInputsBundle {
  if (ctx && ctx.isDemo) return DEMO_INPUTS();
  const s = setup || {};
  const empty: InputValueBox<never> = { value: null, setup: true };
  return {
    real: true,
    money: { ldRatePerWd: s.ldRatePerWd != null ? { value: s.ldRatePerWd } : empty, vesselDayRate: s.vesselDayRate != null ? { value: s.vesselDayRate } : empty, indirectWeekly: s.indirectWeekly != null ? { value: s.indirectWeekly } : empty },
    contract: { ldFrom: s.ldFrom ? { value: s.ldFrom } : empty, milestones: [], eot: [] },
    crash: [], threePoint: [], riskRegister: [], revisions: [],
  };
}
// Label for one input value: the number, "demo value" marker, or "set in project setup".
export const inputLabel = (x: InputValueBox<unknown> | null | undefined): string | null =>
  (!x || x.value == null ? SETUP_TAG : x.demo ? DEMO_TAG : null);
