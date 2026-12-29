import {
  requireAgentWasm,
  wasmPluginIsKey,
  wasmPluginIsSemver,
  wasmPluginManifestParse,
  wasmPluginManifestValidate,
  wasmPluginPathError,
  wasmPluginScopeTier,
  wasmPluginSemverCmp,
} from '../engine/agentWasmBridge.ts';

export const MANIFEST_FILE = 'solvarium-extension.json';
export const APP_ID = 'solvarium';
export const MAX_COMPONENT_BYTES = 2 * 1024 * 1024;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;
export const MAX_ENTRIES = 2000;

export const SCOPES = [
  'project:read', 'schedule:read', 'reports:read', 'ui:dialogs', 'ui:views', 'agent:ask',
  'storage:device', 'storage:user', 'storage:org', 'storage:project',
  'schedule:propose', 'engine:run',
  'schedule:write', 'calendars:write', 'resources:write', 'reports:write',
  'files:export', 'files:import', 'community:compose',
];
const CONNECTOR_RE = /^connectors:[a-z][a-z0-9-]{0,39}$/;
export const isConnectorScope = (s: unknown): boolean => typeof s === 'string' && CONNECTOR_RE.test(s);
/** @returns {any} */
export const scopeTier = (s: unknown): any =>
  (typeof s === 'string' ? (requireAgentWasm('scopeTier', wasmPluginScopeTier(s), () => '') || null) : null);

export const PLACEMENTS = ['ribbon.group', 'main.tab', 'dock.right', 'dock.bottom', 'projectWindow.tile', 'palette', 'gantt.rowMenu', 'gantt.barMenu', 'link.menu',
  'resource.menu', 'wbs.menu', 'inspector.section', 'gantt.column', 'kpi.card', 'dashboard.tile', 'validation.check', 'level.menu', 'file.import', 'file.export',
  'report.export', 'xl.ribbon', 'agent.tool', 'project.opened', 'project.saved', 'cpm.solved', 'plan.levelled', 'progress.updated', 'routine.cadence'];
export const ENGINE_POINTS = ['priority.rule', 'duration.model', 'calendar.pack', 'check.pack', 'risk.model', 'cost.rule', 'field.calc', 'objective', 'import.format', 'export.format'];
export const ASSET_KINDS = ['templates', 'jobs', 'calendars', 'codes', 'wbs', 'fields', 'layouts', 'reports', 'checks', 'risks', 'scripts', 'wiki', 'rates', 'workbooks', 'tour', 'dashboards'];
export const SPIDER_SCRIPT_SCOPES = ['project:read', 'schedule:read', 'schedule:propose', 'schedule:write', 'engine:run', 'reports:read', 'reports:write', 'files:export'];

export const MOD_POINTS = ['homePanel', 'band', 'statusItem', 'slashCommand', 'homeMenuItem'];
export const HOME_TABS = ['file', 'conn', 'skedy', 'view', 'help', 'quick'];
export const BUILTIN_SLASH = ['health', 'critical', 'summary'];
export const serverRunOf = (c: any): any => (c && c.kind === 'js' && (c.placements || []).find((p: any) => p && p.at === 'routine.cadence' && p.run === 'server')) || null;
export const CADENCES = ['hourly', 'daily', 'weekly', 'monthly'];

export const isKey = (k: unknown): boolean => (typeof k === 'string' ? requireAgentWasm('isKey', wasmPluginIsKey(k), () => false) : false);
export const isSemver = (v: unknown): boolean => (typeof v === 'string' ? requireAgentWasm('isSemver', wasmPluginIsSemver(v), () => false) : false);
export function semverCmp(a: unknown, b: unknown): number {
  return requireAgentWasm('semverCmp', wasmPluginSemverCmp(String(a), String(b)), () => 0);
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function pathError(p: unknown): string | null {
  if (typeof p !== 'string' || !p) return 'path must be a non-empty string';
  return requireAgentWasm('pathError', wasmPluginPathError(p), () => '') || null;
}

export function filesError(files: unknown): string[] {
  if (!isObj(files)) return ['files must be an object of path -> bytes'];
  const e: string[] = [], names = Object.getOwnPropertyNames(files);
  if (names.length > MAX_ENTRIES) e.push('the package has more than ' + MAX_ENTRIES + ' files');
  for (const p of names) { const pe = pathError(p); if (pe) e.push(p + ': ' + pe); else if (!(files[p] instanceof Uint8Array)) e.push(p + ': the file must be bytes (Uint8Array)'); }
  return e;
}

function protoKeys(v: unknown, at: string, out: string[]): string[] {
  if (Array.isArray(v)) v.forEach((x, i) => protoKeys(x, at + '[' + i + ']', out));
  else if (v && typeof v === 'object') for (const k of Object.keys(v as Record<string, unknown>)) { if (BAD_KEYS.has(k)) out.push(at + '.' + k); else protoKeys((v as Record<string, unknown>)[k], at + '.' + k, out); }
  return out;
}

export function parseManifest(text: string | Uint8Array | ArrayBufferView): { ok: boolean; manifest?: any; errors: string[] } {
  const s = typeof text === 'string' ? text : new TextDecoder().decode(text);
  const res = requireAgentWasm('parseManifest', wasmPluginManifestParse({ text: s }), () => ({ ok: false, errors: ['engine loading'] })) as { ok: boolean; manifest?: any; errors: string[] };
  if (res.ok && res.manifest) {
    try { return { ok: true, manifest: JSON.parse(s), errors: [] }; } catch { return res; }
  }
  return res;
}

export function validateManifest(m: unknown, opts: { app?: string; files?: Record<string, Uint8Array | { length?: number }> } = {}): { ok: boolean; errors: string[] } {
  if (!isObj(m)) return { ok: false, errors: ['the manifest must be a JSON object'] };
  const bad = protoKeys(m, 'manifest', []);
  if (bad.length) return { ok: false, errors: bad.map(p => p + ': the key "' + p.split('.').pop() + '" is not allowed') };
  const app = opts.app || APP_ID;
  let fileSizes: Record<string, number> | null = null;
  if (opts.files) {
    fileSizes = {};
    for (const [p, b] of Object.entries(opts.files)) fileSizes[p] = (b && b.length) || 0;
  }
  return requireAgentWasm('validateManifest', wasmPluginManifestValidate({ manifest: m, app, fileSizes }), () => ({ ok: true, errors: [] })) as { ok: boolean; errors: string[] };
}
