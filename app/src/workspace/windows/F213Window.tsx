import React, { useState, useMemo, useEffect } from 'react';
import { useAppRev } from './c08kit.tsx';
import { Chip, Btn, Sec, Kpi, Tabs, Callout } from './c07kit.tsx';
import {
  SHARED_DICT_KINDS,
  normalizeSharedDicts,
  withFreshUsage,
  upsertSharedItem,
  deleteSharedItem,
  previewProjectMigration,
  migrateProjectToShared,
  restoreSharedBackup,
  listAllSharedRows,
} from '../../projects/sharedDicts.ts';
import { STORAGE_KEYS } from '../../ids.ts';
import { bestEffort } from '../../util/safe.js';
import {
  ACCRUAL_TYPES,
  RATE_SOURCES,
  readDictionaries,
  upsertStepTemplate,
  duplicateStepTemplate,
  deleteStepTemplate,
  bulkAssignSteps,
  upsertResourceRateTier,
  deleteResourceRateTier,
  upsertRole,
  upsertShift,
  computeRateCostRollup,
  upsertCostAccount,
  indentCostAccount,
  deleteCostAccount,
  costAccountTreeRows,
  collectProjectExpenses,
  upsertProjectExpense,
  deleteProjectExpense,
} from '../../io/slvDictionaries.ts';
import type { WinWindowProps } from './winApi.ts';

import { moneyText } from '../../util/money.ts';

export default function F213Window({ api, props }: WinWindowProps) {
  useAppRev(api);
  const project: any = api.project() || { activities: [], resources: [] };
  // MONEY-01: the one on-screen money notation (util/money.ts) - this screen labels every amount with the project's currency code.
  const fmtMoney = (n: any) => moneyText(n, (project && project.currency) || '');
  const locked: any = api.role && api.role() === 'viewer';
  const dicts: any = readDictionaries(project);
  const expenses: any = collectProjectExpenses(project);
  const [tab, setTab] = useState((props && props.tab) || 'steps');
  const [banner, setBanner] = useState('');

  const [tplName, setTplName] = useState('');
  const [tplStepText, setTplStepText] = useState('Mobilize:1, Execute:3, Inspect:1');
  const [selTplId, setSelTplId] = useState(() => (dicts.stepTemplates[0] && dicts.stepTemplates[0].id) || '');
  const [pickedActs, setPickedActs] = useState(() => (project.activities || []).slice(0, 2).map((a: any) => String(a.id)));

  const resources: any = project.resources || [];
  const [selResId, setSelResId] = useState((props && props.id) || (resources[0] && resources[0].id) || '');
  const activeResId: any = resources.some((r: any) => r.id === selResId) ? selResId : ((resources[0] && resources[0].id) || '');
  const [rateDraft, setRateDraft] = useState({ effectiveDate: '2026-01-01', pricePerUnit1: 85, pricePerUnit2: 110, pricePerUnit3: 135, pricePerUnit4: 160, pricePerUnit5: 200, overtimeFactor: 1.5, rateSource: 'resource', roleId: '', shiftId: '' });
  const [roleName, setRoleName] = useState('');
  const [roleRate, setRoleRate] = useState('95');
  const [shiftName, setShiftName] = useState('');
  const [shiftHours, setShiftHours] = useState('8');

  const [acctCode, setAcctCode] = useState('');
  const [acctName, setAcctName] = useState('');
  const [acctBudget, setAcctBudget] = useState('10000');
  const [selAcctId, setSelAcctId] = useState('');
  const [expFilterAcct, setExpFilterAcct] = useState('');
  const [expDraft, setExpDraft] = useState({ name: '', activityId: '', costAccountId: '', accrualType: (ACCRUAL_TYPES as any)[1], budgetedCost: '2500', actualCost: '0' });

  const sharedStorageKey: any = STORAGE_KEYS.projects + '.shared_dicts';
  const [sharedRaw, setSharedRaw] = useState(() => {
    try { return normalizeSharedDicts(JSON.parse(localStorage.getItem(sharedStorageKey) || 'null')); } catch { return normalizeSharedDicts(null); }
  });
  const [sharedFilterKind, setSharedFilterKind] = useState('all');
  const [sharedDraft, setSharedDraft] = useState({ kind: 'calendar', id: '', name: '' });
  const [inspectRowKey, setInspectRowKey] = useState('');
  const [blockedDelete, setBlockedDelete] = useState<any>(null);
  const [replaceWithId, setReplaceWithId] = useState('');

  useEffect(() => {
    const store: any = api.app && api.app.store;
    if (!store || !store.sharedDicts) return;
    let alive: any = true;
    store.sharedDicts().then((d: any) => { if (alive) setSharedRaw(normalizeSharedDicts(d)); }).catch(bestEffort('load shared dicts'));
    return () => { alive = false; };
  }, [api.app]);

  const workspaceProjects: any = useMemo(() => {
    const list: any = [{ id: String(project.id || project.code || 'active'), name: project.name || 'Active Schedule', project }];
    const rows: any = (api.app && api.app.state && api.app.state.projRows) || [];
    for (const r of rows) {
      const pid: any = String(r.id);
      if (list.some((x: any) => x.id === pid)) continue;
      if (r.project) list.push({ id: pid, name: r.name || pid, project: r.project });
    }
    return list;
  }, [project, api.app]);

  const shared: any = useMemo(() => withFreshUsage(sharedRaw, workspaceProjects), [sharedRaw, workspaceProjects]);
  const sharedRows: any = useMemo(() => listAllSharedRows(shared), [shared]);
  const filteredSharedRows: any = useMemo(
    () => (sharedFilterKind === 'all' ? sharedRows : sharedRows.filter((r: any) => r.kind === sharedFilterKind)),
    [sharedRows, sharedFilterKind]
  );
  const migrationPreview: any = useMemo(() => previewProjectMigration(shared, project), [shared, project]);

  const persistShared: any = (next: any, msg: any) => {
    const clean: any = withFreshUsage(next, workspaceProjects);
    setSharedRaw(clean);
    try { localStorage.setItem(sharedStorageKey, JSON.stringify(clean)); } catch (e: any) { bestEffort('cache shared dicts')(e); }
    const store: any = api.app && api.app.store;
    if (store && store.saveSharedDicts) store.saveSharedDicts(clean).catch(bestEffort('save shared dicts'));
    if (msg) setBanner(msg);
  };

  const onAddSharedItem: any = () => {
    const r: any = upsertSharedItem(shared, sharedDraft.kind, { id: sharedDraft.id.trim() || undefined, name: sharedDraft.name.trim() || undefined });
    if (!r.ok) { setBanner(r.error); return; }
    setSharedDraft((d: any) => ({ ...d, id: '', name: '' }));
    persistShared(r.shared, `Saved shared ${sharedDraft.kind}: ${r.item.id}`);
  };

  const onDeleteShared: any = (row: any, replacementId: any = '') => {
    const r: any = deleteSharedItem(shared, row.kind, row.id, { replacementId, projectsList: workspaceProjects });
    if (!r.ok) {
      setBlockedDelete({ kind: row.kind, id: row.id, name: row.name, error: r.error, usages: r.usages });
      setReplaceWithId('');
      setBanner(r.error);
      return;
    }
    setBlockedDelete(null);
    setReplaceWithId('');
    persistShared(r.shared, replacementId ? `Reassigned ${row.id} → ${replacementId} and deleted` : `Deleted shared ${row.kind}: ${row.id}`);
  };

  const onMigrateToShared: any = () => {
    const r: any = migrateProjectToShared(shared, project, { id: String(project.id || 'active'), name: project.name || 'Schedule' }, workspaceProjects);
    setBlockedDelete(null);
    persistShared(r.shared, `Migrated ${r.totalMigrated} dictionary item(s) to Shared Workspace (backup saved)`);
  };

  const onRestoreSharedBackup: any = () => {
    const r: any = restoreSharedBackup(shared);
    if (!r.ok) { setBanner(r.error); return; }
    setBlockedDelete(null);
    persistShared(r.shared, 'Restored Shared Workspace Dictionaries from pre-migration backup');
  };

  const commitProj: any = (nextProj: any, label: any, msg: any) => {
    const r: any = api.commit(nextProj, label);
    if (r && r.ok === false) { setBanner(r.error || label); return false; }
    setBanner(msg || label);
    return true;
  };

  const activeTplId: any = dicts.stepTemplates.some((s: any) => s.id === selTplId) ? selTplId : ((dicts.stepTemplates[0] && dicts.stepTemplates[0].id) || '');
  const treeRows: any = useMemo(() => costAccountTreeRows(dicts.costAccounts, expenses), [dicts.costAccounts, expenses]);
  const rollup: any = useMemo(() => computeRateCostRollup(project, rateDraft.effectiveDate, 1), [project, rateDraft.effectiveDate]);
  const shownExpenses: any = useMemo(() => (expFilterAcct ? expenses.filter((e: any) => e.costAccountId === expFilterAcct) : expenses), [expenses, expFilterAcct]);
  const expTotals: any = useMemo(() => shownExpenses.reduce((acc: any, e: any) => ({
    budgeted: acc.budgeted + Number(e.budgetedCost || 0),
    actual: acc.actual + Number(e.actualCost || 0),
    remaining: acc.remaining + Number(e.remainingCost || 0),
  }), { budgeted: 0, actual: 0, remaining: 0 }), [shownExpenses]);

  const onCreateTemplate: any = () => {
    const steps: any = tplStepText.split(',').map((raw: any, i: any) => {
      const [n, w] = raw.split(':');
      return { name: (n || `Step ${i + 1}`).trim(), weight: Number(w || 1) || 1 };
    }).filter((s: any) => s.name);
    const r: any = upsertStepTemplate(project, { name: tplName.trim() || `Template ${dicts.stepTemplates.length + 1}`, steps });
    setSelTplId(r.template.id);
    setTplName('');
    commitProj(r.project, 'Add Step Template', `Added ${r.template.name}`);
  };

  const onBulkAssign: any = () => {
    if (!activeTplId || !pickedActs.length) return;
    const r: any = bulkAssignSteps(project, activeTplId, pickedActs);
    if (!r.ok) { setBanner(r.error); return; }
    commitProj(r.project, 'Assign Steps', `Assigned ${r.template.name} to ${r.count} activities`);
  };

  const onAddRate: any = () => {
    if (!activeResId) return;
    const r: any = upsertResourceRateTier(project, activeResId, (rateDraft as any));
    commitProj(r.project, 'Add Resource Rate Tier', `Saved effective-dated rate (${r.row.effectiveDate}) for ${activeResId}`);
  };

  const onAddRole: any = () => {
    const r: any = upsertRole(project, { name: roleName.trim() || `Role ${dicts.roles.length + 1}`, defaultRate: Number(roleRate) || 0 });
    setRoleName('');
    commitProj(r.project, 'Add Role', `Added role ${r.role.name}`);
  };

  const onAddShift: any = () => {
    const r: any = upsertShift(project, { name: shiftName.trim() || `Shift ${dicts.shifts.length + 1}`, hoursPerShift: Number(shiftHours) || 8 });
    setShiftName('');
    commitProj(r.project, 'Add Shift', `Added shift ${r.shift.name}`);
  };

  const onAddAccount: any = () => {
    const r: any = upsertCostAccount(project, {
      code: acctCode.trim() || `CA.${dicts.costAccounts.length + 1}`,
      name: acctName.trim() || `Cost Account ${dicts.costAccounts.length + 1}`,
      parentId: selAcctId || null,
      budget: Number(acctBudget) || 0,
    });
    setAcctCode('');
    setAcctName('');
    commitProj(r.project, 'Add Cost Account', `Added ${r.account.code} ${r.account.name}`);
  };

  const onAddExpense: any = () => {
    const actId: any = expDraft.activityId || ((project.activities && project.activities[0] && project.activities[0].id) || '');
    const r: any = upsertProjectExpense(project, {
      name: expDraft.name.trim() || `Expense ${expenses.length + 1}`,
      activityId: actId,
      costAccountId: expDraft.costAccountId,
      accrualType: expDraft.accrualType,
      budgetedCost: Number(expDraft.budgetedCost) || 0,
      actualCost: Number(expDraft.actualCost) || 0,
    });
    setExpDraft((d: any) => ({ ...d, name: '' }));
    commitProj(r.project, 'Add Expense', `Added expense ${r.expense.name}`);
  };

  return (
    <div className="c7" data-testid="f213" data-screen="F213">
      <div className="c7-head">
        <span className="c7-title">Enterprise Dictionaries</span>
        <span className="c7-sub">{project.name || 'Schedule'}</span>
        <span className="c7-grow" />
        <Chip kind="info" testid="f213-badge">F213 · SLV1</Chip>
        <Btn onClick={() => api.open('F17', activeResId ? { id: activeResId } : undefined)} data-testid="f213-open-f17">Resources (F17) ↗</Btn>
      </div>
      <Tabs
        tabs={[
          ['steps', `Step Templates (${dicts.stepTemplates.length})`],
          ['rates', `5-Tier Rates & Roles (${resources.length})`],
          ['accounts', `Cost Accounts & Expenses (${dicts.costAccounts.length})`],
          ['shared', 'Shared Dictionaries'],
        ]}
        value={tab}
        onChange={setTab}
        testid="f213-tabs"
      />
      {banner ? <div className="c7-note" data-testid="f213-banner" style={{ padding: '4px 12px' }}>{banner}</div> : null}

      <div className="c7-body">
        {tab === 'steps' ? (
          <div data-testid="f213-tab-steps">
            <Sec title="Step Templates Dictionary (PXO-27)" testid="f213-step-dict">
              <div className="c7-row">
                <label className="c7-lab">Template Name<input type="text" value={tplName} onChange={(e: any) => setTplName(e.target.value)} placeholder="e.g. Concrete Pour QA" data-testid="f213-tpl-name" /></label>
                <label className="c7-lab">Weighted Steps (Name:Weight)<input type="text" value={tplStepText} onChange={(e: any) => setTplStepText(e.target.value)} data-testid="f213-tpl-steps" /></label>
                <Btn kind="primary" disabled={locked} onClick={onCreateTemplate} data-testid="f213-tpl-add">Add Template</Btn>
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>ID</th><th>Name</th><th>Steps</th><th>Total Weight</th><th>Actions</th></tr></thead>
                <tbody>
                  {dicts.stepTemplates.length === 0 ? (
                    <tr><td colSpan={5}>No step templates yet. Create one above to bulk-assign weighted steps.</td></tr>
                  ) : dicts.stepTemplates.map((tpl: any) => {
                    const wt: any = (tpl.steps || []).reduce((acc: any, s: any) => acc + Number(s.weight || 0), 0);
                    return (
                      <tr key={tpl.id} onClick={() => setSelTplId(tpl.id)} data-testid={'f213-tpl-row-' + tpl.id}>
                        <td className="c7-mono">{tpl.id}</td>
                        <td>{tpl.name}</td>
                        <td>{(tpl.steps || []).map((s: any) => `${s.name} (${s.weight})`).join(', ')}</td>
                        <td className="c7-mono">{wt}</td>
                        <td>
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); const r = duplicateStepTemplate(project, tpl.id); commitProj(r.project, 'Duplicate Step Template'); }}>Duplicate</Btn>{' '}
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); commitProj(deleteStepTemplate(project, tpl.id), 'Delete Step Template'); }}>Delete</Btn>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Sec>
            <Sec title="Bulk Assign > Steps (Atomic Undo)" testid="f213-bulk-assign">
              <div className="c7-row">
                <label className="c7-lab">Template
                  <select value={activeTplId} onChange={(e: any) => setSelTplId(e.target.value)} data-testid="f213-assign-tpl">
                    <option value="">Select template...</option>
                    {dicts.stepTemplates.map((tpl: any) => <option key={tpl.id} value={tpl.id}>{tpl.id} · {tpl.name}</option>)}
                  </select>
                </label>
                <Btn kind="primary" disabled={locked || !activeTplId || !pickedActs.length} onClick={onBulkAssign} data-testid="f213-bulk-assign-steps">
                  Assign Steps to {pickedActs.length} Activities
                </Btn>
              </div>
              <div className="c7-row" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                {(project.activities || []).slice(0, 24).map((a: any) => {
                  const id: any = String(a.id);
                  const on: any = pickedActs.includes(id);
                  return (
                    <label key={id} className="c7-check">
                      <input type="checkbox" checked={on} onChange={(e: any) => setPickedActs((prev: any) => (e.target.checked ? [...prev, id] : prev.filter((x: any) => x !== id)))} data-testid={'f213-act-pick-' + id} />
                      {id} ({(a.steps || []).length})
                    </label>
                  );
                })}
              </div>
            </Sec>
          </div>
        ) : null}

        {tab === 'rates' ? (
          <div data-testid="f213-tab-rates">
            <div className="c7-kpis" style={{ marginBottom: 8 }}>
              <Kpi label="Total Rate Rollup" value={fmtMoney(rollup.totalCost)} testid="f213-rollup-total" />
              <Kpi label="Roles" value={dicts.roles.length} />
              <Kpi label="Shift Calendars" value={dicts.shifts.length} />
              <Kpi label="Engine" value={rollup.engine} />
            </div>
            <Sec title="5-Tier Effective-Dated Resource Rates (RSRCRATE / Tables A–E)" testid="f213-rates-sec">
              <div className="c7-row">
                <label className="c7-lab">Resource
                  <select value={activeResId} onChange={(e: any) => setSelResId(e.target.value)} data-testid="f213-res-select">
                    {resources.map((r: any) => <option key={r.id} value={r.id}>{r.id} · {r.name || r.id}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Effective Date<input type="date" value={rateDraft.effectiveDate} onChange={(e: any) => setRateDraft((d: any) => ({ ...d, effectiveDate: e.target.value }))} data-testid="f213-rate-date" /></label>
                <label className="c7-lab">Rate Source
                  <select value={rateDraft.rateSource} onChange={(e: any) => setRateDraft((d: any) => ({ ...d, rateSource: e.target.value }))} data-testid="f213-rate-source">
                    {RATE_SOURCES.map((s: any) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Overtime ×<input type="number" step="0.1" value={rateDraft.overtimeFactor} onChange={(e: any) => setRateDraft((d: any) => ({ ...d, overtimeFactor: +e.target.value }))} /></label>
              </div>
              <div className="c7-row" style={{ marginTop: 6 }}>
                {[1, 2, 3, 4, 5].map((tier: any) => (
                  <label key={tier} className="c7-lab">
                    Tier {tier} ({String.fromCharCode(64 + tier)})
                    <input type="number" value={(rateDraft as any)['pricePerUnit' + tier]} onChange={(e: any) => setRateDraft((d: any) => ({ ...d, ['pricePerUnit' + tier]: +e.target.value }))} data-testid={'f213-tier-' + tier} />
                  </label>
                ))}
                <Btn kind="primary" disabled={locked || !activeResId} onClick={onAddRate} data-testid="f213-rate-save">Save Rate Tier</Btn>
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>Effective</th><th>Tier 1 (A)</th><th>Tier 2 (B)</th><th>Tier 3 (C)</th><th>Tier 4 (D)</th><th>Tier 5 (E)</th><th>OT ×</th><th>Source</th><th>Action</th></tr></thead>
                <tbody>
                  {(dicts.resourceRates[activeResId] || []).length === 0 ? (
                    <tr><td colSpan={9}>No effective-dated tiers for {activeResId || 'selected resource'} yet.</td></tr>
                  ) : (dicts.resourceRates[activeResId] || []).map((row: any) => (
                    <tr key={row.id} data-testid={'f213-rate-row-' + row.id}>
                      <td className="c7-mono">{row.effectiveDate}</td>
                      <td className="c7-mono">{row.pricePerUnit1}</td>
                      <td className="c7-mono">{row.pricePerUnit2}</td>
                      <td className="c7-mono">{row.pricePerUnit3}</td>
                      <td className="c7-mono">{row.pricePerUnit4}</td>
                      <td className="c7-mono">{row.pricePerUnit5}</td>
                      <td className="c7-mono">{row.overtimeFactor}</td>
                      <td>{row.rateSource}</td>
                      <td><Btn disabled={locked} onClick={() => commitProj(deleteResourceRateTier(project, activeResId, row.id), 'Delete Rate Tier')}>Delete</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>
            <Sec title="Roles & Resource Shift Calendars (TT_Rsrc)" testid="f213-roles-shifts">
              <div className="c7-row">
                <label className="c7-lab">Role Name<input type="text" value={roleName} onChange={(e: any) => setRoleName(e.target.value)} placeholder="Lead Engineer" data-testid="f213-role-name" /></label>
                <label className="c7-lab">Default Rate<input type="number" value={roleRate} onChange={(e: any) => setRoleRate(e.target.value)} /></label>
                <Btn disabled={locked} onClick={onAddRole} data-testid="f213-role-add">Add Role</Btn>
                <label className="c7-lab">Shift Name<input type="text" value={shiftName} onChange={(e: any) => setShiftName(e.target.value)} placeholder="Day Shift 8h" data-testid="f213-shift-name" /></label>
                <label className="c7-lab">Hours<input type="number" value={shiftHours} onChange={(e: any) => setShiftHours(e.target.value)} /></label>
                <Btn disabled={locked} onClick={onAddShift} data-testid="f213-shift-add">Add Shift</Btn>
              </div>
              <div className="c7-note" style={{ marginTop: 6 }}>
                Roles: {dicts.roles.map((r: any) => `${r.id} ${r.name} (${fmtMoney(r.defaultRate)}/h)`).join(' · ') || 'None'} | Shifts: {dicts.shifts.map((s: any) => `${s.id} ${s.name} (${s.hoursPerShift}h)`).join(' · ') || 'None'}
              </div>
            </Sec>
          </div>
        ) : null}

        {tab === 'accounts' ? (
          <div data-testid="f213-tab-accounts">
            <Sec title="Hierarchical Cost Accounts (ACCOUNT / Cost Centres)" testid="f213-accounts-sec">
              <div className="c7-row">
                <label className="c7-lab">Code<input type="text" value={acctCode} onChange={(e: any) => setAcctCode(e.target.value)} placeholder="CA.100" data-testid="f213-acct-code" /></label>
                <label className="c7-lab">Name<input type="text" value={acctName} onChange={(e: any) => setAcctName(e.target.value)} placeholder="Marine Spread" data-testid="f213-acct-name" /></label>
                <label className="c7-lab">Budget<input type="number" value={acctBudget} onChange={(e: any) => setAcctBudget(e.target.value)} data-testid="f213-acct-budget" /></label>
                <Btn kind="primary" disabled={locked} onClick={onAddAccount} data-testid="f213-acct-add">Add Account</Btn>
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>Code</th><th>Name</th><th>Base Budget</th><th>Expenses</th><th>Rolled Total</th><th>Hierarchy</th></tr></thead>
                <tbody>
                  {treeRows.length === 0 ? (
                    <tr><td colSpan={6}>No cost accounts defined yet.</td></tr>
                  ) : treeRows.map((c: any) => (
                    <tr key={c.id} onClick={() => setSelAcctId(c.id)} data-testid={'f213-acct-row-' + c.id}>
                      <td className="c7-mono" style={{ paddingLeft: 8 + c.depth * 16 }}>{c.code}</td>
                      <td>{c.name}</td>
                      <td className="c7-mono">{fmtMoney(c.budget)}</td>
                      <td className="c7-mono">{fmtMoney(c.ownExpenses)}</td>
                      <td className="c7-mono">{fmtMoney(c.rolledBudget)}</td>
                      <td>
                        <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); commitProj(indentCostAccount(project, c.id, 1), 'Indent Cost Account'); }} data-testid={'f213-indent-' + c.id}>→</Btn>{' '}
                        <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); commitProj(indentCostAccount(project, c.id, -1), 'Outdent Cost Account'); }} data-testid={'f213-outdent-' + c.id}>←</Btn>{' '}
                        <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); commitProj(deleteCostAccount(project, c.id), 'Delete Cost Account'); }}>Delete</Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>
            <Sec title="Project-Wide Expenses Register (PXO-34)" testid="f213-expenses-sec">
              <div className="c7-kpis" style={{ marginBottom: 8 }}>
                <Kpi label="Budgeted" value={fmtMoney(expTotals.budgeted)} testid="f213-exp-budgeted" />
                <Kpi label="Actual" value={fmtMoney(expTotals.actual)} />
                <Kpi label="Remaining" value={fmtMoney(expTotals.remaining)} />
              </div>
              <div className="c7-row">
                <label className="c7-lab">Expense<input type="text" value={expDraft.name} onChange={(e: any) => setExpDraft((d: any) => ({ ...d, name: e.target.value }))} placeholder="Crane Mob" data-testid="f213-exp-name" /></label>
                <label className="c7-lab">Activity
                  <select value={expDraft.activityId} onChange={(e: any) => setExpDraft((d: any) => ({ ...d, activityId: e.target.value }))} data-testid="f213-exp-act">
                    {(project.activities || []).map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name || a.id}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Cost Account
                  <select value={expDraft.costAccountId} onChange={(e: any) => setExpDraft((d: any) => ({ ...d, costAccountId: e.target.value }))} data-testid="f213-exp-acct">
                    <option value="">None</option>
                    {dicts.costAccounts.map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Accrual
                  <select value={expDraft.accrualType} onChange={(e: any) => setExpDraft((d: any) => ({ ...d, accrualType: e.target.value }))}>
                    {ACCRUAL_TYPES.map((at: any) => <option key={at} value={at}>{at}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Budgeted<input type="number" value={expDraft.budgetedCost} onChange={(e: any) => setExpDraft((d: any) => ({ ...d, budgetedCost: e.target.value }))} data-testid="f213-exp-cost" /></label>
                <Btn kind="primary" disabled={locked} onClick={onAddExpense} data-testid="f213-exp-add">Add Expense</Btn>
              </div>
              <div className="c7-row" style={{ marginTop: 6 }}>
                <label className="c7-lab">Filter by Cost Account
                  <select value={expFilterAcct} onChange={(e: any) => setExpFilterAcct(e.target.value)} data-testid="f213-exp-filter">
                    <option value="">All Accounts</option>
                    {dicts.costAccounts.map((c: any) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                  </select>
                </label>
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>ID</th><th>Activity</th><th>Expense</th><th>Account</th><th>Accrual</th><th>Budgeted</th><th>Actual</th><th>Remaining</th><th>Action</th></tr></thead>
                <tbody>
                  {shownExpenses.length === 0 ? (
                    <tr><td colSpan={9}>No project expenses recorded yet.</td></tr>
                  ) : shownExpenses.map((e: any) => (
                    <tr key={e.id} data-testid={'f213-exp-row-' + e.id}>
                      <td className="c7-mono">{e.id}</td>
                      <td className="c7-mono">{e.activityId}</td>
                      <td>{e.name}</td>
                      <td className="c7-mono">{e.costAccountId || '—'}</td>
                      <td>{e.accrualType}</td>
                      <td className="c7-mono">{fmtMoney(e.budgetedCost)}</td>
                      <td className="c7-mono">{fmtMoney(e.actualCost)}</td>
                      <td className="c7-mono">{fmtMoney(e.remainingCost)}</td>
                      <td><Btn disabled={locked} onClick={() => commitProj(deleteProjectExpense(project, e.id), 'Delete Expense')}>Delete</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {tab === 'shared' ? (
          <div data-testid="f213-tab-shared">
            <div className="c7-kpis" style={{ marginBottom: 8 }}>
              <Kpi label="Schema" value={'v' + shared.schema_version} testid="f213-shared-schema" />
              <Kpi label="Shared Items" value={sharedRows.length} testid="f213-shared-count" />
              <Kpi label="Linked Projects" value={workspaceProjects.length} />
              <Kpi label="Active Usages" value={sharedRows.reduce((a: any, r: any) => a + r.refCount, 0)} testid="f213-shared-usages" />
              <Kpi label="Ready to Migrate" value={migrationPreview.totalNew} testid="f213-migrate-ready" />
            </div>

            <Sec title="Migrate Project Dictionaries to Shared Workspace (SLV-20 / SLV-21)" testid="f213-shared-sec">
              <div className="c7-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <Btn kind="primary" disabled={locked} onClick={onMigrateToShared} data-testid="f213-migrate-btn">
                  Migrate Project Dictionaries to Shared ({migrationPreview.totalNew} new)
                </Btn>
                {shared.backupSnapshot ? (
                  <Btn disabled={locked} onClick={onRestoreSharedBackup} data-testid="f213-restore-backup-btn">
                    Restore Backup Snapshot
                  </Btn>
                ) : null}
                <Btn onClick={() => api.open('F214')} data-testid="f213-open-f214">EPS & Multi-Project (F214) ↗</Btn>
              </div>
              <div className="c7-note" style={{ marginTop: 6 }} data-testid="f213-migrate-preview">
                Preview: {SHARED_DICT_KINDS.map((k: any) => `${k.label}: +${migrationPreview.counts[k.key].newCount}`).join(' · ')}
              </div>
            </Sec>

            {blockedDelete ? (
              <Callout kind="bad" testid="f213-safe-delete-guard">
                <b>Safe-Delete Blocked:</b> {blockedDelete.error} ({blockedDelete.usages.map((u: any) => `${u.projectName}: ${u.entityCount} ref(s)`).join(', ')}).
                <div className="c7-row" style={{ marginTop: 6 }}>
                  <label className="c7-lab">Replace With
                    <select value={replaceWithId} onChange={(e: any) => setReplaceWithId(e.target.value)} data-testid="f213-replace-select">
                      <option value="">Select replacement...</option>
                      {sharedRows.filter((r: any) => r.kind === blockedDelete.kind && r.id !== blockedDelete.id).map((r: any) => (
                        <option key={r.id} value={r.id}>{r.id} · {r.name}</option>
                      ))}
                      <option value="__DETACH__">Detach to Project Local</option>
                    </select>
                  </label>
                  <Btn kind="primary" disabled={locked || !replaceWithId} onClick={() => onDeleteShared(blockedDelete, replaceWithId)} data-testid="f213-replace-delete-btn">
                    Reassign & Delete
                  </Btn>
                  <Btn onClick={() => setBlockedDelete(null)}>Cancel</Btn>
                </div>
              </Callout>
            ) : null}

            <Sec title="Shared Workspace Dictionaries & Where-Used Inspector" testid="f213-shared-list-sec">
              <div className="c7-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <label className="c7-lab">Kind
                  <select value={sharedDraft.kind} onChange={(e: any) => setSharedDraft((d: any) => ({ ...d, kind: e.target.value }))} data-testid="f213-shared-kind">
                    {SHARED_DICT_KINDS.map((k: any) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                  </select>
                </label>
                <label className="c7-lab">ID<input type="text" value={sharedDraft.id} onChange={(e: any) => setSharedDraft((d: any) => ({ ...d, id: e.target.value }))} placeholder="e.g. CAL-7D" data-testid="f213-shared-id" /></label>
                <label className="c7-lab">Name<input type="text" value={sharedDraft.name} onChange={(e: any) => setSharedDraft((d: any) => ({ ...d, name: e.target.value }))} placeholder="e.g. 7-Day Offshore" data-testid="f213-shared-name" /></label>
                <Btn kind="primary" disabled={locked} onClick={onAddSharedItem} data-testid="f213-shared-add">Add Shared Item</Btn>
                <label className="c7-lab">Filter
                  <select value={sharedFilterKind} onChange={(e: any) => setSharedFilterKind(e.target.value)} data-testid="f213-shared-filter">
                    <option value="all">All Kinds ({sharedRows.length})</option>
                    {SHARED_DICT_KINDS.map((k: any) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                  </select>
                </label>
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>Kind</th><th>ID</th><th>Name</th><th>Where Used</th><th>Actions</th></tr></thead>
                <tbody>
                  {filteredSharedRows.length === 0 ? (
                    <tr><td colSpan={5}>No shared dictionary entries yet. Migrate from the active project or add an entry above.</td></tr>
                  ) : filteredSharedRows.map((row: any) => {
                    const rowKey: any = `${row.kind}:${row.id}`;
                    const open: any = inspectRowKey === rowKey;
                    return (
                      <React.Fragment key={rowKey}>
                        <tr data-testid={'f213-shared-row-' + row.id}>
                          <td>{row.kindLabel}</td>
                          <td className="c7-mono">{row.id}</td>
                          <td>{row.name}</td>
                          <td>
                            <Btn onClick={() => setInspectRowKey(open ? '' : rowKey)} data-testid={'f213-where-used-' + row.id}>
                              {row.usages.length ? `${row.usages.length} proj · ${row.refCount} refs` : '0 refs'}
                            </Btn>
                          </td>
                          <td>
                            <Btn disabled={locked} onClick={() => onDeleteShared(row)} data-testid={'f213-shared-del-' + row.id}>Delete</Btn>
                          </td>
                        </tr>
                        {open ? (
                          <tr data-testid={'f213-where-used-detail-' + row.id}>
                            <td colSpan={5}>
                              {row.usages.length === 0
                                ? 'Not referenced by any open workspace project. Safe to delete.'
                                : row.usages.map((u: any) => `${u.projectName} (${u.entityCount} refs: ${u.entities.join(', ')})`).join(' | ')}
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}
      </div>
    </div>
  );
}
