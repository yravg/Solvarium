// XLG-32..39 the DSV Logbook (board 29) and the Charter summary (board 30). Pure; moments are integer minutes (dsvTime.js), hours are
// minutes / 60 at the edge only.
import { MIN_DAY } from './dsvTime.ts';
import {
  requireAnalysisWasm,
  wasmDsvBreakdowns,
  wasmDsvCharterPeriod,
  wasmDsvCharterTable,
  wasmDsvDayCheck,
  wasmDsvDeriveLog,
} from '../../engine/analysisWasmBridge.ts';

export interface DsvLogInputRow {
  start: number;
  type: string;
  desc?: string;
  sealine?: string;
  platform?: string;
  spool?: string;
  act?: string | number | null;
  note?: string;
  endRef?: number;
  end?: number;
  split?: boolean;
  [key: string]: unknown;
}

export interface DsvDerivedLogRow extends DsvLogInputRow {
  i: number;
  end: number;
  dur: number;
  nextDay: boolean;
  day: number;
  band: number;
}

export interface CharterLookupEntry {
  type: string;
  category: string;
  account?: string;
}

export interface CharterCategoryBucket {
  byMonth: number[];
  min: number;
  account?: string;
  share?: number;
  usd?: number;
}

export interface CharterTableResult {
  months: string[];
  cat: Record<string, CharterCategoryBucket>;
  totalMin: number;
  usd: number;
  usdByMonth: number[];
  unpaid: { byMonth: number[]; usd: number; min: number };
  claim: { byMonth: number[]; usdByMonth: number[]; min: number; usd: number };
  perDay: (month: string) => Array<Record<string, number>>;
  rateDay: number;
}

const dayOf = (t: number): number => Math.floor(t / MIN_DAY) * MIN_DAY;

export function deriveLog(rows: DsvLogInputRow[], { end }: { end: number }): DsvDerivedLogRow[] {
  if (!rows.length) return [];
  const starts = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) starts[i] = rows[i].start;
  const wr = requireAnalysisWasm('deriveLog', wasmDsvDeriveLog(starts, end), new Float64Array(rows.length * 5));
  if (wr.length === 1 && wr[0] < 0) {
    const idx = Math.round(-wr[0] - 1);
    throw new Error(`Logbook row ${idx + 1}: Start ${rows[idx].start} is after the next row's Start`);
  }
  const out: DsvDerivedLogRow[] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const o = i * 5;
    out[i] = { ...rows[i], i, end: wr[o], dur: wr[o + 1], nextDay: wr[o + 2] !== 0, day: wr[o + 3], band: wr[o + 4] };
  }
  return out;
}

export function lastDays(derived: DsvDerivedLogRow[], n = 7): { from: number | null; rows: number[] } {
  if (!derived.length) return { from: null, rows: [] };
  const from = n === Infinity ? -Infinity : derived[derived.length - 1].day - (n - 1) * MIN_DAY;
  return { from, rows: derived.filter((r) => r.day >= from).map((r) => r.i) };
}

export function dayCheck(rows: DsvLogInputRow[], { end }: { end: number }): { days: Array<{ day: number; typedMin: number; cause: string | null }>; flagged: Array<{ day: number; typedMin: number; cause: string | null }> } {
  if (!rows.length) return { days: [], flagged: [] };
  const starts = new Float64Array(rows.length);
  const endRefs = new Int32Array(rows.length);
  for (let i = 0; i < rows.length; i++) { starts[i] = rows[i].start; endRefs[i] = rows[i].endRef || 1; }
  const wr = requireAnalysisWasm('dayCheck', wasmDsvDayCheck(starts, endRefs, end), new Float64Array(0));
  const CAUSES: Array<string | null> = [null, 'End two rows down', 'no 00:00 split', 'gap'];
  const days: Array<{ day: number; typedMin: number; cause: string | null }> = [];
  for (let i = 0; i < wr.length; i += 3) {
    days.push({ day: wr[i], typedMin: wr[i + 1], cause: wr[i + 2] === 0 ? null : (CAUSES[wr[i + 2]] ?? 'gap') });
  }
  return { days, flagged: days.filter((d) => d.typedMin !== MIN_DAY) };
}

export function fixDays(rows: DsvLogInputRow[], { end }: { end: number }): { rows: DsvLogInputRow[]; splits: number; endFixed: number } {
  const out: DsvLogInputRow[] = [];
  let splits = 0, endFixed = 0;
  rows.forEach((r, i) => {
    const trueEnd = i + 1 < rows.length ? rows[i + 1].start : end, k = i + (r.endRef || 1), te = k < rows.length ? rows[k].start : end;
    const row: DsvLogInputRow = { ...r };
    if (te !== trueEnd) { row.endRef = 1; endFixed++; }
    out.push(row);
    for (let m = dayOf(r.start) + MIN_DAY; m < trueEnd; m += MIN_DAY) {
      out.push({ ...r, start: m, desc: 'split at 00:00 by Solvarium', endRef: 1, note: '', split: true });
      splits++;
    }
  });
  return { rows: out, splits, endFixed };
}

export function breakdowns(derived: DsvDerivedLogRow[], catOf: (type: string) => string): Array<{ i: number; close: number | null; min: number; between: number[] }> {
  if (derived.length) {
    const starts = new Float64Array(derived.length);
    const ends = new Float64Array(derived.length);
    const catCodes = new Uint8Array(derived.length);
    const platIds = new Uint32Array(derived.length);
    const pMap = new Map<string, number>();
    for (let i = 0; i < derived.length; i++) {
      const r = derived[i];
      starts[i] = r.start;
      ends[i] = r.end;
      const c = catOf(r.type);
      catCodes[i] = c === 'Breakdown' ? 1 : c === 'Operational' ? 2 : 0;
      const pk = r.platform ?? '\u0000';
      let pid = pMap.get(pk);
      if (pid === undefined) { pid = pMap.size; pMap.set(pk, pid); }
      platIds[i] = pid;
    }
    const wr = requireAnalysisWasm('breakdowns', wasmDsvBreakdowns(starts, ends, catCodes, platIds), new Float64Array(0));
    const res: Array<{ i: number; close: number | null; min: number; between: number[] }> = [];
    for (let k = 0; k < wr.length; k += 3) {
      const i = wr[k];
      const close = wr[k + 1] < 0 ? null : wr[k + 1];
      res.push({ i, close, min: wr[k + 2], between: close == null ? [] : derived.slice(i + 1, close).map((x) => x.i) });
    }
    return res;
  }
  return [];
}

export function typePicker(lookup: CharterLookupEntry[]): { types: string[]; error: string | null } {
  const bad = lookup.filter((t) => !t.type || /#REF|#N\/A/i.test(t.type) || !t.category);
  if (bad.length) return { types: [], error: `The type list has ${bad.length} broken entries (#REF or no category); re-point it to the Charter lookup.` };
  return { types: lookup.map((t) => t.type), error: null };
}

export function pickLists(registers: { sealines: Array<{ id: string }>; platforms: string[]; spools: Array<{ id: string; sealine: string }> }): { sealines: string[]; platforms: string[]; spools: (sl?: string) => string[] } {
  const sealines = registers.sealines.map((s) => s.id);
  return {
    sealines, platforms: registers.platforms.slice(),
    spools: (sl) => registers.spools.filter((s) => !sl || s.sealine === sl).map((s) => s.id),
  };
}

export function logToSchedule(
  derived: DsvDerivedLogRow[],
  catOf: (type: string) => string,
  acts: Record<string | number, { plannedMin?: number | null } | undefined> = {},
): { byAct: Map<string | number, { rows: number[]; aStart: number; aFinish: number; min: number; workMin: number; breakdownMin: number; plannedMin: number | null }>; linked: number; total: number } {
  const byAct = new Map<string | number, { rows: number[]; aStart: number; aFinish: number; min: number; workMin: number; breakdownMin: number; plannedMin: number | null }>();
  let linked = 0;
  for (const r of derived) {
    if (r.act == null || r.act === '') continue;
    linked++;
    let a = byAct.get(r.act);
    if (!a) { a = { rows: [], aStart: r.start, aFinish: r.end, min: 0, workMin: 0, breakdownMin: 0, plannedMin: acts[r.act]?.plannedMin ?? null }; byAct.set(r.act, a); }
    a.rows.push(r.i);
    a.aStart = Math.min(a.aStart, r.start); a.aFinish = Math.max(a.aFinish, r.end); a.min += r.dur;
    if (catOf(r.type) === 'Breakdown') a.breakdownMin += r.dur; else a.workMin += r.dur;
  }
  return { byAct, linked, total: derived.length };
}

export function hoursBy<K>(derived: DsvDerivedLogRow[], key: (row: DsvDerivedLogRow) => K): Map<K, number> {
  const m = new Map<K, number>();
  for (const r of derived) { const k = key(r); m.set(k, (m.get(k) || 0) + r.dur); }
  return m;
}

export function mapTypes(lookup: CharterLookupEntry[], categories: string[]): { byType: Map<string, CharterLookupEntry>; unmapped: string[]; counts: Record<string, number> } {
  const byType = new Map(lookup.map((t) => [t.type, t])), counts = Object.fromEntries(categories.map((c) => [c, 0]));
  const unmapped = lookup.filter((t) => !categories.includes(t.category) || !t.account).map((t) => t.type);
  for (const t of lookup) if (t.category in counts) counts[t.category]++;
  return { byType, unmapped, counts };
}

export function greyArea(
  rows: DsvLogInputRow[],
  { firstRow = 4, type = 'Grey area' }: { firstRow?: number; type?: string } = {},
): { rows: Array<{ i: number; sheetRow: number; start: number; min: number; note: string; platform: string | undefined }>; min: number; missing: Array<{ i: number; sheetRow: number; start: number; min: number; note: string; platform: string | undefined }>; blocked: boolean } {
  const g: Array<{ i: number; sheetRow: number; start: number; min: number; note: string; platform: string | undefined }> = [];
  rows.forEach((r, i) => {
    if (r.type !== type) return;
    const end = r.end ?? (i + 1 < rows.length ? rows[i + 1].start : r.start);
    g.push({ i, sheetRow: i + firstRow, start: r.start, min: end - r.start, note: String(r.note || '').trim(), platform: r.platform });
  });
  const missing = g.filter((x) => !x.note);
  return { rows: g, min: g.reduce((s, x) => s + x.min, 0), missing, blocked: missing.length > 0 };
}

const monthKey = (t: number): string => new Date(t * 60000).toISOString().slice(0, 7);
export function charterTable(
  derived: DsvDerivedLogRow[],
  { lookup, rateDay, shares, claimCats = ['Weather', 'Standby (Operator)'] }: { lookup: CharterLookupEntry[]; rateDay: number; shares: Record<string, number>; claimCats?: string[] },
): CharterTableResult {
  const byType = new Map(lookup.map((t) => [t.type, t]));
  if (derived.length) {
    const catNames: string[] = [];
    const catAcc: Array<string | undefined> = [];
    const catIdx = new Map<string, number>();
    const starts = new Float64Array(derived.length);
    const ends = new Float64Array(derived.length);
    const catIds = new Uint32Array(derived.length);
    const dayOrder = new Map<number, number[]>();
    for (let i = 0; i < derived.length; i++) {
      const r = derived[i];
      const t = byType.get(r.type);
      if (!t) throw new Error(`Logbook row ${r.i + 1}: type "${r.type}" is not in the Charter lookup`);
      let ci = catIdx.get(t.category);
      if (ci === undefined) { ci = catNames.length; catNames.push(t.category); catAcc.push(t.account); catIdx.set(t.category, ci); }
      starts[i] = r.start;
      ends[i] = r.end;
      catIds[i] = ci;
      for (let s = r.start; s < r.end;) {
        const ds = dayOf(s);
        let ord = dayOrder.get(ds);
        if (!ord) { ord = []; dayOrder.set(ds, ord); }
        if (!ord.includes(ci)) ord.push(ci);
        s = Math.min(r.end, ds + MIN_DAY);
      }
    }
    const nCats = catNames.length;
    const catShares = new Float64Array(nCats);
    const claimFlags = new Uint8Array(nCats);
    const claimSet = new Set(claimCats);
    for (let c = 0; c < nCats; c++) {
      catShares[c] = shares[catNames[c]] ?? 0;
      claimFlags[c] = claimSet.has(catNames[c]) ? 1 : 0;
    }
    const wr = requireAnalysisWasm('charterTable', wasmDsvCharterTable(starts, ends, catIds, catShares, claimFlags, nCats, rateDay), new Float64Array(8));
    let pos = 0;
    const nm = wr[pos++];
    const months: string[] = [];
    for (let m = 0; m < nm; m++) {
      const ym = wr[pos++];
      const y = Math.floor((ym - 1) / 12);
      const mo = ym - y * 12;
      months.push(`${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}`);
    }
    const totalMin = wr[pos++];
    const totalUsd = wr[pos++];
    const usdByMonth = Array.from(wr.subarray(pos, pos + nm)); pos += nm;
    const unpaidMin = wr[pos++];
    const unpaidUsd = wr[pos++];
    const unpaidByMonth = Array.from(wr.subarray(pos, pos + nm)); pos += nm;
    const claimMin = wr[pos++];
    const claimUsd = wr[pos++];
    const claimByMonth = Array.from(wr.subarray(pos, pos + nm)); pos += nm;
    const claimUsdByMonth = Array.from(wr.subarray(pos, pos + nm)); pos += nm;
    const cat: Record<string, CharterCategoryBucket> = {};
    for (let c = 0; c < nCats; c++) {
      const seen = wr[pos++];
      const cMin = wr[pos++];
      const cUsd = wr[pos++];
      const bm = Array.from(wr.subarray(pos, pos + nm)); pos += nm;
      if (seen !== 0) {
        cat[catNames[c]] = { byMonth: bm, min: cMin, account: catAcc[c], share: catShares[c], usd: cUsd };
      }
    }
    const nDays = wr[pos++];
    const perDayEntries: Array<[number, Record<string, number>]> = [];
    for (let d = 0; d < nDays; d++) {
      const day = wr[pos++];
      const vals = wr.subarray(pos, pos + nCats); pos += nCats;
      const obj: Record<string, number> = {};
      const ord = dayOrder.get(day);
      if (ord) {
        for (const c of ord) if (vals[c] !== 0) obj[catNames[c]] = vals[c];
      } else {
        for (let c = 0; c < nCats; c++) if (vals[c] !== 0) obj[catNames[c]] = vals[c];
      }
      perDayEntries.push([day, obj]);
    }
    const perDay = (month: string): Array<Record<string, number>> =>
      perDayEntries.filter(([d]) => monthKey(d) === month).map(([day, c]) => ({ day, ...c }));
    return {
      months,
      cat,
      totalMin,
      usd: totalUsd,
      usdByMonth,
      unpaid: { byMonth: unpaidByMonth, usd: unpaidUsd, min: unpaidMin },
      claim: { byMonth: claimByMonth, usdByMonth: claimUsdByMonth, min: claimMin, usd: claimUsd },
      perDay,
      rateDay,
    };
  }
  return {
    months: [],
    cat: {},
    totalMin: 0,
    usd: 0,
    usdByMonth: [],
    unpaid: { byMonth: [], usd: 0, min: 0 },
    claim: { byMonth: [], usdByMonth: [], min: 0, usd: 0 },
    perDay: () => [],
    rateDay,
  };
}

export function allowances(
  table: CharterTableResult,
  { days, breakdownH = 24, perDays = 30, standbyDays = 12 }: { days: number; breakdownH?: number; perDays?: number; standbyDays?: number },
): { breakdown: { used: number; allow: number }; standby: { used: number; allow: number } } {
  return {
    breakdown: { used: table.cat.Breakdown?.min || 0, allow: Math.round((days * breakdownH * 60) / perDays) },
    standby: { used: table.cat['Standby (Operator)']?.min || 0, allow: standbyDays * MIN_DAY },
  };
}

export function charterPeriod(derived: DsvDerivedLogRow[], { onHire, offHire = null }: { onHire: number; offHire?: number | null }): { outsideMin: number } {
  if (!derived.length) return { outsideMin: 0 };
  const starts = new Float64Array(derived.length);
  const ends = new Float64Array(derived.length);
  for (let i = 0; i < derived.length; i++) { starts[i] = derived[i].start; ends[i] = derived[i].end; }
  return { outsideMin: requireAnalysisWasm('charterPeriod', wasmDsvCharterPeriod(starts, ends, onHire, offHire), 0) };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function charterSheet(
  table: CharterTableResult,
  { title, categories, claimFrom = 'Contractor A', claimTo = 'Operator B' }: { title: string; categories: string[]; claimFrom?: string; claimTo?: string },
): Array<Array<string | number>> {
  const h = (m: number): number => m / 60, mons = table.months.map((k) => MON[+k.slice(5, 7) - 1]);
  const head = ['Hours by category', ...mons, 'Total h', 'Paid', 'USD'];
  const rows: Array<Array<string | number>> = [[title], [`Day rate USD ${table.rateDay} (${table.rateDay / 24} / h) · ${h(table.totalMin)} h · rewritten in place on every run, the Logbook is never touched`], [], head];
  for (const c of categories) { const v = table.cat[c]; if (v) rows.push([c, ...v.byMonth.map(h), h(v.min), v.share ?? 0, v.usd ?? 0]); }
  rows.push(['Total', ...table.months.map((_, i) => h(categories.reduce((s, c) => s + (table.cat[c]?.byMonth[i] || 0), 0))), h(table.totalMin), '', table.usd]);
  rows.push(['USD by month', ...table.usdByMonth, '', '', table.usd]);
  rows.push([`Unpaid · ${claimFrom}`, ...table.unpaid.byMonth, h(table.unpaid.min), '', table.unpaid.usd]);
  rows.push([], [`Standby claim to ${claimTo} · from ${claimFrom}`], ['Claim', ...mons, 'Total h', 'Paid', 'USD']);
  for (const c of ['Weather', 'Standby (Operator)']) { const v = table.cat[c]; if (v) rows.push([c, ...v.byMonth.map(h), h(v.min), v.share ?? 0, v.usd ?? 0]); }
  rows.push(['Claim hours', ...table.claim.byMonth.map(h), h(table.claim.min)]);
  rows.push(['Claim USD', ...table.claim.usdByMonth, '', '', table.claim.usd]);
  return rows;
}
