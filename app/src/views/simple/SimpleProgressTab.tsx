// F218 Weekly Site Progress Update & 2W/3W/6W Field Look-Ahead (SMW44..SMW50, Screen S08).
import type { ReactElement } from 'react';
import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import f218Strings from '../../i18n/ws/f218.json' with { type: 'json' };
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { bestEffort } from '../../util/safe.js';
import {
  fmtDayISO,
  isoToDayIndex,
  solveSimpleCpm,
  detectOutOfSequence,
  buildPeriodUpdateQueue,
  buildMarkOnTrackEdits,
  applyProgressUpdates,
  computeSlipDrivers,
  buildFieldLookahead,
  lookaheadToTsv,
  buildLookaheadPrintHtml,
  copyTextWithFallback,
} from '../../workspace/logic/simpleProgress.ts';
import { calcEngineOptions, setCalcEngineOptions } from '../../workspace/logic/calcEngine.ts';
import { finishDayOf } from '../../util/finishDay.js';
import type { PercentCompleteType } from '../../analysis/progress/progressModel.ts';
import { L } from './simpleLabels.ts';
import SiteProgressSheetModal from '../SiteProgressSheetModal.tsx';
import './simple-workbench.css';
import './simple-workflows.css';

addStrings(f218Strings);

export interface SimpleProgressTabProps {
  app?: Record<string, any> | null;
  project?: Record<string, any> | null;
  cpm?: Record<string, any> | null;
  startISO?: string;
  onCommit?: (label: string, mutator: (p: Record<string, any>) => void) => void;
  onOpenFull?: (winId: string) => void;
  onOpenRecovery?: (actId: string) => void;
  onFocusActivity?: (actId: string) => void;
  onAskSkedy?: (cmd: string, context: string) => void;
  onToast?: (msg: string) => void;
  inFullWindow?: boolean;
}

function printOrSaveHtml(html: string, filename: string): void {
  const w = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  if (w) {
    w.document.write(html);
    w.document.close();
    try { w.focus(); w.print(); } catch (e) { bestEffort('print headless')(e); }
    return;
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function SimpleProgressTab({
  app,
  project: projectProp,
  cpm: cpmProp,
  startISO: startISOProp,
  onCommit,
  onOpenFull,
  onOpenRecovery,
  onFocusActivity,
  onAskSkedy,
  onToast,
  inFullWindow = false,
}: SimpleProgressTabProps): ReactElement {
  useLocale();
  const [, setTick] = useState(0);
  const project = projectProp || (app && app.project) || null;
  const startISO: string = startISOProp || (app && app.state && app.state.startDate) || '2026-06-15';
  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;
  const baseDD: number = Number.isFinite(project && project.dataDate) ? project.dataDate : 0;

  const [subTab, setSubTab] = useState<'update' | 'lookahead'>('update');
  const [targetDD, setTargetDD] = useState<number>(baseDD);
  const [edits, setEdits] = useState<Record<string, Record<string, any>>>({});
  const [pctType, setPctType] = useState<PercentCompleteType>('CP_Drtn');
  const [oosMode, setOosMode] = useState<string>(() => calcEngineOptions(project).progress);
  const [showCompleted, setShowCompleted] = useState<boolean>(false);
  const [horizon, setHorizon] = useState<number>(21);
  const [groupBy, setGroupBy] = useState<'crew' | 'wbs'>('crew');
  const [localToast, setLocalToast] = useState('');

  useEffect(() => {
    setTargetDD(baseDD);
    setEdits({});
    setOosMode(calcEngineOptions(project).progress);
  }, [project && project.code, project && project.name, baseDD]);

  const notify = useCallback((msg: string) => {
    if (onToast) onToast(msg);
    else if (app && typeof app.toast === 'function') app.toast(msg);
    setLocalToast(msg);
  }, [onToast, app]);

  useEffect(() => {
    if (!localToast) return undefined;
    const t = setTimeout(() => setLocalToast(''), 3200);
    return () => clearTimeout(t);
  }, [localToast]);

  const baseCpm = useMemo(() => {
    if (cpmProp && cpmProp.ok) return cpmProp;
    if (app && app.leveled && app.leveled.ok) return app.leveled;
    if (app && app.baseline && app.baseline.ok) return app.baseline;
    return solveSimpleCpm(project, schedule);
  }, [cpmProp, app, project, schedule]);

  const baseOosMode = calcEngineOptions(project).progress;
  const previewProject = useMemo(() => {
    if (!project) return null;
    const base = targetDD === baseDD && !Object.keys(edits).length ? project : applyProgressUpdates(project, edits, targetDD);
    if (!base) return null;
    return oosMode !== calcEngineOptions(base).progress ? setCalcEngineOptions(base, { progress: oosMode }) : base;
  }, [project, edits, targetDD, baseDD, oosMode]);

  const previewCpm = useMemo(() => {
    if (!previewProject) return baseCpm;
    if (previewProject === project) return baseCpm;
    const r = solveSimpleCpm(previewProject, schedule);
    return r && r.ok ? r : baseCpm;
  }, [previewProject, project, schedule, baseCpm]);

  const queue: Array<Record<string, any>> = useMemo(
    () => (previewProject ? buildPeriodUpdateQueue(previewProject, previewCpm, targetDD, startISO, showCompleted, Object.keys(edits), baseCpm) : []),
    [previewProject, previewCpm, baseCpm, targetDD, startISO, showCompleted, edits],
  );
  const oosAlerts: Array<Record<string, any>> = useMemo(() => (previewProject ? detectOutOfSequence(previewProject) : []), [previewProject]);
  const oosDelta = useMemo(() => {
    if (!previewProject || !oosAlerts.length) return null;
    const ret = solveSimpleCpm(setCalcEngineOptions(previewProject, { progress: 'Retained logic' }), schedule);
    const ovr = solveSimpleCpm(setCalcEngineOptions(previewProject, { progress: 'Progress override' }), schedule);
    if (!ret || !ret.ok || !ovr || !ovr.ok) return null;
    const retDay = finishDayOf(ret.makespan);
    const ovrDay = finishDayOf(ovr.makespan);
    return {
      retainedFinish: fmtDayISO(startISO, retDay),
      overrideFinish: fmtDayISO(startISO, ovrDay),
      diffDays: Math.round(retDay - ovrDay),
    };
  }, [previewProject, oosAlerts.length, schedule, startISO]);
  const slipInfo: Record<string, any> | null = useMemo(
    () => (previewProject ? computeSlipDrivers(previewProject, baseCpm, previewCpm, startISO) : null),
    [previewProject, baseCpm, previewCpm, startISO],
  );
  const lookahead: Record<string, any> | null = useMemo(
    () => (previewProject ? buildFieldLookahead(previewProject, previewCpm, startISO, horizon, groupBy) : null),
    [previewProject, previewCpm, startISO, horizon, groupBy],
  );

  const hasDraft = targetDD !== baseDD || Object.keys(edits).length > 0 || oosMode !== baseOosMode;
  const prevDDISO = fmtDayISO(startISO, baseDD);
  const nextDDISO = fmtDayISO(startISO, targetDD);

  const updateRowEdit = (id: string, patch: Record<string, any>): void => {
    setEdits((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), pctType, ...patch } }));
  };

  const handleMarkOnTrack = (): void => {
    if (!previewProject) return;
    const bulk = buildMarkOnTrackEdits(previewProject, previewCpm, targetDD);
    const count = Object.keys(bulk).length;
    setEdits((prev) => ({ ...prev, ...bulk }));
    notify(tr('ws.f218.toast_ontrack', { n: count }));
  };

  const handleRecalc = (): void => {
    if (!slipInfo) return;
    const d = slipInfo.finishDelta;
    const deltaText = d > 0 ? `+${d}d` : `${d}d`;
    notify(tr('ws.f218.toast_recalc', { fin: slipInfo.finishAfterISO, delta: deltaText }));
  };

  const handleApply = (): void => {
    if (!project || !previewProject) return;
    const label = `Progress Update (DD ${nextDDISO})`;
    if (typeof onCommit === 'function') {
      onCommit(label, (p) => {
        const applied = applyProgressUpdates(p, edits, targetDD);
        p.dataDate = applied.dataDate;
        p.activities = applied.activities;
        const withOos = setCalcEngineOptions(p, { progress: oosMode });
        p.ext = withOos.ext;
      });
    } else if (app) {
      if (typeof app.wsCommit === 'function') {
        app.wsCommit(previewProject, label);
      } else {
        if (typeof app.snapUndo === 'function') app.snapUndo(label);
        app.project = previewProject;
        app.baseline = solveSimpleCpm(previewProject, schedule);
        app.leveled = null;
        if (typeof app.forceUpdate === 'function') app.forceUpdate();
      }
      setTick((x) => x + 1);
    }
    setEdits({});
    notify(tr('ws.f218.toast_applied', { dd: nextDDISO, fin: slipInfo ? slipInfo.finishAfterISO : '—' }));
  };

  const handleCopyLookahead = async (): Promise<void> => {
    if (!lookahead) return;
    const tsv = lookaheadToTsv(lookahead.rows);
    await copyTextWithFallback(tsv);
    notify(tr('ws.f218.toast_copied', { n: lookahead.rows.length, w: lookahead.weeks }));
  };

  const handleDownloadXlsx = (): void => {
    if (!lookahead) return;
    const slug = String((project && (project.code || project.name)) || 'schedule').replace(/[^\w-]+/g, '-');
    const rows = [
      ['ID', 'Activity', 'Phase / WBS', 'Crew / Trade', 'Start', 'Finish', 'Rem Dur', 'Total Float', 'Readiness'],
      ...lookahead.rows.map((r: Record<string, any>) => [r.id, r.name, r.wbs, r.crew, r.startISO, r.finishISO, r.remDur, r.tf, r.readiness]),
    ];
    download(`${slug}-${lookahead.weeks}w-lookahead.xlsx`, writeXlsx([{ name: 'Lookahead', rows }]), XLSX_MIME);
  };

  const handlePrintLookahead = (): void => {
    if (!lookahead) return;
    const slug = String((project && (project.code || project.name)) || 'schedule').replace(/[^\w-]+/g, '-');
    printOrSaveHtml(buildLookaheadPrintHtml(previewProject, lookahead, startISO), `${slug}-${lookahead.weeks}w-lookahead.html`);
  };

  const handleOpenFull = (): void => {
    if (typeof onOpenFull === 'function') {
      onOpenFull('F218');
      return;
    }
    if (app) {
      if (typeof app.simpleSet === 'function') app.simpleSet(false);
      if (typeof app.wsOpen === 'function') app.wsOpen('F218');
    }
  };

  const handleOpenRecovery = (actId: string): void => {
    if (typeof onOpenRecovery === 'function') {
      onOpenRecovery(actId);
      return;
    }
    if (app && typeof app.wsOpen === 'function') {
      app.wsOpen('F219', { targetId: actId });
    }
  };

  if (!project) {
    return (
      <div className="smw-wf-root" data-screen="S08" data-testid="smw-progress-empty">
        <div className="smw-wf-scroll">
          <div className="smw-wf-card">{tr('ws.f218.no_project')}</div>
        </div>
      </div>
    );
  }

  const topDriver = slipInfo && slipInfo.drivers.length ? slipInfo.drivers[0] : null;
  const blVar = slipInfo ? slipInfo.blVariance : 0;

  return (
    <div className="smw-wf-root" data-screen="S08" data-testid="f218-progress-root">
      <div className="smw-wf-head">
        <div className="smw-wf-grp">
          <div className="smw-seg" role="tablist" aria-label={tr('ws.f218.title')}>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'update'}
              className={subTab === 'update' ? 'on' : ''}
              data-feature="SMW44"
              data-testid="smw-tab-update"
              onClick={() => setSubTab('update')}
            >
              {tr('ws.f218.tab_update')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'lookahead'}
              className={subTab === 'lookahead' ? 'on' : ''}
              data-feature="SMW48"
              data-testid="smw-tab-lookahead"
              onClick={() => setSubTab('lookahead')}
            >
              {tr('ws.f218.tab_lookahead')}
            </button>
          </div>
          {localToast ? <span className="smw-pill ok" data-testid="smw-progress-toast">{localToast}</span> : null}
        </div>
        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <SiteProgressSheetModal
            app={app}
            project={project}
            cpm={baseCpm}
            startISO={startISO}
            onCommit={onCommit}
            onToast={notify}
            testidPrefix="ops-progress-xlsx"
          />
          {typeof onAskSkedy === 'function' ? (
            <button
              type="button"
              className="smw-btn sm"
              data-feature="SMW64"
              data-testid="smw-f218-ask-skedy"
              onClick={() => onAskSkedy('/update-review', `Weekly progress update DD ${nextDDISO}`)}
            >
              {L.askSkedyF217}
            </button>
          ) : null}
          {!inFullWindow ? (
            <button
              type="button"
              className="smw-btn"
              data-feature="SMW50"
              data-testid="smw-f218-open-full"
              onClick={handleOpenFull}
            >
              {tr('ws.f218.open_full')}
            </button>
          ) : (
            <button
              type="button"
              className="smw-btn sm"
              data-testid="f218-open-f34"
              title={tr('ws.cs.open_f34_tip')}
              onClick={() => app && app.wsOpen && app.wsOpen('F34', { tab: 'p6' })}
            >
              P6 Update Progress (F34)
            </button>
          )}
        </div>
      </div>

      <div className="smw-wf-bar" data-feature="SMW44" data-testid="smw-dd-advance">
        <span>
          {tr('ws.f218.dd_label')}: <b>{prevDDISO}</b> → <b data-testid="smw-dd-current">{nextDDISO}</b>
        </span>
        <button
          type="button"
          className="smw-btn pri sm"
          data-testid="smw-dd-plus7"
          onClick={() => setTargetDD((d) => d + 7)}
        >
          {tr('ws.f218.dd_plus7')}
        </button>
        <button
          type="button"
          className="smw-btn sm"
          data-testid="smw-dd-plus14"
          onClick={() => setTargetDD((d) => d + 14)}
        >
          {tr('ws.f218.dd_plus14')}
        </button>
        <input
          type="date"
          className="smw-input"
          aria-label={tr('ws.f218.dd_aria')}
          data-testid="smw-dd-picker"
          value={/^\d{4}-\d{2}-\d{2}$/.test(nextDDISO) ? nextDDISO : startISO}
          onChange={(e) => {
            const idx = isoToDayIndex(startISO, e.target.value);
            if (idx != null) setTargetDD(idx);
          }}
        />
        <select
          className="smw-input"
          aria-label="Percent complete type"
          data-testid="smw-pct-type"
          value={pctType}
          onChange={(e) => setPctType(e.target.value as PercentCompleteType)}
        >
          <option value="CP_Drtn">% Type: Duration</option>
          <option value="CP_Phys">% Type: Physical</option>
          <option value="CP_Units">% Type: Units</option>
        </select>
        <select
          className="smw-input"
          aria-label="Out-of-sequence logic mode"
          data-testid="smw-oos-mode"
          value={oosMode}
          onChange={(e) => setOosMode(e.target.value)}
        >
          <option value="Retained logic">Logic: Retained</option>
          <option value="Progress override">Logic: Progress Override</option>
        </select>
        <button
          type="button"
          className="smw-btn sm"
          data-feature="SMW46"
          data-testid="smw-mark-ontrack"
          onClick={handleMarkOnTrack}
        >
          {tr('ws.f218.mark_ontrack')}
        </button>
        <button
          type="button"
          className="smw-btn on sm smw-wf-ml-auto"
          data-feature="SMW47"
          data-testid="smw-recalc-btn"
          onClick={handleRecalc}
        >
          {tr('ws.f218.recalc')}
        </button>
        {hasDraft ? (
          <>
            <button type="button" className="smw-btn sm" onClick={() => { setTargetDD(baseDD); setEdits({}); setOosMode(baseOosMode); }}>
              {tr('ws.f218.reset_edits')}
            </button>
            <button type="button" className="smw-btn pri sm" data-testid="smw-progress-apply" onClick={handleApply}>
              {tr('ws.f218.apply_updates')}
            </button>
          </>
        ) : null}
      </div>

      <div className="smw-wf-scroll">
        <div className="smw-wf-kpis">
          <div className="smw-wf-kpi">
            <span>{tr('ws.f218.kpi_finish')}</span>
            <b data-testid="smw-prog-finish">{slipInfo ? slipInfo.finishAfterISO : '—'}</b>
            <small>{slipInfo && slipInfo.finishDelta !== 0 ? `${slipInfo.finishDelta > 0 ? '+' : ''}${slipInfo.finishDelta}d` : '0d'}</small>
          </div>
          <div className="smw-wf-kpi">
            <span>{tr('ws.f218.kpi_bl')}</span>
            <b data-testid="smw-prog-blvar">{blVar > 0 ? `+${blVar}d` : `${blVar}d`}</b>
            <small>{slipInfo ? slipInfo.blFinishISO : '—'}</small>
          </div>
          <div className="smw-wf-kpi">
            <span>{tr('ws.f218.kpi_due')}</span>
            <b data-testid="smw-prog-due-count">{queue.length}</b>
            <small>{nextDDISO}</small>
          </div>
          <div className="smw-wf-kpi">
            <span>{tr('ws.f218.kpi_oos')}</span>
            <b data-testid="smw-prog-oos-count">{oosAlerts.length}</b>
            <small>{slipInfo ? slipInfo.slippedCount : 0}</small>
          </div>
        </div>

        {oosAlerts.length > 0 ? (
          <div className="smw-wf-alert bad" data-feature="SMW46" data-testid="smw-oos-alert">
            <span>
              <b>{tr('ws.f218.oos_title')}</b>{' '}
              {tr('ws.f218.oos_body', oosAlerts[0])}
              {oosDelta ? (
                <span data-testid="smw-oos-delta">
                  {` · Retained ${oosDelta.retainedFinish} vs Override ${oosDelta.overrideFinish} (${oosDelta.diffDays > 0 ? `-${oosDelta.diffDays}d` : `${oosDelta.diffDays}d`})`}
                </span>
              ) : null}
            </span>
            {typeof onFocusActivity === 'function' ? (
              <button type="button" className="smw-btn sm" onClick={() => onFocusActivity(oosAlerts[0].id)}>
                {tr('ws.f218.fix_logic')}
              </button>
            ) : null}
          </div>
        ) : null}

        {subTab === 'update' ? (
          <>
            <div className="smw-wf-card" data-feature="SMW45" data-testid="smw-progress-table">
              <div className="smw-wf-row">
                <b>{tr('ws.f218.queue_title', { due: queue.length, slipped: slipInfo ? slipInfo.slippedCount : 0 })}</b>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="checkbox"
                    checked={showCompleted}
                    onChange={(e) => setShowCompleted(e.target.checked)}
                    data-testid="smw-show-completed"
                  />
                  Show completed
                </label>
              </div>
              {queue.length === 0 ? (
                <div className="smw-wf-muted">{tr('ws.f218.empty_queue', { dd: nextDDISO })}</div>
              ) : (
                <div className="smw-wf-tbl-wrap">
                  <table className="smw-wf-tbl">
                    <thead>
                      <tr>
                        <th>{tr('ws.f218.col_id')}</th>
                        <th>{tr('ws.f218.col_act')}</th>
                        <th>{tr('ws.f218.col_status')}</th>
                        <th>{tr('ws.f218.col_as')}</th>
                        <th>{tr('ws.f218.col_af')}</th>
                        <th>{tr('ws.f218.col_rem')}</th>
                        <th>{tr('ws.f218.col_pct')}</th>
                        <th>Actual Cost</th>
                        <th>{tr('ws.f218.col_blvar')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queue.map((r) => (
                        <tr key={r.id} data-testid={'smw-prog-row-' + r.id}>
                          <td><b>{r.id}</b></td>
                          <td>{r.name}</td>
                          <td><span className={'smw-pill ' + r.tone}>{r.statusLabel}</span></td>
                          <td>
                            <input
                              type="date"
                              className="smw-input"
                              aria-label={`${tr('ws.f218.col_as')} ${r.id}`}
                              data-testid={'smw-as-' + r.id}
                              value={/^\d{4}-\d{2}-\d{2}$/.test(r.actStartISO || '') ? r.actStartISO : ''}
                              onChange={(e) => {
                                const day = isoToDayIndex(startISO, e.target.value);
                                if (day != null) updateRowEdit(r.id, { actStart: day, status: r.pct >= 100 ? 'Complete' : 'Active' });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="date"
                              className="smw-input"
                              aria-label={`Actual Finish ${r.id}`}
                              data-testid={'smw-af-' + r.id}
                              value={/^\d{4}-\d{2}-\d{2}$/.test(r.actFinishISO || '') ? r.actFinishISO : ''}
                              onChange={(e) => {
                                const day = isoToDayIndex(startISO, e.target.value);
                                if (day != null) updateRowEdit(r.id, { actFinish: day, pct: 100, remDur: 0, status: 'Complete' });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="365"
                              className="smw-wf-num"
                              aria-label={`${tr('ws.f218.col_rem')} ${r.id}`}
                              data-testid={'smw-rem-' + r.id}
                              value={r.remDur}
                              onChange={(e) => {
                                const val = Math.max(0, Math.round(Number(e.target.value || 0)));
                                updateRowEdit(r.id, { remDur: val, status: val === 0 ? 'Complete' : 'Active' });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              className="smw-wf-num"
                              aria-label={`${tr('ws.f218.col_pct')} ${r.id}`}
                              data-testid={'smw-pct-' + r.id}
                              value={r.pct}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(100, Math.round(Number(e.target.value || 0))));
                                updateRowEdit(r.id, { pct: val, status: val >= 100 ? 'Complete' : val > 0 ? 'Active' : 'NotStart' });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="smw-wf-num"
                              aria-label={`Actual Cost ${r.id}`}
                              data-testid={'smw-ac-' + r.id}
                              value={r.actualCost || ''}
                              placeholder="0"
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value || 0));
                                updateRowEdit(r.id, { actualCost: val });
                              }}
                            />
                          </td>
                          <td>
                            <span className={'smw-pill ' + (r.blVar > 0 ? 'bad' : 'ok')}>
                              {r.blVar > 0 ? `+${r.blVar}d` : `${r.blVar}d`}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div
              className={'smw-wf-alert ' + (topDriver ? '' : 'ok')}
              data-feature="SMW47"
              data-testid="smw-slip-drivers"
            >
              <span>
                <b>{tr('ws.f218.slips_title')}</b>{' '}
                {topDriver && slipInfo
                  ? (topDriver.driverPred
                      ? tr('ws.f218.slips_driver', {
                          id: topDriver.id,
                          name: topDriver.name,
                          var: `+${topDriver.blVar}d`,
                          pred: `${topDriver.driverPred.id} ${topDriver.driverPred.name}`,
                          fin: slipInfo.finishAfterISO,
                        })
                      : tr('ws.f218.slips_no_pred', {
                          id: topDriver.id,
                          name: topDriver.name,
                          var: `+${topDriver.blVar}d`,
                          fin: slipInfo.finishAfterISO,
                        }))
                  : tr('ws.f218.slips_none')}
              </span>
              {topDriver ? (
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid="smw-recover-slip-btn"
                  onClick={() => handleOpenRecovery(topDriver.id)}
                >
                  {tr('ws.f218.recover_slip')}
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="smw-wf-card" data-feature="SMW48" data-testid="smw-lookahead-panel">
            <div className="smw-wf-row">
              <div className="smw-wf-grp">
                <b>{tr('ws.f218.la_title')}</b>
                <div className="smw-seg">
                  {([
                    [14, tr('ws.f218.la_2w'), '2w'],
                    [21, tr('ws.f218.la_3w'), '3w'],
                    [42, tr('ws.f218.la_6w'), '6w'],
                  ] as Array<[number, string, string]>).map(([days, label, key]) => (
                    <button
                      key={key}
                      type="button"
                      className={horizon === days ? 'on' : ''}
                      data-testid={'smw-la-' + key}
                      onClick={() => setHorizon(days)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid="smw-la-group-toggle"
                  onClick={() => setGroupBy((g) => (g === 'crew' ? 'wbs' : 'crew'))}
                >
                  {groupBy === 'crew' ? tr('ws.f218.group_crew') : tr('ws.f218.group_wbs')}
                </button>
              </div>
              <div className="smw-wf-grp">
                <button
                  type="button"
                  className="smw-btn on sm"
                  data-feature="SMW49"
                  data-testid="smw-lookahead-copy"
                  onClick={handleCopyLookahead}
                >
                  {tr('ws.f218.copy_excel')}
                </button>
                <button
                  type="button"
                  className="smw-btn sm"
                  data-feature="SMW49"
                  data-testid="smw-lookahead-print"
                  onClick={handlePrintLookahead}
                >
                  {tr('ws.f218.print_pdf')}
                </button>
                <button
                  type="button"
                  className="smw-btn pri sm"
                  data-feature="SMW49"
                  data-testid="smw-lookahead-xlsx"
                  onClick={handleDownloadXlsx}
                >
                  {tr('ws.f218.dl_xlsx')}
                </button>
              </div>
            </div>

            {!lookahead || lookahead.rows.length === 0 ? (
              <div className="smw-wf-muted">
                {tr('ws.f218.la_empty', { w: Math.round(horizon / 7), dd: nextDDISO })}
              </div>
            ) : (
              <div className="smw-wf-tbl-wrap">
                <table className="smw-wf-tbl" data-testid="smw-lookahead-table">
                  <thead>
                    <tr>
                      <th>{tr('ws.f218.col_id')}</th>
                      <th>{tr('ws.f218.col_act')}</th>
                      <th>{tr('ws.f218.col_crew')}</th>
                      <th>{tr('ws.f218.col_start')}</th>
                      <th>{tr('ws.f218.col_finish')}</th>
                      <th>{tr('ws.f218.col_float')}</th>
                      <th>{tr('ws.f218.col_readiness')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lookahead.groups.map((grp: Record<string, any>) => (
                      <React.Fragment key={grp.name}>
                        <tr className="grp-row">
                          <td colSpan={7}>{grp.name} ({grp.items.length})</td>
                        </tr>
                        {grp.items.map((r: Record<string, any>) => (
                          <tr key={r.id}>
                            <td><b>{r.id}</b></td>
                            <td>{r.name}</td>
                            <td><span className="smw-pill acc">{r.crew}</span></td>
                            <td>{r.startISO}</td>
                            <td>{r.finishISO}</td>
                            <td>
                              <span className={'smw-pill ' + (r.tf <= 0 ? 'bad' : r.tf <= 5 ? 'warn' : 'ok')}>
                                {r.tf}d
                              </span>
                            </td>
                            <td>{r.readiness}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
