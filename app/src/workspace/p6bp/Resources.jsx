// Resources tab (P6BP-045..059). One row per assignment. Writes go through api.commit.
import React, { useState } from 'react';
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.js';
import extra from '../../i18n/ws/p6bp13b.js';
import Grid from './Grid.jsx';
import AssignColumns from './AssignColumns.jsx';
import { assignmentRows, assignResource, addRole, removeAssignment, replaceResource, assignByRole, setPrimary, setAssignment, resourceChoices, resourcesForRole, roleName } from './resources.js';
import { resourceGridMenu } from './w13b.js';

addStrings(pack);
addStrings(extra);

const bar = { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' };

function useAct(api) {
  const project = (api.project && api.project()) || { activities: [], resources: [] };
  const ids = api.selection ? api.selection() : [];
  const act = ids.length === 1 ? (project.activities || []).find(a => a.id === ids[0]) || null : null;
  return { project, act, locked: !act || api.role() === 'viewer' };
}

function ResDialog({ api, project, act, picked, commit, onClose }) {
  const t = api.t;
  const [display, setDisplay] = useState('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState('');
  const rows = resourceChoices(project, { display, q });
  const run = (r, label) => { commit(r, label); };
  return (
    <div role="dialog" aria-modal="true" aria-label={t('ws.p6bp3.assign_res')} style={{ border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', padding: 8, marginTop: 8 }}>
      <div style={bar}>
        <label style={{ font: '12px var(--font-sans)' }}>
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
        <button type="button" className="btn sm" disabled={picked == null} onClick={() => run(removeAssignment(project, act.id, picked), t('ws.p6bp3.commit_remove'))}>{t('ws.p6bp3.remove')}</button>
        <button type="button" className="btn sm" disabled={!sel || picked == null} onClick={() => run(replaceResource(project, act.id, picked, sel), t('ws.p6bp3.commit_replace'))}>{t('ws.p6bp3.replace')}</button>
        <button type="button" className="btn sm" onClick={onClose}>{t('ws.p6bp3.close')}</button>
      </div>
    </div>
  );
}

function RoleDialog({ api, project, act, commit, onClose }) {
  const t = api.t;
  const [sel, setSel] = useState('');
  const roles = project.roles || [];
  return (
    <div role="dialog" aria-modal="true" aria-label={t('ws.p6bp3.add_role')} style={{ border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', padding: 8, marginTop: 8 }}>
      <div role="listbox" aria-label={t('ws.p6bp3.pick_role')}>
        {roles.map(r => (
          <button key={r.id} type="button" className="btn sm" aria-pressed={sel === String(r.id)} onClick={() => setSel(String(r.id))}>{r.name || r.code || r.id}</button>
        ))}
      </div>
      <div style={bar}>
        <button type="button" className="btn sm" disabled={!sel} onClick={() => commit(addRole(project, act.id, sel), t('ws.p6bp3.commit_role'))}>{t('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" onClick={onClose}>{t('ws.p6bp3.close')}</button>
      </div>
    </div>
  );
}

function ByRoleDialog({ api, project, act, row, commit, onClose }) {
  const t = api.t;
  const [sel, setSel] = useState('');
  const list = row ? resourcesForRole(project, row.role) : [];
  return (
    <div role="dialog" aria-modal="true" aria-label={t('ws.p6bp3.by_role')} style={{ border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', padding: 8, marginTop: 8 }}>
      <div>{row ? roleName(project, row.role) : ''}</div>
      <div role="listbox" aria-label={t('ws.p6bp3.res_name')}>
        {list.map(r => (
          <button key={r.id} type="button" className="btn sm" aria-pressed={sel === r.id} onClick={() => setSel(r.id)}>{r.id} {r.name}</button>
        ))}
      </div>
      <div style={bar}>
        <button type="button" className="btn sm" disabled={!sel} onClick={() => commit(assignByRole(project, act.id, row.i, sel), t('ws.p6bp3.commit_fill'))}>{t('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" onClick={onClose}>{t('ws.p6bp3.close')}</button>
      </div>
    </div>
  );
}

export default function Resources({ api }) {
  const t = api.t;
  const { project, act, locked } = useAct(api);
  const [picked, setPicked] = useState(null);
  const [dlg, setDlg] = useState(null);
  const [menu, setMenu] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);
  const [note, setNote] = useState('');
  const rows = assignmentRows(project, act, api.cpm ? api.cpm() : null).map(r => ({ ...r, key: r.i }));
  const row = rows.find(r => r.key === picked) || null;
  const commit = (r, label) => {
    if (!r || r.error) { const e = (r && r.error) || ''; setNote(e); if (e) api.toast(e); return; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { const e = (c && c.error) || ''; setNote(e); if (e) api.toast(e); return; }
    setNote('');
  };
  const edit = (index, patch) => commit(setAssignment(project, act.id, index, patch), t('ws.p6bp3.commit_edit'));
  const roleOpts = (project.roles || []).map(r => ({ value: String(r.id), label: r.name || r.code || String(r.id) }));
  const fields = act ? {
    rsrcName: { get: r => r.rsrcName },
    rsrcId: { get: r => r.rsrcId },
    type: { get: r => r.type },
    primary: { get: r => r.primary, lock: r => !r.rsrc, set: (r, on) => commit(setPrimary(project, act.id, r.rsrc, on), t('ws.p6bp3.commit_primary')) },
    units: { get: r => r.unitsPerDay, set: (r, v) => edit(r.i, { unitsPerDay: v }) },
    lag: { get: r => r.lag, set: (r, v) => edit(r.i, { lag: v }) },
    start: { get: r => r.start, set: (r, v) => edit(r.i, { start: v }) },
    finish: { get: r => r.finish, set: (r, v) => edit(r.i, { finish: v }) },
    budgeted: { get: r => r.budgeted, set: (r, v) => edit(r.i, { budgeted: v }) },
    actual: { get: r => r.actual, set: (r, v) => edit(r.i, { actual: v }) },
    remaining: { get: r => r.remaining, set: (r, v) => edit(r.i, { remaining: v }) },
    role: { type: 'picker', get: r => r.role, options: roleOpts, set: (r, v) => edit(r.i, { role: v }) },
  } : {};
  return (
    <div data-testid="p6bp-resources">
      {!act ? <p role="status">{t('ws.p6bp3.need_one')}</p> : null}
      <div role="toolbar" aria-label={t('ws.p6bp3.grid_resources')} style={bar}>
        <button type="button" className="btn sm" disabled={locked} onClick={() => setDlg('res')}>{t('ws.p6bp3.add_res')}</button>
        <button type="button" className="btn sm" disabled={locked} onClick={() => setDlg('role')}>{t('ws.p6bp3.add_role')}</button>
        <button type="button" className="btn sm" disabled={locked || !row || !row.role} onClick={() => setDlg('byrole')}>{t('ws.p6bp3.by_role')}</button>
        <button type="button" className="btn sm" disabled={locked || picked == null} onClick={() => commit(removeAssignment(project, act.id, picked), t('ws.p6bp3.commit_remove'))}>{t('ws.p6bp3.remove')}</button>
      </div>
      <Grid api={api} gridId="resources" rows={rows} fields={fields} picked={picked} onPick={setPicked} disabled={locked} testId="p6bp-res-grid" onContext={() => setMenu(true)} />
      {menu ? (
        <div className="p6bp-menu" role="menu" data-testid="p6bp-res-menu">
          {resourceGridMenu().map((item) => (
            <button type="button" role="menuitem" key={item.id} data-testid="p6bp-res-cols" onClick={() => { setMenu(false); setColsOpen(true); }}>{t(item.key)}</button>
          ))}
        </div>
      ) : null}
      {colsOpen ? <AssignColumns api={api} onClose={() => setColsOpen(false)} /> : null}
      {note ? <p role="status">{note}</p> : null}
      {dlg === 'res' && act ? <ResDialog api={api} project={project} act={act} picked={picked} commit={commit} onClose={() => setDlg(null)} /> : null}
      {dlg === 'role' && act ? <RoleDialog api={api} project={project} act={act} commit={commit} onClose={() => setDlg(null)} /> : null}
      {dlg === 'byrole' && act && row ? <ByRoleDialog api={api} project={project} act={act} row={row} commit={commit} onClose={() => setDlg(null)} /> : null}
    </div>
  );
}
