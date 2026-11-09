// Chat shell agent run (boards CH18-CH20, rows CHS-500..521; seam in docs/architecture/chat-contract.md "UI seams").
//
// <AgentRun run api onSteer onApprove onReject /> draws one agent turn in the thread: the plan or live step list, the thinking fold,
// the tool call card, the trace, the answer with its sources, and for a proposal the change summary, the inline diff and the Accept card.
// It never writes the schedule: Accept calls onApprove({ kind: 'accept', t }), which the host maps to the existing agentDecide(t, true).
//
// One-line mount in HomeThread (v = the agent view values of agentVals, m = one agent message of v.agMsgs, or omit m for the latest turn):
//   <AgentRun {...agentRunProps(v, m, { onUndo })} />
//
// run (built by runFromAgentState(v, m, o) in ./runModel.js; plain data, no functions):
//   id         string   the message key, 'live' for the busy turn, 'plan' for a request held for review
//   key        the message key as it came (onAgentFeedback takes it); absent on 'live' and 'plan'
//   phase      'plan' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed'   (headerOf(run): plan ready, working, waiting for you, done, stopped)
//   question   string   the user message the run answers
//   steps      [{ id, label, detail, state: 'pending'|'running'|'done'|'failed'|'stopped', startMs, ms }]
//   elapsedMs  number
//   tool       { name, tier: 'T0'..'T3', max, modelOk } | null      the turn's tool and the tier gate for a model caller (agent/tiers.js)
//   scope      [{ key: 'schedule'|'tool'|'steps', label, count }]
//   stream     string   text streamed so far (running)
//   answer     { text, nums, mode, feedback, followUps: [string] } | null
//   sources    [{ n, key, label, tip, kind, num }]                    numbered citations from agent/sources.js nums
//   proposal   { t, status: 'pending'|'accepted'|'rejected', summary, impact, planOnly, expired, held, auto, editCount, edits: [{ key, activityId, name, field, before, after }] } | null
//   autonomy   'ask' | 'accept' | 'auto'
//   can        { stop, retry, undo, edit, feedback, followUp, source, autonomy, askFirst }   a button shows only when its handler exists
//   credits    null     (credits per run come with the shell server; the footer leaves them out until then)
//
// Commands (onSteer): stop, send, retry, followUp {text}, feedback {vote}, source {num}, undo, edit {text}, run {text}, cancel,
// autonomy {value}. onApprove / onReject get { kind: 'accept'|'reject', t }.
export { default as AgentRun, AutonomyDial } from './AgentRun.jsx';
export { runFromAgentState, headerOf } from './runModel.js';
export { agentRunProps } from './steering.js';
