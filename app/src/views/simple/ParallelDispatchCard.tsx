import { useState } from 'react';
import type {
  ActivityDiffRow,
  ChatActionBlock,
  ParallelAgentRun,
  ParallelConflict,
} from './chatBlockTypes.ts';

export interface ParallelDispatchCardProps {
  block: ChatActionBlock;
  onToggleAgent: (blockId: string, agentId: string) => void;
  onApplyUnified: (blockId: string) => void;
  onUndoBlock: (blockId: string) => void;
  onForkBlock: (blockId: string) => void;
}

function fmtElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export default function ParallelDispatchCard({
  block,
  onToggleAgent,
  onApplyUnified,
  onUndoBlock,
  onForkBlock,
}: ParallelDispatchCardProps) {
  const [showAllDiff, setShowAllDiff] = useState<boolean>(false);
  const runs: ParallelAgentRun[] = block.parallelRuns || [];
  const conflicts: ParallelConflict[] = block.parallelConflicts || [];
  const diffRows: ActivityDiffRow[] = block.unifiedDiffRows || block.proposal?.diffRows || [];
  const visibleRows = showAllDiff ? diffRows : diffRows.slice(0, 6);
  const canApply = Boolean(block.proposal?.applyPlan) && block.status !== 'applied' && block.status !== 'running';

  return (
    <div className="warp-parallel" data-testid="warp-parallel-dispatch">
      <div className="warp-parallel-grid">
        {runs.map((r) => {
          const hasPlan = Boolean(r.proposal?.applyPlan);
          const statusCls = r.status === 'done' ? 'ok' : (r.status === 'failed' ? 'bad' : 'acc');
          return (
            <div
              key={r.agentId}
              className="warp-agent-card"
              data-testid={'warp-agent-card-' + r.agentId}
              data-status={r.status}
            >
              <div className="warp-agent-head">
                <span className="warp-pill pill-specialist">@{r.agentId}</span>
                <span className={'smw-pill ' + statusCls} data-testid={'warp-agent-status-' + r.agentId}>
                  {r.status === 'running' ? 'Running' : (r.status === 'done' ? 'Done' : 'Failed')}
                </span>
                <span className="warp-agent-time" data-testid={'warp-agent-time-' + r.agentId}>
                  {fmtElapsed(r.elapsedMs)}
                </span>
              </div>
              <div className="warp-agent-meta">{r.agentName} · {r.domain}</div>
              <div className="warp-agent-sum">{r.summary}</div>
              {hasPlan ? (
                <label className="warp-agent-inc">
                  <input
                    type="checkbox"
                    checked={Boolean(r.included)}
                    disabled={block.status === 'applied'}
                    data-testid={'warp-agent-include-' + r.agentId}
                    onChange={() => onToggleAgent(block.id, r.agentId)}
                  />
                  <span>Include {r.diffRows.length} edit(s) in unified diff</span>
                </label>
              ) : (
                <div className="warp-agent-ro">Advisory snapshot ({r.diffRows.length} finding(s))</div>
              )}
            </div>
          );
        })}
      </div>

      {conflicts.length > 0 ? (
        <div className="warp-conflict-warn" data-testid="warp-parallel-conflicts" role="status">
          Conflict detected on {conflicts.map((c) => `${c.actId} (${c.field}: ${c.agents.map((a) => '@' + a).join(' vs ')})`).join('; ')}. Last included specialist wins unless unchecked.
        </div>
      ) : null}

      {diffRows.length > 0 || block.proposal ? (
        <div className="smw-prop warp-unified" data-testid="warp-unified-diff">
          <div className="warp-unified-hd">
            <b>Unified Diff Review ({diffRows.length})</b>
            {block.proposal?.metrics ? (
              <span className="warp-unified-kpi">
                Finish <b>{block.proposal.metrics.finishBefore}</b> → <b>{block.proposal.metrics.finishAfter}</b> · Overloads <b>{block.proposal.metrics.overBefore} → {block.proposal.metrics.overAfter}</b>
              </span>
            ) : null}
          </div>

          {diffRows.length > 0 ? (
            <div className="warp-diff-wrap">
              <table className="warp-diff-tbl" data-testid="warp-diff-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>ID</th>
                    <th>Activity</th>
                    <th>Field</th>
                    <th>Before</th>
                    <th>After</th>
                    <th>Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row, idx) => (
                    <tr key={`${row.actId}-${row.field}-${idx}`}>
                      <td><span className="warp-pill pill-specialist">@{row.agentId || 'skedy'}</span></td>
                      <td className="warp-mono">{row.actId}</td>
                      <td>{row.name}</td>
                      <td>{row.field}</td>
                      <td className="warp-mono">{row.before}</td>
                      <td className="warp-mono">{row.after}</td>
                      <td className="warp-mono">{row.delta || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {diffRows.length > 6 ? (
                <button
                  type="button"
                  className="smw-btn sm warp-diff-more"
                  data-testid="warp-diff-expand"
                  onClick={() => setShowAllDiff((s) => !s)}
                >
                  {showAllDiff ? 'Show compact diff (6)' : `Show all ${diffRows.length} diff rows`}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="warp-actions-row">
            {block.proposal?.applyPlan ? (
              <button
                type="button"
                className="smw-btn sm"
                data-testid="smw-prop-fork"
                onClick={() => onForkBlock(block.id)}
              >
                Fork to Scenario
              </button>
            ) : null}
            {canApply ? (
              <button
                type="button"
                className="smw-btn pri sm"
                data-testid="smw-prop-apply"
                onClick={() => onApplyUnified(block.id)}
              >
                Apply Unified Changes
              </button>
            ) : null}
            {block.status === 'applied' ? (
              <>
                <span className="smw-pill ok" data-testid="warp-applied-pill">Applied · Checkpoint saved</span>
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid="smw-prop-undo"
                  disabled={!block.rollbackSnapshot}
                  onClick={() => onUndoBlock(block.id)}
                >
                  Undo Checkpoint
                </button>
              </>
            ) : null}
            {block.status === 'rolled_back' ? (
              <span className="smw-pill warn" data-testid="warp-rolledback-pill">Rolled back to checkpoint</span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
