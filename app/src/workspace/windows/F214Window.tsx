import React, { useState, useMemo, useEffect } from 'react';
import { useAppRev } from './c08kit.tsx';
import { Chip, Btn, Sec, Kpi, Tabs, Callout } from './c07kit.tsx';
import { STORAGE_KEYS } from '../../ids.ts';
import { bestEffort } from '../../util/safe.js';
import {
  EXTERNAL_LINK_TYPES,
  normalizeEpsState,
  upsertEpsNode,
  moveEpsNode,
  assignProjectToEps,
  deleteEpsNode,
  buildEpsTreeRows,
  computeEpsRollups,
  addExternalLink,
  deleteExternalLink,
  runMultiProjectSchedule,
} from '../../projects/eps.ts';
import type { WinWindowProps } from './winApi.ts';

import { moneyText } from '../../util/money.ts';

function buildCompanionProjects(activeProject: any) {
  const activeId: any = String((activeProject && (activeProject.id || activeProject.code)) || 'PRJ-ACTIVE');
  const activeFmt: any = (activeProject && activeProject.sourceFormat) || '.slv';
  const companions: any = [
    {
      id: activeId,
      code: (activeProject && activeProject.code) || 'ACT-01',
      name: (activeProject && activeProject.name) || 'Active Schedule',
      format: activeFmt,
      isActive: true,
      dirty: false,
      project: activeProject || { activities: [] },
    },
    {
      id: 'PRJ-XER-02',
      code: 'XER-02',
      name: 'Offshore Topsides (P6 XER)',
      format: '.xer',
      isActive: false,
      dirty: false,
      project: {
        id: 'PRJ-XER-02',
        code: 'XER-02',
        name: 'Offshore Topsides (P6 XER)',
        sourceFormat: '.xer',
        activities: [
          { id: 'T100', name: 'Topsides Steel Fabrication', d: 12, pct: 40, preds: [], es: 0, ef: 12, ls: 0, lf: 12, tf: 0, cost: 185000 },
          { id: 'T200', name: 'Module Loadout & Sea-Fastening', d: 6, pct: 0, preds: ['T100'], es: 12, ef: 18, ls: 12, lf: 18, tf: 0, cost: 92000 },
          { id: 'T300', name: 'Offshore Heavy Lift & Hookup', d: 8, pct: 0, preds: ['T200'], es: 18, ef: 26, ls: 18, lf: 26, tf: 0, cost: 240000 },
        ],
      },
    },
    {
      id: 'PRJ-SPRJ-03',
      code: 'SPRJ-03',
      name: 'Pipeline Tie-In (Spider .sprj)',
      format: '.sprj',
      isActive: false,
      dirty: false,
      project: {
        id: 'PRJ-SPRJ-03',
        code: 'SPRJ-03',
        name: 'Pipeline Tie-In (Spider .sprj)',
        sourceFormat: '.sprj',
        activities: [
          { id: 'P100', name: 'Subsea Spool Metrology', d: 5, pct: 20, preds: [], es: 0, ef: 5, ls: 0, lf: 5, tf: 0, cost: 64000 },
          { id: 'P200', name: 'Spool Installation & Hydrotest', d: 7, pct: 0, preds: ['P100'], es: 5, ef: 12, ls: 5, lf: 12, tf: 0, cost: 148000 },
        ],
      },
    },
  ];
  return companions;
}

export default function F214Window({ api, props }: WinWindowProps) {
  useAppRev(api);
  const activeProject: any = api.project() || { activities: [] };
  // MONEY-01: the one on-screen money notation (util/money.ts) - this screen labels every amount with the project's currency code.
  const fmtMoney = (n: any) => moneyText(n, (activeProject && activeProject.currency) || '');
  const locked: any = api.role && api.role() === 'viewer';
  const [tab, setTab] = useState((props && props.tab) || 'eps');
  const [banner, setBanner] = useState('');
  const [guardError, setGuardError] = useState('');

  const epsStorageKey: any = STORAGE_KEYS.projects + '.eps';
  const [projectsMap, setProjectsMap] = useState(() => {
    const entries: any = buildCompanionProjects(activeProject);
    return Object.fromEntries(entries.map((e: any) => [e.id, e]));
  });

  useEffect(() => {
    const activeId: any = String((activeProject && (activeProject.id || activeProject.code)) || 'PRJ-ACTIVE');
    setProjectsMap((prev: any) => {
      const existing: any = prev[activeId];
      return {
        ...prev,
        [activeId]: {
          ...(existing || { id: activeId, code: activeProject.code || 'ACT-01', format: activeProject.sourceFormat || '.slv', isActive: true, dirty: false }),
          name: activeProject.name || 'Active Schedule',
          project: activeProject,
        },
      };
    });
  }, [activeProject]);

  const projectList: any = useMemo(() => Object.values(projectsMap), [projectsMap]);

  const [epsState, setEpsState] = useState(() => {
    try {
      const saved: any = JSON.parse(localStorage.getItem(epsStorageKey) || 'null');
      return normalizeEpsState(saved, projectList);
    } catch {
      return normalizeEpsState(null, projectList);
    }
  });

  useEffect(() => {
    const store: any = api.app && api.app.store;
    if (!store || !store.epsState) return;
    let alive: any = true;
    store.epsState(projectList).then((s: any) => { if (alive) setEpsState(normalizeEpsState(s, projectList)); }).catch(bestEffort('load eps state'));
    return () => { alive = false; };
  }, [api.app]);

  const [openProjectIds, setOpenProjectIds] = useState(() => projectList.slice(0, 2).map((p: any) => p.id));
  const [linkImpacts, setLinkImpacts] = useState<any[]>([]);
  const [horizon, setHorizon] = useState(30);

  const [nodeDraft, setNodeDraft] = useState({ code: '', name: '', manager: '', parentId: 'EPS-ROOT' });
  const [selNodeId, setSelNodeId] = useState('EPS-ROOT');
  const [linkDraft, setLinkDraft] = useState(() => ({
    predProjectId: projectList[0] ? projectList[0].id : '',
    predActivityId: '',
    succProjectId: projectList[1] ? projectList[1].id : (projectList[0] ? projectList[0].id : ''),
    succActivityId: '',
    linkType: 'FS',
    lagDays: '0',
  }));

  const persistEps: any = (next: any, msg: any) => {
    const clean: any = normalizeEpsState(next, projectList);
    setEpsState(clean);
    setGuardError('');
    try { localStorage.setItem(epsStorageKey, JSON.stringify(clean)); } catch (e: any) { bestEffort('cache eps state')(e); }
    const store: any = api.app && api.app.store;
    if (store && store.saveEpsState) store.saveEpsState(clean).catch(bestEffort('save eps state'));
    if (msg) setBanner(msg);
  };

  const treeRows: any = useMemo(() => buildEpsTreeRows(epsState), [epsState]);
  const rollups: any = useMemo(() => computeEpsRollups(epsState, projectsMap), [epsState, projectsMap]);
  const rootRollup: any = rollups[treeRows[0] && treeRows[0].id] || { projectCount: 0, activityCount: 0, earlyStart: 0, earlyFinish: 0, makespanDays: 0, minTotalFloat: 0, totalCost: 0, healthScore: 100, uniqueResources: 0, occupancyPct: 0 };

  const onAddNode: any = () => {
    const r: any = upsertEpsNode(epsState, {
      code: nodeDraft.code.trim() || `EPS.${epsState.nodes.length + 1}`,
      name: nodeDraft.name.trim() || `Portfolio ${epsState.nodes.length + 1}`,
      manager: nodeDraft.manager.trim() || 'PMO Lead',
      parentId: nodeDraft.parentId || null,
    });
    if (!r.ok) { setGuardError(r.error); return; }
    setNodeDraft((d: any) => ({ ...d, code: '', name: '', manager: '' }));
    setSelNodeId(r.node.id);
    persistEps(r.state, `Added EPS node ${r.node.code} · ${r.node.name}`);
  };

  const onRenameNode: any = () => {
    const existing: any = epsState.nodes.find((n: any) => n.id === selNodeId);
    if (!existing) { setGuardError('Select an EPS node to rename.'); return; }
    const r: any = upsertEpsNode(epsState, {
      id: existing.id,
      code: nodeDraft.code.trim() || existing.code,
      name: nodeDraft.name.trim() || existing.name,
      manager: nodeDraft.manager.trim() || existing.manager,
      parentId: nodeDraft.parentId || existing.parentId,
      projectIds: existing.projectIds,
      sortOrder: existing.sortOrder,
    });
    if (!r.ok) { setGuardError(r.error); return; }
    persistEps(r.state, `Renamed EPS node ${r.node.code} · ${r.node.name}`);
  };

  const onDeleteNode: any = (nodeId: any) => {
    const r: any = deleteEpsNode(epsState, nodeId);
    if (!r.ok) {
      setGuardError(r.error);
      setBanner(r.error);
      return;
    }
    persistEps(r.state, `Deleted EPS node ${nodeId}`);
  };

  const onMoveNode: any = (nodeId: any, action: any) => {
    const r: any = moveEpsNode(epsState, nodeId, action);
    if (!r.ok) { setGuardError(r.error); return; }
    persistEps(r.state, `Updated EPS hierarchy (${action})`);
  };

  const onFileProject: any = (projectId: any, targetNodeId: any) => {
    const r: any = assignProjectToEps(epsState, projectId, targetNodeId);
    if (!r.ok) { setGuardError(r.error); return; }
    persistEps(r.state, `Filed ${projectId} into ${targetNodeId}`);
  };

  const toggleOpenProject: any = (pid: any) => {
    setOpenProjectIds((prev: any) => (prev.includes(pid) ? (prev.length > 1 ? prev.filter((x: any) => x !== pid) : prev) : [...prev, pid]));
  };

  const onEditActivity: any = (pid: any, actId: any, field: any, value: any) => {
    setProjectsMap((prev: any) => {
      const entry: any = prev[pid];
      if (!entry) return prev;
      const nextActs: any = (entry.project.activities || []).map((a: any) => {
        if (String(a.id) !== String(actId)) return a;
        if (field === 'd') {
          const d: any = Math.max(0, Number(value) || 0);
          return { ...a, d, ef: Number(a.es || 0) + d };
        }
        if (field === 'pct') return { ...a, pct: Math.min(100, Math.max(0, Number(value) || 0)) };
        return { ...a, [field]: value };
      });
      return {
        ...prev,
        [pid]: { ...entry, dirty: true, project: { ...entry.project, activities: nextActs } },
      };
    });
  };

  const onRunMultiF9: any = () => {
    const subset: any = {};
    for (const pid of openProjectIds) {
      if (projectsMap[pid]) subset[pid] = projectsMap[pid];
    }
    const res: any = runMultiProjectSchedule(subset, epsState.externalLinks);
    setProjectsMap((prev: any) => {
      const next: any = { ...prev };
      for (const [pid, updated] of Object.entries(res.projects) as any) {
        next[pid] = { ...updated, dirty: true };
      }
      return next;
    });
    setLinkImpacts(res.linkImpacts);
    setHorizon(Math.max(10, res.horizon || 10));
    setBanner(`Multi-project F9 complete across ${openProjectIds.length} projects (horizon ${res.horizon}d, ${res.linkImpacts.length} external link(s))`);
  };

  const onSaveDirty: any = () => {
    let saved: any = 0;
    const next: any = { ...projectsMap };
    for (const [pid, entry] of Object.entries(next) as any) {
      if (!entry.dirty) continue;
      if (entry.isActive && api.commit) {
        api.commit(entry.project, 'Multi-Project EPS Edit');
      }
      next[pid] = { ...entry, dirty: false };
      saved++;
    }
    setProjectsMap(next);
    setBanner(saved ? `Saved ${saved} modified project(s)` : 'All open projects are already saved');
  };

  const predProj: any = projectsMap[linkDraft.predProjectId] || projectList[0];
  const succProj: any = projectsMap[linkDraft.succProjectId] || projectList[1] || projectList[0];
  const predActs: any = (predProj && predProj.project && predProj.project.activities) || [];
  const succActs: any = (succProj && succProj.project && succProj.project.activities) || [];

  const onAddExternalLink: any = () => {
    const predId: any = linkDraft.predActivityId || (predActs[0] && String(predActs[0].id)) || '';
    const succId: any = linkDraft.succActivityId || (succActs[0] && String(succActs[0].id)) || '';
    const r: any = addExternalLink(epsState, {
      predProjectId: predProj ? predProj.id : '',
      predActivityId: predId,
      succProjectId: succProj ? succProj.id : '',
      succActivityId: succId,
      linkType: linkDraft.linkType as any,
      lagDays: Number(linkDraft.lagDays) || 0,
    });
    if (!r.ok) { setGuardError(r.error); return; }
    persistEps(r.state, `Added external link ${r.link.predProjectId}:${r.link.predActivityId} ${r.link.linkType}+${r.link.lagDays}d → ${r.link.succProjectId}:${r.link.succActivityId}`);
  };

  const onDeleteExternalLink: any = (id: any) => {
    const r: any = deleteExternalLink(epsState, id);
    persistEps(r.state, `Removed external link ${id}`);
  };

  const dirtyCount: any = projectList.filter((p: any) => p.dirty).length;
  const maxBarEnd: any = Math.max(
    horizon,
    ...openProjectIds.flatMap((pid: any) => ((projectsMap[pid] && projectsMap[pid].project && projectsMap[pid].project.activities) || []).map((a: any) => Number(a.ef ?? ((a.es || 0) + (a.d || 0)))))
  ) || 1;

  return (
    <div className="c7" data-testid="f214" data-screen="F214">
      <div className="c7-head">
        <span className="c7-title">EPS &amp; Multi-Project Workspace</span>
        <span className="c7-sub">{epsState.nodes.length} EPS node(s) · {projectList.length} project(s)</span>
        <span className="c7-grow" />
        <Chip kind="info" testid="f214-badge">F214 · PXO-59</Chip>
        <Btn onClick={() => api.open('F213', { tab: 'shared' })} data-testid="f214-open-f213">Shared Dicts (F213) ↗</Btn>
      </div>

      <Tabs
        tabs={[
          ['eps', `EPS Hierarchy (${epsState.nodes.length})`],
          ['multi', `Multi-Project Activities (${openProjectIds.length})`],
          ['links', `External Links (${epsState.externalLinks.length})`],
        ]}
        value={tab}
        onChange={setTab}
        testid="f214-tabs"
      />

      {banner ? <div className="c7-note" data-testid="f214-banner" style={{ padding: '4px 12px' }}>{banner}</div> : null}
      {guardError ? <Callout kind="bad" testid="f214-guard-callout">{guardError}</Callout> : null}

      <div className="c7-body">
        {tab === 'eps' ? (
          <div data-testid="f214-tab-eps">
            <div className="c7-kpis" style={{ marginBottom: 8 }}>
              <Kpi label="Portfolio Projects" value={rootRollup.projectCount} testid="f214-kpi-projects" />
              <Kpi label="Total Activities" value={rootRollup.activityCount} testid="f214-kpi-activities" />
              <Kpi label="ES–EF" value={`${rootRollup.earlyStart}–${rootRollup.earlyFinish}d`} testid="f214-kpi-finish-range" />
              <Kpi label="Makespan" value={rootRollup.makespanDays + 'd'} />
              <Kpi label="Min Float" value={rootRollup.minTotalFloat + 'd'} testid="f214-kpi-variance" />
              <Kpi label="Portfolio Cost" value={fmtMoney(rootRollup.totalCost)} />
              <Kpi label="Health" value={rootRollup.healthScore + '%'} testid="f214-kpi-status" />
              <Kpi label="Rsrc" value={`${rootRollup.occupancyPct}% · ${rootRollup.uniqueResources}`} testid="f214-kpi-occupancy" />
            </div>

            <Sec title="EPS Hierarchy Tree Editor (SLV-23 / SLV-25)" testid="f214-eps-sec">
              <div className="c7-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <label className="c7-lab">Code<input type="text" value={nodeDraft.code} onChange={(e: any) => setNodeDraft((d: any) => ({ ...d, code: e.target.value }))} placeholder="OFF-01" data-testid="f214-eps-code" /></label>
                <label className="c7-lab">Node Name<input type="text" value={nodeDraft.name} onChange={(e: any) => setNodeDraft((d: any) => ({ ...d, name: e.target.value }))} placeholder="Offshore Projects" data-testid="f214-eps-name" /></label>
                <label className="c7-lab">Responsible Manager (OBS)<input type="text" value={nodeDraft.manager} onChange={(e: any) => setNodeDraft((d: any) => ({ ...d, manager: e.target.value }))} placeholder="Marine Director" data-testid="f214-eps-mgr" /></label>
                <label className="c7-lab">Parent
                  <select value={nodeDraft.parentId} onChange={(e: any) => setNodeDraft((d: any) => ({ ...d, parentId: e.target.value }))} data-testid="f214-eps-parent">
                    <option value="">(Root)</option>
                    {treeRows.map((n: any) => <option key={n.id} value={n.id}>{n.code} · {n.name}</option>)}
                  </select>
                </label>
                <Btn kind="primary" disabled={locked} onClick={onAddNode} data-testid="f214-eps-add">Add EPS Node</Btn>
                <Btn disabled={locked || !selNodeId} onClick={onRenameNode} data-testid="f214-eps-rename">✓</Btn>
              </div>

              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead>
                  <tr><th>Code</th><th>EPS Name</th><th>OBS Manager</th><th>Projects</th><th>Activities</th><th>Makespan</th><th>Cost</th><th>Health</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {treeRows.map((n: any) => {
                    const rk: any = rollups[n.id] || { projectCount: 0, activityCount: 0, makespanDays: 0, totalCost: 0, healthScore: 100 };
                    return (
                      <tr key={n.id} onClick={() => {
                        setSelNodeId(n.id);
                        setNodeDraft({ code: n.code, name: n.name, manager: n.manager || '', parentId: n.parentId || '' });
                      }} data-testid={'f214-eps-row-' + n.id}>
                        <td className="c7-mono" style={{ paddingLeft: 8 + n.depth * 16 }}>{n.code}</td>
                        <td>{n.name}</td>
                        <td>{n.manager || '—'}</td>
                        <td className="c7-mono">{rk.projectCount}</td>
                        <td className="c7-mono">{rk.activityCount}</td>
                        <td className="c7-mono">{rk.makespanDays}d</td>
                        <td className="c7-mono">{fmtMoney(rk.totalCost)}</td>
                        <td className="c7-mono">{rk.healthScore}%</td>
                        <td>
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); onMoveNode(n.id, 'up'); }}>↑</Btn>{' '}
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); onMoveNode(n.id, 'down'); }}>↓</Btn>{' '}
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); onMoveNode(n.id, 'indent'); }} data-testid={'f214-eps-indent-' + n.id}>→</Btn>{' '}
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); onMoveNode(n.id, 'outdent'); }}>←</Btn>{' '}
                          <Btn disabled={locked} onClick={(e: any) => { e.stopPropagation(); onDeleteNode(n.id); }} data-testid={'f214-eps-del-' + n.id}>Delete</Btn>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Sec>

            <Sec title="File Projects into EPS Nodes" testid="f214-eps-filing">
              <table className="c7-tbl">
                <thead><tr><th>Project</th><th>Format</th><th>Activities</th><th>Assigned EPS Node</th><th>Multi-Project</th></tr></thead>
                <tbody>
                  {projectList.map((p: any) => {
                    const ownerNode: any = epsState.nodes.find((n: any) => (n.projectIds || []).includes(p.id));
                    const isOpen: any = openProjectIds.includes(p.id);
                    return (
                      <tr key={p.id} data-testid={'f214-proj-row-' + p.id}>
                        <td><b>{p.name}</b> <span className="c7-mono">({p.code})</span></td>
                        <td className="c7-mono">{p.format}</td>
                        <td className="c7-mono">{(p.project.activities || []).length}</td>
                        <td>
                          <select aria-label={'Assigned EPS node for ' + p.name} value={ownerNode ? ownerNode.id : ''} disabled={locked} onChange={(e: any) => onFileProject(p.id, e.target.value)} data-testid={'f214-file-' + p.id}>
                            {epsState.nodes.map((n: any) => <option key={n.id} value={n.id}>{n.code} · {n.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <Btn onClick={() => { if (!isOpen) toggleOpenProject(p.id); setTab('multi'); }} data-testid={'f214-open-multi-' + p.id}>
                            {isOpen ? 'Open in Multi-View' : 'Add to Multi-View'}
                          </Btn>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {tab === 'multi' ? (
          <div data-testid="f214-tab-multi">
            <Sec title="Open Projects (Heterogeneous Formats: .slv, .sprj, .xer, XML, JSON)" testid="f214-multi-bar">
              <div className="c7-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                {projectList.map((p: any) => {
                  const on: any = openProjectIds.includes(p.id);
                  return (
                    <label key={p.id} className="c7-check">
                      <input type="checkbox" checked={on} onChange={() => toggleOpenProject(p.id)} data-testid={'f214-pick-proj-' + p.id} />
                      <span>{p.name} ({p.format}){p.dirty ? ' *' : ''}</span>
                    </label>
                  );
                })}
                <span className="c7-grow" />
                <Btn kind="primary" disabled={locked} onClick={onRunMultiF9} data-testid="f214-run-f9">Run Multi-Project F9</Btn>
                <Btn disabled={locked || dirtyCount === 0} onClick={onSaveDirty} data-testid="f214-save-dirty">Save Dirty ({dirtyCount})</Btn>
              </div>
            </Sec>

            <Sec title="Side-by-Side Editable Activities & Portfolio Gantt (SLV-24)" testid="f214-multi-table">
              <table className="c7-tbl">
                <thead>
                  <tr><th>Project / ID</th><th>Activity Name</th><th>Dur (d)</th><th>%</th><th>ES</th><th>EF</th><th>TF</th><th>Gantt Timeline</th></tr>
                </thead>
                <tbody>
                  {openProjectIds.map((pid: any) => {
                    const entry: any = projectsMap[pid];
                    if (!entry) return null;
                    const acts: any = (entry.project.activities || []).slice(0, 15);
                    return (
                      <React.Fragment key={pid}>
                        <tr data-testid={'f214-band-' + pid}>
                          <td colSpan={8}>
                            <b>{entry.name}</b> · <span className="c7-mono">{entry.format}</span> · {acts.length} activities {entry.dirty ? <Chip kind="warn">Modified</Chip> : <Chip kind="info">Clean</Chip>}
                          </td>
                        </tr>
                        {acts.map((a: any) => {
                          const es: any = Number(a.es ?? 0);
                          const dur: any = Math.max(0, Number(a.d ?? a.dur ?? 0));
                          const ef: any = Number(a.ef ?? (es + dur));
                          const leftPct: any = Math.min(95, Math.max(0, (es / maxBarEnd) * 100));
                          const widthPct: any = Math.max(4, Math.min(100 - leftPct, ((ef - es) / maxBarEnd) * 100));
                          return (
                            <tr key={pid + ':' + a.id} data-testid={'f214-act-' + pid + '-' + a.id}>
                              <td className="c7-mono">{a.id}</td>
                              <td>
                                <input
                                  type="text"
                                  value={a.name || ''}
                                  disabled={locked}
                                  onChange={(e: any) => onEditActivity(pid, a.id, 'name', e.target.value)}
                                  data-testid={'f214-edit-name-' + pid + '-' + a.id}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  style={{ width: 58 }}
                                  value={dur}
                                  disabled={locked}
                                  onChange={(e: any) => onEditActivity(pid, a.id, 'd', e.target.value)}
                                  data-testid={'f214-edit-dur-' + pid + '-' + a.id}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  style={{ width: 52 }}
                                  value={Number(a.pct || 0)}
                                  disabled={locked}
                                  onChange={(e: any) => onEditActivity(pid, a.id, 'pct', e.target.value)}
                                />
                              </td>
                              <td className="c7-mono">{es}</td>
                              <td className="c7-mono">{ef}</td>
                              <td className="c7-mono">{Number(a.tf ?? 0)}</td>
                              <td style={{ minWidth: 160 }}>
                                <div style={{ position: 'relative', height: 12, background: 'var(--bg-subtle, var(--surface-2))', borderRadius: 2 }}>
                                  <div
                                    style={{
                                      position: 'absolute',
                                      left: leftPct + '%',
                                      width: widthPct + '%',
                                      top: 1,
                                      bottom: 1,
                                      borderRadius: 2,
                                      background: a.critical ? 'var(--danger, var(--bad))' : 'var(--accent)',
                                    }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {tab === 'links' ? (
          <div data-testid="f214-tab-links">
            <Sec title="Cross-Project External Relationship Editor (SLV-29)" testid="f214-links-sec">
              <div className="c7-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <label className="c7-lab">Predecessor Project
                  <select value={linkDraft.predProjectId} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, predProjectId: e.target.value, predActivityId: '' }))} data-testid="f214-link-pred-proj">
                    {projectList.map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Pred Activity
                  <select value={linkDraft.predActivityId} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, predActivityId: e.target.value }))} data-testid="f214-link-pred-act">
                    {predActs.slice(0, 30).map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name || a.id}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Type
                  <select value={linkDraft.linkType} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, linkType: e.target.value }))} data-testid="f214-link-type">
                    {EXTERNAL_LINK_TYPES.map((t: any) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Lag (d)<input type="number" style={{ width: 64 }} value={linkDraft.lagDays} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, lagDays: e.target.value }))} data-testid="f214-link-lag" /></label>
                <label className="c7-lab">Successor Project
                  <select value={linkDraft.succProjectId} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, succProjectId: e.target.value, succActivityId: '' }))} data-testid="f214-link-succ-proj">
                    {projectList.map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                  </select>
                </label>
                <label className="c7-lab">Succ Activity
                  <select value={linkDraft.succActivityId} onChange={(e: any) => setLinkDraft((d: any) => ({ ...d, succActivityId: e.target.value }))} data-testid="f214-link-succ-act">
                    {succActs.slice(0, 30).map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name || a.id}</option>)}
                  </select>
                </label>
                <Btn kind="primary" disabled={locked} onClick={onAddExternalLink} data-testid="f214-link-add">Add External Link</Btn>
                <Btn disabled={locked} onClick={onRunMultiF9} data-testid="f214-links-recalc">Recalculate (F9)</Btn>
              </div>

              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead>
                  <tr><th>ID</th><th>Predecessor</th><th>Type / Lag</th><th>Successor</th><th>External Date</th><th>Impact</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {epsState.externalLinks.length === 0 ? (
                    <tr><td colSpan={7}>No cross-project external links defined yet. Add one above to link activities across open projects.</td></tr>
                  ) : epsState.externalLinks.map((l: any) => {
                    const imp: any = linkImpacts.find((x: any) => x.linkId === l.id);
                    return (
                      <tr key={l.id} data-testid={'f214-link-row-' + l.id}>
                        <td className="c7-mono">{l.id}</td>
                        <td className="c7-mono">{l.predProjectId} : {l.predActivityId}</td>
                        <td className="c7-mono">{l.linkType}{l.lagDays ? ` +${l.lagDays}d` : ''}</td>
                        <td className="c7-mono">{l.succProjectId} : {l.succActivityId}</td>
                        <td className="c7-mono">{imp ? `Day ${imp.externalDateDay}` : 'Run F9'}</td>
                        <td>{imp ? (imp.driving ? <Chip kind="warn">Driving</Chip> : <Chip kind="info">Non-Driving</Chip>) : '—'}</td>
                        <td><Btn disabled={locked} onClick={() => onDeleteExternalLink(l.id)} data-testid={'f214-link-del-' + l.id}>Delete</Btn></td>
                      </tr>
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
