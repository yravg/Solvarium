import type { ChangeEvent, ReactElement } from 'react';
import {
  CALC_PROFILE_LIST,
  CALC_PROFILES,
  compareRecordedVsCpm,
  getProjectCalcProfile,
  withProjectCalcProfile,
  type CalcProfileId,
  type DateDisplayMode,
} from './calcProfileTypes.ts';
import './calc-profile-bar.css';

interface CalcAppLike {
  project?: Record<string, unknown> | null;
  baseline?: Record<string, unknown> | null;
  applyCalcProfileUpdate?: (
    nextProject: Record<string, unknown>,
    label: string,
    opts?: { recalc?: boolean },
  ) => void;
  wsCommit?: (nextProject: Record<string, unknown>, label: string) => void;
  forceUpdate?: () => void;
}

export interface CalcProfileBarProps {
  app?: CalcAppLike | null;
  testidPrefix?: string;
}

export default function CalcProfileBar({
  app,
  testidPrefix = 'calc-profile',
}: CalcProfileBarProps): ReactElement | null {
  const project = app?.project ?? null;
  if (!project) return null;

  const state = getProjectCalcProfile(project);
  const spec = CALC_PROFILES[state.profile];
  const cmp = compareRecordedVsCpm(project, app?.baseline ?? null);

  const commitPatch = (
    patch: Partial<{ profile: CalcProfileId; dateMode: DateDisplayMode }>,
    label: string,
    recalc: boolean,
  ): void => {
    const nextProject = withProjectCalcProfile(project, patch);
    if (typeof app?.applyCalcProfileUpdate === 'function') {
      app.applyCalcProfileUpdate(nextProject, label, { recalc });
      return;
    }
    if (typeof app?.wsCommit === 'function') {
      app.wsCommit(nextProject, label);
      return;
    }
    if (app) {
      app.project = nextProject;
      if (typeof app.forceUpdate === 'function') app.forceUpdate();
    }
  };

  const onDateMode = (mode: DateDisplayMode): void => {
    if (mode === 'recorded' && !cmp.hasRecorded) return;
    if (mode === state.dateMode) return;
    const label =
      mode === 'recorded'
        ? 'View Dates as Recorded'
        : 'View Recalculated (F9) Dates';
    commitPatch({ dateMode: mode }, label, mode === 'recalculated');
  };

  const onProfileChange = (e: ChangeEvent<HTMLSelectElement>): void => {
    const nextId = e.target.value as CalcProfileId;
    const nextSpec = CALC_PROFILES[nextId] || CALC_PROFILES.solvarium;
    commitPatch(
      { profile: nextId, dateMode: 'recalculated' },
      `Calculation profile: ${nextSpec.label}`,
      true,
    );
  };

  const onRecalcF9 = (): void => {
    commitPatch(
      { dateMode: 'recalculated' },
      `Recalculate (F9) · ${spec.label}`,
      true,
    );
  };

  return (
    <div
      className="cpb-bar"
      data-testid={`${testidPrefix}-bar`}
      data-calc-profile={state.profile}
      data-date-mode={state.dateMode}
    >
      <div className="cpb-group" role="group" aria-label="Schedule date mode">
        <span className="cpb-label">Dates</span>
        <div className="cpb-seg">
          <button
            type="button"
            className={`cpb-seg-btn${state.dateMode === 'recorded' ? ' active' : ''}`}
            data-testid="calc-mode-recorded"
            aria-pressed={state.dateMode === 'recorded'}
            disabled={!cmp.hasRecorded}
            title={
              cmp.hasRecorded
                ? `Show original ${cmp.source} dates before F9 recalculation`
                : 'Import a P6, MS Project, Spider, or IFC schedule to compare recorded dates'
            }
            onClick={() => onDateMode('recorded')}
          >
            Dates as Recorded
          </button>
          <button
            type="button"
            className={`cpb-seg-btn${state.dateMode === 'recalculated' ? ' active' : ''}`}
            data-testid="calc-mode-recalculated"
            aria-pressed={state.dateMode === 'recalculated'}
            title="Show live CPM recalculated dates (F9)"
            onClick={() => onDateMode('recalculated')}
          >
            Recalculated (F9)
          </button>
        </div>
        {cmp.hasRecorded ? (
          <span
            className={`cpb-pill ${cmp.shiftedCount > 0 ? 'warn' : 'good'}`}
            data-testid="calc-recorded-delta"
          >
            {cmp.shiftedCount > 0
              ? `${cmp.shiftedCount} shifted vs ${cmp.source}`
              : `Matches ${cmp.source}`}
          </span>
        ) : null}
      </div>

      <div className="cpb-group">
        <label className="cpb-label" htmlFor={`${testidPrefix}-select`}>
          Calculation Profile
        </label>
        <select
          id={`${testidPrefix}-select`}
          className="cpb-select"
          data-testid="calc-profile-select"
          aria-label="Calculation profile"
          value={state.profile}
          onChange={onProfileChange}
        >
          {CALC_PROFILE_LIST.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <span className="cpb-pill" data-testid="calc-profile-rules">
          {spec.ruleSummary}
        </span>
        <button
          type="button"
          className="cpb-f9"
          data-testid="calc-profile-f9"
          title="Recalculate schedule under active profile (F9)"
          onClick={onRecalcF9}
        >
          F9
        </button>
      </div>
    </div>
  );
}
