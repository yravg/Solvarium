import React, { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { WF_TEXT as W } from './plannerWorkflows.js';
import { getForwardTransition, getReworkOptions } from './workflowRunner.ts';
import type {
  GateDecisionInput,
  WorkflowBlueprint,
  WorkflowRunRecord,
  WorkflowStage,
} from './workflowTypes.ts';

export interface WorkflowGateCardProps {
  bp: WorkflowBlueprint;
  run: WorkflowRunRecord;
  running: boolean;
  onDecide: (decision: GateDecisionInput) => void | Promise<void>;
}

export default function WorkflowGateCard({
  bp,
  run,
  running,
  onDecide,
}: WorkflowGateCardProps) {
  const stageMap = useMemo(
    () => new Map<string, WorkflowStage>(bp.stages.map((s) => [s.id, s])),
    [bp.stages],
  );
  const gateStage = stageMap.get(run.currentStage) || null;
  const nextTrans = useMemo(
    () => (gateStage ? getForwardTransition(bp, gateStage.id) : null),
    [bp, gateStage],
  );
  const reworkOptions = useMemo(
    () => getReworkOptions(bp, run, run.currentStage),
    [bp, run],
  );

  const [note, setNote] = useState('');
  const [reworkTarget, setReworkTarget] = useState(reworkOptions[0]?.stageId || '');

  useEffect(() => {
    setNote('');
  }, [run.id, run.currentStage, run.timeline.length]);

  useEffect(() => {
    if (!reworkOptions.some((o) => o.stageId === reworkTarget)) {
      setReworkTarget(reworkOptions[0]?.stageId || '');
    }
  }, [reworkOptions, reworkTarget]);

  if (!gateStage || run.status !== 'waiting_human') return null;

  const nextStage = nextTrans ? stageMap.get(nextTrans.to) || null : null;
  const isPublishTerminal = nextTrans?.to === 'end' && gateStage.openTarget === 'reports';
  const approveTestId = isPublishTerminal ? 'wf-gate-publish' : 'wf-gate-approve';
  const selectedRework = reworkOptions.find((o) => o.stageId === reworkTarget) || reworkOptions[0] || null;
  const latestDataStep = [...run.timeline].reverse().find((s) => s.status === 'done');

  return (
    <div className="pw-gate-card" data-testid="wf-gate-card" data-gate-stage={gateStage.id}>
      <div className="pw-gate-head">
        <h4>
          ✋ {W.humanGateLabel} · {gateStage.label}
        </h4>
        <span className="pw-gate-worker">{gateStage.worker}</span>
      </div>
      {latestDataStep && (
        <div className="pw-gate-summary" data-testid="wf-gate-summary">
          <b>{latestDataStep.stageLabel}:</b> {latestDataStep.out}
        </div>
      )}
      <label className="pw-gate-note-wrap">
        <span>{W.gateNoteLabel}</span>
        <textarea
          className="pw-cfg-prompt pw-gate-note"
          data-testid="wf-gate-note"
          rows={2}
          disabled={running}
          placeholder={W.gateNotePlaceholder}
          value={note}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)}
        />
      </label>

      <button
        type="button"
        className="pw-choice is-rec"
        data-testid={approveTestId}
        data-gate-action="approve"
        disabled={running}
        onClick={() => onDecide({ action: 'approve', note })}
      >
        <b>{isPublishTerminal ? W.gateApprovePublish : `${W.gateApproveDynamic} · ${gateStage.label}`}</b>
        <small>
          {nextStage
            ? `${W.gateAdvancesTo} ${nextStage.label}${nextTrans?.rule ? ` (${nextTrans.rule})` : ''}`
            : W.gateCompletesRun}
        </small>
      </button>

      {selectedRework && (
        <div className="pw-gate-rework-box">
          {reworkOptions.length > 1 && (
            <label className="pw-gate-target-row">
              <span>{W.gateReworkTargetLabel}</span>
              <select
                className="pw-cfg-val"
                data-testid="wf-gate-rework-target"
                disabled={running}
                value={selectedRework.stageId}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setReworkTarget(e.target.value)}
              >
                {reworkOptions.map((opt) => (
                  <option key={opt.stageId} value={opt.stageId}>
                    {opt.stageLabel} ({opt.rule})
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="pw-choice"
            data-testid="wf-gate-rework"
            data-gate-action="rework"
            disabled={running}
            onClick={() => onDecide({ action: 'rework', targetStageId: selectedRework.stageId, note })}
          >
            <b>{`${W.gateReworkDynamic} → ${selectedRework.stageLabel}`}</b>
            <small>{selectedRework.rule}</small>
          </button>
        </div>
      )}

      <button
        type="button"
        className="pw-choice is-reject"
        data-testid="wf-gate-reject"
        data-gate-action="reject"
        disabled={running}
        onClick={() => onDecide({ action: 'reject', note })}
      >
        <b>{W.gateRejectDynamic}</b>
        <small>{W.gateRejectHint}</small>
      </button>
    </div>
  );
}
