// F192 Optimize: the scatter (O-01, O-03, O-04, O-05, O-07) and the solution popover (O-06). Pure drawing over the records of
// analysis/optimize; the numbers come from solutionSet.js (axes, clusters) and solutionMetrics.js (metrics). Dots are numbered, coloured per
// scenario, ringed when ticked for compare, starred when favourite and dimmed when a filter does not match them.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { axisValue, clusterNear, clusterLabel } from '../../analysis/optimize/solutionSet.js';

export const PALETTE = ['#1f77b4', '#b45f06', '#1a7f2a', '#8250b4', '#8a6d00', '#0f7f8c']; // Explore's hues, darkened so the white dot number reads at 4.5:1; the reader can change each
export const colorFor = (colors, sid, i) => colors[sid] || PALETTE[i % PALETTE.length];
export const money = (v) => Math.round(v).toLocaleString('en-GB');
export const isoOfDay = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const kmoney = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v)));

export const axisName = (key, milestones) => (key.startsWith('ms:') ? tr('ws.opt.ax_ms', { name: (milestones.find(m => 'ms:' + m.id === key) || { name: key.slice(3) }).name }) : tr('ws.opt.ax_' + key));
const fmt = (key, v) => (key === 'endDate' ? isoOfDay(v) : key === 'cost' || key === 'direct' || key === 'idle' ? kmoney(v) : String(Math.round(v)));
const ticks = (lo, hi, n = 5) => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));

export function Scatter({ recs, axes, milestones, cluster, match, colors, scOrder, favourite, ticked, openKey, onOpen }) {
  const pts = recs.map(r => ({ r, x: axisValue(r, axes.x), y: axisValue(r, axes.y) })).filter(p => p.x != null && p.y != null);
  if (!pts.length) return null;
  const W = 560, H = 320, L = 58, B = 44, T = 14, R = 16;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const pad = (a, b) => { const s = (b - a || Math.abs(a) * 0.1 || 1) * 0.08; return [a - s, b + s]; };
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const at = new Map(pts.map(p => [p.r.key, p]));
  const dots = clusterNear(pts.map(p => p.r), { off: !cluster }).map(c => ({ c, p: at.get(c.rep.key) }));
  const label = tr('ws.opt.chart', { x: axisName(axes.x, milestones), y: axisName(axes.y, milestones) });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label} data-testid="f192-scatter" className="opt-svg">
      {ticks(x0, x1).map(v => <g key={'x' + v}><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="opt-grid" /><text x={sx(v)} y={H - B + 15} textAnchor="middle" className="opt-tick">{fmt(axes.x, v)}</text></g>)}
      {ticks(y0, y1).map(v => <g key={'y' + v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} className="opt-grid" /><text x={L - 6} y={sy(v) + 3} textAnchor="end" className="opt-tick">{fmt(axes.y, v)}</text></g>)}
      <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" className="opt-axis">{axisName(axes.x, milestones)}</text>
      <text x={12} y={(T + H - B) / 2} textAnchor="middle" className="opt-axis" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{axisName(axes.y, milestones)}</text>
      {dots.map(({ c, p }) => {
        const r = p.r, name = c.ns.length > 1 ? clusterLabel(c) : String(r.n), rad = name.length > 3 ? 18 : name.length > 1 ? 13 : 10;
        const dim = match && !c.members.some(m => match.has(m.key)), fav = c.members.some(m => m.key === favourite), on = c.members.some(m => ticked.has(m.key)), open = c.members.some(m => m.key === openKey);
        return (
          <g key={r.key} className={'opt-dot' + (dim ? ' dim' : '')} tabIndex={0} role="button" aria-pressed={open} data-testid={'f192-dot-' + r.n}
            aria-label={tr('ws.opt.dot', { name: r.scenarioName, n: name, x: fmt(axes.x, p.x), y: fmt(axes.y, p.y) })}
            onClick={() => onOpen(r.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(r.key); } }}>
            <circle cx={sx(p.x)} cy={sy(p.y)} r={rad} fill={colorFor(colors, r.scenarioId, scOrder.indexOf(r.scenarioId))} className={'opt-circle' + (on ? ' on' : '') + (open ? ' open' : '')} />
            <text x={sx(p.x)} y={sy(p.y) + 4} textAnchor="middle" className="opt-num">{name}</text>
            {fav ? <text x={sx(p.x)} y={sy(p.y) - rad - 3} textAnchor="middle" className="opt-star" aria-hidden="true">★</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

export function Popover({ rec, members, favourite, ticked, onStar, onTick, onAnalyze, onClose, canWrite }) {
  const [tab, setTab] = React.useState('overview');
  const tabs = [['overview', 'p_overview'], ['cost', 'p_cost']];
  return (
    <section className="opt-pop" role="dialog" aria-label={tr('ws.opt.sol_n', { n: rec.n }) + ' · ' + rec.scenarioName} data-testid="f192-pop">
      <header className="opt-pop-h">
        <b>{tr('ws.opt.sol_n', { n: rec.n })} · {rec.scenarioName}</b>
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
