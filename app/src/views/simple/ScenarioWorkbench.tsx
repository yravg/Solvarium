import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { confirmDialog } from '../../util/appDialog.ts';
import { fmtDayISO, solveSimpleCpm } from '../../workspace/logic/simpleProgress.ts';
import { finishDayOf } from '../../util/finishDay.js';
import {
  createScenarioEntry,
  deleteScenario,
  duplicateScenario,
  hydrateScenarios,
  isHostedOrgSyncAvailable,
  loadScenarioIntoLive,
  renameScenario,
  restoreLiveFromScenario,
  togglePinScenario,
} from './scenarioStore.ts';
import ScenarioPromoteModal from './ScenarioPromoteModal.tsx';
import type { AppLike, ScenarioEntry, ScheduleProject } from './scenarioTypes.ts';
import './scenario-workbench.css';

export interface ScenarioWorkbenchProps {
  app: AppLike;
  project: ScheduleProject;
  startISO: string;
  selectedForCompare: string[];
  onToggleCompare: (id: string) => void;
  onOpenMatrix: (ids: string[]) => void;
  onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => unknown;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}

const SOURCE_LABEL_KEYS: Record<string, string> = {
  f80: 'ws.f219.scn_src_f80',
  simple_recovery: 'ws.f219.scn_src_recovery',
  simple_tia: 'ws.f219.scn_src_tia',
  demo_scenarios: 'ws.f219.scn_src_demo',
  canvas: 'ws.f219.scn_src_canvas',
  whatif_lab: 'ws.f219.scn_src_lab',
  agent: 'ws.f219.scn_src_agent',
  user: 'ws.f219.scn_src_user',
};

export default function ScenarioWorkbench({
  app,
  project,
  startISO,
  selectedForCompare,
  onToggleCompare,
  onOpenMatrix,
  onCommit,
  onToast,
  onChanged,
}: ScenarioWorkbenchProps) {
  const [rev, setRev] = useState(0);
  const [newName, setNewName] = useState('');
  const [newNote, setNewNote] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [promoteTarget, setPromoteTarget] = useState<ScenarioEntry | null>(null);

  const scenRev = Number((app && app.state && app.state.scenRev) || 0);
  const scenarios = useMemo(() => {
    void rev;
    void scenRev;
    return hydrateScenarios(app);
  }, [app, rev, scenRev]);

  useEffect(() => {
    if (promoteTarget && !scenarios.some((s) => s.id === promoteTarget.id)) {
      setPromoteTarget(null);
    }
  }, [scenarios, promoteTarget]);

  const hostedSync = isHostedOrgSyncAvailable(app);
  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;

  const liveFinish = useMemo(() => {
    const cpm = solveSimpleCpm(project, schedule);
    return Number((cpm && cpm.makespan) || 0);
  }, [project, schedule]);

  const finishMap = useMemo(() => {
    const out = new Map<string, { days: number; iso: string; delta: number }>();
    for (const s of scenarios) {
      const p: ScheduleProject = s.project.calendars || !project.calendars
        ? s.project
        : { ...s.project, calendars: project.calendars };
      const cpm = solveSimpleCpm(p, schedule);
      const d = Number((cpm && cpm.makespan) || 0);
      out.set(s.id, {
        days: Math.round(d),
        iso: fmtDayISO(startISO, finishDayOf(d)),
        delta: Math.round(d - liveFinish),
      });
    }
    return out;
  }, [scenarios, project, schedule, startISO, liveFinish]);

  const refresh = () => {
    setRev((r) => r + 1);
    if (onChanged) onChanged();
  };

  const handleCreate = () => {
    const entry = createScenarioEntry(app, {
      name: newName.trim() || undefined,
      note: newNote.trim(),
      source: 'user',
      startISO,
    });
    if (entry) {
      setNewName('');
      setNewNote('');
      onToast(tr('ws.f219.scn_saved_toast', { name: entry.name }));
      refresh();
    }
  };

  const handleLoad = (s: ScenarioEntry) => {
    const r = loadScenarioIntoLive(app, s.id);
    if (r.ok) {
      onToast(tr('ws.f219.scn_loaded_toast', { name: s.name }));
      refresh();
    }
  };

  const handleRestoreBase = () => {
    if (restoreLiveFromScenario(app)) {
      onToast(tr('ws.f219.scn_base_restored_toast'));
      refresh();
    }
  };

  const handleCommitRename = (id: string) => {
    const updated = renameScenario(app, id, renameDraft);
    setRenamingId(null);
    setRenameDraft('');
    if (updated) {
      onToast(tr('ws.f219.scn_renamed_toast', { name: updated.name }));
      refresh();
    }
  };

  const handleDuplicate = (s: ScenarioEntry) => {
    const copy = duplicateScenario(app, s.id);
    if (copy) {
      onToast(tr('ws.f219.scn_duplicated_toast', { name: copy.name }));
      refresh();
    }
  };

  const handlePin = (s: ScenarioEntry) => {
    togglePinScenario(app, s.id);
    refresh();
  };

  const handleDelete = async (s: ScenarioEntry) => {
    const ok = await confirmDialog({
      title: tr('ws.f219.scn_delete_title'),
      message: tr('ws.f219.scn_delete_msg', { name: s.name }),
      confirmLabel: tr('ws.f219.scn_delete_btn'),
      tone: 'danger',
      testid: 'scn-delete-confirm',
    });
    if (!ok) return;
    if (deleteScenario(app, s.id)) {
      onToast(tr('ws.f219.scn_deleted_toast', { name: s.name }));
      refresh();
    }
  };

  const handleLaunchCompare = () => {
    const picked = selectedForCompare.filter((id) => scenarios.some((s) => s.id === id));
    if (picked.length >= 2) {
      onOpenMatrix(picked.slice(0, 4));
      return;
    }
    const autoIds = scenarios.slice(0, 4).map((s) => s.id);
    onOpenMatrix(autoIds);
  };

  return (
    <div className="swb-root" data-testid="scn-workbench">
      <div className="swb-card">
        <div className="swb-head">
          <div>
            <h3 className="swb-title">{tr('ws.f219.scn_title', { n: scenarios.length })}</h3>
            <div className="swb-sub">{tr('ws.f219.scn_sub')}</div>
          </div>
          <div className="swb-toolbar">
            <span
              className={'swb-badge ' + (hostedSync ? 'ok' : 'accent')}
              data-testid="scn-sync-badge"
            >
              {hostedSync ? tr('ws.f219.scn_sync_org') : tr('ws.f219.scn_sync_local')}
            </span>
            {app.activeScenarioId ? (
              <button
                type="button"
                className="smw-btn sm"
                data-testid="scn-restore-base"
                onClick={handleRestoreBase}
              >
                {tr('ws.f219.scn_back_live')}
              </button>
            ) : null}
            {scenarios.length < 1 ? (
              <button
                type="button"
                className="smw-btn pri sm"
                data-testid="scn-save-current-empty"
                onClick={handleCreate}
              >
                {tr('ws.f219.scn_save_live_btn')}
              </button>
            ) : (
              <button
                type="button"
                className="smw-btn pri sm"
                data-testid="scn-open-matrix-btn"
                onClick={handleLaunchCompare}
              >
                {tr('ws.f219.scn_compare_btn', {
                  n: Math.min(4, selectedForCompare.length || scenarios.length),
                })}
              </button>
            )}
          </div>
        </div>

        <div className="swb-toolbar" data-testid="scn-create-bar">
          <input
            type="text"
            className="swb-input"
            style={{ flex: '1 1 180px' }}
            data-testid="scn-new-name"
            aria-label={tr('ws.f219.scn_name_ph')}
            placeholder={tr('ws.f219.scn_name_ph')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
          />
          <input
            type="text"
            className="swb-input"
            style={{ flex: '1 1 200px' }}
            data-testid="scn-new-note"
            aria-label={tr('ws.f219.scn_note_ph')}
            placeholder={tr('ws.f219.scn_note_ph')}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
          />
          <button
            type="button"
            className="smw-btn pri"
            data-testid="scn-create-btn"
            onClick={handleCreate}
          >
            {tr('ws.f219.scn_save_live_btn')}
          </button>
        </div>

        {!scenarios.length ? (
          <div className="swb-empty swb-empty-cta" data-testid="scn-empty">
            <div>{tr('ws.f219.scn_empty')}</div>
            <button
              type="button"
              className="smw-btn pri"
              data-testid="scn-empty-save-current"
              onClick={handleCreate}
            >
              {tr('ws.f219.scn_save_live_btn')}
            </button>
          </div>
        ) : (
          <div className="swb-list" data-testid="scn-list">
            {scenarios.map((s) => {
              const isActive = app.activeScenarioId === s.id;
              const isChecked = selectedForCompare.includes(s.id);
              const fin = finishMap.get(s.id);
              const srcKey = SOURCE_LABEL_KEYS[s.source || 'user'] || 'ws.f219.scn_src_user';
              const isRenaming = renamingId === s.id;
              return (
                <div
                  key={s.id}
                  className={'swb-row' + (isActive ? ' is-active' : '')}
                  data-testid={'scn-row-' + s.id}
                >
                  <div className="swb-row-main">
                    <input
                      type="checkbox"
                      aria-label={tr('ws.f219.scn_pick_compare', { name: s.name })}
                      data-testid={'scn-cmp-chk-' + s.id}
                      checked={isChecked}
                      disabled={!isChecked && selectedForCompare.length >= 4}
                      onChange={() => onToggleCompare(s.id)}
                    />
                    <div className="swb-row-meta">
                      <div className="swb-row-name">
                        {isRenaming ? (
                          <span className="swb-toolbar">
                            <input
                              type="text"
                              className="swb-input"
                              data-testid={'scn-rename-input-' + s.id}
                              aria-label={tr('ws.f219.scn_rename_btn')}
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCommitRename(s.id);
                                if (e.key === 'Escape') {
                                  setRenamingId(null);
                                  setRenameDraft('');
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="smw-btn pri sm"
                              data-testid={'scn-rename-save-' + s.id}
                              onClick={() => handleCommitRename(s.id)}
                            >
                              {tr('ws.f219.scn_save')}
                            </button>
                            <button
                              type="button"
                              className="smw-btn sm"
                              onClick={() => {
                                setRenamingId(null);
                                setRenameDraft('');
                              }}
                            >
                              {tr('ws.f219.scn_cancel')}
                            </button>
                          </span>
                        ) : (
                          <span data-testid={'scn-name-' + s.id}>{s.name}</span>
                        )}
                        {isActive ? (
                          <span className="swb-badge ok">{tr('ws.f219.scn_active_badge')}</span>
                        ) : null}
                        {s.pinned ? (
                          <span className="swb-badge warn">{tr('ws.f219.scn_pinned_badge')}</span>
                        ) : null}
                        <span className="swb-badge">{tr(srcKey)}</span>
                      </div>
                      <div className="swb-row-sub">
                        {fin ? (
                          <span className="swb-num">
                            {`${fin.iso} (${fin.days}d · ${fin.delta > 0 ? '+' : ''}${fin.delta}d)`}
                          </span>
                        ) : null}
                        <span>{`${(s.project.activities || []).length} ${tr('ws.f219.scn_acts')}`}</span>
                        {s.note ? <span>{s.note}</span> : null}
                      </div>
                    </div>
                  </div>

                  <div className="swb-row-actions">
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid={'scn-load-' + s.id}
                      onClick={() => handleLoad(s)}
                    >
                      {tr('ws.f219.scn_load_btn')}
                    </button>
                    <button
                      type="button"
                      className="smw-btn pri sm"
                      data-testid={'scn-promote-' + s.id}
                      onClick={() => setPromoteTarget(s)}
                    >
                      {tr('ws.f219.scn_review_promote_btn')}
                    </button>
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid={'scn-rename-' + s.id}
                      onClick={() => {
                        setRenamingId(s.id);
                        setRenameDraft(s.name);
                      }}
                    >
                      {tr('ws.f219.scn_rename_btn')}
                    </button>
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid={'scn-dup-' + s.id}
                      onClick={() => handleDuplicate(s)}
                    >
                      {tr('ws.f219.scn_dup_btn')}
                    </button>
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid={'scn-pin-' + s.id}
                      aria-pressed={!!s.pinned}
                      onClick={() => handlePin(s)}
                    >
                      {s.pinned ? tr('ws.f219.scn_unpin_btn') : tr('ws.f219.scn_pin_btn')}
                    </button>
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid={'scn-del-' + s.id}
                      onClick={() => handleDelete(s)}
                    >
                      {tr('ws.f219.scn_delete_btn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {promoteTarget ? (
        <ScenarioPromoteModal
          app={app}
          liveProject={project}
          scenario={promoteTarget}
          startISO={startISO}
          onCommit={onCommit}
          onPromoted={(msg) => {
            onToast(msg);
            refresh();
          }}
          onClose={() => setPromoteTarget(null)}
        />
      ) : null}
    </div>
  );
}
