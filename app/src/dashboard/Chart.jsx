import React from 'react';
import { tr } from '../i18n/index.js';
import { tableOf, ragOf } from './board.js';
import { pictureOk } from '../workspace/logic/dashboardCompose.js';
import { tokensOf, DEFAULT_STYLE, groupB, readableColour } from './styles.js';
import { FORM_DRAW } from './forms/index.js';
import { seriesLook, ruleColor, ruleHit, ruleText, fmtNumber, axisRange, dateLabel, shapeLabelled } from './format.js';

// DSH step 2: one renderer for every form evaluateQuery returns that the board needs (PRD 6.1). Draws the result it is given; it never
// computes values. Look: docs/design/dash-canvas/kit.mjs (ts, donut, stepper, kpi strip). Charts are SVG (class dshb-ch: the tile's PNG / SVG export);
// KPI, stepper, notes and table are HTML. onMark(mark, event): mark = { label } | { t0, t1, text }; the Board cross-filters on a click and
// drills down (DSH-005) on Shift+click.
// DFS-021: no colour, text size, line width or radius is written here. Marks carry classes (board.css .dshb-ch) that read the style tokens
// (styles.js); the series palette is var(--c1..c8). Layout math reads the text sizes of the tile's own style from its computed tokens.
// DFS-002..008: desc.format (format.js) is read here: colours come from the user's pick (hex) or the palette, never from this file.

const pal = (i) => 'var(--c' + ((i % 8) + 1) + ')';
const SIZES = [['tick', '--tick'], ['tx', '--tick-x'], ['lg', '--lg'], ['bar', '--bar-fs']];
const T0 = tokensOf(DEFAULT_STYLE), FS0 = Object.fromEntries(SIZES.map(([k, v]) => [k, parseFloat(T0[v])])); // before the first measure: Classic
const COLS = new Set(['histogram', 'stacked', 'waterfall']);
const TONE = { green: 'ok', amber: 'warn', red: 'bad' };

const digits = (v, d) => (d != null ? d : Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0);
export const fmtV = (v, d) => (v == null || !Number.isFinite(+v) ? '—' : (+v).toLocaleString(undefined, { maximumFractionDigits: digits(+v, d) }));
// a fixed colour (the user's pick, a template's, a query's) that fails 3 : 1 on this tile in this look and mode draws as the nearest palette token (stored value kept)
const tileBg = (desc) => desc.format && desc.format.tile && desc.format.tile.bg;
const colorOf = (s, i, desc, lk) => readableColour((desc.format && desc.format.series && desc.format.series[s.name] && desc.format.series[s.name].color) || (desc.options.colors && desc.options.colors[s.name]) || s.color || (i === 0 && desc.options.colors && desc.options.colors.main) || pal(i), lk, tileBg(desc));
/** a value as the y axis format says (k / m / %), else as before */
const numOf = (desc) => { const nb = desc.format && desc.format.axes && desc.format.axes.y && desc.format.axes.y.number, d = desc.options.decimals; return nb && nb !== 'auto' ? (v) => fmtNumber(v, nb, d ?? (Math.abs(v) < 10 ? 1 : 0)) : (v) => fmtV(v, d); };
const ruleNote = (fmt, v) => { const r = ruleHit(fmt, v); return r ? ' · ' + ruleText(r) : ''; };
/** Enter / Space on a mark: the same as a click (Shift+Enter drills down like Shift+click) */
const press = (f) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(e); } };

/** the chart box and the text sizes of the tile's style (its computed tokens); look = the style key, so a style switch measures again;
 *  box = a fixed { w, h } (server render, tests) */
function useSize(ref, look, box) {
  const [s, set] = React.useState({ w: 0, h: 0, fs: FS0 });
  React.useLayoutEffect(() => {
    const el = ref.current; if (box || !el || typeof ResizeObserver === 'undefined') return undefined;
    const cs = getComputedStyle(el), fs = Object.fromEntries(SIZES.map(([k, v]) => [k, parseFloat(cs.getPropertyValue(v)) || FS0[k]]));
    const ro = new ResizeObserver(([e]) => set({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height), fs }));
    set({ w: el.clientWidth, h: el.clientHeight, fs }); // measured before the first paint, so a chart is in the DOM with its tile
    ro.observe(el); return () => ro.disconnect();
  }, [ref, look, box]);
  return box ? { w: box.w, h: box.h, fs: FS0 } : s;
}

function Kpi({ desc, res, caption, noteId, w }) {
  const n = Math.min(6, Math.max(1, res.series.length)), tight = n > 1 && w > 0 && w / n < 90; // a card under 90 px cannot hold its number: two columns, label and number on one line
  const d = desc.options.decimals, unit = desc.options.units || res.unit || '', fmt = desc.format;
  return (
    <div className={'dshb-kstrip' + (tight ? ' tight' : '')} aria-describedby={noteId} style={{ '--n': n }}>
      {res.series.map((s, i) => {
        const p = s.pts[s.pts.length - 1], v = p ? p.v : null, r = v == null ? null : ragOf(v, desc.options.thresholds), rule = v == null ? null : ruleHit(fmt, v);
        const u = v == null || (i > 0 && !desc.options.units) ? '' : unit, txt = fmtV(v, d) + (u === '%' ? ' %' : u ? ' ' + u : ''), lab = caption && i === 0 ? caption + ' · ' + s.name : s.name; // shortcut: a result carries one unit (dcma: the pass share %, then counts); per-series units when query.js gives them
        return <div key={s.name} className={'kp' + (r ? ' ' + TONE[r] : '')} style={rule ? { '--kc': rule.color } : undefined}><span title={tight ? lab : undefined}>{lab}</span><b style={{ '--nch': txt.length }}>{txt}</b>{rule ? <em>{ruleText(rule)}</em> : r ? <em>{tr('ws.wc.db_rag_' + r)}</em> : null}</div>;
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
          <button type="button" key={p.t} className={'ms ' + st} onClick={(e) => onMark({ label: p.label }, e)}>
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
          ? <th key={j} scope="row">{onRow ? <button type="button" className="dshb-rowbtn" onClick={(e) => onRow(t.marks[i], e)}>{c}</button> : c}</th>
          : <td key={j} className={typeof c === 'number' ? 'num' : undefined}>{typeof c === 'number' ? fmtV(c, decimals) : c ?? ''}</td>))}</tr>))}
      </tbody>
    </table>);
}

function Pie({ desc, res, size, onMark, sel, lk }) {
  const s = res.series[0], d = desc.options.decimals, fmt = desc.format || {}, sz = Math.max(60, Math.min(size.w * 0.5, size.h - 8, 180)), r = sz / 2 - 8, cx = sz / 2;
  const leg = (fmt.legend && fmt.legend.position) || 'right';
  if (!s.pts.some(p => p.label != null)) { // one value: the doughnut as a gauge (study rule: only as a gauge)
    const v = s.pts.length ? s.pts[s.pts.length - 1].v : 0, pct = Math.max(0, Math.min(100, v)), L = 2 * Math.PI * r;
    return (
      <svg className="dshb-ch" width={sz} height={sz} viewBox={`0 0 ${sz} ${sz}`} role="img" aria-label={desc.title + ': ' + fmtV(v, d) + ' %' + ruleNote(fmt, v)}>
        <circle className="ring-t" cx={cx} cy={cx} r={r} />
        <circle className="ring" cx={cx} cy={cx} r={r} style={{ stroke: ruleColor(fmt, v) || colorOf(s, 0, desc, lk) }} strokeDasharray={`${(L * pct) / 100} ${L}`} transform={`rotate(-90 ${cx} ${cx})`} />
        <text className="gv" x={cx} y={cx + 5} textAnchor="middle">{fmtV(v, d)}%</text>
      </svg>);
  }
  const tot = s.pts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1, vs = s.pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs); let a0 = -Math.PI / 2;
  const fill = (p, i) => ruleColor(fmt, p.v, lo, hi) || readableColour((fmt.series && fmt.series[p.label] && fmt.series[p.label].color) || pal(i), lk, tileBg(desc));
  const arcs = s.pts.map((p, i) => {
    const a1 = a0 + (2 * Math.PI * Math.max(0, p.v)) / tot, big = a1 - a0 > Math.PI ? 1 : 0, P = (a) => [cx + r * Math.cos(a), cx + r * Math.sin(a)];
    const dd = p.v >= tot ? `M${cx} ${cx - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cx - r}Z` : `M${cx} ${cx}L${P(a0).join(' ')}A${r} ${r} 0 ${big} 1 ${P(a1).join(' ')}Z`;
    a0 = a1; return { p, i, dd, txt: p.label + ': ' + fmtV(p.v, d) + ' · ' + Math.round((100 * Math.max(0, p.v)) / tot) + '%' + ruleNote(fmt, p.v) };
  });
  return (
    <div className={'dshb-pie lg-' + leg}>
      <svg className="dshb-ch" width={sz} height={sz} viewBox={`0 0 ${sz} ${sz}`} role="img" aria-label={desc.title + ': ' + arcs.map(x => x.txt).join(', ')}>
        {arcs.map(x => <path key={x.i} d={x.dd} style={{ fill: fill(x.p, x.i) }} className={'sl dshb-hit' + (sel != null && x.p.label !== sel ? ' dim' : '')} tabIndex={0} role="button" aria-label={x.txt} aria-pressed={sel === x.p.label}
          onClick={(e) => onMark({ label: x.p.label }, e)} onKeyDown={press((e) => onMark({ label: x.p.label }, e))}><title>{x.txt}</title></path>)}
      </svg>
      {leg === 'hidden' ? null : <ul>{arcs.map(x => <li key={x.i}><i style={{ background: fill(x.p, x.i) }} />{x.p.label} <span>{fmtV(x.p.v, d)} · {Math.round((100 * Math.max(0, x.p.v)) / tot)}%</span></li>)}</ul>}
    </div>);
}

function HBars({ desc, res, size, onMark, sel, lk }) {
  const s = res.series[0], d = desc.options.decimals, fmt = desc.format || {}, num = numOf(desc), lw = Math.min(140, size.w * 0.35), rh = Math.max(20, Math.round(size.fs.bar * 2)), h = s.pts.length * rh + 6, w = Math.max(120, size.w);
  const vs = s.pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
  const mx = Math.max(1e-9, ...s.pts.map(p => Math.abs(p.v))), sc = (w - lw - 44) / mx;
  return (
    <svg className="dshb-ch" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label={desc.title + ': ' + s.pts.map(p => (p.label ?? p.t) + ' ' + fmtV(p.v, d)).join(', ')}>
      {s.pts.map((p, i) => { const y = i * rh + 3, bw = Math.abs(p.v) * sc, txt = (p.label ?? p.t) + ': ' + num(p.v) + ruleNote(fmt, p.v); return (
        <g key={i} className={'dshb-hit' + (sel != null && p.label !== sel ? ' dim' : '')} tabIndex={0} role="button" aria-label={txt} aria-pressed={sel === p.label}
          onClick={(e) => onMark({ label: p.label }, e)} onKeyDown={press((e) => onMark({ label: p.label }, e))}>
          <text className="lb" x="4" y={y + rh * 0.62}>{String(p.label ?? p.t).slice(0, 22)}</text>
          <rect className="bar" x={lw} y={y + 3} width={Math.max(0.5, bw)} height={rh - 7} style={{ fill: ruleColor(fmt, p.v, lo, hi) || colorOf(s, 0, desc, lk) }}><title>{txt}</title></rect>
          <text className="vl" x={lw + bw + 3} y={y + rh * 0.62}>{num(p.v)}</text>
        </g>); })}
    </svg>);
}

/** one y axis: the drawn range and its ticks. Auto = today's look (0 to max x 1.08, 4 lines); a fixed min / max / step uses axisRange */
function scaleOf(lo, hi, a) {
  if (a.min == null && a.max == null && a.step == null) { const max = hi * 1.08 || 1, min = lo < 0 ? lo * 1.1 : 0; return { min, max, ticks: [0, 1, 2, 3].map(k => min + ((max - min) * k) / 3), fixed: false }; }
  const r = axisRange(lo, hi, a), ticks = []; for (let v = r.min, k = 0; v <= r.max + r.step * 1e-6 && k < 13; v += r.step, k++) ticks.push(+v.toFixed(10));
  return { min: r.min, max: r.max, ticks, fixed: true };
}

/** time series (and labelled columns): kit.mjs ts() — columns stack, dashed series are lines (capacity), banana fills between its two curves.
 *  Format: per series colour / type (line, column, area) / width / markers / labels and the second axis; axes, legend position, rules. */
function Series({ desc, res, size, fmtT, dataDay, onMark, sel, yCol, lk }) {
  const [hk, setHk] = React.useState(null), tipId = React.useId();
  const fmt = desc.format || {}, ax = fmt.axes || {}, ya = ax.y || {}, xa = ax.x || {}, y2a = ax.y2 || {}, num = numOf(desc);
  const h = Math.max(90, size.h), form = desc.form, d = desc.options.decimals;
  const ts = [...new Set(res.series.flatMap(s => s.pts.map(p => p.t)))].sort((a, b) => a - b), n = ts.length;
  if (!n) return null;
  const labelled = res.series.some(s => s.pts.some(p => p.label != null)), lab = new Map(res.series.flatMap(s => s.pts.filter(p => p.label != null).map(p => [p.t, p.label])));
  const looks = res.series.map((s, i) => ({ ...seriesLook(fmt, s.name, i, COLS.has(form) && !s.dash ? 'column' : 'line'), color: colorOf(s, i, desc, lk), own: fmt.series && fmt.series[s.name] }));
  const isCol = (i) => looks[i].type === 'column', on2 = (i) => looks[i].axis === 'y2', has2 = looks.some(l => l.axis === 'y2');
  const leg = (fmt.legend && fmt.legend.position) || 'top', fs = size.fs, vals = res.series.map(s => new Map(s.pts.map(p => [p.t, p.v])));
  const range = (two) => { // the data span of one axis: lines by value, columns stacked
    let max = 0, min = 0;
    res.series.forEach((s, i) => { if (on2(i) === two && !isCol(i)) for (const v of vals[i].values()) { max = Math.max(max, v); min = Math.min(min, v); } });
    ts.forEach(t => { let up = 0, down = 0; res.series.forEach((s, i) => { if (on2(i) === two && isCol(i)) { const v = vals[i].get(t) || 0; if (v > 0) up += v; else down += v; } }); max = Math.max(max, up); min = Math.min(min, down); });
    return [min, max];
  };
  const s1 = scaleOf(...range(false), ya), s2 = has2 ? scaleOf(...range(true), y2a) : null;
  const yt = (v) => (ya.number && ya.number !== 'auto' ? fmtNumber(v, ya.number, Math.abs(v) < 10 && v ? 1 : 0) : fmtV(v, v && Math.abs(v) < 10 ? 1 : 0));
  // DFS group B (the affectUI layout, canvas F08): the left axis is an HTML column beside the plot (.dshb-yax), so the SVG leaves it its width
  const cw = yCol ? Math.ceil(Math.max(...s1.ticks.map(v => yt(v).length)) * fs.tick * 0.62) + 10 : 0, w = Math.max(160, size.w - cw);
  const lgW = leg === 'right' ? Math.min(w * 0.3, 18 + Math.max(...res.series.map(s => s.name.length)) * fs.lg * 0.58) : 0;
  const L = (yCol ? 6 : Math.max(38, Math.round(fs.tick * 4))) + (ya.title ? Math.round(fs.tick * 1.8) : 0), R = 8 + lgW + (has2 ? Math.max(34, Math.round(fs.tick * 3.6)) + (y2a.title ? Math.round(fs.tick * 1.8) : 0) : 0);
  const T = leg === 'top' ? Math.max(22, Math.round(fs.lg + 13)) : Math.round(fs.tick + 6), lgB = leg === 'bottom' ? Math.round(fs.lg + 10) : 0;
  const B = Math.max(18, Math.round(fs.tx + 9.5)) + (xa.title ? Math.round(fs.tx * 1.8) : 0) + lgB, pw = (w - L - R) / n;
  const yOf = (sc) => (v) => T + ((h - T - B) * (sc.max - Math.max(sc.min, Math.min(sc.max, v)))) / (sc.max - sc.min);
  const y1 = yOf(s1), y2 = s2 ? yOf(s2) : y1, yS = (i) => (on2(i) ? y2 : y1), scS = (i) => (on2(i) ? s2 : s1);
  const x = (k) => L + k * pw, step = n > 1 ? ts[1] - ts[0] : 1, xr = w - R + 4;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((w - L - R) / Math.max(52, fs.tx * 6)))));
  const tLab = (t) => (labelled ? String(lab.get(t) ?? t).slice(0, 12) : fmtT(t));
  const cols = looks.map((l, i) => i).filter(isCol), lines = looks.map((l, i) => i).filter(i => !isCol(i));
  const colsOn = [cols.filter(i => !on2(i)), cols.filter(on2)].filter(g => g.length);
  const path = (i) => ts.map((t, k) => (vals[i].has(t) ? [x(k) + pw / 2, yS(i)(vals[i].get(t)), vals[i].get(t), k] : null)).filter(Boolean);
  const plain = lines.filter(i => looks[i].type === 'line'), band = form === 'banana' && plain.length >= 2 ? [...path(plain[0]), ...path(plain[1]).reverse()] : null;
  const ddIdx = !labelled && dataDay > ts[0] && dataDay <= ts[n - 1] + step ? ts.filter(t => t <= dataDay).length - 1 + (dataDay - ts.filter(t => t <= dataDay).pop()) / step : null;
  const clip = (i, v) => scS(i).fixed && (v > scS(i).max || v < scS(i).min);
  const markOf = (k) => (labelled ? { label: lab.get(ts[k]) } : { t0: ts[k], t1: ts[k + 1] ?? ts[k] + step, text: fmtT(ts[k]) });
  const tipRows = (k) => res.series.map((s, i) => [s.name, vals[i].has(ts[k]) ? num(vals[i].get(ts[k])) : '—', looks[i].color]);
  const key = (e) => { // the keyboard path: arrows move between periods, Enter filters (Shift+Enter drills down), Esc leaves the point
    const m = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (m) { e.preventDefault(); setHk(k => Math.max(0, Math.min(n - 1, (k ?? -1) + m))); } else if ((e.key === 'Enter' || e.key === ' ') && hk != null) { e.preventDefault(); onMark(markOf(hk), e); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setHk(e.key === 'Home' ? 0 : n - 1); }
  };
  const lgItems = res.series.map((s, i) => ({ name: s.name, color: looks[i].color, col: isCol(i) }));
  let lx = L;
  const legend = leg === 'hidden' ? null : lgItems.map((it, i) => {
    const at = leg === 'right' ? [w - lgW + 4, T + 4 + i * (fs.lg + 7)] : leg === 'bottom' ? [lx, h - 5] : [lx, T - 8];
    if (leg !== 'right') lx += 18 + it.name.length * fs.lg * 0.58;
    return <g key={'lg' + i}><rect x={at[0]} y={it.col ? at[1] - 8 : at[1] - 5} width="9" height={it.col ? 9 : 3} style={{ fill: it.color }} /><text className="lg" x={+at[0].toFixed(1) + 12} y={at[1]}>{it.name}</text></g>;
  });
  const gw = (pw * 0.72) / colsOn.length;
  const svg = (
      <svg className="dshb-ch" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={desc.title + ': ' + res.series.map(s => s.name).join(', ')}>
        {s1.ticks.map((v, k) => <g key={k}>{ya.grid === false ? null : <line className="g" x1={L} x2={w - R} y1={y1(v)} y2={y1(v)} />}{yCol ? null : <text className="tk" x={L - 4} y={y1(v) + 3} textAnchor="end">{yt(v)}</text>}</g>)}
        {s2 ? s2.ticks.map((v, k) => <text key={'r' + k} className="tk2" x={xr} y={y2(v) + 3}>{y2a.number && y2a.number !== 'auto' ? fmtNumber(v, y2a.number, 0) : fmtV(v, v && Math.abs(v) < 10 ? 1 : 0)}</text>) : null}
        {ya.title ? <text className="at" x={fs.tick + 1} y={(T + h - B) / 2} textAnchor="middle" transform={`rotate(-90 ${fs.tick + 1} ${(T + h - B) / 2})`}>{ya.title}</text> : null}
        {s2 && y2a.title ? <text className="at" x={w - lgW - fs.tick} y={(T + h - B) / 2} textAnchor="middle" transform={`rotate(90 ${w - lgW - fs.tick} ${(T + h - B) / 2})`}>{y2a.title}</text> : null}
        {xa.title ? <text className="at" x={(L + w - R) / 2} y={h - lgB - 3} textAnchor="middle">{xa.title}</text> : null}
        {ts.map((t, k) => (k % every === 0 ? <g key={t}>{xa.grid ? <line className="gx" x1={x(k) + pw / 2} x2={x(k) + pw / 2} y1={T} y2={h - B} /> : null}<text className="tx" x={x(k) + pw / 2} y={h - B + fs.tx + 4} textAnchor="middle">{tLab(t)}</text></g> : null))}
        {band ? <path className="band" d={'M' + band.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z'} /> : null}
        {colsOn.map((grp, g) => { const yy = yS(grp[0]), sc = scS(grp[0]); return ts.map((t, k) => { let up = 0, down = 0; return grp.map(i => {
          const s = res.series[i], v = vals[i].get(t) || 0; if (!v) return null;
          const base = v > 0 ? up : down, end = base + v, y0 = yy(Math.max(base, end)), hh = Math.abs(yy(end) - yy(base));
          if (v > 0) up = end; else down = end;
          const vs = s.pts.map(p => p.v), fill = ruleColor(fmt, v, Math.min(...vs), Math.max(...vs)) || looks[i].color, lb = labelled ? lab.get(t) : null;
          return <g key={t + ':' + i}>
            <rect className={'col' + (sel != null && labelled && lb !== sel ? ' dim' : '')} x={x(k) + pw * 0.14 + g * gw} y={y0} width={Math.max(0.5, gw - 1)} height={Math.max(0.5, hh)} style={{ fill }}><title>{(labelled ? lb : fmtT(t)) + ' · ' + s.name + ': ' + num(v) + ruleNote(fmt, v)}</title></rect>
            {clip(i, end) ? <text className="clip" x={x(k) + pw * 0.14 + g * gw + gw / 2} y={end > sc.max ? T - 2 : h - B + 10} textAnchor="middle">{end > sc.max ? '▲' : '▼'}</text> : null}
            {looks[i].labels && (looks[i].labelPos !== 'end' || k === n - 1) && (k % every === 0 || k === n - 1) ? <text className="vl" x={x(k) + pw * 0.14 + g * gw + gw / 2} y={looks[i].labelPos === 'inside' ? y0 + fs.bar + 1 : y0 - 3} textAnchor="middle">{num(v)}</text> : null}
          </g>;
        }); }); })}
        {lines.map(i => { const pts = path(i); if (!pts.length) return null; const lk = looks[i], dd = pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
          const yb = yS(i)(Math.max(scS(i).min, 0)), lbl = lk.labels ? (lk.labelPos === 'end' ? [pts[pts.length - 1]] : pts.filter(p => p[3] % every === 0)) : [];
          return <g key={i}>
            {lk.type === 'area' ? <path className="ar" d={dd + `L${pts[pts.length - 1][0].toFixed(1)} ${yb.toFixed(1)}L${pts[0][0].toFixed(1)} ${yb.toFixed(1)}Z`} style={{ fill: lk.color }} /> : null}
            <path className={'ln' + (res.series[i].dash ? '' : ' dr')} pathLength={res.series[i].dash ? undefined : 1} d={dd} style={{ stroke: lk.color, ...(lk.own && lk.own.width ? { strokeWidth: lk.own.width } : null) }} strokeDasharray={res.series[i].dash || undefined} />
            {lk.markers ? pts.map(p => <circle key={p[3]} className="mk" cx={p[0]} cy={p[1]} r={Math.max(2.5, lk.width + 1)} style={{ fill: lk.color }} />) : null}
            {pts.filter(p => clip(i, p[2])).map(p => <text key={'c' + p[3]} className="clip" x={p[0]} y={p[1] + (p[2] > scS(i).max ? -3 : 10)} textAnchor="middle">{p[2] > scS(i).max ? '▲' : '▼'}</text>)}
            {lbl.map(p => <text key={'v' + p[3]} className="vl" x={p[0]} y={lk.labelPos === 'below' ? p[1] + fs.bar + 3 : p[1] - 5} textAnchor={lk.labelPos === 'end' ? 'end' : 'middle'}>{num(p[2])}</text>)}
          </g>; })}
        {ddIdx != null ? <g><line className="dd" x1={x(ddIdx) + pw / 2} x2={x(ddIdx) + pw / 2} y1={T} y2={h - B} /><text className="ddt" x={x(ddIdx) + pw / 2 + 3} y={T + fs.tx + 0.5}>{tr('ws.wc.db_data_date_line')}</text></g> : null}
        {legend}
        {hk != null ? <line className="hv" x1={x(hk) + pw / 2} x2={x(hk) + pw / 2} y1={T} y2={h - B} /> : null}
        <g className="dshb-hit" tabIndex={0} role="group" aria-label={tr('ws.wc.dff_keys', { t: desc.title || '' })} aria-describedby={hk != null ? tipId : undefined}
          onKeyDown={key} onFocus={() => setHk(k => k ?? 0)} onBlur={() => setHk(null)} onPointerLeave={() => setHk(null)}>
          {ts.map((t, k) => <rect key={'h' + t} x={x(k)} y={T} width={pw} height={h - T - B} fill="transparent" onPointerEnter={() => setHk(k)} onClick={(e) => onMark(markOf(k), e)} />)}
        </g>
      </svg>);
  return (
    <>
      {yCol ? <div className="dshb-yrow"><div className="dshb-yax" aria-hidden="true" style={{ width: cw, height: h }}>{s1.ticks.map((v, k) => <span key={k} style={{ top: y1(v) }}>{yt(v)}</span>)}</div>{svg}</div> : svg}
      {hk != null ? <div className="dshb-tip" id={tipId} role="tooltip" style={{ left: cw + Math.min(x(hk) + pw / 2 + 8, w - 150), top: T }}>
        <b>{tLab(ts[hk])}</b>{tipRows(hk).map(([nm, v, c]) => <span key={nm}><i style={{ background: c }} />{nm} <em>{v}</em></span>)}
      </div> : null}
    </>);
}

/** desc: a normalized description; res: evaluateQuery(...); fmtT: day -> short label; fmtD: day -> date; dataDay: the data date on the day grid;
 *  look: the tile's style key (name / mode), so the chart measures its text sizes again after a style switch; day0: day 0 in UTC ms (date formats);
 *  sel: the label this tile is cross-filtered on (the other marks dim); box: a fixed size (server render) */
export default function Chart({ desc, res: raw, fmtT: fT0, fmtD, dataDay, onMark, look, day0, sel, box, caption }) {
  const ref = React.useRef(null), size = useSize(ref, look, box), mark = onMark || (() => {}), fmt = desc.format || {};
  const [name, skin, mode] = String(look || '').split('/'), lk = { name, skin, mode }; // look = 'name/skin/mode' (Board.jsx lookKey); unknown parts: Classic
  const res = shapeLabelled(raw, fmt, tr('ws.wc.dff_other')); // DFS-006: sort and top N for every labelled form
  const dk = fmt.axes && fmt.axes.x && fmt.axes.x.date, fmtT = dk && day0 != null ? (t) => dateLabel(t, dk, day0) : fT0;
  const empty = !res.series.length && res.text == null, tt = fmt.title || {}, noteId = React.useId(), bare = caption != null && desc.form === 'kpi' && !empty; // bare: a dense-style KPI tile, title in the card (Board.jsx)
  let body = null;
  const pic = desc.form === 'picture' && desc.query.raw && desc.query.raw.dash && desc.query.raw.dash.picture;
  if (pic && pictureOk(pic)) return <div className="dshb-chart"><img className="dshb-pic" src={pic} alt={desc.title || tr('ws.wc.dc_picture')} /></div>;
  if (empty) body = <p className="dshb-note">{res.note || tr('ws.wc.dc_no_data')}</p>;
  else if (desc.form === 'notes' || res.text != null) body = <div className="dshb-notes">{res.text}</div>;
  else if (desc.form === 'kpi') body = <Kpi desc={desc} res={res} caption={bare ? caption : null} noteId={bare && res.note ? noteId : undefined} w={size.w} />;
  else if (desc.form === 'stepper') body = <Stepper res={res} fmtD={fmtD} onMark={mark} />;
  else if (desc.form === 'table') body = <ValuesTable res={res} fmtT={fmtT} decimals={desc.options.decimals} />;
  else if (size.w === 0) body = null; // measured on the next frame
  else if (FORM_DRAW[desc.form]) { const Form = FORM_DRAW[desc.form]; body = <Form desc={desc} res={res} size={size} fmtT={fmtT} fmtD={fmtD} dataDay={dataDay} onMark={mark} />; } // DFS-030 / 031: forms/*.jsx
  else if (desc.form === 'pie') body = <Pie desc={desc} res={res} size={size} onMark={mark} sel={sel} lk={lk} />;
  else if (desc.form === 'ranked') body = <HBars desc={desc} res={res} size={size} onMark={mark} sel={sel} lk={lk} />;
  else body = <Series desc={desc} res={res} size={size} fmtT={fmtT} dataDay={dataDay} onMark={mark} sel={sel} yCol={groupB(lk.name)} lk={lk} />;
  return (
    <div className={'dshb-chart' + (tt.subtitle || tt.footnote ? ' titled' : '')}>
      {tt.subtitle ? <p className="dshb-sub" style={{ textAlign: tt.align || undefined }}>{tt.subtitle}</p> : null}
      <div ref={ref} className="dshb-plot">{body}</div>
      {!empty && res.note ? <p className={'dshb-note' + (bare ? ' one' : '')} id={bare ? noteId : undefined} title={bare ? res.note : undefined}>{res.note}</p> : null}
      {tt.footnote ? <p className="dshb-foot" style={{ textAlign: tt.align || undefined }}>{tt.footnote}</p> : null}
    </div>);
}
