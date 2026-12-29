export type ActivityCodeScope = 'global' | 'eps' | 'project';

export interface ActivityCodeTypeDef {
  id: string;
  name: string;
  scope: ActivityCodeScope;
  values: string[];
  desc: Record<string, string>;
}

export interface F16ExtensionShape {
  v?: number;
  source?: string;
  userFields?: unknown[];
  values?: Record<string, Record<string, unknown>>;
  codeTypes?: Array<{
    id?: string;
    name: string;
    scope?: string;
    values?: string[];
    desc?: Record<string, string>;
  }>;
  codes?: Record<string, Record<string, string>>;
  counts?: Record<string, number>;
  [key: string]: unknown;
}

export interface ActivityLike {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  pct?: number;
  pctComplete?: number;
  percentComplete?: number;
  status?: string;
  actualFinish?: number | string | null;
  responsible?: string;
  contractor?: string;
  manager?: string;
  owner?: string;
  codes?: unknown;
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface ProjectWithCodes {
  activities?: ActivityLike[];
  resources?: Array<{ id: string; name?: string }>;
  dataDate?: number;
  ext?: Record<string, unknown> & { F16?: F16ExtensionShape };
  [key: string]: unknown;
}

export type QuickFilterPreset =
  | 'all'
  | 'critical'
  | 'near-critical'
  | 'lookahead-3w'
  | 'incomplete';

export interface ActivityFilterCriteria {
  preset: QuickFilterPreset;
  nearCriticalDays: number;
  wbsPrefix: string;
  codeType: string;
  codeValue: string;
  responsible: string;
}

export const DEFAULT_ACTIVITY_FILTER: ActivityFilterCriteria = {
  preset: 'all',
  nearCriticalDays: 10,
  wbsPrefix: '',
  codeType: '',
  codeValue: '',
  responsible: '',
};

function readF16(project: ProjectWithCodes | null | undefined): F16ExtensionShape {
  const raw = project?.ext?.F16;
  return raw && typeof raw === 'object' ? raw : {};
}

function withF16<T extends ProjectWithCodes>(project: T, nextF16: F16ExtensionShape): T {
  const codes = nextF16.codes || {};
  let activityCodes = 0;
  for (const map of Object.values(codes)) {
    activityCodes += Object.values(map || {}).filter((v) => String(v || '').trim() !== '').length;
  }
  const counts = { ...(nextF16.counts || {}), activityCodes };
  return {
    ...project,
    ext: {
      ...(project.ext || {}),
      F16: {
        v: 1,
        ...nextF16,
        counts,
      },
    },
  };
}

export function listCodeTypes(project: ProjectWithCodes | null | undefined): ActivityCodeTypeDef[] {
  const f16 = readF16(project);
  const byName = new Map<string, ActivityCodeTypeDef>();

  for (const t of f16.codeTypes || []) {
    if (!t || !String(t.name || '').trim()) continue;
    const name = String(t.name).trim();
    const scope: ActivityCodeScope =
      t.scope === 'eps' || t.scope === 'project' ? t.scope : 'global';
    byName.set(name, {
      id: String(t.id || name),
      name,
      scope,
      values: [...new Set((t.values || []).map((v) => String(v).trim()).filter(Boolean))],
      desc: { ...(t.desc || {}) },
    });
  }

  for (const map of Object.values(f16.codes || {})) {
    for (const [typeName, val] of Object.entries(map || {})) {
      const tn = String(typeName || '').trim();
      const vv = String(val || '').trim();
      if (!tn) continue;
      let hit = byName.get(tn);
      if (!hit) {
        hit = { id: tn, name: tn, scope: 'project', values: [], desc: {} };
        byName.set(tn, hit);
      }
      if (vv && !hit.values.includes(vv)) hit.values.push(vv);
    }
  }

  return [...byName.values()];
}

export function createCodeType<T extends ProjectWithCodes>(
  project: T,
  input: { name: string; scope?: ActivityCodeScope; values?: string[]; desc?: Record<string, string> },
): { ok: true; project: T; codeType: ActivityCodeTypeDef } | { ok: false; error: string } {
  const name = String(input.name || '').trim();
  if (!name) return { ok: false, error: 'Activity code type name is required' };
  const existing = listCodeTypes(project);
  if (existing.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: `Activity code type "${name}" already exists` };
  }
  const values = [...new Set((input.values || []).map((v) => String(v).trim()).filter(Boolean))];
  const scope: ActivityCodeScope = input.scope || 'project';
  const codeType: ActivityCodeTypeDef = {
    id: `ct_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name,
    scope,
    values,
    desc: { ...(input.desc || {}) },
  };
  const f16 = readF16(project);
  const nextTypes = [...existing, codeType];
  return {
    ok: true,
    codeType,
    project: withF16(project, { ...f16, codeTypes: nextTypes, codes: { ...(f16.codes || {}) } }),
  };
}

export function renameCodeType<T extends ProjectWithCodes>(
  project: T,
  oldName: string,
  newNameRaw: string,
  scope?: ActivityCodeScope,
): { ok: true; project: T } | { ok: false; error: string } {
  const newName = String(newNameRaw || '').trim();
  if (!newName) return { ok: false, error: 'Activity code type name is required' };
  const existing = listCodeTypes(project);
  const hit = existing.find((t) => t.name === oldName);
  if (!hit) return { ok: false, error: `Activity code type "${oldName}" not found` };
  if (
    oldName.toLowerCase() !== newName.toLowerCase() &&
    existing.some((t) => t.name.toLowerCase() === newName.toLowerCase())
  ) {
    return { ok: false, error: `Activity code type "${newName}" already exists` };
  }
  const f16 = readF16(project);
  const nextTypes = existing.map((t) =>
    t.name === oldName ? { ...t, name: newName, scope: scope || t.scope } : t,
  );
  const nextCodes: Record<string, Record<string, string>> = {};
  for (const [actId, map] of Object.entries(f16.codes || {})) {
    const copy: Record<string, string> = {};
    for (const [k, v] of Object.entries(map || {})) {
      copy[k === oldName ? newName : k] = v;
    }
    nextCodes[actId] = copy;
  }
  return { ok: true, project: withF16(project, { ...f16, codeTypes: nextTypes, codes: nextCodes }) };
}

export function deleteCodeType<T extends ProjectWithCodes>(project: T, typeName: string): T {
  const f16 = readF16(project);
  const nextTypes = listCodeTypes(project).filter((t) => t.name !== typeName);
  const nextCodes: Record<string, Record<string, string>> = {};
  for (const [actId, map] of Object.entries(f16.codes || {})) {
    const copy = { ...(map || {}) };
    delete copy[typeName];
    if (Object.keys(copy).length) nextCodes[actId] = copy;
  }
  return withF16(project, { ...f16, codeTypes: nextTypes, codes: nextCodes });
}

export function upsertCodeValue<T extends ProjectWithCodes>(
  project: T,
  typeName: string,
  valueRaw: string,
  description?: string,
): { ok: true; project: T } | { ok: false; error: string } {
  const value = String(valueRaw || '').trim();
  if (!value) return { ok: false, error: 'Code value is required' };
  const f16 = readF16(project);
  const existing = listCodeTypes(project);
  let found = false;
  const nextTypes = existing.map((t) => {
    if (t.name !== typeName) return t;
    found = true;
    const values = t.values.includes(value) ? t.values : [...t.values, value];
    const desc = description != null ? { ...t.desc, [value]: String(description).trim() } : t.desc;
    return { ...t, values, desc };
  });
  if (!found) {
    nextTypes.push({
      id: `ct_${typeName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: typeName,
      scope: 'project',
      values: [value],
      desc: description ? { [value]: String(description).trim() } : {},
    });
  }
  return { ok: true, project: withF16(project, { ...f16, codeTypes: nextTypes, codes: { ...(f16.codes || {}) } }) };
}

export function removeCodeValue<T extends ProjectWithCodes>(
  project: T,
  typeName: string,
  value: string,
): T {
  const f16 = readF16(project);
  const nextTypes = listCodeTypes(project).map((t) => {
    if (t.name !== typeName) return t;
    const desc = { ...t.desc };
    delete desc[value];
    return { ...t, values: t.values.filter((v) => v !== value), desc };
  });
  const nextCodes: Record<string, Record<string, string>> = {};
  for (const [actId, map] of Object.entries(f16.codes || {})) {
    const copy = { ...(map || {}) };
    if (copy[typeName] === value) delete copy[typeName];
    if (Object.keys(copy).length) nextCodes[actId] = copy;
  }
  return withF16(project, { ...f16, codeTypes: nextTypes, codes: nextCodes });
}

export function assignActivityCode<T extends ProjectWithCodes>(
  project: T,
  activityIds: string[],
  typeName: string,
  valueRaw: string,
): T {
  const value = String(valueRaw || '').trim();
  const base = value ? (() => {
    const up = upsertCodeValue(project, typeName, value);
    return up.ok ? up.project : project;
  })() : project;
  const f16 = readF16(base);
  const nextCodes: Record<string, Record<string, string>> = { ...(f16.codes || {}) };
  for (const id of activityIds) {
    const cur = { ...(nextCodes[id] || {}) };
    if (value) cur[typeName] = value;
    else delete cur[typeName];
    if (Object.keys(cur).length) nextCodes[id] = cur;
    else delete nextCodes[id];
  }
  return withF16(base, { ...f16, codeTypes: listCodeTypes(base), codes: nextCodes });
}

export function getActivityCodeValue(
  project: ProjectWithCodes | null | undefined,
  act: ActivityLike | null | undefined,
  typeName: string,
): string {
  if (!act) return '';
  const f16 = readF16(project);
  const fromExt = f16.codes?.[act.id]?.[typeName];
  if (fromExt != null && String(fromExt).trim() !== '') return String(fromExt);
  if (Array.isArray(act.codes)) {
    const hit = (act.codes as Array<unknown>).find(
      (c) => c && typeof c === 'object' && ((c as Record<string, unknown>).type === typeName || (c as Record<string, unknown>).name === typeName),
    ) as Record<string, unknown> | undefined;
    if (hit) return String(hit.value ?? hit.val ?? hit.code ?? '');
  } else if (act.codes && typeof act.codes === 'object') {
    const v = (act.codes as Record<string, unknown>)[typeName];
    if (v != null && String(v).trim() !== '') return String(v);
  }
  return '';
}

export function getResponsibleOf(
  project: ProjectWithCodes | null | undefined,
  act: ActivityLike | null | undefined,
): string {
  if (!act) return '';
  const direct = act.responsible || act.contractor || act.manager || act.owner;
  if (direct && String(direct).trim()) return String(direct).trim();
  const f16 = readF16(project);
  const actCodes = f16.codes?.[act.id];
  if (actCodes) {
    for (const key of ['Responsible', 'Contractor', 'Owner', 'Manager', 'Discipline']) {
      if (actCodes[key]) return String(actCodes[key]);
    }
  }
  const reqEntries = Object.entries(act.req || {}).filter(([, u]) => Number(u) > 0);
  if (reqEntries.length) {
    reqEntries.sort((a, b) => Number(b[1]) - Number(a[1]) || a[0].localeCompare(b[0]));
    const rid = reqEntries[0][0];
    const r = (project?.resources || []).find((x) => x.id === rid);
    return r?.name || rid;
  }
  return '';
}

export function listResponsibles(project: ProjectWithCodes | null | undefined): string[] {
  const out = new Set<string>();
  for (const a of project?.activities || []) {
    const r = getResponsibleOf(project, a);
    if (r) out.add(r);
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

export function filterActivitiesByCriteria<T extends ActivityLike>(
  project: ProjectWithCodes | null | undefined,
  acts: T[],
  cpm: { S?: Record<string, number>; F?: Record<string, number>; ES?: Record<string, number>; EF?: Record<string, number>; TF?: Record<string, number> } | null | undefined,
  criteria: ActivityFilterCriteria,
): T[] {
  const S = cpm?.S || cpm?.ES || {};
  const F = cpm?.F || cpm?.EF || {};
  const TF = cpm?.TF || {};
  const dd = Number(project?.dataDate) || 0;
  const nearDays = Math.max(0, Number(criteria.nearCriticalDays) || 0);

  return acts.filter((a) => {
    const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
    const pctRaw = a.pctComplete ?? a.percentComplete ?? a.pct ?? 0;
    const pct = Number.isFinite(Number(pctRaw)) ? Number(pctRaw) : 0;
    const st = String(a.status || '').toLowerCase();
    const isComplete = pct >= 100 || st === 'complete' || st === 'tk_complete' || a.actualFinish != null;

    if (criteria.preset === 'critical' && !(tf != null && tf <= 0)) return false;
    if (criteria.preset === 'near-critical' && !(tf != null && tf <= nearDays && !isComplete)) return false;
    if (criteria.preset === 'incomplete' && isComplete) return false;
    if (criteria.preset === 'lookahead-3w') {
      if (isComplete) return false;
      const s = Number.isFinite(S[a.id]) ? Number(S[a.id]) : 0;
      const f = Number.isFinite(F[a.id]) ? Number(F[a.id]) : s + (Number(a.dur) || 0);
      if (s > dd + 21 || f < dd) return false;
    }

    if (criteria.wbsPrefix) {
      const wbs = String(a.wbs || '');
      if (wbs !== criteria.wbsPrefix && !wbs.startsWith(criteria.wbsPrefix + ' / ')) return false;
    }
    if (criteria.codeType && criteria.codeValue) {
      if (getActivityCodeValue(project, a, criteria.codeType) !== criteria.codeValue) return false;
    }
    if (criteria.responsible) {
      if (getResponsibleOf(project, a) !== criteria.responsible) return false;
    }
    return true;
  });
}
