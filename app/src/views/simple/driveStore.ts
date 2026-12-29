import { orgRequest } from '../../workspace/logic/collab.ts';
import { bestEffort } from '../../util/safe.js';
import { BUILTIN_DRIVE_PLAYBOOKS } from './driveCatalog.ts';
import { WORKFLOW_BLUEPRINTS } from './plannerWorkflows.ts';
import type {
  DriveItem,
  DriveItemKind,
  DriveItemSource,
  DriveStoreSnapshot,
  OrgSharedPlaybook,
  TemplateParamDef,
  TemplateParamType,
  WorkspaceMacro,
} from './driveTypes.ts';
import type { StorageLike } from './workflowStore.ts';

const PLAYBOOK_KEY_PREFIX = 'solv.drivePlaybooks.v1:';
const MACRO_KEY_PREFIX = 'solv.driveMacros.v1:';
const PLAYBOOK_RECORD_PREFIX = 'playbook.';
const MACRO_RECORD_ID = 'macros.workspace';
const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

export interface DrivePersistOptions {
  scope: string;
  org?: string | number | null;
  local?: StorageLike | null;
  fetchImpl?: typeof globalThis.fetch;
}

export interface RemotePlaybookEntry {
  id: string;
  name?: string;
  description?: string;
  kind?: string;
  source?: string;
  useWhen?: string;
  request?: string;
  body?: string;
  command?: string;
}

export interface CustomSkillEntry {
  id: string;
  name: string;
  description?: string;
  body?: string;
  updatedAt?: string;
}

function getLocal(custom?: StorageLike | null): StorageLike | null {
  if (custom !== undefined) return custom;
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch (err) {
    bestEffort('drive localStorage access')(err);
    return null;
  }
}

export function slugPlaybookId(name: string): string {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'runbook-' + Date.now().toString(36);
}

export function playbookRecordId(id: string): string {
  const clean = String(id || '').replace(/^playbook\./, '').replace(/[^\w.-]+/g, '-').slice(0, 56);
  return PLAYBOOK_RECORD_PREFIX + (clean || 'custom');
}

export function inferParamType(name: string): TemplateParamType {
  const low = String(name || '').toLowerCase();
  if (/(^|_)(days|slip|weeks|hours|count|limit|max|min|threshold|pct|percent|budget|cost|dur|duration)(_|$)/.test(low)) {
    return 'number';
  }
  if (/(^|_)(date|cutoff|deadline|start|finish|due)(_|$)/.test(low)) {
    return 'date';
  }
  return 'text';
}

export function humanizeParamName(name: string): string {
  return String(name || '')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function extractTemplateParams(
  template: string,
  declared: TemplateParamDef[] = [],
): TemplateParamDef[] {
  const byName = new Map<string, TemplateParamDef>();
  for (const p of declared) {
    if (p && p.name) {
      byName.set(p.name, {
        name: p.name,
        label: p.label || humanizeParamName(p.name),
        type: p.type || inferParamType(p.name),
        defaultValue: p.defaultValue ?? '',
        placeholder: p.placeholder || '',
        options: Array.isArray(p.options) ? [...p.options] : undefined,
        required: Boolean(p.required),
      });
    }
  }
  const src = String(template || '');
  const seenInText = new Set<string>();
  for (const match of src.matchAll(TOKEN_RE)) {
    const key = match[1];
    if (!key || seenInText.has(key)) continue;
    seenInText.add(key);
    if (!byName.has(key)) {
      byName.set(key, {
        name: key,
        label: humanizeParamName(key),
        type: inferParamType(key),
        defaultValue: '',
        placeholder: `Enter ${humanizeParamName(key).toLowerCase()}`,
        required: true,
      });
    }
  }
  return [...byName.values()];
}

export function buildInitialParamValues(
  params: TemplateParamDef[],
  macros: WorkspaceMacro[] = [],
): Record<string, string> {
  const macroMap = new Map<string, string>();
  for (const m of macros) {
    if (m && m.key) macroMap.set(m.key.toLowerCase(), m.value);
  }
  const values: Record<string, string> = {};
  for (const p of params) {
    const macroVal = macroMap.get(p.name.toLowerCase());
    if (macroVal !== undefined && macroVal !== '') {
      values[p.name] = macroVal;
    } else if (p.defaultValue != null && p.defaultValue !== '') {
      values[p.name] = String(p.defaultValue);
    } else if (p.type === 'select' && p.options && p.options.length) {
      values[p.name] = p.options[0];
    } else {
      values[p.name] = '';
    }
  }
  return values;
}

export function renderTemplateWithValues(
  template: string,
  values: Record<string, string>,
  macros: WorkspaceMacro[] = [],
): string {
  const macroMap = new Map<string, string>();
  for (const m of macros) {
    if (m && m.key) macroMap.set(m.key.toLowerCase(), m.value);
  }
  return String(template || '').replace(TOKEN_RE, (_raw, name: string) => {
    const direct = values[name];
    if (direct !== undefined && String(direct).trim() !== '') return String(direct).trim();
    const fromMacro = macroMap.get(name.toLowerCase());
    if (fromMacro !== undefined && String(fromMacro).trim() !== '') return String(fromMacro).trim();
    return `{{${name}}}`;
  });
}

export function findMissingRequiredParams(
  params: TemplateParamDef[],
  values: Record<string, string>,
): string[] {
  return params
    .filter((p) => p.required && !String(values[p.name] ?? '').trim())
    .map((p) => p.name);
}

function sanitizeParamDef(raw: unknown): TemplateParamDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().replace(/[^\w.-]+/g, '_') : '';
  if (!name) return null;
  const t = o.type;
  const type: TemplateParamType =
    t === 'number' || t === 'date' || t === 'select' || t === 'text' ? t : inferParamType(name);
  return {
    name,
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : humanizeParamName(name),
    type,
    defaultValue: typeof o.defaultValue === 'string' ? o.defaultValue : '',
    placeholder: typeof o.placeholder === 'string' ? o.placeholder : '',
    options: Array.isArray(o.options)
      ? o.options.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      : undefined,
    required: Boolean(o.required),
  };
}

export function sanitizeOrgPlaybook(raw: unknown): OrgSharedPlaybook | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (!name) return null;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : slugPlaybookId(name);
  const template = typeof o.template === 'string'
    ? o.template
    : typeof o.request === 'string'
      ? o.request
      : typeof o.body === 'string'
        ? o.body
        : '';
  const declared = Array.isArray(o.params)
    ? o.params.map(sanitizeParamDef).filter((x): x is TemplateParamDef => x !== null)
    : [];
  return {
    id,
    name,
    description: typeof o.description === 'string' ? o.description.trim() : '',
    kind: o.kind === 'Workflow' ? 'Workflow' : 'Check',
    useWhen: typeof o.useWhen === 'string' ? o.useWhen.trim() : '',
    template,
    params: extractTemplateParams(template, declared),
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : '',
    updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy : undefined,
  };
}

export function sanitizeMacros(raw: unknown): WorkspaceMacro[] {
  if (Array.isArray(raw)) {
    const byKey = new Map<string, WorkspaceMacro>();
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const key = typeof o.key === 'string' ? o.key.trim().replace(/[^\w.-]+/g, '_') : '';
      if (!key) continue;
      byKey.set(key.toLowerCase(), {
        key,
        value: typeof o.value === 'string' ? o.value : String(o.value ?? ''),
        description: typeof o.description === 'string' ? o.description : '',
        updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : '',
      });
    }
    return [...byKey.values()];
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.macros)) return sanitizeMacros(obj.macros);
    return Object.entries(obj)
      .filter(([k]) => k && !k.startsWith('_'))
      .map(([k, v]) => ({ key: k, value: String(v ?? ''), description: '' }));
  }
  return [];
}

export function loadLocalOrgPlaybooks(scope: string, local?: StorageLike | null): OrgSharedPlaybook[] {
  const ls = getLocal(local);
  if (!ls) return [];
  try {
    const raw = ls.getItem(PLAYBOOK_KEY_PREFIX + (scope || 'default'));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeOrgPlaybook).filter((x): x is OrgSharedPlaybook => x !== null);
  } catch (err) {
    bestEffort('drive local playbooks read')(err);
    return [];
  }
}

export function saveLocalOrgPlaybooks(
  scope: string,
  list: OrgSharedPlaybook[],
  local?: StorageLike | null,
): OrgSharedPlaybook[] {
  const clean = list.map(sanitizeOrgPlaybook).filter((x): x is OrgSharedPlaybook => x !== null);
  const ls = getLocal(local);
  if (ls) {
    try {
      ls.setItem(PLAYBOOK_KEY_PREFIX + (scope || 'default'), JSON.stringify(clean));
    } catch (err) {
      bestEffort('drive local playbooks write')(err);
    }
  }
  return clean;
}

export function loadLocalMacros(scope: string, local?: StorageLike | null): WorkspaceMacro[] {
  const ls = getLocal(local);
  if (!ls) return [];
  try {
    const raw = ls.getItem(MACRO_KEY_PREFIX + (scope || 'default'));
    if (!raw) return [];
    return sanitizeMacros(JSON.parse(raw));
  } catch (err) {
    bestEffort('drive local macros read')(err);
    return [];
  }
}

export function saveLocalMacros(
  scope: string,
  macros: WorkspaceMacro[],
  local?: StorageLike | null,
): WorkspaceMacro[] {
  const clean = sanitizeMacros(macros);
  const ls = getLocal(local);
  if (ls) {
    try {
      ls.setItem(MACRO_KEY_PREFIX + (scope || 'default'), JSON.stringify(clean));
    } catch (err) {
      bestEffort('drive local macros write')(err);
    }
  }
  return clean;
}

function mergeOrgPlaybooks(local: OrgSharedPlaybook[], remote: OrgSharedPlaybook[]): OrgSharedPlaybook[] {
  const map = new Map<string, OrgSharedPlaybook>();
  for (const p of local) map.set(p.id, p);
  for (const r of remote) {
    const prev = map.get(r.id);
    if (!prev || String(r.updatedAt || '') >= String(prev.updatedAt || '')) {
      map.set(r.id, r);
    }
  }
  return [...map.values()].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

export async function loadDriveOrgData(opts: DrivePersistOptions): Promise<DriveStoreSnapshot> {
  const localPlaybooks = loadLocalOrgPlaybooks(opts.scope, opts.local);
  const localMacros = loadLocalMacros(opts.scope, opts.local);
  if (opts.org == null || opts.org === '') {
    return { orgPlaybooks: localPlaybooks, macros: localMacros, sync: 'local' };
  }
  const req = orgRequest(opts.fetchImpl || globalThis.fetch);
  const base = '/api/orgs/' + encodeURIComponent(String(opts.org)) + '/records/setting';
  try {
    const [listRes, macroRes] = await Promise.all([
      req('GET', base, null),
      req('GET', `${base}/${encodeURIComponent(MACRO_RECORD_ID)}?optional=1`, null),
    ]);
    if (listRes.status !== 200 && macroRes.status !== 200) {
      return { orgPlaybooks: localPlaybooks, macros: localMacros, sync: 'offline' };
    }
    const rows = Array.isArray(listRes.body)
      ? listRes.body
      : listRes.body && Array.isArray((listRes.body as Record<string, unknown>).records)
        ? ((listRes.body as Record<string, unknown>).records as unknown[])
        : [];
    const remotePlaybooks: OrgSharedPlaybook[] = [];
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const rec = r as Record<string, unknown>;
      if (typeof rec.id !== 'string' || !rec.id.startsWith(PLAYBOOK_RECORD_PREFIX)) continue;
      const rawData = typeof rec.data === 'string' ? JSON.parse(rec.data) : rec.data;
      const pb = sanitizeOrgPlaybook({
        ...(rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : {}),
        id: rec.id.slice(PLAYBOOK_RECORD_PREFIX.length),
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
      });
      if (pb) remotePlaybooks.push(pb);
    }
    const mergedPlaybooks = mergeOrgPlaybooks(localPlaybooks, remotePlaybooks);
    saveLocalOrgPlaybooks(opts.scope, mergedPlaybooks, opts.local);

    let mergedMacros = localMacros;
    if (macroRes.status === 200 && macroRes.body && !(macroRes.body as Record<string, unknown>).missing) {
      const mData = (macroRes.body as Record<string, unknown>).data;
      const parsed = typeof mData === 'string' ? JSON.parse(mData) : mData;
      const remoteMacros = sanitizeMacros(parsed);
      if (remoteMacros.length > 0 || localMacros.length === 0) {
        mergedMacros = remoteMacros;
        saveLocalMacros(opts.scope, mergedMacros, opts.local);
      }
    }
    return { orgPlaybooks: mergedPlaybooks, macros: mergedMacros, sync: 'synced' };
  } catch (err) {
    bestEffort('drive org load')(err);
    return { orgPlaybooks: localPlaybooks, macros: localMacros, sync: 'offline' };
  }
}

export async function saveOrgSharedPlaybook(
  draft: Omit<OrgSharedPlaybook, 'updatedAt'> & { updatedAt?: string },
  opts: DrivePersistOptions,
): Promise<{ playbook: OrgSharedPlaybook; list: OrgSharedPlaybook[]; sync: DriveStoreSnapshot['sync'] }> {
  const stamped = sanitizeOrgPlaybook({
    ...draft,
    id: draft.id || slugPlaybookId(draft.name),
    updatedAt: new Date().toISOString(),
  });
  if (!stamped) {
    throw new Error('Playbook name is required.');
  }
  const existing = loadLocalOrgPlaybooks(opts.scope, opts.local);
  const nextList = [stamped, ...existing.filter((p) => p.id !== stamped.id)];
  saveLocalOrgPlaybooks(opts.scope, nextList, opts.local);

  if (opts.org == null || opts.org === '') {
    return { playbook: stamped, list: nextList, sync: 'local' };
  }
  try {
    const req = orgRequest(opts.fetchImpl || globalThis.fetch);
    const recId = playbookRecordId(stamped.id);
    const res = await req(
      'PUT',
      `/api/orgs/${encodeURIComponent(String(opts.org))}/records/setting/${encodeURIComponent(recId)}`,
      { data: stamped },
    );
    return {
      playbook: stamped,
      list: nextList,
      sync: res.status === 200 ? 'synced' : 'offline',
    };
  } catch (err) {
    bestEffort('drive org playbook save')(err);
    return { playbook: stamped, list: nextList, sync: 'offline' };
  }
}

export async function deleteOrgSharedPlaybook(
  id: string,
  opts: DrivePersistOptions,
): Promise<{ list: OrgSharedPlaybook[]; sync: DriveStoreSnapshot['sync'] }> {
  const existing = loadLocalOrgPlaybooks(opts.scope, opts.local);
  const nextList = existing.filter((p) => p.id !== id);
  saveLocalOrgPlaybooks(opts.scope, nextList, opts.local);
  if (opts.org == null || opts.org === '') {
    return { list: nextList, sync: 'local' };
  }
  try {
    const req = orgRequest(opts.fetchImpl || globalThis.fetch);
    const recId = playbookRecordId(id);
    const res = await req(
      'DELETE',
      `/api/orgs/${encodeURIComponent(String(opts.org))}/records/setting/${encodeURIComponent(recId)}`,
      null,
    );
    return {
      list: nextList,
      sync: res.status === 200 || res.status === 404 ? 'synced' : 'offline',
    };
  } catch (err) {
    bestEffort('drive org playbook delete')(err);
    return { list: nextList, sync: 'offline' };
  }
}

export async function persistWorkspaceMacros(
  macros: WorkspaceMacro[],
  opts: DrivePersistOptions,
): Promise<{ macros: WorkspaceMacro[]; sync: DriveStoreSnapshot['sync'] }> {
  const clean = saveLocalMacros(opts.scope, macros, opts.local);
  if (opts.org == null || opts.org === '') {
    return { macros: clean, sync: 'local' };
  }
  try {
    const req = orgRequest(opts.fetchImpl || globalThis.fetch);
    const res = await req(
      'PUT',
      `/api/orgs/${encodeURIComponent(String(opts.org))}/records/setting/${encodeURIComponent(MACRO_RECORD_ID)}`,
      { data: { macros: clean, updatedAt: new Date().toISOString() } },
    );
    return { macros: clean, sync: res.status === 200 ? 'synced' : 'offline' };
  } catch (err) {
    bestEffort('drive org macros save')(err);
    return { macros: clean, sync: 'offline' };
  }
}

export function buildUnifiedDriveItems(args: {
  remotePlaybooks?: RemotePlaybookEntry[];
  customSkills?: CustomSkillEntry[];
  orgPlaybooks?: OrgSharedPlaybook[];
  blueprints?: Array<{ id: string; label: string; version?: string; stages?: Array<{ label: string; desc?: string }> }>;
}): DriveItem[] {
  const items: DriveItem[] = [];
  const builtinById = new Map(BUILTIN_DRIVE_PLAYBOOKS.map((p) => [p.playbookId || p.id, p]));
  const seenBuiltin = new Set<string>();

  if (Array.isArray(args.remotePlaybooks) && args.remotePlaybooks.length > 0) {
    for (const rp of args.remotePlaybooks) {
      if (!rp || !rp.id) continue;
      const base = builtinById.get(rp.id);
      seenBuiltin.add(rp.id);
      const template = String(rp.request || rp.body || base?.template || rp.name || '');
      const params = extractTemplateParams(template, base?.params || []);
      items.push({
        id: 'builtin:' + rp.id,
        playbookId: rp.id,
        name: String(rp.name || base?.name || rp.id),
        description: String(rp.description || base?.description || ''),
        kind: rp.kind === 'Workflow' ? 'Workflow' : 'Check',
        source: rp.source === 'User' ? 'skill' : 'builtin',
        sourceLabel: rp.source === 'User' ? 'Custom (.md)' : rp.source === 'Customized' ? 'Customized (F206)' : 'Built-in (F206)',
        command: rp.command || '/' + rp.id,
        useWhen: rp.useWhen || base?.useWhen || '',
        template,
        params,
        readonly: true,
      });
    }
  }
  for (const b of BUILTIN_DRIVE_PLAYBOOKS) {
    const key = b.playbookId || b.id;
    if (!seenBuiltin.has(key)) {
      items.push({ ...b, params: extractTemplateParams(b.template, b.params) });
    }
  }

  for (const sk of Array.isArray(args.customSkills) ? args.customSkills : []) {
    if (!sk || !sk.id) continue;
    const template = String(sk.body || sk.description || sk.name);
    items.push({
      id: 'skill:' + sk.id,
      name: sk.name,
      description: sk.description || 'Custom skill from /api/skills',
      kind: 'Skill',
      source: 'skill',
      sourceLabel: 'Custom Skill',
      command: '/' + sk.id,
      template,
      params: extractTemplateParams(template),
      updatedAt: sk.updatedAt,
      readonly: true,
    });
  }

  for (const op of Array.isArray(args.orgPlaybooks) ? args.orgPlaybooks : []) {
    items.push({
      id: 'org:' + op.id,
      playbookId: op.id,
      name: op.name,
      description: op.description || 'Org-shared parameterized runbook',
      kind: op.kind,
      source: 'org',
      sourceLabel: 'Org-shared',
      command: '/' + op.id,
      useWhen: op.useWhen,
      template: op.template,
      params: extractTemplateParams(op.template, op.params),
      updatedAt: op.updatedAt,
      updatedBy: op.updatedBy,
      readonly: false,
    });
  }

  const bpList = Array.isArray(args.blueprints) && args.blueprints.length > 0 ? args.blueprints : WORKFLOW_BLUEPRINTS;
  for (const bp of bpList) {
    const stageCount = Array.isArray(bp.stages) ? bp.stages.length : 0;
    const template = `Run blueprint ${bp.label} for {{contractor}} targeting {{milestone}} (alert if slip > {{slip_days}} days).`;
    items.push({
      id: 'blueprint:' + bp.id,
      blueprintId: bp.id,
      name: bp.label,
      description: `Executable ${stageCount}-stage workflow blueprint (v${bp.version || '1.0.0'})`,
      kind: 'Blueprint',
      source: 'blueprint',
      sourceLabel: 'Blueprint',
      command: '@workflow/' + bp.id,
      template,
      params: [
        { name: 'milestone', label: 'Focus milestone', type: 'text', defaultValue: 'Project Finish' },
        { name: 'slip_days', label: 'Slip threshold (days)', type: 'number', defaultValue: '5' },
        { name: 'contractor', label: 'Package / contractor', type: 'text', defaultValue: 'All packages' },
      ],
      readonly: true,
    });
  }

  return items;
}

export function filterDriveItems(
  items: DriveItem[],
  opts: { query?: string; source?: DriveItemSource | 'all'; kind?: DriveItemKind | 'all' },
): DriveItem[] {
  const q = String(opts.query || '').trim().toLowerCase();
  return items.filter((item) => {
    if (opts.source && opts.source !== 'all' && item.source !== opts.source) return false;
    if (opts.kind && opts.kind !== 'all' && item.kind !== opts.kind) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      String(item.command || '').toLowerCase().includes(q) ||
      item.template.toLowerCase().includes(q) ||
      item.params.some((p) => p.name.toLowerCase().includes(q) || p.label.toLowerCase().includes(q))
    );
  });
}
