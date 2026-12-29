import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { pickedActivity } from './w4.ts';
import { baselineOf, formatMoney, summaryLive } from './w13b.ts';

addStrings(extra);

export interface SummaryProps {
  app: Record<string, any>;
}

const UNIT_ROW: Record<string, string> = { labor: 'ws.p6bp4.row_labor', nonlabor: 'ws.p6bp4.row_non', duration: 'ws.p6bp4.row_dur' };
const COST_ROW: Record<string, string> = { laborCost: 'ws.p6bp4.row_labor_c', nonlaborCost: 'ws.p6bp4.row_non_c', materialCost: 'ws.p6bp13b.row_mat', expenses: 'ws.p6bp13b.row_exp', total: 'ws.p6bp13b.row_total' };
const DATE_ROW: Record<string, string> = { start: 'ws.p6bp4.row_start', finish: 'ws.p6bp4.row_finish' };
const UNIT_COL: Record<string, string> = { budget: 'ws.p6bp4.col_bud', actual: 'ws.p6bp4.col_act', remain: 'ws.p6bp4.col_rem', pct: 'ws.p6bp4.col_pct', at: 'ws.p6bp4.col_at', var: 'ws.p6bp4.col_var' };
const DATE_COL: Record<string, string> = { current: 'ws.p6bp13b.col_current', original: 'ws.p6bp13b.col_original', actual: 'ws.p6bp13b.col_actual', remEarly: 'ws.p6bp13b.col_reme', remLate: 'ws.p6bp13b.col_reml', early: 'ws.p6bp13b.col_early', late: 'ws.p6bp13b.col_late', baseline: 'ws.p6bp13b.col_base' };

function text(mode: string, col: string, v: unknown, fmt: ((d: any) => string) | null): string {
  if (v == null || v === '') return '';
  if (mode === 'dates') return fmt ? fmt(v) : String(v);
  if (col === 'pct') return v + ' %';
  if (mode === 'cost') return formatMoney(v);
  return String(v);
}

export default function Summary({ app }: SummaryProps) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [mode, setMode] = useState<'units' | 'cost' | 'dates'>('units');
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const table: { columns: string[]; rows: Array<{ id: string; cells: any[] }> } = summaryLive(app.project, a, mode, baselineOf(app.project, a.id, app.baseline));
  const rowKey = mode === 'dates' ? DATE_ROW : mode === 'cost' ? COST_ROW : UNIT_ROW;
  const colKey = mode === 'dates' ? DATE_COL : UNIT_COL;
  const fmt = app.fmtDate ? (d: any) => app.fmtDate(d) : null;
  const prefs = app.wsApi && app.wsApi().prefs ? app.wsApi().prefs('P6BP') : null;
  const sumW = prefs ? prefs.get('plfSummary', null) : null;
  const bag = mode === 'dates' ? (sumW && sumW.dates) : mode === 'cost' ? (sumW && sumW.cost) : null;
  return (
    <div className="p6bp4" data-testid="p6bp4-summary">
      <div className="p6bp-actions" role="radiogroup" aria-label={tr('ws.p6bp4.mode_units')}>
        {([['units', 'ws.p6bp4.mode_units'], ['cost', 'ws.p6bp4.mode_cost'], ['dates', 'ws.p6bp4.mode_dates']] as const).map(([id, key]) => (
          <label key={id}><input type="radio" name="p6bp4-sum" data-testid={'p6bp4-sum-' + id} checked={mode === id} onChange={() => setMode(id)} />{tr(key)}</label>
        ))}
      </div>
      <table className="ws-bp-table" data-testid="p6bp4-sum-grid">
        <thead><tr><th />{table.columns.map((c, i) => <th key={c} style={bag && bag['COL' + i] ? { width: bag['COL' + i] + 'px' } : undefined}>{tr(colKey[c])}</th>)}</tr></thead>
        <tbody>
          {table.rows.map(r => (
            <tr key={r.id} data-testid={'p6bp4-sum-' + r.id}>
              <th scope="row">{tr(rowKey[r.id])}</th>
              {r.cells.map((v, i) => <td key={table.columns[i]}>{text(mode, table.columns[i], v, fmt)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
