import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { codeRows, commitCode } from '../logic/inspectorDetail.js';
import { CODE_CATALOGUE, CODE_GRID } from './columns4.ts';
import { codeDescription, pickedActivity } from './w4.js';
import { CODE_SCOPES, addCodeValue, codeBands, codesInScope, currentCode, filterBands } from './w13b.js';
import Confirm from './Confirm.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import ActivityCodesModal from '../../views/table/ActivityCodesModal.tsx';

addStrings(extra);

export interface CodesProps {
  app: Record<string, any>;
}

const cap = (field: string): string => tr((CODE_CATALOGUE.find(c => c.field === field) || { key: field }).key || field);

export default function Codes({ app }: CodesProps) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [sel, setSel] = useState(-1);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState('global');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<{ type: string; value: string } | null>(null);
  const [addType, setAddType] = useState('');
  const [addVal, setAddVal] = useState('');
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<string | false>(false);
  const [manageOpen, setManageOpen] = useState(false);
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const api = app.wsApi(), ro = api.role() === 'viewer';
  const all: any[] = codeRows(app.project, a.id);
  const rows = all.filter(r => r.value);
  const f16 = (app.project.ext && app.project.ext.F16) || {};
  const bands: any[] = filterBands(codeBands(codesInScope(f16.codeTypes, scope)), q);
  const apply = (t: string, v: string) => {
    const r: any = commitCode(api, a.id, t, v);
    setErr(r.ok ? '' : (r.detail || tr('ws.insp.err_commit')));
    if (r.ok) { setOpen(false); setSel(-1); setPick(null); }
  };
  const addValue = () => {
    const next = addCodeValue(app.project, addType, addVal);
    if (next === app.project) return;
    const res = api.commit(next, tr('ws.p6bp13b.add_value'));
    if (res && res.ok) { setAddVal(''); setPick({ type: addType, value: addVal.trim() }); }
  };
  return (
    <div className="p6bp4" data-testid="p6bp4-codes">
      <table className="ws-bp-table">
        <thead><tr>{CODE_GRID.map(f => <th key={f}>{cap(f)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.type || 'soft'} data-testid={'p6bp4-code-' + (r.type || 'soft')} aria-selected={sel === i ? 'true' : 'false'} onClick={() => setSel(i)} tabIndex={0} onKeyDown={keyActivate(() => setSel(i))}>
              <td>{r.type || tr('ws.p6bp4.soft')}</td>
              <td>{r.value}</td>
              <td>{codeDescription(app.project, r.type, r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <div className="p6bp4-note">{tr('ws.p6bp4.no_codes')}</div> : null}
      <div className="p6bp-actions">
        <button type="button" disabled={ro || !(f16.codeTypes || []).length} data-testid="p6bp4-code-assign" onClick={() => { setOpen(true); setScope('global'); setQ(''); const first = codesInScope(f16.codeTypes, 'global')[0] || (f16.codeTypes || [])[0]; setAddType(first ? first.name : ''); setPick(first ? { type: first.name, value: currentCode(f16, a.id, first.name) } : null); }}>{tr('ws.p6bp4.assign')}</button>
        <button type="button" disabled={ro} data-testid="p6bp4-code-manage" onClick={() => setManageOpen(true)}>Manage Types</button>
        <button type="button" disabled={ro || sel < 0 || !rows[sel]} data-testid="p6bp4-code-remove" onClick={() => setAsk('codes.remove')}>{tr('ws.p6bp4.remove')}</button>
      </div>
      {manageOpen ? (
        <ActivityCodesModal
          project={app.project}
          selectedActIds={[a.id]}
          readOnly={ro}
          onCommit={(nextProj: any, label: string) => api.commit(nextProj, label)}
          onClose={() => setManageOpen(false)}
        />
      ) : null}
      {open ? (
        <div className="p6bp4-form" role="dialog" aria-modal="true" aria-label={tr('ws.p6bp4.assign')} data-testid="p6bp4-code-dlg">
          <div role="radiogroup" aria-label={tr('ws.p6bp13b.scope_global')}>
            {CODE_SCOPES.map((s: string) => (
              <label key={s}><input type="radio" name="p6bp-code-scope" checked={scope === s} disabled={ro} data-testid={'p6bp4-code-scope-' + s} onChange={() => { setScope(s); const first = codesInScope(f16.codeTypes, s)[0]; setAddType(first ? first.name : ''); setPick(first ? { type: first.name, value: currentCode(f16, a.id, first.name) } : null); }} />{tr('ws.p6bp13b.scope_' + s)}</label>
            ))}
          </div>
          <div>{tr('ws.p6bp13b.display_values')}</div>
          <label>{tr('ws.p6bp13b.search')}<input aria-label={tr('ws.p6bp13b.search')} data-testid="p6bp4-code-search" value={q} onChange={e => setQ(e.target.value)} /></label>
          {bands.map((b: any) => (
            <fieldset key={b.type} data-testid={'p6bp4-code-band-' + b.type}>
              <legend>{tr('ws.p6bp13b.band', { name: b.type })}</legend>
              {b.values.map((v: any) => (
                <button type="button" key={v.value} aria-selected={pick && pick.type === b.type && pick.value === v.value ? 'true' : 'false'} data-testid={'p6bp4-code-val-' + v.value} onClick={() => setPick({ type: b.type, value: v.value })}>{v.value} {v.desc}</button>
              ))}
            </fieldset>
          ))}
          <label>{tr('ws.p6bp13b.value')}<input aria-label={tr('ws.p6bp13b.value')} data-testid="p6bp4-code-new" value={addVal} disabled={ro || !addType} onChange={e => setAddVal(e.target.value)} /></label>
          <button type="button" disabled={ro || !addType || !addVal.trim()} data-testid="p6bp4-code-add" onClick={addValue}>{tr('ws.p6bp13b.add_value')}</button>
          <button type="button" disabled={ro || !pick || !pick.value} data-testid="p6bp4-code-ok" onClick={() => pick && apply(pick.type, pick.value)}>{tr('ws.p6bp4.assign')}</button>
          <button type="button" onClick={() => setOpen(false)}>{tr('ws.p6bp13b.cancel')}</button>
        </div>
      ) : null}
      {ask && rows[sel] ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes) apply(rows[sel].type, ''); }} /> : null}
      {err ? <div className="p6bp-err" role="alert">{err}</div> : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
