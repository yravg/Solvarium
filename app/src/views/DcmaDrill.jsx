import React from 'react';
import { tr } from '../i18n/index.js';
import { keyActivate } from '../util/keyActivate.js';

// Validation tab · DCMA drill-down (F24): one check row that opens a table of its failing items
// (runHealth's `items`: { item, name, wbs, value, unit, threshold }). A click on an activity opens it in the Gantt.

/** 'Total float 62 d, limit 44 d' style text for one failing item. */
export const itemValue = i => {
  if (i.value == null || i.value === '') return '—';
  const lim = i.threshold == null ? '' : ', ' + tr('validation.dcma_limit', { v: i.threshold });
  return i.value + ' ' + i.unit + lim;
};

export default function DcmaDrill({ row, open, onToggle, onAct, children }) {
  const items = row.items || [];
  const onKey = (e, act) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } };
  return (
    <div className="vld-check" data-testid={'dcma-check-' + row.key} data-mark={row.mark}>
      <div className="vld-tr" role="button" tabIndex={0} aria-expanded={open} onClick={() => onToggle(row.key)} onKeyDown={e => onKey(e, () => onToggle(row.key))}>
        {children}
        <span className="vld-chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </div>
      {open ? (
        <div className="vld-drill" data-testid="dcma-drill-table">
          {items.length ? (
            <>
              <div className="vld-drill-grid">
                <span>{tr('validation.dcma_id')}</span><span>{tr('validation.dcma_name')}</span><span>WBS</span><span>{tr('validation.dcma_value')}</span>
              </div>
              {items.map(i => (
                <div key={i.item} className="vld-drill-row" data-testid="dcma-drill-row" role="button" tabIndex={0} title={tr('validation.dcma_open_in_gantt')} onClick={() => onAct(i.item)} onKeyDown={e => onKey(e, () => onAct(i.item))}>
                  <span>{i.item}</span><span>{i.name}</span><span style={{ color: 'var(--muted)' }}>{i.wbs || '—'}</span>
                  <span style={{ color: row.color }}>{itemValue(i)}</span>
                </div>
              ))}
            </>
          ) : (
            <div data-testid="dcma-drill-empty" style={{ color: 'var(--muted)' }}>
              {row.mark === 'PASS' ? tr('validation.dcma_none_fail') : tr('validation.dcma_no_list', { reason: row.message })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
