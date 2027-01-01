// DEV ONLY harness for scripts/test-agent-run-ui.mjs (served by vite at /scripts/agent-run-harness.html, never built): mounts AgentRun
// through the real one-line wiring agentRunProps(v, m, extra) on hand-made agent view values, and records every handler call in
// window.__calls so the test can check that Accept reaches only onAgentDecide(t, true).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/styles.css';
import { AgentRun, AutonomyDial, agentRunProps } from '../src/views/chat/agent/index.ts';
import { preloadAgentWasm } from '../src/engine/agentWasmBridge.ts';

if (!await preloadAgentWasm()) throw new Error('Could not initialize the Rust agent engine');

const calls = window.__calls = [];
const user = { key: 1, role: 'user', text: 'Add 20% to the duration of all #Piling activities' };
const edits = [
  { key: 'e0', activityId: 'A14', name: 'A14 Piling', field: 'duration', before: '10d', after: '12d' },
  { key: 'e1', activityId: 'A15', name: 'A15 Piling 2', field: 'duration', before: '5d', after: '6d' },
];
const impact = { before: 120, after: 122, delta: 2, finishLabel: '31-Mar-25', unit: 'd', kpi: { before: { cost: 1000, over: 3 }, after: { cost: 1250, over: 3 } } };
const steps = [{ id: 'read', label: 'Reading your message', elapsedMs: 100 }, { id: 'rules', label: 'Reading the request as an edit', detail: 'Piling, Pile caps, Slab, Walls', elapsedMs: 600 }, { id: 'gen', label: 'Generating edits', elapsedMs: 900 }];
const reply = (status) => ({
  key: 2, role: 'agent', text: 'Proposed 2 edits to Piling: 10 → 12 days.', mode: 'rules', elapsedMs: 900, feedback: null, steps,
  nums: [{ at: 9, len: 1, tip: 'A14 Piling · duration', id: 'A14' }], refs: [{ kind: 'say', label: 'What if I delay only Slab?' }], raw: { tool: 'edit', tier: 'T1' },
  proposal: { t: 2, status, summary: 'Add 20% to Piling', impact, editCount: 2, edits },
});
const base = (extra) => ({
  agMsgs: [user, reply('pending')], agBusy: false, agBusySteps: [], agStream: '', agProject: { name: 'Demo', activities: new Array(42) },
  agChat: { apply: 'accept', onApply: (x) => calls.push(['apply', x]) },
  onAgentDecide: (t, a) => calls.push(['decide', t, a]), onAgentStop: () => calls.push(['stop']), onAgentSend: (x) => calls.push(['send', x]),
  onAgentFeedback: (k, vote) => calls.push(['feedback', k, vote]), onAgNum: (n) => calls.push(['num', n.tip]), ...extra,
});

// a live turn the test drives: Stop or End turns busy off, as agentStop / agentReply do
function Live() {
  const [busy, setBusy] = React.useState(true);
  window.__endLive = () => setBusy(false);
  const v = base({
    agMsgs: busy ? [user] : [user, { key: 9, role: 'agent', text: 'Stopped.', steps: [], raw: { stopped: true } }], agBusy: busy,
    agBusySteps: [{ id: 'read', label: 'Reading your message', at: 0 }, { id: 'q', label: 'Answering from the schedule', at: 300 }], agStream: busy ? 'Piling starts on' : '',
    onAgentStop: () => { calls.push(['stop']); setBusy(false); },
  });
  const prev = React.useRef(null);
  const P = agentRunProps(v, undefined, { prev: prev.current, nowMs: 1200 });
  React.useEffect(() => { prev.current = P.run; });
  return <AgentRun {...P} />;
}
function Case({ id, children }) { return <div data-case={id} style={{ maxWidth: 760, margin: '16px auto', padding: '0 16px' }}>{children}</div>; }
function Root() {
  const v = base();
  const vAcc = base({ agMsgs: [user, reply('accepted')] }), vRej = base({ agMsgs: [user, reply('rejected')] });
  const pending = agentRunProps(v, v.agMsgs[1], { onUndo: () => calls.push(['undo']) });
  return (<>
    <Case id="pending"><AgentRun {...pending} /></Case>
    <Case id="accepted"><AgentRun {...agentRunProps(vAcc, vAcc.agMsgs[1], { onUndo: () => calls.push(['undo']) })} /></Case>
    <Case id="rejected"><AgentRun {...agentRunProps(vRej, vRej.agMsgs[1])} /></Case>
    <Case id="plan"><AgentRun {...agentRunProps(base({ agMsgs: [] }), undefined, { plan: 'Level resources', onRunPlan: (t) => calls.push(['runplan', t]), onCancelPlan: () => calls.push(['cancel']) })} /></Case>
    <Case id="live"><Live /></Case>
    <Case id="dial"><AutonomyDial run={pending.run} onSteer={pending.onSteer} /></Case>
  </>);
}
createRoot(document.getElementById('root')).render(<Root />);
