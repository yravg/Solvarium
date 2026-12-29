import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { axisValue, axisDirection, paretoOptimal, clusterNear, clusterLabel } from '../../analysis/optimize/solutionSet.ts';

export const PALETTE: string[] = ['#1f77b4', '#b45f06', '#1a7f2a', '#8250b4', '#8a6d00', '#0f7f8c'];
const METRIC_RAMP: string[] = ['#a63a1f', '#b45f06', '#8a6d00', '#0f7f8c', '#1a7f2a'];
export const colorFor = (colors: Record<string, string>, sid: string, i: number): string => colors[sid] || PALETTE[i % PALETTE.length];
export const money = (v: number): string => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-GB') : '—');
export const isoOfDay = (d: number): string => new Date(d * 86400000).toISOString().slice(0, 10);
export const kmoney = (v: number): string => {
  const n = Number(v) || 0, s = n < 0 ? '-' : '', abs = Math.abs(n);
  if (abs >= 1e6) return s + (abs / 1e6).toFixed(abs % 1e6 ? 1 : 0) + 'M';
  if (abs >= 1e3) return s + Math.round(abs / 1e3) + 'k';
  return s + String(Math.round(abs));
};

export interface OptMilestone { id: string; name: string; }

export interface OptSolutionRec {
  key: string;
  n: number;
  scenarioId: string;
  scenarioName: string;
  finish: number;
  endDate: string;
  cost: number;
  direct: number;
  idle: number;
  utilization: number;
  critical: number;
  expectedValue?: number | null;
  sdpmSuccessProb?: number | null;
  totalPDrag?: number | null;
  [k: string]: unknown;
}

export const axisName = (key: string, milestones: OptMilestone[]): string => (key.startsWith('ms:') ? tr('ws.opt.ax_ms', { name: (milestones.find(m => 'ms:' + m.id === key) || { name: key.slice(3) }).name }) : tr('ws.opt.ax_' + key));
export const fmtAxis = (key: string, v: number): string => {
  if (key === 'endDate') return isoOfDay(v);
  if (key === 'cost' || key === 'direct' || key === 'idle' || key === 'expectedValue') return kmoney(v);
  if (key === 'sdpmSuccessProb') return Math.round(v) + '%';
  if (key === 'totalPDrag') return (Math.round(v * 10) / 10) + 'd';
  return String(Math.round(v));
};
const ticks = (lo: number, hi: number, n = 5): number[] => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));

export interface ScatterProps {
  recs: OptSolutionRec[];
  axes: { x: string; y: string; color?: string };
  milestones: OptMilestone[];
  cluster: boolean;
  match?: Set<string> | null;
  colors: Record<string, string>;
  scOrder: string[];
  favourite?: string | null;
  ticked: Set<string>;
  openKey?: string | null;
  onOpen: (key: string) => void;
}

export function Scatter({ recs, axes, milestones, cluster, match, colors, scOrder, favourite, ticked, openKey, onOpen }: ScatterProps) {
  const pts = recs.map(r => ({ r, x: axisValue(r, axes.x) as number | null, y: axisValue(r, axes.y) as number | null })).filter((p): p is { r: OptSolutionRec; x: number; y: number } => p.x != null && p.y != null);
  if (!pts.length) return null;
  const W = 560, H = 320, L = 58, B = 44, T = 14, R = 16;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const pad = (a: number, b: number): [number, number] => { const s = (b - a || Math.abs(a) * 0.1 || 1) * 0.08; return [a - s, b + s]; };
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const sx = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), sy = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const at = new Map(pts.map(p => [p.r.key, p]));
  const paretoKeys = paretoOptimal(pts.map(p => p.r), axes.x, axes.y) as string[];
  const paretoSet = new Set(paretoKeys);
  const paretoPts = paretoKeys.map(k => at.get(k)).filter((p): p is { r: OptSolutionRec; x: number; y: number } => Boolean(p));
  const colorKey = axes.color && axes.color !== 'scenario' ? axes.color : 'scenario';
  const cVals = colorKey !== 'scenario' ? pts.map(p => axisValue(p.r, colorKey) as number).filter(Number.isFinite) : [];
  const cMin = cVals.length ? Math.min(...cVals) : 0, cMax = cVals.length ? Math.max(...cVals) : 1;
  const dotFill = (r: OptSolutionRec): string => {
    if (colorKey === 'scenario') return colorFor(colors, r.scenarioId, scOrder.indexOf(r.scenarioId));
    const cv = axisValue(r, colorKey) as number;
    if (!Number.isFinite(cv)) return PALETTE[0];
    const ratio = cMax > cMin ? (cv - cMin) / (cMax - cMin) : 0.5;
    const score = (axisDirection(colorKey) as number) > 0 ? ratio : 1 - ratio;
    const idx = Math.max(0, Math.min(METRIC_RAMP.length - 1, Math.round(score * (METRIC_RAMP.length - 1))));
    return METRIC_RAMP[idx];
  };
  const clusters = clusterNear(pts.map(p => p.r), { off: !cluster }) as { rep: OptSolutionRec; ns: number[]; members: OptSolutionRec[] }[];
  const dots = clusters.map(c => ({ c, p: at.get(c.rep.key) })).filter((d): d is { c: typeof clusters[number]; p: { r: OptSolutionRec; x: number; y: number } } => Boolean(d.p));
  const label = tr('ws.opt.chart', { x: axisName(axes.x, milestones), y: axisName(axes.y, milestones) });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label} data-testid="f192-scatter" data-feature="SDV16" className="opt-svg">
      {ticks(x0, x1).map(v => <g key={'x' + v}><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="opt-grid" /><text x={sx(v)} y={H - B + 15} textAnchor="middle" className="opt-tick">{fmtAxis(axes.x, v)}</text></g>)}
      {ticks(y0, y1).map(v => <g key={'y' + v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} className="opt-grid" /><text x={L - 6} y={sy(v) + 3} textAnchor="end" className="opt-tick">{fmtAxis(axes.y, v)}</text></g>)}
      <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" className="opt-axis">{axisName(axes.x, milestones)}</text>
      <text x={12} y={(T + H - B) / 2} textAnchor="middle" className="opt-axis" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{axisName(axes.y, milestones)}</text>
      {paretoPts.length >= 2 ? (
        <polyline
          data-testid="f192-pareto-line"
          className="opt-pareto-line"
          fill="none"
          points={paretoPts.map(p => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')}
        />
      ) : null}
      {dots.map(({ c, p }) => {
        const r = p.r, name = c.ns.length > 1 ? (clusterLabel(c) as string) : String(r.n), rad = name.length > 3 ? 18 : name.length > 1 ? 13 : 10;
        const dim = match && !c.members.some(m => match.has(m.key)), fav = c.members.some(m => m.key === favourite), on = c.members.some(m => ticked.has(m.key)), open = c.members.some(m => m.key === openKey);
        const isPareto = c.members.some(m => paretoSet.has(m.key));
        return (
          <g key={r.key} className={'opt-dot' + (dim ? ' dim' : '')} tabIndex={0} role="button" aria-pressed={open} data-testid={'f192-dot-' + r.n}
            data-pareto={isPareto ? '1' : '0'}
            aria-label={tr('ws.opt.dot', { name: r.scenarioName, n: name, x: fmtAxis(axes.x, p.x), y: fmtAxis(axes.y, p.y) }) + (isPareto ? ' · ' + tr('ws.opt.pareto') : '')}
            onClick={() => onOpen(r.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(r.key); } }}>
            {isPareto ? <circle cx={sx(p.x)} cy={sy(p.y)} r={rad + 4} className="opt-pareto-ring" /> : null}
            <circle cx={sx(p.x)} cy={sy(p.y)} r={rad} fill={dotFill(r)} className={'opt-circle' + (on ? ' on' : '') + (open ? ' open' : '')} />
            <text x={sx(p.x)} y={sy(p.y) + 4} textAnchor="middle" className="opt-num">{name}</text>
            {fav ? <text x={sx(p.x)} y={sy(p.y) - rad - (isPareto ? 6 : 3)} textAnchor="middle" className="opt-star" aria-hidden="true">★</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

export interface PopoverProps {
  rec: OptSolutionRec;
  members: OptSolutionRec[];
  pareto?: boolean;
  favourite?: string | null;
  ticked: Set<string>;
  onStar: () => void;
  onTick: () => void;
  onAnalyze: () => void;
  onClose: () => void;
  canWrite: boolean;
}

export function Popover({ rec, members, pareto = false, favourite, ticked, onStar, onTick, onAnalyze, onClose, canWrite }: PopoverProps) {
  const [tab, setTab] = useState('overview');
  const tabs: [string, string][] = [['overview', 'p_overview'], ['cost', 'p_cost']];
  return (
    <section className="opt-pop" role="dialog" aria-label={tr('ws.opt.sol_n', { n: rec.n }) + ' · ' + rec.scenarioName} data-testid="f192-pop">
      <header className="opt-pop-h">
        <span className="opt-row">
          <b>{tr('ws.opt.sol_n', { n: rec.n })} · {rec.scenarioName}</b>
          {pareto ? <span className="opt-pareto-pill" data-testid="f192-pop-pareto">{tr('ws.opt.pareto')}</span> : null}
        </span>
        <button type="button" className="c4-btn" onClick={onClose} data-testid="f192-pop-close">{tr('ws.opt.close')}</button>
      </header>
      <div role="tablist" className="opt-tabs">
        {tabs.map(([k, s]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} data-testid={'f192-pop-tab-' + k}>{tr('ws.opt.' + s)}</button>)}
        <button type="button" role="tab" aria-selected="false" onClick={onAnalyze} data-testid="f192-pop-tab-analyze">{tr('ws.opt.p_analyze')}</button>
      </div>
      {tab === 'overview' ? <div data-testid="f192-pop-overview">
        <p>{tr('ws.opt.ov_line', { wd: rec.finish, date: rec.endDate })}</p>
        <p><b>{money(rec.cost)}</b></p>
        <p>{tr('ws.opt.ov_util', { u: Math.round(rec.utilization * 100), c: Math.round(rec.critical * 100) })}</p>
        {rec.expectedValue != null ? (
          <p data-testid="f192-pop-vbp">{tr('ws.opt.ov_vbp', { ev: kmoney(rec.expectedValue), prob: Math.round(rec.sdpmSuccessProb || 0), pdrag: rec.totalPDrag ?? 0 })}</p>
        ) : null}
      </div> : <table className="c4-tbl" data-testid="f192-pop-costs"><tbody>
        <tr><td>{tr('ws.opt.c_direct')}</td><td className="n">{money(rec.direct)}</td></tr>
        <tr><td>{tr('ws.opt.c_idle')}</td><td className="n">{money(rec.idle)}</td></tr>
        <tr><td>{tr('ws.opt.c_other')}</td><td className="n">{money(rec.cost - rec.direct - rec.idle)}</td></tr>
        <tr><td><b>{tr('ws.opt.c_total')}</b></td><td className="n"><b>{money(rec.cost)}</b></td></tr>
      </tbody></table>}
      {members.length > 1 ? <p className="opt-muted">{tr('ws.opt.members', { list: members.map(m => m.n).join(', ') })}</p> : null}
      <div className="opt-row">
        <button type="button" className="c4-btn" aria-pressed={favourite === rec.key} disabled={!canWrite} onClick={onStar} data-testid="f192-pop-star">{favourite === rec.key ? '★ ' + tr('ws.opt.unstar') : '☆ ' + tr('ws.opt.star')}</button>
        <label className="opt-check"><input type="checkbox" checked={ticked.has(rec.key)} onChange={onTick} data-testid="f192-pop-tick" /> {tr('ws.opt.tick')}</label>
      </div>
    </section>
  );
}
