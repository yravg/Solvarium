import React from 'react';
import { tr } from '../../i18n/index.ts';
import { sortTop, ruleColor } from '../format.ts';
import { ragOf } from '../board.ts';
import { fontsOf, lookOf, valOf, Svg, head, pathOf, clip, textW, xBands, XLabels } from './kit.tsx';
import type { FormComponentProps } from './kit.tsx';
import './dense-detail.css';

// DFS-031 dense forms (canvas F13): heatmap (one row per series x one column per period; Format scale3 / rules colour a cell, else a diverging
// accent / danger mix; the value is written in the cell when it fits; a missing value is a blank cell, not zero), small multiples (one mini
// column chart per series on one shared y scale, each with its own cap line s.cap), sparkline table (a row per series: sparkline, total,
// peak, last) and KPI cards with a trend sparkline (value at the data date, change on the previous period, status in words).
// Rows follow Format sort / top N on their total; whatever does not fit the tile is counted in a "+ n more" line.

const TONE: Record<string, string> = { green: 'ok', amber: 'warn', red: 'bad' };
const vals = (s: Record<string, any>): number[] => s.pts.map((p: any) => p.v).filter((v: any): v is number => v != null);
const total = (s: Record<string, any>): number => vals(s).reduce((a, v) => a + v, 0);
function rowsOf(desc: Record<string, any>, series: Array<Record<string, any>>, fit: number, withNote = Math.max(1, fit - 1)) {
  const fmt = desc.format || {}, r: Array<Record<string, any>> = sortTop(series.map(s => ({ label: s.name, value: total(s), s })), fmt).filter((x: any) => !x.other).map((x: any) => x.s);
  return r.length > fit ? { rows: r.slice(0, withNote), more: r.length - withNote } : { rows: r, more: 0 };
}

export function Heatmap({ desc, res, size, fmtT, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), fmt = desc.format || {};
  const ch = Math.max(fs.bar * 1.6, Math.min(fs.bar * 2.4, (h - fs.tx - 6) / Math.max(1, res.series.length))), { rows, more } = rowsOf(desc, res.series, Math.max(1, Math.floor((h - fs.tx - 6) / ch)));
  const lw = Math.min(w * 0.36, Math.max(...rows.map(s => textW(clip(s.name, 26), fs.bar))) + 8), xb = xBands(rows, lw, w - 2), all = rows.flatMap(vals), lo = Math.min(...all), hi = Math.max(...all);
  const fill = (v: number): [string, boolean] => { const rc = ruleColor(fmt, v, lo, hi); if (rc) return [rc, false]; const k = v < 0 ? Math.min(1, v / (lo || -1)) : Math.min(1, v / (hi || 1)), p = Math.round(12 + 70 * k);
    return [`color-mix(in srgb, ${v < 0 ? 'var(--danger)' : 'var(--c1)'} ${p}%, var(--surface))`, p > 52]; };
  const wide = xb.pw >= textW('-00', fs.bar) + 2;
  return (
    <Svg form="heatmap" w={w} h={h} label={head(desc) + tr('ws.wc.db_fa_heat', { r: rows.length, c: xb.n, lo: valOf(desc, lo), hi: valOf(desc, hi) }) + '; ' + rows.map(s => tr('ws.wc.db_fa_last', { s: s.name, v: valOf(desc, vals(s).pop()) })).join(', ') + (more ? '; ' + tr('ws.wc.db_f_more', { n: more }) : '')}>
      {rows.map((s, i) => { const y = i * ch, m = new Map<number, number | null>(s.pts.map((p: any) => [p.t as number, p.v as number | null]));
        return <g key={i}><text className="lb" x={2} y={y + ch * 0.64}>{clip(s.name, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          {xb.ts.map(t => { const v = m.get(t), x = xb.x(t) - xb.pw / 2; if (v == null) return <rect key={t} className="cell none" x={x + 0.5} y={y + 0.5} width={Math.max(0.5, xb.pw - 1)} height={ch - 1}><title>{`${s.name} · ${fmtT ? fmtT(t) : t}: ${tr('ws.wc.db_f_nodata')}`}</title></rect>;
            const [c, dark] = fill(v);
            return <g key={t} className="dshb-hit" onClick={() => onMark({ label: s.name, t0: t, t1: t + 1 })}><rect className="cell" x={x + 0.5} y={y + 0.5} width={Math.max(0.5, xb.pw - 1)} height={ch - 1} style={{ fill: c }}><title>{`${s.name} · ${fmtT ? fmtT(t) : t}: ${valOf(desc, v)}${res.unit ? ' ' + res.unit : ''}`}</title></rect>
              {wide ? <text className={'cv' + (dark ? ' on' : '')} x={x + xb.pw / 2} y={y + ch * 0.64} textAnchor="middle">{valOf(desc, v)}</text> : null}</g>; })}</g>; })}
      <XLabels xb={xb} h={rows.length * ch + fs.tx + 4} fs={fs} fmtT={fmtT} />
      {more ? <text className="tk" x={2} y={Math.min(h - 2, rows.length * ch + fs.tx * 2 + 6)}>{tr('ws.wc.db_f_more', { n: more })}</text> : null}
    </Svg>);
}

export function Smallmultiples({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), cap = res.series.find((s: any) => s.dash), ser: Array<Record<string, any>> = res.series.filter((s: any) => s !== cap);
  const cols = Math.max(1, Math.min(ser.length, Math.round(Math.sqrt((ser.length * w) / Math.max(1, h * 1.6))))), maxRows = Math.max(1, Math.floor(h / (fs.bar * 3.4)));
  const { rows, more } = rowsOf(desc, ser, cols * maxRows), nr = Math.ceil(rows.length / cols), cw = w / cols, chh = (h - (more ? fs.tick + 2 : 0)) / Math.max(1, nr);
  const capOf = (s: Record<string, any>): number | null => (s.cap != null ? s.cap : cap ? Math.max(...vals(cap)) : null), mx = Math.max(1e-9, ...rows.flatMap(s => [...vals(s), capOf(s) || 0]));
  return (
    <Svg form="smallmultiples" w={w} h={h} label={head(desc) + rows.map(s => tr(capOf(s) != null ? 'ws.wc.db_fa_peak_cap' : 'ws.wc.db_fa_peak', { s: s.name, v: valOf(desc, Math.max(...vals(s))), c: valOf(desc, capOf(s)) })).join('; ') + (more ? '; ' + tr('ws.wc.db_f_more', { n: more }) : '')}>
      {rows.map((s, i) => { const x0 = (i % cols) * cw, y0 = Math.floor(i / cols) * chh, top = y0 + fs.bar + 4, bot = y0 + chh - 4, n = Math.max(1, s.pts.length), bw = (cw - 8) / n, c = capOf(s), l = lookOf(desc, s as { name: string }, i, 'column'), y = (v: number) => bot - ((bot - top) * v) / mx;
        const peak = Math.max(...vals(s));
        return <g key={i} className="dshb-hit" onClick={() => onMark({ label: s.name })}>
          <text className="lb" x={x0 + 2} y={y0 + fs.bar}>{clip(s.name, Math.floor((cw - textW(' 000', fs.bar) - 6) / (fs.bar * 0.6)))}</text>
          <text className={'vl' + (c != null && peak > c ? ' bad' : '')} x={x0 + cw - 4} y={y0 + fs.bar} textAnchor="end">{valOf(desc, peak)}</text>
          <line className="base" x1={x0 + 2} x2={x0 + cw - 6} y1={bot} y2={bot} />
          {s.pts.map((p: any, k: number) => { if (!p.v) return null; const over = c != null && p.v > c, bx = x0 + 2 + k * bw;
            return <g key={k}><rect className="bar" x={bx + bw * 0.12} y={y(over ? c! : p.v)} width={Math.max(0.5, bw * 0.76)} height={Math.max(0.5, bot - y(over ? c! : p.v))} style={{ fill: l.color }} />
              {over ? <rect className="bar over" x={bx + bw * 0.12} y={y(p.v)} width={Math.max(0.5, bw * 0.76)} height={Math.max(0.5, y(c!) - y(p.v))} /> : null}</g>; })}
          {c != null ? <line className="ref" x1={x0 + 2} x2={x0 + cw - 6} y1={y(c)} y2={y(c)} /> : null}
          <title>{`${s.name}: peak ${valOf(desc, peak)}${c != null ? ', cap ' + valOf(desc, c) : ''}`}</title></g>; })}
      {more ? <text className="tk" x={2} y={h - 2}>{tr('ws.wc.db_f_more', { n: more })}</text> : null}
    </Svg>);
}

function Trend({ pts, w, h, look, label }: { pts: Array<{ v?: number | null }>; w: number; h: number; look: Record<string, any>; label: string }) {
  const values = pts.map(p => p.v).filter((v): v is number => v != null), lo = Math.min(...values), hi = Math.max(...values);
  const points: Array<[number, number]> = pts.flatMap(({ v }, i) => v == null ? [] : [[
    pts.length === 1 ? w / 2 : 6 + (w - 12) * i / (pts.length - 1),
    lo === hi ? h / 2 : h - 5 - (h - 10) * (v - lo) / (hi - lo),
  ] as [number, number]]);
  const first = points[0], last = points.at(-1), line = pathOf(points);
  return <svg className="dshb-ch dfs spark dfs-trend" width={w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ color: look.color }}>
    <title>{label}</title>
    {points.length > 1 && last && first ? <>
      <path style={{ fill: "currentColor" }} opacity=".09" d={`${line}L${last[0]} ${h - 1}H${first[0]}Z`} />
      <path className="ln" d={line} vectorEffect="non-scaling-stroke" style={{ stroke: "currentColor", strokeWidth: look.width }} />
      {look.markers ? points.slice(0, -1).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2} style={{ fill: "currentColor" }} />) : null}
    </> : null}
    {last ? <circle className="mk" cx={last[0]} cy={last[1]} r={3.5} style={{ fill: "currentColor" }} /> : null}
  </svg>;
}

export function Sparktable({ print, desc, res, size, onMark }: FormComponentProps) {
  const fs = fontsOf(size), compact = size.w < 340, rh = Math.ceil(Math.max(fs.bar * 2.5, 27)), row = compact ? rh + 21 : rh;
  const fit = Math.max(1, Math.floor((size.h - row - 1) / row));
  const withNote = Math.max(1, Math.floor((size.h - row - rh - 1) / row));
  const { rows, more } = rowsOf(desc, res.series, print ? res.series.length : fit, withNote);
  const headers = [tr('ws.wc.db_f_item'), tr('ws.wc.db_f_trend'), tr('ws.wc.db_f_total'), tr('ws.wc.db_f_peak'), tr('ws.wc.db_f_last')];
  const sw = Math.max(24, Math.round(size.w * (compact ? .4 : .24))), fmt = desc.format || {}, u = res.unit ? ' ' + res.unit : '';
  return (
    <table className={'dshb-tbl dfs-spt' + (compact ? ' dfs-stacked' : '')} data-form="sparktable" aria-label={head(desc) + tr('ws.wc.db_fa_rows', { n: rows.length })} style={{ '--dense-row': `${rh}px` } as React.CSSProperties}>
      <thead><tr>{headers.map((text, i) => <th key={i} title={text} scope="col" className={i >= 2 ? 'num' : undefined}>{text}</th>)}</tr></thead>
      <tbody>{rows.map((s, i) => {
        const v = vals(s), last = v.at(-1), rc = ruleColor(fmt, last, Math.min(...v), Math.max(...v)), l = lookOf(desc, s as { name: string }, i);
        const label = v.length ? s.name + ': ' + v.map(x => valOf(desc, x)).join(', ') : tr('ws.wc.db_fa_novalues', { s: s.name });
        return <tr key={s.name}>
          <th scope="row"><button type="button" className="dshb-rowbtn" title={s.name} onClick={() => onMark({ label: s.name })}>{s.name}</button></th>
          <td><Trend pts={s.pts} w={sw} h={rh - 4} look={l} label={label} /></td>
          {[valOf(desc, total(s)) + u, v.length ? valOf(desc, Math.max(...v)) : '−', v.length ? valOf(desc, last) : '−'].map((text, j) =>
            <td key={j} className="num" title={text} style={j === 2 && rc ? { color: rc } : undefined}>{text}</td>)}
        </tr>;
      })}
        {more ? <tr><td colSpan={5} className="dshb-note">{tr('ws.wc.db_f_more', { n: more })}</td></tr> : null}</tbody>
    </table>);
}

export function Kpispark({ desc, res, size, fmtT, dataDay }: FormComponentProps) {
  const fs = fontsOf(size), n = Math.max(1, Math.min(res.series.length, Math.floor(Math.max(120, size.w) / (fs.bar * 11)))), th = desc.options.thresholds, unit = desc.options.units || res.unit || '';
  const h = Math.round(Math.max(20, Math.min(62, size.h * .32, size.h - 104)));
  return (
    <div className={'dshb-kstrip dfs-kspark' + (size.h < 125 ? ' dfs-short' : '')} data-form="kpispark" style={{ '--n': n } as React.CSSProperties}>
      {res.series.slice(0, n).map((s: any, i: number) => {
        const pts: any[] = s.pts.filter((p: any) => p.v != null), past = dataDay == null ? pts : pts.filter((p: any) => p.t <= dataDay), trend = past.length ? past : pts;
        const v: number | null = trend.at(-1)?.v ?? null, prev = trend.at(-2), d = v != null && trend.length > 1 && prev != null ? v - prev.v : null;
        const r = v == null || !th ? null : ragOf(v, th), rc = ruleColor(desc.format, v), l = lookOf(desc, s, i);
        const value = valOf(desc, v) + (unit ? ' ' + unit : ''), label = `${s.name} ${tr('ws.wc.db_f_trend')}: ` + trend.map((p: any) => (fmtT ? fmtT(p.t) + ' ' : '') + valOf(desc, p.v)).join(', ');
        return <div key={s.name} className={'kp' + (r ? ' ' + TONE[r] : '')}>
          <span title={s.name}>{s.name}</span>
          <b title={value} style={{ '--nch': value.length, color: rc || undefined } as React.CSSProperties}>{value}</b>
          <div className="dfs-change">
            {d != null ? <small className={d > 0 ? 'up' : d < 0 ? 'dn' : ''}>{d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ '}{valOf(desc, Math.abs(d))}</small> : null}
            {r ? <em>{tr('ws.wc.db_rag_' + r)}</em> : null}
          </div>
          <Trend pts={trend} w={Math.max(60, Math.floor(size.w / n) - 24)} h={h} look={l} label={label} />
        </div>;
      })}
    </div>);
}
