// Sanitiser for agent knowledge packs. Pure, shared by scripts/build-agent-knowledge.mjs and the test.
// Deny list: tokens / keys, e-mail addresses, absolute user or drive paths, UNC shares, the Windows
// username. A pack that matches any rule must not be committed.

import { wasmFindViolations, wasmSanitizeText } from '../../engine/agentWasmBridge.ts';

export interface DenyRule {
  id: string;
  re: RegExp;
}

export interface SanitizeViolation {
  rule: string;
  match: string;
}

export const DENY: DenyRule[] = [
  { id: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { id: 'token-prefix', re: /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{16,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{20,}|\bAKIA[0-9A-Z]{12,}|\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/g },
  { id: 'bearer', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi },
  { id: 'long-secret', re: /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{40,}\b/g },
  { id: 'hex-secret', re: /\b[a-f0-9]{32,}\b/gi },
  { id: 'secret-assign', re: /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}/gi },
  { id: 'drive-path', re: /\b[A-Za-z]:[\\/](?:Users|Documents and Settings|dev|devSchedule|devReference|Program Files)[^\s)\]"']*/gi },
  { id: 'user-path', re: /(?:\/Users\/|\/home\/)[A-Za-z0-9._ -]+/g },
  { id: 'unc-path', re: /\\\\[A-Za-z0-9._-]+\\[^\s]+/g },
  { id: 'username', re: /Enrico|Marlon/gi },
];

/** [{ rule, match }] for every deny-list hit in text. */
export function findViolations(text: unknown): SanitizeViolation[] {
  const w = wasmFindViolations<SanitizeViolation[]>(String(text || ''));
  if (Array.isArray(w)) return w;
  const out: SanitizeViolation[] = [];
  for (const d of DENY) for (const m of String(text || '').matchAll(d.re)) out.push({ rule: d.id, match: m[0].slice(0, 60) });
  return out;
}

/** Replace every hit with a marker (for raw profile extracts); distilled packs must come out with zero violations. */
export function sanitize(text: unknown): string {
  const w = wasmSanitizeText<string>(String(text || ''));
  if (typeof w === 'string') return w;
  let s = String(text || '');
  for (const d of DENY) s = s.replace(d.re, '[removed]');
  return s;
}
