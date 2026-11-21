// Steering and approval transitions of an agent run (CH19, rows CHS-509..514, CHS-520..521). Pure: every function takes a value and
// returns a new one or a command; nothing here touches the schedule. A command is { kind, ... }; AgentRun hands it to onSteer /
// onApprove / onReject, and agentRunProps below maps each one to a handler the app already has. Accept is only ever the existing
// agentDecide(t, true) (the same path as Data-tab Apply), and only for a pending proposal (app/src/agent/CLAUDE.md).
import { runFromAgentState } from './runModel.js';

export const NOTE_MAX = 2000;

// ---------------------------------------------------------------- CHS-509 notes queued while the agent works
// note = { id, text, state: 'queued' | 'now' | 'sent' }. The pipeline runs one turn at a time, so a note lands at the next turn boundary:
// when the run is no longer running, the first queued note is sent as the next message. Apply now stops the run first.
export function queueNote(q, text, id) {
  const t = String(text == null ? '' : text).trim().slice(0, NOTE_MAX);
  if (!t) return q;
  return [...(q || []), { id: id != null ? id : 'n' + ((q || []).length + 1), text: t, state: 'queued' }];
}
export const removeNote = (q, id) => (q || []).filter(n => n.id !== id || n.state === 'sent');
export const markNow = (q, id) => (q || []).map(n => (n.id === id && n.state === 'queued' ? { ...n, state: 'now' } : n));
export const markSent = (q, id) => (q || []).map(n => (n.id === id ? { ...n, state: 'sent' } : n));
/** The note to send now: none while the run still runs; else the one marked Apply now, then the oldest queued. */
export function nextNote(q, phase) {
  if (phase === 'running') return null;
  const open = (q || []).filter(n => n.state === 'queued' || n.state === 'now');
  return open.find(n => n.state === 'now') || open[0] || null;
}
export const pending = (q) => (q || []).filter(n => n.state === 'queued' || n.state === 'now');

// ---------------------------------------------------------------- CHS-511 / 512 / 521 approval
/** The command a decision gives, or null when the proposal is not in a state for it. Accept and Reject need a pending, current proposal;
 *  Accept also refuses a Plan-mode (review only) proposal. Undo needs an accepted one and an undo handler. */
export function decide(run, kind) {
  const p = run && run.proposal;
  if (!p) return null;
  const open = p.status === 'pending' && !p.expired;
  if (kind === 'accept') return open && !p.planOnly ? { kind: 'accept', t: p.t } : null;
  if (kind === 'reject') return open ? { kind: 'reject', t: p.t } : null;
  if (kind === 'undo') return p.status === 'accepted' && run.can && run.can.undo ? { kind: 'undo', t: p.t } : null;
  return null;
}

/** Keyboard on a run card (the card has the focus, never page-wide): Enter runs a plan or accepts, Escape cancels a plan or rejects. */
export function keyCommand(run, key) {
  if (!run) return null;
  if (run.phase === 'plan') return key === 'Enter' ? { kind: 'run', text: run.question } : key === 'Escape' ? { kind: 'cancel' } : null;
  if (run.phase === 'waiting') return key === 'Enter' ? decide(run, 'accept') : key === 'Escape' ? decide(run, 'reject') : null;
  return null;
}

// ---------------------------------------------------------------- wiring to the app (one line in HomeThread)
/**
 * Props for <AgentRun> from the agent view values v (agentVals) and, optionally, one agent message m of v.agMsgs.
 *   extra = { onUndo, copy (false: the host draws its own Copy), onEdit(text), onRunPlan(text), onCancelPlan(), onAutonomy(stop), plan, prev, nowMs }
 * A capability shows its button only when its handler exists (agent/CLAUDE.md: no label for work that does not run).
 */
export function agentRunProps(v, m, extra = {}) {
  const can = {
    copy: extra.copy !== false, stop: !!v.onAgentStop, retry: !!v.onAgentSend, feedback: !!v.onAgentFeedback, followUp: !!v.onAgentSend, source: !!v.onAgNum,
    undo: !!extra.onUndo, edit: !!extra.onEdit, autonomy: !!(extra.onAutonomy || (v.agChat && v.agChat.onApply)), askFirst: !!extra.onRunPlan,
  };
  const run = runFromAgentState(v, m, { can, plan: extra.plan, prev: extra.prev, nowMs: extra.nowMs, autonomy: extra.autonomy });
  if (!run) return { run, onSteer: () => {}, onApprove: () => {}, onReject: () => {} };
  const onApprove = (cmd) => { const c = decide(run, 'accept'); if (c && cmd && cmd.t === c.t) v.onAgentDecide(c.t, true, false, 'planner', undefined, cmd && cmd.rationale); };
  const onReject = (cmd) => { const c = decide(run, 'reject'); if (c && cmd && cmd.t === c.t) v.onAgentDecide(c.t, false); };
  const onSteer = (cmd) => {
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
      case 'autonomy': // Accept and Auto are the existing apply modes (agent/autoApply.js); Ask first is the host's (extra.onAutonomy)
        if (extra.onAutonomy) extra.onAutonomy(cmd.value);
        else if (v.agChat && v.agChat.onApply && (cmd.value === 'accept' || cmd.value === 'auto')) v.agChat.onApply(cmd.value);
        break;
      default: break;
    }
  };
  return { run, onSteer, onApprove, onReject };
}
