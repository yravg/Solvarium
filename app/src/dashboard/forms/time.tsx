import React from 'react';
import Inspection from '../Inspection.tsx';
import { tr } from '../../i18n/index.ts';
import { ruleColor } from '../format.ts';
import { fontsOf, lookOf, valOf, yScale, YAxis, gutter, legend, Svg, summary, head, xBands, XLabels, ddX, pathOf, stepPath, clip, textW } from './kit.tsx';
import type { FormComponentProps, LegendItem } from './kit.tsx';

// DFS-030, the time-axis family (canvas F11 / F12): S-curve (planned / actual / forecast split at the data date), flow above and below zero,
// availability vs demand (over-cap part stacked, step availability), probability trend (0-100 %, required line), trigger (the crossing marked).
// One plot frame (Plot) draws columns (stacked by stack key, positive up, negative down), lines / areas / steps, reference lines and zones;
// each form only says what its series are. Every series honours the Format block (kit.jsx lookOf: colour, type, width, markers, labels).

const vmap = (s: Record<string, any>): Map<number, number> => new Map(s.pts.filter((p: any) => p.v != null).map((p: any) => [p.t as number, p.v as number]));

interface PlotCol {
  name: string;
  vals: Map<number, number>;
  color: string;
  stack: string;
}

interface PlotLine {
  name: string;
  vals: Map<number, number>;
  color: string;
  type: string;
  width?: number;
  markers?: boolean;
  labels?: boolean;
  dash?: string;
  endLabel?: boolean;
}

interface PlotRef {
  v: number;
  label: string;
  cls?: string;
}

interface PlotProps extends FormComponentProps {
  form: string;
  cols?: PlotCol[];
  lines?: PlotLine[];
  refs?: PlotRef[];
  zone?: { above?: number; below?: number; cls?: string };
  fixed?: Record<string, any>;
  yUnit?: string;
  label?: string;
  extra?: ((ctx: Record<string, any>) => React.ReactNode) | null;
  labelled?: boolean;
}

function Plot({ form, desc, res, size, fmtT, dataDay, onMark, cols = [], lines = [], refs = [], zone, fixed, yUnit = '', label, extra, labelled }: PlotProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size), fmt = desc.format || {};
  const items: LegendItem[] = [...cols.map(c => ({ name: c.name, color: c.color, kind: 'col' as const })), ...lines.map(l => ({ name: l.name, color: l.color, kind: (l.dash ? 'dash' : l.type === 'area' ? 'band' : 'line') as LegendItem['kind'] }))];
  const lg = legend(desc, items, w, h, fs);
  const xb0 = xBands(res.series, 0, 1);
  let hi = -Infinity, lo = Infinity;
  for (const t of xb0.ts) { const sum: Record<string, number> = {}; for (const c of cols) { const v = c.vals.get(t) || 0, k = c.stack + (v < 0 ? '-' : '+'); sum[k] = (sum[k] || 0) + v; } for (const v of Object.values(sum)) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }
  for (const l of lines) for (const v of l.vals.values()) { hi = Math.max(hi, v); lo = Math.min(lo, v); }
  for (const r of refs) { hi = Math.max(hi, r.v); lo = Math.min(lo, r.v); }
  if (!Number.isFinite(hi)) { hi = 1; lo = 0; }
  const T = lg.top + fs.tick * 0.8 + 2, B = lg.bottom + fs.tx + 8;
  const sc0 = yScale({ ...desc, format: fixed ? { ...fmt, axes: { ...(fmt.axes || {}), y: { ...fixed, ...((fmt.axes || {}).y || {}) } } } : fmt }, Math.min(0, lo), hi * 1.04 || 1, T, h - B);
  const L = gutter(sc0, fs, yUnit), R = lg.right + 8 + (lines.some(l => l.endLabel) ? Math.min(60, fs.bar * 4) : 0);
  const sc = sc0, xb = xBands(res.series, L, w - R), y = sc.y, half = (xb.pw * 0.72) / 2, dd = ddX(xb, dataDay);
  const lab = labelled ? (t: number) => xb.lab.get(t) : fmtT || ((t: number) => t);
  const tip = (t: number, name: string, v: number) => lab(t) + ' · ' + name + ': ' + valOf(desc, v);
  const colRects: React.ReactNode[] = [], endpoints = new Map<any, Map<number, { y: number; color: string }>>(cols.map(c => [c, new Map()])); for (const t of xb.ts) { const base: Record<string, number> = {}; for (const c of cols) { const v = c.vals.get(t); if (!v) continue; const k = c.stack + (v < 0 ? '-' : '+'), b0 = base[k] || 0, b1 = b0 + v; base[k] = b1;
    const rc = ruleColor(fmt, v, sc.min, sc.max); endpoints.get(c)!.set(t, { y: y(b1), color: rc || c.color }); colRects.push(<rect key={c.name + t} className="bar" x={xb.x(t) - half} y={Math.min(y(b0), y(b1))} width={Math.max(0.5, half * 2 - 1)} height={Math.max(0.5, Math.abs(y(b1) - y(b0)))} style={{ fill: rc || c.color }}><title>{tip(t, c.name, v)}</title></rect>); } }
  const dateLabel = tr('ws.wc.db_data_date_line'), before = dd != null && dd + dateLabel.length * fs.tx * .65 + 6 > w - lg.right;
  const inspect = (k: number) => {
    const t = xb.ts[k];
    return { label: String(lab(t)), rows: [...cols, ...lines].map(s => {
      const v = s.vals.get(t);
      return { name: s.name, text: v == null ? '−' : valOf(desc, v) + yUnit, color: s.color, y: v == null ? null : y(v), ...endpoints.get(s)?.get(t) };
    }) };
  };
  const activate = (k: number, e: any) => {
    const t = xb.ts[k];
    if (t != null) onMark(labelled ? { label: xb.lab.get(t) } : { t0: t, t1: xb.ts[k + 1] ?? t + (xb.ts[1] - xb.ts[0] || 1) }, e);
  };
  return (
    <Inspection form={form} w={w} h={h} summary={label || summary(desc, res.series)} title={desc.title || form}
      L={L} T={T} B={B} pw={xb.pw} n={xb.ts.length} inspect={inspect} activate={activate}>
      {zone ? <rect className={'zone ' + (zone.cls || '')} x={L} width={w - R - L} y={zone.above != null ? T : y(Math.min(0, zone.below ?? 0))} height={Math.max(0, zone.above != null ? y(zone.above) - T : h - B - y(Math.min(0, zone.below ?? 0)))} /> : null}
      <YAxis sc={sc} L={L} R={R} w={w} fs={fs} unit={yUnit} />
      <line className="base" x1={L} x2={w - R} y1={y(Math.max(sc.min, 0))} y2={y(Math.max(sc.min, 0))} />
      <XLabels xb={xb} h={h - lg.bottom} fs={fs} fmtT={fmtT} labelled={labelled} />
      {colRects}
      {lines.map((l, i) => { const tsL = xb.ts.filter(t => l.vals.has(t)); const P: Array<[number, number]> = tsL.map(t => [xb.x(t), y(l.vals.get(t)!)]); if (!P.length) return null;
        const d = l.type === 'step' ? stepPath(P, xb.pw / 2) : pathOf(P);
        return <g key={'l' + i}>
          {l.type === 'area' ? <path className="area" d={d + 'L' + P[P.length - 1][0].toFixed(1) + ' ' + y(Math.max(sc.min, 0)).toFixed(1) + 'L' + P[0][0].toFixed(1) + ' ' + y(Math.max(sc.min, 0)).toFixed(1) + 'Z'} style={{ fill: l.color }} /> : null}
          <path className="ln" d={d} style={{ stroke: l.color, strokeWidth: l.width ? 'calc(var(--lw) * ' + l.width / 2 + ')' : undefined }} strokeDasharray={l.dash || undefined} />
          {l.markers ? P.map((p, k) => <circle key={k} className="mk" cx={p[0]} cy={p[1]} r={Math.max(2.5, fs.tick * 0.28)} style={{ fill: l.color }} />) : null}
          {l.labels ? P.map((p, k) => (k % Math.max(1, Math.ceil(P.length / 8)) === 0 || k === P.length - 1 ? <text key={'v' + k} className="dl" x={p[0]} y={p[1] - 5} textAnchor="middle">{valOf(desc, l.vals.get(tsL[k]))}</text> : null)) : null}
          {l.endLabel ? <text className="dl" x={P[P.length - 1][0] + 4} y={P[P.length - 1][1] + fs.bar * 0.35}>{clip(valOf(desc, l.vals.get(tsL[tsL.length - 1])), 7)}</text> : null}
        </g>; })}
      {refs.map((r, i) => <g key={'r' + i}><line className={'ref ' + (r.cls || '')} x1={L} x2={w - R} y1={y(r.v)} y2={y(r.v)} />
        <text className={'dl ' + (r.cls || '')} x={L + 4} y={y(r.v) - 4}>{clip(r.label, Math.floor((w - L - R) / (fs.bar * 0.6)))}</text></g>)}
      {dd != null ? <g><line className="dd" x1={dd} x2={dd} y1={T} y2={h - B} /><text className="ddt" textAnchor={before ? 'end' : 'start'} x={dd + (before ? -5 : 5)} y={T + fs.tx}>{dateLabel}</text></g> : null}
      {extra ? extra({ xb, y, fs, L, R, T, B, w, h }) : null}
      {lg.el}
    </Inspection>);
}

const asLine = (desc: Record<string, any>, s: Record<string, any>, i: number, extra: Partial<PlotLine> = {}): PlotLine => { const l = lookOf(desc, s as { name: string }, i, 'line'); return { name: s.name, vals: vmap(s), color: l.color, type: l.type === 'column' ? 'line' : l.type, width: l.width, markers: l.markers, labels: l.labels, dash: s.dash, ...extra }; };
const asCol = (desc: Record<string, any>, s: Record<string, any>, i: number, stack = 'a', sign = 1): PlotCol => { const l = lookOf(desc, s as { name: string }, i, 'column'); return { name: s.name, vals: new Map([...vmap(s)].map(([t, v]) => [t, sign * v])), color: l.color, stack }; };
const typeOf = (desc: Record<string, any>, s: Record<string, any>, i: number, fb: string): string => lookOf(desc, s as { name: string }, i, fb).type;

/** S-curve: every series a cumulative line with its end value; Actual stops at the data date, Forecast is dashed (from the data date on) */
export function Scurve(p: FormComponentProps) {
  const { desc, res } = p;
  const pairs: Array<[any, number]> = res.series.map((s: any, i: number) => [s, i]);
  const lines = res.series.map((s: any, i: number) => asLine(desc, s, i, { endLabel: true, dash: s.dash || (/forecast|projected/i.test(s.name) ? '5 4' : undefined) }));
  return <Plot {...p} form="scurve" lines={lines.filter((l: PlotLine) => l.type !== 'column')} cols={pairs.filter(([s, i]) => typeOf(desc, s, i, 'line') === 'column').map(([s, i]) => asCol(desc, s, i))} />;
}
/** flow: inflows above zero, outflows (expense, OUT) below, balances and cumulative series as a line; the area below zero is shaded */
export function Flow(p: FormComponentProps) {
  const { desc, res } = p, out = (s: any) => /expense|\bout\b|outflow|disburse/i.test(s.name) && s.pts.every((q: any) => q.v == null || q.v >= 0);
  const line = (s: any, i: number) => typeOf(desc, s, i, /balance|cumulative|net/i.test(s.name) || s.dash ? 'line' : 'column') !== 'column';
  const pairs: Array<[any, number]> = res.series.map((s: any, i: number) => [s, i]);
  return <Plot {...p} form="flow" zone={{ below: 0, cls: 'neg' }} cols={pairs.filter(([s, i]) => !line(s, i)).map(([s, i]) => asCol(desc, s, i, 'a', out(s) ? -1 : 1))}
    lines={pairs.filter(([s, i]) => line(s, i)).map(([s, i]) => asLine(desc, s, i))}
    label={summary(desc, res.series) + (res.series.some(out) ? '; ' + tr('ws.wc.db_fa_below', { s: res.series.filter(out).map((s: any) => s.name).join(', ') }) : '')} />;
}
/** availability vs demand: the demand (every solid series, summed) up to the capacity, the part above it stacked in the danger colour; capacity a step line */
export function Availability(p: FormComponentProps) {
  const { desc, res } = p, cap: any[] = res.series.filter((s: any) => s.dash || /capacity|available|availability/i.test(s.name)), dem: any[] = res.series.filter((s: any) => !cap.includes(s));
  const capV = cap.length ? vmap(cap[0]) : new Map<number, number>(), demand = new Map<number, number>();
  for (const s of dem) for (const [t, v] of vmap(s)) demand.set(t, (demand.get(t) || 0) + v);
  const under = new Map<number, number>(), over = new Map<number, number>(); for (const [t, v] of demand) { const c = capV.has(t) ? capV.get(t)! : Infinity; under.set(t, Math.min(v, c)); if (v > c) over.set(t, v - c); }
  const name = dem.length === 1 ? dem[0].name : tr('ws.wc.db_f_demand'), dl = lookOf(desc, { name }, 1, 'column');
  const nOver = over.size, peak = Math.max(0, ...over.values());
  return <Plot {...p} form="availability" cols={[{ name: name + ' ≤ ' + tr('ws.wc.db_f_cap'), vals: under, color: dl.color, stack: 'd' }, { name: tr('ws.wc.db_f_over'), vals: over, color: 'var(--danger)', stack: 'd' }]}
    lines={cap.map((s, i) => ({ ...asLine(desc, s, i + 2), type: 'step', dash: undefined }))}
    label={summary(desc, [...dem, ...cap]) + '; ' + tr(nOver ? 'ws.wc.db_fa_over_peak' : 'ws.wc.db_fa_over', { n: nOver, v: valOf(desc, peak) })} />;
}
/** probability trend: 0-100 % with markers and the last value; options.thresholds[0] (or a Format rule) is the required level */
export function Probtrend(p: FormComponentProps) {
  const { res } = p, axes = p.desc.format?.axes;
  const desc = axes?.y?.number === 'pct' ? { ...p.desc, format: { ...p.desc.format, axes: { ...axes, y: { ...axes.y, number: 'auto' } } } } : p.desc;
  const need = (desc.options.thresholds || [])[0] || (desc.format && (desc.format.rules || [])[0]);
  const lines = res.series.map((s: any, i: number) => ({ ...asLine(desc, s, i), markers: true, endLabel: true }));
  return <Plot {...p} desc={desc} form="probtrend" fixed={{ min: 0, max: 100 }} yUnit="%" lines={lines} labelled={res.series.some((s: any) => s.pts.some((q: any) => q.label != null))}
    refs={need ? [{ v: need.at, label: tr('ws.wc.db_f_required', { v: valOf(desc, need.at) + ' %' }), cls: 'warn' }] : []} />;
}
/** trigger: a value over time against its trigger level (options.thresholds[0] or a Format rule); the zone above is shaded, the first crossing marked */
export function Trigger(p: FormComponentProps) {
  const { desc, res } = p, rule = (desc.options.thresholds || [])[0] || (desc.format && (desc.format.rules || [])[0]);
  const s0 = res.series[0], vals: any[] = s0 ? s0.pts.filter((q: any) => q.v != null) : [];
  const at = rule ? rule.at : vals.length ? Math.max(...vals.map(q => q.v)) * 0.75 : 0, hit = vals.find(q => q.v >= at);
  const lines = res.series.map((s: any, i: number) => asLine(desc, s, i));
  const extra = hit ? ({ xb, y, fs, w, R }: Record<string, any>) => <g><circle className="mk crit" cx={xb.x(hit.t)} cy={y(at)} r={Math.max(4, fs.tick * 0.4)} />
    <text className="dl bad" x={Math.min(xb.x(hit.t) + 6, w - R - textW('crossed 00-Xxx', fs.bar))} y={y(at) + fs.bar * 1.4}>{tr('ws.wc.db_f_crossed', { t: p.fmtT && !hit.label ? p.fmtT(hit.t) : hit.label ?? hit.t })}</text></g> : null;
  return <Plot {...p} form="trigger" lines={lines} zone={{ above: at, cls: 'neg' }} refs={[{ v: at, label: tr('ws.wc.db_f_trigger', { v: valOf(desc, at) }), cls: 'bad' }]} extra={extra}
    label={summary(desc, res.series) + '; ' + (hit ? tr('ws.wc.db_fa_trig_hit', { v: valOf(desc, at), t: hit.label ?? (p.fmtT ? p.fmtT(hit.t) : hit.t) }) : tr('ws.wc.db_fa_trig_no', { v: valOf(desc, at) }))} labelled={res.series.some((s: any) => s.pts.some((q: any) => q.label != null))} />;
}

/** AD-63 milestone trend analysis: x = report date, y = the forecast of each milestone at that report; the 45 degree line is "done"
 *  (a forecast reaching its report date). A flat line is a stable forecast, a rising one a slip. */
export function Mta({ desc, res, size, onMark, fmtD }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size), all: any[] = res.series.flatMap((s: any) => s.pts), fmt = (t: number) => (fmtD ? fmtD(t) : String(t));
  const lg = legend(desc, res.series.map((s: any, i: number) => ({ name: s.name, color: lookOf(desc, s, i).color, kind: 'line' as const })), w, h, fs);
  const rlo = Math.min(...all.map(q => q.t)), rhi = Math.max(rlo + 1, ...all.map(q => q.t)), T = lg.top + 4, B = lg.bottom + fs.tx + 8;
  const sc = yScale(desc, Math.min(rlo, ...all.map(q => q.v)), Math.max(...all.map(q => q.v)), T, h - B, 'y', { zero: false });
  const L = Math.ceil(Math.max(28, ...sc.ticks.map(v => textW(fmt(v), fs.tick))) + 8), R = lg.right + 8, x = (t: number) => L + ((w - L - R) * (t - rlo)) / (rhi - rlo), y = sc.y;
  const d0 = Math.max(rlo, sc.min), d1 = Math.min(rhi, sc.max), reports = [...new Map<number, any>(all.map(q => [q.t as number, q.label])).entries()].sort((a, b) => a[0] - b[0]);
  const every = Math.max(1, Math.ceil((reports.length * fs.tx * 5) / Math.max(1, w - L - R)));
  const say = (s: any) => { const a = s.pts[0], b = s.pts[s.pts.length - 1]; return tr('ws.wc.db_fa_mta', { s: s.name, a: fmt(a.v), r: a.label, b: fmt(b.v), q: b.label }); };
  return (
    <Svg form="mta" w={w} h={h} label={head(desc) + res.series.map(say).join('; ')}>
      {lg.el}
      {sc.ticks.map(v => <g key={v}>{sc.grid ? <line className="g" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /> : null}<text className="tk" x={L - 4} y={y(v) + fs.tick * 0.35} textAnchor="end">{fmt(v)}</text></g>)}
      {d1 > d0 ? <line className="diag" x1={x(d0)} y1={y(d0)} x2={x(d1)} y2={y(d1)}><title>{tr('ws.wc.db_f_mta_done')}</title></line> : null}
      {res.series.map((s: any, i: number) => { const c = lookOf(desc, s, i).color, mark = () => onMark({ label: s.name });
        return <g key={i} className="dshb-hit" tabIndex={0} role="button" aria-label={say(s)} onClick={mark} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mark(); } }}>
          <path className="ln" d={pathOf(s.pts.map((q: any): [number, number] => [x(q.t), y(q.v)]))} style={{ stroke: c }} />
          {s.pts.map((q: any, k: number) => <circle key={k} className="mk" cx={x(q.t)} cy={y(q.v)} r={Math.max(2.5, fs.tick * 0.25)} style={{ fill: c }}><title>{s.name + ' · ' + q.label + ': ' + fmt(q.v)}</title></circle>)}
        </g>; })}
      {reports.map(([t, l], k) => { if (k % every) return null; const s = clip(l, 8), half = textW(s, fs.tx) * 0.58;
        return <text key={t} className="tx" x={Math.max(L + half, Math.min(w - R - half, x(t)))} y={h - lg.bottom - 4} textAnchor="middle">{s}</text>; })}
    </Svg>);
}
