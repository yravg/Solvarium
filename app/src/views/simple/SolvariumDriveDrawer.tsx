import React, { useEffect, useMemo, useState } from 'react';
import { getSkills, loadSkills, subscribe } from '../chat/skillStore.ts';
import { bestEffort } from '../../util/safe.js';
import {
  buildInitialParamValues,
  buildUnifiedDriveItems,
  deleteOrgSharedPlaybook,
  extractTemplateParams,
  filterDriveItems,
  findMissingRequiredParams,
  loadDriveOrgData,
  loadLocalMacros,
  loadLocalOrgPlaybooks,
  persistWorkspaceMacros,
  renderTemplateWithValues,
  saveOrgSharedPlaybook,
  slugPlaybookId,
} from './driveStore.ts';
import type {
  DriveItem,
  DriveItemKind,
  DriveItemSource,
  DriveRunPayload,
  OrgSharedPlaybook,
  TemplateParamDef,
  TemplateParamType,
  WorkspaceMacro,
} from './driveTypes.ts';
import './drive-triggers.css';

export interface SolvariumDriveDrawerProps {
  open: boolean;
  scope: string;
  org: string | number | null;
  projectName?: string;
  onClose: () => void;
  onRunItem: (payload: DriveRunPayload) => void | Promise<void>;
}

type DrawerTab = 'library' | 'macros' | 'editor';

interface EditorDraft {
  id: string;
  name: string;
  description: string;
  kind: 'Check' | 'Workflow';
  useWhen: string;
  template: string;
  params: TemplateParamDef[];
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    bestEffort('drive clipboard api')(err);
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (err) {
    bestEffort('drive clipboard fallback')(err);
    return false;
  }
}

function emptyDraft(): EditorDraft {
  return {
    id: '',
    name: '',
    description: '',
    kind: 'Check',
    useWhen: '',
    template: 'Audit {{milestone}} slip exceeding {{slip_days}} days for {{contractor}} and recommend recovery actions.',
    params: [
      { name: 'milestone', label: 'Milestone', type: 'text', defaultValue: 'Project Finish', required: true },
      { name: 'slip_days', label: 'Slip threshold (days)', type: 'number', defaultValue: '5', required: true },
      { name: 'contractor', label: 'Contractor', type: 'text', defaultValue: '', required: false },
    ],
  };
}

export default function SolvariumDriveDrawer({
  open,
  scope,
  org,
  projectName,
  onClose,
  onRunItem,
}: SolvariumDriveDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('library');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<DriveItemSource | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<DriveItemKind | 'all'>('all');
  const [orgPlaybooks, setOrgPlaybooks] = useState<OrgSharedPlaybook[]>(() => loadLocalOrgPlaybooks(scope));
  const [macros, setMacros] = useState<WorkspaceMacro[]>(() => loadLocalMacros(scope));
  const [sync, setSync] = useState<'local' | 'synced' | 'saving' | 'offline'>(org != null ? 'synced' : 'local');
  const [remotePlaybooks, setRemotePlaybooks] = useState<Array<Record<string, unknown>>>([]);
  const [customSkills, setCustomSkills] = useState<Array<{ id: string; name: string; description?: string; body?: string; updatedAt?: string }>>(
    () => (getSkills()?.own || []),
  );
  const [selectedId, setSelectedId] = useState('');
  const [paramDrafts, setParamDrafts] = useState<Record<string, Record<string, string>>>({});
  const [formErr, setFormErr] = useState('');
  const [notice, setNotice] = useState('');
  const [running, setRunning] = useState(false);

  const [macroKey, setMacroKey] = useState('');
  const [macroVal, setMacroVal] = useState('');
  const [macroDesc, setMacroDesc] = useState('');

  const [draft, setDraft] = useState<EditorDraft>(() => emptyDraft());

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setOrgPlaybooks(loadLocalOrgPlaybooks(scope));
    setMacros(loadLocalMacros(scope));

    loadDriveOrgData({ scope, org }).then((snap) => {
      if (!alive) return;
      setOrgPlaybooks(snap.orgPlaybooks);
      setMacros(snap.macros);
      setSync(snap.sync);
    });

    const unsub = subscribe((st: { own?: Array<{ id: string; name: string; description?: string; body?: string; updatedAt?: string }> }) => {
      if (alive && Array.isArray(st?.own)) setCustomSkills(st.own);
    });
    loadSkills().catch(bestEffort('drive load /api/skills'));

    fetch('/api/skills/playbooks', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && Array.isArray(d.playbooks)) setRemotePlaybooks(d.playbooks);
      })
      .catch(bestEffort('drive probe /api/skills/playbooks'));

    return () => {
      alive = false;
      unsub();
    };
  }, [open, scope, org]);

  const allItems = useMemo(
    () =>
      buildUnifiedDriveItems({
        remotePlaybooks: remotePlaybooks as never,
        customSkills,
        orgPlaybooks,
      }),
    [remotePlaybooks, customSkills, orgPlaybooks],
  );

  const counts = useMemo(() => {
    let builtin = 0;
    let skill = 0;
    let orgCount = 0;
    let blueprint = 0;
    for (const it of allItems) {
      if (it.source === 'builtin') builtin += 1;
      else if (it.source === 'skill') skill += 1;
      else if (it.source === 'org') orgCount += 1;
      else if (it.source === 'blueprint') blueprint += 1;
    }
    return { all: allItems.length, builtin, skill, org: orgCount, blueprint };
  }, [allItems]);

  const filtered = useMemo(
    () => filterDriveItems(allItems, { query, source: sourceFilter, kind: kindFilter }),
    [allItems, query, sourceFilter, kindFilter],
  );

  const selected: DriveItem | null = useMemo(
    () => filtered.find((it) => it.id === selectedId) || filtered[0] || null,
    [filtered, selectedId],
  );

  const paramValues = useMemo(() => {
    if (!selected) return {};
    const base = buildInitialParamValues(selected.params, macros);
    const overrides = paramDrafts[selected.id] || {};
    return { ...base, ...overrides };
  }, [selected, macros, paramDrafts]);

  useEffect(() => {
    setFormErr('');
  }, [selected?.id]);

  const setParamField = (name: string, value: string) => {
    if (!selected) return;
    setParamDrafts((prev) => ({
      ...prev,
      [selected.id]: {
        ...(prev[selected.id] || {}),
        [name]: value,
      },
    }));
  };

  const renderedPreview = useMemo(() => {
    if (!selected) return '';
    return renderTemplateWithValues(selected.template, paramValues, macros);
  }, [selected, paramValues, macros]);

  const macroKeySet = useMemo(() => new Set(macros.map((m) => m.key.toLowerCase())), [macros]);

  if (!open) return null;

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 2800);
  };

  const handleRun = async () => {
    if (!selected || running) return;
    const missing = findMissingRequiredParams(selected.params, paramValues);
    if (missing.length > 0) {
      setFormErr(`Fill required parameter(s): ${missing.join(', ')}`);
      return;
    }
    setFormErr('');
    setRunning(true);
    try {
      await onRunItem({
        item: selected,
        renderedPrompt: renderedPreview,
        values: { ...paramValues },
      });
      flash(`Ran ${selected.name}`);
    } finally {
      setRunning(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!selected) return;
    const ok = await copyTextSafe(renderedPreview);
    flash(ok ? 'Prompt copied' : 'Clipboard unavailable');
  };

  const handleSaveMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = macroKey.trim().replace(/[^\w.-]+/g, '_');
    if (!cleanKey) return;
    const next = [
      { key: cleanKey, value: macroVal.trim(), description: macroDesc.trim(), updatedAt: new Date().toISOString() },
      ...macros.filter((m) => m.key.toLowerCase() !== cleanKey.toLowerCase()),
    ];
    setMacros(next);
    setSync(org != null ? 'saving' : 'local');
    const res = await persistWorkspaceMacros(next, { scope, org });
    setMacros(res.macros);
    setSync(res.sync);
    setMacroKey('');
    setMacroVal('');
    setMacroDesc('');
    flash(`Saved variable {{${cleanKey}}}`);
  };

  const handleDeleteMacro = async (key: string) => {
    const next = macros.filter((m) => m.key !== key);
    setMacros(next);
    const res = await persistWorkspaceMacros(next, { scope, org });
    setMacros(res.macros);
    setSync(res.sync);
    flash(`Removed variable {{${key}}}`);
  };

  const openEditorForNew = (seed?: DriveItem | null) => {
    if (seed) {
      setDraft({
        id: seed.source === 'org' && seed.playbookId ? seed.playbookId : '',
        name: seed.source === 'org' ? seed.name : `${seed.name} (Org)`,
        description: seed.description,
        kind: seed.kind === 'Workflow' ? 'Workflow' : 'Check',
        useWhen: seed.useWhen || '',
        template: seed.template,
        params: extractTemplateParams(seed.template, seed.params),
      });
    } else {
      setDraft(emptyDraft());
    }
    setTab('editor');
  };

  const handleDraftTemplateChange = (nextTemplate: string) => {
    setDraft((prev) => ({
      ...prev,
      template: nextTemplate,
      params: extractTemplateParams(nextTemplate, prev.params),
    }));
  };

  const updateDraftParam = (idx: number, patch: Partial<TemplateParamDef>) => {
    setDraft((prev) => ({
      ...prev,
      params: prev.params.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  const handleSaveOrgPlaybook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    setSync(org != null ? 'saving' : 'local');
    const id = draft.id || slugPlaybookId(draft.name);
    const res = await saveOrgSharedPlaybook(
      {
        id,
        name: draft.name.trim(),
        description: draft.description.trim() || 'Org-shared parameterized playbook',
        kind: draft.kind,
        useWhen: draft.useWhen.trim(),
        template: draft.template,
        params: extractTemplateParams(draft.template, draft.params),
      },
      { scope, org },
    );
    setOrgPlaybooks(res.list);
    setSync(res.sync);
    setSelectedId('org:' + res.playbook.id);
    setSourceFilter('all');
    setTab('library');
    flash(`Saved org playbook "${res.playbook.name}"`);
  };

  const handleDeleteOrgPlaybook = async (item: DriveItem) => {
    if (item.source !== 'org' || !item.playbookId) return;
    const res = await deleteOrgSharedPlaybook(item.playbookId, { scope, org });
    setOrgPlaybooks(res.list);
    setSync(res.sync);
    setSelectedId('');
    flash(`Deleted "${item.name}"`);
  };

  const syncLabel =
    sync === 'synced'
      ? 'Synced to org'
      : sync === 'saving'
        ? 'Saving…'
        : sync === 'offline'
          ? 'Saved locally (offline)'
          : 'Saved locally';

  return (
    <div
      className="sd-backdrop"
      data-testid="drive-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="sd-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Solvarium Drive"
        data-testid="solvarium-drive-drawer"
      >
        <header className="sd-head">
          <div className="sd-head-title">
            <h2>Solvarium Drive</h2>
            <span className="sd-pill is-sync" data-testid="drive-sync-badge">{syncLabel}</span>
            {projectName ? <span className="sd-proj-name">{projectName}</span> : null}
          </div>
          <div className="sd-head-actions">
            <button
              type="button"
              className={'sd-tab-btn' + (tab === 'library' ? ' is-on' : '')}
              data-testid="drive-tab-library"
              onClick={() => setTab('library')}
            >
              Library ({counts.all})
            </button>
            <button
              type="button"
              className={'sd-tab-btn' + (tab === 'macros' ? ' is-on' : '')}
              data-testid="drive-tab-macros"
              onClick={() => setTab('macros')}
            >
              Variables ({macros.length})
            </button>
            <button
              type="button"
              className={'sd-tab-btn' + (tab === 'editor' ? ' is-on' : '')}
              data-testid="drive-tab-new"
              onClick={() => openEditorForNew(null)}
            >
              + Org playbook
            </button>
            <button
              type="button"
              className="sd-close-btn"
              aria-label="Close Solvarium Drive"
              data-testid="drive-close"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        {notice ? (
          <div className="sd-notice" role="status" data-testid="drive-notice">
            {notice}
          </div>
        ) : null}

        {tab === 'library' && (
          <div className="sd-body">
            <div className="sd-filters">
              <input
                type="search"
                className="sd-input sd-search"
                placeholder="Search 29 playbooks, custom skills, org runbooks, blueprints…"
                aria-label="Search Solvarium Drive"
                data-testid="drive-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                className="sd-select"
                aria-label="Filter by kind"
                data-testid="drive-kind-filter"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as DriveItemKind | 'all')}
              >
                <option value="all">All kinds</option>
                <option value="Check">Check</option>
                <option value="Workflow">Workflow</option>
                <option value="Skill">Skill</option>
                <option value="Blueprint">Blueprint</option>
              </select>
            </div>

            <div className="sd-src-pills" role="group" aria-label="Filter by source">
              <button
                type="button"
                className={'sd-chip' + (sourceFilter === 'all' ? ' is-on' : '')}
                data-testid="drive-src-all"
                onClick={() => setSourceFilter('all')}
              >
                All ({counts.all})
              </button>
              <button
                type="button"
                className={'sd-chip' + (sourceFilter === 'builtin' ? ' is-on' : '')}
                data-testid="drive-src-builtin"
                onClick={() => setSourceFilter('builtin')}
              >
                Built-in ({counts.builtin})
              </button>
              <button
                type="button"
                className={'sd-chip' + (sourceFilter === 'skill' ? ' is-on' : '')}
                data-testid="drive-src-skill"
                onClick={() => setSourceFilter('skill')}
              >
                Skills ({counts.skill})
              </button>
              <button
                type="button"
                className={'sd-chip' + (sourceFilter === 'org' ? ' is-on' : '')}
                data-testid="drive-src-org"
                onClick={() => setSourceFilter('org')}
              >
                Org-shared ({counts.org})
              </button>
              <button
                type="button"
                className={'sd-chip' + (sourceFilter === 'blueprint' ? ' is-on' : '')}
                data-testid="drive-src-blueprint"
                onClick={() => setSourceFilter('blueprint')}
              >
                Blueprints ({counts.blueprint})
              </button>
            </div>

            <div className="sd-split">
              <div className="sd-list" data-testid="drive-list">
                {filtered.length === 0 ? (
                  <p className="sd-empty">No playbooks or blueprints match this filter.</p>
                ) : (
                  filtered.map((item) => {
                    const isSel = selected?.id === item.id;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={'sd-item' + (isSel ? ' is-sel' : '')}
                        data-testid={'drive-item-' + item.id}
                        aria-selected={isSel}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <div className="sd-item-top">
                          <span className="sd-item-name">{item.name}</span>
                          <span className={'sd-pill is-' + item.source}>{item.sourceLabel}</span>
                        </div>
                        <div className="sd-item-desc">{item.description}</div>
                        <div className="sd-item-meta">
                          {item.command ? <code>{item.command}</code> : null}
                          <span>{item.kind}</span>
                          {item.params.length > 0 ? (
                            <span className="sd-param-count">{item.params.length} param{item.params.length === 1 ? '' : 's'}</span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="sd-detail" data-testid="drive-detail">
                {!selected ? (
                  <p className="sd-empty">Select a playbook or blueprint to configure parameters and run.</p>
                ) : (
                  <>
                    <div className="sd-detail-head">
                      <div>
                        <h3>{selected.name}</h3>
                        <div className="sd-detail-sub">
                          <span className={'sd-pill is-' + selected.source}>{selected.sourceLabel}</span>
                          <span className="sd-pill">{selected.kind}</span>
                          {selected.command ? <code>{selected.command}</code> : null}
                        </div>
                      </div>
                      <div className="sd-detail-tools">
                        {selected.source === 'org' ? (
                          <>
                            <button type="button" className="sd-btn" data-testid="drive-edit-org" onClick={() => openEditorForNew(selected)}>
                              Edit
                            </button>
                            <button type="button" className="sd-btn is-danger" data-testid="drive-delete-org" onClick={() => handleDeleteOrgPlaybook(selected)}>
                              Delete
                            </button>
                          </>
                        ) : selected.source !== 'blueprint' ? (
                          <button type="button" className="sd-btn" data-testid="drive-fork-org" onClick={() => openEditorForNew(selected)}>
                            Save org copy
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <p className="sd-detail-desc">{selected.description}</p>
                    {selected.useWhen ? (
                      <div className="sd-use-when">
                        <b>When to use:</b> {selected.useWhen}
                      </div>
                    ) : null}

                    {selected.params.length > 0 && (
                      <div className="sd-params" data-testid="drive-param-form">
                        <div className="sd-sec-label">Template parameters</div>
                        {selected.params.map((param) => {
                          const fromMacro = macroKeySet.has(param.name.toLowerCase());
                          const val = paramValues[param.name] ?? '';
                          return (
                            <label key={param.name} className="sd-field">
                              <span className="sd-field-hd">
                                <span>
                                  {param.label}
                                  {param.required ? ' *' : ''}
                                </span>
                                <span className="sd-field-tags">
                                  <code>{`{{${param.name}}}`}</code>
                                  <span className="sd-type-tag">{param.type}</span>
                                  {fromMacro ? <span className="sd-macro-tag">macro</span> : null}
                                </span>
                              </span>
                              {param.type === 'select' && param.options && param.options.length > 0 ? (
                                <select
                                  className="sd-select"
                                  data-testid={'drive-param-' + param.name}
                                  value={val}
                                  onChange={(e) => setParamField(param.name, e.target.value)}
                                >
                                  {param.options.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type={param.type === 'number' ? 'number' : param.type === 'date' ? 'date' : 'text'}
                                  className="sd-input"
                                  data-testid={'drive-param-' + param.name}
                                  placeholder={param.placeholder || param.label}
                                  value={val}
                                  onChange={(e) => setParamField(param.name, e.target.value)}
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}

                    <div className="sd-preview-box">
                      <div className="sd-sec-label">Rendered request preview</div>
                      <pre className="sd-preview" data-testid="drive-rendered-preview">{renderedPreview}</pre>
                    </div>

                    {formErr ? <p className="sd-err" role="alert" data-testid="drive-form-err">{formErr}</p> : null}

                    <div className="sd-run-bar">
                      <button
                        type="button"
                        className="sd-btn is-pri"
                        disabled={running}
                        data-testid="drive-run-btn"
                        onClick={handleRun}
                      >
                        {running
                          ? 'Running…'
                          : selected.source === 'blueprint'
                            ? 'Open & Run Blueprint'
                            : 'Run Playbook'}
                      </button>
                      <button type="button" className="sd-btn" data-testid="drive-copy-btn" onClick={handleCopyPrompt}>
                        Copy prompt
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'macros' && (
          <div className="sd-body sd-scroll" data-testid="drive-macros-panel">
            <p className="sd-detail-desc">
              Workspace variables (macros) automatically pre-fill matching <code>{'{{variable}}'}</code> parameters across every Drive playbook and blueprint.
            </p>
            <form className="sd-macro-form" onSubmit={handleSaveMacro}>
              <label className="sd-field">
                <span>Variable name</span>
                <input
                  type="text"
                  className="sd-input"
                  placeholder="e.g. contractor"
                  data-testid="drive-macro-key"
                  value={macroKey}
                  onChange={(e) => setMacroKey(e.target.value)}
                  required
                />
              </label>
              <label className="sd-field">
                <span>Value</span>
                <input
                  type="text"
                  className="sd-input"
                  placeholder="e.g. Acme Offshore"
                  data-testid="drive-macro-val"
                  value={macroVal}
                  onChange={(e) => setMacroVal(e.target.value)}
                  required
                />
              </label>
              <label className="sd-field">
                <span>Note (optional)</span>
                <input
                  type="text"
                  className="sd-input"
                  placeholder="Package lead"
                  data-testid="drive-macro-desc"
                  value={macroDesc}
                  onChange={(e) => setMacroDesc(e.target.value)}
                />
              </label>
              <button type="submit" className="sd-btn is-pri" data-testid="drive-macro-save">
                Save variable
              </button>
            </form>

            <div className="sd-macro-list">
              {macros.length === 0 ? (
                <p className="sd-empty">No workspace variables set yet. Add keys like contractor, milestone, or slip_days.</p>
              ) : (
                macros.map((m) => (
                  <div key={m.key} className="sd-macro-row" data-testid="drive-macro-row">
                    <div className="sd-macro-info">
                      <code>{`{{${m.key}}}`}</code>
                      <b>{m.value}</b>
                      {m.description ? <span className="sd-muted">{m.description}</span> : null}
                    </div>
                    <div className="sd-macro-actions">
                      <button
                        type="button"
                        className="sd-btn"
                        onClick={() => {
                          setMacroKey(m.key);
                          setMacroVal(m.value);
                          setMacroDesc(m.description || '');
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="sd-btn is-danger" onClick={() => handleDeleteMacro(m.key)}>
                        Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'editor' && (
          <form className="sd-body sd-scroll sd-editor" onSubmit={handleSaveOrgPlaybook} data-testid="drive-editor-form">
            <div className="sd-editor-grid">
              <label className="sd-field">
                <span>Playbook name *</span>
                <input
                  type="text"
                  className="sd-input"
                  placeholder="e.g. Contractor Slip Escalation"
                  data-testid="drive-ed-name"
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </label>
              <label className="sd-field">
                <span>Kind</span>
                <select
                  className="sd-select"
                  data-testid="drive-ed-kind"
                  value={draft.kind}
                  onChange={(e) => setDraft((prev) => ({ ...prev, kind: e.target.value === 'Workflow' ? 'Workflow' : 'Check' }))}
                >
                  <option value="Check">Check</option>
                  <option value="Workflow">Workflow</option>
                </select>
              </label>
            </div>

            <label className="sd-field">
              <span>Description</span>
              <input
                type="text"
                className="sd-input"
                placeholder="What this org-shared runbook checks or produces"
                data-testid="drive-ed-desc"
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              />
            </label>

            <label className="sd-field">
              <span>Template prompt (use {'{{milestone}}'}, {'{{slip_days}}'}, {'{{contractor}}'}) *</span>
              <textarea
                className="sd-textarea"
                rows={4}
                data-testid="drive-ed-template"
                value={draft.template}
                onChange={(e) => handleDraftTemplateChange(e.target.value)}
                required
              />
            </label>

            <div className="sd-params">
              <div className="sd-sec-label">Detected template parameters ({draft.params.length})</div>
              {draft.params.length === 0 ? (
                <p className="sd-empty">Include {'{{param_name}}'} tokens in the template prompt to create typed form inputs.</p>
              ) : (
                draft.params.map((p, idx) => (
                  <div key={p.name} className="sd-ed-param-row">
                    <code>{`{{${p.name}}}`}</code>
                    <select
                      className="sd-select"
                      aria-label={`Type for ${p.name}`}
                      value={p.type}
                      onChange={(e) => updateDraftParam(idx, { type: e.target.value as TemplateParamType })}
                    >
                      <option value="text">text</option>
                      <option value="number">number</option>
                      <option value="date">date</option>
                      <option value="select">select</option>
                    </select>
                    <input
                      type="text"
                      className="sd-input"
                      placeholder="Default value"
                      value={p.defaultValue || ''}
                      onChange={(e) => updateDraftParam(idx, { defaultValue: e.target.value })}
                    />
                    <label className="sd-inline-check">
                      <input
                        type="checkbox"
                        checked={Boolean(p.required)}
                        onChange={(e) => updateDraftParam(idx, { required: e.target.checked })}
                      />
                      <span>Required</span>
                    </label>
                  </div>
                ))
              )}
            </div>

            <div className="sd-run-bar">
              <button type="submit" className="sd-btn is-pri" data-testid="drive-editor-save">
                {org != null ? 'Save to Org Drive' : 'Save Playbook'}
              </button>
              <button type="button" className="sd-btn" onClick={() => setTab('library')}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
