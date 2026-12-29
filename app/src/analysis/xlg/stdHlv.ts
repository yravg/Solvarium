// XLG-149..152 HLV profile of the report standard (board 58): section 5 of a heavy lift vessel's DPR. Pure; integer arithmetic (tonnes,
// hundredths of DAF, weights in 1/10,000) so the JS and the Rust port round alike, half up.
import { atMoment } from './fieldUtil.ts';
import { classRollup, DOWNTIME_CLASSES, parseCode, rowMin } from './stdCore.ts';
import {
  wasmStdHlvDowntimeFlags,
  wasmStdHlvHookup,
  wasmStdHlvLiftRegister,
  wasmStdHlvLimitWindows,
  wasmStdHlvPileRegister,
  wasmStdHlvWeightedWbs,
} from '../../engine/analysisWasmBridge.ts';

export interface HlvLiftInput {
  id: string;
  item: string;
  dry: number;
  rig: number;
  daf: number;
  cont: number;
  hook: string;
  radius: number;
  cap: number;
  status: 'planned' | 'ready' | 'set' | string;
  set?: string | null;
  coa?: string | null;
}

export interface HlvPileInput {
  id: string;
  steps: Record<string, 'C' | 'P' | 'L' | string | undefined>;
  target?: number;
  penetration?: number | null;
  blows?: number | null;
  refusal?: boolean;
}

export interface HlvHookupInput {
  platform: string;
  items: number;
  fitup: number;
  weld: number;
  visual: number;
  ndt: number;
  paint: number;
  other: [number, number];
  target: string;
}

export interface HlvWbsPlatformInput {
  id: string;
  jacket: string[];
  piles?: number;
  topside?: number;
}

export interface HlvTemplateSpec {
  platform: number;
  topside: number;
  jacket: Record<string, number> & { pile: number; piles: number };
}

export interface HlvForecastPoint {
  at: string;
  hs: number;
  wind: number;
  curr?: number | null;
}

export interface HlvLimitSpec {
  op?: string;
  hs: number;
  wind: number;
  curr?: number | null;
}

const rdiv = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b));
const hund = (x: number): number => Math.round(x * 100);

export function liftRegister(lifts: HlvLiftInput[], { flagAt = 90, from = null, to = null }: { flagAt?: number; from?: string | null; to?: string | null } = {}) {
  const f = atMoment(from) as number | null, t = atMoment(to) as number | null;
  if (lifts.length > 0) {
    const n = lifts.length;
    const dry = Float64Array.from(lifts, (l) => l.dry);
    const rig = Float64Array.from(lifts, (l) => l.rig);
    const daf = Float64Array.from(lifts, (l) => l.daf);
    const cont = Float64Array.from(lifts, (l) => l.cont);
    const cap = Float64Array.from(lifts, (l) => l.cap);
    const stSet = Uint8Array.from(lifts, (l) => (l.status === 'set' ? 1 : 0));
    const hasCoa = Uint8Array.from(lifts, (l) => (l.coa ? 1 : 0));
    const setMin = Float64Array.from(lifts, (l) => (l.set ? ((atMoment(l.set) as number | null) ?? NaN) : NaN));
    const w = wasmStdHlvLiftRegister(dry, rig, daf, cont, cap, stSet, hasCoa, setMin, flagAt, f ?? NaN, t ?? NaN);
    if (w) {
      const rows = lifts.map((l, i) => {
        const b = i * 4;
        return {
          id: l.id, item: l.item, dry: l.dry, rig: l.rig, daf: l.daf, cont: l.cont,
          hookLoad: w[b], hook: l.hook, radius: l.radius, cap: l.cap, util: w[b + 1],
          flag: w[b + 2] !== 0, status: l.status, set: l.set || null, coa: l.coa || null, blocked: w[b + 3] !== 0,
        };
      });
      const d = n * 4;
      return { rows, today: { lifts: w[d], dry: w[d + 1], hook: w[d + 2] } };
    }
  }
  const rows = lifts.map((l) => {
    const hook = rdiv((l.dry + l.rig) * hund(l.daf) * (100 + l.cont), 10000), util = rdiv(hook * 1000, l.cap) / 10;
    return {
      id: l.id, item: l.item, dry: l.dry, rig: l.rig, daf: l.daf, cont: l.cont, hookLoad: hook, hook: l.hook, radius: l.radius, cap: l.cap,
      util, flag: util > flagAt, status: l.status, set: l.set || null, coa: l.coa || null, blocked: l.status !== 'set' && !l.coa,
    };
  });
  const day = rows.filter((r) => r.status === 'set' && r.set && f != null && t != null && (atMoment(r.set) as number) >= f && (atMoment(r.set) as number) < t);
  return { rows, today: { lifts: day.length, dry: day.reduce((a, r) => a + r.dry, 0), hook: day.reduce((a, r) => a + r.hookLoad, 0) } };
}

export function setStatus<T extends { coa?: string | null; status: string }>(lift: T, status: string): { ok: true; lift: T } | { ok: false; reason: string } {
  if ((status === 'ready' || status === 'set') && !lift.coa) return { ok: false, reason: 'MWS certificate of approval required' };
  return { ok: true, lift: { ...lift, status } };
}

export const PILE_STEPS = ['upend', 'stab', 'drive', 'restrike', 'grip', 'grout'] as const;
export function pileRegister(piles: HlvPileInput[]) {
  if (piles.length > 0) {
    const codes = new Uint8Array(piles.length * 6);
    for (let i = 0; i < piles.length; i++) {
      const st = piles[i].steps;
      for (let s = 0; s < 6; s++) {
        const v = st[PILE_STEPS[s]] || 'L';
        codes[i * 6 + s] = v === 'C' ? 0 : v === 'P' ? 1 : 2;
      }
    }
    const w = wasmStdHlvPileRegister(codes, piles.length);
    if (w) {
      const steps = Object.fromEntries(PILE_STEPS.map((s, i) => [s, { C: w[i * 3], P: w[i * 3 + 1], L: w[i * 3 + 2] }])) as Record<string, { C: number; P: number; L: number }>;
      return { piles: piles.length, steps, driven: steps.drive.C, refusals: piles.filter((p) => p.refusal).map((p) => p.id) };
    }
  }
  const steps = Object.fromEntries(PILE_STEPS.map((s) => [s, { C: 0, P: 0, L: 0 }])) as Record<string, { C: number; P: number; L: number }>;
  for (const p of piles) for (const s of PILE_STEPS) { const v = (p.steps[s] || 'L') as 'C' | 'P' | 'L'; steps[s][v]++; }
  return { piles: piles.length, steps, driven: steps.drive.C, refusals: piles.filter((p) => p.refusal).map((p) => p.id) };
}

export function hookup(rows: HlvHookupInput[]) {
  if (rows.length > 0) {
    const w = wasmStdHlvHookup(
      Float64Array.from(rows, (r) => r.items),
      Float64Array.from(rows, (r) => r.fitup),
      Float64Array.from(rows, (r) => r.weld),
      Float64Array.from(rows, (r) => r.visual),
      Float64Array.from(rows, (r) => r.ndt),
      Float64Array.from(rows, (r) => r.paint),
      Float64Array.from(rows, (r) => r.other[0]),
      Float64Array.from(rows, (r) => r.other[1]),
    );
    if (w) {
      return rows.map((r, i) => {
        const b = i * 4;
        return { platform: r.platform, items: r.items, done: w[b], applicable: w[b + 1], pct: w[b + 2], openItems: w[b + 3], target: r.target };
      });
    }
  }
  return rows.map((r) => {
    const per = [r.fitup, r.weld, r.visual, r.ndt, r.paint], done = per.reduce((a, b) => a + b, 0) + r.other[0], appl = r.items * per.length + r.other[1];
    return { platform: r.platform, items: r.items, done, applicable: appl, pct: rdiv(done * 1000, appl) / 10, openItems: r.items - Math.min(...per), target: r.target };
  });
}

export const HLV_TEMPLATE: HlvTemplateSpec = {
  platform: 2500, topside: 560,
  jacket: { positioning: 90, presurvey: 70, seafastening: 70, launch: 90, upend: 70, pile: 110, piles: 8, levelling: 140, grouting: 380, other: 150 },
};

export function weightedWbs(platforms: HlvWbsPlatformInput[], template: HlvTemplateSpec = HLV_TEMPLATE) {
  const J = template.jacket;
  if (platforms.length > 0) {
    const jPts = Float64Array.from(platforms, (p) => p.jacket.reduce((a, s) => a + (J[s] || 0), 0));
    const piles = Float64Array.from(platforms, (p) => p.piles || 0);
    const tops = Float64Array.from(platforms, (p) => p.topside || 0);
    const w = wasmStdHlvWeightedWbs(jPts, piles, tops, template.platform, J.pile, J.piles);
    if (w) {
      const n = platforms.length;
      const rows = platforms.map((p, i) => ({ id: p.id, jacket: w[i * 3], topside: w[i * 3 + 1], pct: w[i * 3 + 2] }));
      const t = n * 3;
      return { rows, jacket: w[t], topside: w[t + 1], pct: w[t + 2] };
    }
  }
  const rows = platforms.map((p) => {
    const jacket = p.jacket.reduce((a, s) => a + (J[s] || 0), 0) + Math.min(p.piles || 0, J.piles) * J.pile, topside = Math.round((p.topside || 0) * 10000);
    return { id: p.id, jacket: jacket / 10000, topside: topside / 10000, pct: rdiv((jacket + topside) * 1000, template.platform) / 10, earned: jacket + topside };
  });
  const earned = rows.reduce((a, r) => a + r.earned, 0), whole = template.platform * rows.length;
  return {
    rows: rows.map(({ earned: _e, ...r }) => r),
    jacket: rows.reduce((a, r) => a + Math.round(r.jacket * 10000), 0) / 10000,
    topside: rows.reduce((a, r) => a + Math.round(r.topside * 10000), 0) / 10000,
    pct: whole ? rdiv(earned * 1000, whole) / 10 : 0,
  };
}

export function limitWindows(forecast: HlvForecastPoint[], limit: HlvLimitSpec): Array<[string, string]> {
  if (forecast.length > 0) {
    const hs = Float64Array.from(forecast, (f) => f.hs);
    const wind = Float64Array.from(forecast, (f) => f.wind);
    const curr = Float64Array.from(forecast, (f) => (f.curr == null ? NaN : f.curr));
    const w = wasmStdHlvLimitWindows(hs, wind, curr, limit.hs, limit.wind, limit.curr == null ? NaN : limit.curr);
    if (w) {
      const out: Array<[string, string]> = [];
      for (let i = 0; i < w.length; i += 2) out.push([forecast[w[i]].at, forecast[w[i + 1]].at]);
      return out;
    }
  }
  const inside = (f: HlvForecastPoint): boolean => f.hs <= limit.hs && f.wind <= limit.wind && (limit.curr == null || f.curr == null || f.curr <= limit.curr);
  const out: Array<[string, string]> = [];
  let open: string | null = null;
  forecast.forEach((f, i) => {
    if (inside(f)) { if (open == null) open = f.at; }
    else if (open != null) { out.push([open, f.at]); open = null; }
    if (open != null && i === forecast.length - 1) out.push([open, f.at]);
  });
  return out;
}

export function goAt(windows: Array<[string, string]>, at: string): boolean {
  const t = atMoment(at) as number;
  return windows.some(([a, b]) => t >= (atMoment(a) as number) && t < (atMoment(b) as number));
}

export function downtimeFlags(log: Array<{ code: string; critical?: boolean; weather?: string | null; [key: string]: unknown }>) {
  if (log.length > 0) {
    const n = log.length;
    const isDt = new Uint8Array(n);
    const isWx = new Uint8Array(n);
    const isCr = new Uint8Array(n);
    const wxAg = new Uint8Array(n);
    const mins = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = log[i];
      const p = parseCode(r.code) as { cls: string } | null;
      if (!p || !(DOWNTIME_CLASSES as string[]).includes(p.cls)) continue;
      isDt[i] = 1;
      isWx[i] = p.cls === 'WX' ? 1 : 0;
      isCr[i] = r.critical ? 1 : 0;
      wxAg[i] = r.weather === 'agreed' ? 1 : r.weather === 'not agreed' ? 2 : 0;
      mins[i] = rowMin(r) as number;
    }
    const w = wasmStdHlvDowntimeFlags(isDt, isWx, isCr, wxAg, mins);
    if (w) {
      return {
        total: w[0], weather: w[1], weatherPct: w[2], critical: w[3], nonCritical: w[4], agreed: w[5], notAgreed: w[6],
      };
    }
  }
  const c = { total: 0, weather: 0, critical: 0, nonCritical: 0, agreed: 0, notAgreed: 0 };
  for (const r of log) {
    const p = parseCode(r.code) as { cls: string } | null;
    if (!p || !(DOWNTIME_CLASSES as string[]).includes(p.cls)) continue;
    const m = rowMin(r) as number;
    c.total += m; c[r.critical ? 'critical' : 'nonCritical'] += m;
    if (p.cls === 'WX') { c.weather += m; if (r.weather === 'agreed') c.agreed += m; else if (r.weather === 'not agreed') c.notAgreed += m; }
  }
  const h = (m: number): number => Math.round(m / 60 * 100) / 100;
  return {
    total: h(c.total), weather: h(c.weather), weatherPct: c.total ? rdiv(c.weather * 1000, c.total) / 10 : 0,
    critical: h(c.critical), nonCritical: h(c.nonCritical), agreed: h(c.agreed), notAgreed: h(c.notAgreed),
  };
}

export function hlvKpis({ lifts, piles, hookupRows, platforms, log, day, campaign }: {
  lifts: HlvLiftInput[];
  piles: HlvPileInput[];
  hookupRows: HlvHookupInput[];
  platforms: HlvWbsPlatformInput[];
  log: unknown[];
  day?: { flagAt?: number; from?: string | null; to?: string | null };
  campaign: { driven: number; piles: number; pileHours: number };
}) {
  const lr = liftRegister(lifts, day), pr = pileRegister(piles), next = lr.rows.filter((r) => r.status !== 'set').sort((a, b) => b.util - a.util)[0] || null;
  return {
    lifts: lr.today.lifts, dry: lr.today.dry, driven: pr.driven, piles: pr.piles, campaignDriven: campaign.driven, campaignPiles: campaign.piles,
    hPerPile: Math.round(campaign.pileHours / campaign.driven * 10) / 10, hookupOpen: hookup(hookupRows).map((r) => r.openItems),
    utilisation: Math.round((classRollup(log) as { hours: Record<string, number> }).hours.OP / 24 * 100),
    pct: weightedWbs(platforms).pct,
    next: next && { id: next.id, util: next.util },
  };
}
