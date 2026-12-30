import React, { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { computeForensicDrag, forensicDragCsv } from '../../../analysis/forensics/dragAnalysis.ts';
import { download } from '../../../analysis/forensics/xlsx.ts';
import { sgn } from '../../../analysis/forensics/rev.ts';
import { tr } from '../../../i18n/index.js';
import { showInGantt } from './Compare.tsx';

export default function ForensicsDragPanel({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const [mode, setMode] = useState<'cpm' | 'airl'>('cpm');
  const [critOnly, setCritOnly] = useState(true);

  const summary = useMemo(() => {
    try {
      return computeForensicDrag(ctx.project, { mode, order: ctx.order });
    } catch {
      return null;
    }
  }, [ctx.project, ctx.order, mode]);

  const rows = useMemo(() => {
    if (!summary) return [];
    const list = critOnly ? summary.rows.filter(r => r.critical || r.dragWd !== 0) : summary.rows;
    return list.slice(0, 40);
  }, [summary, critOnly]);

  const fmtCost = (n: number): string => {
    if (!summary || !Number.isFinite(n) || n <= 0) return '—';
    return `${summary.currency}${Math.round(n).toLocaleString('en-US')}`;
  };

  const DG = 'minmax(0,1.4fr) 52px 52px 68px 68px 66px 96px minmax(0,1.2fr)';

  return (
    <div className="panel fx-wide" data-testid="fx-drag-panel">
      <div className="ph">
        <span className="lbl">{tr('forensics.drag_title')}</span>
        <span className="tag sm ink">{mode.toUpperCase()}</span>
        <span className="cap">{tr('forensics.drag_caption')}</span>
        <div style={{ flexGrow: 1 }} />
        <div className="seg">
          <button type="button" className={'pill' + (mode === 'cpm' ? ' on' : '')} onClick={() => setMode('cpm')} data-testid="fx-drag-mode-cpm">{tr('forensics.drag_cpm')}</button>
          <button type="button" className={'pill' + (mode === 'airl' ? ' on' : '')} onClick={() => setMode('airl')} data-testid="fx-drag-mode-airl">{tr('forensics.drag_airl')}</button>
        </div>
        <button type="button" className={'btn ghost sm' + (critOnly ? ' cream-on' : '')} onClick={() => setCritOnly(v => !v)} data-testid="fx-drag-filter">
          {critOnly ? tr('forensics.drag_crit_only') : tr('forensics.drag_all_acts')}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          disabled={!summary}
          onClick={() => summary && download('critical-path-drag.csv', forensicDragCsv(summary), 'text/csv')}
          data-testid="fx-drag-csv"
        >
          {tr('shell.ext_csv')}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          disabled={!summary}
          onClick={() => summary && download('critical-path-drag.json', JSON.stringify(summary, null, 2) + '\n', 'application/json')}
          data-testid="fx-drag-json"
        >
          {tr('forensics.claims_json')}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          disabled={!summary || !rows.length}
          onClick={() => summary && showInGantt(ctx, rows.filter(r => r.critical).map(r => r.id), tr('forensics.drag_title'))}
          data-testid="fx-drag-gantt"
        >
          {tr('forensics.show_in_gantt')}
        </button>
        <button type="button" className="btn ghost sm" onClick={() => ctx.go('drag')} data-testid="fx-drag-open-lab">
          {tr('forensics.drag_open_lab')}
        </button>
      </div>

      {!summary ? (
        <div className="foot">{tr('forensics.drag_empty')}</div>
      ) : (
        <>
          <div className="fx-totals" data-testid="fx-drag-kpis">
            <span>{tr('forensics.drag_kpi_crit', { n: summary.criticalCount })}</span>
            <span><b>{tr('forensics.drag_kpi_total', { v: summary.totalDragWd, u: summary.unit })}</b></span>
            <span>{tr('forensics.drag_kpi_rate', { v: summary.dayCost > 0 ? `${summary.currency}${summary.dayCost.toLocaleString('en-US')}/d` : '—' })}</span>
            <span><b>{tr('forensics.drag_kpi_cost', { v: summary.totalDragCost > 0 ? fmtCost(summary.totalDragCost) : '—' })}</b></span>
          </div>
          <div className="fx-attr-wrap">
            <div className="r h" style={{ gridTemplateColumns: DG, minWidth: 640 }}>
              <span>{tr('forensics.activity')}</span>
              <span style={{ textAlign: 'right' }}>{tr('forensics.dur')}</span>
              <span style={{ textAlign: 'right' }}>TF</span>
              <span style={{ textAlign: 'right' }}>{tr('forensics.drag_col_with')}</span>
              <span style={{ textAlign: 'right' }}>{tr('forensics.drag_col_zero')}</span>
              <span style={{ textAlign: 'right' }}>{tr('forensics.drag_col_drag')}</span>
              <span style={{ textAlign: 'right' }}>{tr('forensics.drag_col_cost')}</span>
              <span>{tr('forensics.drag_col_bound')}</span>
            </div>
            <div data-testid="fx-drag-table">
              {rows.map(r => (
                <div key={r.id} className="r" style={{ gridTemplateColumns: DG, minWidth: 640 }} data-testid={'fx-drag-row-' + r.id}>
                  <span title={`${r.id} ${r.name}`}><b>{r.id}</b> {r.name}</span>
                  <span className="num" style={{ textAlign: 'right' }}>{r.dur}d</span>
                  <span className="num" style={{ textAlign: 'right' }}>{r.floatWd}d</span>
                  <span className="num" style={{ textAlign: 'right' }}>{r.withFinish}{summary.unit}</span>
                  <span className="num" style={{ textAlign: 'right' }}>{r.withoutFinish}{summary.unit}</span>
                  <span className={'num ' + (r.dragWd > 0 ? 'up' : r.dragWd < 0 ? 'dn' : 'mut')} style={{ textAlign: 'right', fontWeight: 600 }}>
                    {sgn(r.dragWd)}{summary.unit}
                  </span>
                  <span className={'num ' + (r.dragCost > 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>
                    {fmtCost(r.dragCost)}
                  </span>
                  <span className="cap" title={r.note}>{r.note}</span>
                </div>
              ))}
              {!rows.length ? <div className="foot">{tr('forensics.drag_empty')}</div> : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
