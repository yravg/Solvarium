import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { aon, aoa, diagramAON, diagramAOA, loadNetView, saveNetView, svgFile, traceSet, findAct, zoomStep, fitZoom, WINDOW_AT, boxInView, criticalOnly } from '../../../analysis/timecost/network.ts';
import type { ViewRect } from '../../../analysis/timecost/network.ts';
import { projectKey } from '../forensics/useRevisions.js';
import { download } from '../../../analysis/forensics/xlsx.ts';
import { drivingNet } from '../../../analysis/timecost/crash.js';
import { idxDate } from '../../../analysis/timecost/model.ts';
import { useCrash } from './useCrash.ts';
import type { CrashHookResult } from './useCrash.ts';
import Playback, { playDay } from './Playback.tsx';
import { usePlaySource } from './usePlaySource.ts';
import { progressAt } from '../../../analysis/timecost/playback.ts';
import { tr } from '../../../i18n/index.js';
import { loopBlock } from '../../../analysis/quality/integrity.ts';
import { DiagramGraph, NodeCard } from './NetworkDiagram.tsx';
import { Input } from '../../../design/ui';
import './timecost.css';

interface NetModel {
  proj: Record<string, any>;
  res: { S: Record<string, number>; F: Record<string, number>; TF: Record<string, number>; [key: string]: any };
  drv: Set<string>;
  PX: number;
  PX0: number;
  t0: number;
  t1: number;
  dg: Record<string, any> | null;
  on: ReturnType<typeof aon>;
  oa: ReturnType<typeof aoa>;
  total: number;
}

interface GraphProps {
  ctx: Record<string, any>;
  net: NetModel;
  mode: string;
  height?: number;
  compact?: boolean;
  day0: string;
  play?: number | null;
  trace?: Set<string> | null;
  view?: ViewRect | null;
  fillRes?: Record<string, any> | null;
}

// Time–Cost · Network (F22): time-scaled logic network, activity-on-node by default, AOA toggle.
// Shows the current crash state; the selection lives in ctx.an.timecost.sel so it survives AON ⇄ AOA and tab switches.
const RED = '#C2410C', INK = '#171717', MUTED = '#6B6B6B';

// T-43-02 · WBS bands are on when the project has WBS codes, unless the planner turned them off
const wbsOn = (ctx: Record<string, any>, p: Record<string, any> | null): boolean => !!(p && p.activities.some((a: { wbs?: string }) => a.wbs)) && !(ctx.an.timecost && ctx.an.timecost.netWbs === false);
// Drawing style (diagram = the NetworkAON / NetworkAOA boards, timeline = the time-scaled drawing); remembered per project
const styleOf = (ctx: Record<string, any>): string => (ctx.an.timecost && ctx.an.timecost.netStyle) || 'diagram';
function useNet(ctx: Record<string, any>, C: CrashHookResult, only: boolean): NetModel {
  const { cur, model } = C;
  const bands = !only && wbsOn(ctx, cur.m.p);
  // T-43-04 · zoom lives in ctx.an.timecost, so it survives AON ⇄ AOA and tab switches; the Crash preview never zooms
  const zoom: number = only ? 1 : (ctx.an.timecost && ctx.an.timecost.netZoom) || 1;
  const critOnly = !only && !!(ctx.an.timecost && ctx.an.timecost.netCrit);
  const style = only ? 'timeline' : styleOf(ctx), mode: string = (ctx.an.timecost && ctx.an.timecost.netMode) || 'aon';
  return useMemo(() => {
    const p = cur.m.p, res = cur.m.res;
    const drv: Set<string> = model.endId ? drivingNet(p, res, model.endId).acts : new Set();
    let proj = p;
    if (only) {
      const keep = new Set(drv);
      for (const a of p.activities) if (drv.has(a.id)) for (const q of a.preds || []) if (p.activities.find((x: { id: string; status?: string }) => x.id === q.id && x.status !== 'Complete')) keep.add(q.id);
      proj = { ...p, activities: p.activities.filter((a: { id: string; status?: string }) => keep.has(a.id) && a.status !== 'Complete').map((a: { preds?: Array<{ id: string }> }) => ({ ...a, preds: (a.preds || []).filter(q => keep.has(q.id)) })) };
    }
    // T-43-12 · red = the Gantt's critical path until a crash step changes durations, then the driving path to the end
    const crit = !only && !ctx.isDemo && !Object.keys(cur.cuts).length && ctx.cpm && ctx.cpm.critical ? ctx.cpm.critical : drv;
    // T-43-10 · critical-only: large schedules read as their critical path (an empty path draws everything)
    if (critOnly) { const c = criticalOnly(p, crit); if (c.activities.length) proj = c; }
    const xs: number[] = proj.activities.flatMap((a: { id: string }) => [res.S[a.id], res.F[a.id]]);
    const t0 = Math.min((p.dataDate ?? 0) | 0, ...xs), t1 = Math.max(...xs, t0 + 1);
    const PX0 = only ? Math.max(4, 470 / (t1 - t0 + 2)) : Math.max(12, Math.min(26, 1400 / (t1 - t0 + 2))), PX = PX0 * zoom;
    const dg = style === 'diagram' ? { ...(mode === 'aoa' ? diagramAOA(proj, res, crit) : diagramAON(proj, res, crit)), zoom: (ctx.an.timecost && ctx.an.timecost.netZoom) || 1 } : null;
    return { proj, res, drv, PX, PX0, t0, t1, dg, on: aon(proj, res, crit, Math.ceil((only ? 38 : 44) / PX), bands), oa: aoa(proj, res, crit), total: p.activities.length };
  }, [cur, model, only, bands, zoom, critOnly, ctx.cpm, ctx.isDemo, style, mode]);
}

function Graph({ ctx, net, mode, height, compact, day0, play, trace, view, fillRes }: GraphProps): ReactElement {
  const dim = (id: string): number => (trace && !trace.has(id) ? 0.15 : 1);
  const sel: string | null | undefined = ctx.an.timecost && ctx.an.timecost.sel;
  // one selection for Network and Gantt: the Gantt row highlights what is picked here
  const pick = (id: string): void => { ctx.setAn('timecost', { sel: id }); if (ctx.select) ctx.select(id); };
  const { on, oa, proj } = net;
  const DD = (proj.dataDate ?? 0) | 0;
  const { t0, t1, PX } = net;
  const LANE = compact ? 40 : 44, TOP = 28;
  const W = Math.round((t1 - t0 + 2) * PX + 40);
  const x = (t: number): number => 20 + (t - t0) * PX;
  const H = height || TOP + (Math.max(on.lanes, 1)) * LANE + 30;
  const lane = new Map(on.nodes.map(n => [n.id, n.lane]));
  const y = (l: number): number => TOP + l * LANE + 14;
  const ticks: number[] = []; const every = Math.max(1, Math.ceil(60 / PX / 7)) * 7;
  for (let t = t0; t <= t1; t += every) ticks.push(t);
  const bandBg = !compact && on.bands && on.bands.length ? <g data-testid="tc-wbs-bands">{on.bands.map((b, i) => <g key={b.wbs + i} data-band={b.wbs}>
      <rect x={0} y={TOP + b.lane0 * LANE} width={W} height={b.lanes * LANE} fill={i % 2 ? 'var(--card)' : 'var(--panel)'} stroke="var(--track)" strokeWidth="0.5" />
      <text x={4} y={TOP + b.lane0 * LANE + 9} fontSize="8.5" fontWeight="600" fill={MUTED}>{b.wbs || tr('timecost.no_wbs')}</text></g>)}</g> : null;
  // T-43-02 · date scale: a header strip above the drawing with one label per tick, plus the grid lines
  const scale = !compact ? <g data-testid="tc-date-scale"><rect x={0} y={0} width={W} height={16} fill="var(--card-2)" />{ticks.map(t => <text key={t} x={x(t) + 2} y={11} fontSize="9" fill="var(--dim)">{idxDate(day0, t, { short: true, time: false })}</text>)}</g> : null;
  const axis = <g>{bandBg}{scale}{ticks.map(t => <g key={t}><line x1={x(t)} y1={compact ? 14 : 16} x2={x(t)} y2={H - 16} stroke="var(--card-2)" /><text x={x(t) + 2} y={H - 4} fontSize="9" fill={MUTED}>{idxDate(day0, t, { short: true, time: false })}</text></g>)}
    {DD > t0 - 1 && <><line x1={x(DD)} y1={10} x2={x(DD)} y2={H - 16} stroke={RED} strokeDasharray="3 3" /><text x={x(DD) + 3} y={compact ? 10 : 25} fontSize="9" fill="var(--bad)">{tr('timecost.data_date')}</text></>}
    {play != null && <g data-testid="tc-play-line" data-t={play}><line x1={x(play)} y1={4} x2={x(play)} y2={H - 16} stroke={RED} strokeWidth="2" /><text x={x(play) + 3} y={22} fontSize="9" fontWeight="600" fill="var(--bad)">{idxDate(day0, play, { short: true, time: false })}</text></g>}</g>;
  // T-43-10 · with a window, only what touches it is drawn (the svg keeps the full size, so scrolling is unchanged)
  const seen = view ? (x0: number, x1: number, y0: number, y1: number) => boxInView(x0, x1, y0, y1, view) : () => true;
  const arrowHead = (id: string, color: string): ReactElement => <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill={color} /></marker>;

  if (mode === 'aoa') {
    // event lane: the lane of the first arrow leaving it, else of an arrow entering it
    const evLane = new Map<number, number>();
    for (const a of oa.arrows) if (!evLane.has(a.from)) evLane.set(a.from, lane.get(a.id) ?? 0);
    for (const a of oa.arrows) if (!evLane.has(a.to)) evLane.set(a.to, lane.get(a.id) ?? 0);
    for (const e of oa.events) if (!evLane.has(e.n)) evLane.set(e.n, 0);
    const dur = new Map<string, number>(proj.activities.map((a: { id: string; dur: number }) => [a.id, a.dur]));
    const ev = new Map(oa.events.map(e => [e.n, { x: x(Math.max(t0, e.t)), y: y(evLane.get(e.n) ?? 0) }]));
    const path = (a: { x: number; y: number }, b: { x: number; y: number }): string => (Math.abs(a.y - b.y) < 1 ? `M${a.x + 10},${a.y} L${b.x - 11},${b.y}` : `M${a.x},${a.y + (b.y > a.y ? 10 : -10)} L${a.x},${b.y} L${b.x - 11},${b.y}`);
    return (
      <svg width={W} height={H} style={{ display: 'block', fontFamily: 'var(--font-mono)' }} data-testid="tc-aoa" data-windowed={view ? 1 : 0}>
        <defs>{arrowHead('ar-r', RED)}{arrowHead('ar-k', INK)}{arrowHead('ar-m', MUTED)}</defs>
        {axis}
        {oa.dummies.map((d, i) => { const a = ev.get(d.from), b = ev.get(d.to); if (!a || !b || !seen(a.x, b.x, a.y, b.y)) return null; return <g key={'d' + i}><path d={path(a, b)} fill="none" stroke={MUTED} strokeWidth="1.5" strokeDasharray="4 3" markerEnd="url(#ar-m)" data-dummy="1" />{d.label && <text x={(a.x + b.x) / 2} y={b.y - 4} fontSize="9" fill={MUTED} textAnchor="middle">{d.label}</text>}</g>; })}
        {oa.arrows.map(a => {
          const A = ev.get(a.from), B = ev.get(a.to), s = sel === a.id, c = a.done ? '#A3A3A3' : a.crit ? RED : INK;
          if (!A || !B) return null;
          if (!s && !seen(A.x, B.x, A.y, B.y)) return null;
          return (
            <g key={a.id} onClick={() => pick(a.id)} style={{ cursor: 'pointer' }} opacity={dim(a.id)} data-arrow={a.id}>
              <path d={path(A, B)} fill="none" stroke="transparent" strokeWidth="10" />
              <path d={path(A, B)} fill="none" stroke={c} strokeWidth={s ? 4 : 2} markerEnd={a.crit ? 'url(#ar-r)' : 'url(#ar-k)'} style={s ? { filter: 'drop-shadow(0 0 3px rgba(217,72,43,.5))' } : undefined} />
              <text x={(Math.min(A.x, B.x) + B.x) / 2 + (Math.abs(A.y - B.y) < 1 ? 0 : 6)} y={B.y - 6} fontSize="9.5" textAnchor="middle" fill={a.crit ? 'var(--bad)' : 'var(--text-2)'} fontWeight={s ? 700 : 400}>{a.id} {dur.get(a.id)}d{!compact && Math.abs(B.x - A.x) > 150 ? ' ' + short(a.name) : ''}</text><title>{a.id + ' ' + a.name}</title>
            </g>);
        })}
        {oa.events.map(e => { const p = ev.get(e.n); if (!p || !seen(p.x, p.x, p.y, p.y)) return null; return <g key={e.n}><circle cx={p.x} cy={p.y} r="10" fill="#FFFFFF" stroke={e.n === oa.dataDateEvent ? RED : INK} strokeWidth="1.5" /><text x={p.x} y={p.y + 3.5} fontSize="9.5" fontWeight="600" textAnchor="middle" fill={INK}>{e.n}</text></g>; })}
      </svg>);
  }
  const node = new Map(on.nodes.map(n => [n.id, n]));
  return (
    <svg width={W} height={H} style={{ display: 'block', fontFamily: 'var(--font-mono)' }} data-testid="tc-aon" data-windowed={view ? 1 : 0}>
      <defs>{arrowHead('an-r', RED)}{arrowHead('an-k', MUTED)}</defs>
      {axis}
      {on.links.map((l, i) => {
        const a = node.get(l.from), b = node.get(l.to); if (!a || !b) return null;
        const ax = l.type[0] === 'S' ? x(a.x0) : x(a.x1) + (a.ms ? 5 : 0), bx = l.type[1] === 'S' ? x(b.x0) - (b.ms ? 5 : 0) : x(b.x1);
        const ay = y(a.lane), by = y(b.lane), mx = Math.max(ax + 4, Math.min(bx - 4, (ax + bx) / 2));
        if (!seen(ax, bx, ay, by)) return null;
        return <g key={i} opacity={Math.min(dim(l.from), dim(l.to))}><path d={`M${ax},${ay} L${mx},${ay} L${mx},${by} L${bx - 1},${by}`} fill="none" stroke={l.crit ? RED : 'var(--line-2)'} strokeWidth={l.crit ? 1.5 : 1} markerEnd={l.crit ? 'url(#an-r)' : 'url(#an-k)'} strokeDasharray={l.lag < 0 ? '3 2' : undefined} />
          {(l.lag || l.type !== 'FS') && !compact ? <text x={mx + 3} y={(ay + by) / 2} fontSize="8.5" fill={MUTED}>{l.type}{l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}</text> : null}</g>;
      })}
      {on.nodes.map(n => {
        const s = sel === n.id, c = n.done ? '#D4D4D4' : n.crit ? RED : INK;
        if (!s && !seen(x(n.x0), x(n.x1), y(n.lane) - 10, y(n.lane) + 10)) return null;
        return (
          <g key={n.id} onClick={() => pick(n.id)} style={{ cursor: 'pointer' }} opacity={dim(n.id)} data-node={n.id}>
            {n.ms ? <path d={`M${x(n.x0)},${y(n.lane) - 6} l6,6 l-6,6 l-6,-6 z`} fill={c} />
              : <rect x={x(n.x0)} y={y(n.lane) - 6} width={Math.max(4, x(n.x1) - x(n.x0))} height={12} rx="3" fill={n.done ? 'var(--card-2)' : n.crit ? '#FBE3DA' : '#E3EEE6'} stroke={c} strokeWidth={s ? 2.5 : 1.2} />}
            {play != null && !n.ms && !n.done && <rect x={x(n.x0)} y={y(n.lane) - 6} width={Math.max(4, x(n.x1) - x(n.x0)) * progressAt(n, (fillRes || net.res) as any, play)} height={12} rx="3" fill={n.crit ? RED : INK} opacity=".45" data-fill={n.id} pointerEvents="none" />}
            {s && <rect x={x(n.x0) - 4} y={y(n.lane) - 10} width={Math.max(12, x(n.x1) - x(n.x0)) + 8} height={20} rx="5" fill="none" stroke={RED} strokeWidth="1.5" strokeDasharray="2 2" />}
            <text x={x(n.x0)} y={y(n.lane) - 10} fontSize="9.5" fill={n.done ? MUTED : n.crit ? 'var(--bad)' : '#404040'} fontWeight={s ? 700 : 400}>{n.id}{!compact && x(n.x1) - x(n.x0) > 150 ? ' ' + short(n.name) : ''}</text><title>{n.id + ' ' + n.name}</title>
          </g>);
      })}
    </svg>);
}
const short = (s: string | undefined): string => (s && s.length > 16 ? s.slice(0, 15) + '…' : s || '');

function Legend({ mode, bands }: { mode: string; bands?: boolean }): ReactElement {
  return (
    <div className="tc-legend">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 14, height: 2, background: RED, display: 'inline-block' }} />{tr('timecost.critical')}</span>
      {mode === 'aoa' ? <><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 14, height: 0, borderTop: '1.5px dashed ' + MUTED, display: 'inline-block' }} />{tr('timecost.dummy')}</span><span>{tr('timecost.events_circles_one_arrow_per_activity')}</span></>
        : <span>{tr('timecost.bars_on_the_time_scale_links_elbow_from')}</span>}
      {bands ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 14, height: 9, background: 'var(--card)', border: '1px solid var(--line)', display: 'inline-block' }} />{tr('timecost.wbs_band')}</span> : null}
    </div>);
}
function StyleSeg({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const style = styleOf(ctx);
  const set = (m: 'diagram' | 'timeline'): void => { saveNetView(projectKey(ctx), { style: m }); ctx.setAn('timecost', { netStyle: m, netZoom: 1 }); };
  const opts: Array<['diagram' | 'timeline', string]> = [['diagram', 'timecost.nd_style_diagram'], ['timeline', 'timecost.nd_style_time']];
  return <div className="seg" data-testid="tc-net-style" title={tr('timecost.nd_style_title')}>{opts.map(([m, key]) => <button key={m} type="button" className={'pill' + (style === m ? ' on' : '')} aria-pressed={style === m} onClick={() => set(m)} data-testid={'tc-style-' + m}>{tr(key)}</button>)}</div>;
}
function ModeSeg({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const mode: string = (ctx.an.timecost && ctx.an.timecost.netMode) || 'aon';
  const set = (m: 'aon' | 'aoa'): void => { saveNetView(projectKey(ctx), { mode: m }); ctx.setAn('timecost', { netMode: m }); };
  const modes: Array<'aon' | 'aoa'> = ['aon', 'aoa'];
  return <div className="seg">{modes.map(m => <button key={m} type="button" className={'pill' + (mode === m ? ' on' : '')} onClick={() => set(m)} data-testid={'tc-mode-' + m}>{m.toUpperCase()}</button>)}</div>;
}

/** Compact network card on the Crash sub-tab: the driving path to the end milestone and its direct predecessors. */
export function NetworkPreview({ ctx, C }: { ctx: Record<string, any>; C: CrashHookResult }): ReactElement {
  const net = useNet(ctx, C, true);
  const mode: string = (ctx.an.timecost && ctx.an.timecost.netMode) || 'aon';
  const sel: string | null | undefined = ctx.an.timecost && ctx.an.timecost.sel;
  return (
    <section className="panel tc-pane" aria-label={tr('timecost.logic_network')}>
      <div className="ph"><span className="lbl">{tr('timecost.logic_network')}</span><span className="cap">{tr('timecost.preview_of', { length: net.proj.activities.length, total: net.total })}</span><ModeSeg ctx={ctx} />
        <button className="btn ghost sm" type="button" onClick={() => ctx.go('timecost', 'network')}>{tr('timecost.open')}</button></div>
      <div style={{ overflow: 'auto', margin: '8px 14px 0', flex: '1 1 auto', minHeight: 0 }}><Graph ctx={ctx} net={net} mode={mode} compact day0={C.mo.day0} /></div>
      <div className="tc-note" style={{ padding: '2px 12px' }}>{tr('timecost.data_date_event', { v0: sel ? tr('timecost.selected_stays_selected_across_aon_aoa', { sel }) : '', v1: C.mo.demo ? '15/10 08:00' : '', dataDateEvent: net.oa.dataDateEvent })}</div>
      <Legend mode={mode} />
    </section>);
}

// Export SVG / PNG of the drawn network (the whole drawing, not only the scrolled part)
function exportNet(box: HTMLElement | null, fmt: 'svg' | 'png', name: string): void {
  const svg = box && box.querySelector('svg');
  if (!svg) return;
  const text = svgFile(new XMLSerializer().serializeToString(svg));
  if (fmt === 'svg') { download(name + '.svg', text, 'image/svg+xml'); return; }
  const w = svg.width.baseVal.value, h = svg.height.baseVal.value, img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; // 2× for sharp text
    const g = c.getContext('2d'); if (g) { g.scale(2, 2); g.drawImage(img, 0, 0); }
    c.toBlob(b => b && download(name + '.png', b, 'image/png'), 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
}

export default function Network({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const C = useCrash(ctx);
  const box = useRef<HTMLDivElement | null>(null);
  // remembered view of this project (per viewer); a mode already chosen this session wins
  useEffect(() => { const t = ctx.an.timecost || {}; if (!t.netMode || !t.netStyle) { const v = loadNetView(projectKey(ctx)), patch: Record<string, string> = {}; if (!t.netMode && v.mode !== 'aon') patch.netMode = v.mode; if (!t.netStyle && v.style !== 'diagram') patch.netStyle = v.style; if (Object.keys(patch).length) ctx.setAn('timecost', patch); } }, [ctx.project]);
  const net = useNet(ctx, C, false);
  // the time-lapse bars fill from the chosen playback source (crash state on show, baseline or a saved crash scenario)
  const PS = usePlaySource(ctx, C.mo, { cur: { project: C.cur.m.p, res: C.cur.m.res, label: tr('timecost.src_crash', { step: C.cur.log.length - 1 }) }, hist0: C.hist[0] as any });
  const mode: string = (ctx.an.timecost && ctx.an.timecost.netMode) || 'aon';
  const sel: string | null | undefined = ctx.an.timecost && ctx.an.timecost.sel;
  // the Gantt's selected activity is selected here too when the tab opens
  useEffect(() => { if (ctx.selection && ctx.selection !== sel && net.proj.activities.some((x: { id: string }) => x.id === ctx.selection)) ctx.setAn('timecost', { sel: ctx.selection }); }, [ctx.selection]);
  const a = sel ? net.proj.activities.find((x: { id: string }) => x.id === sel) : null;
  const res = net.res;
  const zoom: number = (ctx.an.timecost && ctx.an.timecost.netZoom) || 1;
  const setZoom = (z: number): void => ctx.setAn('timecost', { netZoom: z });
  const traceOn = !!(a && ctx.an.timecost && ctx.an.timecost.netTrace);
  const trace = useMemo(() => (traceOn && a ? traceSet(net.proj, a.id) : null), [traceOn, net.proj, a && a.id]);
  const [q, setQ] = useState(''), [miss, setMiss] = useState(false);
  // T-43-10 · the scrolled window, read on scroll and resize; export draws everything for one render
  const [view, setView] = useState<ViewRect | null>(null), [full, setFull] = useState(false), raf = useRef(0);
  const readView = (): void => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => { const b = box.current; if (b) setView({ l: b.scrollLeft, t: b.scrollTop, w: b.clientWidth, h: b.clientHeight }); }); };
  useEffect(() => { readView(); window.addEventListener('resize', readView); return () => { window.removeEventListener('resize', readView); cancelAnimationFrame(raf.current); }; }, [net.total > 0]);
  const critOn = !!(ctx.an.timecost && ctx.an.timecost.netCrit);
  const style = styleOf(ctx), diagram = style === 'diagram' && !!net.dg;
  const windowed: ViewRect | null = !full && view && net.on.nodes.length > WINDOW_AT ? (diagram ? { l: view.l / zoom, t: view.t / zoom, w: view.w / zoom, h: view.h / zoom } : view) : null;
  const exportAll = (fmt: 'svg' | 'png'): void => { flushSync(() => setFull(true)); exportNet(box.current, fmt, 'network-' + mode); setFull(false); };
  // bring the picked activity into view (node in AON, arrow in AOA)
  const reveal = (id: string): void => { requestAnimationFrame(() => { const el = box.current && box.current.querySelector('[data-node="' + id + '"],[data-arrow="' + id + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center' }); }); };
  const search = (): void => { const hit = findAct(net.proj.activities, q); setMiss(!hit); if (hit) { ctx.setAn('timecost', { sel: hit.id }); if (ctx.select) ctx.select(hit.id); reveal(hit.id); } };
  const crashed = Object.keys(C.cur.cuts).length;
  if (!net.total) return <div className="tc-page sc-page" data-testid="tc-network"><div className="panel" style={{ padding: 12 }} data-testid="tc-net-empty"><span className="cap">{tr('timecost.net_empty')}</span></div><Playback ctx={ctx} C={C} net={net} /></div>;
  const resName = new Map<string, string>((net.proj.resources || []).map((r: { id: string; name?: string }) => [r.id, r.name || r.id]));
  const crew = a ? Object.entries((a.req || {}) as Record<string, number>).filter(([, n]) => n > 0).map(([r, n]) => n + '× ' + (resName.get(r) || r)).join(', ') : '';
  const succs = a ? net.proj.activities.filter((x: { preds?: Array<{ id: string }> }) => (x.preds || []).some(p => p.id === a.id)).map((x: { id: string }) => x.id).join(', ') : '';
  // T-43-12 · a looped version: a red banner names the loop; the rest is drawn without the loop-closing link
  const loop = ctx.project ? loopBlock(ctx.project) : null;
  const nameOf = new Map<string, string>((ctx.project ? ctx.project.activities : []).map((x: { id: string; name: string }) => [x.id, x.name]));
  return (
    <div className="tc-page tc-net sc-page" data-testid="tc-network">
      {loop ? <div className="panel tc-gate" data-testid="tc-net-loop">{tr('timecost.net_loop', { loop: [...loop.ids, loop.ids[0]].map((id: string) => id + ' ' + (nameOf.get(id) || '')).join(' → ') })}</div> : null}
      <div className="panel tc-net-main">
        <div className="ph"><span className="lbl">{tr('timecost.logic_network')}</span>{diagram ? <><span className="cap" data-testid="tc-net-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tr('timecost.nd_caption', { name: ctx.meta.name, rev: ctx.meta.rev })}>{tr('timecost.nd_caption', { name: ctx.meta.name, rev: ctx.meta.rev })}</span><span className="cap mono" data-testid="tc-net-counts" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{mode === 'aoa' ? tr('timecost.nd_counts_aoa', { n: net.proj.activities.length, events: net.oa.events.length, dummies: net.oa.dummies.length }) : tr('timecost.nd_counts_aon', { n: net.proj.activities.length, links: on(net) })}{crashed ? ' · ' + tr('timecost.current_crash_state_crashed', { crashed }) : ''}</span></> : <span className="cap">{tr('timecost.time_scaled_activities', { length: net.proj.activities.length, v1: mode === 'aoa' ? tr('timecost.events_dummies', { length: net.oa.events.length, length_: net.oa.dummies.length }) : on(net) + ' links', v2: crashed ? tr('timecost.current_crash_state_crashed', { crashed }) : '' })}</span>}
          {!diagram && net.proj.activities.some((x: { wbs?: string }) => x.wbs) ? <button className={'btn sm' + (wbsOn(ctx, net.proj) ? ' ink' : ' ghost')} type="button" aria-pressed={wbsOn(ctx, net.proj)} onClick={() => ctx.setAn('timecost', { netWbs: !wbsOn(ctx, net.proj) })} data-testid="tc-net-wbs">{tr('timecost.wbs_bands')}</button> : null}
          <Input className="tc-net-find" invalid={miss} value={q} placeholder={tr('timecost.net_search')} aria-label={tr('timecost.net_search')} title={miss ? tr('timecost.net_search_none', { q }) : undefined} onChange={(e: ChangeEvent<HTMLInputElement>) => { setQ(e.target.value); setMiss(false); }} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') search(); }} data-testid="tc-net-search" />
          <div className="seg" data-testid="tc-net-zoom">
            <button type="button" className="pill" title={tr('timecost.zoom_out')} aria-label={tr('timecost.zoom_out')} onClick={() => setZoom(zoomStep(zoom, -1))} data-testid="tc-zoom-out">−</button>
            <span style={{ fontSize: 11, padding: '0 6px', alignSelf: 'center' }} data-testid="tc-zoom-level">{Math.round(zoom * 100)}%</span>
            <button type="button" className="pill" title={tr('timecost.zoom_in')} aria-label={tr('timecost.zoom_in')} onClick={() => setZoom(zoomStep(zoom, 1))} data-testid="tc-zoom-in">+</button>
            <button type="button" className="pill" title={tr('timecost.zoom_fit_title')} onClick={() => box.current && setZoom(diagram && net.dg ? Math.min(4, Math.max(0.25, Math.floor((box.current.clientWidth - 16) / net.dg.W * 100) / 100)) : fitZoom(box.current.clientWidth, net.t1 - net.t0 + 2, net.PX0))} data-testid="tc-zoom-fit">{tr('timecost.zoom_fit')}</button>
          </div>
          <button className={'btn sm' + (traceOn ? ' ink' : ' ghost')} type="button" disabled={!a} aria-pressed={traceOn} title={tr('timecost.trace_title')} onClick={() => ctx.setAn('timecost', { netTrace: !traceOn })} data-testid="tc-net-trace">{tr('timecost.trace')}</button>
          <button className={'btn sm' + (critOn ? ' ink' : ' ghost')} type="button" aria-pressed={critOn} title={tr('timecost.critical_only_title')} onClick={() => ctx.setAn('timecost', { netCrit: !critOn })} data-testid="tc-net-crit">{tr('timecost.critical_only')}</button>
          <StyleSeg ctx={ctx} /><ModeSeg ctx={ctx} />
          <button className="btn ghost sm" type="button" title={tr('timecost.export_svg_title')} onClick={() => exportAll('svg')} data-testid="tc-net-svg">{tr('timecost.export_svg')}</button>
          <button className="btn ghost sm" type="button" title={tr('timecost.export_png_title')} onClick={() => exportAll('png')} data-testid="tc-net-png">{tr('timecost.export_png')}</button></div>
        <div ref={box} onScroll={readView} style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0, padding: '6px 8px 0' }}>{diagram && net.dg ? <DiagramGraph dg={net.dg} mode={mode} day0={C.mo.day0} res={net.res} play={playDay(ctx, net)} trace={trace} view={windowed} sel={sel} dd={(net.proj.dataDate ?? 0) | 0} pick={(id) => { ctx.setAn('timecost', { sel: id }); if (ctx.select) ctx.select(id); }} /> : <Graph ctx={ctx} net={net} mode={mode} day0={C.mo.day0} play={playDay(ctx, net)} trace={trace} view={windowed} fillRes={PS.src && PS.src.key !== 'crash' ? PS.src.res : null} />}</div>
        {diagram ? <div className="tc-note" style={{ padding: '4px 12px' }} data-testid="tc-net-note">{tr(mode === 'aoa' ? 'timecost.nd_note_aoa' : 'timecost.nd_note_aon', { sel: sel ? ' (' + sel + ')' : '' })}</div> : <Legend mode={mode} bands={mode === 'aon' && net.on.bands.length > 0} />}
        {diagram && a ? <NodeCard ctx={ctx} a={a} res={res} drv={net.drv} day0={C.mo.day0} resName={resName} succs={succs} onClose={() => { ctx.setAn('timecost', { sel: null }); if (ctx.select) ctx.select(null); }} /> : null}
      </div>
      {diagram ? null : <div className="panel tc-net-sel" data-testid="tc-net-sel">
        <span className="lbl">{tr('timecost.selected')}</span>
        {a ? <>
          <b className="mono">{a.id}</b><span>{a.name}</span>
          <span className="mono" style={{ fontSize: 10.5 }}>{a.status === 'Complete' ? 'complete' : 'ES ' + idxDate(C.mo.day0, res.S[a.id]) + ' · EF ' + idxDate(C.mo.day0, res.F[a.id], { finish: true })}</span>
          <span className="mono" style={{ fontSize: 10.5 }}>TF {res.TF[a.id]} d{net.drv.has(a.id) ? ' · driving' : ''}</span>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.preds', { v0: (a.preds || []).map((p: { id: string; type?: string; lag?: number }) => p.id + ((p.type || 'FS') !== 'FS' ? ' ' + p.type : '') + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag : '')).join(', ') || 'none' })}</span>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }} data-testid="tc-net-succs">{tr('timecost.succs', { v0: succs || '—' })}</span>
          <span className="mono" style={{ fontSize: 10.5 }} data-testid="tc-net-crew">{tr('timecost.crew', { v0: crew || '—' })}</span>
          {ctx.showInGantt ? <button className="btn ghost sm" type="button" onClick={() => ctx.showInGantt([a.id], a.id)} data-testid="tc-net-gantt">{tr('timecost.show_in_gantt')}</button> : null}
          {ctx.refAgent ? <button className="btn ghost sm" type="button" title={tr('timecost.ask_agent_title', { id: a.id })} onClick={() => ctx.refAgent([a.id])} data-testid="tc-net-agent">{tr('timecost.ask_agent')}</button> : null}
          <button className="btn ghost sm" type="button" onClick={() => { ctx.setAn('timecost', { sel: null }); if (ctx.select) ctx.select(null); }}>{tr('timecost.clear')}</button>
        </> : <span className="cap">{tr('timecost.click_an_activity_on_the_network_to')}</span>}
      </div>}
      <Playback ctx={ctx} C={C} net={net} />
    </div>);
}
const on = (net: NetModel): number => net.on.links.length;

Network.caption = (ctx: Record<string, any>): ReactElement => <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>{tr('timecost.dd_aon_default_aoa_with_dummies', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}
  {styleOf(ctx) === 'diagram' ? <span className="tag" data-testid="tc-net-kind">{tr(((ctx.an.timecost && ctx.an.timecost.netMode) || 'aon') === 'aoa' ? 'timecost.nd_tag_aoa' : 'timecost.nd_tag_aon')}</span> : null}</span>;
