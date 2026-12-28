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
