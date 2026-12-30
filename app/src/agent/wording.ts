import { requireAgentWasm, requireAgentWasmNullable, wasmAgentWording } from '../engine/agentWasmBridge.ts';

export interface ScenarioNameHint {
  dur?: number | null;
  scenario?: string;
  name?: string;
  fallback?: string;
}

export interface ScenarioEntry {
  id?: string;
  name?: string;
  project?: any;
  order?: any;
  orderRule?: any;
  wasLeveled?: any;
}

export interface TimeImpact {
  delta: number;
  before?: any;
  after?: any;
}

export function scenarioNameFrom(message: any, hint: any = {}): string {
  return requireAgentWasm(
    'scenarioNameFrom',
    wasmAgentWording<string>({ fn: 'scenario_name_from', message: message == null ? null : String(message), hint: hint || {} }),
    () => hint?.fallback || 'Agent edits',
  );
}

export function acceptInto(scenarios: ScenarioEntry[] | null | undefined, activeId: string | null | undefined, entry: ScenarioEntry, draft = false) {
  return requireAgentWasm(
    'acceptInto',
    wasmAgentWording<{ scenarios: ScenarioEntry[]; activeId: string | null; name: string | null }>({
      fn: 'accept_into',
      scenarios: scenarios || [],
      activeId: activeId ?? null,
      entry,
      draft,
    }),
  );
}

export function estimatedImpactLine(impact: TimeImpact | null | undefined, unit = 'd'): string | null {
  return requireAgentWasmNullable(
    'estimatedImpactLine',
    wasmAgentWording<string | null>({ fn: 'estimated_impact_line', impact: impact ?? null, unit }),
    () => null,
  );
}

export function greetingText(): string {
  return requireAgentWasm('greetingText', wasmAgentWording<string>({ fn: 'greeting_text' }), () => 'Hello! I am Skedy.');
}

export function editsProposedLine(n: number): string {
  return requireAgentWasm('editsProposedLine', wasmAgentWording<string>({ fn: 'edits_proposed_line', n }), () => `${n} Edits proposed`);
}

export function editsAcceptedLine(n: number): string {
  return requireAgentWasm('editsAcceptedLine', wasmAgentWording<string>({ fn: 'edits_accepted_line', n }), () => `${n} Edits accepted`);
}

export function diagnoseDrivingWording(targetLabel: string, driverLabel: string): string {
  return requireAgentWasm('diagnoseDrivingWording', wasmAgentWording<string>({ fn: 'diagnose_driving_wording', target: targetLabel, driver: driverLabel }));
}

export function compressIntro(targetLabel: string): string {
  return requireAgentWasm('compressIntro', wasmAgentWording<string>({ fn: 'compress_intro', target: targetLabel }));
}

export function compressReduceLine(id: string, before: any, after: any): string {
  return requireAgentWasm('compressReduceLine', wasmAgentWording<string>({ fn: 'compress_reduce_line', id, before, after }));
}

export function codeIdentified(code: string, n: number): string {
  return requireAgentWasm('codeIdentified', wasmAgentWording<string>({ fn: 'code_identified', code, n }));
}

export function bulkFindName(name: string, n: number): string {
  return requireAgentWasm('bulkFindName', wasmAgentWording<string>({ fn: 'bulk_find_name', name, n }));
}

export function bulkIncreasePct(name: string, n: number, pct: number | string): string {
  return requireAgentWasm('bulkIncreasePct', wasmAgentWording<string>({ fn: 'bulk_increase_pct', name, n, pct }));
}

export function reducePctLine(scope: string, pct: number | string): string {
  return requireAgentWasm('reducePctLine', wasmAgentWording<string>({ fn: 'reduce_pct_line', scope, pct }));
}

export function addMultiPrereqWording(beforeName: string, newName: string, afterName: string): string {
  return requireAgentWasm('addMultiPrereqWording', wasmAgentWording<string>({ fn: 'add_multi_prereq_wording', before: beforeName, newName, after: afterName }));
}

export function addMultiZoneWording(name: string, root: string | null | undefined, dur: any, beforeName: string, afterName: string): string {
  return requireAgentWasm('addMultiZoneWording', wasmAgentWording<string>({ fn: 'add_multi_zone_wording', name, root: root ?? null, dur, before: beforeName, after: afterName }));
}
