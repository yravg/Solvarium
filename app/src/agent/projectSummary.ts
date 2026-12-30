import { requireAgentWasm, wasmAgentSummary } from '../engine/agentWasmBridge.ts';

export interface SoftCodeEntry {
  id: string;
  label: string;
  short: string | null;
  kind: 'code';
  count: number;
  insert: string;
}

export interface ProjectSummaryResult {
  text: string;
  wbs: string[];
  codes: string[];
  activityCount: number;
  patterns: string[];
  interfaces: string[];
}

interface WasmSummaryBundle {
  summary: ProjectSummaryResult;
  softCodes: SoftCodeEntry[];
  patterns: string[];
  interfaces: Array<Record<string, any>>;
}

function callSummary(op: string, project: Record<string, any>): WasmSummaryBundle {
  return requireAgentWasm(
    op,
    wasmAgentSummary<WasmSummaryBundle>({ project: project || {} }),
    () => ({
      summary: { text: '', wbs: [], codes: [], activityCount: 0, patterns: [], interfaces: [] },
      softCodes: [],
      patterns: [],
      interfaces: [],
    }),
  );
}

export function buildProjectSummary(project: Record<string, any>): ProjectSummaryResult {
  return callSummary('buildProjectSummary', project).summary;
}

export function inferSoftCodes(project: Record<string, any>): SoftCodeEntry[] {
  return callSummary('inferSoftCodes', project).softCodes;
}

export function detectParadePatterns(project: Record<string, any>): string[] {
  return callSummary('detectParadePatterns', project).patterns;
}

export function detectInterfaces(project: Record<string, any>): Array<Record<string, any>> {
  return callSummary('detectInterfaces', project).interfaces;
}
