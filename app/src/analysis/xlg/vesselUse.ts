// F156 vessel utilisation and F157 SIMOPS windows (XLG-234, boards 18-19; Rust port engine-rs crate solvarium-xlg, module vessels).
// Both read the output of tracks.js vesselTracks, so the numbers are the ones the Vessel movement map shows. Pure: no Date, no DOM.
//
// vesselUtilisation({ tracks, period = 7, rates = {} }) -> { periods: [{ from, to }], vessels: [{ id, periods: [Use], total }] }
// simopsWindows(simops) -> [{ id, platform, from, to, days, kind, vessels, standby }]
// Refusals (Error): period not an integer >= 1, a rate that is not a number, simops days not integers.

import { requireAnalysisWasm, wasmVesselUtilisation } from '../../engine/analysisWasmBridge.ts';

export type VesselDayState = 'work' | 'transit' | 'standby' | 'idle';

export interface VesselTrackDay {
  day: number;
  state: VesselDayState | string;
  [k: string]: unknown;
}

export interface VesselTrackEntry {
  id: string;
  days: VesselTrackDay[];
  [k: string]: unknown;
}

export interface VesselUseStats {
  work: number;
  transit: number;
  standby: number;
  idle: number;
  days: number;
  pct: Record<VesselDayState, number>;
}

export interface VesselTotalStats extends VesselUseStats {
  onHire: number;
  workPct: number;
  cost: number;
}

export interface VesselUtilisationResult {
  periods: Array<{ from: number; to: number }>;
  vessels: Array<{ id: string; periods: VesselUseStats[]; total: VesselTotalStats }>;
}

export interface SimopsDayInput {
  day: number;
  platform: string;
  kind: string;
  vessels: string[];
  standby: string[];
}

export interface SimopsWindow {
  id: string;
  platform: string;
  from: number;
  to: number;
  days: number;
  kind: string;
  vessels: string[];
  standby: string[];
}

const r1 = (x: number): number => Math.round(x * 10) / 10;
const STATES: readonly VesselDayState[] = ['work', 'transit', 'standby', 'idle'];
const use = (n: Record<VesselDayState, number>, days: number): VesselUseStats => ({
  ...n,
  days,
  pct: Object.fromEntries(STATES.map((s) => [s, days ? r1((100 * n[s]) / days) : 0])) as Record<VesselDayState, number>,
});

const STATE_CODE: Record<string, number> = { work: 0, transit: 1, standby: 2, idle: 3 };

export function vesselUtilisation({ tracks, period = 7, rates = {} }: { tracks?: { vessels?: VesselTrackEntry[] } | null; period?: number; rates?: Record<string, number> }): VesselUtilisationResult {
  if (!Number.isInteger(period) || period < 1) throw new Error('period must be an integer >= 1');
  const vs = (tracks && tracks.vessels) || [], n = vs.reduce((m, v) => Math.max(m, v.days.length), 0), d0 = n ? vs.find((v) => v.days.length)!.days[0].day : 0;
  const periods: Array<{ from: number; to: number }> = [];
  for (let k = 0; k < n; k += period) periods.push({ from: d0 + k, to: d0 + Math.min(n, k + period) - 1 });

  for (const v of vs) {
    const rate = rates[v.id] ?? 0;
    if (typeof rate !== 'number' || !Number.isFinite(rate)) throw new Error(`rate of ${v.id} must be a number`);
  }

  if (vs.length > 0) {
    const vesselLens = new Uint32Array(vs.length);
    const rateArr = new Float64Array(vs.length);
    let totalDays = 0;
    for (let i = 0; i < vs.length; i++) {
      vesselLens[i] = vs[i].days.length;
      rateArr[i] = rates[vs[i].id] ?? 0;
      totalDays += vs[i].days.length;
    }
    const statesFlat = new Uint8Array(totalDays);
    let pos = 0;
    for (let i = 0; i < vs.length; i++) {
      const ds = vs[i].days;
      for (let j = 0; j < ds.length; j++) statesFlat[pos++] = STATE_CODE[ds[j].state] ?? 3;
    }
    const raw = requireAnalysisWasm('vesselUtilisation', wasmVesselUtilisation(statesFlat, vesselLens, rateArr, period), new Float64Array(1 + vs.length * (periods.length * 9 + 12)));
    const nP = raw[0] | 0;
    let cursor = 1;
    const vessels = vs.map((v) => {
      const ps: VesselUseStats[] = new Array(nP);
      for (let pi = 0; pi < nP; pi++) {
        ps[pi] = {
          work: raw[cursor],
          transit: raw[cursor + 1],
          standby: raw[cursor + 2],
          idle: raw[cursor + 3],
          days: raw[cursor + 4],
          pct: {
            work: raw[cursor + 5],
            transit: raw[cursor + 6],
            standby: raw[cursor + 7],
            idle: raw[cursor + 8],
          },
        };
        cursor += 9;
      }
      const total: VesselTotalStats = {
        work: raw[cursor],
        transit: raw[cursor + 1],
        standby: raw[cursor + 2],
        idle: raw[cursor + 3],
        days: raw[cursor + 4],
        pct: {
          work: raw[cursor + 5],
          transit: raw[cursor + 6],
          standby: raw[cursor + 7],
          idle: raw[cursor + 8],
        },
        onHire: raw[cursor + 9],
        workPct: raw[cursor + 10],
        cost: raw[cursor + 11],
      };
      cursor += 12;
      return { id: v.id, periods: ps, total };
    });
    return { periods, vessels };
  }
  return { periods, vessels: [] };
}

export function simopsWindows(simops: Array<SimopsDayInput | unknown> = []): SimopsWindow[] {
  const wins: SimopsWindow[] = [], open = new Map<string, SimopsWindow>();
  for (const raw of simops) {
    const s = raw as SimopsDayInput;
    if (!Number.isInteger(s.day)) throw new Error('simops day must be an integer');
    const key = [s.platform, s.kind, s.vessels.join('+'), s.standby.join('+')].join('|'), w = open.get(key);
    if (w && w.to === s.day - 1) { w.to = s.day; w.days++; continue; }
    const nw: SimopsWindow = { id: '', platform: s.platform, from: s.day, to: s.day, days: 1, kind: s.kind, vessels: s.vessels.slice(), standby: s.standby.slice() };
    wins.push(nw); open.set(key, nw);
  }
  return wins.map((w, i) => ({ w, i })).sort((a, b) => a.w.from - b.w.from || a.i - b.i).map(({ w }, i) => ({ ...w, id: 'S' + String(i + 1).padStart(2, '0') }));
}
