import React, { useState } from 'react';
import './task-split.css';
import {
  getActivitySegments,
  joinActivitySegments,
  splitActivityAt,
  updateProjectActivitySplit,
  type ActivitySplitLike,
} from './taskSplit.ts';

export interface TaskSplitSectionProps {
  project: { activities: ActivitySplitLike[]; [key: string]: unknown } | null | undefined;
  activityId: string | null | undefined;
  schedStart?: number;
  schedFinish?: number;
  readOnly?: boolean;
  onCommitProject: (nextProject: { activities: ActivitySplitLike[]; [key: string]: unknown }, label: string) => void;
}

export default function TaskSplitSection({
  project,
  activityId,
  schedStart = 0,
  schedFinish,
  readOnly = false,
  onCommitProject,
}: TaskSplitSectionProps): React.ReactElement | null {
  const [gapDays, setGapDays] = useState<number>(2);
  const [error, setError] = useState<string>('');

  if (!project || !activityId) return null;
  const activity = (project.activities || []).find((a) => a.id === activityId);
  if (!activity) return null;

  const summary = getActivitySegments(activity, schedStart, schedFinish);
  const canSplit = !readOnly && !activity.milestone && Number(activity.dur || 0) >= 2;

  const handleSplit = () => {
    const res = splitActivityAt(activity, {
      gapDays,
      schedStart,
      schedFinish,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError('');
    const nextProj = updateProjectActivitySplit(project, activity.id, () => res.activity);
    onCommitProject(nextProj, `Split ${activity.id} (${res.segments.length} segments)`);
  };

  const handleJoin = (gapIndex?: number) => {
    const res = joinActivitySegments(activity, gapIndex);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError('');
    const nextProj = updateProjectActivitySplit(project, activity.id, () => res.activity);
    onCommitProject(nextProj, `Join ${activity.id} segments`);
  };

  return (
    <div className="tsplit-box" data-testid="task-split-section" data-activity-id={activity.id}>
      <div className="tsplit-row">
        <label className="tsplit-gap-lbl">
          <span>Gap (d)</span>
          <input
            type="number"
            min={1}
            max={60}
            value={gapDays}
            disabled={readOnly}
            aria-label="Split gap days"
            data-testid="tsplit-gap-input"
            onChange={(e) => setGapDays(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
          />
        </label>
        <button
          type="button"
          className="tsplit-btn pri"
          disabled={!canSplit}
          data-testid="tsplit-split-btn"
          onClick={handleSplit}
        >
          {summary.isSplit ? 'Split again' : 'Split task'}
        </button>
        {summary.isSplit ? (
          <button
            type="button"
            className="tsplit-btn"
            disabled={readOnly}
            data-testid="tsplit-join-all-btn"
            onClick={() => handleJoin(undefined)}
          >
            Join all
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="tsplit-err" role="alert" data-testid="tsplit-err">
          {error}
        </div>
      ) : null}

      {summary.isSplit ? (
        <div className="tsplit-segs" data-testid="tsplit-seg-list">
          {summary.segments.map((seg, idx) => (
            <div key={idx} className="tsplit-seg-item" data-testid={'tsplit-seg-' + idx}>
              <span className="tsplit-seg-idx">Seg {idx + 1}</span>
              <span className="tsplit-seg-span">
                Day {seg.start} &rarr; {seg.finish} ({seg.finish - seg.start}d)
              </span>
              {idx < summary.gaps.length ? (
                <button
                  type="button"
                  className="tsplit-mini-join"
                  disabled={readOnly}
                  data-testid={'tsplit-join-gap-' + idx}
                  title={`Join gap of ${summary.gaps[idx].widthDays}d`}
                  onClick={() => handleJoin(idx)}
                >
                  Join +{summary.gaps[idx].widthDays}d gap
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="tsplit-note" data-testid="tsplit-contiguous">
          Contiguous bar ({summary.workDays}d). Split into non-contiguous segments to model interruptions.
        </div>
      )}
    </div>
  );
}
