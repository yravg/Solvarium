import { requireAgentWasm, wasmFindViolations, wasmSanitizeText } from '../../engine/agentWasmBridge.ts';

export interface SanitizeViolation {
  rule: string;
  match: string;
}

export function findViolations(text: unknown): SanitizeViolation[] {
  return requireAgentWasm(
    'findViolations',
    wasmFindViolations<SanitizeViolation[]>(String(text || '')),
    () => [],
  );
}

export function sanitize(text: unknown): string {
  const s = String(text || '');
  return requireAgentWasm('sanitize', wasmSanitizeText<string>(s), () => s);
}
