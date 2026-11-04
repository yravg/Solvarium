import React from 'react';
import { tr } from '../../i18n/index.js';
import { sortTop, ruleColor } from '../format.js';
import { ragOf } from '../board.js';
import { fontsOf, lookOf, valOf, Svg, head, Spark, clip, textW, xBands, XLabels } from './kit.jsx';

// DFS-031 dense forms (canvas F13): heatmap (one row per series x one column per period; Format scale3 / rules colour a cell, else a diverging
// accent / danger mix; the value is written in the cell when it fits; a missing value is a blank cell, not zero), small multiples (one mini
// column chart per series on one shared y scale, each with its own cap line s.cap), sparkline table (a row per series: sparkline, total,
// peak, last) and KPI cards with a trend sparkline (value at the data date, change on the previous period, status in words).
// Rows follow Format sort / top N on their total; whatever does not fit the tile is counted in a "+ n more" line.

const TONE = { green: 'ok', amber: 'warn', red: 'bad' };
const vals = (s) => s.pts.map(p => p.v).filter(v => v != null);
const total = (s) => vals(s).reduce((a, v) => a + v, 0);
function rowsOf(desc, series, fit) {
  const fmt = desc.format || {}, r = sortTop(series.map(s => ({ label: s.name, value: total(s), s })), fmt).filter(x => !x.other).map(x => x.s);
  return r.length > fit ? { rows: r.slice(0, Math.max(1, fit - 1)), more: r.length - Math.max(1, fit - 1) } : { rows: r, more: 0 };
}

export function Heatmap({ desc, res, size, fmtT, onMark }) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), fmt = desc.format || {};
  const ch = Math.max(fs.bar * 1.6, Math.min(fs.bar * 2.4, (h - fs.tx - 6) / Math.max(1, res.series.length))), { rows, more } = rowsOf(desc, res.series, Math.max(1, Math.floor((h - fs.tx - 6) / ch)));
  const lw = Math.min(w * 0.36, Math.max(...rows.map(s => textW(clip(s.name, 26), fs.bar))) + 8), xb = xBands(rows, lw, w - 2), all = rows.flatMap(vals), lo = Math.min(...all), hi = Math.max(...all);
  const fill = (v) => { const rc = ruleColor(fmt, v, lo, hi); if (rc) return [rc, false]; const k = v < 0 ? Math.min(1, v / (lo || -1)) : Math.min(1, v / (hi || 1)), p = Math.round(12 + 70 * k);
    return [`color-mix(in srgb, ${v < 0 ? 'var(--danger)' : 'var(--c1)'} ${p}%, var(--surface))`, p > 52]; };
  const wide = xb.pw >= textW('-00', fs.bar) + 2;
  return (
    <Svg form="heatmap" w={w} h={h} label={head(desc) + tr('ws.wc.db_fa_heat', { r: rows.length, c: xb.n, lo: valOf(desc, lo), hi: valOf(desc, hi) }) + '; ' + rows.map(s => tr('ws.wc.db_fa_last', { s: s.name, v: valOf(desc, vals(s).pop()) })).join(', ') + (more ? '; ' + tr('ws.wc.db_f_more', { n: more }) : '')}>
      {rows.map((s, i) => { const y = i * ch, m = new Map(s.pts.map(p => [p.t, p.v]));
        return <g key={i}><text className="lb" x={2} y={y + ch * 0.64}>{clip(s.name, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          {xb.ts.map(t => { const v = m.get(t), x = xb.x(t) - xb.pw / 2; if (v == null) return <rect key={t} className="cell none" x={x + 0.5} y={y + 0.5} width={Math.max(0.5, xb.pw - 1)} height={ch - 1}><title>{`${s.name} · ${fmtT ? fmtT(t) : t}: ${tr('ws.wc.db_f_nodata')}`}</title></rect>;
            const [c, dark] = fill(v);
            return <g key={t} className="dshb-hit" onClick={() => onMark({ label: s.name, t0: t, t1: t + 1 })}><rect className="cell" x={x + 0.5} y={y + 0.5} width={Math.max(0.5, xb.pw - 1)} height={ch - 1} style={{ fill: c }}><title>{`${s.name} · ${fmtT ? fmtT(t) : t}: ${valOf(desc, v)}${res.unit ? ' ' + res.unit : ''}`}</title></rect>
              {wide ? <text className={'cv' + (dark ? ' on' : '')} x={x + xb.pw / 2} y={y + ch * 0.64} textAnchor="middle">{valOf(desc, v)}</text> : null}</g>; })}</g>; })}
      <XLabels xb={xb} h={rows.length * ch + fs.tx + 4} fs={fs} fmtT={fmtT} />
      {more ? <text className="tk" x={2} y={Math.min(h - 2, rows.length * ch + fs.tx * 2 + 6)}>{tr('ws.wc.db_f_more', { n: more })}</text> : null}
    </Svg>);
}

export function Smallmultiples({ desc, res, size, onMark }) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), cap = res.series.find(s => s.dash), ser = res.series.filter(s => s !== cap);
  const cols = Math.max(1, Math.min(ser.length, Math.round(Math.sqrt((ser.length * w) / Math.max(1, h * 1.6))))), maxRows = Math.max(1, Math.floor(h / (fs.bar * 3.4)));
  const { rows, more } = rowsOf(desc, ser, cols * maxRows), nr = Math.ceil(rows.length / cols), cw = w / cols, chh = (h - (more ? fs.tick + 2 : 0)) / Math.max(1, nr);
  const capOf = (s) => (s.cap != null ? s.cap : cap ? Math.max(...vals(cap)) : null), mx = Math.max(1e-9, ...rows.flatMap(s => [...vals(s), capOf(s) || 0]));
  return (
    <Svg form="smallmultiples" w={w} h={h} label={head(desc) + rows.map(s => tr(capOf(s) != null ? 'ws.wc.db_fa_peak_cap' : 'ws.wc.db_fa_peak', { s: s.name, v: valOf(desc, Math.max(...vals(s))), c: valOf(desc, capOf(s)) })).join('; ') + (more ? '; ' + tr('ws.wc.db_f_more', { n: more }) : '')}>
      {rows.map((s, i) => { const x0 = (i % cols) * cw, y0 = Math.floor(i / cols) * chh, top = y0 + fs.bar + 4, bot = y0 + chh - 4, n = Math.max(1, s.pts.length), bw = (cw - 8) / n, c = capOf(s), l = lookOf(desc, s, i, 'column'), y = (v) => bot - ((bot - top) * v) / mx;
        const peak = Math.max(...vals(s));
        return <g key={i} className="dshb-hit" onClick={() => onMark({ label: s.name })}>
          <text className="lb" x={x0 + 2} y={y0 + fs.bar}>{clip(s.name, Math.floor((cw - textW(' 000', fs.bar) - 6) / (fs.bar * 0.6)))}</text>
          <text className={'vl' + (c != null && peak > c ? ' bad' : '')} x={x0 + cw - 4} y={y0 + fs.bar} textAnchor="end">{valOf(desc, peak)}</text>
          <line className="base" x1={x0 + 2} x2={x0 + cw - 6} y1={bot} y2={bot} />
          {s.pts.map((p, k) => { if (!p.v) return null; const over = c != null && p.v > c, bx = x0 + 2 + k * bw;
            return <g key={k}><rect className="bar" x={bx + bw * 0.12} y={y(over ? c : p.v)} width={Math.max(0.5, bw * 0.76)} height={Math.max(0.5, bot - y(over ? c : p.v))} style={{ fill: l.color }} />
              {over ? <rect className="bar over" x={bx + bw * 0.12} y={y(p.v)} width={Math.max(0.5, bw * 0.76)} height={Math.max(0.5, y(c) - y(p.v))} /> : null}</g>; })}
          {c != null ? <line className="ref" x1={x0 + 2} x2={x0 + cw - 6} y1={y(c)} y2={y(c)} /> : null}
          <title>{`${s.name}: peak ${valOf(desc, peak)}${c != null ? ', cap ' + valOf(desc, c) : ''}`}</title></g>; })}
      {more ? <text className="tk" x={2} y={h - 2}>{tr('ws.wc.db_f_more', { n: more })}</text> : null}
    </Svg>);
}

/** HTML: a row per series; the sparkline is an svg of its own (role img, values in its name) */
export function Sparktable({ desc, res, size, onMark }) {
  const fs = fontsOf(size), rh = Math.max(fs.bar * 2.5, 27), fit = Math.max(1, Math.floor(Math.max(40, size.h) / rh) - 1), { rows, more } = rowsOf(desc, res.series, fit); // shortcut: row height estimated from the text size, not measured; test:dash-forms-ui checks every style
  const sw = Math.max(40, Math.min(120, Math.max(160, size.w) * 0.28)), fmt = desc.format || {}, u = res.unit ? ' ' + res.unit : '';
  return (
    <table className="dshb-tbl dfs-spt" data-form="sparktable" aria-label={head(desc) + tr('ws.wc.db_fa_rows', { n: rows.length })}>
      <thead><tr><th scope="col">{tr('ws.wc.db_f_item')}</th><th scope="col">{tr('ws.wc.db_f_trend')}</th><th scope="col" className="num">{tr('ws.wc.db_f_total')}</th><th scope="col" className="num">{tr('ws.wc.db_f_peak')}</th><th scope="col" className="num">{tr('ws.wc.db_f_last')}</th></tr></thead>
      <tbody>{rows.map((s, i) => { const v = vals(s), last = v[v.length - 1], rc = ruleColor(fmt, last, Math.min(...v), Math.max(...v)), l = lookOf(desc, s, i);
        return <tr key={s.name}><th scope="row"><button type="button" className="dshb-rowbtn" onClick={() => onMark({ label: s.name })}>{clip(s.name, 28)}</button></th>
          <td><Spark pts={s.pts} w={sw} h={Math.round(rh * 0.8)} color={l.color} mark label={s.name + ': ' + v.map(x => valOf(desc, x)).join(', ')} /></td>
          <td className="num">{valOf(desc, total(s))}{u}</td><td className="num">{valOf(desc, Math.max(...v))}</td>
          <td className="num" style={rc ? { color: rc, fontWeight: 600 } : undefined}>{valOf(desc, last)}</td></tr>; })}
        {more ? <tr><td colSpan={5} className="dshb-note">{tr('ws.wc.db_f_more', { n: more })}</td></tr> : null}</tbody>
    </table>);
}

/** HTML: KPI cards with the value at the data date (else the last), the change on the period before (▲ / ▼ and the sign), a sparkline and the status word */
export function Kpispark({ desc, res, size, fmtT, dataDay }) {
  const fs = fontsOf(size), n = Math.max(1, Math.min(res.series.length, Math.floor(Math.max(120, size.w) / (fs.bar * 11)))), th = desc.options.thresholds, unit = desc.options.units || res.unit || '';
  return (
    <div className="dshb-kstrip dfs-kspark" data-form="kpispark" style={{ '--n': n }}>
      {res.series.slice(0, n).map((s, i) => {
        const pts = s.pts.filter(p => p.v != null), k = dataDay != null && pts.some(p => p.t <= dataDay) ? pts.filter(p => p.t <= dataDay).length - 1 : pts.length - 1, v = pts[k] ? pts[k].v : null, d = k > 0 ? v - pts[k - 1].v : null;
        const r = v == null || !th ? null : ragOf(v, th), rc = ruleColor(desc.format, v), l = lookOf(desc, s, i);
        return <div key={s.name} className={'kp' + (r ? ' ' + TONE[r] : '')}>
          <span>{s.name}</span><b style={rc ? { color: rc } : undefined}>{valOf(desc, v)}{unit === '%' ? ' %' : unit ? ' ' + unit : ''}</b>
          {d != null ? <small className={d > 0 ? 'up' : d < 0 ? 'dn' : ''}>{d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ '}{valOf(desc, Math.abs(d))}</small> : null}
          <Spark pts={pts.slice(0, k + 1)} w={Math.max(60, Math.floor(Math.max(120, size.w) / n) - 24)} h={Math.round(fs.bar * 2.2)} color={l.color} mark label={s.name + ' trend: ' + pts.slice(0, k + 1).map(p => (fmtT ? fmtT(p.t) + ' ' : '') + valOf(desc, p.v)).join(', ')} />
          {r ? <em>{tr('ws.wc.db_rag_' + r)}</em> : null}</div>;
      })}
    </div>);
}
