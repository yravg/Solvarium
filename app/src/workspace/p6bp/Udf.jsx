import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { selectedIds } from '../shell/adapter.js';
import { UDF_CATALOGUE, UDF_GRID } from './columns4.js';
import { f16Value, f49Value, pickedActivity, udfRows, visibleUdf } from './w4.js';

const cap = (field) => tr((UDF_CATALOGUE.find(c => c.field === field) || {}).key || field);

export default function Udf({ app }) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const api = app.wsApi();
  const prefs = api && api.prefs ? api.prefs('P6BP') : { get: (_k, d) => d, set: () => {} };
  const [hide, setHide] = useState(() => !!prefs.get('udfHideEmpty', false));
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const ro = api.role() === 'viewer';
  const rows = visibleUdf(udfRows(app.project, a.id), hide);
  const write = (r, raw) => {
    if (r.source === 'f49') api.setExt('F49', f49Value(app.project, a.id, r.code, raw), 'User field');
    else api.setExt('F16', f16Value((app.project.ext || {}).F16, a.id, r.name, raw), 'User field');
  };
  return (
    <div className="p6bp4" data-testid="p6bp4-udf">
      <table className="ws-bp-table" data-testid="p6bp4-udf-grid">
        <thead><tr>{UDF_GRID.map(f => <th key={f}>{cap(f)}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key} data-testid={'p6bp4-udf-' + r.name}>
              <td>{r.name}</td>
              <td>{r.type}</td>
              <td>{r.editable ? <input aria-label={r.name} data-testid={'p6bp4-udf-val-' + r.name} defaultValue={r.raw} disabled={ro} onBlur={e => { if (e.target.value !== String(r.raw)) write(r, e.target.value); }} /> : r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <div className="p6bp4-note">{tr('ws.p6bp4.no_udf')}</div> : null}
      <div className="p6bp-actions">
        <button type="button" data-testid="p6bp4-udf-f49" onClick={() => { if (app.wsOpen) app.wsOpen('F49'); }}>{tr('ws.p6bp4.udf_btn')}</button>
        <label><input type="checkbox" data-testid="p6bp4-udf-hide" checked={hide} onChange={e => { setHide(e.target.checked); prefs.set('udfHideEmpty', e.target.checked); }} />{tr('ws.p6bp4.hide_empty')}</label>
      </div>
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
