// Shared money formatting (CODE-17). The canonical amount formatter (moved from workspace/logic/ctx.js, which re-exports it).

/** Money rounded to the cent (half away from zero, immune to 1.005 style float noise). */
export const r2 = (x: number | string | null | undefined): number => { const n = +(x as number); if (!isFinite(n)) return 0; const s = n < 0 ? -1 : 1; return s * Math.round(Math.abs(n) * 100 + 1e-9) / 100; };

/** 1234.5 -> "1,234.50"; negative with an ASCII minus; null / NaN -> an en dash. */
export function fmtMoney(x: number | string | null | undefined, dec = 2): string {
  if (x == null || !isFinite(+(x as number))) return '–';
  const n = dec === 2 ? r2(x) : +(x as number);
  const s = Math.abs(n).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 ? '-' : '') + s;
}

/** integer cents as a 2-decimal amount, en-US grouping: 123456 -> '1,234.56' (billing / acceptance screens) */
export const centsText = (c: number): string => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// MONEY-01: the one on-screen money notation, shared by every surface so a project reads the same in the chip, the tables and the generated
// documents. Rules (unchanged from the audit v2 decisions #3/#4 behind util/projFmt): an alphabet code gets a space before the digits
// ('USD 563,504.00'), a symbol is concatenated directly ('£563,504.00'), a true minus (U+2212) comes first, digits are grouped and the
// decimal count is fixed. No code -> a bare grouped number.

/** The full money look: "−USD 2,512,200.00" / "£563,504.00"; null / NaN -> an en dash. */
export function moneyText(v: number | string | null | undefined, cur = '', dec = 2): string {
  if (v == null || !isFinite(+(v as number))) return '—';
  const n = dec === 2 ? r2(v) : +(v as number);
  const s = Math.abs(n).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const c = String(cur == null ? '' : cur);
  if (!c) return (n < 0 ? '−' : '') + s;
  return (n < 0 ? '−' : '') + (/^[A-Za-z]+$/.test(c) ? c + ' ' : c) + s;
}

/** The abbreviated money look for narrow chips and tiles: £1.12m · USD 563k (same sign/code rules as moneyText). */
export function moneyAbbrev(v: number | string | null | undefined, cur = ''): string {
  if (v == null || !isFinite(+(v as number))) return '—';
  const n = +(v as number), a = Math.abs(n), c = String(cur == null ? '' : cur);
  const pre = (n < 0 ? '−' : '') + (c ? (/^[A-Za-z]+$/.test(c) ? c + ' ' : c) : '');
  if (a >= 1e6) return pre + (a / 1e6).toFixed(2) + 'm';
  if (a >= 1e3) return pre + Math.round(a / 1e3).toLocaleString('en-US') + 'k';
  return pre + Math.round(a).toLocaleString('en-US');
}
