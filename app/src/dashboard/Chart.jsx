import React from 'react';
import { tr } from '../i18n/index.js';
import { tableOf, ragOf } from './board.js';
import { pictureOk } from '../workspace/logic/dashboardCompose.js';
import { tokensOf, DEFAULT_STYLE } from './styles.js';
import { FORM_DRAW } from './forms/index.js';

// DSH step 2: one renderer for every form evaluateQuery returns that the board needs (PRD 6.1). Draws the result it is given; it never
// computes values. Look: docs/design/dash-canvas/kit.mjs (ts, donut, stepper, kpi strip). Charts are SVG (class dshb-ch: the tile's PNG / SVG export);
// KPI, stepper, notes and table are HTML. onMark({ label } | { t0, t1 }) is the drill-down (DSH-005).
// DFS-021: no colour, text size, line width or radius is written here. Marks carry classes (board.css .dshb-ch) that read the style tokens
// (styles.js); the series palette is var(--c1..c8). Layout math reads the text sizes of the tile's own style from its computed tokens.

const pal = (i) => 'var(--c' + ((i % 8) + 1) + ')';
const SIZES = [['tick', '--tick'], ['tx', '--tick-x'], ['lg', '--lg'], ['bar', '--bar-fs']];
const T0 = tokensOf(DEFAULT_STYLE), FS0 = Object.fromEntries(SIZES.map(([k, v]) => [k, parseFloat(T0[v])])); // before the first measure: Classic
const COLS = new Set(['histogram', 'stacked', 'waterfall']);
const TONE = { green: 'ok', amber: 'warn', red: 'bad' };

const digits = (v, d) => (d != null ? d : Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0);
export const fmtV = (v, d) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toLocaleString(undefined, { maximumFractionDigits: digits(+v, d) }));
const colorOf = (s, i, desc) => (desc.options.colors && desc.options.colors[s.name]) || s.color || (i === 0 && desc.options.colors && desc.options.colors.main) || pal(i);

/** the chart box and the text sizes of the tile's style (its computed tokens); look = the style key, so a style switch measures again */
function useSize(ref, look) {
  const [s, set] = React.useState({ w: 0, h: 0, fs: FS0 });
  React.useLayoutEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const cs = getComputedStyle(el), fs = Object.fromEntries(SIZES.map(([k, v]) => [k, parseFloat(cs.getPropertyValue(v)) || FS0[k]]));
    const ro = new ResizeObserver(([e]) => set({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height), fs }));
    set({ w: el.clientWidth, h: el.clientHeight, fs }); // measured before the first paint, so a chart is in the DOM with its tile
    ro.observe(el); return () => ro.disconnect();
  }, [ref, look]);
  return s;
}

function Kpi({ desc, res }) {
  const d = desc.options.decimals, unit = desc.options.units || res.unit || '';
  return (
    <div className="dshb-kstrip" style={{ '--n': Math.min(6, Math.max(1, res.series.length)) }}>
      {res.series.map((s, i) => {
        const p = s.pts[s.pts.length - 1], v = p ? p.v : null, r = v == null ? null : ragOf(v, desc.options.thresholds);
        const u = v == null || (i > 0 && !desc.options.units) ? '' : unit; // shortcut: a result carries one unit (dcma: the pass share %, then counts); per-series units when query.js gives them
        return <div key={s.name} className={'kp' + (r ? ' ' + TONE[r] : '')}><span>{s.name}</span><b>{fmtV(v, d)}{u === '%' ? ' %' : u ? ' ' + u : ''}</b>{r ? <em>{tr('ws.wc.db_rag_' + r)}</em> : null}</div>;
      })}
    </div>);
}

function Stepper({ res, fmtD, onMark }) {
  const by = (n) => res.series.find(s => s.name === n), fc = by('Forecast'), act = by('Actual'), bl = by('Baseline');
  if (!fc) return null;
  const at = (s, i) => (s ? (s.pts.find(p => p.t === i) || {}).v : undefined);
  return (
    <div className="dshb-stepper" style={{ '--n': Math.max(1, fc.pts.length) }}>
      {fc.pts.map(p => {
        const a = at(act, p.t), b = at(bl, p.t), late = b != null && (a ?? p.v) > b, st = a != null ? (late ? 'donelate' : 'done') : late ? 'late' : 'track';
        return (
          <button type="button" key={p.t} className={'ms ' + st} onClick={() => onMark({ label: p.label })}>
            <i aria-hidden="true" /><b>{p.label}</b>
            {b != null ? <span>{tr('ws.wc.db_bl')} {fmtD(b)}</span> : null}
            <span>{a != null ? tr('ws.wc.db_actual') + ' ' + fmtD(a) : tr('ws.wc.db_forecast') + ' ' + fmtD(p.v)}</span>
            <em>{tr('ws.wc.db_ms_' + st)}</em>
          </button>);
      })}
    </div>);
}

export function ValuesTable({ res, fmtT, decimals, onRow, testid }) {
  const t = tableOf(res, fmtT);
  return (
    <table className="dshb-tbl" data-testid={testid}>
      <thead><tr>{t.head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, i) => (
        <tr key={i}>{r.map((c, j) => (j === 0
          ? <th key={j} scope="row">{onRow ? <button type="button" className="dshb-rowbtn" onClick={() => onRow(t.marks[i])}>{c}</button> : c}</th>
          : <td key={j} className={typeof c === 'number' ? 'num' : undefined}>{typeof c === 'number' ? fmtV(c, decimals) : c ?? ''}</td>))}</tr>))}
      </tbody>
    </table>);
}

function Pie({ desc, res, size, onMark }) {
  const s = res.series[0], d = desc.options.decimals, sz = Math.max(60, Math.min(size.w * 0.5, size.h - 8, 180)), r = sz / 2 - 8, cx = sz / 2;
  if (!s.pts.some(p => p.label != null)) { // one value: the doughnut as a gauge (study rule: only as a gauge)
    const v = s.pts.length ? s.pts[s.pts.length - 1].v : 0, pct = Math.max(0, Math.min(100, v)), L = 2 * Math.PI * r;
    return (
      <svg className="dshb-ch" width={sz} height={sz} viewBox={`0 0 ${sz} ${sz}`} role="img" aria-label={desc.title + ': ' + fmtV(v, d) + ' %'}>
        <circle className="ring-t" cx={cx} cy={cx} r={r} />
        <circle className="ring" cx={cx} cy={cx} r={r} style={{ stroke: colorOf(s, 0, desc) }} strokeDasharray={`${(L * pct) / 100} ${L}`} transform={`rotate(-90 ${cx} ${cx})`} />
        <text className="gv" x={cx} y={cx + 5} textAnchor="middle">{fmtV(v, d)}%</text>
      </svg>);
  }
  const tot = s.pts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1; let a0 = -Math.PI / 2;
  const arcs = s.pts.map((p, i) => {
    const a1 = a0 + (2 * Math.PI * Math.max(0, p.v)) / tot, big = a1 - a0 > Math.PI ? 1 : 0, P = (a) => [cx + r * Math.cos(a), cx + r * Math.sin(a)];
    const dd = p.v >= tot ? `M${cx} ${cx - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cx - r}Z` : `M${cx} ${cx}L${P(a0).join(' ')}A${r} ${r} 0 ${big} 1 ${P(a1).join(' ')}Z`;
    a0 = a1; return { p, i, dd };
  });
  return (
    <div className="dshb-pie">
      <svg className="dshb-ch" width={sz} height={sz} viewBox={`0 0 ${sz} ${sz}`} role="img" aria-label={desc.title + ': ' + s.pts.map(p => p.label + ' ' + fmtV(p.v, d)).join(', ')}>
        {arcs.map(x => <path key={x.i} d={x.dd} style={{ fill: pal(x.i) }} className="sl dshb-hit" onClick={() => onMark({ label: x.p.label })}><title>{x.p.label}: {fmtV(x.p.v, d)}</title></path>)}
      </svg>
      <ul>{arcs.map(x => <li key={x.i}><i style={{ background: pal(x.i) }} />{x.p.label} <span>{fmtV(x.p.v, d)} · {Math.round((100 * Math.max(0, x.p.v)) / tot)}%</span></li>)}</ul>
    </div>);
}

function HBars({ desc, res, size, onMark }) {
  const s = res.series[0], d = desc.options.decimals, lw = Math.min(140, size.w * 0.35), rh = Math.max(20, Math.round(size.fs.bar * 2)), h = s.pts.length * rh + 6, w = Math.max(120, size.w);
  const mx = Math.max(1e-9, ...s.pts.map(p => Math.abs(p.v))), sc = (w - lw - 44) / mx;
  return (
    <svg className="dshb-ch" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={desc.title + ': ' + s.pts.map(p => (p.label ?? p.t) + ' ' + fmtV(p.v, d)).join(', ')}>
      {s.pts.map((p, i) => { const y = i * rh + 3, bw = Math.abs(p.v) * sc; return (
        <g key={i} className="dshb-hit" onClick={() => onMark({ label: p.label })}>
          <text className="lb" x="4" y={y + rh * 0.62}>{String(p.label ?? p.t).slice(0, 22)}</text>
          <rect className="bar" x={lw} y={y + 3} width={Math.max(0.5, bw)} height={rh - 7} style={{ fill: colorOf(s, 0, desc) }}><title>{p.label}: {fmtV(p.v, d)}</title></rect>
          <text className="vl" x={lw + bw + 3} y={y + rh * 0.62}>{fmtV(p.v, d)}</text>
        </g>); })}
    </svg>);
}

/** time series (and labelled columns): kit.mjs ts() — columns stack, dashed series are lines (capacity), banana fills between its two curves */
function Series({ desc, res, size, fmtT, dataDay, onMark }) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), form = desc.form, d = desc.options.decimals;
  const ts = [...new Set(res.series.flatMap(s => s.pts.map(p => p.t)))].sort((a, b) => a - b), n = ts.length;
  if (!n) return null;
  const labelled = res.series.some(s => s.pts.some(p => p.label != null)), lab = new Map(res.series.flatMap(s => s.pts.filter(p => p.label != null).map(p => [p.t, p.label])));
  const isCol = (s) => COLS.has(form) && !s.dash, val = (s) => new Map(s.pts.map(p => [p.t, p.v]));
  const fs = size.fs, vals = res.series.map(val), L = Math.max(38, Math.round(fs.tick * 4)), R = 8, T = Math.max(22, Math.round(fs.lg + 13)), B = Math.max(18, Math.round(fs.tx + 9.5)), pw = (w - L - R) / n;
  let max = 0, min = 0;
  res.series.forEach((s, i) => { if (!isCol(s)) for (const v of vals[i].values()) { max = Math.max(max, v); min = Math.min(min, v); } });
  ts.forEach(t => { let up = 0; res.series.forEach((s, i) => { if (isCol(s)) { const v = vals[i].get(t) || 0; if (v > 0) up += v; else min = Math.min(min, v); } }); max = Math.max(max, up); });
  max = max * 1.08 || 1; if (min < 0) min *= 1.1;
  const y = (v) => T + ((h - T - B) * (max - v)) / (max - min), x = (i) => L + i * pw, step = n > 1 ? ts[1] - ts[0] : 1;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((w - L) / Math.max(52, fs.tx * 6)))));
  const cols = res.series.map((s, i) => [s, i]).filter(([s]) => isCol(s));
  const lines = res.series.map((s, i) => [s, i]).filter(([s]) => !isCol(s));
  const path = (i) => ts.map((t, k) => (vals[i].has(t) ? [x(k) + pw / 2, y(vals[i].get(t))] : null)).filter(Boolean);
  const band = form === 'banana' && lines.length >= 2 ? [...path(lines[0][1]), ...path(lines[1][1]).reverse()] : null;
  const ddIdx = !labelled && dataDay > ts[0] && dataDay <= ts[n - 1] + step ? ts.filter(t => t <= dataDay).length - 1 + (dataDay - ts.filter(t => t <= dataDay).pop()) / step : null;
  let lx = L;
  return (
    <svg className="dshb-ch" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={desc.title + ': ' + res.series.map(s => s.name).join(', ')}>
      {[0, 1, 2, 3].map(k => { const v = min + ((max - min) * k) / 3; return <g key={k}><line className="g" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text className="tk" x={L - 4} y={y(v) + 3} textAnchor="end">{fmtV(v, v && Math.abs(v) < 10 ? 1 : 0)}</text></g>; })}
      {ts.map((t, k) => (k % every === 0 ? <text key={t} className="tx" x={x(k) + pw / 2} y={h - 5} textAnchor="middle">{labelled ? String(lab.get(t) ?? t).slice(0, 12) : fmtT(t)}</text> : null))}
      {band ? <path className="band" d={'M' + band.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z'} /> : null}
      {ts.map((t, k) => { let base = 0; const gw = pw * 0.72; return cols.map(([s, i]) => {
        const v = vals[i].get(t) || 0; if (!v) return null; const y0 = v >= 0 ? y(base + v) : y(0), hh = Math.abs(y(base + v) - y(base)); if (v > 0) base += v;
        return <rect key={t + ':' + i} x={x(k) + pw * 0.14} y={y0} width={Math.max(0.5, gw - 1)} height={Math.max(0.5, hh)} style={{ fill: colorOf(s, i, desc) }}><title>{(labelled ? lab.get(t) : fmtT(t)) + ' · ' + s.name + ': ' + fmtV(v, d)}</title></rect>;
      }); })}
      {lines.map(([s, i]) => { const pts = path(i); if (!pts.length) return null; return <path key={i} className="ln" d={pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')} style={{ stroke: colorOf(s, i, desc) }} strokeDasharray={s.dash || undefined} />; })}
      {ddIdx != null ? <g><line className="dd" x1={x(ddIdx) + pw / 2} x2={x(ddIdx) + pw / 2} y1={T} y2={h - B} /><text className="ddt" x={x(ddIdx) + pw / 2 + 3} y={T + fs.tx + 0.5}>{tr('ws.wc.db_data_date_line')}</text></g> : null}
      {res.series.map((s, i) => { const g = <g key={'lg' + i}><rect x={lx} y={isCol(s) ? T - 16 : T - 13} width="9" height={isCol(s) ? 9 : 3} style={{ fill: colorOf(s, i, desc) }} /><text className="lg" x={lx + 12} y={T - 8}>{s.name}</text></g>; lx += 18 + s.name.length * fs.lg * 0.58; return g; })}
      {ts.map((t, k) => <rect key={'h' + t} className="dshb-hit" x={x(k)} y={T} width={pw} height={h - T - B} fill="transparent" onClick={() => onMark(labelled ? { label: lab.get(t) } : { t0: t, t1: ts[k + 1] ?? t + step })} />)}
    </svg>);
}

/** desc: a normalized description; res: evaluateQuery(...); fmtT: day -> short label; fmtD: day -> date; dataDay: the data date on the day grid;
 *  look: the tile's style key (name / mode), so the chart measures its text sizes again after a style switch */
export default function Chart({ desc, res, fmtT, fmtD, dataDay, onMark, look }) {
  const ref = React.useRef(null), size = useSize(ref, look), mark = onMark || (() => {});
  const empty = !res.series.length && res.text == null;
  let body = null;
  const pic = desc.form === 'picture' && desc.query.raw && desc.query.raw.dash && desc.query.raw.dash.picture;
  if (pic && pictureOk(pic)) return <div className="dshb-chart"><img className="dshb-pic" src={pic} alt={desc.title || tr('ws.wc.dc_picture')} /></div>;
  if (empty) body = <p className="dshb-note">{res.note || tr('ws.wc.dc_no_data')}</p>;
  else if (desc.form === 'notes' || res.text != null) body = <div className="dshb-notes">{res.text}</div>;
  else if (desc.form === 'kpi') body = <Kpi desc={desc} res={res} />;
  else if (desc.form === 'stepper') body = <Stepper res={res} fmtD={fmtD} onMark={mark} />;
  else if (desc.form === 'table') body = <ValuesTable res={res} fmtT={fmtT} decimals={desc.options.decimals} />;
  else if (size.w === 0) body = null; // measured on the next frame
  else if (FORM_DRAW[desc.form]) { const Form = FORM_DRAW[desc.form]; body = <Form desc={desc} res={res} size={size} fmtT={fmtT} fmtD={fmtD} dataDay={dataDay} onMark={mark} />; } // DFS-030 / 031: forms/*.jsx
  else if (desc.form === 'pie') body = <Pie desc={desc} res={res} size={size} onMark={mark} />;
  else if (desc.form === 'ranked') body = <HBars desc={desc} res={res} size={size} onMark={mark} />;
  else body = <Series desc={desc} res={res} size={size} fmtT={fmtT} dataDay={dataDay} onMark={mark} />;
  return <div ref={ref} className="dshb-chart">{body}{!empty && res.note ? <p className="dshb-note">{res.note}</p> : null}</div>;
}
