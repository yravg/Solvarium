// CLAIMS-19 (WF-T19) disruption by the measured mile: the productivity of the unimpacted periods (quantity per hour) is the reference; each
// impacted period's lost hours are its hours minus the hours its quantity would have taken at the reference rate. Read from a quantities /
// hours sheet (a progress or labour return). Pure, deterministic; nothing is estimated that the sheet does not hold.
//
// Contract
//   measuredMile(sheets, { reference?: [from, to] period labels, rate?: number per hour }) ->
//     { ok: true, sheet, headerRow, cols: { period, qty, hours, flag? }, basis: 'flag' | 'reference', ref: { periods: [label], qty, hours, rate },
//       rows: [{ line, period, qty, hours, rate, impacted, lostH }], lostH, cost: number | null, unit (the quantity header's "(m3)", else 'units') }
//     | { ok: false, reason: 'no-header' | 'no-reference' | 'no-impacted' | 'no-rows', sheet?, cols? }
//   sheets: [{ name, rows }] (chat reference sheets). The header row names a period (period / week / month / date), a quantity (quantity /
//   qty / units / installed / output / production) and hours (hours / man-hours / mh / hrs). The impacted periods come from a column that
//   says so (impacted / disrupted / affected: yes / no, y / n, 1 / 0, true / false), else from `reference` (an inclusive range of period
//   labels in sheet order = the unimpacted periods, every other period impacted). Neither -> 'no-reference' (the caller asks which).
//   rate (unit per hour) = quantity / hours; lostH = max(0, hours - quantity / reference rate), rounded to 0.1 h; cost = lostH x `rate`.
//   referenceIn(msg) -> [from, to] | null   "reference periods W1 to W4", "unimpacted weeks 1-4", "measured mile W2-W5"
const norm = (h) => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const COL = {
  period: /^(?:period|week|wk|month|date|day|shift|period ending|week ending|w e|reporting period)\b|\b(?:period|week|month)\s*(?:no|number|ending)?$/,
  qty: /\b(?:quantity|qty|units|installed|output|production|produced|placed|laid|erected|completed|done)\b|\b(?:m3|m2|lm|tonnes?|tons?|t)\b/,
  hours: /\b(?:hours|hrs|hr|man ?hours|manhours|mh|labour|labor|work ?hours|crew hours)\b/,
  flag: /\b(?:impacted|disrupted|affected|impact|disruption)\b/,
};
const YES = /^(?:y|yes|true|1|x|impacted|disrupted|affected)$/i, NO = /^(?:n|no|false|0|-|unimpacted|normal|none)?$/i;
const numOf = (v) => { const s = String(v == null ? '' : v).replace(/,/g, '').trim(), m = /^-?\d+(?:\.\d+)?/.exec(s); return m ? +m[0] : null; };
const r1 = (x) => Math.round(x * 10) / 10, r3 = (x) => Math.round(x * 1000) / 1000;

export function referenceIn(msg) {
  const m = /\b(?:reference|unimpacted|un-impacted|measured\s+mile|baseline\s+productivity)\b[^.?!]{0,30}?\b(?:periods?|weeks?|months?|from)?\s*([a-z]*\s?\d+[a-z0-9]*)\s*(?:-|–|to|through|until)\s*([a-z]*\s?\d+[a-z0-9]*)\b/i.exec(String(msg || ''));
  return m ? [m[1].trim(), m[2].trim()] : null;
}

export function measuredMile(sheets, { reference = null, rate = null } = {}) {
  for (const s of sheets || []) {
    const grid = s.rows || s.grid || [];
    for (let i = 0; i < Math.min(grid.length, 30); i++) {
      const cols = {};
      (grid[i] || []).forEach((c, j) => { const h = norm(c); if (!h) return; for (const k of ['flag', 'hours', 'period', 'qty']) if (cols[k] == null && COL[k].test(h)) { cols[k] = j; break; } });
      if (cols.period == null || cols.qty == null || cols.hours == null) continue;
      const head = grid[i], names = Object.fromEntries(Object.entries(cols).map(([k, j]) => [k, String(head[j])]));
      const rows = grid.slice(i + 1).map((r, k) => ({ line: i + k + 2, period: String(r[cols.period] == null ? '' : r[cols.period]).trim(), qty: numOf(r[cols.qty]), hours: numOf(r[cols.hours]), flag: cols.flag == null ? null : String(r[cols.flag] == null ? '' : r[cols.flag]).trim() }))
        .filter(r => r.period && r.qty != null && r.hours != null && r.hours > 0);
      if (!rows.length) return { ok: false, reason: 'no-rows', sheet: s.name, cols: names };
      let basis;
      if (cols.flag != null && rows.every(r => YES.test(r.flag) || NO.test(r.flag))) { basis = 'flag'; for (const r of rows) r.impacted = YES.test(r.flag); }
      else if (reference) {
        const lo = rows.findIndex(r => r.period.toLowerCase() === reference[0].toLowerCase()), hi = rows.findIndex(r => r.period.toLowerCase() === reference[1].toLowerCase());
        if (lo < 0 || hi < lo) return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods: rows.map(r => r.period) };
        basis = 'reference'; rows.forEach((r, k) => { r.impacted = k < lo || k > hi; });
      } else return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods: rows.map(r => r.period) };
      const ref = rows.filter(r => !r.impacted), imp = rows.filter(r => r.impacted);
      if (!ref.length) return { ok: false, reason: 'no-reference', sheet: s.name, cols: names, periods: rows.map(r => r.period) };
      if (!imp.length) return { ok: false, reason: 'no-impacted', sheet: s.name, cols: names };
      const rq = ref.reduce((a, r) => a + r.qty, 0), rh = ref.reduce((a, r) => a + r.hours, 0), refRate = rq / rh;
      const out = rows.map(r => ({ line: r.line, period: r.period, qty: r.qty, hours: r.hours, rate: r3(r.qty / r.hours), impacted: r.impacted, lostH: r.impacted ? r1(Math.max(0, r.hours - r.qty / refRate)) : 0 }));
      const lostH = r1(out.reduce((a, r) => a + r.lostH, 0));
      return { ok: true, sheet: s.name, headerRow: i + 1, cols: names, basis, ref: { periods: ref.map(r => r.period), qty: rq, hours: rh, rate: r3(refRate) }, rows: out, lostH,
        cost: rate != null && Number.isFinite(+rate) ? Math.round(lostH * rate * 100) / 100 : null, unit: (/\(([^)]+)\)/.exec(names.qty) || [])[1] || 'units' };
    }
  }
  return { ok: false, reason: 'no-header' };
}
