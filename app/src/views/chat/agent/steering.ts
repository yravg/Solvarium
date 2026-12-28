// Steering and approval transitions of an agent run (CH19, rows CHS-509..514, CHS-520..521). Pure: every function takes a value and
// returns a new one or a command; nothing here touches the schedule. A command is { kind, ... }; AgentRun hands it to onSteer /
// onApprove / onReject, and agentRunProps below maps each one to a handler the app already has. Accept is only ever the existing
// agentDecide(t, true) (the same path as Data-tab Apply), and only for a pending proposal (app/src/agent/CLAUDE.md).
import { runFromAgentState } from './runModel.ts';
import type { AgentAutonomy, AgentMessageInput, AgentNumLink, AgentRunModel, AgentRunPhase, AgentViewValues } from './runModel.ts';

export const NOTE_MAX = 2000;

export type QueuedNoteState = 'queued' | 'now' | 'sent';

export interface QueuedNote {
  id: string;
  text: string;
  state: QueuedNoteState;
}

export type DecisionKind = 'accept' | 'reject' | 'undo';

export interface DecisionCommand {
  kind: DecisionKind;
  t: number | string;
  rationale?: string;
}

export type SteerCommand =
  | { kind: 'stop' }
  | { kind: 'send'; text: string }
  | { kind: 'retry'; text: string }
  | { kind: 'followUp'; text: string }
  | { kind: 'feedback'; vote: 'up' | 'down' }
  | { kind: 'source'; num: AgentNumLink }
  | { kind: 'undo'; t?: number | string }
  | { kind: 'edit'; text?: string }
  | { kind: 'run'; text: string }
  | { kind: 'cancel' }
  | { kind: 'autonomy'; value: AgentAutonomy };

export type RunKeyCommand = DecisionCommand | { kind: 'run'; text: string } | { kind: 'cancel' };

export function queueNote(q: QueuedNote[] | null | undefined, text: unknown, id?: string): QueuedNote[] {
  const list = q || [];
  const t = String(text == null ? '' : text).trim().slice(0, NOTE_MAX);
  if (!t) return list;
  return [...list, { id: id != null ? id : 'n' + (list.length + 1), text: t, state: 'queued' }];
}

export const removeNote = (q: QueuedNote[] | null | undefined, id: string): QueuedNote[] =>
  (q || []).filter(n => n.id !== id || n.state === 'sent');

export const markNow = (q: QueuedNote[] | null | undefined, id: string): QueuedNote[] =>
  (q || []).map(n => (n.id === id && n.state === 'queued' ? { ...n, state: 'now' } : n));

export const markSent = (q: QueuedNote[] | null | undefined, id: string): QueuedNote[] =>
  (q || []).map(n => (n.id === id ? { ...n, state: 'sent' } : n));

export function nextNote(q: QueuedNote[] | null | undefined, phase: AgentRunPhase | null | undefined): QueuedNote | null {
  if (phase === 'running') return null;
  const open = (q || []).filter(n => n.state === 'queued' || n.state === 'now');
  return open.find(n => n.state === 'now') || open[0] || null;
}

export const pending = (q: QueuedNote[] | null | undefined): QueuedNote[] =>
  (q || []).filter(n => n.state === 'queued' || n.state === 'now');

export function decide(run: AgentRunModel | null | undefined, kind: DecisionKind): DecisionCommand | null {
  const p = run && run.proposal;
  if (!p) return null;
  const open = p.status === 'pending' && !p.expired;
  if (kind === 'accept') return open && !p.planOnly ? { kind: 'accept', t: p.t } : null;
  if (kind === 'reject') return open ? { kind: 'reject', t: p.t } : null;
  if (kind === 'undo') return p.status === 'accepted' && run.can && run.can.undo ? { kind: 'undo', t: p.t } : null;
  return null;
}

export function keyCommand(run: AgentRunModel | null | undefined, key: string): RunKeyCommand | null {
  if (!run) return null;
  if (run.phase === 'plan') return key === 'Enter' ? { kind: 'run', text: run.question } : key === 'Escape' ? { kind: 'cancel' } : null;
  if (run.phase === 'waiting') return key === 'Enter' ? decide(run, 'accept') : key === 'Escape' ? decide(run, 'reject') : null;
  return null;
}

export interface AgentRunExtra {
  onUndo?: () => void;
  copy?: boolean;
  onEdit?: (text: string) => void;
  onRunPlan?: (text: string) => void;
  onCancelPlan?: () => void;
  onAutonomy?: (value: AgentAutonomy) => void;
  plan?: string | null;
  prev?: AgentRunModel | null;
  nowMs?: number;
  autonomy?: AgentAutonomy;
}

export interface WiredAgentRunProps {
  run: AgentRunModel | null;
  onSteer: (cmd: SteerCommand) => void;
  onApprove: (cmd: DecisionCommand) => void;
  onReject: (cmd: DecisionCommand) => void;
}

export function agentRunProps(v: AgentViewValues, m?: AgentMessageInput | null, extra: AgentRunExtra = {}): WiredAgentRunProps {
  const can = {
    copy: extra.copy !== false,
    stop: !!v.onAgentStop,
    retry: !!v.onAgentSend,
    feedback: !!v.onAgentFeedback,
    followUp: !!v.onAgentSend,
    source: !!v.onAgNum,
    undo: !!extra.onUndo,
    edit: !!extra.onEdit,
    autonomy: !!(extra.onAutonomy || (v.agChat && v.agChat.onApply)),
    askFirst: !!extra.onRunPlan,
  };
  const run = runFromAgentState(v, m, { can, plan: extra.plan, prev: extra.prev, nowMs: extra.nowMs, autonomy: extra.autonomy });
  if (!run) return { run, onSteer: () => {}, onApprove: () => {}, onReject: () => {} };
  const onApprove = (cmd: DecisionCommand): void => {
    const c = decide(run, 'accept');
    if (c && cmd && cmd.t === c.t && v.onAgentDecide) v.onAgentDecide(c.t, true, false, 'planner', undefined, cmd.rationale);
  };
  const onReject = (cmd: DecisionCommand): void => {
    const c = decide(run, 'reject');
    if (c && cmd && cmd.t === c.t && v.onAgentDecide) v.onAgentDecide(c.t, false);
  };
  const onSteer = (cmd: SteerCommand): void => {
    if (!cmd) return;
    switch (cmd.kind) {
      case 'stop': if (v.onAgentStop) v.onAgentStop(); break;
      case 'send': case 'retry': case 'followUp': if (v.onAgentSend && cmd.text) v.onAgentSend(cmd.text); break;
      case 'feedback': if (v.onAgentFeedback && run && run.key != null) v.onAgentFeedback(run.key, cmd.vote); break;
      case 'source': if (v.onAgNum && cmd.num) v.onAgNum(cmd.num); break;
      case 'undo': if (extra.onUndo && decide(run, 'undo')) extra.onUndo(); break;
      case 'edit': if (extra.onEdit) extra.onEdit(cmd.text != null ? cmd.text : run.question); break;
      case 'run': if (extra.onRunPlan) extra.onRunPlan(cmd.text); break;
      case 'cancel': if (extra.onCancelPlan) extra.onCancelPlan(); break;
      case 'autonomy':
        if (extra.onAutonomy) extra.onAutonomy(cmd.value);
        else if (v.agChat && v.agChat.onApply && (cmd.value === 'accept' || cmd.value === 'auto')) v.agChat.onApply(cmd.value);
        break;
      default: break;
    }
  };
  return { run, onSteer, onApprove, onReject };
}
