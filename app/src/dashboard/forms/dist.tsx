import React from 'react';
import './distribution.css';
import { tr } from '../../i18n/index.ts';
import { ruleColor } from '../format.ts';
import { fontsOf, lookOf, valOf, yScale, YAxis, gutter, legend, Svg, head, pathOf, clip, textW } from './kit.tsx';
import type { FormComponentProps } from './kit.tsx';

// DFS-030 distribution and scatter (canvas F11). Distribution takes either bins ({ label, v = count }) or the P-value curve the risk source
// gives ({ t = percentile, v = value, label 'P50' }): bars of the probability per interval, the cumulative % on the right axis, P50 / P80 marked.
// Scatter: one dot per point (x = t, y = v), the target area from a series named Target (one point = the corner), the P80 of x as a line.

interface DistBin {
  label: string;
  mass: number;
  cum: number;
  val?: number;
}

interface PercentileMark {
  P: number;
  x: number;
  v: number | string;
}

/** -> [{ label, mass, cum, x0, x1 }] and the P50 / P80 positions in bin units */
function binsOf(s: Record<string, any>): { bins: DistBin[]; pv: boolean; marks: PercentileMark[] } {
  const pts: any[] = s.pts.filter((p: any) => p.v != null), pv = pts.length > 1 && pts.every(p => /^P\d+$/.test(String(p.label || '')));
  if (pv) { // percentile curve: interval [v(k-1), v(k)] holds (t(k) - t(k-1)) % of the runs
    const q = pts.slice().sort((a, b) => a.t - b.t); let prev = 0;
    const bins: DistBin[] = q.map(p => { const b: DistBin = { label: String(p.v), mass: p.t - prev, cum: p.t, val: p.v }; prev = p.t; return b; });
    return { bins, pv: true, marks: percentiles(bins) };
  }
  const tot = pts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1; let run = 0;
  const bins: DistBin[] = pts.map(p => { const mass = Math.max(0, p.v); run += mass; return { label: p.label ?? String(p.t), mass, cum: (100 * run) / tot }; });
  return { bins, pv: false, marks: percentiles(bins) };
}

function percentiles(bins: DistBin[]): PercentileMark[] {
  return [50, 80].flatMap(P => {
    const i = bins.findIndex(b => b.cum >= P);
    if (i < 0) return [];
    const prev = i ? bins[i - 1].cum : 0;
    return [{ P, x: i + (P - prev) / (bins[i].cum - prev), v: bins[i].val ?? bins[i].label }];
  });
}

const bound = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const span = (text: unknown, em: number): number => Array.from(String(text)).reduce((n, ch) => n + em * (/[MW%…]|[^\x00-\x7f]/.test(ch) ? 1.1 : 0.7), 0);
function fit(text: unknown, width: number, em: number): string {
  if (span(text, em) <= width) return String(text);
  let out = '';
  for (const ch of String(text)) {
    if (span(out + ch + '…', em) > width) break;
    out += ch;
  }
  return out + '…';
}

interface CalloutPoint extends PercentileMark {
  value: string;
  label: string;
}

interface PlacedCallout extends CalloutPoint {
  width: number;
  left: number;
}

function callouts(marks: CalloutPoint[], start: number, end: number, em: number): PlacedCallout[] {
  if (!marks.length) return [];
  const gap = 6, max = (end - start - gap * (marks.length + 1)) / marks.length;
  const tags: PlacedCallout[] = marks.map(m => {
    const clipped = fit(m.value, max - 4.4 * em, em);
    const value = clipped === '…' ? '' : clipped;
    return { ...m, value, width: Math.min(max, (value ? 4.4 : 3.8) * em + span(value, em)), left: 0 };
  });
  let left = start + gap, right = end - tags.reduce((w, t) => w + t.width + gap, 0);
  for (const tag of tags) {
    tag.left = bound(tag.x - tag.width / 2, left, right);
    left = tag.left + tag.width + gap;
    right += tag.width + gap;
  }
  return tags;
}

function SymbolMark({ P, x, y, r }: { P: number; x: number; y: number; r: number }) {
  return P === 50 ? <circle cx={x} cy={y} r={r} /> : <path d={pathOf([[x, y - r], [x + r, y], [x, y + r], [x - r, y]]) + 'Z'} />;
}

export function Distribution({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size), s = res.series[0], { bins, pv, marks } = binsOf(s);
  const look = lookOf(desc, s, 1, 'column'), name = tr('ws.wc.db_f_cum'), cumC = lookOf(desc, { name }, 2).color;
  const right = desc.format?.legend?.position === 'right';
  const limit = (right ? w * 0.38 : w / 2) - fs.lg * 1.6 - 8;
  const lg = legend(desc, [{ name: fit(s.name, limit, fs.lg), color: look.color, kind: 'col' }, { name: fit(name, limit, fs.lg), color: cumC, kind: 'line' }], w, h, fs);
  const em = fs.bar, tagH = em * 1.85, tagY = lg.top + 2, end = w - lg.right;
  const T = tagY + (marks.length ? tagH : 0) + fs.tick, bottom = h - lg.bottom - fs.tx - 9;
  const sc = yScale(desc, 0, Math.max(...bins.map(b => b.mass), 1) * 1.05, T, bottom);
  const title = sc.title ? fit(sc.title, Math.max(fs.tick, end - em * 13), fs.tick) : '';
  const L = gutter(sc, fs), R = lg.right + textW('100%', fs.tick) + 12, plot = Math.max(1, w - L - R);
  const bw = plot / Math.max(1, bins.length), yc = (c: number) => bottom - (bottom - T) * c / 100;
  const cum: Array<[number, number]> = [[L, bottom], ...bins.map((b, i): [number, number] => [L + (i + 1) * bw, yc(b.cum)])];
  const ticks = Math.max(1, Math.floor((bottom - T) / (fs.tick * 1.45)));
  const step = Math.max(1, Math.ceil((sc.ticks.length - 1) / ticks));
  const every = Math.max(1, Math.ceil(fs.tx * 5 / bw)), gap = Math.min(bw * 0.16, 3);
  const points: CalloutPoint[] = marks.map(m => {
    const value = pv ? valOf(desc, m.v) : String(m.v);
    return { ...m, value, x: L + m.x * bw, label: 'P' + m.P + ' ' + value };
  });
  const label = [head(desc) + tr('ws.wc.db_fa_dist', { s: s.name, n: bins.length }), ...points.map(m => m.label)].join('; ');
  return (
    <Svg form="distribution" className="dist" w={w} h={h} label={label}>
      {title && <text className="tk" x={2} y={tagY + tagH / 2 + fs.tick * 0.35}>{title}</text>}
      <YAxis sc={{ ...sc, title: '', ticks: sc.ticks.filter((_, i) => !(i % step)) }} L={L} R={R} w={w} fs={fs} />
      {(ticks >= 4 ? [0, 25, 50, 75, 100] : ticks >= 2 ? [0, 50, 100] : [0, 100]).map(c => <text key={c} className="tk" x={w - R + 4} y={yc(c) + fs.tick * 0.35}>{c}%</text>)}
      <line className="base" x1={L} x2={w - R} y1={bottom} y2={bottom} />
      {bins.map((b, i) => {
        const y = bound(sc.y(b.mass), T, bottom), x = L + i * bw;
        const tip = b.label + ': ' + valOf(desc, b.mass) + (pv ? ' %' : '') + ' · ' + Math.round(b.cum) + ' %';
        const select = (e: any) => onMark({ label: b.label }, e);
        const tx = i % every ? '' : fit(pv ? valOf(desc, b.val) : b.label, Math.min(plot, bw * every) - 6, fs.tx);
        const half = span(tx, fs.tx) / 2 + 2;
        return <g key={i} className="dshb-hit" role="button" tabIndex={0} aria-label={tip} onClick={select}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(e); } }}>
          <rect className="bar" x={x + gap / 2} y={y} width={bw - gap} height={bottom - y} style={{ fill: ruleColor(desc.format, b.mass, sc.min, sc.max) || look.color }}><title>{tip}</title></rect>
          {tx ? <text className="tx" x={bound(x + bw / 2, half, end - half)} y={h - lg.bottom - 4} textAnchor="middle">{tx}</text> : null}
        </g>;
      })}
      <g className="dist-guides">{points.map(m => <line key={m.P} x1={m.x} x2={m.x} y1={T} y2={bottom} />)}</g>
      <path className="ln dist-halo" d={pathOf(cum)} />
      <path className="ln dist-cdf" d={pathOf(cum)} style={{ stroke: cumC }} />
      {callouts(points, span(title, fs.tick), end, em).map(m => {
        const mid = m.left + m.width / 2, cy = tagY + tagH / 2;
        return <g className="dist-mark" key={m.P} data-percentile={m.P}>
          <title>{m.label}</title>
          <path className="dist-leader" d={pathOf([[bound(m.x, m.left + 6, m.left + m.width - 6), tagY + tagH], [m.x, T]])} />
          <g className="dist-point"><SymbolMark P={m.P} x={m.x} y={yc(m.P)} r={Math.min(em * 0.42, (bottom - T) * 0.11)} /></g>
          <g className="dist-tag">
            <rect x={m.left} y={tagY} width={m.width} height={tagH} />
            <SymbolMark P={m.P} x={m.left + em * 0.85} y={cy} r={em * 0.32} />
            <text className="dl" x={mid + em * 0.5} y={cy + em * 0.35} textAnchor="middle">P{m.P}{m.value && <tspan dx={em * 0.5}>{m.value}</tspan>}</text>
          </g>
        </g>;
      })}
      {lg.el}
    </Svg>);
}

export function Scatter({ desc, res, size, fmtT, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size);
  const tgt = res.series.find((s: any) => /target/i.test(s.name)), dots: any[] = res.series.filter((s: any) => s !== tgt), all: any[] = dots.flatMap(s => s.pts).filter((p: any) => p.v != null && p.t != null);
  const tp = tgt && tgt.pts[0];
  const items = dots.map((s, i) => ({ name: s.name as string, color: lookOf(desc, s, i).color, kind: 'dot' as const })).concat(tp ? [{ name: tr('ws.wc.db_f_target'), color: 'var(--ok)', kind: 'band' as any }] : []);
  const lg = legend(desc, items, w, h, fs), T = lg.top + fs.tick + 4, B = lg.bottom + fs.tx + 8;
  const ys: number[] = all.map(p => p.v).concat(tp ? [tp.v] : []), xs: number[] = all.map(p => p.t).concat(tp ? [tp.t] : []);
  const sc = yScale(desc, Math.min(...ys), Math.max(...ys), T, h - B, 'y', { zero: false }), L = gutter(sc, fs), R = lg.right + 10;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), x = (t: number) => L + ((w - L - R) * (t - x0)) / (x1 - x0 || 1);
  const sx = [...all.map(p => p.t as number)].sort((a, b) => a - b), p80 = sx[Math.min(sx.length - 1, Math.floor(sx.length * 0.8))];
  const inT = tp ? all.filter(p => p.t <= tp.t && p.v <= tp.v).length : 0, r = Math.max(2.4, fs.tick * 0.24), fx = (t: number) => (fmtT ? fmtT(t) : t);
  const label = head(desc) + tr('ws.wc.db_fa_scatter', { n: all.length, x0: fx(x0), x1: fx(x1), y0: valOf(desc, Math.min(...ys)), y1: valOf(desc, Math.max(...ys)), p: fx(p80) }) + (tp ? '; ' + tr('ws.wc.db_fa_inside', { n: inT }) : '');
  return (
    <Svg form="scatter" w={w} h={h} label={label}>
      {tp ? <g><rect className="zone ok" x={L} y={sc.y(tp.v)} width={Math.max(0, x(tp.t) - L)} height={Math.max(0, h - B - sc.y(tp.v))} />
        <text className="dl ok" x={L + 4} y={h - B - 4}>{clip(tr('ws.wc.db_f_target') + ' ' + inT + ' / ' + all.length, Math.floor(Math.max(20, x(tp.t) - L) / (fs.bar * 0.6)))}</text></g> : null}
      <YAxis sc={sc} L={L} R={R} w={w} fs={fs} />
      <line className="base" x1={L} x2={w - R} y1={h - B} y2={h - B} /><line className="base" x1={L} x2={L} y1={T} y2={h - B} />
      {[0, 0.5, 1].map(k => <text key={k} className="tx" x={L + (w - L - R) * k} y={h - lg.bottom - 4} textAnchor={k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}>{fx(Math.round(x0 + (x1 - x0) * k))}</text>)}
      {dots.map((s, i) => { const c = lookOf(desc, s, i).color; return <g key={i}>{s.pts.filter((p: any) => p.v != null).map((p: any, k: number) => <circle key={k} className="mk dot dshb-hit" cx={x(p.t)} cy={sc.y(p.v)} r={r} style={{ fill: ruleColor(desc.format, p.v, sc.min, sc.max) || c }} onClick={() => onMark({ t0: p.t, t1: p.t + 1 })}><title>{`${fx(p.t)} · ${valOf(desc, p.v)}`}</title></circle>)}</g>; })}
      <line className="ref" x1={x(p80)} x2={x(p80)} y1={T} y2={h - B} /><text className="dl" x={Math.min(x(p80) + 3, w - R - textW('P80', fs.bar))} y={T + fs.bar}>P80</text>
      {lg.el}
    </Svg>);
}
