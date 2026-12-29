// AGT-002: one tier table for every tool an agent can use: the tools a routine names (workspace/logic/routines.js) and every tool of the chat agent
// (state/agentChat.js names the tool of each turn and asks toolGate before it runs). T0 read, T1 propose, T2 commit, T3 export or send.

import { wasmCallerMax, wasmTierOf, wasmTierRank, wasmToolGate } from '../engine/agentWasmBridge.ts';

export type ToolTier = 'T0' | 'T1' | 'T2' | 'T3';

export interface ToolGateResult {
  tool: string;
  tier: ToolTier;
  max: ToolTier;
  ok: boolean;
}

export const TIERS: readonly ToolTier[] = ['T0', 'T1', 'T2', 'T3'];
export const TIER_LABEL: Record<ToolTier, string> = { T0: 'read', T1: 'propose', T2: 'commit', T3: 'export or send' };
export const TOOL_TIER: Record<string, ToolTier> = {
  read: 'T0', cpm: 'T0', query: 'T0', health_check: 'T0', kb_answer: 'T0',
  run_skill: 'T1', propose: 'T1', report_draft: 'T1',
  commit: 'T2', apply_changes: 'T2',
  export_xer: 'T3', export_report: 'T3', send_email: 'T3', share_link: 'T3', delete_version: 'T3',
  // the chat agent. A question reads ("q:<type>"), except the ones that come back with a proposal card, replan what is on screen or download a file.
  // ponytail: "q" is the default of every query type; test:pl3-agent runs each type and fails when one proposes, replans or downloads below its tier.
  q: 'T0', 'q:fix_housekeeping': 'T1', 'q:compress_to': 'T1', 'q:crash_advice': 'T1', 'q:modes_sample': 'T1', 'q:level': 'T2', 'q:optimize': 'T2', 'q:optimize_n': 'T2', 'q:pdf_sample': 'T3',
  help: 'T0', reject: 'T0',
  edit: 'T1', struct: 'T1', analysis: 'T1', scenarios: 'T1', propose_edits: 'T1',
  dash: 'T1', 'dash:explain': 'T0', // DSH-030: a dashboard proposal (agent/dashChat.js); explaining a tile only reads

  accept: 'T2',
};
export const tierOf = (tool: string): ToolTier => {
  const w = wasmTierOf(String(tool));
  if (w === 'T0' || w === 'T1' || w === 'T2' || w === 'T3') return w;
  return TOOL_TIER[tool] || TOOL_TIER[String(tool).split(':')[0]] || 'T3';
};
export const tierRank = (t: ToolTier): number => {
  const w = wasmTierRank(String(t));
  if (w !== null && w >= 0) return w;
  return Math.max(0, TIERS.indexOf(t));
};
// How far a caller may go without the planner: the planner's own message or click is the confirmation for every tier; a model's tool call
// never goes beyond a proposal; an outside agent over MCP ('agent:<name>', PLG-051) is a model too; an extension hook ('ext-hook',
// PLG-042, unattended like a routine at maxTier T1) and a SolvaMod run ('mod', MOD-003: band, panel, status item, slash command) propose at
// most; anything else may only read.
const CALLER_MAX: Record<string, ToolTier> = { planner: 'T3', model: 'T1', 'ext-hook': 'T1', mod: 'T1' };
export const callerMax = (by: string): ToolTier => {
  const w = wasmCallerMax(String(by));
  if (w === 'T0' || w === 'T1' || w === 'T2' || w === 'T3') return w;
  return CALLER_MAX[by] || (String(by).startsWith('agent:') ? 'T1' : 'T0');
};
export function toolGate(tool: string, by = 'planner'): ToolGateResult {
  const w = wasmToolGate<ToolGateResult>(String(tool), String(by));
  if (w && typeof w.ok === 'boolean') return w;
  const tier = tierOf(tool), max = callerMax(by);
  return { tool, tier, max, ok: tierRank(tier) <= tierRank(max) };
}
