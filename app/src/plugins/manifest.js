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
export const isConnectorScope = (s) => typeof s === 'string' && CONNECTOR_RE.test(s);
/** @returns {any} */
export const scopeTier = (s) =>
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
export const serverRunOf = (c) => (c && c.kind === 'js' && (c.placements || []).find(p => p && p.at === 'routine.cadence' && p.run === 'server')) || null;
export const CADENCES = ['hourly', 'daily', 'weekly', 'monthly'];

export const isKey = (k) => (typeof k === 'string' ? requireAgentWasm('isKey', wasmPluginIsKey(k), () => false) : false);
export const isSemver = (v) => (typeof v === 'string' ? requireAgentWasm('isSemver', wasmPluginIsSemver(v), () => false) : false);
export function semverCmp(a, b) {
  return requireAgentWasm('semverCmp', wasmPluginSemverCmp(String(a), String(b)), () => 0);
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function pathError(p) {
  if (typeof p !== 'string' || !p) return 'path must be a non-empty string';
  return requireAgentWasm('pathError', wasmPluginPathError(p), () => '') || null;
}

export function filesError(files) {
  if (!isObj(files)) return ['files must be an object of path -> bytes'];
  const e = [], names = Object.getOwnPropertyNames(files);
  if (names.length > MAX_ENTRIES) e.push('the package has more than ' + MAX_ENTRIES + ' files');
  for (const p of names) { const pe = pathError(p); if (pe) e.push(p + ': ' + pe); else if (!(files[p] instanceof Uint8Array)) e.push(p + ': the file must be bytes (Uint8Array)'); }
  return e;
}

function protoKeys(v, at, out) {
  if (Array.isArray(v)) v.forEach((x, i) => protoKeys(x, at + '[' + i + ']', out));
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (BAD_KEYS.has(k)) out.push(at + '.' + k); else protoKeys(v[k], at + '.' + k, out); }
  return out;
}

export function parseManifest(text) {
  const s = typeof text === 'string' ? text : new TextDecoder().decode(text);
  const res = /** @type {{ ok: boolean, manifest?: any, errors: string[] }} */ (
    requireAgentWasm('parseManifest', wasmPluginManifestParse({ text: s }), () => ({ ok: false, errors: ['engine loading'] }))
  );
  if (res.ok && res.manifest) {
    try { return { ok: true, manifest: JSON.parse(s), errors: [] }; } catch { return res; }
  }
  return res;
}

export function validateManifest(m, opts = {}) {
  if (!isObj(m)) return { ok: false, errors: ['the manifest must be a JSON object'] };
  const bad = protoKeys(m, 'manifest', []);
  if (bad.length) return { ok: false, errors: bad.map(p => p + ': the key "' + p.split('.').pop() + '" is not allowed') };
  const app = opts.app || APP_ID;
  let fileSizes = null;
  if (opts.files) {
    fileSizes = {};
    for (const [p, b] of Object.entries(opts.files)) fileSizes[p] = (b && b.length) || 0;
  }
  return /** @type {{ ok: boolean, errors: string[] }} */ (
    requireAgentWasm('validateManifest', wasmPluginManifestValidate({ manifest: m, app, fileSizes }), () => ({ ok: true, errors: [] }))
  );
}
