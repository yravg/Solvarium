import Delivery from '../whatif/Delivery.tsx';
import { simplePlan } from '../whatif/deliverySources.ts';
// F219 What-If Recovery Lab & Simple Change Order / Delay Impact TIA (SMW51..SMW57, Screen S09).
import type { ReactElement } from 'react';
import { useMemo, useState, useCallback, useEffect } from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import f219Strings from '../../i18n/ws/f219.json' with { type: 'json' };
import { bestEffort } from '../../util/safe.js';
import { moneyText } from '../../util/money.ts';
import {
  solveSimpleCpm,
  copyTextWithFallback,
} from '../../workspace/logic/simpleProgress.ts';
import {
  pickDefaultTargetActivity,
  runRecoveryLab,
  runSimpleTia,
  tiaToTsv,
  buildTiaSummaryHtml,
} from '../../workspace/logic/simpleWhatIf.ts';
import { L } from './simpleLabels.ts';
import ScenarioWorkbench from './ScenarioWorkbench.tsx';
import ScenarioMatrix from './ScenarioMatrix.tsx';
import { createScenarioEntry, hydrateScenarios } from './scenarioStore.ts';
import type { AppLike, ScheduleProject } from './scenarioTypes.ts';
import './simple-workbench.css';
import './simple-workflows.css';

addStrings(f219Strings);

const DeliveryComp = Delivery as (props: Record<string, any>) => ReactElement | null;

export type SimpleWhatIfMode = 'recovery' | 'tia' | 'scenarios' | 'matrix';

export interface SimpleWhatIfLevers {
  crash: boolean;
  fastTrack: boolean;
  calendarShift: boolean;
  levelCrew: boolean;
}

export interface SimpleWhatIfTabProps {
  app?: Record<string, any> | null;
  project?: Record<string, any> | null;
  cpm?: Record<string, any> | null;
  startISO?: string;
  initialMode?: string;
  initialTargetId?: string | null;
  onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => void;
  onApplyLeveled?: (cpm: Record<string, any>) => void;
  onOpenFull?: (winId: string) => void;
  onAskSkedy?: (cmd: string, context: string) => void;
  onToast?: (msg: string) => void;
  inFullWindow?: boolean;
}

// MONEY-01: cost deltas render through the canonical money notation (util/money.ts);
// the component-scoped helper below keys on the project's currency code.

function openPrintableHtml(html: string, filename: string): void {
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

export default function SimpleWhatIfTab({
  app,
  project: projectProp,
  cpm: cpmProp,
  startISO: startISOProp,
  initialMode = 'recovery',
  initialTargetId = null,
  onCommit,
  onApplyLeveled,
  onOpenFull,
  onAskSkedy,
  onToast,
  inFullWindow = false,
}: SimpleWhatIfTabProps): ReactElement {
  useLocale();
  const [, setTick] = useState(0);
  const project = projectProp || (app && app.project) || null;
  // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
  const cur = String((project && (project as any).currency) || '');
  const fmtMoneyDelta = (n: number | null | undefined) => moneyText(n == null ? 0 : +n, cur);
  const startISO: string = startISOProp || (app && app.state && app.state.startDate) || '2026-06-15';
  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;

  const baseCpm = useMemo(() => {
    if (cpmProp && cpmProp.ok) return cpmProp;
    if (app && app.leveled && app.leveled.ok) return app.leveled;
    if (app && app.baseline && app.baseline.ok) return app.baseline;
    return solveSimpleCpm(project, schedule);
  }, [cpmProp, app, project, schedule]);

  const defaultTarget = useMemo<string>(() => {
    if (initialTargetId && project && (project.activities || []).some((a: Record<string, any>) => a.id === initialTargetId)) {
      return initialTargetId;
    }
    const t = pickDefaultTargetActivity(project, baseCpm);
    return t ? t.id : '';
  }, [project, baseCpm, initialTargetId]);

  const [mode, setMode] = useState<SimpleWhatIfMode>(
    initialMode === 'tia' || initialMode === 'scenarios' || initialMode === 'matrix' ? initialMode : 'recovery',
  );
  useEffect(() => {
    setMode(initialMode === 'tia' || initialMode === 'scenarios' || initialMode === 'matrix' ? initialMode : 'recovery');
  }, [initialMode]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const scenRev = Number((app && app.state && app.state.scenRev) || 0);
  const savedScenarios = useMemo(() => {
    void scenRev;
    return hydrateScenarios(app);
  }, [app, scenRev]);
  const toggleCompareId = useCallback((id: string) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev));
  }, []);
  const [targetId, setTargetId] = useState<string>(defaultTarget);
  const [levers, setLevers] = useState<SimpleWhatIfLevers>({ crash: false, fastTrack: false, calendarShift: false, levelCrew: false });
  const [crashDays, setCrashDays] = useState(4);
  const [overlapLag, setOverlapLag] = useState(4);
  const [shiftCalendar, setShiftCalendar] = useState('wd6');

  const [evId, setEvId] = useState('VO-04');
  const [evName, setEvName] = useState('Primary Steel Mill Delivery Slip');
  const [evDur, setEvDur] = useState(12);
  const [evType, setEvType] = useState('FS');
  const [evLag, setEvLag] = useState(0);
  const [evTargets, setEvTargets] = useState<string[]>(() => (defaultTarget ? [defaultTarget] : []));
  const [localToast, setLocalToast] = useState('');

  useEffect(() => {
    if (defaultTarget) {
      setTargetId((cur) => (project && (project.activities || []).some((a: Record<string, any>) => a.id === cur) ? cur : defaultTarget));
      setEvTargets((cur) => {
        const valid = cur.filter((id) => project && (project.activities || []).some((a: Record<string, any>) => a.id === id));
        return valid.length ? valid : [defaultTarget];
      });
    }
  }, [defaultTarget, project]);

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

  const anyLever = levers.crash || levers.fastTrack || levers.calendarShift || levers.levelCrew;

  const recovery: Record<string, any> | null = useMemo(() => {
    if (!project) return null;
    return runRecoveryLab(project, baseCpm, schedule, {
      targetId,
      crashDays,
      overlapLag,
      shiftCalendar,
      levers,
      startISO,
    });
  }, [project, baseCpm, schedule, targetId, crashDays, overlapLag, shiftCalendar, levers, startISO]);

  const tia: Record<string, any> | null = useMemo(() => {
    if (!project) return null;
    return runSimpleTia(project, baseCpm, schedule, {
      id: evId,
      name: evName,
      dur: evDur,
      type: evType,
      lag: evLag,
      linkToIds: evTargets.length ? evTargets : (defaultTarget ? [defaultTarget] : []),
    }, startISO);
  }, [project, baseCpm, schedule, evId, evName, evDur, evType, evLag, evTargets, defaultTarget, startISO]);

  const commitClonedProject = (nextProject: Record<string, any> | null, nextCpm: Record<string, any> | null, label: string): void => {
    if (!nextProject) return;
    if (typeof onCommit === 'function') {
      onCommit(label, (p) => {
        p.calendars = nextProject.calendars;
        p.resources = nextProject.resources;
        p.activities = nextProject.activities;
      });
    } else if (app) {
      if (typeof app.wsCommit === 'function') {
        app.wsCommit(nextProject, label);
      } else {
        if (typeof app.snapUndo === 'function') app.snapUndo(label);
        app.project = nextProject;
        app.baseline = nextCpm && nextCpm.ok ? nextCpm : solveSimpleCpm(nextProject, schedule);
        app.leveled = null;
        if (typeof app.forceUpdate === 'function') app.forceUpdate();
      }
      setTick((x) => x + 1);
    }
  };

  const handleApplyRecovery = (): void => {
    if (!recovery || !recovery.ok) return;
    commitClonedProject(recovery.nextProject, recovery.nextCpm, `Recovery Lab (${recovery.targetId})`);
    if (levers.levelCrew && recovery.nextCpm && recovery.nextCpm.ok) {
      if (typeof onApplyLeveled === 'function') {
        onApplyLeveled(recovery.nextCpm);
      } else if (app && typeof app.agentLevelCommit === 'function') {
        app.agentLevelCommit(recovery.nextCpm, app.span ? app.span(baseCpm) : (baseCpm && baseCpm.makespan) || 0);
      }
    }
    setLevers({ crash: false, fastTrack: false, calendarShift: false, levelCrew: false });
    notify(tr('ws.f219.toast_applied', { fin: recovery.finishAfterISO }));
  };

  const handleDiscardRecovery = (): void => {
    setLevers({ crash: false, fastTrack: false, calendarShift: false, levelCrew: false });
    notify(tr('ws.f219.toast_discarded'));
  };

  const handleSaveRecoveryScenario = (): void => {
    if (!recovery || !recovery.ok || !app) return;
    const entry = createScenarioEntry(app, {
      name: `Recovery ${recovery.targetId} (${recovery.daysSaved >= 0 ? '-' + recovery.daysSaved : '+' + Math.abs(recovery.daysSaved)}d)`,
      project: recovery.nextProject,
      note: `${recovery.finishBeforeISO} → ${recovery.finishAfterISO}`,
      source: 'simple_recovery',
      wasLeveled: !!levers.levelCrew,
      startISO,
    });
    if (entry) {
      setTick((x) => x + 1);
      notify(tr('ws.f219.scn_saved_toast', { name: entry.name }));
    }
  };

  const handleSaveTiaScenario = (): void => {
    if (!tia || !tia.ok || !app) return;
    const entry = createScenarioEntry(app, {
      name: `TIA ${tia.fragId} (${tia.deltaDays >= 0 ? '+' : ''}${tia.deltaDays}d)`,
      project: tia.nextProject,
      note: tia.eventName,
      source: 'simple_tia',
      startISO,
    });
    if (entry) {
      setTick((x) => x + 1);
      notify(tr('ws.f219.scn_saved_toast', { name: entry.name }));
    }
  };

  const handleKeepTia = (): void => {
    if (!tia || !tia.ok) return;
    commitClonedProject(tia.nextProject, tia.nextCpm, `TIA Event ${tia.fragId}`);
    notify(tr('ws.f219.toast_kept', { id: tia.fragId, fin: tia.finishAfterISO }));
  };

  const handleCopyTia = async (): Promise<void> => {
    if (!tia || !tia.ok) return;
    await copyTextWithFallback(tiaToTsv(tia, project));
    notify(tr('ws.f219.toast_copied'));
  };

  const handleExportTia = (): void => {
    if (!tia || !tia.ok) return;
    const html = buildTiaSummaryHtml(project, tia, startISO);
    openPrintableHtml(html, `${tia.fragId}-delay-impact-summary.html`);
    notify(tr('ws.f219.toast_exported', { id: tia.fragId }));
  };

  const handleOpenFull = (): void => {
    if (typeof onOpenFull === 'function') {
      onOpenFull('F219');
      return;
    }
    if (app) {
      if (typeof app.simpleSet === 'function') app.simpleSet(false);
      if (typeof app.wsOpen === 'function') app.wsOpen('F219');
    }
  };

  const toggleTargetChip = (id: string): void => {
    setEvTargets((prev) => {
      if (prev.includes(id)) return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      return [...prev, id];
    });
  };

  if (!project) {
    return (
      <div className="smw-wf-root" data-screen="S09" data-testid="smw-whatif-empty">
        <div className="smw-wf-scroll">
          <div className="smw-wf-card">{tr('ws.f219.no_project')}</div>
        </div>
      </div>
    );
  }

  const nonMilestoneActs: Array<Record<string, any>> = (project.activities || []).filter((a: Record<string, any>) => !a.milestone && Number(a.dur || 0) > 0);
  const candidateTargets = nonMilestoneActs
    .slice()
    .sort((a, b) => ((baseCpm && baseCpm.TF ? baseCpm.TF[a.id] : 999) - (baseCpm && baseCpm.TF ? baseCpm.TF[b.id] : 999)))
    .slice(0, 18);

  return (
    <div className="smw-wf-root" data-screen="S09" data-testid="f219-whatif-root">
      <div className="smw-wf-head">
        <div className="smw-wf-grp">
          <div className="smw-seg" role="tablist" aria-label={tr('ws.f219.title')}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'recovery'}
              className={mode === 'recovery' ? 'on' : ''}
              data-feature="SMW51"
              data-testid="smw-tab-recovery"
              onClick={() => setMode('recovery')}
            >
              {tr('ws.f219.tab_recovery')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tia'}
              className={mode === 'tia' ? 'on' : ''}
              data-feature="SMW54"
              data-testid="smw-tab-tia"
              onClick={() => setMode('tia')}
            >
              {tr('ws.f219.tab_tia')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'scenarios'}
              className={mode === 'scenarios' ? 'on' : ''}
              data-testid="smw-tab-scenarios"
              onClick={() => setMode('scenarios')}
            >
              {tr('ws.f219.tab_scenarios', { n: savedScenarios.length })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'matrix'}
              className={mode === 'matrix' ? 'on' : ''}
              data-testid="smw-tab-matrix"
              onClick={() => setMode('matrix')}
            >
              {tr('ws.f219.tab_matrix')}
            </button>
          </div>
          {localToast ? <span className="smw-pill ok" data-testid="smw-whatif-toast">{localToast}</span> : null}
        </div>
        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          {typeof onAskSkedy === 'function' ? (
            <button
              type="button"
              className="smw-btn sm"
              data-feature="SMW64"
              data-testid="smw-f219-ask-skedy"
              onClick={() => onAskSkedy(mode === 'tia' ? '/time-impact' : '/recovery-schedule', `What-If ${mode}`)}
            >
              {L.askSkedyF217}
            </button>
          ) : null}
          {!inFullWindow ? (
            <button
              type="button"
              className="smw-btn"
              data-feature="SMW57"
              data-testid="smw-f219-open-full"
              onClick={handleOpenFull}
            >
              {tr('ws.f219.open_full')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="smw-wf-scroll">
        {mode === 'recovery' ? (
          <>
            <div className="smw-wf-card" data-feature="SMW51" data-testid="smw-whatif-lab">
              <div className="smw-wf-row">
                <b>{tr('ws.f219.sandbox_note')}</b>
                <div className="smw-wf-grp">
                  <label htmlFor="smw-target-sel" className="smw-wf-muted">{tr('ws.f219.target_label')}:</label>
                  <select
                    id="smw-target-sel"
                    className="smw-input"
                    data-testid="smw-recovery-target"
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                  >
                    {nonMilestoneActs.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} · {a.name} ({a.dur}d)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="smw-wf-kpis" data-feature="SMW53" data-testid="smw-recovery-scorecard">
                <div className="smw-wf-kpi">
                  <span>{tr('ws.f219.kpi_cur_fin')}</span>
                  <b data-testid="smw-rec-before">{recovery && recovery.ok ? recovery.finishBeforeISO : '—'}</b>
                  <small>{recovery && recovery.ok ? recovery.engine : ''}</small>
                </div>
                <div className="smw-wf-kpi">
                  <span>{tr('ws.f219.kpi_whatif_fin')}</span>
                  <b data-testid="smw-rec-after">{recovery && recovery.ok ? recovery.finishAfterISO : '—'}</b>
                  <small data-testid="smw-rec-saved">
                    {recovery && recovery.ok
                      ? (recovery.daysSaved > 0
                          ? tr('ws.f219.days_saved', { n: recovery.daysSaved })
                          : recovery.daysSaved < 0
                            ? tr('ws.f219.days_added', { n: Math.abs(recovery.daysSaved) })
                            : tr('ws.f219.no_change'))
                      : '—'}
                  </small>
                </div>
                <div className="smw-wf-kpi">
                  <span>{tr('ws.f219.kpi_cost')}</span>
                  <b data-testid="smw-rec-cost">{recovery && recovery.ok ? fmtMoneyDelta(recovery.costDelta) : moneyText(0, cur)}</b>
                  <small>{recovery && recovery.ok ? `${recovery.affected.length}` : '0'}</small>
                </div>
                <div className="smw-wf-kpi">
                  <span>{tr('ws.f219.kpi_peak')}</span>
                  <b data-testid="smw-rec-peak">{recovery && recovery.ok ? recovery.peakAfter : '—'}</b>
                  <small>{recovery && recovery.ok ? tr('ws.f219.was', { v: recovery.peakBefore }) : ''}</small>
                </div>
              </div>

              <div className="smw-wf-form">
                <div className="smw-wf-field">
                  <label htmlFor="smw-crash-d">{tr('ws.f219.crash_days')}</label>
                  <input
                    id="smw-crash-d"
                    type="number"
                    min="1"
                    max="30"
                    className="smw-input"
                    value={crashDays}
                    onChange={(e) => setCrashDays(Math.max(1, Math.round(Number(e.target.value || 1))))}
                  />
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-overlap-d">{tr('ws.f219.overlap_lag')}</label>
                  <input
                    id="smw-overlap-d"
                    type="number"
                    min="1"
                    max="30"
                    className="smw-input"
                    value={overlapLag}
                    onChange={(e) => setOverlapLag(Math.max(1, Math.round(Number(e.target.value || 1))))}
                  />
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-cal-shift">{tr('ws.f219.shift_cal')}</label>
                  <select
                    id="smw-cal-shift"
                    className="smw-input"
                    value={shiftCalendar}
                    onChange={(e) => setShiftCalendar(e.target.value)}
                  >
                    <option value="wd6">{tr('ws.f219.cal_wd6')}</option>
                    <option value="all7">{tr('ws.f219.cal_all7')}</option>
                  </select>
                </div>
              </div>

              <div className="smw-wf-levers" data-feature="SMW52" data-testid="smw-recovery-levers">
                <button
                  type="button"
                  className={'smw-wf-lever' + (levers.crash ? ' on' : '')}
                  aria-pressed={levers.crash}
                  data-testid="smw-lever-crash"
                  onClick={() => setLevers((l) => ({ ...l, crash: !l.crash }))}
                >
                  <b>{tr('ws.f219.lever_crash', { n: crashDays })}</b>
                  <small>{tr('ws.f219.lever_crash_d')}</small>
                </button>
                <button
                  type="button"
                  className={'smw-wf-lever' + (levers.fastTrack ? ' on' : '')}
                  aria-pressed={levers.fastTrack}
                  data-testid="smw-lever-fasttrack"
                  onClick={() => setLevers((l) => ({ ...l, fastTrack: !l.fastTrack }))}
                >
                  <b>{tr('ws.f219.lever_fast', { n: overlapLag })}</b>
                  <small>{tr('ws.f219.lever_fast_d')}</small>
                </button>
                <button
                  type="button"
                  className={'smw-wf-lever' + (levers.calendarShift ? ' on' : '')}
                  aria-pressed={levers.calendarShift}
                  data-testid="smw-lever-cal"
                  onClick={() => setLevers((l) => ({ ...l, calendarShift: !l.calendarShift }))}
                >
                  <b>{tr('ws.f219.lever_cal', { cal: shiftCalendar })}</b>
                  <small>{tr('ws.f219.lever_cal_d')}</small>
                </button>
                <button
                  type="button"
                  className={'smw-wf-lever' + (levers.levelCrew ? ' on' : '')}
                  aria-pressed={levers.levelCrew}
                  data-testid="smw-lever-level"
                  onClick={() => setLevers((l) => ({ ...l, levelCrew: !l.levelCrew }))}
                >
                  <b>{tr('ws.f219.lever_level')}</b>
                  <small>{tr('ws.f219.lever_level_d')}</small>
                </button>
              </div>
            </div>

            <div className="smw-wf-card" data-feature="SMW53">
              <div className="smw-wf-row">
                <span>
                  <b>{tr('ws.f219.verdict_title')}</b>{' '}
                  {recovery && recovery.ok && anyLever
                    ? tr('ws.f219.verdict_saved', {
                        n: recovery.daysSaved,
                        before: recovery.finishBeforeISO,
                        after: recovery.finishAfterISO,
                        ov: recovery.overloadsAfter,
                      })
                    : tr('ws.f219.verdict_neutral')}
                </span>
                <div className="smw-wf-grp">
                  <DeliveryComp test="smw-recovery-present" disabled={!recovery?.ok || !anyLever} make={() => simplePlan(project, baseCpm, startISO, recovery, { targetId, crashDays, overlapLag, shiftCalendar, levers })} />
                  <button
                    type="button"
                    className="smw-btn"
                    data-testid="smw-recovery-discard"
                    disabled={!anyLever}
                    onClick={handleDiscardRecovery}
                  >
                    {tr('ws.f219.discard')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn"
                    data-testid="smw-recovery-save-scenario"
                    disabled={!anyLever || !recovery || !recovery.ok}
                    onClick={handleSaveRecoveryScenario}
                  >
                    {tr('ws.f219.save_scenario')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn pri"
                    data-testid="smw-recovery-apply"
                    disabled={!anyLever || !recovery || !recovery.ok}
                    onClick={handleApplyRecovery}
                  >
                    {tr('ws.f219.apply')}
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : mode === 'scenarios' ? (
          <ScenarioWorkbench
            app={(app || {}) as AppLike}
            project={project as ScheduleProject}
            startISO={startISO}
            selectedForCompare={compareIds}
            onToggleCompare={toggleCompareId}
            onOpenMatrix={(ids: string[]) => {
              setCompareIds(ids);
              setMode('matrix');
            }}
            onCommit={onCommit}
            onToast={notify}
            onChanged={() => setTick((x) => x + 1)}
          />
        ) : mode === 'matrix' ? (
          <ScenarioMatrix
            app={(app || {}) as AppLike}
            project={project as ScheduleProject}
            startISO={startISO}
            selectedIds={compareIds}
            onChangeSelectedIds={setCompareIds}
            onCommit={onCommit}
            onToast={notify}
            onChanged={() => setTick((x) => x + 1)}
          />
        ) : (
          <>
            <div className="smw-wf-card" data-feature="SMW54" data-testid="smw-tia-builder">
              <div className="smw-wf-row">
                <b>{tr('ws.f219.tia_title')}</b>
                {tia && tia.ok ? (
                  <span className={'smw-pill ' + (tia.deltaDays > 0 ? 'bad' : 'ok')} data-testid="smw-tia-net-impact">
                    {tia.deltaDays >= 0 ? `+${tia.deltaDays}d` : `${tia.deltaDays}d`}
                  </span>
                ) : null}
              </div>

              <div className="smw-wf-form">
                <div className="smw-wf-field">
                  <label htmlFor="smw-ev-id">{tr('ws.f219.ev_id')}</label>
                  <input
                    id="smw-ev-id"
                    className="smw-input"
                    data-testid="smw-tia-id"
                    value={evId}
                    onChange={(e) => setEvId(e.target.value)}
                  />
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-ev-name">{tr('ws.f219.ev_name')}</label>
                  <input
                    id="smw-ev-name"
                    className="smw-input"
                    data-testid="smw-tia-name"
                    value={evName}
                    onChange={(e) => setEvName(e.target.value)}
                  />
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-ev-dur">{tr('ws.f219.ev_dur')}</label>
                  <input
                    id="smw-ev-dur"
                    type="number"
                    min="1"
                    max="180"
                    className="smw-input"
                    data-testid="smw-tia-dur"
                    value={evDur}
                    onChange={(e) => setEvDur(Math.max(1, Math.round(Number(e.target.value || 1))))}
                  />
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-ev-type">{tr('ws.f219.ev_type')}</label>
                  <select
                    id="smw-ev-type"
                    className="smw-input"
                    data-testid="smw-tia-type"
                    value={evType}
                    onChange={(e) => setEvType(e.target.value)}
                  >
                    <option value="FS">FS</option>
                    <option value="SS">SS</option>
                    <option value="FF">FF</option>
                  </select>
                </div>
                <div className="smw-wf-field">
                  <label htmlFor="smw-ev-lag">{tr('ws.f219.ev_lag')}</label>
                  <input
                    id="smw-ev-lag"
                    type="number"
                    min="-30"
                    max="60"
                    className="smw-input"
                    data-testid="smw-tia-lag"
                    value={evLag}
                    onChange={(e) => setEvLag(Math.round(Number(e.target.value || 0)))}
                  />
                </div>
              </div>

              <div className="smw-wf-field">
                <label>{tr('ws.f219.ev_targets')}</label>
                <div className="smw-wf-chips" data-testid="smw-tia-targets">
                  {candidateTargets.map((a) => {
                    const active = evTargets.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className={'smw-wf-chip' + (active ? ' on' : '')}
                        aria-pressed={active}
                        onClick={() => toggleTargetChip(a.id)}
                      >
                        {a.id} · {a.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {tia && tia.ok ? (
                <div className="smw-wf-kpis-3">
                  <div className="smw-wf-kpi">
                    <span>{tr('ws.f219.kpi_ev')}</span>
                    <b>{tia.fragId} (+{tia.eventDur}d)</b>
                    <small>{tia.eventName}</small>
                  </div>
                  <div className="smw-wf-kpi">
                    <span>{tr('ws.f219.kpi_linked')}</span>
                    <b>{tia.linkedToIds.join(', ')}</b>
                    <small>{tia.linkType}{tia.lag ? (tia.lag > 0 ? `+${tia.lag}d` : `${tia.lag}d`) : ''}</small>
                  </div>
                  <div className="smw-wf-kpi">
                    <span>{tr('ws.f219.kpi_proj_imp')}</span>
                    <b data-testid="smw-tia-finish-after">{tia.finishAfterISO}</b>
                    <small>{tr('ws.f219.was', { v: tia.finishBeforeISO })}</small>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="smw-wf-card" data-feature="SMW55" data-testid="smw-tia-impact-table">
              <div className="smw-wf-row">
                <b>{tr('ws.f219.ms_table_title')}</b>
                <div className="smw-wf-grp">
                  <DeliveryComp test="smw-tia-present" disabled={!tia?.ok} make={() => simplePlan(project, baseCpm, startISO, tia, { evId, evName, evDur, evType, evLag, evTargets })} />
                  <button
                    type="button"
                    className="smw-btn sm"
                    data-feature="SMW56"
                    data-testid="smw-tia-copy"
                    onClick={handleCopyTia}
                  >
                    {tr('ws.f219.copy_excel')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn on sm"
                    data-feature="SMW56"
                    data-testid="smw-tia-export"
                    onClick={handleExportTia}
                  >
                    {tr('ws.f219.export_summary')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn sm"
                    data-feature="SMW56"
                    data-testid="smw-tia-discard"
                    onClick={() => {
                      setEvId('VO-04');
                      setEvName('Primary Steel Mill Delivery Slip');
                      setEvDur(12);
                      setEvType('FS');
                      setEvLag(0);
                      setEvTargets(defaultTarget ? [defaultTarget] : []);
                      notify(tr('ws.f219.toast_discarded'));
                    }}
                  >
                    {tr('ws.f219.discard')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn sm"
                    data-testid="smw-tia-save-scenario"
                    disabled={!tia || !tia.ok}
                    onClick={handleSaveTiaScenario}
                  >
                    {tr('ws.f219.save_scenario')}
                  </button>
                  <button
                    type="button"
                    className="smw-btn pri sm"
                    data-feature="SMW56"
                    data-testid="smw-tia-keep"
                    disabled={!tia || !tia.ok}
                    onClick={handleKeepTia}
                  >
                    {tr('ws.f219.keep_event')}
                  </button>
                </div>
              </div>

              {!tia || !tia.ok || !tia.milestonesMoved.length ? (
                <div className="smw-wf-muted">{tr('ws.f219.ms_empty')}</div>
              ) : (
                <div className="smw-wf-tbl-wrap">
                  <table className="smw-wf-tbl">
                    <thead>
                      <tr>
                        <th>{tr('ws.f219.col_ms')}</th>
                        <th>{tr('ws.f219.col_desc')}</th>
                        <th>{tr('ws.f219.col_bl')}</th>
                        <th>{tr('ws.f219.col_pre')}</th>
                        <th>{tr('ws.f219.col_post')}</th>
                        <th>{tr('ws.f219.col_imp')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tia.milestonesMoved.map((m: Record<string, any>) => (
                        <tr key={m.id} data-testid={'smw-tia-ms-' + m.id}>
                          <td><b>{m.id}</b></td>
                          <td>{m.name}</td>
                          <td>{m.blISO}</td>
                          <td>{m.preISO}</td>
                          <td><b>{m.postISO}</b></td>
                          <td>
                            <span className={'smw-pill ' + (m.pushDays > 0 ? 'bad' : 'ok')}>
                              {m.pushDays >= 0 ? `+${m.pushDays}d` : `${m.pushDays}d`}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
