import React from 'react';
import type { ReactElement } from 'react';
import { DG, boxInView } from '../../../analysis/timecost/network.ts';
import type { ViewRect } from '../../../analysis/timecost/network.ts';
import { idxDate } from '../../../analysis/timecost/model.js';
import { progressAt } from '../../../analysis/timecost/playback.ts';
import { tr } from '../../../i18n/index.js';

export interface DiagramGraphProps {
  dg: Record<string, any>;
  mode: string;
  play: number | null;
  trace: Set<string> | null;
  view: ViewRect | null;
  res: Record<string, any>;
  sel: string | null | undefined;
  pick: (id: string) => void;
  dd: number | null;
  day0: string;
}

export interface NodeCardProps {
  ctx: {
    showInGantt?: (ids: string[], label: string) => void;
    refAgent?: (ids: string[]) => void;
  };
  a: {
    id: string;
    name: string;
    dur: number;
    status?: string;
    req?: Record<string, number>;
    preds?: Array<{ id: string; type?: string; lag?: number }>;
  };
  res: { S: Record<string, number>; F: Record<string, number>; TF: Record<string, number> };
  drv: Set<string> | null;
  day0: string;
  resName: Map<string, string>;
  succs: string;
  onClose: () => void;
}

// Time–Cost · Network, "Diagram" style: the NetworkAON / NetworkAOA boards drawn from the real layout (diagramAON / diagramAOA).
// Same props and test ids as the time-scaled Graph in Network.tsx (tc-aon / tc-aoa, data-node / data-arrow), so selection, trace,
// playback, windowing and SVG / PNG export work the same way.
const RED = '#C2410C', CRIT_TXT = '#B63A20', INK = '#171717', MUTED = '#6B6B6B', GREY = '#636363';
const MONO = 'var(--font-mono)';
const trunc = (s: string | undefined, n: number): string => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

export function DiagramGraph({ dg, mode, play, trace, view, res, sel, pick, dd, day0 }: DiagramGraphProps): ReactElement {
  const dim = (id: string): number => (trace && !trace.has(id) ? 0.15 : 1);
  const seen = view ? (x0: number, x1: number, y0: number, y1: number) => boxInView(x0, x1, y0, y1, view) : () => true;
  const markers = <defs>
    <marker id="dg-ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill={RED} /></marker>
    <marker id="dg-ag" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill={MUTED} /></marker>
    <marker id="dg-ak" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill={GREY} /></marker>
  </defs>;
  const frame = { width: Math.round(dg.W * dg.zoom), height: Math.round(dg.H * dg.zoom), viewBox: `0 0 ${dg.W} ${dg.H}`, style: { display: 'block', fontFamily: MONO } };

  if (mode === 'aoa') {
    const R = DG.EV_R, pos = dg.pos as Map<number, { x: number; y: number }>;
    const line = (a: { x: number; y: number }, b: { x: number; y: number }) => { const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len; return { x1: a.x + ux * (R + 1), y1: a.y + uy * (R + 1), x2: b.x - ux * (R + 2), y2: b.y - uy * (R + 2) }; };
    const label = (e: { kind: string; id?: string; dur?: number; label?: string }): string => (e.kind === 'arrow' ? e.id + ' · ' + e.dur : e.label ? (/^FS-\d+$/.test(e.label) ? tr('timecost.nd_lead', { n: e.label.slice(3) }) : e.label) : tr('timecost.nd_dummy'));
    const edges = dg.edges as Array<Record<string, any>>;
    return (
      <svg {...frame} data-testid="tc-aoa" data-windowed={view ? 1 : 0} data-style="diagram">
        {markers}
        {edges.filter(e => e.kind === 'dummy').map((e, i) => {
          const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b || !seen(a.x, b.x, a.y, b.y)) return null; const l = line(a, b);
          return <g key={'d' + i} data-dummy-g="1"><line {...l} stroke={GREY} strokeWidth="1.4" strokeDasharray="6 5" markerEnd="url(#dg-ak)" data-dummy="1" />
            {Math.hypot(l.x2 - l.x1, l.y2 - l.y1) >= 90 || e.label ? <text x={(l.x1 + l.x2) / 2} y={(l.y1 + l.y2) / 2 - 7} fontSize="11" textAnchor="middle" fill="var(--text-2)" stroke="var(--panel)" strokeWidth="3" paintOrder="stroke">{label(e as any)}</text> : null}</g>;
        })}
        {edges.filter(e => e.kind === 'arrow').map(e => {
          const a = pos.get(e.from), b = pos.get(e.to), s = sel === e.id; if (!a || !b) return null; if (!s && !seen(a.x, b.x, a.y, b.y)) return null;
          const l = line(a, b), stroke = e.done ? 'var(--line-2)' : e.crit ? RED : GREY;
          return (
            <g key={e.id} onClick={() => pick(e.id)} style={{ cursor: 'pointer' }} opacity={dim(e.id)} data-arrow={e.id}>
              <line {...l} stroke="transparent" strokeWidth="12" />
              <line {...l} stroke={stroke} strokeWidth={s ? 4 : e.crit ? 2 : 1.4} markerEnd={e.crit && !e.done ? 'url(#dg-ar)' : 'url(#dg-ak)'} />
              <text x={(l.x1 + l.x2) / 2} y={(l.y1 + l.y2) / 2 - 7} fontSize="11" textAnchor="middle" fill={e.crit && !e.done ? CRIT_TXT : 'var(--text-2)'} fontWeight={s ? 700 : 400} stroke="var(--panel)" strokeWidth="3" paintOrder="stroke">{label(e as any)}</text>
              <title>{e.id + ' ' + e.name}</title>
            </g>);
        })}
        {(dg.events as Array<{ n: number; x: number; y: number; dd?: boolean }>).map(e => seen(e.x, e.x, e.y, e.y) ? <g key={e.n} data-event={e.n}><circle cx={e.x} cy={e.y} r={R} fill="var(--surface)" stroke={e.dd ? RED : INK} strokeWidth="1.6" /><text x={e.x} y={e.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill={INK}>{e.n}</text></g> : null)}
      </svg>);
  }

  const { CARD_W: W, CARD_H: H, TOP } = DG;
  const cards = dg.cards as Array<Record<string, any>>;
  const card = new Map(cards.map(c => [c.id as string, c]));
  const ddX = dd != null ? DG.X0 + (dd - dg.g0) * DG.PXWD : null, playX = play != null ? DG.X0 + (play - dg.g0) * DG.PXWD : null;
  return (
    <svg {...frame} data-testid="tc-aon" data-windowed={view ? 1 : 0} data-style="diagram">
      {markers}
      <g data-testid="tc-date-axis">{(dg.ticks as Array<{ t: number; x: number }>).map(k => <g key={k.t}><line x1={k.x} y1={TOP - 4} x2={k.x} y2={dg.H - 10} stroke="var(--card-2)" /><text x={k.x + 3} y={TOP - 10} fontSize="10" fill={MUTED}>wd {k.t}</text></g>)}</g>
      {ddX != null && ddX >= DG.X0 - 1 ? <g><line x1={ddX} y1={TOP - 4} x2={ddX} y2={dg.H - 10} stroke={RED} strokeDasharray="3 3" /><text x={ddX + 3} y={dg.H - 14} fontSize="9" fill="var(--bad)">{tr('timecost.data_date')}</text></g> : null}
      {playX != null ? <g data-testid="tc-play-line" data-t={play}><line x1={playX} y1={TOP - 4} x2={playX} y2={dg.H - 10} stroke={RED} strokeWidth="2" /><text x={playX + 3} y={TOP + 6} fontSize="9" fontWeight="600" fill="var(--bad)">{idxDate(day0, play, { short: true, time: false })}</text></g> : null}
      {(dg.links as Array<{ from: string; to: string; type: string; lag: number; crit?: boolean }>).map((l, i) => {
        const a = card.get(l.from), b = card.get(l.to); if (!a || !b) return null;
        const ax = l.type[0] === 'S' ? a.x : a.x + W, bx = l.type[1] === 'S' ? b.x : b.x + W, ay = a.y + H / 2, by = b.y + H / 2;
        if (!seen(ax, bx, ay, by)) return null;
        // forward links curve (board); when the successor's edge is not clear of the predecessor's, step around through the gap between the rows
        const fwd = bx - ax >= 40, gap = (DG.ROW - H) / 2, gy = by > ay ? a.y + H + gap : a.y - gap;
        const d = Math.abs(by - ay) < 1 && bx > ax ? `M${ax} ${ay} L${bx} ${by}` : fwd ? `M${ax} ${ay} C ${ax + 30} ${ay}, ${bx - 30} ${by}, ${bx} ${by}` : `M${ax} ${ay} L${ax + 14} ${ay} L${ax + 14} ${gy} L${bx - 14} ${gy} L${bx - 14} ${by} L${bx} ${by}`;
        const mx = fwd || Math.abs(by - ay) < 1 ? (ax + bx) / 2 : bx - 14, my = fwd || Math.abs(by - ay) < 1 ? (ay + by) / 2 : gy, tag = l.type !== 'FS' || l.lag ? l.type + (l.lag ? (l.lag > 0 ? '+' : '−') + Math.abs(l.lag) : '') : '';
        return <g key={i} opacity={Math.min(dim(l.from), dim(l.to))}>
          <path d={d} fill="none" strokeLinejoin="round" stroke={l.crit ? RED : MUTED} strokeWidth={l.crit ? 2 : 1.3} strokeDasharray={l.lag < 0 ? '4 3' : undefined} markerEnd={l.crit ? 'url(#dg-ar)' : 'url(#dg-ag)'} />
          {tag ? <text x={mx} y={my - 4} fontSize="10" textAnchor="middle" fill={GREY} stroke="var(--panel)" strokeWidth="3" paintOrder="stroke">{tag}</text> : null}</g>;
      })}
      {cards.map(c => {
        const s = sel === c.id; if (!s && !seen(c.x, c.x + c.w, c.y, c.y + c.h)) return null;
        const stroke = c.done ? 'var(--line-2)' : c.crit ? RED : '#A3A3A3';
        return (
          <g key={c.id} onClick={() => pick(c.id)} style={{ cursor: 'pointer' }} opacity={dim(c.id)} data-node={c.id}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="7" fill={c.done ? 'var(--card)' : 'var(--surface)'} stroke={stroke} strokeWidth={s ? 3 : c.crit && !c.done ? 1.8 : 1} />
            {play != null && !c.ms && !c.done ? <rect x={c.x} y={c.y} width={c.w * progressAt({ id: c.id, x0: c.t0, x1: c.t1 }, res as any, play)} height={c.h} rx="7" fill={c.crit ? RED : INK} opacity=".12" data-fill={c.id} pointerEvents="none" /> : null}
            <text x={c.x + 8} y={c.y + 16} fontSize="10" fill={GREY}>{c.id} · {c.dur} wd · TF {c.tf}</text>
            <text x={c.x + 8} y={c.y + 34} fontSize="12" fontWeight="600" fill="var(--ink)" style={{ fontFamily: 'var(--font-sans)' }}>{trunc(c.name, 17)}</text>
            <title>{c.id + ' ' + c.name}</title>
          </g>);
      })}
    </svg>);
}

/** Floating card for the selected activity (board: top right of the network panel). */
export function NodeCard({ ctx, a, res, drv, day0, resName, succs, onClose }: NodeCardProps): ReactElement {
  const crit = res.TF[a.id] <= 0 && a.status !== 'Complete', crew = Object.entries(a.req || {}).filter(([, n]) => n > 0).map(([r, n]) => (resName.get(r) || r) + ' ×' + n).join(' · ');
  const preds = (a.preds || []).map(p => p.id + ' ' + (p.type || 'FS') + (p.lag ? (p.lag > 0 ? '+' : '−') + Math.abs(p.lag) : '')).join(', ');
  const row = (k: string, v: string, mono?: boolean): ReactElement => <React.Fragment key={k}><span style={{ fontFamily: MONO, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: MUTED, alignSelf: 'baseline' }}>{k}</span><span className={mono ? 'mono' : undefined} style={{ minWidth: 0 }}>{v || '—'}</span></React.Fragment>;
  return (
    <div data-testid="tc-net-sel" style={{ position: 'absolute', right: 14, top: 60, width: 290, boxSizing: 'border-box', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: '0 10px 30px -18px rgba(20,40,32,.55)', zIndex: 2 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b className="mono" style={{ fontSize: 11, color: MUTED }} data-testid="tc-net-card-id">{a.id}</b><b style={{ fontSize: 14, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</b><div style={{ flexGrow: 1 }} />
        {a.status === 'Complete' ? <span className="tag">{tr('timecost.nd_complete')}</span> : crit ? <span className="tag" style={{ background: 'var(--bad-soft)', borderColor: RED, color: CRIT_TXT }}>{tr('timecost.critical')}</span> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '5px 8px', fontSize: 12 }}>
        {row(tr('timecost.nd_start'), idxDate(day0, res.S[a.id], { time: false }), true)}
        {row(tr('timecost.nd_finish'), idxDate(day0, a.dur === 0 ? res.S[a.id] : res.F[a.id], { finish: a.dur !== 0, time: false }), true)}
        {row(tr('timecost.nd_total_float'), res.TF[a.id] + ' wd' + (drv && drv.has(a.id) ? ' · ' + tr('timecost.nd_driving') : ''), true)}
        {row(tr('timecost.nd_crew'), crew)}
        {row(tr('timecost.nd_preds'), preds, true)}
        {row(tr('timecost.nd_succs'), succs, true)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
        {ctx.showInGantt ? <button className="btn ghost sm" type="button" style={{ paddingLeft: 0 }} onClick={() => ctx.showInGantt!([a.id], a.id)} data-testid="tc-net-gantt">{tr('timecost.show_in_gantt')}</button> : null}
        {ctx.refAgent ? <button className="btn ghost sm" type="button" title={tr('timecost.ask_agent_title', { id: a.id })} onClick={() => ctx.refAgent!([a.id])} data-testid="tc-net-agent">{tr('timecost.ask_agent')}</button> : null}
        <div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" onClick={onClose} data-testid="tc-net-clear">{tr('timecost.clear')}</button>
      </div>
    </div>);
}
