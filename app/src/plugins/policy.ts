// PLG-040 / PLG-041: the extension policy of an organisation (F172, PRD 6.13) and the fork licence rule (PRD 10.6). Pure: the server
// (server/extensions.mjs) and the app (plugins/boot.js, the F172 window) import the same rules, so a switch means the same on both sides.
//
//   DEFAULT_POLICY / normalizePolicy(p)       every switch with its default (the default keeps today's behaviour: everything allowed)
//   refusal(manifest, policy, { company, verified, killList })  -> null | { code, message }   why this version may not be deployed, installed or started
//   trustOf(record)                           -> { company, verified } of a local registry record (record.origin, written by the install)
//   effectiveManifest(manifest, policy)       the manifest as the app runs it: engine rules off -> no engine entries; agents off -> no agent tools
//   allows(policy, what, { role })            -> { ok, code?, request? }   a surface switch: devtools | workingCopy | install | publicStore | agents
//   killedBy(killList, key, version)          -> the kill-list row that stops this version, or null
//   licencePermitsFork(licence)               -> boolean   an open licence (SPDX id) or "fork-allowed" lets an imported package be forked and republished
import { scopeTier, isKey, isSemver } from './manifest.js';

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
const TIER_RANK: Record<string, number> = { T0: 0, T1: 1, T2: 2, T3: 3 };
export const DEFAULT_POLICY: Readonly<ExtensionPolicy> = Object.freeze({
  devTools: true, agents: true, versionsOnly: false, approval: false, publicStore: true, engineRules: true,
  allow: 'all', blockT3: false, scopeCeiling: 'T3', pins: {}, disabled: [],
});
const BOOL: Array<'devTools' | 'agents' | 'versionsOnly' | 'approval' | 'publicStore' | 'engineRules' | 'blockT3'> = ['devTools', 'agents', 'versionsOnly', 'approval', 'publicStore', 'engineRules', 'blockT3'];

/** any input -> a full policy: unknown keys dropped, every value of its type (a bad value takes the default) */
export function normalizePolicy(p: unknown): ExtensionPolicy {
  const s: Record<string, any> = p && typeof p === 'object' ? (p as Record<string, any>) : {}, out: ExtensionPolicy = { ...DEFAULT_POLICY, pins: {}, disabled: [] };
  for (const k of BOOL) if (typeof s[k] === 'boolean') out[k] = s[k];
  if (ALLOW.includes(s.allow)) out.allow = s.allow;
  if (s.scopeCeiling in TIER_RANK) out.scopeCeiling = s.scopeCeiling;
  if (s.pins && typeof s.pins === 'object') for (const [k, v] of Object.entries(s.pins)) if (isKey(k) && isSemver(String(v))) out.pins[k] = String(v);
  if (Array.isArray(s.disabled)) out.disabled = [...new Set(s.disabled.filter((k) => isKey(String(k))).map(String))].sort();
  return out;
}

export const killedBy = (killList: KillListEntry[] | null | undefined, key: string, version?: string): KillListEntry | null =>
  (killList || []).find((k) => k && k.key === key && (!k.version || k.version === version)) || null;

const tierOfScopes = (scopes: string[] | null | undefined): number => (scopes || []).reduce((t, s) => Math.max(t, TIER_RANK[scopeTier(s)] ?? 0), 0);

/** company: the package is the organisation's own (made in its store, not imported from someone else). verified: a verified author by a record
 *  the uploader cannot write (store review, vendor list), never manifest.author.verified, which the uploader writes. */
export function refusal(manifest: Record<string, any> | null | undefined, policy: unknown, { company = false, verified = false, killList = [] }: { company?: boolean; verified?: boolean; killList?: KillListEntry[] } = {}): PolicyRefusal | null {
  const m = manifest || {}, p = normalizePolicy(policy), key = m.key, name = m.name || key;
  const k = killedBy(killList, key, m.version);
  if (k) return { code: 'killed', message: name + ' ' + (k.version || '') + ' is on the kill list' + (k.reason ? ': ' + k.reason : '') + '.' };
  if (p.disabled.includes(key)) return { code: 'disabled', message: name + ' is switched off by your administrator.' };
  if (p.pins[key] && p.pins[key] !== m.version) return { code: 'pinned', message: name + ' is pinned to version ' + p.pins[key] + '.' };
  if (p.allow === 'company' && !company) return { code: 'company_only', message: 'Only your company\'s own extensions are allowed; ' + name + ' comes from elsewhere.' };
  if (p.allow === 'verified' && !company && verified !== true) return { code: 'verified_only', message: 'Only verified authors and your company\'s own extensions are allowed; ' + name + ' is not verified.' };
  const tier = tierOfScopes(m.scopes);
  if (p.blockT3 && tier >= 3) return { code: 'blocked_t3', message: name + ' asks for permissions that leave the app (files, community); your administrator blocks them.' };
  if (tier > TIER_RANK[p.scopeCeiling]) return { code: 'scope_ceiling', message: name + ' asks for more than your administrator allows (up to ' + p.scopeCeiling + ').' };
  return null;
}

// record.origin = { org, company, verified } comes from the org store's answer at install (F171 client); a file install has none, so it is neither
export const trustOf = (r: any): { company: boolean; verified: boolean } => ({ company: !!(r && r.origin && r.origin.company), verified: !!(r && r.origin && r.origin.verified) });

export function effectiveManifest<T extends Record<string, any>>(manifest: T, policy: unknown): T {
  const p = normalizePolicy(policy);
  if (p.engineRules && p.agents) return manifest;
  return { ...manifest, ...(!p.engineRules ? { engine: [] } : null), ...(!p.agents ? { agentTools: [] } : null) };
}

export function allows(policy: unknown, what: string, { role = 'admin' }: { role?: string } = {}): { ok: boolean; code?: string; request?: boolean } {
  const p = normalizePolicy(policy);
  if (what === 'devtools') return p.devTools ? { ok: true } : { ok: false, code: 'devtools_off' };
  if (what === 'workingCopy') return !p.versionsOnly ? { ok: true } : { ok: false, code: 'versions_only' };
  if (what === 'install') return !p.approval || role === 'admin' ? { ok: true } : { ok: false, code: 'approval', request: true };
  if (what === 'publicStore') return p.publicStore ? { ok: true } : { ok: false, code: 'public_store_off' };
  if (what === 'agents') return p.agents ? { ok: true } : { ok: false, code: 'agents_off' };
  return { ok: false, code: 'unknown' };
}

export const OPEN_LICENCES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'MPL-2.0', 'EPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'GPL-2.0', 'GPL-3.0', 'AGPL-3.0',
  'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'Unlicense'];
export const licencePermitsFork = (l: unknown): boolean => {
  const s = typeof l === 'string' ? l.trim() : '';
  return /^fork-allowed$/i.test(s) || OPEN_LICENCES.includes(s.replace(/(-only|-or-later|\+)$/, ''));
};
