// Shared money formatting (CODE-17). The canonical amount formatter (moved from workspace/logic/ctx.js, which re-exports it).

/** Money rounded to the cent (half away from zero, immune to 1.005 style float noise). */
export const r2 = (x) => { const n = +x; if (!isFinite(n)) return 0; const s = n < 0 ? -1 : 1; return s * Math.round(Math.abs(n) * 100 + 1e-9) / 100; };

/** 1234.5 -> "1,234.50"; negative with an ASCII minus; null / NaN -> an en dash. */
export function fmtMoney(x, dec = 2) {
  if (x == null || !isFinite(+x)) return '–';
  const n = dec === 2 ? r2(x) : +x;
  const s = Math.abs(n).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 ? '-' : '') + s;
}

/** integer cents as a 2-decimal amount, en-US grouping: 123456 -> '1,234.56' (billing / acceptance screens) */
export const centsText = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
