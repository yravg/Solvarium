import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { selectedIds } from '../shell/adapter.js';
import { pickedActivity, summaryTable } from './w4.js';

const UNIT_ROW = { labor: 'ws.p6bp4.row_labor', nonlabor: 'ws.p6bp4.row_non', duration: 'ws.p6bp4.row_dur' };
const COST_ROW = { laborCost: 'ws.p6bp4.row_labor_c', nonlaborCost: 'ws.p6bp4.row_non_c' };
const DATE_ROW = { start: 'ws.p6bp4.row_start', finish: 'ws.p6bp4.row_finish' };
const UNIT_COL = { budget: 'ws.p6bp4.col_bud', actual: 'ws.p6bp4.col_act', remain: 'ws.p6bp4.col_rem', pct: 'ws.p6bp4.col_pct', at: 'ws.p6bp4.col_at', var: 'ws.p6bp4.col_var' };
const DATE_COL = { planned: 'ws.p6bp4.col_plan', actual: 'ws.p6bp4.col_act', remaining: 'ws.p6bp4.col_rem' };

function text(mode, col, v, fmt) {
  if (v == null || v === '') return '';
  if (mode === 'dates') return fmt ? fmt(v) : String(v);
  if (col === 'pct') return v + ' %';
  return String(v);
}

export default function Summary({ app }) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [mode, setMode] = useState('units');
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const table = summaryTable(app.project, a, mode);
  const rowKey = mode === 'dates' ? DATE_ROW : mode === 'cost' ? COST_ROW : UNIT_ROW;
  const colKey = mode === 'dates' ? DATE_COL : UNIT_COL;
  const fmt = app.fmtDate ? (d) => app.fmtDate(d) : null;
  return (
    <div className="p6bp4" data-testid="p6bp4-summary">
      <div className="p6bp-actions" role="radiogroup" aria-label={tr('ws.p6bp4.mode_units')}>
        {[['units', 'ws.p6bp4.mode_units'], ['cost', 'ws.p6bp4.mode_cost'], ['dates', 'ws.p6bp4.mode_dates']].map(([id, key]) => (
          <label key={id}><input type="radio" name="p6bp4-sum" data-testid={'p6bp4-sum-' + id} checked={mode === id} onChange={() => setMode(id)} />{tr(key)}</label>
        ))}
      </div>
      <table className="ws-bp-table" data-testid="p6bp4-sum-grid">
        <thead><tr><th />{table.columns.map(c => <th key={c}>{tr(colKey[c])}</th>)}</tr></thead>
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
