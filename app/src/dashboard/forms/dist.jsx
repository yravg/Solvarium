import React from 'react';
import { tr } from '../../i18n/index.js';
import { ruleColor } from '../format.js';
import { fontsOf, lookOf, valOf, yScale, YAxis, gutter, legend, Svg, head, pathOf, clip, textW } from './kit.jsx';

// DFS-030 distribution and scatter (canvas F11). Distribution takes either bins ({ label, v = count }) or the P-value curve the risk source
// gives ({ t = percentile, v = value, label 'P50' }): bars of the probability per interval, the cumulative % on the right axis, P50 / P80 marked.
// Scatter: one dot per point (x = t, y = v), the target area from a series named Target (one point = the corner), the P80 of x as a line.

/** -> [{ label, mass, cum, x0, x1 }] and the P50 / P80 positions in bin units */
function binsOf(s) {
  const pts = s.pts.filter(p => p.v != null), pv = pts.length > 1 && pts.every(p => /^P\d+$/.test(String(p.label || '')));
  if (pv) { // percentile curve: interval [v(k-1), v(k)] holds (t(k) - t(k-1)) % of the runs
    const q = pts.slice().sort((a, b) => a.t - b.t); let prev = 0;
    const bins = q.map((p, k) => { const b = { label: String(p.v), mass: p.t - prev, cum: p.t, val: p.v }; prev = p.t; return b; });
    const at = (P) => { const k = bins.findIndex(b => b.cum >= P); return k < 0 ? bins.length - 0.5 : k + 1 - (bins[k].cum - P) / (bins[k].mass || 1); };
    return { bins, pv: true, marks: [50, 80].map(P => ({ P, x: at(P), v: (q.find(p => p.t >= P) || q[q.length - 1]).v })) };
  }
  const tot = pts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1; let run = 0;
  const bins = pts.map(p => { run += Math.max(0, p.v); return { label: p.label ?? String(p.t), mass: p.v, cum: (100 * run) / tot }; });
  const at = (P) => { const k = bins.findIndex(b => b.cum >= P); if (k < 0) return bins.length; const c0 = k ? bins[k - 1].cum : 0; return k + (P - c0) / ((bins[k].cum - c0) || 1); };
  return { bins, pv: false, marks: [50, 80].map(P => ({ P, x: at(P), v: bins[Math.min(bins.length - 1, Math.floor(at(P)))].label })) };
}

export function Distribution({ desc, res, size, onMark }) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size), s = res.series[0], { bins, pv, marks } = binsOf(s);
  const look = lookOf(desc, s, 1, 'column'), cumC = lookOf(desc, { name: tr('ws.wc.db_f_cum') }, 2).color;
  const lg = legend(desc, [{ name: s.name, color: look.color, kind: 'col' }, { name: tr('ws.wc.db_f_cum'), color: cumC, kind: 'line' }], w, h, fs);
  const T = lg.top + fs.tick + 4, B = lg.bottom + fs.tx + 8, sc = yScale(desc, 0, Math.max(...bins.map(b => b.mass), 1) * 1.05, T, h - B);
  const L = gutter(sc, fs), R = lg.right + textW('100%', fs.tick) + 12, bw = (w - L - R) / Math.max(1, bins.length), yc = (c) => h - B - ((h - B - T) * c) / 100;
  const cum = [[L, yc(0)], ...bins.map((b, i) => [L + (i + 1) * bw, yc(b.cum)])], every = Math.max(1, Math.ceil((bins.length * fs.tx * 4.5) / (w - L - R)));
  const label = head(desc) + tr('ws.wc.db_fa_dist', { s: s.name, n: bins.length }) + '; ' + marks.map(m => 'P' + m.P + ' ' + (pv ? valOf(desc, m.v) : m.v)).join(', ');
  return (
    <Svg form="distribution" w={w} h={h} label={label}>
      <YAxis sc={sc} L={L} R={R} w={w} fs={fs} />
      {[0, 25, 50, 75, 100].map(c => <text key={c} className="tk" x={w - R + 4} y={yc(c) + fs.tick * 0.35}>{c}%</text>)}
      <line className="base" x1={L} x2={w - R} y1={h - B} y2={h - B} />
      {bins.map((b, i) => <g key={i} className="dshb-hit" onClick={() => onMark({ label: b.label })}>
        <rect className="bar" x={L + i * bw + 1} y={sc.y(b.mass)} width={Math.max(0.5, bw - 2)} height={Math.max(0.5, h - B - sc.y(b.mass))} style={{ fill: ruleColor(desc.format, b.mass, sc.min, sc.max) || look.color }}><title>{`${b.label}: ${valOf(desc, b.mass)}${pv ? ' %' : ''} · ${Math.round(b.cum)} %`}</title></rect>
        {i % every === 0 ? <text className="tx" x={L + i * bw + bw / 2} y={h - lg.bottom - 4} textAnchor="middle">{clip(pv ? valOf(desc, b.val) : b.label, Math.max(3, Math.floor((bw * every) / (fs.tx * 0.6))))}</text> : null}</g>)}
      <path className="ln" d={pathOf(cum)} style={{ stroke: cumC }} />
      {marks.map(m => { const x = L + m.x * bw; return <g key={m.P}><line className="ref" x1={x} x2={x} y1={T} y2={h - B} />
        <text className="dl" x={Math.min(x + 3, w - R - textW('P80 0000', fs.bar))} y={T + (m.P === 50 ? fs.bar : fs.bar * 2.2)}>P{m.P} {clip(pv ? valOf(desc, m.v) : m.v, 8)}</text></g>; })}
      {lg.el}
    </Svg>);
}

export function Scatter({ desc, res, size, fmtT, onMark }) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size);
  const tgt = res.series.find(s => /target/i.test(s.name)), dots = res.series.filter(s => s !== tgt), all = dots.flatMap(s => s.pts).filter(p => p.v != null && p.t != null);
  const tp = tgt && tgt.pts[0];
  const items = dots.map((s, i) => ({ name: s.name, color: lookOf(desc, s, i).color, kind: 'dot' })).concat(tp ? [{ name: tr('ws.wc.db_f_target'), color: 'var(--ok)', kind: 'band' }] : []);
  const lg = legend(desc, items, w, h, fs), T = lg.top + fs.tick + 4, B = lg.bottom + fs.tx + 8;
  const ys = all.map(p => p.v).concat(tp ? [tp.v] : []), xs = all.map(p => p.t).concat(tp ? [tp.t] : []);
  const sc = yScale(desc, Math.min(...ys), Math.max(...ys), T, h - B, 'y', { zero: false }), L = gutter(sc, fs), R = lg.right + 10;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), x = (t) => L + ((w - L - R) * (t - x0)) / (x1 - x0 || 1);
  const sx = [...all.map(p => p.t)].sort((a, b) => a - b), p80 = sx[Math.min(sx.length - 1, Math.floor(sx.length * 0.8))];
  const inT = tp ? all.filter(p => p.t <= tp.t && p.v <= tp.v).length : 0, r = Math.max(2.4, fs.tick * 0.24), fx = (t) => (fmtT ? fmtT(t) : t);
  const label = head(desc) + tr('ws.wc.db_fa_scatter', { n: all.length, x0: fx(x0), x1: fx(x1), y0: valOf(desc, Math.min(...ys)), y1: valOf(desc, Math.max(...ys)), p: fx(p80) }) + (tp ? '; ' + tr('ws.wc.db_fa_inside', { n: inT }) : '');
  return (
    <Svg form="scatter" w={w} h={h} label={label}>
      {tp ? <g><rect className="zone ok" x={L} y={sc.y(tp.v)} width={Math.max(0, x(tp.t) - L)} height={Math.max(0, h - B - sc.y(tp.v))} />
        <text className="dl ok" x={L + 4} y={h - B - 4}>{clip(tr('ws.wc.db_f_target') + ' ' + inT + ' / ' + all.length, Math.floor(Math.max(20, x(tp.t) - L) / (fs.bar * 0.6)))}</text></g> : null}
      <YAxis sc={sc} L={L} R={R} w={w} fs={fs} />
      <line className="base" x1={L} x2={w - R} y1={h - B} y2={h - B} /><line className="base" x1={L} x2={L} y1={T} y2={h - B} />
      {[0, 0.5, 1].map(k => <text key={k} className="tx" x={L + (w - L - R) * k} y={h - lg.bottom - 4} textAnchor={k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}>{fx(Math.round(x0 + (x1 - x0) * k))}</text>)}
      {dots.map((s, i) => { const c = lookOf(desc, s, i).color; return <g key={i}>{s.pts.filter(p => p.v != null).map((p, k) => <circle key={k} className="mk dot dshb-hit" cx={x(p.t)} cy={sc.y(p.v)} r={r} style={{ fill: ruleColor(desc.format, p.v, sc.min, sc.max) || c }} onClick={() => onMark({ t0: p.t, t1: p.t + 1 })}><title>{`${fx(p.t)} · ${valOf(desc, p.v)}`}</title></circle>)}</g>; })}
      <line className="ref" x1={x(p80)} x2={x(p80)} y1={T} y2={h - B} /><text className="dl" x={Math.min(x(p80) + 3, w - R - textW('P80', fs.bar))} y={T + fs.bar}>P80</text>
      {lg.el}
    </Svg>);
}
