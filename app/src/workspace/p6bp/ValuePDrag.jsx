import React, { useMemo, useState } from 'react';
import { selectedIds } from '../shell/adapter.js';
import { pickedActivity } from './w4.js';
import {
  computeActivityValueImpact,
  evaluateProjectValue,
  evaluateValueDistribution,
} from '../../analysis/value/valueFunction.js';

const fmtMoney = (n) => {
  const v = Number(n) || 0;
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}k`;
  return `${sign}$${Math.round(abs)}`;
};

export default function ValuePDrag({ app }) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [preview, setPreview] = useState(null);
  const cpm = app.leveled && app.leveled.ok ? app.leveled : app.baseline;

  const data = useMemo(() => {
    if (!app.project) return null;
    const evalNow = evaluateProjectValue(app.project, cpm);
    const dist = evaluateValueDistribution(app.project, cpm, {}, { iterations: 80 });
    const impact = computeActivityValueImpact(app.project, cpm);
    return { evalNow, dist, impact };
  }, [app.project, cpm]);

  if (!data || !a) {
    return <div className="p6bp-locked" data-testid="p6bp-value-empty" data-screen="S03" data-feature="SDV18">Select a single activity in the Gantt to inspect DRAG, CI, pDRAG, and Value Impact.</div>;
  }

  const row = data.impact.rows.find((r) => r.id === a.id) || {
    dragWd: 0, ci: 0, pDragWd: 0, valuePerDay: data.impact.valuePerDay, deltaV: 0, accelNetRoi: 0, bufferShareWd: 0, isValueCritical: false,
  };

  return (
    <div className="p6bp4" data-testid="p6bp-value-strip" data-screen="S03" data-feature="SDV18">
      <div className="p6bp-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span><b>{a.id}</b> {a.name}</span>
        <span>{`Project E[V]: ${fmtMoney(data.dist.expectedV)}`}</span>
        <span>{`Buffer: ${data.dist.bufferConsumedPct}% (${data.dist.bufferZone})`}</span>
        <button
          type="button"
          className="btn sm"
          data-testid="p6bp-propose-accel"
          data-feature="SDV19"
          onClick={() => setPreview({ actId: a.id, netRoi: row.accelNetRoi, pDragWd: row.pDragWd })}
        >
          Propose -1d Acceleration
        </button>
        {app.wsOpen ? (
          <button type="button" className="btn sm ghost" data-testid="p6bp-open-f222" onClick={() => app.wsOpen('F222')}>
            Open F222 Value &amp; SDPM
          </button>
        ) : null}
      </div>
      <table className="ws-bp-table" data-testid="p6bp-value-table">
        <thead>
          <tr><th>DRAG (d)</th><th>CI</th><th>pDRAG (d)</th><th>Vd ($/d)</th><th>Expected dV ($)</th><th>1d Accel ROI</th><th>Buffer Share (d)</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>{row.dragWd}</td>
            <td>{row.ci.toFixed(2)}</td>
            <td><b>{row.pDragWd}</b></td>
            <td>{fmtMoney(row.valuePerDay)}</td>
            <td><b>{fmtMoney(row.deltaV)}</b></td>
            <td>{fmtMoney(row.accelNetRoi)}</td>
            <td>{row.bufferShareWd}</td>
          </tr>
        </tbody>
      </table>
      {preview ? (
        <div className="ws-bp-stamp" data-testid="p6bp-accel-preview">
          {`Preview only (non-mutating): -1d on ${preview.actId} (pDRAG ${preview.pDragWd}d) -> est. net payoff ${fmtMoney(preview.netRoi)}.`}
        </div>
      ) : null}
    </div>
  );
}
