import React, { useEffect, useMemo, useState } from 'react';
import './float-paths.css';
import {
  computeFloatPaths,
  getHighlightedFloatPath,
  setHighlightedFloatPath,
  subscribeHighlightedFloatPath,
  type CpmLikeForFloatPaths,
  type FloatPathOrderBy,
  type ProjectLikeForFloatPaths,
  type RankedFloatPath,
} from './floatPathsEngine.ts';

export interface FloatPathsPanelProps {
  project: ProjectLikeForFloatPaths | null | undefined;
  cpm?: CpmLikeForFloatPaths | null;
  compact?: boolean;
  activePathNo?: number | null;
  onHighlightPath?: (activityIds: string[], pathNo: number | null, path?: RankedFloatPath) => void;
  onSelectActivity?: (activityId: string) => void;
}

const PATH_LIMITS = [3, 5, 10, 20];

function fmtFloat(days: number): string {
  if (days === 0) return '0d';
  return days > 0 ? `+${days}d` : `${days}d`;
}

export default function FloatPathsPanel({
  project,
  cpm,
  compact = false,
  activePathNo = null,
  onHighlightPath,
  onSelectActivity,
}: FloatPathsPanelProps): React.ReactElement {
  const [maxPaths, setMaxPaths] = useState<number>(5);
  const [orderBy, setOrderBy] = useState<FloatPathOrderBy>('TotalFloat');
  const [targetId, setTargetId] = useState<string>('');
  const [selectedPathNo, setSelectedPathNo] = useState<number | null>(() =>
    activePathNo !== null ? activePathNo : getHighlightedFloatPath().pathNo,
  );

  useEffect(() => {
    return subscribeHighlightedFloatPath(() => {
      setSelectedPathNo(getHighlightedFloatPath().pathNo);
    });
  }, []);

  const effectivePathNo = activePathNo !== null ? activePathNo : selectedPathNo;

  const result = useMemo(
    () =>
      computeFloatPaths(project, cpm, {
        maxPaths,
        orderBy,
        targetId: targetId || null,
      }),
    [project, cpm, maxPaths, orderBy, targetId],
  );

  const activities = project?.activities || [];

  const handleTogglePath = (path: RankedFloatPath) => {
    const next = effectivePathNo === path.pathNo ? null : path.pathNo;
    setSelectedPathNo(next);
    setHighlightedFloatPath(next, next ? path.activityIds : []);
    if (onHighlightPath) {
      onHighlightPath(next ? path.activityIds : [], next, next ? path : undefined);
    }
  };

  const handleClear = () => {
    setSelectedPathNo(null);
    setHighlightedFloatPath(null, []);
    if (onHighlightPath) onHighlightPath([], null);
  };

  return (
    <section
      className={'fp-panel' + (compact ? ' compact' : '')}
      data-testid="float-paths-panel"
      aria-label="Multiple Float Paths"
    >
      <div className="fp-hd">
        <div className="fp-title-wrap">
          <span className="fp-title">Multiple Float Paths</span>
          <span className="fp-badge" data-testid="fp-engine-badge">
            {result.engine === 'rust-wasm' ? 'Rust WASM' : 'CPM Engine'}
          </span>
        </div>
        {effectivePathNo !== null ? (
          <button
            type="button"
            className="fp-clear-btn"
            data-testid="fp-clear-highlight"
            onClick={handleClear}
          >
            Clear highlight
          </button>
        ) : null}
      </div>

      <div className="fp-controls" data-testid="fp-controls">
        <label className="fp-ctrl">
          <span>Order</span>
          <select
            aria-label="Float path order metric"
            data-testid="fp-order-select"
            value={orderBy}
            onChange={(e) => setOrderBy(e.target.value as FloatPathOrderBy)}
          >
            <option value="TotalFloat">Total Float</option>
            <option value="FreeFloat">Free Float</option>
          </select>
        </label>

        <label className="fp-ctrl">
          <span>Paths</span>
          <select
            aria-label="Maximum float paths"
            data-testid="fp-max-select"
            value={String(maxPaths)}
            onChange={(e) => setMaxPaths(Number(e.target.value) || 5)}
          >
            {PATH_LIMITS.map((n) => (
              <option key={n} value={String(n)}>
                Top {n}
              </option>
            ))}
          </select>
        </label>

        <label className="fp-ctrl fp-ctrl-grow">
          <span>Target</span>
          <select
            aria-label="Float path target activity"
            data-testid="fp-target-select"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            <option value="">Project Finish (Day {result.projectFinish})</option>
            {activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id} · {a.name || a.id}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!result.ok ? (
        <div className="fp-error" role="alert" data-testid="fp-error">
          {result.error || 'Could not compute float paths.'}
        </div>
      ) : result.paths.length === 0 ? (
        <div className="fp-empty" data-testid="fp-empty">
          No active float paths found in the current schedule.
        </div>
      ) : (
        <div className="fp-list" data-testid="fp-list">
          {result.paths.map((path) => {
            const isActive = effectivePathNo === path.pathNo;
            const rankClass =
              path.pathNo === 1
                ? 'rank-1'
                : path.pathNo === 2
                  ? 'rank-2'
                  : path.pathNo === 3
                    ? 'rank-3'
                    : 'rank-n';
            return (
              <div
                key={path.pathNo}
                className={'fp-card ' + rankClass + (isActive ? ' active' : '')}
                data-testid={'fp-path-' + path.pathNo}
                data-path-no={path.pathNo}
                data-highlighted={isActive ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="fp-card-head"
                  aria-pressed={isActive}
                  data-testid={'fp-toggle-' + path.pathNo}
                  onClick={() => handleTogglePath(path)}
                >
                  <span className={'fp-rank ' + rankClass}>
                    Path {path.pathNo}
                  </span>
                  <span className="fp-meta">
                    {path.pathNo === 1 ? 'Longest / Critical' : `Sub-critical #${path.pathNo}`}
                  </span>
                  <span className="fp-sp" />
                  <span className={'fp-tf' + (path.totalFloat <= 0 ? ' crit' : '')} data-testid={'fp-tf-' + path.pathNo}>
                    TF {fmtFloat(path.totalFloat)}
                  </span>
                  <span className="fp-count">
                    {path.activityIds.length} act · {path.duration}d
                  </span>
                </button>

                <div className="fp-chain" data-testid={'fp-chain-' + path.pathNo}>
                  {path.nodes.map((node, idx) => (
                    <React.Fragment key={node.id}>
                      {idx > 0 ? (
                        <span className="fp-arrow" aria-hidden="true">
                          &rarr;
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="fp-node"
                        data-testid={'fp-node-' + path.pathNo + '-' + node.id}
                        title={`${node.id} ${node.name} · ES ${node.es} → EF ${node.ef} · TF ${fmtFloat(node.tf)} · FF ${fmtFloat(node.ff)}`}
                        onClick={() => {
                          if (onSelectActivity) onSelectActivity(node.id);
                          else if (onHighlightPath) onHighlightPath([node.id], path.pathNo, path);
                        }}
                      >
                        <span className="fp-node-id">{node.id} · {fmtFloat(node.tf)}</span>
                        {!compact && node.name && node.name !== node.id ? <span className="fp-node-nm">{node.name}</span> : null}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
