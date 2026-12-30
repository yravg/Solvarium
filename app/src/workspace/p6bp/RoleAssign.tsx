// Assign Roles and Assign Resources By Role (P6BP-201, P6BP-202). Assign leaves the window open.
import React, { useState } from 'react';
import type { ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp13a.json' with { type: 'json' };
import pack3 from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import { useDialog } from './dlg.ts';
import { addRole, assignByRole, rolesForAssign, byRoleGroup, roleName, BY_ROLE_FILTERS, BY_ROLE_DEFAULT } from './resources.ts';
import { prefsOf, shouldAsk, suppress } from './prompts.ts';
import Confirm from './Confirm.tsx';

addStrings(pack);
addStrings(pack3);

export interface AssignRolesProps {
  project: Record<string, any>;
  act: Record<string, any>;
  commit: (r: any, label: string) => void;
  canRemove: boolean;
  onRemove: () => void;
  onClose: () => void;
}

export interface AssignByRoleProps {
  api: Record<string, any>;
  project: Record<string, any>;
  act: Record<string, any>;
  row: Record<string, any> | null;
  commit: (r: any, label: string) => void;
  onClose: () => void;
}

const FILTER_KEY: Record<string, string> = {
  all_required: 'ws.p6bp13a.f_all_required',
  staffed: 'ws.p6bp13a.f_staffed',
  unstaffed: 'ws.p6bp13a.f_unstaffed',
  unstaffed_prof: 'ws.p6bp13a.f_prof',
};

function Shell({ title, testId, onClose, children }: { title: string; testId: string; onClose: () => void; children: ReactNode }) {
  const ref = useDialog(true, onClose);
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={onClose} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-label={title} ref={ref} data-testid={testId}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export default function AssignRoles({ project, act, commit, canRemove, onRemove, onClose }: AssignRolesProps) {
  const [scope, setScope] = useState('current');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState('');
  const roles: any[] = rolesForAssign(project, { scope, q });
  const title = tr('ws.p6bp13a.assign_roles');
  return (
    <Shell title={title} testId="p6bp-assign-roles" onClose={onClose}>
      <div className="p6bp-actions">
        <label>
          {tr('ws.p6bp13a.display')}
          <select aria-label={tr('ws.p6bp13a.filter_by')} data-testid="p6bp-role-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">{tr('ws.p6bp13a.all_roles')}</option>
            <option value="current">{tr('ws.p6bp13a.current_roles')}</option>
          </select>
        </label>
        <input aria-label={tr('ws.p6bp3.search')} placeholder={tr('ws.p6bp3.search')} data-testid="p6bp-role-search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <table>
        <thead><tr><th scope="col">{tr('ws.p6bp13a.role_id')}</th><th scope="col">{tr('ws.p6bp13a.role_name')}</th></tr></thead>
        <tbody>
          {roles.map(r => (
            <tr key={r.id} aria-selected={sel === r.id ? 'true' : 'false'} tabIndex={0} data-testid={'p6bp-role-' + r.id} onClick={() => setSel(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSel(r.id); }}>
              <td>{r.code}</td>
              <td>{r.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p6bp-actions">
        <button type="button" className="btn sm" data-testid="p6bp-role-assign" disabled={!sel} onClick={() => commit(addRole(project, act.id, sel), tr('ws.p6bp3.commit_role'))}>{tr('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" data-testid="p6bp-role-remove" disabled={!canRemove} onClick={onRemove}>{tr('ws.p6bp3.remove')}</button>
        <button type="button" className="btn sm" data-testid="p6bp-role-close" onClick={onClose}>{tr('ws.p6bp3.close')}</button>
      </div>
    </Shell>
  );
}

function FilterBy({ scope, filter, onApply, onClose }: { scope: string; filter: string; onApply: (v: { scope: string; filter: string }) => void; onClose: () => void }) {
  const [s, setS] = useState(scope);
  const [f, setF] = useState(filter);
  const [help, setHelp] = useState(false);
  const apply = () => onApply({ scope: s, filter: f });
  const ref = useDialog(true, onClose);
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={onClose} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-label={tr('ws.p6bp13a.filter_by')} ref={ref} data-testid="p6bp-filter-by">
        <h2>{tr('ws.p6bp13a.filter_by')}</h2>
        <fieldset>
          <legend>{tr('ws.p6bp13a.display')}</legend>
          <label><input type="radio" name="p6bp-res-scope" value="all" checked={s === 'all'} onChange={() => setS('all')} /> {tr('ws.p6bp13a.all_res')}</label>
          <label><input type="radio" name="p6bp-res-scope" value="current" checked={s === 'current'} onChange={() => setS('current')} /> {tr('ws.p6bp13a.current_res')}</label>
        </fieldset>
        <label>
          {tr('ws.p6bp13a.select_filter')}
          <select aria-label={tr('ws.p6bp13a.select_filter')} data-testid="p6bp-filter-pick" value={f} onChange={(e) => setF(e.target.value)}>
            {BY_ROLE_FILTERS.map((id: string) => <option key={id} value={id}>{tr(FILTER_KEY[id])}</option>)}
          </select>
        </label>
        {help ? <p data-testid="p6bp-filter-help">{tr('ws.p6bp13a.help_filter')}</p> : null}
        <div className="p6bp-actions">
          <button type="button" data-testid="p6bp-filter-ok" onClick={() => { apply(); onClose(); }}>{tr('ws.p6bp.ok')}</button>
          <button type="button" data-testid="p6bp-filter-cancel" onClick={onClose}>{tr('ws.p6bp.cancel')}</button>
          <button type="button" data-testid="p6bp-filter-apply" onClick={apply}>{tr('ws.p6bp.apply')}</button>
          <button type="button" data-testid="p6bp-filter-help-btn" onClick={() => setHelp(h => !h)}>{tr('ws.p6bp.help')}</button>
        </div>
      </div>
    </div>
  );
}

export function AssignByRole({ api, project, act, row, commit, onClose }: AssignByRoleProps) {
  const [sel, setSel] = useState('');
  const [filt, setFilt] = useState<{ scope: string; filter: string }>(BY_ROLE_DEFAULT);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const group: { show: boolean; resources: any[] } = row ? byRoleGroup(project, row.role, filt) : { show: false, resources: [] };
  const title = tr('ws.p6bp13a.by_role_title');
  const finish = () => { if (row && sel) commit(assignByRole(project, act.id, row.i, sel), tr('ws.p6bp3.commit_fill')); };
  const goUnits = () => {
    if (shouldAsk(prefsOf(api), 'byrole.units')) setStep('byrole.units');
    else finish();
  };
  const go = () => {
    if (!sel) return;
    if (shouldAsk(prefsOf(api), 'byrole.price')) setStep('byrole.price');
    else goUnits();
  };
  const answered = (_yes: boolean, skip: boolean) => {
    const which = step;
    if (skip && which) suppress(prefsOf(api), which);
    setStep(null);
    if (which === 'byrole.price') goUnits();
    else finish();
  };
  return (
    <>
    <Shell title={title} testId="p6bp-by-role" onClose={onClose}>
      <div className="p6bp-actions">
        <button type="button" data-testid="p6bp-by-role-filter" onClick={() => setOpen(true)}>{tr('ws.p6bp13a.filter_by')}</button>
      </div>
      {group.show && row ? (
        <div data-testid="p6bp-by-role-group">
          <div className="p6bp-cap">{tr('ws.p6bp13a.role_band', { name: roleName(project, row.role) })}</div>
          <div role="listbox" aria-label={tr('ws.p6bp3.res_name')}>
            {group.resources.map(r => (
              <button key={r.id} type="button" aria-selected={sel === r.id ? 'true' : 'false'} data-testid={'p6bp-by-role-' + r.id} onClick={() => setSel(r.id)}>{r.id} {r.name}</button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="p6bp-actions">
        <button type="button" className="btn sm" data-testid="p6bp-by-role-assign" disabled={!sel} onClick={go}>{tr('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" data-testid="p6bp-by-role-close" onClick={onClose}>{tr('ws.p6bp3.close')}</button>
      </div>
    </Shell>
    {open ? <FilterBy scope={filt.scope} filter={filt.filter} onApply={setFilt} onClose={() => setOpen(false)} /> : null}
    {step ? <Confirm action={step} onAnswer={answered} /> : null}
    </>
  );
}
