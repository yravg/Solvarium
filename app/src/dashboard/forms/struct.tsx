import React from 'react';
import { tr } from '../../i18n/index.ts';
import { fontsOf, lookOf, legend, Svg, head, pathOf, clip, textW } from './kit.tsx';
import type { FormComponentProps, LegendItem } from './kit.tsx';

// DFS-030 structure forms (canvas F12): time x location (one line per crew through the locations, the same location at the same time boxed
// as a clash), network (nodes by level / row, the critical path in the danger colour and thicker, named in the legend) and the Gantt strip
// (per row a bar per series: baseline thin on top, current below; a bar finishing after the baseline one is late and says +n).
// Point shapes: timeloc { t: day, v: location index, label: location }; network { t: level, v: row, label: id, to: [ids], crit }; ganttstrip { t: start, v: finish, label: row }.

export function Timeloc({ desc, res, size, fmtT, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(90, size.h), fs = fontsOf(size);
  const locs = new Map<number, string>(); for (const s of res.series) for (const p of s.pts) if (!locs.has(p.v)) locs.set(p.v, String(p.label ?? p.v));
  const vs = [...locs.keys()].sort((a, b) => a - b), ts: number[] = res.series.flatMap((s: any) => s.pts.map((p: any) => p.t as number)), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const items: LegendItem[] = res.series.map((s: any, i: number) => ({ name: s.name, color: lookOf(desc, s, i).color, kind: 'line' })), lg = legend(desc, items, w, h, fs);
  const L = Math.min(w * 0.28, Math.max(...vs.map(v => textW(clip(locs.get(v), 14), fs.bar))) + 8), T = lg.top + fs.bar, B = lg.bottom + fs.tx + 8, R = lg.right + 8;
  const x = (t: number) => L + ((w - L - R) * (t - t0)) / (t1 - t0 || 1), y = (v: number) => T + ((h - T - B) * vs.indexOf(v)) / Math.max(1, vs.length - 1);
  const seen = new Map<string, string>(), clash: any[] = []; for (const s of res.series) for (const p of s.pts) { const k = p.v + ':' + p.t; if (seen.has(k) && seen.get(k) !== s.name) clash.push(p); else seen.set(k, s.name); }
  const fx = (t: number) => (fmtT ? fmtT(t) : t);
  return (
    <Svg form="timeloc" w={w} h={h} label={head(desc) + res.series.map((s: any) => tr('ws.wc.db_fa_span', { s: s.name, a: fx(Math.min(...s.pts.map((p: any) => p.t))), b: fx(Math.max(...s.pts.map((p: any) => p.t))) })).join('; ') + '; ' + tr('ws.wc.db_fa_clashes', { n: clash.length })}>
      {vs.map(v => <g key={v}><line className="g" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text className="lb" x={2} y={y(v) + fs.bar * 0.35}>{clip(locs.get(v), Math.floor((L - 6) / (fs.bar * 0.6)))}</text></g>)}
      {[0, 0.5, 1].map(k => <text key={k} className="tx" x={L + (w - L - R) * k} y={h - lg.bottom - 4} textAnchor={k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}>{fx(Math.round(t0 + (t1 - t0) * k))}</text>)}
      {res.series.map((s: any, i: number) => { const l = lookOf(desc, s, i), P: Array<[number, number]> = s.pts.slice().sort((a: any, b: any) => a.v - b.v || a.t - b.t).map((p: any): [number, number] => [x(p.t), y(p.v)]);
        return <g key={i} className="dshb-hit" onClick={() => onMark({ label: s.name })}><path className="ln thick" d={pathOf(P)} style={{ stroke: l.color }} strokeDasharray={s.dash || undefined}><title>{s.name}</title></path>
          {l.markers || l.labels ? P.map((p, k) => <circle key={k} className="mk" cx={p[0]} cy={p[1]} r={fs.tick * 0.3} style={{ fill: l.color }} />) : null}</g>; })}
      {clash.map((p, i) => <g key={'c' + i}><rect className="clash" x={x(p.t) - fs.bar * 0.7} y={y(p.v) - fs.bar * 0.7} width={fs.bar * 1.4} height={fs.bar * 1.4} /><text className="dl bad" x={Math.min(x(p.t) + fs.bar, w - R - textW(tr('ws.wc.db_f_clash'), fs.bar))} y={y(p.v) - fs.bar * 0.8}>{tr('ws.wc.db_f_clash')}</text></g>)}
      {lg.el}
    </Svg>);
}

export function Network({ desc, res, size, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), nodes: any[] = (res.series[0] || { pts: [] }).pts;
  const lg = legend(desc, [{ name: tr('ws.wc.db_f_critical'), color: 'var(--danger)', kind: 'line' }, { name: tr('ws.wc.db_f_noncrit'), color: 'var(--ink-dim)', kind: 'dash' }], w, h, fs);
  const lv = Math.max(0, ...nodes.map(p => p.t)), rows = Math.max(0, ...nodes.map(p => p.v)), nh = fs.bar * 2, T = lg.top + 2, B = lg.bottom + 2;
  const fitL = Math.max(1, Math.floor((w + 8) / (textW('A000', fs.bar) + 20))), shown = nodes.filter(p => p.t <= Math.min(lv, fitL - 1) && p.v * (nh + 6) <= h - T - B - nh), cut = nodes.length - shown.length;
  const L = Math.min(lv, fitL - 1), nw = Math.min(fs.bar * 6, (w - 8) / (L + 1) - 14), gx = L ? (w - 8 - nw) / L : 0, gy = rows ? Math.min(nh * 1.8, (h - T - B - nh - (cut ? fs.tick + 2 : 0)) / rows) : 0;
  const pos = new Map<string, [number, number]>(shown.map(p => [String(p.label), [4 + p.t * gx, T + p.v * gy]])), crit = nodes.filter(p => p.crit).length;
  return (
    <Svg form="network" w={w} h={h} label={head(desc) + tr('ws.wc.db_fa_network', { n: nodes.length, c: crit, p: nodes.filter(p => p.crit).sort((a, b) => a.t - b.t).map(p => p.label).join(' ') }) + (cut ? '; ' + tr('ws.wc.db_f_shown', { n: shown.length, m: nodes.length }) : '')}>
      {shown.flatMap(p => (p.to || []).filter((id: any) => pos.has(String(id))).map((id: any) => { const [x0, y0] = pos.get(String(p.label))!, [x1, y1] = pos.get(String(id))!, c = p.crit && (nodes.find(q => String(q.label) === String(id)) || {}).crit;
        return <path key={p.label + '>' + id} className={'edge' + (c ? ' crit' : '')} d={`M${(x0 + nw).toFixed(1)} ${(y0 + nh / 2).toFixed(1)}C${(x0 + nw + gx / 3).toFixed(1)} ${(y0 + nh / 2).toFixed(1)} ${(x1 - gx / 3).toFixed(1)} ${(y1 + nh / 2).toFixed(1)} ${x1.toFixed(1)} ${(y1 + nh / 2).toFixed(1)}`} strokeDasharray={c ? undefined : '4 3'} />; }))}
      {shown.map(p => { const [x, y] = pos.get(String(p.label))!; return <g key={p.label} className="dshb-hit" onClick={() => onMark({ label: p.label })}>
        <rect className={'node' + (p.crit ? ' crit' : '')} x={x} y={y} width={nw} height={nh} /><text className="dl" x={x + nw / 2} y={y + nh * 0.64} textAnchor="middle">{clip(p.label, Math.floor(nw / (fs.bar * 0.6)))}</text>
        <title>{`${p.label}${p.crit ? ' · ' + tr('ws.wc.db_f_critical') : ''}`}</title></g>; })}
      {cut ? <text className="tk" x={2} y={h - B - 2}>{tr('ws.wc.db_f_shown', { n: shown.length, m: nodes.length })}</text> : null}
      {lg.el}
    </Svg>);
}

export function Ganttstrip({ desc, res, size, fmtT, dataDay, onMark }: FormComponentProps) {
  const w = Math.max(160, size.w), h = Math.max(60, size.h), fs = fontsOf(size), ser: any[] = res.series.slice(0, 2);
  const bl = ser.length > 1 ? (ser.find(s => s.dash || /baseline|plan/i.test(s.name)) || ser[0]) : null, cur = ser.find(s => s !== bl) || ser[0];
  const labels = [...new Set(ser.flatMap(s => s.pts.map((p: any) => String(p.label ?? p.t))))], all = ser.flatMap(s => s.pts), t0 = Math.min(...all.map((p: any) => p.t)), t1 = Math.max(...all.map((p: any) => p.v));
  const items: LegendItem[] = [...(bl ? [{ name: bl.name as string, color: 'var(--ink-dim)', kind: 'col' as const }] : []), { name: cur.name as string, color: lookOf(desc, cur, 0).color, kind: 'col' as const }, ...(bl ? [{ name: tr('ws.wc.db_f_late'), color: 'var(--danger)', kind: 'col' as const }] : [])];
  const lg = legend(desc, items, w, h, fs), T = lg.top + fs.tx + 4, rh = Math.max(fs.bar * 1.8, Math.min(fs.bar * 2.6, (h - T - lg.bottom) / Math.max(1, labels.length)));
  const fit = Math.max(1, Math.floor((h - T - lg.bottom) / rh)), rows = labels.slice(0, fit), more = labels.length - rows.length;
  const lw = Math.min(w * 0.36, Math.max(...rows.map(l => textW(clip(l, 24), fs.bar))) + 8), R = lg.right + textW('+00', fs.bar) + 4, x = (t: number) => lw + ((w - lw - R) * (t - t0)) / (t1 - t0 || 1);
  const of = (s: any, l: string) => s && s.pts.find((p: any) => String(p.label ?? p.t) === l), fx = (t: number) => (fmtT ? fmtT(t) : t), cc = lookOf(desc, cur, 0).color;
  const late = rows.filter(l => { const a = of(bl, l), b = of(cur, l); return a && b && b.v > a.v; });
  return (
    <Svg form="ganttstrip" w={w} h={h} label={head(desc) + tr('ws.wc.db_fa_strip', { n: rows.length, a: fx(t0), b: fx(t1) }) + (bl ? '; ' + tr('ws.wc.db_fa_late', { n: late.length, b: bl.name }) + (late.length ? ': ' + late.join(', ') : '') : '')}>
      {[0, 0.5, 1].map(k => <text key={k} className="tx" x={lw + (w - lw - R) * k} y={lg.top + fs.tx} textAnchor={k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}>{fx(Math.round(t0 + (t1 - t0) * k))}</text>)}
      {rows.map((l, i) => { const y = T + i * rh, a = of(bl, l), b = of(cur, l), isLate = a && b && b.v > a.v;
        return <g key={l} className="dshb-hit" onClick={() => onMark({ label: l })}>
          <text className="lb" x={2} y={y + rh * 0.62}>{clip(l, Math.floor((lw - 6) / (fs.bar * 0.6)))}</text>
          {a ? <rect className="bar bl" x={x(a.t)} y={y + rh * 0.14} width={Math.max(1, x(a.v) - x(a.t))} height={rh * 0.28}><title>{`${bl.name}: ${fx(a.t)} – ${fx(a.v)}`}</title></rect> : null}
          {b ? <rect className={'bar' + (isLate ? ' late' : '')} x={x(b.t)} y={y + (bl ? rh * 0.48 : rh * 0.22)} width={Math.max(1, x(b.v) - x(b.t))} height={rh * (bl ? 0.36 : 0.56)} style={{ fill: isLate ? 'var(--danger)' : cc }}><title>{`${cur.name}: ${fx(b.t)} – ${fx(b.v)}`}</title></rect> : null}
          {isLate ? <text className="vl bad" x={Math.min(x(b.v) + 3, w - 2 - textW('+00', fs.bar))} y={y + rh * 0.8}>+{Math.round(b.v - a.v)}</text> : null}
        </g>; })}
      {dataDay != null && dataDay > t0 && dataDay < t1 ? <line className="dd" x1={x(dataDay)} x2={x(dataDay)} y1={T - 2} y2={T + rows.length * rh} /> : null}
      {more ? <text className="tk" x={2} y={h - lg.bottom - 3}>{tr('ws.wc.db_f_more', { n: more })}</text> : null}
      {lg.el}
    </Svg>);
}
