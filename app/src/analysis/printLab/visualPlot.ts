import { escapeHtml as esc } from '../../util/html.ts';

export interface VisualPlotSeries {
  name: string;
  values: Array<number | null | undefined>;
}

export interface VisualPlotSpec {
  kind: 'bar' | 'line';
  title: string;
  unit?: string;
  labels: Array<string | number>;
  series: VisualPlotSeries[];
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ink = ['var(--pl-accent)', 'var(--pl-negative)', 'var(--pl-ink)'];
const label = (v: unknown): string => esc(String(v ?? ''));
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
export function visualPlot(plot: VisualPlotSpec, width: number, height: number, font: number): string {
  const series = plot.series.filter(s => s.values.some(finite));
  const count = plot.labels.length;
  if (!series.length || !count) return '';
  const values = series.flatMap(s => s.values.filter(finite));
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values) || (lo < 0 ? 0 : 1);
  const f = font * 25.4 / 72, h = Math.min(height * .44, Math.max(52, width * (count > 18 ? .145 : .21))), left = 6 * f, right = width - 4.5 * f, top = f * 1.4, bottom = h - 2.1 * f;
  const step = (right - left) / count, x = (i: number): number => left + step * (i + .5), y = (v: number): number => bottom - (bottom - top) * (v - lo) / (hi - lo);
  const tx = (a: number, b: number, t: unknown, anchor = 'middle'): string => `<text x="${a}" y="${b}" text-anchor="${anchor}" fill="var(--pl-ink)">${label(t)}</text>`;
  const rule = (v: number, color: string): string => `<path d="M${left} ${y(v)}H${right}" stroke="${color}" stroke-width=".23"/>`;
  let svg = '';
  for (let i = 0; i <= 4; i++) {
    const v = lo + (hi - lo) * i / 4;
    svg += rule(v, 'var(--pl-grid)') + tx(left - f * .55, y(v) + .32 * f, compact.format(v), 'end');
  }
  svg += rule(0, 'var(--pl-foot)');
  const longest = Math.max(...plot.labels.map(t => String(t).length));
  const stride = Math.max(1, Math.ceil((longest * .58 + 1.8) * f / step));
  plot.labels.forEach((t, i) => { if (i === count - 1 || (i % stride === 0 && i + stride < count)) svg += tx(x(i), bottom + 1.4 * f, t); });
  series.forEach(({ values: vals }, j) => {
    const color = ink[j % ink.length];
    let line = '';
    vals.forEach((v, i) => {
      if (!finite(v)) return;
      if (plot.kind === 'bar') {
        const w = step * .74 / series.length;
        svg += `<rect x="${x(i) - step * .37 + j * w}" y="${Math.min(y(v), y(0))}" width="${w * .94}" height="${Math.abs(y(0) - y(v))}" fill="${color}"/>`;
      } else {
        line += (finite(vals[i - 1]) ? 'L' : 'M') + x(i) + ' ' + y(v);
        svg += `<circle cx="${x(i)}" cy="${y(v)}" r=".94" fill="${color}"/>`;
      }
    });
    if (line) svg += `<path d="${line}" stroke="${color}" stroke-width=".64" fill="none" ${j ? 'stroke-dasharray="' + (j === 1 ? '3 1.4' : '1 1.4') + '"' : ''}/>`;
  });
  return `<div class="pl-visual"><h2>${label(plot.title)}${plot.unit ? ' · ' + label(plot.unit) : ''}</h2><div class="pl-keys">${series.map((s, i) => `<span style="border-color:${ink[i % ink.length]}">${label(s.name)}</span>`).join('')}</div><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label(plot.title)}" viewBox="0 0 ${width} ${h}" style="display:block;width:100%;font-size:${f * .95}px">${svg}</svg></div>`;
}
