import { requireAgentWasm, wasmCallerMax, wasmTierOf, wasmTierRank, wasmToolGate } from '../engine/agentWasmBridge.ts';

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
  q: 'T0', 'q:fix_housekeeping': 'T1', 'q:compress_to': 'T1', 'q:crash_advice': 'T1', 'q:modes_sample': 'T1', 'q:level': 'T2', 'q:optimize': 'T2', 'q:optimize_n': 'T2', 'q:pdf_sample': 'T3',
  help: 'T0', reject: 'T0',
  edit: 'T1', struct: 'T1', analysis: 'T1', scenarios: 'T1', propose_edits: 'T1',
  dash: 'T1', 'dash:explain': 'T0',
  accept: 'T2',
};

export const tierOf = (tool: string): ToolTier =>
  requireAgentWasm('tierOf', wasmTierOf(String(tool)) as ToolTier | null, () => 'T3');

export const tierRank = (t: ToolTier): number => {
  const w = requireAgentWasm('tierRank', wasmTierRank(String(t)), () => 0);
  return Math.max(0, w);
};

export const callerMax = (by: string): ToolTier =>
  requireAgentWasm('callerMax', wasmCallerMax(String(by)) as ToolTier | null, () => 'T0');

export function toolGate(tool: string, by = 'planner'): ToolGateResult {
  return requireAgentWasm(
    'toolGate',
    wasmToolGate<ToolGateResult>(String(tool), String(by)),
    () => ({ tool: String(tool), tier: 'T3', max: 'T0', ok: false }),
  );
}
