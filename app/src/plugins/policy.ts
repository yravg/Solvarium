import { requireAgentWasm, wasmPluginPolicyEval } from '../engine/agentWasmBridge.ts';

export type PolicyAllowMode = 'all' | 'verified' | 'company';
export type PolicyTier = 'T0' | 'T1' | 'T2' | 'T3';

export interface ExtensionPolicy {
  devTools: boolean;
  agents: boolean;
  versionsOnly: boolean;
  approval: boolean;
  publicStore: boolean;
  engineRules: boolean;
  allow: PolicyAllowMode;
  blockT3: boolean;
  scopeCeiling: PolicyTier;
  pins: Record<string, string>;
  disabled: string[];
}

export interface PolicyRefusal {
  code: string;
  message: string;
}

export interface KillListEntry {
  key: string;
  version?: string;
  reason?: string;
}

export const ALLOW: PolicyAllowMode[] = ['all', 'verified', 'company'];
export const DEFAULT_POLICY: Readonly<ExtensionPolicy> = Object.freeze({
  devTools: true, agents: true, versionsOnly: false, approval: false, publicStore: true, engineRules: true,
  allow: 'all', blockT3: false, scopeCeiling: 'T3', pins: {}, disabled: [],
});
export const OPEN_LICENCES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'MPL-2.0', 'EPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'GPL-2.0', 'GPL-3.0', 'AGPL-3.0',
  'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'Unlicense'];

interface PolicyEvalOut {
  normalized: ExtensionPolicy;
  refusal: PolicyRefusal | null;
  effective: Record<string, any>;
  allows: { ok: boolean; code?: string; request?: boolean };
  trust: { company: boolean; verified: boolean };
  licencePermitsFork: boolean;
  killedBy: KillListEntry | null;
}

function evalPolicy(op: string, payload: Record<string, unknown>, fallback: () => Partial<PolicyEvalOut>): PolicyEvalOut {
  return requireAgentWasm(
    op,
    wasmPluginPolicyEval<PolicyEvalOut>(payload),
    () => ({
      normalized: { ...DEFAULT_POLICY, pins: {}, disabled: [] },
      refusal: null,
      effective: {},
      allows: { ok: true },
      trust: { company: false, verified: false },
      licencePermitsFork: false,
      killedBy: null,
      ...fallback(),
    }),
  );
}

export function normalizePolicy(p: unknown): ExtensionPolicy {
  return evalPolicy('normalizePolicy', { policy: p ?? {} }, () => ({})).normalized;
}

export const killedBy = (killList: KillListEntry[] | null | undefined, key: string, version?: string): KillListEntry | null =>
  evalPolicy('killedBy', { killList: killList || [], manifest: { key, ...(version != null ? { version } : {}) } }, () => ({ killedBy: null })).killedBy;

export function refusal(
  manifest: Record<string, any> | null | undefined,
  policy: unknown,
  { company = false, verified = false, killList = [] }: { company?: boolean; verified?: boolean; killList?: KillListEntry[] } = {},
): PolicyRefusal | null {
  return evalPolicy('refusal', { manifest: manifest || {}, policy: policy ?? {}, company, verified, killList }, () => ({ refusal: null })).refusal;
}

export const trustOf = (r: any): { company: boolean; verified: boolean } =>
  evalPolicy('trustOf', { record: r ?? {} }, () => ({ trust: { company: false, verified: false } })).trust;

export function effectiveManifest<T extends Record<string, any>>(manifest: T, policy: unknown): T {
  return evalPolicy('effectiveManifest', { manifest: manifest || {}, policy: policy ?? {} }, () => ({ effective: manifest || {} })).effective as T;
}

export function allows(
  policy: unknown,
  what: string,
  { role = 'admin' }: { role?: string } = {},
): { ok: boolean; code?: string; request?: boolean } {
  return evalPolicy('allows', { policy: policy ?? {}, what, role }, () => ({ allows: { ok: true } })).allows;
}

export const licencePermitsFork = (l: unknown): boolean =>
  evalPolicy('licencePermitsFork', { licence: typeof l === 'string' ? l : null }, () => ({ licencePermitsFork: false })).licencePermitsFork;
