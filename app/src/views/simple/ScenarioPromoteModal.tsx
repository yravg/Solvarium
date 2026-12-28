import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import {
  computeScenarioDiff,
  lockScenarioAsBaseline,
  promoteScenarioToLive,
} from './scenarioStore.ts';
import type {
  AppLike,
  BaselineSlotChoice,
  ScenarioEntry,
  ScheduleProject,
} from './scenarioTypes.ts';
import './scenario-workbench.css';

export interface ScenarioPromoteModalProps {
  app: AppLike;
  liveProject: ScheduleProject;
  scenario: ScenarioEntry;
  startISO: string;
  onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => unknown;
  onPromoted: (msg: string) => void;
  onClose: () => void;
}

export default function ScenarioPromoteModal({
  app,
  liveProject,
  scenario,
  startISO,
  onCommit,
  onPromoted,
  onClose,
}: ScenarioPromoteModalProps) {
  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;
  const diff = useMemo(
    () =>
      computeScenarioDiff(
        liveProject,
        scenario,
        startISO,
        schedule && typeof schedule.cpm === 'function' ? (p) => schedule.cpm(p) : undefined,
      ),
    [liveProject, scenario, startISO, schedule],
  );

  const [selected, setSelected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(diff.items.map((it) => [it.key, true])),
  );
  const [blSlot, setBlSlot] = useState<BaselineSlotChoice>('BL1');
  const [err, setErr] = useState('');

  useEffect(() => {
    setSelected(Object.fromEntries(diff.items.map((it) => [it.key, true])));
    setErr('');
  }, [diff]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pickedKeys = useMemo(
    () => diff.items.filter((i) => selected[i.key]).map((i) => i.key),
    [diff.items, selected],
  );

  const toggleAll = (checked: boolean) => {
    setSelected(Object.fromEntries(diff.items.map((i) => [i.key, checked])));
  };

  const handlePromote = () => {
    setErr('');
    const res = promoteScenarioToLive(app, scenario, pickedKeys, { startISO, onCommit });
    if (!res.ok) {
      setErr(res.error || tr('ws.f219.scn_promote_fail'));
      return;
    }
    onPromoted(
      tr('ws.f219.scn_promoted_toast', {
        name: scenario.name,
        n: res.appliedCount,
        fin: res.finishAfterISO,
      }),
    );
    onClose();
  };

  const handleLockBaseline = () => {
    setErr('');
    const res = lockScenarioAsBaseline(app, scenario, blSlot, { startISO, onCommit });
    if (!res.ok) {
      setErr(res.error || tr('ws.f219.scn_bl_fail'));
      return;
    }
    onPromoted(
      tr('ws.f219.scn_bl_toast', {
        name: scenario.name,
        slot: blSlot,
      }),
    );
    onClose();
  };

  const deltaLabel =
    diff.finishDelta > 0
      ? `+${diff.finishDelta}d`
      : diff.finishDelta < 0
        ? `${diff.finishDelta}d`
        : '0d';

  return (
    <div
      className="swb-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tr('ws.f219.scn_promote_title', { name: scenario.name })}
      data-testid="scn-promote-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="swb-modal">
        <div className="swb-modal-head">
          <div>
            <h3 className="swb-title">{tr('ws.f219.scn_promote_title', { name: scenario.name })}</h3>
            <div className="swb-sub">{tr('ws.f219.scn_promote_sub')}</div>
          </div>
          <button
            type="button"
            className="smw-btn sm"
            data-testid="scn-promote-close"
            onClick={onClose}
          >
            {tr('ws.f219.scn_close')}
          </button>
        </div>

        <div className="swb-modal-body">
          <div className="smw-wf-kpis-3">
            <div className="smw-wf-kpi">
              <span>{tr('ws.f219.kpi_cur_fin')}</span>
              <b data-testid="scn-diff-before">{diff.finishBeforeISO}</b>
              <small>{`${diff.finishBefore}d`}</small>
            </div>
            <div className="smw-wf-kpi">
              <span>{tr('ws.f219.scn_col_finish')}</span>
              <b data-testid="scn-diff-after">{diff.finishAfterISO}</b>
              <small data-testid="scn-diff-delta">{deltaLabel}</small>
            </div>
            <div className="smw-wf-kpi">
              <span>{tr('ws.f219.scn_diff_edits')}</span>
              <b data-testid="scn-diff-count">{`${pickedKeys.length} / ${diff.items.length}`}</b>
              <small>
                {tr('ws.f219.scn_cp_flips_short', {
                  add: diff.criticalAdded.length,
                  rem: diff.criticalRemoved.length,
                })}
              </small>
            </div>
          </div>

          {err ? (
            <div className="smw-wf-alert bad" role="alert" data-testid="scn-promote-error">
              {err}
            </div>
          ) : null}

          <div className="swb-head">
            <span className="swb-sub">{tr('ws.f219.scn_diff_pick_hint')}</span>
            <div className="swb-toolbar">
              <button
                type="button"
                className="smw-btn sm"
                data-testid="scn-diff-select-all"
                onClick={() => toggleAll(true)}
              >
                {tr('ws.f219.scn_select_all')}
              </button>
              <button
                type="button"
                className="smw-btn sm"
                data-testid="scn-diff-select-none"
                onClick={() => toggleAll(false)}
              >
                {tr('ws.f219.scn_select_none')}
              </button>
            </div>
          </div>

          {!diff.groups.length ? (
            <div className="swb-empty" data-testid="scn-diff-empty">
              {tr('ws.f219.scn_diff_identical')}
            </div>
          ) : (
            <div className="swb-list" data-testid="scn-diff-groups">
              {diff.groups.map((g) => (
                <div key={g.id} className="swb-diff-group" data-testid={'scn-diff-act-' + g.id}>
                  <div className="swb-diff-group-hd">
                    <span>{`${g.id} · ${g.name}`}</span>
                    <span className="swb-sub">
                      {g.durBefore != null && g.durAfter != null && g.durBefore !== g.durAfter
                        ? `${g.durBefore}d → ${g.durAfter}d`
                        : ''}
                      {g.finishDelta != null && g.finishDelta !== 0
                        ? ` (${g.finishDelta > 0 ? '+' : ''}${g.finishDelta}d)`
                        : ''}
                    </span>
                  </div>
                  {g.items.map((it) => (
                    <label key={it.key} className="swb-diff-item" data-testid={'scn-diff-item-' + it.key}>
                      <input
                        type="checkbox"
                        checked={!!selected[it.key]}
                        onChange={(e) =>
                          setSelected((prev) => ({ ...prev, [it.key]: e.target.checked }))
                        }
                      />
                      <span>{`${it.kind} · ${it.field}`}</span>
                      <span className="swb-num">
                        {`${it.before == null ? '—' : String(it.before)} → ${it.after == null ? '—' : String(it.after)}`}
                      </span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="swb-modal-foot">
          <div className="swb-toolbar">
            <label htmlFor="scn-bl-slot" className="swb-sub">
              {tr('ws.f219.scn_bl_slot')}
            </label>
            <select
              id="scn-bl-slot"
              className="swb-input"
              data-testid="scn-bl-slot-select"
              value={blSlot}
              onChange={(e) => setBlSlot(e.target.value === 'BL2' ? 'BL2' : 'BL1')}
            >
              <option value="BL1">{tr('ws.f219.scn_bl1_opt')}</option>
              <option value="BL2">{tr('ws.f219.scn_bl2_opt')}</option>
            </select>
            <button
              type="button"
              className="smw-btn"
              data-testid="scn-lock-baseline-btn"
              onClick={handleLockBaseline}
            >
              {tr('ws.f219.scn_lock_bl_btn', { slot: blSlot })}
            </button>
          </div>
          <div className="swb-toolbar">
            <button type="button" className="smw-btn" onClick={onClose}>
              {tr('ws.f219.scn_cancel')}
            </button>
            <button
              type="button"
              className="smw-btn pri"
              data-testid="scn-promote-live-btn"
              disabled={diff.items.length > 0 && pickedKeys.length === 0}
              onClick={handlePromote}
            >
              {tr('ws.f219.scn_promote_live_btn', { n: pickedKeys.length })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
