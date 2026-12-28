// PLV book, Dashboard (canvas row 9, board 45, cards XLG-96..99). Pure; moments in minutes, hours decimal.
import { round } from './fieldTime.js';

export interface PlvLineSpec {
  line: string;
  kpFrom: number;
  kpTo: number;
  joints: number;
  [key: string]: unknown;
}

export type PlvProgressEvent =
  | { line: string; kind: 'lay'; t0: number; t1: number; joints: number }
  | { line: string; kind: 'startup' | 'crossing' | 'laydown' | 'survey'; at: number };

export interface PlvForecastEntry {
  at: number;
  rate: number;
  end: number;
  [key: string]: unknown;
}

export interface PlvLogRow {
  code: string;
  h: number;
  cause?: string;
  party?: string;
}

export interface PlvSignature {
  role: string;
  party?: string;
  at: number | string | null;
  method?: string;
}

export const LINE_STEPS = { startup: 5, lay: 75, crossing: 5, laydown: 5, survey: 10 } as const;

export function kmWeights(lines: PlvLineSpec[]) {
  const km = lines.reduce((a, L) => a + (L.kpTo - L.kpFrom), 0);
  return { km: round(km, 3), rows: lines.map((L) => ({ line: L.line, km: round(L.kpTo - L.kpFrom, 3), w: (L.kpTo - L.kpFrom) / km, pct: round(100 * (L.kpTo - L.kpFrom) / km, 1) })) };
}

export function progressAt({ lines, events }: { lines: PlvLineSpec[]; events: PlvProgressEvent[] }, t: number): number {
  const W = new Map(kmWeights(lines).rows.map((r) => [r.line, r.w]));
  let p = 0;
  for (const L of lines) {
    const ev = events.filter((e) => e.line === L.line), cx = ev.filter((e) => e.kind === 'crossing').length, w = W.get(L.line)!;
    for (const e of ev) {
      if (e.kind === 'lay') p += w * LINE_STEPS.lay * (e.joints / L.joints) * Math.min(1, Math.max(0, (t - e.t0) / (e.t1 - e.t0)));
      else if (e.at <= t) p += w * (e.kind === 'crossing' ? LINE_STEPS.crossing / cx : LINE_STEPS[e.kind]);
    }
  }
  return round(p, 1);
}

export const sCurve = ({ lines, actual, baseline, points }: { lines: PlvLineSpec[]; actual: PlvProgressEvent[]; baseline: PlvProgressEvent[]; points: number[] }) =>
  points.map((t) => ({ t, actual: progressAt({ lines, events: actual }, t), planned: progressAt({ lines, events: baseline }, t) }));

export function forecastHistory({ kept, current, baselineEnd, actualEnd }: {
  kept: PlvForecastEntry[];
  current: PlvForecastEntry;
  baselineEnd: number;
  actualEnd?: number | null;
}) {
  const rows = [...kept.filter((k) => k.at !== current.at), current].sort((a, b) => a.at - b.at).map((k) => ({ ...k, rate: round(k.rate, 1), vsBaseline: k.end - baselineEnd }));
  return { rows, baselineEnd, actualEnd, actualVs: actualEnd == null ? null : actualEnd - baselineEnd };
}

const CLS = (code: string): string => (code === 'O>PL>PL' ? 'Lay' : code === 'MOB' ? 'Mob' : code === 'DEMOB' ? 'Demob' : code.startsWith('S>') ? 'Downtime' : 'Other ops');
export const VESSEL_CLASSES = ['Lay', 'Other ops', 'Mob', 'Demob', 'Downtime'] as const;

export function vesselTimePlv(log: PlvLogRow[]) {
  const t = (h: number): number => Math.round(h * 10);
  const sum = new Map<string, number>(VESSEL_CLASSES.map((c) => [c, 0]));
  const cause = new Map<string, number>(), party = new Map<string, number>();
  for (const r of log) {
    const c = CLS(r.code); sum.set(c, sum.get(c)! + t(r.h));
    if (c === 'Downtime') {
      cause.set(r.cause || '', (cause.get(r.cause || '') || 0) + t(r.h));
      party.set(r.party || '', (party.get(r.party || '') || 0) + t(r.h));
    }
  }
  const total = [...sum.values()].reduce((a, b) => a + b, 0);
  const list = (m: Map<string, number>) => [...m].map(([k, v]) => ({ k, h: v / 10 })).sort((a, b) => b.h - a.h || (a.k < b.k ? -1 : 1));
  return {
    total: total / 10,
    rows: VESSEL_CLASSES.map((c) => ({ cls: c, h: sum.get(c)! / 10, pct: total ? round(100 * sum.get(c)! / total, 1) : 0 })),
    causes: list(cause), parties: list(party), downtime: sum.get('Downtime')! / 10,
  };
}

export function plvTiles({ close, time, weatherH, plan = 60, target = 80, jointLen }: {
  close: { km: number; laid: number; perDay: number; peak: number; layDays: number; repairRate: number; repairs: number };
  time: ReturnType<typeof vesselTimePlv>;
  weatherH: number;
  plan?: number;
  target?: number;
  jointLen: number;
}) {
  const t = (id: string, value: string, sub: string, sheet: string) => ({ id, value, sub, source: { sheet }, readOnly: true as const });
  const lay = time.rows.find((r) => r.cls === 'Lay')!.h, km = close.km;
  return [
    t('laid', `${km.toFixed(2)} km`, `${close.laid} joints`, 'Lay Log'),
    t('perDay', `${close.perDay} j/d`, `plan ${plan} · target ${target} · peak ${close.peak}`, 'Lay Log'),
    t('perHour', `${round(close.laid / lay, 2)} j/h`, `${close.laid} jts / ${lay} h lay`, 'Logbook'),
    t('kmDay', `${round(km / (lay / 24), 2)} km/d`, `${close.layDays} lay days · peak ${round(close.peak * jointLen / 1000, 2)}`, 'Lay Log'),
    t('repair', `${close.repairRate} %`, `${close.repairs} of ${close.laid}`, 'Lay Log'),
    t('downtime', `${round(100 * time.downtime / time.total, 1)} %`, `${time.downtime} of ${time.total} h · weather ${round(100 * weatherH / time.total, 1)} %`, 'Logbook'),
  ];
}

export function signOff(signatures: PlvSignature[], roles: string[] = ['Planner', 'OCM', 'CSR']) {
  const by = new Map(signatures.map((s) => [s.role, s]));
  return { rows: roles.map((r) => by.get(r) || { role: r, at: null }), signed: roles.filter((r) => by.get(r)?.at != null).length, of: roles.length };
}
