// XLG-167..170, 172, 173 (boards 61, 62): the CD register of one contract, worked out by the CD rule engine (cdRules.js). Pure: JSON in, JSON out,
// ISO dates, CALENDAR days. The model's numbers are typed from contract documents; nothing here reads a schedule except the forecasts handed in.
//
// contract = { id, standard, dataDate, basis ('opt2' chain | 'opt1' stated | a key of bases), phases: [{ id, name, months }],
//   ntps: [{ id ('E#5'), phase, issued, stated, interval (days to the next NTP's effective), platforms: [{ id, items: [{ code, qty }] }] }] in SEQUENCE order,
//   bases: { [id]: { label, effective: { [ntp]: iso } } }, lines: [{ id, days?, ntp, cd, status, platform?, code? (an instruction strikes that item) }],
//   cds: { 'E#5/CD2': { actual?, planned?, maps: { p6, spider } } }, sources: [{ id, label, dataDate }], forecasts: { [cd]: { [source]: iso } },
//   ld: { ref }, keyDates: [{ id, ntp, label, months, actual?, forecast?, draft }], history: [{ cd, date, source, change, effect }] }
//
// Throws on an unknown NTP, CD key, line or basis, and on a history entry without date, source or change.

import { cdFromNtp, ntpChain, edate, daysBetween, DEFAULT_ADJ } from './cdRules.ts';
import { DAY_MS, utcOfIso } from '../../util/dates.ts';
import { wasmCdKeyDates, wasmCdRegisterBatch } from '../../engine/analysisWasmBridge.ts';

export interface CdPhase {
  id: string;
  name?: string;
  months: number;
  [k: string]: unknown;
}

export interface CdPlatformItem {
  code: string;
  qty?: number;
  [k: string]: unknown;
}

export interface CdPlatform {
  id: string;
  items: CdPlatformItem[];
  [k: string]: unknown;
}

export interface CdNtp {
  id: string;
  phase: string;
  issued?: string | null;
  stated?: string | null;
  interval: number;
  platforms: CdPlatform[];
  [k: string]: unknown;
}

export interface CdLine {
  id: string;
  days?: number;
  ntp: string;
  cd: string;
  status: string;
  platform?: string;
  code?: string;
  [k: string]: unknown;
}

export interface CdMeta {
  actual?: string | null;
  planned?: string | null;
  maps?: { p6?: string; spider?: string; [k: string]: unknown } | null;
}

export interface CdSource {
  id: string;
  label?: string;
  dataDate?: string;
  status?: string;
  file?: string;
  stamp?: string;
  [k: string]: unknown;
}

export interface CdKeyDateInput {
  id: string;
  ntp: string;
  label: string;
  months: number;
  actual?: string | null;
  forecast?: string | null;
  draft?: boolean;
  [k: string]: unknown;
}

export interface CdHistoryEntry {
  cd: string;
  date: string;
  source: string;
  change: string;
  effect?: string;
  [k: string]: unknown;
}

export interface CdContractInput {
  id?: string;
  standard?: string;
  dataDate?: any;
  basis?: string;
  phases?: CdPhase[];
  ntps?: CdNtp[];
  bases?: Record<string, { label?: string; effective: Record<string, string> }>;
  lines?: CdLine[];
  cds?: Record<string, CdMeta>;
  sources?: any[];
  forecasts?: Record<string, Record<string, string>>;
  ld?: { ref?: string; rate?: number; currency?: string; status?: string; cap?: { pct?: number; of?: number; ref?: string; status?: string }; [k: string]: unknown };
  keyDates?: CdKeyDateInput[];
  history?: CdHistoryEntry[];
  [k: string]: unknown;
}

export interface CdTerm {
  platform?: string;
  code: string;
  cd?: string;
  days: number;
  [k: string]: unknown;
}

export interface CdBookEntry {
  id: string;
  phase: string;
  months: number;
  effective: string;
  chain: string;
  stated: string | null | undefined;
  cd1: string;
  cd2: string;
  statedCd1: string;
  statedCd2: string;
  base: string;
  terms: CdTerm[];
}

export interface CdRegisterRow {
  key: string;
  ntp: string;
  phase: string;
  cd: string;
  platforms: string;
  basis: string;
  required: any;
  stated: any;
  delta: number;
  actual: any;
  forecast: any;
  status: 'achieved' | 'late' | 'float' | 'open' | string;
  days: number | null;
  maps: CdMeta['maps'];
  ldRef: string | null;
  [k: string]: unknown;
}

export interface KeyDateRow {
  id: string;
  ntp: string;
  label: string;
  months: number;
  due: string;
  actual: string | null;
  forecast: string | null;
  status: 'achieved' | 'late' | 'float' | 'open';
  days: number | null;
  draft: boolean;
}

const issued = (c: CdContractInput): CdNtp[] => (c.ntps || []).filter((n) => Boolean(n.issued && n.platforms.length));
const ntpOf = (c: CdContractInput, id: string): CdNtp => { const n = (c.ntps || []).find((x) => x.id === id); if (!n) throw new Error(`unknown NTP: ${id}`); return n; };
const monthsOf = (c: CdContractInput, n: CdNtp): number => { const ph = (c.phases || []).find((x) => x.id === n.phase); if (!ph) throw new Error(`${n.id}: unknown phase ${n.phase}`); return ph.months; };
const splitKey = (key: string): { ntp: string; cd: string } => { const m = /^(.+)\/(CD\d[A-Z]?)$/.exec(String(key)); if (!m) throw new Error(`not a CD key (NTP/CDn): ${key}`); return { ntp: m[1], cd: m[2] }; };
const chainOf = (c: CdContractInput): Map<string, { id: string; computed: string }> =>
  new Map((ntpChain((c.ntps || []).map((n) => ({ id: n.id, stated: n.stated || undefined, interval: n.interval }))) as Array<{ id: string; computed: string }>).map((r) => [r.id, r]));

function effectiveOf(c: CdContractInput, n: CdNtp, basis: string, chain: Map<string, { id: string; computed: string }>): string {
  if (basis === 'opt2') return chain.get(n.id)!.computed;
  if (basis === 'opt1') return n.stated || '';
  const b = (c.bases || {})[basis];
  if (!b) throw new Error(`unknown basis: ${basis}`);
  return b.effective[n.id] || chain.get(n.id)!.computed;
}

// the rule-engine input of one NTP: first platform = CD1 items, the others CD2; instruction lines strike their item, the others are extensions
function ntpInput(c: CdContractInput, n: CdNtp, effective: string | null | undefined, omit?: string) {
  const lines = (c.lines || []).filter((l) => l.ntp === n.id && l.id !== omit);
  const strike = (pid: string) => (it: CdPlatformItem) => { const l = lines.find((x) => x.status === 'instruction' && x.platform === pid && x.code === it.code); return { ...it, platform: pid, ...(l ? { struck: l.id } : {}) }; };
  const items = (ps: CdPlatform[]) => ps.flatMap((pf) => pf.items.map(strike(pf.id)));
  return { effective, months: monthsOf(c, n), first: items(n.platforms.slice(0, 1)), further: items(n.platforms.slice(1)), extensions: lines.filter((l) => l.status !== 'instruction') };
}

export function cdBook(contract: CdContractInput | Record<string, any>, basis: string = contract.basis || 'opt2', catalogue: unknown = DEFAULT_ADJ): CdBookEntry[] {
  const chain = chainOf(contract);
  return issued(contract).map((n) => {
    const effective = effectiveOf(contract, n, basis, chain);
    const r = cdFromNtp(ntpInput(contract, n, effective), catalogue as typeof DEFAULT_ADJ) as { cd1: string; cd2: string; base: string; terms: CdTerm[] };
    const s = cdFromNtp(ntpInput(contract, n, n.stated), catalogue as typeof DEFAULT_ADJ) as { cd1: string; cd2: string };
    return { id: n.id, phase: n.phase, months: monthsOf(contract, n), effective, chain: chain.get(n.id)!.computed, stated: n.stated, cd1: r.cd1, cd2: r.cd2, statedCd1: s.cd1, statedCd2: s.cd2, base: r.base, terms: r.terms };
  });
}

const range = (ids: string[]): string => (ids.length > 1 ? `${ids[0]}..${ids[ids.length - 1].slice(3)}` : ids[0] || '');
export const forecastOf = (contract: CdContractInput | Record<string, any>, key: string, source: string | null | undefined, extra?: Record<string, string> | null): string | null =>
  (extra && extra[key]) || (source ? ((contract.forecasts || {})[key] || {})[source] : null) || null;
export const defaultDriver = (contract: CdContractInput | Record<string, any>): string | null =>
  ((contract.sources || []).find((s: any) => /approved/.test(s.status || '')) || (contract.sources || [])[0] || {}).id || null;

const toEpochDayOrMin = (iso: string | null | undefined): number => {
  if (!iso) return -2147483648;
  const t = utcOfIso(iso);
  return t == null ? -2147483648 : Math.round(t / DAY_MS);
};
const isoOfEpochDay = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

export function cdRegister(contract: CdContractInput | Record<string, any>, { driver = defaultDriver(contract), forecasts = null }: { driver?: string | null; forecasts?: Record<string, string> | null } = {}): { rows: CdRegisterRow[]; ntps: number; cds: number } {
  const book = cdBook(contract);
  if (book.length) {
    const n = book.length;
    const effDays = new Int32Array(n);
    const stDays = new Int32Array(n);
    const months = new Int32Array(n);
    const firstSum = new Int32Array(n);
    const furtherSum = new Int32Array(n);
    const act1 = new Int32Array(n);
    const fc1 = new Int32Array(n);
    const act2 = new Int32Array(n);
    const fc2 = new Int32Array(n);
    const metas1: CdMeta[] = [];
    const metas2: CdMeta[] = [];
    const fcStr1: Array<string | null> = [];
    const fcStr2: Array<string | null> = [];
    for (let i = 0; i < n; i++) {
      const b = book[i];
      effDays[i] = toEpochDayOrMin(b.effective);
      stDays[i] = toEpochDayOrMin(b.stated);
      months[i] = b.months;
      let s1 = 0, s2 = 0;
      for (const t of b.terms) { if (t.cd === 'CD1') s1 += t.days; else if (t.cd === 'CD2') s2 += t.days; }
      firstSum[i] = s1;
      furtherSum[i] = s2;
      const m1 = (contract.cds || {})[`${b.id}/CD1`] || {};
      const m2 = (contract.cds || {})[`${b.id}/CD2`] || {};
      metas1.push(m1); metas2.push(m2);
      const f1 = m1.actual ? null : forecastOf(contract, `${b.id}/CD1`, driver, forecasts);
      const f2 = m2.actual ? null : forecastOf(contract, `${b.id}/CD2`, driver, forecasts);
      fcStr1.push(f1); fcStr2.push(f2);
      act1[i] = toEpochDayOrMin(m1.actual);
      fc1[i] = toEpochDayOrMin(f1);
      act2[i] = toEpochDayOrMin(m2.actual);
      fc2[i] = toEpochDayOrMin(f2);
    }
    const wr = wasmCdRegisterBatch(effDays, stDays, months, firstSum, furtherSum, act1, fc1, act2, fc2);
    if (wr) {
      const ST: Array<'achieved' | 'late' | 'float' | 'open'> = ['achieved', 'late', 'float', 'open'];
      const rows: CdRegisterRow[] = [];
      for (let i = 0; i < n; i++) {
        const b = book[i];
        const ntp = ntpOf(contract, b.id);
        const plats = range(ntp.platforms.map((p) => p.id));
        const basis = contract.basis || 'opt2';
        const ldRef = (contract.ld || {}).ref || null;
        for (let k = 0; k < 2; k++) {
          const cd = k === 0 ? 'CD1' : 'CD2';
          const o = i * 10 + k * 5;
          const meta = k === 0 ? metas1[i] : metas2[i];
          const fc = k === 0 ? fcStr1[i] : fcStr2[i];
          rows.push({
            key: `${b.id}/${cd}`, ntp: b.id, phase: b.phase, cd, platforms: plats, basis,
            required: isoOfEpochDay(wr[o]), stated: isoOfEpochDay(wr[o + 1]), delta: wr[o + 2],
            actual: meta.actual || null, forecast: fc, status: ST[wr[o + 3]] ?? 'open',
            days: wr[o + 4] === -2147483648 ? null : wr[o + 4], maps: meta.maps || null, ldRef,
          });
        }
      }
      return { rows, ntps: issued(contract).length, cds: rows.length };
    }
  }
  const rows: CdRegisterRow[] = [];
  for (const b of book) {
    const n = ntpOf(contract, b.id);
    for (const cd of ['CD1', 'CD2'] as const) {
      const key = `${b.id}/${cd}`, meta = (contract.cds || {})[key] || {}, required = cd === 'CD1' ? b.cd1 : b.cd2, stated = cd === 'CD1' ? b.statedCd1 : b.statedCd2;
      const actual = meta.actual || null, forecast = actual ? null : forecastOf(contract, key, driver, forecasts), at = actual || forecast;
      const days = at ? (daysBetween(at, required) as number) : null;
      rows.push({ key, ntp: b.id, phase: b.phase, cd, platforms: range(n.platforms.map((p) => p.id)), basis: contract.basis || 'opt2', required, stated, delta: daysBetween(stated, required) as number,
        actual, forecast, status: actual ? 'achieved' : forecast ? (days! < 0 ? 'late' : 'float') : 'open', days, maps: meta.maps || null, ldRef: (contract.ld || {}).ref || null });
    }
  }
  return { rows, ntps: issued(contract).length, cds: rows.length };
}

export function ntpRegister(contract: CdContractInput): Array<{ id: string; phase: string; issued: string | null; stated: string | null; chain: string; delta: number | null; interval: number; next: string | null; gap: number | null; flag: boolean }> {
  const chain = chainOf(contract), list = contract.ntps || [];
  return list.map((n, i) => {
    const next = list[i + 1], computed = chain.get(n.id)!.computed, gap = n.stated && next && next.stated ? (daysBetween(n.stated, next.stated) as number) : null;
    return { id: n.id, phase: n.phase, issued: n.issued || null, stated: n.stated || null, chain: computed, delta: n.stated ? (daysBetween(n.stated, computed) as number) : null,
      interval: n.interval, next: next ? next.id : null, gap, flag: gap != null && gap < n.interval };
  });
}

export function keyDates(contract: CdContractInput): KeyDateRow[] {
  const chain = chainOf(contract);
  const list = contract.keyDates || [];
  if (list.length) {
    const cDays = new Int32Array(list.length);
    const months = new Int32Array(list.length);
    const actDays = new Int32Array(list.length);
    const fcDays = new Int32Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      const n = ntpOf(contract, k.ntp);
      cDays[i] = toEpochDayOrMin(chain.get(n.id)!.computed);
      months[i] = k.months;
      actDays[i] = toEpochDayOrMin(k.actual);
      fcDays[i] = toEpochDayOrMin(k.actual ? null : k.forecast);
    }
    const wr = wasmCdKeyDates(cDays, months, actDays, fcDays);
    if (wr) {
      const ST: Array<'achieved' | 'late' | 'float' | 'open'> = ['achieved', 'late', 'float', 'open'];
      return list.map((k, i) => ({
        id: k.id, ntp: k.ntp, label: k.label, months: k.months,
        due: isoOfEpochDay(wr[i * 3]), actual: k.actual || null, forecast: k.actual ? null : k.forecast || null,
        status: ST[wr[i * 3 + 1]] ?? 'open', days: wr[i * 3 + 2] === -2147483648 ? null : wr[i * 3 + 2], draft: !!k.draft,
      }));
    }
  }
  return list.map((k) => {
    const n = ntpOf(contract, k.ntp), due = edate(chain.get(n.id)!.computed, k.months) as string, at = k.actual || k.forecast || null, days = at ? (daysBetween(at, due) as number) : null;
    return { id: k.id, ntp: k.ntp, label: k.label, months: k.months, due, actual: k.actual || null, forecast: k.actual ? null : k.forecast || null,
      status: k.actual ? 'achieved' : at ? (days! < 0 ? 'late' : 'float') : 'open', days, draft: !!k.draft };
  });
}

export function scopeTree(contract: CdContractInput, ntpId: string): { ntp: string; cd1: string; cd2: string; platforms: Array<{ id: string; part: 'first' | 'further'; days: number; items: CdTerm[] }>; lines: CdTerm[] } {
  const b = cdBook(contract).find((x) => x.id === ntpId);
  if (!b) throw new Error(`unknown NTP: ${ntpId}`);
  const n = ntpOf(contract, ntpId);
  const platforms = n.platforms.map((pf, i) => {
    const items = b.terms.filter((t) => t.platform === pf.id);
    return { id: pf.id, part: (i ? 'further' : 'first') as 'first' | 'further', days: items.reduce((s, t) => s + t.days, 0), items };
  });
  return { ntp: ntpId, cd1: b.cd1, cd2: b.cd2, platforms, lines: b.terms.filter((t) => t.code === 'EXT') };
}

export function strikeEffect(contract: CdContractInput, lineId: string): { line: string; key: string; with: string; without: string; delta: number } {
  const line = (contract.lines || []).find((l) => l.id === lineId);
  if (!line) throw new Error(`unknown line: ${lineId}`);
  const n = ntpOf(contract, line.ntp), chain = chainOf(contract), eff = effectiveOf(contract, n, contract.basis || 'opt2', chain);
  const pick = (r: { cd1: string; cd2: string }): string => (line.cd === 'CD1' ? r.cd1 : r.cd2);
  const withIt = pick(cdFromNtp(ntpInput(contract, n, eff)) as { cd1: string; cd2: string });
  const without = pick(cdFromNtp(ntpInput(contract, n, eff, lineId)) as { cd1: string; cd2: string });
  return { line: lineId, key: `${line.ntp}/${line.cd}`, with: withIt, without, delta: daysBetween(without, withIt) as number };
}

export function basesTable(contract: CdContractInput, { phase = 'E', cd = 'CD2' }: { phase?: string; cd?: string } = {}): { bases: Array<{ id: string; label: string; contract: boolean }>; rows: Array<{ ntp: string; values: Record<string, string>; delta: number }> } {
  const ids = [...Object.keys(contract.bases || {}), 'opt1', 'opt2'];
  const label = (id: string): string => (id === 'opt1' ? 'Stated (Option 1)' : id === 'opt2' ? 'Option 2' : contract.bases![id].label || id);
  const books = Object.fromEntries(ids.map((id) => [id, new Map(cdBook(contract, id).map((b) => [b.id, b]))]));
  const pick = (b: CdBookEntry): string => (cd === 'CD1' ? b.cd1 : b.cd2);
  const rows = issued(contract).filter((n) => n.phase === phase).map((n) => {
    const values = Object.fromEntries(ids.map((id) => [id, pick(books[id].get(n.id)!)]));
    return { ntp: n.id, values, delta: daysBetween(values.opt1, values[contract.basis || 'opt2']) as number };
  });
  return { bases: ids.map((id) => ({ id, label: label(id), contract: id === contract.basis })), rows };
}

export function cdTerms(contract: CdContractInput, key: string) {
  const { ntp, cd } = splitKey(key), b = cdBook(contract).find((x) => x.id === ntp);
  if (!b) throw new Error(`unknown CD: ${key}`);
  const reg = ntpRegister(contract), i = reg.findIndex((r) => r.id === ntp), prev = i > 0 ? reg[i - 1] : null;
  const required = cd === 'CD1' ? b.cd1 : b.cd2, stated = cd === 'CD1' ? b.statedCd1 : b.statedCd2, delta = daysBetween(stated, required) as number;
  return { key, effective: b.effective, from: contract.basis === 'opt2' && prev ? { id: prev.id, effective: prev.chain, interval: prev.interval } : null, months: b.months, base: b.base,
    terms: b.terms.filter((t) => cd === 'CD2' || t.cd === 'CD1'), cd1: b.cd1, required, stated, statedEffective: b.stated, delta,
    differs: delta === 0 ? null : b.effective !== b.stated ? 'effective' : 'terms' };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function cdHistory(contract: CdContractInput, key: string, added: CdHistoryEntry[] = []): CdHistoryEntry[] {
  return [...(contract.history || []), ...added].filter((h) => h.cd === key).map((h, i) => ({ ...h, i })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i)).map(({ i: _i, ...h }) => h);
}
export function addHistory(list: CdHistoryEntry[], entry: Partial<CdHistoryEntry> | null | undefined): CdHistoryEntry[] {
  const e = entry || {};
  if (!e.cd || !ISO.test(String(e.date)) || !String(e.source || '').trim() || !String(e.change || '').trim()) throw new Error('a CD history entry needs the CD, a date (YYYY-MM-DD), its source document and the change');
  return [...list, { cd: e.cd, date: e.date!, source: String(e.source).trim(), change: String(e.change).trim(), effect: String(e.effect || '').trim() }];
}
