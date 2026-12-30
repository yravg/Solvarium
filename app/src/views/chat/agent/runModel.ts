// Agent run model for the chat shell boards CH18-CH20 (rows CHS-500..521, docs/requirements/chat-shell.agentic-rows.md). Pure: no React,
// no state, no engine. It reads the agent state the app already has (state/agentChat.js agentVals: agMsgs, agBusy, agBusySteps, agStream)
// and builds the `run` the AgentRun view draws (shape: ./index.ts). It adds no edit path: a proposal is applied only by the existing
// Accept (agentDecide); the model never edits (app/src/agent/CLAUDE.md).
import { toolGate, tierOf } from '../../../agent/tiers.ts';
import { AUTO_APPLY_MAX } from '../../../agent/autoApply.ts';
import { buildProcessingSteps } from '../../../agent/steps.ts';

export type AgentRunPhase = 'plan' | 'running' | 'waiting' | 'done' | 'stopped' | 'failed';
export type AgentHeaderKey = 'plan' | 'working' | 'waiting' | 'done' | 'stopped';
export type AgentStepState = 'pending' | 'running' | 'done' | 'failed' | 'stopped';
export type AgentAutonomy = 'ask' | 'accept' | 'auto';
export type AgentToolTier = 'T0' | 'T1' | 'T2' | 'T3' | string;
export type ChangeDirection = 'up' | 'dn' | 'flat';
export type ImpactLevel = 'low' | 'medium' | 'high';

export interface AgentRunStep {
  id: string;
  label: string;
  detail: string | null;
  state: AgentStepState;
  startMs: number | null;
  ms: number | null;
}

export interface AgentNumLink {
  id?: string | number;
  to?: string | string[];
  tip?: string;
  [key: string]: unknown;
}

export interface AgentCitation {
  n: number;
  key: string;
  label: string;
  tip: string;
  kind: 'activity' | 'screen' | 'project';
  num: AgentNumLink;
}

export interface AgentToolInfo {
  name: string;
  tier: AgentToolTier;
  max: string;
  modelOk: boolean;
}

export interface AgentScopeCard {
  key: 'schedule' | 'tool' | 'steps';
  label: string;
  count: number | string;
}

export interface AgentProposalEdit {
  key?: string;
  activityId?: string;
  name?: string;
  field?: string;
  before?: unknown;
  after?: unknown;
}

export interface AgentProposalImpact {
  unit?: string;
  before?: number;
  after?: number;
  delta?: number;
  finishLabel?: string;
  plan?: unknown;
  cpm?: { before: number; after: number; delta: number };
  kpi?: {
    before: { cost?: number | null; over?: number | null };
    after: { cost?: number | null; over?: number | null };
  };
}

export interface AgentProposal {
  t: number | string;
  status: 'pending' | 'accepted' | 'rejected' | string;
  summary: string;
  impact: AgentProposalImpact | null;
  planOnly: boolean;
  expired: boolean;
  held: string | null;
  auto: boolean;
  editCount: number;
  edits: AgentProposalEdit[];
}

export interface AgentCapabilities {
  copy?: boolean;
  stop?: boolean;
  retry?: boolean;
  undo?: boolean;
  edit?: boolean;
  feedback?: boolean;
  followUp?: boolean;
  source?: boolean;
  autonomy?: boolean;
  askFirst?: boolean;
}

export interface AgentAnswer {
  text: string;
  nums: AgentNumLink[] | null;
  mode: string;
  feedback: 'up' | 'down' | null;
  followUps: string[];
}

export interface AgentRunModel {
  id: string;
  key?: number | string;
  phase: AgentRunPhase;
  question: string;
  steps: AgentRunStep[];
  elapsedMs: number;
  autonomy: AgentAutonomy;
  can: AgentCapabilities;
  who: string | null;
  at: number | null;
  credits: null;
  stream: string;
  answer: AgentAnswer | null;
  sources: AgentCitation[];
  proposal: AgentProposal | null;
  tool: AgentToolInfo | null;
  scope: AgentScopeCard[];
}

export interface RawStepDone {
  id: string;
  label: string;
  detail?: string | null;
  elapsedMs?: number;
}

export interface RawStepLive {
  id: string;
  label: string;
  detail?: string | null;
  at?: number;
}

export interface AgentRefItem {
  kind?: string;
  label?: string;
}

export interface AgentMessageInput {
  key?: number | string;
  t?: number;
  role?: 'user' | 'agent' | string;
  text?: string;
  agentLabel?: string;
  mode?: string;
  feedback?: 'up' | 'down' | null;
  warn?: unknown;
  elapsedMs?: number;
  steps?: RawStepDone[];
  nums?: AgentNumLink[] | null;
  refs?: AgentRefItem[];
  proposal?: Partial<AgentProposal> | null;
  raw?: {
    stopped?: boolean;
    refs?: AgentRefItem[];
    tool?: string;
    tier?: string;
  };
  stopped?: boolean;
  tool?: string;
  tier?: string;
}

export interface AgentViewValues {
  agMsgs?: AgentMessageInput[];
  agBusy?: boolean;
  agBusySteps?: RawStepLive[];
  agStream?: string;
  agProject?: { name?: string; activities?: unknown[] } | null;
  agChat?: { apply?: string; mode?: string; onApply?: (mode: 'accept' | 'auto') => void } | null;
  onAgentStop?: () => void;
  onAgentSend?: (text: string) => void;
  onAgentFeedback?: (key: number | string, vote: 'up' | 'down') => void;
  onAgNum?: (num: AgentNumLink) => void;
  onAgentDecide?: (t: number | string, accept: boolean, flag?: boolean, actor?: string, extra?: unknown, rationale?: string) => void;
}

export interface RunFromAgentOptions {
  nowMs?: number;
  plan?: string | null;
  prev?: AgentRunModel | null;
  can?: Partial<AgentCapabilities>;
  autonomy?: AgentAutonomy;
}

export interface TraceSpan {
  key: string;
  kind: 'agent' | 'llm' | 'tool';
  depth: number;
  name: string;
  detail?: string | null;
  startMs: number;
  ms: number;
  slow: boolean;
  parent: string | null;
  state?: AgentStepState;
}

export interface TraceResult {
  spans: TraceSpan[];
  totalMs: number;
  ticks: number[];
}

export interface ApprovalRow {
  key: string | undefined;
  label: string;
  field: string | undefined;
  before: string;
  after: string;
  delta: string | null;
  dir: ChangeDirection;
}

export interface ChangeSummaryRow {
  key: 'dur' | 'fin' | 'cpm' | 'cost' | 'over' | 'size';
  label: string;
  before?: string | number;
  after?: string | number;
  delta?: string;
  changes?: number;
  activities?: number;
  dir: ChangeDirection;
}

export interface DialGroup {
  key: string;
  tools: string[];
  blocked?: boolean;
}

export interface DialRow {
  key: string;
  tools: string[];
  tier: AgentToolTier;
  rule: 'blocked' | 'allowed' | 'auto' | 'asks' | 'always';
}

const HEADER: Record<AgentRunPhase, AgentHeaderKey> = {
  plan: 'plan',
  running: 'working',
  waiting: 'waiting',
  done: 'done',
  stopped: 'stopped',
  failed: 'stopped',
};

export const headerOf = (run: Pick<AgentRunModel, 'phase'> | null | undefined): AgentHeaderKey =>
  (run && HEADER[run.phase]) || 'done';

const num = (x: unknown): number | null => {
  const m = String(x == null ? '' : x).match(/-?\d+(?:\.\d+)?/);
  return m ? +m[0] : null;
};

function doneSteps(steps: RawStepDone[] | undefined, failed: boolean): AgentRunStep[] {
  let prev = 0;
  return (steps || []).map((s, i, a) => {
    const end = Math.max(prev, (s.elapsedMs || 0) | 0);
    const st: AgentRunStep = {
      id: s.id,
      label: s.label,
      detail: s.detail || null,
      state: failed && i === a.length - 1 ? 'failed' : 'done',
      startMs: prev,
      ms: end - prev,
    };
    prev = end;
    return st;
  });
}

function liveSteps(busy: RawStepLive[] | undefined, nowMs: number | undefined): AgentRunStep[] {
  return (busy || []).map((s, i, a) => {
    const start = (s.at || 0) | 0;
    const next = a[i + 1];
    const last = !next;
    return {
      id: s.id,
      label: s.label,
      detail: s.detail || null,
      state: last ? 'running' : 'done',
      startMs: start,
      ms: last ? (nowMs != null ? Math.max(0, nowMs - start) : null) : Math.max(0, (next.at || 0) - start),
    };
  });
}

export function citationsOf(nums: AgentNumLink[] | null | undefined): { sources: AgentCitation[]; byNum: number[] } {
  const sources: AgentCitation[] = [];
  const at = new Map<string, number>();
  const byNum: number[] = [];
  for (const n of nums || []) {
    const tip = String(n.tip || '');
    const toList = n.to ? (Array.isArray(n.to) ? n.to : [n.to]) : [];
    const key = n.id ? 'a:' + n.id : n.to ? 's:' + toList.join('/') : 't:' + tip.split(' · ')[0];
    if (!at.has(key)) {
      at.set(key, sources.length + 1);
      sources.push({
        n: sources.length + 1,
        key,
        label: tip.split(' · ')[0] || String(n.id || ''),
        tip,
        kind: n.id ? 'activity' : n.to ? 'screen' : 'project',
        num: n,
      });
    }
    byNum.push(at.get(key)!);
  }
  return { sources, byNum };
}

export function toolOf(name: string | null | undefined, tier?: string | null): AgentToolInfo | null {
  if (!name) return null;
  const g = toolGate(name, 'model') as { max: string; ok: boolean };
  return { name: String(name), tier: tier || (tierOf(name) as string), max: g.max, modelOk: g.ok };
}

export const fmtSec = (ms: number | null | undefined): string => (Math.max(0, ms || 0) / 1000).toFixed(1);

export function scopeOf(
  project: { name?: string; activities?: unknown[] } | null | undefined,
  tool: AgentToolInfo | null | undefined,
  steps: AgentRunStep[] | null | undefined,
): AgentScopeCard[] {
  const s: AgentScopeCard[] = [];
  if (project && Array.isArray(project.activities)) s.push({ key: 'schedule', label: project.name || '', count: project.activities.length });
  if (tool) s.push({ key: 'tool', label: tool.name, count: tool.tier });
  if (steps && steps.length) s.push({ key: 'steps', label: steps[steps.length - 1].label, count: steps.length });
  return s;
}

export function runFromAgentState(v: AgentViewValues | null | undefined, m?: AgentMessageInput | null, o: RunFromAgentOptions = {}): AgentRunModel | null {
  const vv = v || {};
  const msgs = vv.agMsgs || [];
  const can: AgentCapabilities = {
    copy: true, stop: false, retry: false, undo: false, edit: false, feedback: false, followUp: false, source: false,
    ...(o.can || {}),
  };
  const autonomy: AgentAutonomy = o.autonomy || ((vv.agChat && vv.agChat.apply) === 'auto' ? 'auto' : 'accept');
  const base = { autonomy, can, who: null, at: null, credits: null as null, stream: '', answer: null, sources: [] as AgentCitation[], proposal: null, tool: null, scope: [] as AgentScopeCard[] };
  if (o.plan != null && !vv.agBusy && !m) {
    const rawSteps = buildProcessingSteps(String(o.plan)) as Array<{ id: string; label: string; detail?: string | null }>;
    const steps: AgentRunStep[] = rawSteps.map(s => ({ id: s.id, label: s.label, detail: s.detail || null, state: 'pending', startMs: null, ms: null }));
    return { ...base, id: 'plan', phase: 'plan', question: String(o.plan), steps, elapsedMs: 0 };
  }
  if (!m && vv.agBusy) {
    const q = [...msgs].reverse().find(x => x.role === 'user');
    const steps = liveSteps(vv.agBusySteps, o.nowMs);
    const last = steps[steps.length - 1];
    return {
      ...base,
      id: 'live',
      phase: 'running',
      question: q ? (q.text || '') : '',
      steps,
      elapsedMs: o.nowMs != null ? o.nowMs : last ? (last.startMs || 0) + (last.ms || 0) : 0,
      stream: vv.agStream || '',
      scope: scopeOf(vv.agProject, null, steps),
      can: { ...can, stop: !!vv.onAgentStop || can.stop },
    };
  }
  const msg = m || [...msgs].reverse().find(x => x.role === 'agent');
  if (!msg) return null;
  const i = msgs.indexOf(msg);
  const q = msgs.slice(0, i < 0 ? msgs.length : i).reverse().find(x => x.role === 'user');
  const raw = msg.raw || msg;
  const p = msg.proposal || null;
  const stopped = !!raw.stopped;
  const failed = !stopped && !!msg.warn && !p && !(raw.refs || []).some(r => r.kind === 'untraced');
  let steps = doneSteps(msg.steps, failed);
  if (stopped && !steps.length && o.prev && (o.prev.phase === 'running' || (o.prev.phase === 'stopped' && o.prev.id === String(msg.key)))) {
    steps = o.prev.steps.map(s => (s.state === 'running' ? { ...s, state: 'stopped' } : s));
  }
  const phase: AgentRunPhase = stopped ? 'stopped' : failed ? 'failed' : p && p.status === 'pending' && !p.expired ? 'waiting' : 'done';
  const { sources } = citationsOf(msg.nums);
  const followUps = (msg.refs || []).filter((r): r is { kind: string; label: string } => r.kind === 'say' && !!r.label).map(r => r.label);
  const tool = toolOf(raw.tool, raw.tier);
  const lastStep = steps.length ? steps[steps.length - 1] : null;
  return {
    ...base,
    id: String(msg.key),
    key: msg.key,
    who: msg.agentLabel || null,
    at: msg.t != null ? msg.t : null,
    phase,
    question: q ? (q.text || '') : '',
    steps,
    elapsedMs: msg.elapsedMs || (lastStep ? (lastStep.startMs || 0) + (lastStep.ms || 0) : 0),
    tool,
    sources,
    scope: scopeOf(vv.agProject, tool, steps),
    answer: stopped ? null : { text: msg.text || '', nums: msg.nums || null, mode: msg.mode || 'rules', feedback: msg.feedback || null, followUps },
    proposal: p ? {
      t: p.t != null ? p.t : (msg.key ?? ''),
      status: p.status || 'pending',
      summary: p.summary || '',
      impact: p.impact || null,
      planOnly: !!p.planOnly,
      expired: !!p.expired,
      held: p.held || null,
      auto: !!p.auto,
      editCount: (p.editCount || 0) | 0,
      edits: p.edits || [],
    } : null,
  };
}

export function traceOf(run: AgentRunModel | null | undefined): TraceResult {
  if (!run) return { spans: [], totalMs: 0, ticks: [] };
  const steps = (run.steps || []).filter((s): s is AgentRunStep & { startMs: number } => s.startMs != null);
  const totalMs = Math.max((run.elapsedMs || 0) | 0, ...steps.map(s => s.startMs + (s.ms || 0)), 0);
  let slow = -1;
  let max = 0;
  steps.forEach((s, i) => { if ((s.ms || 0) > max) { max = s.ms || 0; slow = i; } });
  const spans: TraceSpan[] = [
    { key: 'run', kind: 'agent', depth: 0, name: run.question || '', startMs: 0, ms: totalMs, slow: false, parent: null },
    ...steps.map((s, i): TraceSpan => ({
      key: 's' + i,
      kind: s.id === 'llm' ? 'llm' : 'tool',
      depth: 1,
      name: s.label,
      detail: s.detail,
      startMs: s.startMs,
      ms: s.ms || 0,
      slow: i === slow && steps.length > 1,
      parent: 'run',
      state: s.state,
    })),
  ];
  return { spans, totalMs, ticks: axisTicks(totalMs) };
}

export function axisTicks(totalMs: number): number[] {
  const STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 30000, 60000];
  const step = STEPS.find(s => totalMs / s <= 4) || Math.ceil(totalMs / 4 / 60000) * 60000;
  const n = Math.max(1, Math.ceil(totalMs / step));
  return Array.from({ length: n + 1 }, (_, k) => k * step);
}

const dirOf = (d: number | null | undefined): ChangeDirection => (d == null || d === 0 ? 'flat' : d > 0 ? 'up' : 'dn');
const signed = (d: number): string => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d);
const activitiesOf = (p: Pick<AgentProposal, 'edits'>): number => new Set((p.edits || []).map(e => e.activityId || e.name)).size;

export function approvalRows(p: Pick<AgentProposal, 'edits'> | null | undefined, max = 4): ApprovalRow[] {
  return ((p && p.edits) || []).slice(0, max).map(e => {
    const b = num(e.before);
    const a = num(e.after);
    const d = b != null && a != null ? Math.round((a - b) * 100) / 100 : null;
    return {
      key: e.key || e.activityId,
      label: e.name || e.activityId || '',
      field: e.field,
      before: String(e.before),
      after: String(e.after),
      delta: d == null ? null : signed(d),
      dir: dirOf(d),
    };
  });
}

export function impactLevel(p: AgentProposal | null | undefined): ImpactLevel {
  if (!p) return 'low';
  if (activitiesOf(p) > AUTO_APPLY_MAX) return 'high';
  return p.impact && (p.impact.delta || 0) > 0 ? 'medium' : 'low';
}

export function changeSummary(p: AgentProposal | null | undefined): ChangeSummaryRow[] {
  if (!p) return [];
  const I = p.impact || null;
  const u = (I && I.unit) || 'd';
  const rows: ChangeSummaryRow[] = [];
  if (I && I.before != null && I.after != null) rows.push({ key: 'dur', label: 'dur', before: I.before + u, after: I.after + u, delta: signed(I.delta || 0) + u, dir: dirOf(I.delta) });
  if (I && I.finishLabel) rows.push({ key: 'fin', label: 'fin', after: I.finishLabel, dir: dirOf(I.delta) });
  if (I && I.plan && I.cpm) rows.push({ key: 'cpm', label: 'cpm', before: I.cpm.before + u, after: I.cpm.after + u, delta: signed(I.cpm.delta) + u, dir: dirOf(I.cpm.delta) });
  const k = I && I.kpi;
  if (k && k.before.cost != null && k.after.cost != null) {
    const d = Math.round(k.after.cost - k.before.cost);
    rows.push({ key: 'cost', label: 'cost', before: Math.round(k.before.cost), after: Math.round(k.after.cost), delta: signed(d), dir: dirOf(d) });
  }
  if (k && k.before.over != null && k.after.over != null) {
    const d = k.after.over - k.before.over;
    rows.push({ key: 'over', label: 'over', before: k.before.over, after: k.after.over, delta: signed(d), dir: dirOf(d) });
  }
  rows.push({ key: 'size', label: 'size', changes: p.editCount || (p.edits || []).length, activities: activitiesOf(p), dir: 'flat' });
  return rows;
}

export const DIAL_STOPS: readonly AgentAutonomy[] = ['ask', 'accept', 'auto'];
export const DIAL_GROUPS: readonly DialGroup[] = [
  { key: 't0', tools: ['read', 'query', 'cpm', 'health_check'] },
  { key: 't1', tools: ['propose', 'report_draft'] },
  { key: 't2', tools: ['commit', 'apply_changes'] },
  { key: 't3', tools: ['export_xer', 'export_report', 'send_email', 'share_link'] },
  { key: 'blocked', tools: ['delete_version'], blocked: true },
];

export function dialRows(autonomy: AgentAutonomy): DialRow[] {
  return DIAL_GROUPS.map(g => {
    const tier = tierOf(g.tools[0]) as AgentToolTier;
    const ok = (toolGate(g.tools[0], 'model') as { ok: boolean }).ok;
    const rule: DialRow['rule'] = g.blocked ? 'blocked' : ok ? 'allowed' : tier === 'T2' ? (autonomy === 'auto' ? 'auto' : 'asks') : 'always';
    return { key: g.key, tools: g.tools, tier, rule };
  });
}
