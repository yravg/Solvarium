import React, { useMemo, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import { buildUsageSpreadsheet, applyManualPeriodUnit } from './dockPanes.ts';
import '../windows/p6Wave3b.css';

addStrings(w3b);

export interface UsageSpreadsheetPaneProps {
  app: Record<string, any>;
}

export default function UsageSpreadsheetPane({ app }: UsageSpreadsheetPaneProps) {
  const [mode, setMode] = useState('activities');
  const [metric, setMetric] = useState('remaining');
  const [status, setStatus] = useState('');
  const dd = app.displayData ? app.displayData() : null;
  const locked = (() => { try { return app.wsApi().role() === 'viewer'; } catch { return false; } })();
  const sheet: { columns: any[]; rows: any[]; totals: number[] } = useMemo(() => buildUsageSpreadsheet(app.project, dd, { mode, metric }), [app.project, dd, mode, metric]);

  const onEditCell = (rowKey: string, bucketIdx: number, raw: string) => {
    if (locked || !app.project) return;
    const res = applyManualPeriodUnit(app.project, rowKey, bucketIdx, raw);
    try {
      app.wsApi().commit(res.project, `Edit usage ${rowKey} W${bucketIdx + 1}`);
      setStatus(`${rowKey} W${bucketIdx + 1} = ${res.value}h`);
    } catch {
      setStatus('Error');
    }
  };

  return (
    <div className="p6w3-wrap" data-testid="p6bp-sheet-pane" data-feature="PXO36">
      <div className="p6w3-acts">
        <select className="p6w3-select" value={mode} onChange={(e) => setMode(e.target.value)} data-testid="p6bp-sheet-mode">
          <option value="activities">{tr('ws.w3b.sheet_act')}</option>
          <option value="resources">{tr('ws.w3b.sheet_res')}</option>
        </select>
        <select className="p6w3-select" value={metric} onChange={(e) => setMetric(e.target.value)} data-testid="p6bp-sheet-metric">
          <option value="remaining">{tr('ws.w3b.metric_rem')}</option>
          <option value="budgeted">{tr('ws.w3b.metric_bud')}</option>
          <option value="actual">{tr('ws.w3b.metric_act')}</option>
          <option value="cumulative">{tr('ws.w3b.metric_cum')}</option>
        </select>
        {status ? <span className="p6w3-pill ok" data-testid="p6bp-sheet-status">{status}</span> : null}
      </div>
      <table className="p6w3-tbl" data-testid="p6bp-sheet-table">
        <thead>
          <tr>
            <th>{tr('ws.w3b.col_id')}</th>
            <th>{tr('ws.w3b.col_name')}</th>
            <th>{tr('ws.w3b.col_total')}</th>
            {sheet.columns.map((c) => <th key={c.index} className="p6w3-mono">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((r) => (
            <tr key={r.key}>
              <td className="p6w3-mono">{r.id}</td>
              <td>{r.name}</td>
              <td className="p6w3-mono"><b>{r.total}</b></td>
              {r.cells.map((c: any) => (
                <td key={c.index} className="p6w3-mono">
                  {c.editable && !locked ? (
                    <input
                      type="number"
                      className="p6w3-sheet-cell"
                      defaultValue={c.value}
                      data-testid={`p6bp-cell-${r.id}-${c.index}`}
                      onBlur={(e) => {
                        if (Number(e.target.value) !== c.value) onEditCell(r.key, c.index, e.target.value);
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    />
                  ) : (
                    <span>{c.value}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2}>{tr('ws.w3b.period_totals')}</th>
            <th className="p6w3-mono">{Math.round(sheet.rows.reduce((acc, r) => acc + r.total, 0) * 10) / 10}</th>
            {sheet.totals.map((v, i) => <th key={i} className="p6w3-mono">{v}</th>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
