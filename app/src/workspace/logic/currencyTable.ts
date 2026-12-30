// F-01 (F64 Currencies tab): the dated rate table and the Spider multiplier export preview. Pure; the window shows what this returns.
//   rateTable(currencies, base, rateDate)     one row per date, one column per foreign currency; a cell is 'own' | 'carried' | 'first' | 'none'
//   addRateRow / setRateCell                  edits of currencies[].rates, refused with `errors` keys (dup, date, rate, empty, unknown)
//   multiplierPreview / multipliersCsv        what the export writes per component at a date, status per row; the CSV is withheld while an error row exists
import { rateAt, exportMultipliers, updateCurrency } from './finance.ts';
import { validIso } from './ctx.js';
import { csvText } from '../../util/csv.ts';

export interface CurrencyRateEntry {
  date: string;
  rate: number;
}

export interface CurrencyRecord {
  id: string;
  code: string;
  rates: CurrencyRateEntry[];
  [key: string]: unknown;
}

export interface CurrencyModel {
  currencies: CurrencyRecord[];
  [key: string]: unknown;
}

export interface RateTableCell {
  value: number | null;
  kind: 'own' | 'carried' | 'first' | 'none';
  from?: string;
}

export interface RateTableRow {
  date: string;
  inForce: boolean;
  cells: Record<string, RateTableCell>;
}

export interface RateTableResult {
  codes: string[];
  rows: RateTableRow[];
  noRate: string[];
}

export interface MultiplierRow {
  code: string;
  name: string;
  currency: string;
  unitCost: number;
  rate: number | null;
  multiplier: number | null;
  error?: string | boolean;
  kept?: boolean;
  status: 'base' | 'sign' | 'kept' | 'error';
  [key: string]: unknown;
}

export interface MultiplierPreviewResult {
  rows: MultiplierRow[];
  counts: { components: number; kept: number; errors: number };
  blocked: boolean;
}

/** -> { codes, rows: [{ date, inForce, cells: { CODE: { value, kind, from? } } }], noRate: [CODE] }. A cell's value is always rateAt's (the table never invents a rate). */
export function rateTable(currencies: CurrencyRecord[], baseCode: string, rateDate: string): RateTableResult {
  const codes = currencies.map(c => c.code), dates = [...new Set(currencies.flatMap(c => c.rates.map(r => r.date)))].sort();
  const inForce = dates.length ? (dates.filter(d => d <= rateDate).pop() || dates[0]) : null;
  const rows: RateTableRow[] = dates.map(date => {
    const cells: Record<string, RateTableCell> = {};
    for (const c of currencies) {
      const own = c.rates.find(r => r.date === date);
      if (own) { cells[c.code] = { value: +own.rate, kind: 'own' }; continue; }
      const rs = c.rates.map(r => r.date).sort();
      if (!rs.length) { cells[c.code] = { value: null, kind: 'none' }; continue; }
      const before = rs.filter(d => d < date).pop();
      const val = (rateAt(c, date, baseCode) as { rate: number | null }).rate;
      cells[c.code] = before ? { value: val, kind: 'carried', from: before } : { value: val, kind: 'first' };
    }
    return { date, inForce: date === inForce, cells };
  });
  return { codes, rows, noRate: currencies.filter(c => !c.rates.length).map(c => c.code) };
}

const fail = (...errors: string[]): { ok: false; errors: string[] } => ({ ok: false, errors });
/** A new date for several currencies at once: rates = { CODE: text }, blank = no rate for that currency on that date. */
export function addRateRow<M extends CurrencyModel>(m: M, date: string, rates: Record<string, string | number> | null | undefined): { ok: true; model: M } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!validIso(date)) errors.push('date');
  else if (m.currencies.some(c => c.rates.some(r => r.date === date))) errors.push('dup');
  const filled = Object.entries(rates || {}).filter(([, v]) => String(v).trim() !== '');
  if (filled.some(([, v]) => !(+v > 0))) errors.push('rate');
  else if (!filled.length) errors.push('empty');
  if (errors.length) return fail(...errors);
  return { ok: true, model: { ...m, currencies: m.currencies.map(c => { const f = filled.find(([k]) => k === c.code); return f ? { ...c, rates: [...c.rates, { date, rate: +f[1] }] } : c; }) } };
}
/** Which new-row fields a refused addRateRow outlines: the date, and the rate fields that are filled badly (all of them when the row is empty). */
export function badFields(errors: string[], rates: Record<string, string | number> | null | undefined): { date: boolean; codes: string[] } {
  const r = rates || {};
  const keys = Object.keys(r), filled = keys.filter(k => String(r[k]).trim() !== '');
  return { date: errors.includes('date') || errors.includes('dup'), codes: errors.includes('empty') ? keys : errors.includes('rate') ? filled.filter(k => !(+r[k] > 0)) : [] };
}
/** One cell: a number sets (or replaces) the rate of that currency on that date, blank removes it. */
export function setRateCell<M extends CurrencyModel>(m: M, code: string, date: string, text: string | number): unknown {
  const cur = m.currencies.find(c => c.code === code); if (!cur) return fail('unknown');
  const blank = String(text).trim() === '';
  if (!blank && !(+text > 0)) return fail('rate');
  const rest = cur.rates.filter(r => r.date !== date);
  return updateCurrency(m, cur.id, { rates: blank ? rest : [...rest, { date, rate: +text }].sort((a, b) => (a.date < b.date ? -1 : 1)) });
}

/** The export as the Spider writer would produce it at `dateIso`: exportMultipliers rows + status (base | sign | kept | error) + chip counts. */
export function multiplierPreview(
  costModel: unknown,
  baseCode: string,
  currencies: CurrencyRecord[],
  dateIso: string,
  { onError = 'block' }: { onError?: string } = {},
): MultiplierPreviewResult {
  const raw = exportMultipliers(costModel, baseCode, currencies, dateIso) as Array<Record<string, unknown>>;
  const rows: MultiplierRow[] = raw.map(r => ({ ...r, status: r.error ? 'error' : r.kept ? 'kept' : r.currency === baseCode ? 'base' : 'sign' }) as MultiplierRow);
  const errors = rows.filter(r => r.status === 'error').length;
  // ASSUMED (owner decision open): by default the CSV is withheld while any row is an error; no guess is made for a currency without a rate. onError 'list' (F-01 toggle) writes it with the error rows listed.
  return { rows, counts: { components: rows.length, kept: rows.filter(r => r.status === 'kept').length, errors }, blocked: errors > 0 && onError !== 'list' };
}
/** ASSUMED: columns are the exportMultipliers fields; the layout of the Spider CostCur columns is undocumented. null while blocked. */
export function multipliersCsv(preview: MultiplierPreviewResult, dateIso: string): string | null {
  if (preview.blocked) return null;
  return csvText([['Component', 'Name', 'Currency', 'Unit cost', 'Rate', 'Multiplier', 'Status', 'Export date'],
    ...preview.rows.map(r => [r.code, r.name, r.currency, r.unitCost, r.rate, r.multiplier, r.status, dateIso])]);
}
