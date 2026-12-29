// Weather windows (F50): workability and waiting time from a hindcast series (parseHindcastSeries rows).
// An operation is workable at a step when Hs ≤ alpha × Hs limit and, when both are given, Tp lies in its
// range. Pure and seeded: the same series, limits and seed give the same numbers.
import { makeRng, pct } from './sample.ts';
import { wasmMonthlyWorkability, wasmWaitingTime } from '../../engine/analysisWasmBridge.ts';

export interface HindcastRow {
  t: number;
  hs: number;
  tp?: number | null;
}

export interface WeatherLimit {
  actId?: string;
  hs: number;
  alpha?: number;
  tpMin?: number | null;
  tpMax?: number | null;
  hours: number;
}

export interface WaitingTimeResult {
  p50: number | null;
  p90: number | null;
  samples: number;
  noWindow: number;
}

export interface WeatherDelayOp {
  actId: string;
  allowanceD?: number | string;
  downtimeD?: { p50?: number; p90?: number };
}

export interface WeatherDelayRow {
  actId: string;
  name: string;
  allowance: number;
  downtime: number;
  delay: number;
  within: boolean;
  edits: Array<{
    activityId: string;
    activityName: string;
    field: 'lag_before';
    before: number;
    after: number;
    relatedId: string;
    relatedName: string;
  }>;
  summary: string;
}

export interface HindcastSourceInfo {
  dataset: string;
  location: string;
  years: number | null;
  resolution: string;
  synthetic: boolean;
  complete: boolean;
  missing: string[];
}

export interface WxPerActResult {
  perAct: Record<string, number[]>;
  allowanceAct: Record<string, number>;
  skipped: Array<{ id: string; reason: 'no-limit' | 'no-hindcast' | 'incomplete' }>;
  source: HindcastSourceInfo | null;
}

const workable = (r: HindcastRow, op: WeatherLimit): boolean => r.hs <= (op.alpha ?? 1) * op.hs && (r.tp == null || ((op.tpMin == null || r.tp >= op.tpMin) && (op.tpMax == null || r.tp <= op.tpMax)));

// Share of time workable per calendar month (0–1, null for a month with no data).
export function monthlyWorkability(rows: HindcastRow[], op: WeatherLimit): Array<number | null> {
  const wasmRes = wasmMonthlyWorkability(rows, op);
  if (wasmRes) return wasmRes;
  const n: number[] = Array(12).fill(0), w: number[] = Array(12).fill(0);
  for (const r of rows) { const m = new Date(r.t).getUTCMonth(); n[m]++; if (workable(r, op)) w[m]++; }
  return n.map((k, m) => (k ? w[m] / k : null));
}

// Waiting time (hours) before a window of op.hours consecutive workable hours opens, for starts drawn at
// random steps inside `month` (0–11) across every year of the record. Starts with no window before the
// record ends are left out and counted. → { p50, p90, samples, noWindow } in hours, or null without starts.
export function waitingTime(rows: HindcastRow[], stepH: number, op: WeatherLimit, month: number, { samples = 500, seed = 1 }: { samples?: number; seed?: number } = {}): WaitingTimeResult | null {
  const wasmRes = wasmWaitingTime(rows, stepH, op, month, { samples, seed });
  if (wasmRes) return wasmRes.value;
  const ok = rows.map(r => workable(r, op));
  const need = Math.max(1, Math.ceil(op.hours / stepH));
  const nextWin = new Int32Array(rows.length + 1).fill(-1); // first step ≥ i where a full window starts
  let run = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    run = ok[i] && (i + 1 >= rows.length || rows[i + 1].t - rows[i].t <= 1.5 * stepH * 3600e3) ? run + 1 : ok[i] ? 1 : 0;
    nextWin[i] = run >= need ? i : nextWin[i + 1];
  }
  const starts = rows.map((r, i) => (new Date(r.t).getUTCMonth() === month ? i : -1)).filter(i => i >= 0);
  if (!starts.length) return null;
  const rng = makeRng(seed), waits: number[] = [];
  let noWindow = 0;
  for (let k = 0; k < samples; k++) {
    const i = starts[Math.floor(rng() * starts.length)], j = nextWin[i];
    if (j < 0) noWindow++; else waits.push((rows[j].t - rows[i].t) / 3600e3);
  }
  waits.sort((a, b) => a - b);
  return waits.length ? { p50: pct(waits, 0.5), p90: pct(waits, 0.9), samples: waits.length, noWindow } : { p50: null, p90: null, samples: 0, noWindow };
}

// Weather delay (F50): delay = downtime − allowance, never below zero, rounded up to whole days, at the
// chosen basis ('p50' | 'p90'). An excess becomes agent lag edits (lag_before on every incoming link, the
// shape agent.js applyEdits takes), so the schedule changes only when the planner accepts the proposal.
// ops: [{ actId, allowanceD, downtimeD: { p50, p90 } }] → [{ actId, name, allowance, downtime, delay, within, summary, edits }]
export function weatherDelays(project: any, ops: WeatherDelayOp[], basis: 'p50' | 'p90' = 'p90'): WeatherDelayRow[] {
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  return ops.filter(o => byId.has(o.actId)).map(o => {
    const a = byId.get(o.actId), downtime = (o.downtimeD && o.downtimeD[basis]) ?? 0, allowance = +(o.allowanceD as number) || 0;
    const delay = Math.max(0, Math.ceil(downtime - allowance - 1e-9));
    const edits = delay ? (a.preds || []).map((l: any) => ({ activityId: a.id, activityName: a.name, field: 'lag_before' as const, before: l.lag || 0, after: (l.lag || 0) + delay, relatedId: l.id, relatedName: (byId.get(l.id) || {}).name || l.id })) : [];
    return { actId: a.id, name: a.name, allowance, downtime, delay, within: !delay, edits,
      summary: delay ? `Add ${delay} d weather lag before #${a.id} ${a.name} (${basis.toUpperCase()})` : `0 d delay — within allowance (#${a.id})` };
  });
}

// Markdown weather report: the delay table on screen (rows as Delays draws them) with the project, revision and basis.
// rows: [{ id, name, month, p50, p90, allowance, delay | null (no downtime) }]
export function weatherReportMd({ name, rev, dataDate, hindcast, basis, rows }: { name?: string; rev?: string; dataDate?: string; hindcast?: any; basis: string; rows: Array<any> }): string {
  const d = (v: number | null | undefined): string => (v == null ? '—' : v + ' d');
  return [
    '# Weather windows report', '',
    `**Project:** ${name || '—'} · **Revision:** ${rev || '—'} · **Data date:** ${dataDate || '—'}  `,
    `**Hindcast:** ${hindcast ? `${hindcast.name} · ${hindcast.from} to ${hindcast.to} · every ${hindcast.stepH} h` : 'none imported'}  `,
    `**Delay basis:** ${basis.toUpperCase()} · delay = downtime − allowance, never below 0`, '',
    `| Operation | Start month | Downtime P50 | Downtime P90 | Allowance | Delay (${basis.toUpperCase()}) |`,
    '|---|---|---|---|---|---|',
    ...rows.map(x => `| ${x.id} ${x.name} | ${x.month || '—'} | ${d(x.p50)} | ${d(x.p90)} | ${x.allowance} d | ${x.delay == null ? 'no downtime' : x.delay ? x.delay + ' d' : '0 d — within allowance'} |`),
    '',
  ].join('\n');
}

// Weather records per project version in the Projects store (store.saveRecord / loadRecords / deleteRecord).
// All three kinds are carried into the next saved version.
//   'wx-hindcast'  { id: 1, name, importedAt, stepH, spanDays, from, to, gaps, monthly: { [actId]: [12 × 0–1 | null] },
//                    source?: { dataset, location, years, resolution, synthetic } (hindcastSource) }
//                  ponytail: keeps the summary, not the raw series (a 10-year hourly file would fill localStorage);
//                  re-import to recompute. Move rows to IndexedDB if waiting times must survive a reload.
//   'wx-limit'     { id, actId, hs (m), tpMin, tpMax (s), alpha (0–1], hours (window length) }
//   'wx-allowance' { id, actId, allowanceD (d), basis: 'p50' | 'p90' }
export const WX_KINDS = { hindcast: 'wx-hindcast', limit: 'wx-limit', allowance: 'wx-allowance' } as const;
export type WxKindKey = keyof typeof WX_KINDS;

export function checkLimit(l: any): string | null {
  if (!(+l.hs > 0)) return 'Hs limit must be above 0 m';
  if (!(+l.alpha > 0 && +l.alpha <= 1)) return 'alpha must be above 0 and at most 1';
  if (l.tpMin != null && l.tpMax != null && +l.tpMin > +l.tpMax) return 'Tp minimum is above the maximum';
  if (!(+l.hours > 0)) return 'window length must be above 0 h';
  return null;
}

// Hindcast source (US-WW01): where the series comes from, kept with the version's hindcast record as `source`:
// { dataset, location (grid point), years (record length), resolution (e.g. '3-hourly'), synthetic }. The first two are
// required before a run may use the hindcast; years and resolution default to what the file says (hindcastSource).
export function checkHindcastSource(src: any): string | null {
  const s = src || {};
  if (!String(s.dataset || '').trim()) return 'dataset';
  if (!String(s.location || '').trim()) return 'location';
  if (s.years != null && s.years !== '' && !(+s.years > 0)) return 'years';
  return null;
}
/** The source fields of a stored hindcast with what the file itself says as fallback for years / resolution.
 *  → { dataset, location, years, resolution, synthetic, complete, missing: [field] } (years in whole years, resolution as '3-hourly'). */
export function hindcastSource(h: any): HindcastSourceInfo {
  const s = (h && h.source) || {}, str = (v: unknown): string => (v == null ? '' : String(v).trim());
  const years = s.years != null && s.years !== '' ? +s.years : h && h.spanDays ? Math.round(h.spanDays / 365.25 * 10) / 10 : null;
  const resolution = str(s.resolution) || (h && h.stepH ? (Number.isInteger(h.stepH) ? h.stepH + '-hourly' : Math.round(h.stepH * 60) + '-minute') : '');
  const out = { dataset: str(s.dataset), location: str(s.location), years, resolution, synthetic: !!s.synthetic };
  const missing = (['dataset', 'location'] as const).filter(f => !out[f]);
  return { ...out, complete: !!h && !missing.length, missing };
}

/** Per-operation weather for the Monte Carlo (US-WW01) from a version's weather records: for every operation with a stored limit
 *  and a monthly workability row in the hindcast, its 12 workable shares (its own Hs / Tp limits and DNV alpha already applied
 *  by monthlyWorkability) and its allowance. An operation whose row has a month with no data is left out and named.
 *  → { perAct: { [actId]: [12] }, allowanceAct: { [actId]: days }, skipped: [{ id, reason: 'no-limit' | 'no-hindcast' | 'incomplete' }], source } */
export function wxPerAct(ws: any, actIds?: string[]): WxPerActResult {
  const h = ws.hindcast(), lim = new Map<string, any>(ws.limits().map((l: any) => [l.actId, l])), al = new Map<string, any>(ws.allowances().map((a: any) => [a.actId, a]));
  const ids = actIds || [...lim.keys()], perAct: Record<string, number[]> = {}, allowanceAct: Record<string, number> = {}, skipped: Array<{ id: string; reason: 'no-limit' | 'no-hindcast' | 'incomplete' }> = [];
  for (const id of ids) {
    const m = h && h.monthly && h.monthly[id];
    if (!lim.has(id)) { skipped.push({ id, reason: 'no-limit' }); continue; }
    if (!m) { skipped.push({ id, reason: 'no-hindcast' }); continue; }
    if (m.length !== 12 || m.some((x: unknown) => x == null)) { skipped.push({ id, reason: 'incomplete' }); continue; }
    perAct[id] = m.slice();
    if (al.has(id)) allowanceAct[id] = al.get(id).allowanceD;
  }
  return { perAct, allowanceAct, skipped, source: h ? hindcastSource(h) : null };
}
/** The weather block of a run config: the shared one (workable share for all weather activities) with the per-operation shares and
 *  allowances laid over it. Nothing per-operation → the shared block unchanged (may be null). */
export function weatherCfg(base: any, per: WxPerActResult | null | undefined): any {
  if (!per || !Object.keys(per.perAct).length) return base || null;
  const b = base || {};
  return { treatment: 'included', allowanceWd: 0, ...b, acts: [...new Set([...(b.acts || []), ...Object.keys(per.perAct)])], perAct: per.perAct, allowanceAct: per.allowanceAct };
}

export function weatherStore(store: any, cid: string | number): any {
  const rows = (kind: string): any[] => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const upsert = (kind: string, rec: any): any => { const old = rows(kind).find(r => r.actId === rec.actId); return store.saveRecord(cid, kind, { ...rec, id: old ? old.id : rec.id }, { carry: true }); };
  return {
    hindcast: () => rows(WX_KINDS.hindcast)[0] || null,
    saveHindcast: (h: any) => store.saveRecord(cid, WX_KINDS.hindcast, { ...h, id: 1 }, { carry: true }),
    // → { row } or { error: 'dataset' | 'location' | 'years' | 'no-hindcast' }; kept on the hindcast record, so it is versioned with it
    saveSource(src: any) {
      const h = rows(WX_KINDS.hindcast)[0]; if (!h) return { error: 'no-hindcast' };
      const e = checkHindcastSource(src); if (e) return { error: e };
      const t = (v: unknown): string => (v == null ? '' : String(v).trim());
      return { row: store.saveRecord(cid, WX_KINDS.hindcast, { ...h, id: 1, source: { dataset: t(src.dataset), location: t(src.location), years: src.years === '' || src.years == null ? null : +src.years, resolution: t(src.resolution), synthetic: !!src.synthetic } }, { carry: true }) };
    },
    limits: () => rows(WX_KINDS.limit),
    // → { row } or { error } naming the problem; one limit per activity
    saveLimit(l: any) { const e = checkLimit(l); return e ? { error: e } : { row: upsert(WX_KINDS.limit, { actId: l.actId, hs: +l.hs, tpMin: l.tpMin ?? null, tpMax: l.tpMax ?? null, alpha: +l.alpha, hours: +l.hours }) }; },
    allowances: () => rows(WX_KINDS.allowance),
    saveAllowance(a: any) { return +a.allowanceD >= 0 ? { row: upsert(WX_KINDS.allowance, { actId: a.actId, allowanceD: +a.allowanceD, basis: a.basis === 'p50' ? 'p50' : 'p90' }) } : { error: 'allowance must be 0 d or more' }; },
    remove: (kind: WxKindKey, id: string | number) => store.deleteRecord(cid, WX_KINDS[kind], id),
  };
}
