import React, { useMemo, useState } from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.ts';
import p6bp4 from '../../i18n/ws/p6bp4.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { moneyText } from '../../util/money.ts';
import { pickedActivity } from './w4.ts';
import {
  computeActivityValueImpact,
  evaluateProjectValue,
  evaluateValueDistribution,
} from '../../analysis/value/valueFunction.ts';

addStrings(p6bp4);

export interface ValuePDragProps {
  app: Record<string, any>;
}

interface AccelPreview {
  actId: string;
  netRoi: number;
  pDragWd: number;
}

// MONEY-01: P6BP value figures render through the canonical money module (util/money.ts);
// the component-scoped helper below keys on the live project's currency code.

export default function ValuePDrag({ app }: ValuePDragProps) {
  useLocale();
  // MONEY-01: the one on-screen money notation - the project's currency code labels the amount.
  const cur = String((app && app.project && app.project.currency) || '');
  const fmtMoney = (n: unknown) => moneyText(n == null ? 0 : +n, cur);
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [preview, setPreview] = useState<AccelPreview | null>(null);
  const cpm = app.leveled && app.leveled.ok ? app.leveled : app.baseline;

  const data = useMemo(() => {
    if (!app.project) return null;
    const spec = (app.project.ext && app.project.ext.F222) || {};
    const evalNow = evaluateProjectValue(app.project, cpm, spec);
    const dist = evaluateValueDistribution(app.project, cpm, spec, { iterations: 80 });
    const impact = computeActivityValueImpact(app.project, cpm, spec);
    return { evalNow, dist, impact };
  }, [app.project, cpm]);

  if (!data || !a) {
    return <div className="p6bp-locked" data-testid="p6bp-value-empty" data-screen="S03" data-feature="SDV18">{tr('ws.p6bp4.vbp_empty')}</div>;
  }

  const row = data.impact.rows.find((r: any) => r.id === a.id) || {
    dragWd: 0, ci: 0, pDragWd: 0, valuePerDay: data.impact.valuePerDay, deltaV: 0, accelNetRoi: 0, bufferShareWd: 0, isValueCritical: false,
  };
  const bufHours = (Math.round(row.bufferShareWd * (Number(app.project.hoursPerDay) || 8) * 10) / 10).toFixed(1);

  return (
    <div className="p6bp4" data-testid="p6bp-value-strip" data-screen="S03" data-feature="SDV18">
      <div className="p6bp-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span><b>{a.id}</b> {a.name}</span>
        <span>{tr('ws.p6bp4.vbp_proj_ev', { ev: fmtMoney(data.dist.expectedV) })}</span>
        <span>{tr('ws.p6bp4.vbp_buffer', { pct: data.dist.bufferConsumedPct, zone: data.dist.bufferZone })}</span>
        <button
          type="button"
          className="btn sm"
          data-testid="p6bp-propose-accel"
          data-feature="SDV19"
          onClick={() => setPreview({ actId: a.id, netRoi: row.accelNetRoi, pDragWd: row.pDragWd })}
        >
          {tr('ws.p6bp4.vbp_propose')}
        </button>
        {app.wsOpen ? (
          <button type="button" className="btn sm ghost" data-testid="p6bp-open-f222" onClick={() => app.wsOpen('F222')}>
            {tr('ws.p6bp4.vbp_open_f222')}
          </button>
        ) : null}
      </div>
      <table className="ws-bp-table" data-testid="p6bp-value-table">
        <thead>
          <tr>
            <th>{tr('ws.p6bp4.vbp_col_drag')}</th>
            <th>{tr('ws.p6bp4.vbp_col_ci')}</th>
            <th>{tr('ws.p6bp4.vbp_col_pdrag')}</th>
            <th>{tr('ws.p6bp4.vbp_col_vd')}</th>
            <th>{tr('ws.p6bp4.vbp_col_dv')}</th>
            <th>{tr('ws.p6bp4.vbp_col_roi')}</th>
            <th>{tr('ws.p6bp4.vbp_col_buf')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{row.dragWd}</td>
            <td>{row.ci.toFixed(2)}</td>
            <td><b>{row.pDragWd}</b></td>
            <td>{fmtMoney(row.valuePerDay)}</td>
            <td><b>{fmtMoney(row.deltaV)}</b></td>
            <td>{fmtMoney(row.accelNetRoi)}</td>
            <td>{bufHours}</td>
          </tr>
        </tbody>
      </table>
      {preview && preview.actId === a.id ? (
        <div className="ws-bp-stamp" data-testid="p6bp-accel-preview">
          {tr('ws.p6bp4.vbp_preview', { id: preview.actId, pdrag: preview.pDragWd, roi: fmtMoney(preview.netRoi) })}
        </div>
      ) : null}
    </div>
  );
}
