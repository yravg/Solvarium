// XLG-160..164 Report numbers, spread and MOM carry-over of the Solvarium report standard (board 60). Pure; refusals are { ok: false, reason } values.
import { fileName, ROLES } from './stdCore.ts';
import { r1, clock, dayNo, moment, momentIso, addDays } from './fieldUtil.ts';

export interface ReportSetItem {
  vessel: string;
  campaign: string;
  no: string;
  revs?: Array<{ rev: number; issuedAt?: string; final?: string | null }>;
}

export interface ReportRevState {
  signed?: boolean;
  issuedAt?: string;
  printedAt?: string;
  final?: string | null;
  signoff?: Array<{ role: string; method?: string; at?: string }>;
  [k: string]: unknown;
}

export interface SpreadMove {
  name: string;
  role?: string;
  onHire?: string;
  offHire?: string | null;
  status?: string;
  eta?: string | null;
}

export interface ForecastSlot {
  at: string;
  hs: number;
  wind: number;
}

export interface WeatherLimit {
  op: string;
  hs?: number | null;
  wind?: number | null;
}

export interface CargoEntry {
  date: string;
  dir: string;
  item: string;
  qty?: number;
  t?: number;
}

const NO = /^(DPR|MOM)-(\d{4})$/;
const pad = (n: number, w: number): string => String(n).padStart(w, '0');

export function reportSet(reports: ReportSetItem[] = []) {
  const by = new Map<string, { vessel: string; campaign: string; kind: string; nos: number[] }>(), bad: string[] = [], noFinal: string[] = [];
  for (const r of reports) {
    const m = NO.exec(String(r.no == null ? '' : r.no));
    if (!m) { bad.push(String(r.no == null ? '' : r.no)); continue; }
    const key = r.vessel + '|' + r.campaign;
    if (!by.has(key)) by.set(key, { vessel: r.vessel, campaign: r.campaign, kind: m[1], nos: [] });
    by.get(key)!.nos.push(+m[2]);
    if (!(r.revs || []).some((v) => v.final)) noFinal.push(r.no);
  }
  const groups = [...by.values()].sort((a, b) => (a.vessel + '|' + a.campaign < b.vessel + '|' + b.campaign ? -1 : 1)).map((g) => {
    const nos = [...g.nos].sort((a, b) => a - b), seen = new Set<number>(), duplicates: string[] = [], gaps: string[] = [];
    for (const n of nos) { if (seen.has(n)) { if (!duplicates.includes(g.kind + '-' + pad(n, 4))) duplicates.push(g.kind + '-' + pad(n, 4)); } seen.add(n); }
    for (let n = nos[0]; n <= nos[nos.length - 1]; n++) if (!seen.has(n)) gaps.push(g.kind + '-' + pad(n, 4));
    return { vessel: g.vessel, campaign: g.campaign, first: g.kind + '-' + pad(nos[0], 4), last: g.kind + '-' + pad(nos[nos.length - 1], 4), count: seen.size, gaps, duplicates };
  });
  return { groups, noFinal, bad };
}

export const reprint = <T = ReportRevState>(rev: T, now: string): T & { issuedAt: string; printedAt: string } => ({ ...(rev as Record<string, unknown>), issuedAt: (rev as ReportRevState).issuedAt || now, printedAt: now }) as T & { issuedAt: string; printedAt: string };

export function recordFinal<T extends ReportRevState>(rev: T, file: string): { ok: true; rev: T & { final: string } } | { ok: false; reason: string } {
  if (!rev.signed) return { ok: false, reason: 'not signed' };
  if (!/\.pdf$/i.test(String(file || ''))) return { ok: false, reason: 'the final is the signed PDF' };
  return { ok: true, rev: { ...rev, final: file } };
}

export function changedSince(today: Record<string, unknown> = {}, yesterday: Record<string, unknown> = {}): string[] {
  const keys = [...new Set([...Object.keys(today), ...Object.keys(yesterday)])].sort();
  return keys.filter((k) => JSON.stringify(today[k] ?? null) !== JSON.stringify(yesterday[k] ?? null));
}

export function spreadOn(moves: SpreadMove[] = [], date: string) {
  return moves.filter((m) => Boolean(m.onHire && m.onHire <= date && (!m.offHire || m.offHire >= date)))
    .map((m) => ({ name: m.name, role: m.role || '', onHire: m.onHire!, offHire: m.offHire || null, status: m.status || '', eta: m.eta || null, arriving: m.onHire === date }));
}

export function assetField(tag: unknown, table: Array<{ prefix?: string; field: string }> = []): string | null {
  const t = String(tag == null ? '' : tag).trim().toUpperCase();
  let best: { p: string; field: string } | null = null;
  for (const row of table) {
    const p = String(row.prefix || '').trim().toUpperCase();
    if (p && t.startsWith(p) && (!best || p.length > best.p.length)) best = { p, field: row.field };
  }
  return best ? best.field : null;
}

export function momHse(prev: { sorc?: { act?: number; condition?: number; safe?: number }; manhours?: { in500?: number; out500?: number }; ptw?: Array<{ state: string }> } = {}, { target = 300 }: { target?: number } = {}) {
  const s = prev.sorc || {}, mh = prev.manhours || {};
  const sorc = (s.act || 0) + (s.condition || 0) + (s.safe || 0), manhours = (mh.in500 || 0) + (mh.out500 || 0);
  const perSorc = sorc ? Math.round(manhours / sorc) : null, ptw: Record<string, number> = {};
  for (const p of prev.ptw || []) ptw[p.state] = (ptw[p.state] || 0) + 1;
  return { sorc, manhours, perSorc, ratio: perSorc == null ? null : '1:' + perSorc, target, meets: perSorc != null && perSorc <= target,
    ptw: Object.fromEntries(Object.keys(ptw).sort().map((k) => [k, ptw[k]])) };
}

export function momCarry({ permits = {}, spread = [], stock = [] }: {
  permits?: { open?: number; new?: number; closed?: number; handback?: number };
  spread?: Array<{ vessel: string; mgo?: { rob: number; perDay: number } | null; fw?: { rob: number; perDay: number } | null; food?: { rob: number; perDay: number } | null }>;
  stock?: Array<{ item: string; stock?: number; used?: number[] }>;
} = {}) {
  const p = { open: permits.open || 0, new: permits.new || 0, closed: permits.closed || 0, handback: permits.handback || 0 };
  const remaining = p.open + p.new - p.closed - p.handback;
  if (remaining < 0) return { ok: false as const, reason: 'more permits closed than open' };
  const days = (c: { rob: number; perDay: number } | null | undefined): number | null => (c && c.perDay > 0 ? (r1(c.rob / c.perDay) as number) : null);
  return { ok: true as const, permits: { ...p, remaining },
    spread: spread.map((v) => ({ vessel: v.vessel, mgo: days(v.mgo), fw: days(v.fw), food: days(v.food) })),
    stock: stock.map((s) => {
      const used = s.used || [], cum = used.reduce((a, b) => a + b, 0), today = used.length ? used[used.length - 1] : 0;
      return { item: s.item, stock: s.stock || 0, today, prev: cum - today, cum, remaining: (s.stock || 0) - cum };
    }) };
}

export function dprNumber({ prj, vessel, day, cutoff, rev = 0, ext = 'xlsx' }: { prj: string; vessel: string; day: number; cutoff: string; rev?: number; ext?: string }) {
  return { fileNo: `${prj}-${String(vessel).trim().replace(/\s+/g, '_')}-DPR-${pad(day, 3)}`, file: fileName({ prj, vessel, doc: 'DPR-' + pad(day, 4), cutoff, rev, ext }) };
}

export function nextDpr(existing: string[] = [], no: unknown): { ok: true; missing: string[] } | { ok: false; reason: 'duplicate' | 'gap' | 'bad number'; missing: string[] } {
  const m = NO.exec(String(no == null ? '' : no));
  if (!m || m[1] !== 'DPR') return { ok: false, reason: 'bad number', missing: [] };
  const have = existing.map((x) => NO.exec(String(x))).filter((x): x is RegExpExecArray => Boolean(x)).map((x) => +x[2]), n = +m[2];
  if (have.includes(n)) return { ok: false, reason: 'duplicate', missing: [] };
  const missing: string[] = [];
  for (let k = have.length ? Math.min(...have) : n; k < n; k++) if (!have.includes(k)) missing.push('DPR-' + pad(k, 4));
  return missing.length ? { ok: false, reason: 'gap', missing } : { ok: true, missing: [] };
}

export function onBoard(register: Array<{ tag: string; name: string; arrive?: string; depart?: string | null }> = [], date: string) {
  return register.filter((e) => Boolean(e.arrive && e.arrive <= date && (!e.depart || e.depart > date))).map((e) => ({ tag: e.tag, name: e.name, arrive: e.arrive!, depart: e.depart || null }));
}

// ---- round 2 (XLG-160, 162, 163)
const HEALTH: Array<[string, string, string]> = [['drugAlcohol', 'tests', 'positive'], ['medical', 'cases', 'medevac'], ['hygiene', 'inspections', 'findings'], ['water', 'samples', 'failed']];
export function momHealth(prev: { health?: Record<string, Record<string, number>> } = {}) {
  const h = prev.health || {};
  const rows = HEALTH.map(([key, d, i]) => {
    const x = h[key];
    if (!x) return { key, done: null as number | null, issues: null as number | null, ok: null as boolean | null };
    const issues = x[i] || 0;
    return { key, done: x[d] || 0, issues, ok: issues === 0 };
  });
  return { rows, attention: rows.filter((r) => r.ok === false).map((r) => r.key) };
}

export function readForecast(text: unknown): { slots: ForecastSlot[]; bad: Array<{ line: number; text: string }> } {
  const slots: ForecastSlot[] = [], bad: Array<{ line: number; text: string }> = [];
  String(text == null ? '' : text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!/\d/.test(line)) return;
    const [d, c, hs, wind] = line.split(/[\s,;]+/), min = clock(c);
    let isDay = true;
    try { dayNo(d); } catch { isDay = false; }
    const n = (v: string | undefined): number | null => (v != null && /^\d+(\.\d+)?$/.test(v) ? +v : null);
    if (!isDay || min == null || n(hs) == null || n(wind) == null) { bad.push({ line: i + 1, text: line }); return; }
    slots.push({ at: momentIso(moment(d, min)) as string, hs: n(hs)!, wind: n(wind)! });
  });
  return { slots: slots.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)), bad };
}

export function momWeather(slots: ForecastSlot[] = [], limits: WeatherLimit[] = []) {
  const ok = (s: ForecastSlot, l: WeatherLimit): boolean => (l.hs == null || s.hs <= l.hs) && (l.wind == null || s.wind <= l.wind);
  return { from: slots.length ? slots[0].at : null, to: slots.length ? slots[slots.length - 1].at : null,
    maxHs: slots.length ? Math.max(...slots.map((s) => s.hs)) : null, maxWind: slots.length ? Math.max(...slots.map((s) => s.wind)) : null,
    ops: limits.map((l) => { const no = slots.find((s) => !ok(s, l)); return { op: l.op, workable: slots.filter((s) => ok(s, l)).length, of: slots.length, firstBreach: no ? no.at : null }; }) };
}

export function signTable(rev: ReportRevState = {}, roles: readonly string[] = ROLES) {
  const rows = roles.map((role) => {
    const s = (rev.signoff || []).find((x) => x.role === role);
    return { role, signed: !!s, method: s ? s.method ?? null : null, at: s && s.at ? s.at : null };
  });
  return { rows, complete: rows.every((r) => r.signed) };
}

export function momCargo(manifest: CargoEntry[] = [], today: string) {
  const prev = addDays(today, -1) as string, sum = () => ({ in: { qty: 0, t: 0 }, out: { qty: 0, t: 0 } }), out = { yesterday: sum(), today: sum() };
  const rows: Array<{ when: 'yesterday' | 'today'; dir: 'in' | 'out'; item: string; qty: number; t: number }> = [], bad: string[] = [];
  for (const m of manifest) {
    const when = m.date === today ? 'today' : m.date === prev ? 'yesterday' : null;
    if (!when) continue;
    if (m.dir !== 'in' && m.dir !== 'out') { bad.push(m.item); continue; }
    const b = out[when][m.dir];
    b.qty += m.qty || 0; b.t = r1(b.t + (m.t || 0)) as number;
    rows.push({ when, dir: m.dir, item: m.item, qty: m.qty || 0, t: m.t || 0 });
  }
  return { ...out, rows, bad };
}

export function momBullets(entries: Array<{ party?: unknown; text?: unknown }> = []): Array<{ party: string; bullets: string[] }> {
  const by = new Map<string, string[]>();
  for (const e of entries) {
    const party = String(e.party == null ? '' : e.party).trim(), text = String(e.text == null ? '' : e.text).trim();
    if (!party || !text) continue;
    if (!by.has(party)) by.set(party, []);
    if (!by.get(party)!.includes(text)) by.get(party)!.push(text);
  }
  return [...by.entries()].map(([party, bullets]) => ({ party, bullets }));
}

export function momAob(concerns: Array<{ text: string; mom?: boolean }> = [], carried: Array<{ text: string; closed?: boolean }> = []) {
  const items: Array<{ text: string; from: 'carried' | 'DPR' }> = carried.filter((c) => !c.closed).map((c) => ({ text: c.text, from: 'carried' }));
  for (const c of concerns) if (c.mom && !items.some((x) => x.text === c.text)) items.push({ text: c.text, from: 'DPR' });
  return items.map((x, i) => ({ no: i + 1, ...x }));
}
