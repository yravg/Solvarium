// Resources tab (P6BP-045..059). One row per assignment. Writes go through api.commit.
import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import Grid from './Grid.tsx';
import type { GridFieldSpec } from './Grid.tsx';
import AssignColumns from './AssignColumns.tsx';
import { assignmentRows, assignResource, removeAssignment, replaceResource, setPrimary, setAssignment, resourceChoices } from './resources.ts';
import AssignRoles, { AssignByRole } from './RoleAssign.tsx';
import Confirm from './Confirm.tsx';
import { resourceGridMenu } from './w13b.js';
import { readCurveDictionary } from '../logic/curves.ts';
import { computeAssignmentTotals } from '../logic/parityResCal.ts';
import w2a from '../../i18n/ws/p6Wave2a.json' with { type: 'json' };
addStrings(w2a);

addStrings(pack);
addStrings(extra);

export interface ResourcesProps {
  api: Record<string, any>;
}

const bar: CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' };

function useAct(api: Record<string, any>) {
  const project = (api.project && api.project()) || { activities: [], resources: [] };
  const ids: string[] = api.selection ? api.selection() : [];
  const act = ids.length === 1 ? (project.activities || []).find((a: any) => a.id === ids[0]) || null : null;
  return { project, act, locked: !act || api.role() === 'viewer' };
}

interface ResDialogProps {
  api: Record<string, any>;
  project: Record<string, any>;
  act: Record<string, any>;
  picked: number | null;
  commit: (r: any, label: string) => void;
  onRemove: () => void;
  onClose: () => void;
}

function ResDialog({ api, project, act, picked, commit, onRemove, onClose }: ResDialogProps) {
  const t = api.t;
  const [display, setDisplay] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState('');
  const rows: any[] = resourceChoices(project, { display, q });
  const run = (r: any, label: string) => { commit(r, label); };
  return (
    <div role="dialog" aria-modal="true" aria-label={t('ws.p6bp3.assign_res')} style={{ border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', padding: 8, marginTop: 8 }}>
      <div style={bar}>
        <label style={{ fontSize: 12, fontFamily: 'var(--font-sans)' }}>
          {t('ws.p6bp3.display')}
          <select aria-label={t('ws.p6bp3.display')} value={display} onChange={e => setDisplay(e.target.value)} style={{ marginLeft: 6 }}>
            <option value="all">{t('ws.p6bp3.all')}</option>
            <option value="labor">{t('ws.p6bp3.labor')}</option>
            <option value="nonlabor">{t('ws.p6bp3.nonlabor')}</option>
            <option value="material">{t('ws.p6bp3.material')}</option>
          </select>
        </label>
        <input aria-label={t('ws.p6bp3.search')} placeholder={t('ws.p6bp3.search')} value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr><th scope="col">{t('ws.p6bp3.res_id')}</th><th scope="col">{t('ws.p6bp3.res_name')}</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id} aria-selected={sel === r.id} tabIndex={0} onClick={() => setSel(r.id)} onKeyDown={e => { if (e.key === 'Enter') setSel(r.id); }} style={{ background: sel === r.id ? 'var(--accent-soft)' : 'transparent' }}>
              <td>{r.id}</td>
              <td>{r.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={bar}>
        <button type="button" className="btn sm" disabled={!sel} onClick={() => run(assignResource(project, act.id, sel), t('ws.p6bp3.commit_res'))}>{t('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" disabled={picked == null} onClick={onRemove}>{t('ws.p6bp3.remove')}</button>
        <button type="button" className="btn sm" disabled={!sel || picked == null} onClick={() => picked != null && run(replaceResource(project, act.id, picked, sel), t('ws.p6bp3.commit_replace'))}>{t('ws.p6bp3.replace')}</button>
        <button type="button" className="btn sm" onClick={onClose}>{t('ws.p6bp3.close')}</button>
      </div>
    </div>
  );
}

export default function Resources({ api }: ResourcesProps) {
  const t = api.t;
  const { project, act, locked } = useAct(api);
  const [picked, setPicked] = useState<number | null>(null);
  const [dlg, setDlg] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);
  const [ask, setAsk] = useState<string | false>(false);
  const [note, setNote] = useState('');
  const rows: any[] = assignmentRows(project, act, api.cpm ? api.cpm() : null).map((r: any) => ({ ...r, key: r.i }));
  const row = rows.find(r => r.key === picked) || null;
  const totals = act ? computeAssignmentTotals(project, act) : null;
  const cur = project.currency || '$';
  const commit = (r: any, label: string) => {
    if (!r || r.error) { const e = (r && r.error) || ''; setNote(e); if (e) api.toast(e); return; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { const e = (c && c.error) || ''; setNote(e); if (e) api.toast(e); return; }
    setNote('');
  };
  const edit = (index: number, patch: Record<string, any>) => commit(setAssignment(project, act.id, index, patch), t('ws.p6bp3.commit_edit'));
  const roleOpts = (project.roles || []).map((r: any) => ({ value: String(r.id), label: r.name || r.code || String(r.id) }));
  const fields: Record<string, GridFieldSpec> = act ? {
    rsrcName: { get: r => r.rsrcName },
    rsrcId: { get: r => r.rsrcId },
    type: { get: r => r.type },
    primary: { get: r => r.primary, lock: r => !r.rsrc, set: (r, on) => commit(setPrimary(project, act.id, r.rsrc, on), t('ws.p6bp3.commit_primary')) },
    units: { get: r => r.formulaError ? '#VALUE' : r.unitsPerDay, set: (r, v) => edit(r.i, { unitsPerDay: v }) },
    lag: { get: r => r.lag, set: (r, v) => edit(r.i, { lag: v }) },
    start: { get: r => r.start, set: (r, v) => edit(r.i, { start: v }) },
    finish: { get: r => r.finish, set: (r, v) => edit(r.i, { finish: v }) },
    budgeted: { get: r => r.budgeted, set: (r, v) => edit(r.i, { budgeted: v }) },
    actual: { get: r => r.actual, set: (r, v) => edit(r.i, { actual: v }) },
    remaining: { get: r => r.remaining, set: (r, v) => edit(r.i, { remaining: v }) },
    role: { type: 'picker', get: r => r.role, options: roleOpts, set: (r, v) => edit(r.i, { role: v }) },
    rateSource: { type: 'picker', get: r => r.rateSource, options: [{ value: 'resource', label: t('ws.w2a.rate_res') }, { value: 'role', label: t('ws.w2a.rate_role') }, { value: 'override', label: t('ws.w2a.rate_ovr') }], set: (r, v) => edit(r.i, { rateSource: v }) },
    overtimeFactor: { get: r => r.overtimeFactor, set: (r, v) => edit(r.i, { overtimeFactor: v }) },
    curve: { type: 'picker', get: r => r.curve, options: [{ value: '', label: t('ws.w2a.curve_linear') }, ...readCurveDictionary(project).map((c: any) => ({ value: c.code, label: c.name }))], set: (r, v) => edit(r.i, { curve: v }) },
  } : {};
  return (
    <div data-testid="p6bp-resources">
      {!act ? <p role="status">{t('ws.p6bp3.need_one')}</p> : null}
      <div role="toolbar" aria-label={t('ws.p6bp3.grid_resources')} style={bar}>
        <button type="button" className="btn sm" disabled={locked} onClick={() => setDlg('res')}>{t('ws.p6bp3.add_res')}</button>
        <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-add-role" onClick={() => setDlg('role')}>{t('ws.p6bp3.add_role')}</button>
        <button type="button" className="btn sm" disabled={locked || !row || !row.role} data-testid="p6bp-by-role-open" onClick={() => setDlg('byrole')}>{t('ws.p6bp3.by_role')}</button>
        <button type="button" className="btn sm" disabled={locked || picked == null} data-testid="p6bp-res-remove" onClick={() => setAsk('resources.remove')}>{t('ws.p6bp3.remove')}</button>
        {row ? (
          <>
            <label data-feature="PXO-33">
              {t('ws.w2a.rate_lbl')}
              <select aria-label={t('ws.w2a.rate_aria')} disabled={locked} value={row.rateSource} onChange={e => edit(row.i, { rateSource: e.target.value })} data-testid="p6bp-rate-source">
                <option value="resource">{t('ws.w2a.rate_res')}</option>
                <option value="role">{t('ws.w2a.rate_role')}</option>
                <option value="override">{t('ws.w2a.rate_ovr')}</option>
              </select>
            </label>
            <label data-feature="PXO-33">
              {t('ws.w2a.ot_lbl')}
              <input aria-label={t('ws.w2a.ot_aria')} type="number" step="0.1" min="0.5" max="3" disabled={locked} value={row.overtimeFactor} onChange={e => edit(row.i, { overtimeFactor: e.target.value })} style={{ width: 54 }} data-testid="p6bp-overtime-factor" />
            </label>
            <label data-feature="PXO-32">
              {t('ws.w2a.curve_lbl')}
              <select aria-label={t('ws.w2a.curve_aria')} disabled={locked} value={row.curve} onChange={e => edit(row.i, { curve: e.target.value })} data-testid="p6bp-assign-curve">
                <option value="">{t('ws.w2a.curve_linear')}</option>
                {readCurveDictionary(project).map((c: any) => <option key={c.code} value={c.code}>{`${c.code} — ${c.name}`}</option>)}
              </select>
            </label>
          </>
        ) : null}
      </div>
      <Grid api={api} gridId="resources" rows={rows} fields={fields} picked={picked} onPick={setPicked} disabled={locked} testId="p6bp-res-grid" onContext={() => setMenu(true)} />
      {totals && totals.count > 0 ? (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--muted)', padding: '5px 2px 0' }} data-testid="p6bp-res-totals">
          <span><b>{totals.count}</b> assigned</span>
          <span>Total units/d: <b data-testid="p6bp-res-total-units">{totals.totalUnits}</b></span>
          <span>Budgeted work: <b data-testid="p6bp-res-total-hours">{totals.totalHours} h</b></span>
          <span>Est. cost: <b data-testid="p6bp-res-total-cost">{cur}{Math.round(totals.totalCost).toLocaleString('en-US')}</b></span>
        </div>
      ) : null}
      {rows.some(r => r.formulaError) ? <p role="status" data-testid="p6bp-formula-value">{t('ws.p6bp3.formula_value')}</p> : null}
      {menu ? (
        <div className="p6bp-menu" role="menu" data-testid="p6bp-res-menu">
          {resourceGridMenu().map((item: any) => (
            <button type="button" role="menuitem" key={item.id} data-testid="p6bp-res-cols" onClick={() => { setMenu(false); setColsOpen(true); }}>{t(item.key)}</button>
          ))}
        </div>
      ) : null}
      {colsOpen ? <AssignColumns api={api} onClose={() => setColsOpen(false)} /> : null}
      {note ? <p role="status">{note}</p> : null}
      {dlg === 'res' && act ? <ResDialog api={api} project={project} act={act} picked={picked} commit={commit} onRemove={() => setAsk('resources.remove')} onClose={() => setDlg(null)} /> : null}
      {dlg === 'role' && act ? <AssignRoles project={project} act={act} commit={commit} canRemove={picked != null && !locked} onRemove={() => setAsk('resources.remove')} onClose={() => setDlg(null)} /> : null}
      {dlg === 'byrole' && act && row ? <AssignByRole api={api} project={project} act={act} row={row} commit={commit} onClose={() => setDlg(null)} /> : null}
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes && picked != null) { commit(removeAssignment(project, act.id, picked), t('ws.p6bp3.commit_remove')); setPicked(null); } }} /> : null}
    </div>
  );
}
