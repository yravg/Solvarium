// XLG-32..39 the DSV Logbook (board 29) and the Charter summary (board 30). Pure; moments are integer minutes (dsvTime.js), hours are
// minutes / 60 at the edge only.
import { MIN_DAY } from './dsvTime.ts';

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
  const out: DsvDerivedLogRow[] = [];
  let band = 0, prevDay: number | null = null;
  rows.forEach((r, i) => {
    const e = i + 1 < rows.length ? rows[i + 1].start : end, day = dayOf(r.start);
    if (e < r.start) throw new Error(`Logbook row ${i + 1}: Start ${r.start} is after the next row's Start`);
    if (prevDay != null && day !== prevDay) band ^= 1;
    prevDay = day;
    out.push({ ...r, i, end: e, dur: e - r.start, nextDay: dayOf(e) > day, day, band });
  });
  return out;
}

export function lastDays(derived: DsvDerivedLogRow[], n = 7): { from: number | null; rows: number[] } {
  if (!derived.length) return { from: null, rows: [] };
  const from = n === Infinity ? -Infinity : derived[derived.length - 1].day - (n - 1) * MIN_DAY;
  return { from, rows: derived.filter((r) => r.day >= from).map((r) => r.i) };
}

function typedEnds(rows: DsvLogInputRow[], end: number): number[] {
  return rows.map((r, i) => { const k = i + (r.endRef || 1); return k < rows.length ? rows[k].start : end; });
}

export function dayCheck(rows: DsvLogInputRow[], { end }: { end: number }): { days: Array<{ day: number; typedMin: number; cause: string | null }>; flagged: Array<{ day: number; typedMin: number; cause: string | null }> } {
  const te = typedEnds(rows, end), by = new Map<number, number>(), cause = new Map<number, string>();
  rows.forEach((r, i) => {
    const d = dayOf(r.start);
    by.set(d, (by.get(d) || 0) + te[i] - r.start);
    const trueEnd = i + 1 < rows.length ? rows[i + 1].start : end;
    if (te[i] !== trueEnd) cause.set(d, 'End two rows down');
    else if (dayOf(trueEnd - 1) > d) { cause.set(d, cause.get(d) || 'no 00:00 split'); const n = dayOf(trueEnd - 1); if (!cause.has(n)) cause.set(n, 'no 00:00 split'); }
  });
  const days = [...by.keys()].sort((a, b) => a - b).map((day) => ({ day, typedMin: by.get(day)!, cause: by.get(day) === MIN_DAY ? null : cause.get(day) || 'gap' }));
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
  const res: Array<{ i: number; close: number | null; min: number; between: number[] }> = [];
  derived.forEach((r, i) => {
    if (catOf(r.type) !== 'Breakdown') return;
    let close: number | null = null;
    for (let j = i + 1; j < derived.length; j++) if (catOf(derived[j].type) === 'Operational' && derived[j].platform === r.platform) { close = j; break; }
    res.push({ i, close, min: (close == null ? derived[derived.length - 1].end : derived[close].start) - r.start, between: close == null ? [] : derived.slice(i + 1, close).map((x) => x.i) });
  });
  return res;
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
  const months: string[] = [], cat: Record<string, CharterCategoryBucket> = {}, perDayMap = new Map<number, Record<string, number>>();
  const mi = (k: string): number => { let x = months.indexOf(k); if (x < 0) { months.push(k); x = months.length - 1; } return x; };
  for (const r of derived) {
    const t = byType.get(r.type);
    if (!t) throw new Error(`Logbook row ${r.i + 1}: type "${r.type}" is not in the Charter lookup`);
    for (let s = r.start; s < r.end;) {
      const e = Math.min(r.end, dayOf(s) + MIN_DAY), x = mi(monthKey(s));
      const c = (cat[t.category] ||= { byMonth: [], min: 0, account: t.account });
      c.byMonth[x] = (c.byMonth[x] || 0) + e - s; c.min += e - s;
      const dk = dayOf(s), pd = perDayMap.get(dk) || {}; pd[t.category] = (pd[t.category] || 0) + e - s; perDayMap.set(dk, pd);
      s = e;
    }
  }
  const usdOf = (min: number, c: string): number => Math.round((min * rateDay * (shares[c] ?? 0)) / MIN_DAY);
  const fill = (a: number[]): number[] => months.map((_, i) => a[i] || 0);
  let totalMin = 0;
  const usdByMonth = months.map(() => 0), unpaid = { byMonth: months.map(() => 0), usd: 0, min: 0 };
  for (const [c, v] of Object.entries(cat)) {
    v.byMonth = fill(v.byMonth); v.share = shares[c] ?? 0; v.usd = usdOf(v.min, c); totalMin += v.min;
    v.byMonth.forEach((m, i) => { usdByMonth[i] += usdOf(m, c); });
    if (!v.share) { v.byMonth.forEach((m, i) => { unpaid.byMonth[i] += Math.round((m * rateDay) / MIN_DAY); }); unpaid.usd += Math.round((v.min * rateDay) / MIN_DAY); unpaid.min += v.min; }
  }
  const claimByMonth = months.map((_, i) => claimCats.reduce((s, c) => s + (cat[c]?.byMonth[i] || 0), 0));
  const claimUsdByMonth = months.map((_, i) => claimCats.reduce((s, c) => s + usdOf(cat[c]?.byMonth[i] || 0, c), 0));
  const claim = { byMonth: claimByMonth, usdByMonth: claimUsdByMonth, min: claimByMonth.reduce((a, b) => a + b, 0), usd: claimUsdByMonth.reduce((a, b) => a + b, 0) };
  const perDay = (month: string): Array<Record<string, number>> =>
    [...perDayMap.entries()].filter(([d]) => monthKey(d) === month).sort((a, b) => a[0] - b[0]).map(([day, c]) => ({ day, ...c }));
  return { months, cat, totalMin, usd: usdByMonth.reduce((a, b) => a + b, 0), usdByMonth, unpaid, claim, perDay, rateDay };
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
  let outsideMin = 0;
  for (const r of derived) {
    if (r.start < onHire) outsideMin += Math.min(r.end, onHire) - r.start;
    if (offHire != null && r.end > offHire) outsideMin += r.end - Math.max(r.start, offHire);
  }
  return { outsideMin };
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
