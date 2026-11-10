// Agent run model for the chat shell boards CH18-CH20 (rows CHS-500..521, docs/requirements/chat-shell.agentic-rows.md). Pure: no React,
// no state, no engine. It reads the agent state the app already has (state/agentChat.js agentVals: agMsgs, agBusy, agBusySteps, agStream)
// and builds the `run` the AgentRun view draws (shape: ./index.js). It adds no edit path: a proposal is applied only by the existing
// Accept (agentDecide); the model never edits (app/src/agent/CLAUDE.md).
import { toolGate, tierOf } from '../../../agent/tiers.js';
import { AUTO_APPLY_MAX } from '../../../agent/autoApply.js';
import { buildProcessingSteps } from '../../../agent/steps.js';

// The header label follows the phase (owner rule on CH18-CH20): plan ready, working, waiting for you, done, stopped.
const HEADER = { plan: 'plan', running: 'working', waiting: 'waiting', done: 'done', stopped: 'stopped', failed: 'stopped' };
export const headerOf = (run) => HEADER[run && run.phase] || 'done';

const num = (x) => { const m = String(x == null ? '' : x).match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : null; };

/** Steps of a finished reply: m.steps carry the time each one ENDED (agent/state agentReply), so a step starts where the previous ended. */
function doneSteps(steps, failed) {
  let prev = 0;
  return (steps || []).map((s, i, a) => {
    const end = Math.max(prev, s.elapsedMs | 0), st = { id: s.id, label: s.label, detail: s.detail || null, state: failed && i === a.length - 1 ? 'failed' : 'done', startMs: prev, ms: end - prev };
    prev = end; return st;
  });
}
/** Steps of the live turn: busySteps carry the time each one STARTED (agentSend step()); the last one is the running one. */
function liveSteps(busy, nowMs) {
  return (busy || []).map((s, i, a) => {
    const start = s.at | 0, next = a[i + 1], last = !next;
    return { id: s.id, label: s.label, detail: s.detail || null, state: last ? 'running' : 'done', startMs: start, ms: last ? (nowMs != null ? Math.max(0, nowMs - start) : null) : Math.max(0, next.at - start) };
  });
}

/** Numbered citations (CHS-516) from the number links sources.js put on a reply: one source per activity / screen / tip owner, in order. */
export function citationsOf(nums) {
  const sources = [], at = new Map(), byNum = [];
  for (const n of nums || []) {
    const tip = String(n.tip || ''), key = n.id ? 'a:' + n.id : n.to ? 's:' + [].concat(n.to).join('/') : 't:' + tip.split(' · ')[0];
    if (!at.has(key)) { at.set(key, sources.length + 1); sources.push({ n: sources.length + 1, key, label: tip.split(' · ')[0] || String(n.id || ''), tip, kind: n.id ? 'activity' : n.to ? 'screen' : 'project', num: n }); }
    byNum.push(at.get(key));
  }
  return { sources, byNum };
}

/** The tool of a turn and what the tier gate says about it for a model caller (agent/tiers.js; a model may go up to T1). */
export function toolOf(name, tier) {
  if (!name) return null;
  const g = toolGate(name, 'model');
  return { name: String(name), tier: tier || tierOf(name), max: g.max, modelOk: g.ok };
}

/** Seconds with one decimal, as the boards print times ("1.2"); the unit comes from the string table. */
export const fmtSec = (ms) => (Math.max(0, ms || 0) / 1000).toFixed(1);
/** Scope cards (CHS-515): the schedule read (name, activity count), the tool with its tier, the steps so far. Only what is known. */
export function scopeOf(project, tool, steps) {
  const s = [];
  if (project && Array.isArray(project.activities)) s.push({ key: 'schedule', label: project.name || '', count: project.activities.length });
  if (tool) s.push({ key: 'tool', label: tool.name, count: tool.tier });
  if (steps && steps.length) s.push({ key: 'steps', label: steps[steps.length - 1].label, count: steps.length });
  return s;
}

/**
 * Build the run.
 *   v  the agent view values (agentVals): { agMsgs, agBusy, agBusySteps, agStream, agChat: { apply, mode } }
 *   m  one agent message of v.agMsgs (a finished reply); omitted = the latest turn (the live one while v.agBusy)
 *   o  { nowMs, plan: text held for review (Ask first), prev: the run drawn before (keeps finished steps after Stop), can: {...} }
 */
export function runFromAgentState(v, m, o = {}) {
  v = v || {};
  const msgs = v.agMsgs || [], can = { copy: true, stop: false, retry: false, undo: false, edit: false, feedback: false, followUp: false, source: false, ...(o.can || {}) };
  const autonomy = o.autonomy || ((v.agChat && v.agChat.apply) === 'auto' ? 'auto' : 'accept'); // 'ask' only when the host runs Ask first (o.autonomy)
  const base = { autonomy, can, who: null, at: null, credits: null, stream: '', answer: null, sources: [], proposal: null, tool: null, scope: [] };
  if (o.plan != null && !v.agBusy && !m) {
    const steps = buildProcessingSteps(String(o.plan)).map(s => ({ id: s.id, label: s.label, detail: s.detail || null, state: 'pending', startMs: null, ms: null }));
    return { ...base, id: 'plan', phase: 'plan', question: String(o.plan), steps, elapsedMs: 0 };
  }
  if (!m && v.agBusy) {
    const q = [...msgs].reverse().find(x => x.role === 'user');
    const steps = liveSteps(v.agBusySteps, o.nowMs), last = steps[steps.length - 1];
    return { ...base, id: 'live', phase: 'running', question: q ? q.text : '', steps, elapsedMs: o.nowMs != null ? o.nowMs : last ? last.startMs + (last.ms || 0) : 0, stream: v.agStream || '', scope: scopeOf(v.agProject, null, steps), can: { ...can, stop: !!v.onAgentStop || can.stop } };
  }
  if (!m) m = [...msgs].reverse().find(x => x.role === 'agent');
  if (!m) return null;
  const i = msgs.indexOf(m), q = msgs.slice(0, i < 0 ? msgs.length : i).reverse().find(x => x.role === 'user');
  const raw = m.raw || m, p = m.proposal || null;
  const stopped = !!raw.stopped, failed = !stopped && !!m.warn && !p && !(raw.refs || []).some(r => r.kind === 'untraced'); // an untraced-number caution (agent/sources.js annotate) is an answer, not a failure
  let steps = doneSteps(m.steps, failed);
  // CHS-502: the Stop reply carries no steps (agentStop clears the busy log); the steps the run drawn before had finished stay
  if (stopped && !steps.length && o.prev && (o.prev.phase === 'running' || (o.prev.phase === 'stopped' && o.prev.id === String(m.key)))) steps = o.prev.steps.map(s => (s.state === 'running' ? { ...s, state: 'stopped' } : s));
  const phase = stopped ? 'stopped' : failed ? 'failed' : p && p.status === 'pending' && !p.expired ? 'waiting' : 'done';
  const { sources } = citationsOf(m.nums);
  const followUps = (m.refs || []).filter(r => r.kind === 'say' && r.label).map(r => r.label);
  const tool = toolOf(raw.tool, raw.tier);
  return {
    ...base, id: String(m.key), key: m.key, who: m.agentLabel || null, at: m.t != null ? m.t : null, phase, question: q ? q.text : '', steps,
    elapsedMs: m.elapsedMs || (steps.length ? steps[steps.length - 1].startMs + steps[steps.length - 1].ms : 0),
    tool, sources, scope: scopeOf(v.agProject, tool, steps),
    answer: stopped ? null : { text: m.text || '', nums: m.nums || null, mode: m.mode || 'rules', feedback: m.feedback || null, followUps },
    proposal: p ? { t: p.t != null ? p.t : m.key, status: p.status, summary: p.summary || '', impact: p.impact || null, planOnly: !!p.planOnly, expired: !!p.expired, held: p.held || null, auto: !!p.auto, editCount: p.editCount | 0, edits: p.edits || [] } : null,
  };
}

/** Trace spans (CHS-507) of a run: the run itself, then one span per step, the slowest step tagged. */
export function traceOf(run) {
  if (!run) return { spans: [], totalMs: 0, ticks: [] };
  const steps = (run.steps || []).filter(s => s.startMs != null);
  const totalMs = Math.max(run.elapsedMs | 0, ...steps.map(s => s.startMs + (s.ms || 0)), 0);
  let slow = -1, max = 0;
  steps.forEach((s, i) => { if ((s.ms || 0) > max) { max = s.ms; slow = i; } });
  const spans = [{ key: 'run', kind: 'agent', depth: 0, name: run.question || '', startMs: 0, ms: totalMs, slow: false, parent: null }]
    .concat(steps.map((s, i) => ({ key: 's' + i, kind: s.id === 'llm' ? 'llm' : 'tool', depth: 1, name: s.label, detail: s.detail, startMs: s.startMs, ms: s.ms || 0, slow: i === slow && steps.length > 1, parent: 'run', state: s.state })));
  return { spans, totalMs, ticks: axisTicks(totalMs) };
}
/** Axis ticks in ms: at most 5 intervals of a round step (0.1 s to 60 s), the last tick at or past the end. */
export function axisTicks(totalMs) {
  const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 30000, 60000];
  const step = STEPS.find(s => totalMs / s <= 4) || Math.ceil(totalMs / 4 / 60000) * 60000;
  const n = Math.max(1, Math.ceil(totalMs / step));
  return Array.from({ length: n + 1 }, (_, k) => k * step);
}

/** Direction of a change for a schedule: later / dearer / more is worse ('up', red), less is better ('dn'), none is 'flat'. */
const dirOf = (d) => (d == null || d === 0 ? 'flat' : d > 0 ? 'up' : 'dn');
const signed = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d);
const activitiesOf = (p) => new Set((p.edits || []).map(e => e.activityId || e.name)).size;

/** Approval rows (CHS-511): what each change does, from and to, and the move, the first `max` edits. */
export function approvalRows(p, max = 4) {
  return (p && p.edits || []).slice(0, max).map(e => {
    const b = num(e.before), a = num(e.after), d = b != null && a != null ? Math.round((a - b) * 100) / 100 : null;
    return { key: e.key || e.activityId, label: e.name || e.activityId || '', field: e.field, before: String(e.before), after: String(e.after), delta: d == null ? null : signed(d), dir: dirOf(d) };
  });
}
/** Impact level of a proposal: high when it touches more than auto-apply would take, medium when the finish moves later, else low. */
export function impactLevel(p) {
  if (!p) return 'low';
  if (activitiesOf(p) > AUTO_APPLY_MAX) return 'high';
  return p.impact && p.impact.delta > 0 ? 'medium' : 'low';
}
/** Change summary (CHS-518): duration, finish, cost and overload before -> after, then the size of the proposal. Values are the estimate
 *  state/scenarios.js already put on the proposal (proposal.impact); a row with no number is left out, never guessed. */
export function changeSummary(p) {
  if (!p) return [];
  const I = p.impact || null, u = (I && I.unit) || 'd', rows = [];
  if (I && I.before != null && I.after != null) rows.push({ key: 'dur', label: 'dur', before: I.before + u, after: I.after + u, delta: signed(I.delta) + u, dir: dirOf(I.delta) });
  if (I && I.finishLabel) rows.push({ key: 'fin', label: 'fin', after: I.finishLabel, dir: dirOf(I.delta) });
  if (I && I.plan && I.cpm) rows.push({ key: 'cpm', label: 'cpm', before: I.cpm.before + u, after: I.cpm.after + u, delta: signed(I.cpm.delta) + u, dir: dirOf(I.cpm.delta) });
  const k = I && I.kpi;
  if (k && k.before.cost != null && k.after.cost != null) { const d = Math.round(k.after.cost - k.before.cost); rows.push({ key: 'cost', label: 'cost', before: Math.round(k.before.cost), after: Math.round(k.after.cost), delta: signed(d), dir: dirOf(d) }); }
  if (k && k.before.over != null && k.after.over != null) { const d = k.after.over - k.before.over; rows.push({ key: 'over', label: 'over', before: k.before.over, after: k.after.over, delta: signed(d), dir: dirOf(d) }); }
  rows.push({ key: 'size', label: 'size', changes: p.editCount || (p.edits || []).length, activities: activitiesOf(p), dir: 'flat' });
  return rows;
}

/** CHS-514 autonomy dial: the stops and the tool groups by tier. The tiers are tiers.js TOOL_TIER (test-agent-run checks each name);
 *  what a group does follows toolGate for a model caller and the apply mode. delete_version is never offered to a model (board CH19). */
export const DIAL_STOPS = ['ask', 'accept', 'auto'];
export const DIAL_GROUPS = [
  { key: 't0', tools: ['read', 'query', 'cpm', 'health_check'] },
  { key: 't1', tools: ['propose', 'report_draft'] },
  { key: 't2', tools: ['commit', 'apply_changes'] },
  { key: 't3', tools: ['export_xer', 'export_report', 'send_email', 'share_link'] },
  { key: 'blocked', tools: ['delete_version'], blocked: true },
];
export function dialRows(autonomy) {
  return DIAL_GROUPS.map(g => {
    const tier = tierOf(g.tools[0]), ok = toolGate(g.tools[0], 'model').ok;
    const rule = g.blocked ? 'blocked' : ok ? 'allowed' : tier === 'T2' ? (autonomy === 'auto' ? 'auto' : 'asks') : 'always';
    return { key: g.key, tools: g.tools, tier, rule };
  });
}
