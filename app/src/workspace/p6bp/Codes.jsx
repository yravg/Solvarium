import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { selectedIds } from '../shell/adapter.js';
import { codeRows, commitCode } from '../logic/inspectorDetail.js';
import { CODE_CATALOGUE, CODE_GRID } from './columns4.js';
import { codeDescription, pickedActivity } from './w4.js';
import Confirm from './Confirm.jsx';

const cap = (field) => tr((CODE_CATALOGUE.find(c => c.field === field) || {}).key || field);

export default function Codes({ app }) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [sel, setSel] = useState(-1);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('');
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const api = app.wsApi(), ro = api.role() === 'viewer';
  const all = codeRows(app.project, a.id);
  const rows = all.filter(r => r.value);
  const chosen = all.find(r => r.type === type) || all[0];
  const apply = (t, v) => {
    const r = commitCode(api, a.id, t, v);
    setErr(r.ok ? '' : (r.detail || tr('ws.insp.err_commit')));
    if (r.ok) { setOpen(false); setSel(-1); }
  };
  return (
    <div className="p6bp4" data-testid="p6bp4-codes">
      <table className="ws-bp-table">
        <thead><tr>{CODE_GRID.map(f => <th key={f}>{cap(f)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.type || 'soft'} data-testid={'p6bp4-code-' + (r.type || 'soft')} aria-selected={sel === i ? 'true' : 'false'} onClick={() => setSel(i)}>
              <td>{r.type || tr('ws.p6bp4.soft')}</td>
              <td>{r.value}</td>
              <td>{codeDescription(app.project, r.type, r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <div className="p6bp4-note">{tr('ws.p6bp4.no_codes')}</div> : null}
      <div className="p6bp-actions">
        <button type="button" disabled={ro || !all.length} data-testid="p6bp4-code-assign" onClick={() => { setOpen(true); setType(all[0] ? all[0].type : ''); setVal(''); }}>{tr('ws.p6bp4.assign')}</button>
        <button type="button" disabled={ro || sel < 0 || !rows[sel]} data-testid="p6bp4-code-remove" onClick={() => setAsk('codes.remove')}>{tr('ws.p6bp4.remove')}</button>
      </div>
      {open && chosen ? (
        <div className="p6bp4-form" role="group" aria-label={tr('ws.p6bp4.assign')}>
          <label>{tr('ws.p6bp4.pick_type')}<select aria-label={tr('ws.p6bp4.pick_type')} data-testid="p6bp4-code-type" value={chosen.type} disabled={ro} onChange={e => { setType(e.target.value); setVal(''); }}>{all.map(r => <option key={r.type || 'soft'} value={r.type}>{r.type || tr('ws.p6bp4.soft')}</option>)}</select></label>
          <label>{tr('ws.p6bp4.pick_value')}<select aria-label={tr('ws.p6bp4.pick_value')} data-testid="p6bp4-code-value" value={val} disabled={ro} onChange={e => setVal(e.target.value)}><option value="" />{chosen.options.map(o => <option key={o} value={o}>{o}</option>)}</select></label>
          <button type="button" disabled={ro || !val} data-testid="p6bp4-code-ok" onClick={() => apply(chosen.type, val)}>{tr('ws.p6bp4.assign')}</button>
        </div>
      ) : null}
      {ask && rows[sel] ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes) apply(rows[sel].type, ''); }} /> : null}
      {err ? <div className="p6bp-err" role="alert">{err}</div> : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
