// Resource Assignment Columns (P6BP-212). > and < stay disabled until that side has a pick.
import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { gridCatalogue, loadGridColumns, saveGridColumns } from './catalogue.js';
import { columnMoves, moveColumn, resourceGroups } from './w13b.js';

addStrings(strings);

const box = { border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', borderRadius: 8, padding: 8, marginTop: 8 };

export default function AssignColumns({ api, onClose }) {
  const prefs = api.prefs('P6BP');
  const columns = (gridCatalogue('resources') || {}).columns || [];
  const [selected, setSelected] = useState(() => loadGridColumns(prefs, 'resources'));
  const [pick, setPick] = useState({ side: '', id: '' });
  const moves = columnMoves(pick);
  const groups = resourceGroups(columns);
  const chosen = (id) => columns.find((c) => c.id === id);
  const apply = (close) => { saveGridColumns(prefs, 'resources', selected); if (close) onClose(); };
  return (
    <div role="dialog" aria-modal="true" aria-label={tr('ws.p6bp13b.dlg_cols')} data-testid="p6bp-res-cols-dlg" style={box}>
      <div style={{ font: '600 13px var(--font-sans)', marginBottom: 6 }}>{tr('ws.p6bp13b.dlg_cols')}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1 }} data-testid="p6bp-res-available">
          {groups.map((g) => (
            <fieldset key={g.group} style={{ border: '1px solid var(--line)', marginBottom: 6 }}>
              <legend>{g.group}</legend>
              {g.columns.filter((c) => !selected.includes(c.id)).map((c) => (
                <button type="button" key={c.id} aria-selected={pick.side === 'available' && pick.id === c.id ? 'true' : 'false'} onClick={() => setPick({ side: 'available', id: c.id })}>{c.caption}</button>
              ))}
            </fieldset>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button type="button" data-testid="p6bp-res-col-add" disabled={!moves.right} onClick={() => { setSelected((s) => moveColumn(s, pick.id, 'add')); setPick({ side: '', id: '' }); }}>{tr('ws.p6bp13b.to_sel')}</button>
          <button type="button" data-testid="p6bp-res-col-remove" disabled={!moves.left} onClick={() => { setSelected((s) => moveColumn(s, pick.id, 'remove')); setPick({ side: '', id: '' }); }}>{tr('ws.p6bp13b.to_avail')}</button>
        </div>
        <div style={{ flex: 1 }} data-testid="p6bp-res-selected">
          {selected.map((id) => {
            const c = chosen(id);
            return <button type="button" key={id} aria-selected={pick.side === 'selected' && pick.id === id ? 'true' : 'false'} onClick={() => setPick({ side: 'selected', id })}>{c ? c.caption : id}</button>;
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button type="button" disabled={pick.side !== 'selected'} onClick={() => setSelected((s) => moveColumn(s, pick.id, 'up'))}>{tr('ws.p6bp13b.up')}</button>
          <button type="button" disabled={pick.side !== 'selected'} onClick={() => setSelected((s) => moveColumn(s, pick.id, 'down'))}>{tr('ws.p6bp13b.down')}</button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button type="button" onClick={() => apply(true)}>{tr('ws.p6bp13b.ok')}</button>
        <button type="button" onClick={onClose}>{tr('ws.p6bp13b.cancel')}</button>
        <button type="button" onClick={() => apply(false)}>{tr('ws.p6bp.apply')}</button>
      </div>
    </div>
  );
}
