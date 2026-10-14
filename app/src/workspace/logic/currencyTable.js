// F-01 (F64 Currencies tab): the dated rate table and the Spider multiplier export preview. Pure; the window shows what this returns.
//   rateTable(currencies, base, rateDate)     one row per date, one column per foreign currency; a cell is 'own' | 'carried' | 'first' | 'none'
//   addRateRow / setRateCell                  edits of currencies[].rates, refused with `errors` keys (dup, date, rate, empty, unknown)
//   multiplierPreview / multipliersCsv        what the export writes per component at a date, status per row; the CSV is withheld while an error row exists
import { rateAt, exportMultipliers, updateCurrency } from './finance.js';
import { validIso } from './ctx.js';
import { csvText } from '../../util/csv.js';

/** -> { codes, rows: [{ date, inForce, cells: { CODE: { value, kind, from? } } }], noRate: [CODE] }. A cell's value is always rateAt's (the table never invents a rate). */
export function rateTable(currencies, baseCode, rateDate) {
  const codes = currencies.map(c => c.code), dates = [...new Set(currencies.flatMap(c => c.rates.map(r => r.date)))].sort();
  const inForce = dates.length ? (dates.filter(d => d <= rateDate).pop() || dates[0]) : null;
  const rows = dates.map(date => {
    const cells = {};
    for (const c of currencies) {
      const own = c.rates.find(r => r.date === date);
      if (own) { cells[c.code] = { value: +own.rate, kind: 'own' }; continue; }
      const rs = c.rates.map(r => r.date).sort();
      if (!rs.length) { cells[c.code] = { value: null, kind: 'none' }; continue; }
      const before = rs.filter(d => d < date).pop();
      cells[c.code] = before ? { value: rateAt(c, date, baseCode).rate, kind: 'carried', from: before } : { value: rateAt(c, date, baseCode).rate, kind: 'first' };
    }
    return { date, inForce: date === inForce, cells };
  });
  return { codes, rows, noRate: currencies.filter(c => !c.rates.length).map(c => c.code) };
}

const fail = (...errors) => ({ ok: false, errors });
/** A new date for several currencies at once: rates = { CODE: text }, blank = no rate for that currency on that date. */
export function addRateRow(m, date, rates) {
  const errors = [];
  if (!validIso(date)) errors.push('date');
  else if (m.currencies.some(c => c.rates.some(r => r.date === date))) errors.push('dup');
  const filled = Object.entries(rates || {}).filter(([, v]) => String(v).trim() !== '');
  if (filled.some(([, v]) => !(+v > 0))) errors.push('rate');
  else if (!filled.length) errors.push('empty');
  if (errors.length) return fail(...errors);
  return { ok: true, model: { ...m, currencies: m.currencies.map(c => { const f = filled.find(([k]) => k === c.code); return f ? { ...c, rates: [...c.rates, { date, rate: +f[1] }] } : c; }) } };
}
/** Which new-row fields a refused addRateRow outlines: the date, and the rate fields that are filled badly (all of them when the row is empty). */
export function badFields(errors, rates) {
  const keys = Object.keys(rates || {}), filled = keys.filter(k => String(rates[k]).trim() !== '');
  return { date: errors.includes('date') || errors.includes('dup'), codes: errors.includes('empty') ? keys : errors.includes('rate') ? filled.filter(k => !(+rates[k] > 0)) : [] };
}
/** One cell: a number sets (or replaces) the rate of that currency on that date, blank removes it. */
export function setRateCell(m, code, date, text) {
  const cur = m.currencies.find(c => c.code === code); if (!cur) return fail('unknown');
  const blank = String(text).trim() === '';
  if (!blank && !(+text > 0)) return fail('rate');
  const rest = cur.rates.filter(r => r.date !== date);
  return updateCurrency(m, cur.id, { rates: blank ? rest : [...rest, { date, rate: +text }].sort((a, b) => (a.date < b.date ? -1 : 1)) });
}

/** The export as the Spider writer would produce it at `dateIso`: exportMultipliers rows + status (base | sign | kept | error) + chip counts. */
export function multiplierPreview(costModel, baseCode, currencies, dateIso, { onError = 'block' } = {}) {
  const rows = exportMultipliers(costModel, baseCode, currencies, dateIso).map(r => ({ ...r, status: r.error ? 'error' : r.kept ? 'kept' : r.currency === baseCode ? 'base' : 'sign' }));
  const errors = rows.filter(r => r.status === 'error').length;
  // ASSUMED (owner decision open): by default the CSV is withheld while any row is an error; no guess is made for a currency without a rate. onError 'list' (F-01 toggle) writes it with the error rows listed.
  return { rows, counts: { components: rows.length, kept: rows.filter(r => r.status === 'kept').length, errors }, blocked: errors > 0 && onError !== 'list' };
}
/** ASSUMED: columns are the exportMultipliers fields; the layout of the Spider CostCur columns is undocumented. null while blocked. */
export function multipliersCsv(preview, dateIso) {
  if (preview.blocked) return null;
  return csvText([['Component', 'Name', 'Currency', 'Unit cost', 'Rate', 'Multiplier', 'Status', 'Export date'],
    ...preview.rows.map(r => [r.code, r.name, r.currency, r.unitCost, r.rate, r.multiplier, r.status, dateIso])]);
}
