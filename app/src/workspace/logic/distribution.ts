// I-02 (MC-003) data distribution on the graph: the Monte Carlo samples of one run as a histogram with the cumulative line and the P10 / P50 / P80 / P90 markers.
// Pure: it re-bins the samples the run kept (finish in working days, cost per iteration); it never runs the simulation again.
//   ASSUMED: Spider documents "Reports: data distribution" as a command, not its layout. Activity duration and resource peak distributions need per-iteration values the run does not keep (soon).
import { pct } from '../../analysis/risk/sample.ts';
import { finishWd } from './mcSetup.ts';
import { wdAt } from '../../analysis/risk/sensitivity.ts';

export type DistributionQuantity = 'finish' | 'duration' | 'cost';

export interface DistributionBin {
  from: number;
  to: number;
  n: number;
  share: number;
  cum: number;
}

export interface DistributionResult {
  n: number;
  min: number;
  max: number;
  p: Record<number, number>;
  bins: DistributionBin[];
}

export interface DistSvgOptions {
  quantity?: DistributionQuantity | string;
  cumulative?: boolean;
  markers?: boolean;
  width?: number;
  height?: number;
  title?: string;
  xFmt?: ((v: number) => string) | null;
}

export const QUANTITIES: string[] = ['finish', 'duration', 'cost'];
export const LEVELS: readonly number[] = [10, 50, 80, 90];
export const BIN_CHOICES: readonly number[] = [10, 20, 24, 40];

/** the samples of a quantity: finish = working day of the project finish, duration = working days from the project start to it, cost = the total cost; null when the run did not keep it */
export function samples(res: any, quantity: DistributionQuantity | string): number[] | null {
  if (!res) return null;
  if (quantity === 'cost') return res.hasCost && res.cost ? Array.from(res.cost) : null;
  if (!res.finish || !res.finish[0]) return null;
  const f: number[] = finishWd(res, 0);
  return quantity === 'duration' ? f.map(x => x - wdAt(res, 0)) : f;
}

/** values -> { n, min, max, p: { 10, 50, 80, 90 }, bins: [{ from, to, n, share, cum }] }. Working days bin on whole days, cost on equal widths. */
export function distribution(values: number[] | null | undefined, { bins = 24, whole = false }: { bins?: number; whole?: boolean } = {}): DistributionResult | null {
  if (!values || !values.length) return null;
  const s = [...values].sort((a, b) => a - b), lo = s[0], hi = s[s.length - 1], k = Math.max(1, Math.min(200, Math.round(bins)));
  const w = whole ? Math.max(1, Math.ceil((hi - lo + 1) / k)) : (hi === lo ? 1 : (hi - lo) / k), out: DistributionBin[] = [];
  const count = whole ? Math.ceil((hi - lo + 1) / w) : (hi === lo ? 1 : k);
  for (let i = 0; i < count; i++) out.push({ from: lo + i * w, to: whole ? lo + (i + 1) * w - 1 : lo + (i + 1) * w, n: 0, share: 0, cum: 0 });
  for (const x of s) out[Math.min(out.length - 1, Math.floor((x - lo) / w))].n++;
  let c = 0; for (const b of out) { c += b.n; b.share = b.n / s.length; b.cum = c / s.length; }
  const p: Record<number, number> = {}; for (const q of LEVELS) p[q] = pct(s, q / 100);
  return { n: s.length, min: lo, max: hi, p, bins: out };
}

/** Spider's target value on the probability distribution: the share of samples that meet it (value <= target); null when no target is given */
export const meetProb = (values: number[] | null | undefined, target: unknown): number | null => (!values || !values.length || target == null || target === '' || !isFinite(Number(target)) ? null : values.filter(x => x <= Number(target)).length / values.length);

/** percentile rows with the movement against the plan value (the deterministic finish or cost) */
export const percentileRows = (d: any, plan: number | null | undefined): Array<{ p: number; value: number; delta: number | null }> => LEVELS.map(q => ({ p: q, value: d.p[q], delta: plan == null ? null : d.p[q] - plan }));

/** "Copy as table": tab separated, header first */
export function tableText(d: any, { quantity = 'finish', plan = null }: { quantity?: string; plan?: number | null } = {}): string {
  const head = ['P', quantity === 'cost' ? 'cost' : quantity + '_wd', 'vs_plan'];
  const pr = percentileRows(d, plan).map(r => ['P' + r.p, r.value, r.delta == null ? '' : r.delta]);
  const bins = d.bins.map((b: DistributionBin) => [b.from, b.to, b.n, +(b.cum * 100).toFixed(1) + '%']);
  return [head.join('\t'), ...pr.map(r => r.join('\t')), '', ['from', 'to', 'runs', 'cumulative'].join('\t'), ...bins.map((r: unknown[]) => r.join('\t'))].join('\n');
}

const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, c => ESC_MAP[c]);
const fmt = (v: number, q: string): string => (q === 'cost' ? Math.round(v).toLocaleString('en-US') : String(Math.round(v)));

/** the chart as one SVG string (shown in the window and rasterised by Export PNG). Percentile markers carry their label, so meaning is not colour only. */
export function distSvg(d: any, { quantity = 'finish', cumulative = true, markers = true, width = 640, height = 220, title = '', xFmt = null }: DistSvgOptions = {}): string {
  const L = 44, R = 14, T = 16, B = 30, pw = width - L - R, ph = height - T - B, mx = Math.max(1, ...d.bins.map((b: DistributionBin) => b.n)), bw = pw / d.bins.length;
  const span = Math.max(1e-9, d.max - d.min), X = (v: number): number => L + (d.bins.length === 1 ? 0.5 : Math.max(0, Math.min(1, (v - d.min) / span))) * (d.bins.length === 1 ? pw : pw - bw) + bw / 2;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="sans-serif" font-size="10" role="img" aria-label="${esc(title)}"><rect width="${width}" height="${height}" fill="#fff"/>`];
  for (const g of [0, 0.25, 0.5, 0.75, 1]) { const y = T + (1 - g) * ph; parts.push(`<line x1="${L}" x2="${width - R}" y1="${y}" y2="${y}" stroke="#E4DAC6"/><text x="${L - 4}" y="${y + 3}" text-anchor="end" fill="#636363">${Math.round(g * 100)}%</text>`); }
  d.bins.forEach((b: DistributionBin, i: number) => parts.push(`<rect x="${(L + i * bw + 1).toFixed(1)}" y="${(T + (1 - b.n / mx) * ph).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${((b.n / mx) * ph).toFixed(1)}" fill="#171717" opacity=".75"><title>${esc(fmt(b.from, quantity))}-${esc(fmt(b.to, quantity))}: ${b.n}</title></rect>`));
  if (cumulative) parts.push(`<polyline fill="none" stroke="#0F766E" stroke-width="2" points="${d.bins.map((b: DistributionBin, i: number) => (L + (i + 0.5) * bw).toFixed(1) + ',' + (T + (1 - b.cum) * ph).toFixed(1)).join(' ')}"/>`);
  if (markers) for (const q of LEVELS) { const x = X(d.p[q]).toFixed(1); parts.push(`<line x1="${x}" x2="${x}" y1="${T}" y2="${T + ph}" stroke="#171717" stroke-dasharray="4 3"/><text x="${x}" y="${T - 4}" text-anchor="middle" fill="#171717" font-weight="700">P${q}</text>`); }
  if (xFmt) {   // dated axis: about eight ticks along the bins, monospaced like the mock
    const k = Math.min(d.bins.length, 8), step = d.bins.length / k;
    for (let j = 0; j < k; j++) { const i = Math.min(d.bins.length - 1, Math.round(j * step)); parts.push(`<text x="${(L + (i + 0.5) * bw).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-family="monospace" fill="#636363">${esc(xFmt(d.bins[i].from))}</text>`); }
    parts.push('</svg>'); return parts.join('');
  }
  parts.push(`<text x="${L}" y="${height - 8}" fill="#636363">${esc(fmt(d.min, quantity))}</text><text x="${width - R}" y="${height - 8}" text-anchor="end" fill="#636363">${esc(fmt(d.max, quantity))}</text></svg>`);
  return parts.join('');
}
