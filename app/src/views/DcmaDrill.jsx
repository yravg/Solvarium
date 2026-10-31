import React from 'react';
import { tr } from '../i18n/index.js';

// Validation tab · DCMA drill-down (F24): one check row that opens a table of its failing items
// (runHealth's `items`: { item, name, wbs, value, unit, threshold }). A click on an activity opens it in the Gantt.
const mono = "var(--font-mono)";
const COLS = '84px minmax(0, 1fr) minmax(0, 0.7fr) minmax(0, 1fr)';

/** 'Total float 62 d, limit 44 d' style text for one failing item. */
export const itemValue = i => {
  if (i.value == null || i.value === '') return '—';
  const lim = i.threshold == null ? '' : ', ' + tr('validation.dcma_limit', { v: i.threshold });
  return i.value + ' ' + i.unit + lim;
};

export default function DcmaDrill({ row, open, onToggle, onAct, children }) {
  const items = row.items || [];
  return (
    <div data-testid={'dcma-check-' + row.key} style={{ borderBottom: '1px dotted var(--line)' }}>
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => onToggle(row.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(row.key); } }}
        style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '5px 0', cursor: 'pointer' }}>
        {children}
        <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)', alignSelf: 'center' }}>{open ? '▾' : '▸'}</span>
      </div>
      {open ? (
        <div data-testid="dcma-drill-table" style={{ margin: '0 0 8px 28px', fontSize: 11, border: '1px solid var(--line)', borderRadius: 6, overflow: 'hidden' }}>
          {items.length ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '4px 8px', background: 'var(--card)', fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>
                <span>{tr('validation.dcma_id')}</span><span>{tr('validation.dcma_name')}</span><span>WBS</span><span>{tr('validation.dcma_value')}</span>
              </div>
              {items.map(i => (
                <div key={i.item} data-testid="dcma-drill-row" title={tr('validation.dcma_open_in_gantt')} onClick={() => onAct(i.item)}
                  style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '4px 8px', borderTop: '1px solid var(--line)', cursor: 'pointer' }}>
                  <span style={{ fontFamily: mono }}>{i.item}</span><span>{i.name}</span><span style={{ color: 'var(--muted)' }}>{i.wbs || '—'}</span>
                  <span style={{ fontFamily: mono, color: row.color }}>{itemValue(i)}</span>
                </div>
              ))}
            </>
          ) : (
            <div data-testid="dcma-drill-empty" style={{ padding: '6px 8px', color: 'var(--muted)' }}>
              {row.mark === 'PASS' ? tr('validation.dcma_none_fail') : tr('validation.dcma_no_list', { reason: row.message })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
