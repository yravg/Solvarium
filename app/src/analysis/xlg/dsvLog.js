// XLG-32..39 the DSV Logbook (board 29) and the Charter summary (board 30). Pure; moments are integer minutes (dsvTime.js), hours are
// minutes / 60 at the edge only.
//
// Input rows (the Logbook as typed, in sheet order): [{ start, type, desc, sealine, platform, spool, act, note, endRef = 1 }]. Only Start is
// typed; endRef is the row offset the End formula points to (=B[+1] normally; 2 when it points two rows down). `end` = the start of the
// "Last Row" sentinel, the end of the last row. lookup (the Charter lookup sheet): [{ type, category, account }]; shares: { category: paid
// share 0..1 }.
//
// deriveLog(rows, { end }) -> [{ ...row, i, end, dur, nextDay (End shown as 00:00+1), day (minute of its 00:00), band (zebra 0 / 1 by day) }]
//   End = the next row's Start, the true value whatever the End formula says.
// lastDays(derived, n = 7) -> { from, rows (indices) } the default filter; n = Infinity gives every day.
// dayCheck(rows, { end }) -> { days: [{ day, typedMin, cause }], flagged } typed hours per Date as the sheet sums them (End from the formula,
//   so a row that crosses midnight counts on its start day); cause 'no 00:00 split' | 'End two rows down'.
// fixDays(rows, { end }) -> { rows, splits, endFixed } adds a split row at 00:00 for each row that crosses midnight (its type, desc 'split at
//   00:00 by Solvarium') and repairs only the End formulas that change hours; never edits a typed Start or a description.
// breakdowns(derived, catOf) -> [{ i, close (index of the first later Operational row on the same platform, or null), min, between }]
// typePicker(lookup) -> { types (38, in lookup order), error } refuses a list with #REF or a type without a category.
// pickLists(registers) -> { sealines, platforms, spools(sealine) } from the registers (no typed free text).
// logToSchedule(derived, catOf, acts) -> { byAct: Map(act -> { rows, aStart, aFinish, min, workMin, breakdownMin, plannedMin }), linked, total }
// hoursBy(derived, key) -> Map(key(row) -> minutes), clipped to days is not needed for totals.
// mapTypes(lookup, categories) -> { byType: Map, unmapped, counts: { category: n types } }
// greyArea(rows) -> { rows: [{ i, sheetRow, min, note }], min, missing: [...], blocked } (sheetRow = index + firstRow)
// charterTable(derived, { lookup, rateDay, shares, accounts }) -> { months: ['YYYY-MM'], cat: { category: { byMonth: [min], min, usd } }, totalMin,
//   usdByMonth, unpaid: { byMonth, usd }, claim: { byMonth: [min], min, usdByMonth, usd }, perDay(month) } split at midnight before months.
// allowances(table, { days, breakdownH = 24, perDays = 30, standbyDays = 12 }) -> { breakdown: { used, allow }, standby: { used, allow } } (min)
// charterPeriod(derived, { onHire, offHire }) -> { outsideMin } (offHire null = open)
// charterSheet(table, meta) -> 2D array of values (no formulas): the Charter summary, rewritten in place on each run.
import { MIN_DAY } from './dsvTime.js';

const dayOf = (t) => Math.floor(t / MIN_DAY) * MIN_DAY;

export function deriveLog(rows, { end }) {
  const out = [];
  let band = 0, prevDay = null;
  rows.forEach((r, i) => {
    const e = i + 1 < rows.length ? rows[i + 1].start : end, day = dayOf(r.start);
    if (e < r.start) throw new Error(`Logbook row ${i + 1}: Start ${r.start} is after the next row's Start`);
    if (prevDay != null && day !== prevDay) band ^= 1;
    prevDay = day;
    out.push({ ...r, i, end: e, dur: e - r.start, nextDay: dayOf(e) > day, day, band });
  });
  return out;
}

export function lastDays(derived, n = 7) {
  if (!derived.length) return { from: null, rows: [] };
  const from = n === Infinity ? -Infinity : derived[derived.length - 1].day - (n - 1) * MIN_DAY;
  return { from, rows: derived.filter((r) => r.day >= from).map((r) => r.i) };
}

function typedEnds(rows, end) {
  return rows.map((r, i) => { const k = i + (r.endRef || 1); return k < rows.length ? rows[k].start : end; });
}
export function dayCheck(rows, { end }) {
  const te = typedEnds(rows, end), by = new Map(), cause = new Map();
  rows.forEach((r, i) => {
    const d = dayOf(r.start);
    by.set(d, (by.get(d) || 0) + te[i] - r.start);
    const trueEnd = i + 1 < rows.length ? rows[i + 1].start : end;
    if (te[i] !== trueEnd) cause.set(d, 'End two rows down');
    else if (dayOf(trueEnd - 1) > d) { cause.set(d, cause.get(d) || 'no 00:00 split'); const n = dayOf(trueEnd - 1); if (!cause.has(n)) cause.set(n, 'no 00:00 split'); }
  });
  const days = [...by.keys()].sort((a, b) => a - b).map((day) => ({ day, typedMin: by.get(day), cause: by.get(day) === MIN_DAY ? null : cause.get(day) || 'gap' }));
  return { days, flagged: days.filter((d) => d.typedMin !== MIN_DAY) };
}

export function fixDays(rows, { end }) {
  const out = [];
  let splits = 0, endFixed = 0;
  rows.forEach((r, i) => {
    const trueEnd = i + 1 < rows.length ? rows[i + 1].start : end, k = i + (r.endRef || 1), te = k < rows.length ? rows[k].start : end;
    const row = { ...r };
    if (te !== trueEnd) { row.endRef = 1; endFixed++; }
    out.push(row);
    for (let m = dayOf(r.start) + MIN_DAY; m < trueEnd; m += MIN_DAY) {
      out.push({ ...r, start: m, desc: 'split at 00:00 by Solvarium', endRef: 1, note: '', split: true });
      splits++;
    }
  });
  return { rows: out, splits, endFixed };
}

export function breakdowns(derived, catOf) {
  const res = [];
  derived.forEach((r, i) => {
    if (catOf(r.type) !== 'Breakdown') return;
    let close = null;
    for (let j = i + 1; j < derived.length; j++) if (catOf(derived[j].type) === 'Operational' && derived[j].platform === r.platform) { close = j; break; }
    res.push({ i, close, min: (close == null ? derived[derived.length - 1].end : derived[close].start) - r.start, between: close == null ? [] : derived.slice(i + 1, close).map((x) => x.i) });
  });
  return res;
}

export function typePicker(lookup) {
  const bad = lookup.filter((t) => !t.type || /#REF|#N\/A/i.test(t.type) || !t.category);
  if (bad.length) return { types: [], error: `The type list has ${bad.length} broken entries (#REF or no category); re-point it to the Charter lookup.` };
  return { types: lookup.map((t) => t.type), error: null };
}
export function pickLists(registers) {
  const sealines = registers.sealines.map((s) => s.id);
  return {
    sealines, platforms: registers.platforms.slice(),
    spools: (sl) => registers.spools.filter((s) => !sl || s.sealine === sl).map((s) => s.id),
  };
}

export function logToSchedule(derived, catOf, acts = {}) {
  const byAct = new Map();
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

export function hoursBy(derived, key) {
  const m = new Map();
  for (const r of derived) { const k = key(r); m.set(k, (m.get(k) || 0) + r.dur); }
  return m;
}

export function mapTypes(lookup, categories) {
  const byType = new Map(lookup.map((t) => [t.type, t])), counts = Object.fromEntries(categories.map((c) => [c, 0]));
  const unmapped = lookup.filter((t) => !categories.includes(t.category) || !t.account).map((t) => t.type);
  for (const t of lookup) if (t.category in counts) counts[t.category]++;
  return { byType, unmapped, counts };
}

export function greyArea(rows, { firstRow = 4, type = 'Grey area' } = {}) {
  const g = [];
  rows.forEach((r, i) => {
    if (r.type !== type) return;
    const end = r.end ?? (i + 1 < rows.length ? rows[i + 1].start : r.start);
    g.push({ i, sheetRow: i + firstRow, start: r.start, min: end - r.start, note: String(r.note || '').trim(), platform: r.platform });
  });
  const missing = g.filter((x) => !x.note);
  return { rows: g, min: g.reduce((s, x) => s + x.min, 0), missing, blocked: missing.length > 0 };
}

const monthKey = (t) => new Date(t * 60000).toISOString().slice(0, 7);
export function charterTable(derived, { lookup, rateDay, shares, claimCats = ['Weather', 'Standby (Operator)'] }) {
  const byType = new Map(lookup.map((t) => [t.type, t]));
  const months = [], cat = {}, perDayMap = new Map();
  const mi = (k) => { let x = months.indexOf(k); if (x < 0) { months.push(k); x = months.length - 1; } return x; };
  for (const r of derived) {
    const t = byType.get(r.type);
    if (!t) throw new Error(`Logbook row ${r.i + 1}: type "${r.type}" is not in the Charter lookup`);
    // split at midnight so a row that crosses it counts on both days
    for (let s = r.start; s < r.end;) {
      const e = Math.min(r.end, dayOf(s) + MIN_DAY), x = mi(monthKey(s));
      const c = (cat[t.category] ||= { byMonth: [], min: 0, account: t.account });
      c.byMonth[x] = (c.byMonth[x] || 0) + e - s; c.min += e - s;
      const dk = dayOf(s), pd = perDayMap.get(dk) || {}; pd[t.category] = (pd[t.category] || 0) + e - s; perDayMap.set(dk, pd);
      s = e;
    }
  }
  const usdOf = (min, c) => Math.round((min * rateDay * (shares[c] ?? 0)) / MIN_DAY);
  const fill = (a) => months.map((_, i) => a[i] || 0);
  let totalMin = 0;
  const usdByMonth = months.map(() => 0), unpaid = { byMonth: months.map(() => 0), usd: 0, min: 0 };
  for (const [c, v] of Object.entries(cat)) {
    v.byMonth = fill(v.byMonth); v.share = shares[c] ?? 0; v.usd = usdOf(v.min, c); totalMin += v.min;
    v.byMonth.forEach((m, i) => { usdByMonth[i] += usdOf(m, c); });
    if (!v.share) { v.byMonth.forEach((m, i) => { unpaid.byMonth[i] += Math.round((m * rateDay) / MIN_DAY); }); unpaid.usd += Math.round((v.min * rateDay) / MIN_DAY); unpaid.min += v.min; }
  }
  const claim = { byMonth: months.map((_, i) => claimCats.reduce((s, c) => s + (cat[c]?.byMonth[i] || 0), 0)), usdByMonth: months.map((_, i) => claimCats.reduce((s, c) => s + usdOf(cat[c]?.byMonth[i] || 0, c), 0)) };
  claim.min = claim.byMonth.reduce((a, b) => a + b, 0); claim.usd = claim.usdByMonth.reduce((a, b) => a + b, 0);
  const perDay = (month) => [...perDayMap.entries()].filter(([d]) => monthKey(d) === month).sort((a, b) => a[0] - b[0]).map(([day, c]) => ({ day, ...c }));
  return { months, cat, totalMin, usd: usdByMonth.reduce((a, b) => a + b, 0), usdByMonth, unpaid, claim, perDay, rateDay };
}

export function allowances(table, { days, breakdownH = 24, perDays = 30, standbyDays = 12 }) {
  return {
    breakdown: { used: table.cat.Breakdown?.min || 0, allow: Math.round((days * breakdownH * 60) / perDays) },
    standby: { used: table.cat['Standby (Operator)']?.min || 0, allow: standbyDays * MIN_DAY },
  };
}

export function charterPeriod(derived, { onHire, offHire = null }) {
  let outsideMin = 0;
  for (const r of derived) {
    if (r.start < onHire) outsideMin += Math.min(r.end, onHire) - r.start;
    if (offHire != null && r.end > offHire) outsideMin += r.end - Math.max(r.start, offHire);
  }
  return { outsideMin };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function charterSheet(table, { title, categories, claimFrom = 'Contractor A', claimTo = 'Operator B' }) {
  const h = (m) => m / 60, mons = table.months.map((k) => MON[+k.slice(5, 7) - 1]);
  const head = ['Hours by category', ...mons, 'Total h', 'Paid', 'USD'];
  const rows = [[title], [`Day rate USD ${table.rateDay} (${table.rateDay / 24} / h) · ${h(table.totalMin)} h · rewritten in place on every run, the Logbook is never touched`], [], head];
  for (const c of categories) { const v = table.cat[c]; if (v) rows.push([c, ...v.byMonth.map(h), h(v.min), v.share, v.usd]); }
  rows.push([`Total`, ...table.months.map((_, i) => h(categories.reduce((s, c) => s + (table.cat[c]?.byMonth[i] || 0), 0))), h(table.totalMin), '', table.usd]);
  rows.push(['USD by month', ...table.usdByMonth, '', '', table.usd]);
  rows.push([`Unpaid · ${claimFrom}`, ...table.unpaid.byMonth, h(table.unpaid.min), '', table.unpaid.usd]);
  rows.push([], [`Standby claim to ${claimTo} · from ${claimFrom}`], ['Claim', ...mons, 'Total h', 'Paid', 'USD']);
  for (const c of ['Weather', 'Standby (Operator)']) { const v = table.cat[c]; if (v) rows.push([c, ...v.byMonth.map(h), h(v.min), v.share, v.usd]); }
  rows.push(['Claim hours', ...table.claim.byMonth.map(h), h(table.claim.min)]);
  rows.push(['Claim USD', ...table.claim.usdByMonth, '', '', table.claim.usd]);
  return rows;
}
