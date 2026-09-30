import React, { useState } from 'react';
import { fmtFinish } from './common.jsx';
import { percentiles } from '../../../analysis/risk/sensitivity.js';
import { tr } from '../../../i18n/index.js';

// Risk · Benchmark S-curves (RiskBenchmark.dc.html): the finish S-curve of the whole works, SchedMate against the
// reference, with the contract and LD dates, P50/P80/P90 and the largest gap. curve = one entry of compare().curves.
const W = 396, H = 236, X0 = 40, X1 = 380, Y0 = 206, Y1 = 22;
const pc = (v) => (Math.round(v * 1000) / 10).toFixed(1) + '%';

export default function BenchmarkCurve({ curve, res, dates, startDate, toolName }) {
  const [table, setTable] = useState(false);
  const pts = curve.points, t0 = pts[0].t, t1 = pts[pts.length - 1].t, span = Math.max(1, t1 - t0);
  const x = (t) => X0 + (X1 - X0) * (t - t0) / span, y = (p) => Y0 - (Y0 - Y1) * p;
  const line = (key) => pts.map((q, i) => (i ? 'L' : 'M') + ' ' + x(q.t).toFixed(1) + ' ' + y(q[key]).toFixed(1)).join(' ');
  const band = line('ours') + ' ' + pts.slice().reverse().map(q => 'L ' + x(q.t).toFixed(1) + ' ' + y(q.ref).toFixed(1)).join(' ') + ' Z';
  const k = res.tracked.indexOf(curve.id), P = k >= 0 ? percentiles(res, k) : {};
  const ownAt = (t) => (pts.find(q => q.t >= t) || pts[pts.length - 1]).ours;
  const inside = (t) => t != null && t >= t0 && t <= t1;
  const ticks = [...new Set([t0, ...dates.map(q => q.t), P[50], P[80], P[90], t1].filter(inside))].sort((a, b) => a - b);
  const d = (t) => fmtFinish(startDate, t, 'd');
  return (
    <div className="panel" data-testid="bench-curve" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
      <div className="ph"><span className="lbl">{tr('risk.bench_scurve', { id: curve.id })}</span><span className="cap">{tr('risk.bench_overlay')}</span><div style={{ flexGrow: 1 }} />
        <button className="btn cream ghost sm" type="button" data-testid="bench-curve-toggle" onClick={() => setTable(!table)}>{tr(table ? 'risk.bench_chart' : 'risk.bench_table')}</button></div>
      {table ? (
        <div data-testid="bench-curve-table" style={{ maxHeight: 250, overflow: 'auto' }}>
          <div className="tr h" style={{ gridTemplateColumns: '70px 1fr 1fr 60px' }}><span>{tr('risk.bench_date')}</span><span>SchedMate</span><span>{toolName}</span><span>{tr('risk.bench_delta_pts')}</span></div>
          {pts.map(q => <div key={q.t} className="tr" style={{ gridTemplateColumns: '70px 1fr 1fr 60px' }}><span className="m">{fmtFinish(startDate, q.t, 'd', true)}</span><span className="n">{pc(q.ours)}</span><span className="n">{pc(q.ref)}</span><span className="n">{((q.ours - q.ref) * 100).toFixed(1)}</span></div>)}
        </div>
      ) : (
        <div style={{ padding: '6px 12px 0 6px' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }} role="img" aria-label={tr('risk.bench_scurve', { id: curve.id })}>
            {[0, 0.25, 0.5, 0.75, 1].map(p => <g key={p}><line x1={X0} y1={y(p)} x2={X1} y2={y(p)} stroke={p ? '#EFE6D4' : '#C9BDA3'} /><text x={X0 - 6} y={y(p) + 3} fontSize="9" fill="#8A8264" textAnchor="end">{p * 100}%</text></g>)}
            {dates.filter(q => inside(q.t)).map(q => (q.key === 'ld'
              ? <g key={q.key}><line x1={x(q.t)} y1="30" x2={x(q.t)} y2={Y0} stroke="#D9482B" strokeWidth="1.2" /><text x={x(q.t) + 4} y="36" fontSize="9" fill="#B23A20" fontWeight="600">{q.label}</text></g>
              : <g key={q.key}><line x1={x(q.t)} y1="14" x2={x(q.t)} y2={Y0} stroke="#B23A20" strokeDasharray="1 3" /><text x={x(q.t) + 4} y="20" fontSize="9" fill="#B23A20">{q.label}</text></g>))}
            <path d={band} fill="rgba(217,72,43,.14)" stroke="none" data-testid="bench-curve-gap" />
            <path d={line('ref')} fill="none" stroke="#D9482B" strokeWidth="2" strokeDasharray="5 3" />
            <path d={line('ours')} fill="none" stroke="#14332C" strokeWidth="2" />
            {[50, 80, 90].filter(q => inside(P[q])).map(q => <g key={q}><circle cx={x(P[q])} cy={y(ownAt(P[q]))} r="4" fill="#14332C" /><text x={x(P[q]) + 7} y={y(ownAt(P[q])) + 12} fontSize="10" fill="#14332C" fontWeight="700">P{q}</text></g>)}
            <line x1={x(curve.at)} y1={y(ownAt(curve.at))} x2={x(curve.at)} y2={Y0} stroke="#14332C" strokeDasharray="2 2" />
            <text x={x(curve.at) + (x(curve.at) < X0 + 130 ? 6 : -6)} y={y(ownAt(curve.at)) - 8} fontSize="9" fill="#B23A20" textAnchor={x(curve.at) < X0 + 130 ? 'start' : 'end'} fontWeight="600" data-testid="bench-curve-maxgap">{tr('risk.bench_max_gap', { v: curve.gap.toFixed(1), d: d(curve.at) })}</text>
            {ticks.map(t => <text key={t} x={x(t)} y="222" fontSize="9" fill="#8A8264" textAnchor="middle">{d(t)}</text>)}
            <text x={X1} y="234" fontSize="9" fill="#8A8264" textAnchor="end">{tr('risk.bench_curve_axis', { id: curve.id })}</text>
          </svg>
        </div>
      )}
      <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '4px 14px 9px', fontSize: 10.5, color: '#5C6B60' }}>
        <span className="leg"><i style={{ width: 16, height: 2, background: '#14332C', display: 'inline-block' }} />SchedMate</span>
        <span className="leg"><i style={{ width: 16, height: 0, borderTop: '2px dashed #D9482B', display: 'inline-block' }} />{toolName}</span>
        <span className="leg"><i style={{ width: 14, height: 9, background: 'rgba(217,72,43,.14)', display: 'inline-block' }} />{tr('risk.bench_gap')}</span>
      </div>
    </div>
  );
}
