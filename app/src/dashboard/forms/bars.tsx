import React from 'react';
import { tr } from '../../i18n/index.ts';
import { sortTop, ruleColor } from '../format.ts';
import { ragOf } from '../board.ts';
import { fontsOf, lookOf, valOf, yScale, YAxis, gutter, Svg, head, clip, textW } from './kit.tsx';
import type { FormComponentProps, FormFontSizes } from './kit.tsx';

// DFS-030 bar forms (canvas F12 / F13): tornado (diverging around zero, biggest swing on top), progress bars (0-100 % track), status chips,
// waterfall (steps with connectors, totals from zero) and bullet (actual bar, target tick, three bands). Rows follow Format sort / top N
// (sortTop); a row colour comes from the Format rules (ruleColor), then options.thresholds; every value is written next to its mark too.

const TONE: Record<string, string> = { green: 'ok', amber: 'warn', red: 'bad' };
/** labelled rows of the first series, sorted / cut per Format, then cut to what fits the height ("+ n more" row) */
function rowsOf(desc: Record<string, any>, s: Record<string, any>, fit: number, defSort?: Record<string, any>) {
  const fmt = desc.format || {}, base = s.pts.filter((p: any) => p.v != null).map((p: any) => ({ label: String(p.label ?? p.t), value: p.v as number, p }));
  const r: any[] = sortTop(base, fmt.sort || fmt.top ? fmt : defSort ? { sort: defSort } : {}, tr('ws.wc.db_f_other'));
  return r.length > fit ? { rows: r.slice(0, Math.max(1, fit - 1)), more: r.length - Math.max(1, fit - 1) } : { rows: r, more: 0 };
}
const More = ({ n, y, x }: { n: number; y: number; x: number; fs: FormFontSizes }) => (n ? <text className="tk" x={x} y={y}>{tr('ws.wc.db_f_more', { n })}</text> : null);

export function Tornado({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), rh = Math.max(fs.bar * 1.7, Math.min(fs.bar * 2.6, (h - 4) / Math.max(1, res.series[0].pts.length)));
  const fit = Math.max(1, Math.floor((h - 4) / rh)), abs = { by: 'value', dir: 'desc' };
  const sorted = { ...desc, format: { ...(desc.format || {}), sort: (desc.format && desc.format.sort) || abs } };
  const base = res.series[0].pts.filter((p: any) => p.v != null).map((p: any) => ({ label: String(p.label ?? p.t), value: Math.abs(p.v), v: p.v as number }));
  const all = sortTop(base, sorted.format, tr('ws.wc.db_f_other')).map((r: any) => ({ ...r, v: (r.other ? r.value : r.v) as number })), rows = all.slice(0, fit), more = all.length - rows.length;
  const lw = Math.min(w * 0.34, Math.max(...rows.map(r => textW(clip(r.label, 22), fs.bar))) + 8), vw = textW('+00.0', fs.bar) + 4;
  const mx = Math.max(1e-9, ...rows.map(r => Math.abs(r.v))), half = (w - lw - 2 * vw) / 2, mid = lw + vw + half, sc = half / mx;
  const pos = lookOf(desc, { name: tr('ws.wc.db_f_increase') }, 7).color, neg = lookOf(desc, { name: tr('ws.wc.db_f_decrease') }, 0).color;
  return (
    <Svg form="tornado" w={w} h={h} label={head(desc) + rows.map(r => r.label + ' ' + (r.v > 0 ? '+' : '') + valOf(desc, r.v)).join(', ')}>
      <line className="base" x1={mid} x2={mid} y1={0} y2={rows.length * rh} />
      {rows.map((r, i) => { const y = i * rh, bw = Math.abs(r.v) * sc, x = r.v >= 0 ? mid : mid - bw; return (
        <g key={i} className="dshb-hit" onClick={() => onMark({ label: r.label })}>
          <text className="lb" x={2} y={y + rh * 0.62}>{clip(r.label, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          <rect className="bar" x={x} y={y + rh * 0.18} width={Math.max(0.5, bw)} height={rh * 0.64} style={{ fill: ruleColor(desc.format, r.v, -mx, mx) || (r.v >= 0 ? pos : neg) }}><title>{`${r.label}: ${valOf(desc, r.v)}`}</title></rect>
          <text className="vl" x={r.v >= 0 ? mid + bw + 3 : mid - bw - 3} y={y + rh * 0.62} textAnchor={r.v >= 0 ? 'start' : 'end'}>{(r.v > 0 ? '+' : r.v < 0 ? '−' : '') + valOf(desc, Math.abs(r.v))}</text>
        </g>); })}
      <More n={more} x={2} y={Math.min(h - 3, rows.length * rh + fs.tick)} fs={fs} />
    </Svg>);
}

export function Progress({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), s = res.series[0], rh = Math.max(fs.bar * 1.9, Math.min(fs.bar * 2.6, h / Math.max(1, s.pts.length)));
  const { rows, more } = rowsOf(desc, s, Math.max(1, Math.floor(h / rh)));
  const lw = Math.min(w * 0.36, Math.max(...rows.map(r => textW(clip(r.label, 24), fs.bar))) + 8), vw = textW('100 %', fs.bar) + 6, tw = w - lw - vw, look = lookOf(desc, s, 0, 'column');
  const pct = (v: number) => Math.max(0, Math.min(100, v)), th = desc.options.thresholds;
  return (
    <Svg form="progress" w={w} h={h} label={head(desc) + rows.map(r => r.label + ' ' + valOf(desc, r.value) + ' %').join(', ')}>
      {rows.map((r, i) => { const y = i * rh, rag = th ? ragOf(r.value, th) : null; return (
        <g key={i} className="dshb-hit" onClick={() => onMark({ label: r.label })}>
          <text className="lb" x={2} y={y + rh * 0.6}>{clip(r.label, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          <rect className="track bar" x={lw} y={y + rh * 0.25} width={tw} height={rh * 0.5} />
          <rect className={'bar' + (rag ? ' rag-' + TONE[rag] : '')} x={lw} y={y + rh * 0.25} width={Math.max(0, (tw * pct(r.value)) / 100)} height={rh * 0.5} style={{ fill: ruleColor(desc.format, r.value, 0, 100) || look.color }}><title>{`${r.label}: ${valOf(desc, r.value)} %`}</title></rect>
          <text className="vl" x={w - 2} y={y + rh * 0.6} textAnchor="end">{valOf(desc, r.value)} %</text>
        </g>); })}
      <More n={more} x={2} y={Math.min(h - 3, rows.length * rh + fs.tick)} fs={fs} />
    </Svg>);
}

/** status chips: one chip per label with its count; tone from options.thresholds (named, not only coloured) */
export function Chips({ desc, res, size, onMark }: FormComponentProps) {
  const s = res.series[0], fs = fontsOf(size), th = desc.options.thresholds, fit = Math.max(1, Math.floor((Math.max(40, size.w) / (fs.bar * 9))) * Math.max(1, Math.floor(Math.max(30, size.h) / (fs.bar * 3))));
  const { rows, more } = rowsOf(desc, s, fit);
  return (
    <ul className="dfs-chips" data-form="chips" aria-label={head(desc) + rows.map(r => r.label + ' ' + valOf(desc, r.value)).join(', ')}>
      {rows.map((r, i) => { const rag = th ? ragOf(r.value, th) : null, rc = ruleColor(desc.format, r.value); return (
        <li key={i}><button type="button" className={'chip' + (rag ? ' ' + TONE[rag] : '')} style={rc ? { borderColor: rc } : { borderColor: lookOf(desc, { name: r.label }, i).color }} onClick={() => onMark({ label: r.label })}>
          <i aria-hidden="true" style={{ background: rc || lookOf(desc, { name: r.label }, i).color }} /><span>{r.label}</span><b>{valOf(desc, r.value)}</b>{rag ? <em>{tr('ws.wc.db_rag_' + rag)}</em> : null}</button></li>); })}
      {more ? <li className="more">{tr('ws.wc.db_f_more', { n: more })}</li> : null}
    </ul>);
}

/** waterfall: each point a step from the running total (up / down), a point with total: true (or the closing Total) drawn from zero */
export function Waterfall({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size), s = res.series[0];
  const pts: any[] = s.pts.filter((p: any) => p.v != null), steps: Array<{ label: string; a: number; b: number; total?: boolean; v?: number }> = []; let run = 0;
  for (const p of pts) { if (p.total) { steps.push({ label: String(p.label ?? p.t), a: 0, b: p.v, total: true }); run = p.v; } else { steps.push({ label: String(p.label ?? p.t), a: run, b: run + p.v, v: p.v }); run += p.v; } }
  if (!pts.length || !pts[pts.length - 1].total) steps.push({ label: tr('ws.wc.db_f_total'), a: 0, b: run, total: true });
  const T = fs.bar + 6, B = fs.tx + 8, lo = Math.min(...steps.map(x => Math.min(x.a, x.b))), hi = Math.max(...steps.map(x => Math.max(x.a, x.b)));
  // the steps are small next to the totals (BAC to EAC): the axis starts near the lowest step, as the canvas does (a total is cut, its value written)
  const stepLo = Math.min(...steps.filter(x => !x.total).map(x => Math.min(x.a, x.b))), near = steps.some(x => x.total) && stepLo > 0 && stepLo > 0.6 * hi;
  const sc = yScale(desc, near ? stepLo * 0.96 : Math.min(0, lo), hi * 1.02 || 1, T, h - B, 'y', { zero: !near }), L = gutter(sc, fs), bw = (w - L - 6) / steps.length, y = sc.y;
  const up = lookOf(desc, { name: tr('ws.wc.db_f_increase') }, 7).color, dn = lookOf(desc, { name: tr('ws.wc.db_f_decrease') }, 6).color, tot = lookOf(desc, s, 2).color;
  const every = Math.max(1, Math.ceil((steps.length * fs.tx * 4.5) / (w - L))), vEvery = Math.max(1, Math.ceil((steps.length * fs.bar * 3.6) / (w - L)));
  return (
    <Svg form="waterfall" w={w} h={h} label={head(desc) + steps.map(x => x.label + ' ' + (x.total ? valOf(desc, x.b) : ((x.v ?? 0) > 0 ? '+' : '') + valOf(desc, x.v))).join(', ')}>
      <YAxis sc={sc} L={L} R={6} w={w} fs={fs} />
      <line className="base" x1={L} x2={w - 6} y1={y(Math.max(sc.min, 0))} y2={y(Math.max(sc.min, 0))} />
      {near ? <text className="tk" x={L} y={fs.tick}>{tr('ws.wc.db_f_axis_from', { v: valOf(desc, sc.min) })}</text> : null}
      {steps.map((x, i) => { const xv = x.v ?? 0, top = y(Math.max(x.a, x.b)), hh = Math.max(0.5, y(Math.max(sc.min, Math.min(x.a, x.b))) - top), cx = L + i * bw, c = x.total ? tot : xv < 0 ? dn : up;
        return <g key={i} className="dshb-hit" onClick={() => onMark({ label: x.label })}>
          <rect className={'bar' + (x.total ? ' total' : '')} x={cx + bw * 0.14} y={Math.max(T, top)} width={Math.max(0.5, bw * 0.72)} height={hh} style={{ fill: ruleColor(desc.format, x.total ? x.b : xv, sc.min, sc.max) || c }}><title>{`${x.label}: ${x.total ? valOf(desc, x.b) : (xv > 0 ? '+' : '') + valOf(desc, xv)}`}</title></rect>
          {i < steps.length - 1 ? <line className="cross" x1={cx + bw * 0.86} x2={cx + bw * 1.14} y1={y(x.b)} y2={y(x.b)} /> : null}
          {i % vEvery === 0 || x.total ? <text className="dl" x={cx + bw / 2} y={Math.max(fs.bar, top - 3)} textAnchor="middle">{x.total ? valOf(desc, x.b) : (xv > 0 ? '+' : xv < 0 ? '−' : '') + valOf(desc, Math.abs(xv))}</text> : null}
          {i % every === 0 || i === steps.length - 1 ? <text className="tx" x={cx + bw / 2} y={h - 4} textAnchor="middle">{clip(x.label, Math.max(3, Math.floor((bw * every) / (fs.tx * 0.6))))}</text> : null}
        </g>; })}
    </Svg>);
}

/** bullet: per label the actual (series 1) as a bar, the target (series 2, or Target / Planned by name) as a tick, three bands under it
 *  (below 80 % of the target, to the target, above); the bar turns to the danger colour behind the target and says "a / t" */
export function Bullet({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size);
  const act = res.series.find((s: any) => /actual/i.test(s.name)) || res.series[0], tgt = res.series.find((s: any) => s !== act && /target|plan/i.test(s.name)) || res.series.find((s: any) => s !== act);
  const tOf = new Map<string, number>(tgt ? tgt.pts.map((p: any) => [String(p.label ?? p.t), p.v as number]) : []), rh = Math.max(fs.bar * 2, Math.min(fs.bar * 2.8, (h - fs.tick - 4) / Math.max(1, act.pts.length)));
  const { rows, more } = rowsOf(desc, act, Math.max(1, Math.floor((h - fs.tick - 4) / rh)));
  const mx = Math.max(100, ...rows.map(r => Math.max(r.value, tOf.get(r.label) || 0))), lw = Math.min(w * 0.34, Math.max(...rows.map(r => textW(clip(r.label, 22), fs.bar))) + 8), vw = textW('100/100', fs.bar) + 6;
  const sc = (w - lw - vw) / mx, T = fs.tick + 4, good = lookOf(desc, act, 0, 'column').color;
  return (
    <Svg form="bullet" w={w} h={h} label={head(desc) + rows.map(r => { const tv = tOf.get(r.label); return tv != null ? tr(r.value < tv ? 'ws.wc.db_fa_behind' : 'ws.wc.db_fa_of_target', { l: r.label, v: valOf(desc, r.value), t: valOf(desc, tv) }) : r.label + ' ' + valOf(desc, r.value); }).join(', ')}>
      {[0, 0.5, 1].map(k => <text key={k} className="tk" x={lw + k * mx * sc} y={fs.tick} textAnchor={k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}>{valOf(desc, k * mx)}</text>)}
      {rows.map((r, i) => { const y = T + i * rh, t = tOf.get(r.label), bands = t != null ? [Math.min(mx, t * 1.2), t, t * 0.8] : [mx, mx * 0.75, mx * 0.5], behind = t != null && r.value < t;
        return <g key={i} className="dshb-hit" onClick={() => onMark({ label: r.label })}>
          <text className="lb" x={2} y={y + rh * 0.6}>{clip(r.label, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          {bands.map((b, k) => <rect key={k} className={'bb b' + k} x={lw} y={y + rh * 0.12} width={Math.max(0, b * sc)} height={rh * 0.76} />)}
          <rect className={'bar' + (behind ? ' behind' : '')} x={lw} y={y + rh * 0.36} width={Math.max(0.5, r.value * sc)} height={rh * 0.28} style={{ fill: ruleColor(desc.format, r.value, 0, mx) || (behind ? 'var(--danger)' : good) }}><title>{`${r.label}: ${valOf(desc, r.value)}${t != null ? ' / ' + valOf(desc, t) : ''}`}</title></rect>
          {t != null ? <line className="tgt" x1={lw + t * sc} x2={lw + t * sc} y1={y + rh * 0.16} y2={y + rh * 0.84} /> : null}
          <text className={'vl' + (behind ? ' bad' : '')} x={w - 2} y={y + rh * 0.6} textAnchor="end">{valOf(desc, r.value)}{t != null ? '/' + valOf(desc, t) : ''}</text>
        </g>; })}
      <More n={more} x={2} y={Math.min(h - 3, T + rows.length * rh + fs.tick)} fs={fs} />
    </Svg>);
}

const key = (f: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
/** AD-61 stage bar: one horizontal bar per stage (register order, not a funnel), the count and the items older than 14 d beside it */
export function Stagebar({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), s = res.series[0], rh = Math.max(fs.bar * 1.9, Math.min(fs.bar * 2.6, h / Math.max(1, s.pts.length)));
  const rows: any[] = s.pts.slice(0, Math.max(1, Math.floor(h / rh))), more = s.pts.length - rows.length, mx = Math.max(1, ...rows.map(r => r.v));
  const txt = (r: any) => valOf(desc, r.v) + (r.over ? ' · ' + tr('ws.wc.db_f_over_age', { n: r.over, d: 14 }) : '');
  const lw = Math.min(w * 0.34, Math.max(...rows.map(r => textW(clip(r.label, 22), fs.bar))) + 8), vw = Math.min(w * 0.4, Math.max(...rows.map(r => textW(txt(r), fs.bar))) + 6), tw = Math.max(10, w - lw - vw), look = lookOf(desc, s, 0, 'column');
  return (
    <Svg form="stagebar" w={w} h={h} label={head(desc) + rows.map(r => r.label + ' ' + txt(r)).join(', ')}>
      {rows.map((r, i) => { const y = i * rh, bw = (tw * r.v) / mx, mark = () => onMark({ label: r.label }); return (
        <g key={i} className="dshb-hit" tabIndex={0} role="button" aria-label={r.label + ' ' + txt(r)} onClick={mark} onKeyDown={key(mark)}>
          <text className="lb" x={2} y={y + rh * 0.6}>{clip(r.label, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          <rect className="bar" x={lw} y={y + rh * 0.22} width={Math.max(0.5, bw)} height={rh * 0.56} style={{ fill: ruleColor(desc.format, r.v, 0, mx) || look.color }}><title>{r.label + ': ' + txt(r)}</title></rect>
          <text className={'vl' + (r.over ? ' bad' : '')} x={w - 2} y={y + rh * 0.6} textAnchor="end">{clip(txt(r), Math.max(4, Math.floor(vw / (fs.bar * 0.6))))}</text>
        </g>); })}
      <More n={more} x={2} y={Math.min(h - 3, rows.length * rh + fs.tick)} fs={fs} />
    </Svg>);
}

/** AD-62 status strip cell: a table row per WBS with a percent-stacked bar (done / in progress / not started) and the done share */
export function Statusstrip({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), [dn, ip, ns] = res.series, T = fs.tick + 6;
  const rh = Math.max(fs.bar * 1.9, Math.min(fs.bar * 2.4, (h - T) / Math.max(1, dn.pts.length))), rows: any[] = dn.pts.slice(0, Math.max(1, Math.floor((h - T - fs.tick) / rh))), more = dn.pts.length - rows.length;
  const lw = Math.min(w * 0.36, Math.max(textW(tr('ws.wc.db_f_ss_wbs'), fs.bar), ...rows.map(r => textW(clip(r.label, 24), fs.bar))) + 8), vw = textW('100 %', fs.bar) + 6, tw = Math.max(10, w - lw - vw);
  const col = [lookOf(desc, dn, 0, 'column').color, lookOf(desc, ip, 1, 'column').color];
  const nameOf = (r: any, i: number) => tr('ws.wc.db_f_ss_row', { l: r.label, d: valOf(desc, r.v), p: valOf(desc, ip.pts[i].v), n: valOf(desc, ns.pts[i].v) });
  return (
    <Svg form="statusstrip" w={w} h={h} label={head(desc) + rows.map(nameOf).join('; ')}>
      <text className="tk" x={2} y={fs.tick}>{tr('ws.wc.db_f_ss_wbs')}</text><text className="tk" x={lw} y={fs.tick}>{tr('ws.wc.db_f_ss_status')}</text><text className="tk" x={w - 2} y={fs.tick} textAnchor="end">{tr('ws.wc.db_f_ss_done')}</text>
      {rows.map((r, i) => { const y = T + i * rh, sh = [r.v, ip.pts[i].v, ns.pts[i].v] as number[], name = nameOf(r, i), mark = () => onMark({ label: r.label }); let x = lw;
        return <g key={i} className="dshb-hit" tabIndex={0} role="button" aria-label={name} onClick={mark} onKeyDown={key(mark)}>
          <text className="lb" x={2} y={y + rh * 0.6}>{clip(r.label, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          {sh.map((v, k) => { const bw = (tw * v) / 100, el = <rect key={k} className={k === 2 ? 'bar track' : 'bar'} data-share={v} x={x} y={y + rh * 0.25} width={Math.max(0, bw)} height={rh * 0.5} style={k === 2 ? undefined : { fill: col[k] }}><title>{name}</title></rect>; x += bw; return el; })}
          <text className="vl" x={w - 2} y={y + rh * 0.6} textAnchor="end">{valOf(desc, sh[0])} %</text>
        </g>; })}
      <More n={more} x={2} y={Math.min(h - 3, T + rows.length * rh + fs.tick)} fs={fs} />
    </Svg>);
}
