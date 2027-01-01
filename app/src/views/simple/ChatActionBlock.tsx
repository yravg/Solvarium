import { useState } from 'react';
import ParallelDispatchCard from './ParallelDispatchCard.tsx';
import { copyTextSafe, formatBlockForShare } from './chatBlockStore.ts';
import { moneyText } from '../../util/money.ts';
import type { ActivityDiffRow, ChatActionBlock } from './chatBlockTypes.ts';

export interface ChatActionBlockProps {
  block: ChatActionBlock;
  holdAgent?: boolean;
  onToggleCollapse: (blockId: string) => void;
  onRerun: (block: ChatActionBlock) => void;
  onFork: (blockId: string) => void;
  onApply: (blockId: string) => void;
  onUndo: (blockId: string) => void;
  onPreviewDiff?: (plan: Record<string, any>) => void;
  onOpenSources?: (ids: string[], title: string) => void;
  onTakeOver?: () => void;
  onHandBack?: () => void;
  onToggleParallelAgent: (blockId: string, agentId: string) => void;
}

function fmtSignedVal(n: unknown, suffix = ''): string {
  const v = Number(n) || 0;
  const rounded = Math.round(v * 100) / 100;
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
}

// MONEY-01: deltas render through the canonical money notation (util/money.ts); chat
// blocks carry no currency of their own, so the code-less grouped-digit form applies.
function fmtSignedUsd(n: unknown): string {
  return moneyText(Math.round(Number(n) || 0), '');
}

function fmtElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function statusBadge(status: ChatActionBlock['status']): { cls: string; text: string } {
  if (status === 'running') return { cls: 'acc', text: 'Running' };
  if (status === 'applied') return { cls: 'ok', text: 'Applied' };
  if (status === 'rolled_back') return { cls: 'warn', text: 'Rolled back' };
  if (status === 'failed') return { cls: 'bad', text: 'Failed' };
  return { cls: 'ok', text: 'Done' };
}

export default function ChatActionBlockView({
  block,
  holdAgent,
  onToggleCollapse,
  onRerun,
  onFork,
  onApply,
  onUndo,
  onPreviewDiff,
  onOpenSources,
  onTakeOver,
  onHandBack,
  onToggleParallelAgent,
}: ChatActionBlockProps) {
  const [stepsOpen, setStepsOpen] = useState<boolean>(false);
  const [diffExpanded, setDiffExpanded] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const showSteps = stepsOpen || block.status === 'running';
  const badge = statusBadge(block.status);
  const prop = block.proposal;
  const diffRows: ActivityDiffRow[] = prop?.diffRows || [];
  const visibleDiffRows = diffExpanded ? diffRows : diffRows.slice(0, 6);

  const handleCopy = () => {
    copyTextSafe(formatBlockForShare(block)).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  return (
    <article
      className={'smw-msg warp-block' + (block.collapsed ? ' is-collapsed' : '')}
      data-testid={'smw-msg-' + block.id}
      data-block-id={block.id}
      data-block-kind={block.kind}
      data-block-status={block.status}
    >
      <div className="warp-block-hd">
        <button
          type="button"
          className="warp-block-toggle"
          aria-expanded={!block.collapsed}
          data-testid="warp-block-toggle"
          onClick={() => onToggleCollapse(block.id)}
        >
          <span className="warp-chev" aria-hidden="true">{block.collapsed ? '▸' : '▾'}</span>
          <span className="warp-block-title">{block.title}</span>
        </button>
        <span className={'smw-pill ' + badge.cls} data-testid="warp-block-status">{badge.text}</span>
        <span className="warp-block-meta">{block.engine} · {fmtElapsed(block.elapsedMs)}</span>
      </div>

      {block.inputSummary ? (
        <div className="warp-block-input" data-testid="warp-block-input">
          <span className="warp-input-lbl">Prompt</span>
          <span className="warp-input-txt">{block.inputSummary}</span>
          {block.inputPills.length > 0 ? (
            <span className="warp-input-pills">
              {block.inputPills.map((p) => (
                <span
                  key={`${p.kind}-${p.id}`}
                  className={'warp-pill pill-' + p.kind}
                  data-pill-kind={p.kind}
                >
                  {p.label}
                </span>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="warp-block-bar">
        <button
          type="button"
          className="smw-btn sm"
          data-testid="warp-block-rerun"
          disabled={block.status === 'running'}
          onClick={() => onRerun(block)}
        >
          Re-run
        </button>
        {prop ? (
          <button
            type="button"
            className="smw-btn sm"
            data-testid="warp-block-fork"
            onClick={() => onFork(block.id)}
          >
            Fork to Scenario
          </button>
        ) : null}
        <button
          type="button"
          className="smw-btn sm"
          data-testid="warp-block-copy"
          onClick={handleCopy}
        >
          {copied ? 'Copied' : 'Copy/Share'}
        </button>
        {block.steps.length > 0 ? (
          <button
            type="button"
            className="smw-btn sm warp-step-btn"
            aria-expanded={showSteps}
            data-testid="warp-steps-toggle"
            onClick={() => setStepsOpen((s) => !s)}
          >
            {`Steps (${block.steps.length})`}
          </button>
        ) : null}
      </div>

      {!block.collapsed ? (
        <div className="warp-block-body" data-testid="warp-block-body">
          {showSteps && block.steps.length > 0 ? (
            <ol className="warp-steps" data-testid="warp-step-trace">
              {block.steps.map((st) => (
                <li key={st.id} className={'warp-step ' + st.state} data-step-state={st.state}>
                  <span className="warp-step-dot" aria-hidden="true">
                    {st.state === 'done' ? '✓' : (st.state === 'failed' ? '✕' : '•')}
                  </span>
                  <span className="warp-step-lbl">{st.label}</span>
                  {st.detail ? <span className="warp-step-det">{st.detail}</span> : null}
                  <span className="warp-step-ms">{fmtElapsed(st.elapsedMs)}</span>
                </li>
              ))}
            </ol>
          ) : null}

          {block.summary ? (
            <div className="warp-block-summary" data-testid="warp-block-summary">
              {block.summary}
            </div>
          ) : null}

          {block.kind === 'parallel' ? (
            <ParallelDispatchCard
              block={block}
              onToggleAgent={onToggleParallelAgent}
              onApplyUnified={onApply}
              onUndoBlock={onUndo}
              onForkBlock={onFork}
            />
          ) : prop ? (
            <div className="smw-prop" data-testid="smw-proposal-card" data-feature="SMW32">
              {prop.metrics ? (
                <div className="smw-prop-row">
                  <span>Finish: <b>{prop.metrics.finishBefore}</b> → <b>{prop.metrics.finishAfter}</b></span>
                  <span>Overloads: <b>{`${prop.metrics.overBefore} → ${prop.metrics.overAfter}`}</b></span>
                  <span>Affected: <b>{prop.metrics.affected}</b></span>
                </div>
              ) : null}

              {prop.valueMeta ? (
                <div className="smw-prop-row" data-testid="smw-value-strip" data-feature="SDV20">
                  <span data-testid="smw-val-dfinish">dFinish: <b>{fmtSignedVal(prop.valueMeta.deltaFinishWd, ' wd')}</b></span>
                  <span data-testid="smw-val-dev">dE[V]: <b>{fmtSignedUsd(prop.valueMeta.deltaEV ?? prop.valueMeta.deltaV)}</b></span>
                  <span data-testid="smw-val-dptarget">dP(target): <b>{fmtSignedVal(prop.valueMeta.deltaPTarget, '%')}</b></span>
                  <span data-testid="smw-val-dbuffer">dBuffer: <b>{fmtSignedVal(prop.valueMeta.deltaBufferPct, '%')}</b></span>
                  {prop.valueMeta.topPDrag ? <span>Top pDRAG: <b>{prop.valueMeta.topPDrag}</b></span> : null}
                  {prop.valueMeta.zone ? (
                    <span className={'smw-pill ' + (prop.valueMeta.zone === 'creation' ? 'ok' : 'acc')}>{prop.valueMeta.zone}</span>
                  ) : null}
                </div>
              ) : null}

              {diffRows.length > 0 ? (
                <div className="warp-diff-wrap">
                  <div className="warp-diff-hd">
                    <span>Activity Diff ({diffRows.length})</span>
                    {diffRows.length > 6 ? (
                      <button
                        type="button"
                        className="smw-btn sm"
                        data-testid="warp-diff-expand"
                        onClick={() => setDiffExpanded((e) => !e)}
                      >
                        {diffExpanded ? 'Compact (6)' : `Expand all (${diffRows.length})`}
                      </button>
                    ) : null}
                  </div>
                  <table className="warp-diff-tbl" data-testid="warp-diff-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Activity</th>
                        <th>Field</th>
                        <th>Before</th>
                        <th>After</th>
                        <th>Delta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleDiffRows.map((row, idx) => (
                        <tr key={`${row.actId}-${row.field}-${idx}`}>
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
                </div>
              ) : null}

              <div className="warp-actions-row">
                {prop.applyPlan && prop.applyPlan.kind === 'level' && onPreviewDiff ? (
                  <button type="button" className="smw-btn sm" data-testid="smw-prop-preview" onClick={() => onPreviewDiff(prop.applyPlan!)}>
                    Preview Diff
                  </button>
                ) : null}
                {prop.applyPlan ? (
                  <button type="button" className="smw-btn sm" data-testid="smw-prop-fork" data-feature="SDV21" onClick={() => onFork(block.id)}>
                    Fork as What-If
                  </button>
                ) : null}
                {prop.applyPlan && block.status !== 'applied' ? (
                  <button type="button" className="smw-btn pri sm" data-testid="smw-prop-apply" onClick={() => onApply(block.id)}>
                    Apply
                  </button>
                ) : null}
                {block.status === 'applied' ? (
                  <>
                    <span className="smw-pill ok" data-testid="warp-applied-pill">Applied · Checkpoint</span>
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid="smw-prop-undo"
                      disabled={!block.rollbackSnapshot}
                      onClick={() => onUndo(block.id)}
                    >
                      Undo
                    </button>
                  </>
                ) : null}
                {block.status === 'rolled_back' ? (
                  <span className="smw-pill warn" data-testid="warp-rolledback-pill">Rolled back</span>
                ) : null}
              </div>
            </div>
          ) : null}

          {block.sources && block.sources.length > 0 && onOpenSources ? (
            <div className="warp-sources-row" data-feature="SMW35">
              <button
                type="button"
                className="smw-btn sm"
                data-testid="smw-source-chip"
                onClick={() => onOpenSources(block.sources, block.title)}
              >
                {`Sources (${block.sources.length})`}
              </button>
              {holdAgent && onTakeOver ? (
                <button type="button" className="smw-btn sm" onClick={onTakeOver}>Take over</button>
              ) : onHandBack ? (
                <button type="button" className="smw-btn sm" onClick={onHandBack}>Hand back</button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
