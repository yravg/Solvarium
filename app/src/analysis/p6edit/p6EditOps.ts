export type PredInput = string | { id: string; type?: string; lag?: number; driving?: boolean; [key: string]: unknown };

export interface NormalizedPred {
  id: string;
  type: string;
  lag: number;
  [key: string]: unknown;
}

export interface P6EditActivity {
  id: string;
  name?: string;
  wbs?: string;
  type?: string;
  dur?: number;
  preds?: PredInput[];
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface P6EditResource {
  id: string;
  name?: string;
  type?: string;
  cap?: number;
  rate?: number;
  [key: string]: unknown;
}

export interface P6EditProject {
  activities?: P6EditActivity[];
  resources?: P6EditResource[];
  [key: string]: unknown;
}

export interface BridgedLink {
  from: string;
  to: string;
  type: string;
  lag: number;
}

export interface DissolveOptions {
  retainLag?: boolean;
}

export interface DissolvePreviewResult {
  ok: boolean;
  error?: string;
  activity?: P6EditActivity;
  removedPreds?: number;
  removedSuccs?: number;
  bridgedLinks: BridgedLink[];
}

export interface DissolveResult<T extends P6EditProject = P6EditProject> {
  ok: boolean;
  error?: string;
  removedId?: string;
  bridgedLinks: BridgedLink[];
  project?: T & { activities: P6EditActivity[] };
}

export interface RenumberOptions {
  prefix?: string;
  start?: number;
  step?: number;
}

export interface RenumberMapping {
  oldId: string;
  newId: string;
}

export interface RenumberPreviewResult {
  ok: boolean;
  error?: string;
  mapping: RenumberMapping[];
}

export interface RenumberResult<T extends P6EditProject = P6EditProject> {
  ok: boolean;
  error?: string;
  mapping: RenumberMapping[];
  project?: T & { activities: P6EditActivity[] };
}

export interface AutoActivityIdDefaults {
  prefix?: string;
  step?: number;
  start?: number;
}

export interface ActivityWizardSpec {
  id?: string;
  name?: string;
  wbs?: string;
  type?: string;
  dur?: number;
  predId?: string;
  predType?: string;
  predLag?: number;
  resourceId?: string;
  resourceUnits?: number;
}

export interface ResourceWizardSpec {
  id?: string;
  name?: string;
  type?: string;
  cap?: number;
  rate?: number;
}

export interface ActivityCriticalPathOptions {
  cpm?: {
    TF?: Record<string, number>;
    ES?: Record<string, number>;
    EF?: Record<string, number>;
    floatPaths?: Record<string, number>;
  };
  maxPaths?: number;
  groupByPath?: boolean;
}

export interface ActivityCriticalPathResult {
  ok: boolean;
  mode: string;
  targetId?: string;
  maxPaths: number;
  groupByPath: boolean;
  ids: string[];
  paths: string[][];
}

function predId(p: PredInput | null | undefined): string {
  return typeof p === 'string' ? p : (p && p.id) || '';
}

function predObj(p: PredInput): NormalizedPred {
  if (typeof p === 'string') return { id: p, type: 'FS', lag: 0 };
  return { id: p.id, type: p.type || 'FS', lag: Number(p.lag) || 0 };
}

export function previewDissolveActivity(project: P6EditProject | null | undefined, actId: string, opts: DissolveOptions = {}): DissolvePreviewResult {
  const retainLag = opts.retainLag !== false;
  const acts = (project && project.activities) || [];
  const target = acts.find((a) => a.id === actId);
  if (!target) return { ok: false, error: 'Activity not found', bridgedLinks: [] };

  const preds = (target.preds || []).map(predObj).filter((p) => p.id && p.id !== actId);
  const succs: NormalizedPred[] = [];
  for (const a of acts) {
    if (a.id === actId) continue;
    for (const raw of a.preds || []) {
      const p = predObj(raw);
      if (p.id === actId) succs.push({ id: a.id, type: p.type, lag: p.lag });
    }
  }

  const seen = new Set<string>();
  const bridgedLinks: BridgedLink[] = [];
  for (const p of preds) {
    for (const s of succs) {
      if (p.id === s.id) continue;
      const key = `${p.id}->${s.id}:${s.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      bridgedLinks.push({
        from: p.id,
        to: s.id,
        type: s.type || p.type || 'FS',
        lag: retainLag ? (p.lag + s.lag) : 0,
      });
    }
  }

  return {
    ok: true,
    activity: target,
    removedPreds: preds.length,
    removedSuccs: succs.length,
    bridgedLinks,
  };
}

export function dissolveActivity<T extends P6EditProject>(project: T, actId: string, opts: DissolveOptions = {}): DissolveResult<T> {
  const plan = previewDissolveActivity(project, actId, opts);
  if (!plan.ok) return { ok: false, error: plan.error, bridgedLinks: plan.bridgedLinks };

  const bySucc = new Map<string, BridgedLink[]>();
  for (const b of plan.bridgedLinks) {
    if (!bySucc.has(b.to)) bySucc.set(b.to, []);
    bySucc.get(b.to)!.push(b);
  }

  const nextActs: P6EditActivity[] = [];
  for (const a of project.activities || []) {
    if (a.id === actId) continue;
    const kept = (a.preds || []).filter((p) => predId(p) !== actId);
    const additions = bySucc.get(a.id) || [];
    const existingKeys = new Set(kept.map((p) => `${predId(p)}:${typeof p === 'object' ? (p.type || 'FS') : 'FS'}`));
    const merged: PredInput[] = kept.map((p) => (typeof p === 'object' ? { ...p } : p));
    for (const add of additions) {
      const key = `${add.from}:${add.type}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      merged.push({ id: add.from, type: add.type, lag: add.lag });
    }
    nextActs.push({ ...a, preds: merged });
  }

  return {
    ok: true,
    removedId: actId,
    bridgedLinks: plan.bridgedLinks,
    project: { ...project, activities: nextActs },
  };
}

export function previewRenumberActivityIds(project: P6EditProject | null | undefined, selectedIds: string[] | null | undefined, opts: RenumberOptions = {}): RenumberPreviewResult {
  const prefix = opts.prefix != null ? String(opts.prefix) : 'A';
  const start = Number.isFinite(Number(opts.start)) ? Number(opts.start) : 1000;
  const step = Math.max(1, Number.isFinite(Number(opts.step)) ? Number(opts.step) : 10);
  const acts = (project && project.activities) || [];
  const selSet = new Set(selectedIds && selectedIds.length ? selectedIds : acts.map((a) => a.id));
  const ordered = acts.filter((a) => selSet.has(a.id));
  const unselectedIds = new Set(acts.filter((a) => !selSet.has(a.id)).map((a) => a.id));

  const mapping: RenumberMapping[] = [];
  const usedNew = new Set<string>();
  for (let i = 0; i < ordered.length; i++) {
    const newId = `${prefix}${start + i * step}`;
    if (unselectedIds.has(newId) || usedNew.has(newId)) {
      return { ok: false, error: `ID collision on ${newId}`, mapping: [] };
    }
    usedNew.add(newId);
    mapping.push({ oldId: ordered[i].id, newId });
  }
  return { ok: true, mapping };
}

export function renumberActivityIds<T extends P6EditProject>(project: T, selectedIds: string[] | null | undefined, opts: RenumberOptions = {}): RenumberResult<T> {
  const plan = previewRenumberActivityIds(project, selectedIds, opts);
  if (!plan.ok) return { ok: false, error: plan.error, mapping: plan.mapping };
  const map = new Map<string, string>(plan.mapping.map((m) => [m.oldId, m.newId]));

  const nextActs: P6EditActivity[] = (project.activities || []).map((a) => {
    const id = map.get(a.id) || a.id;
    const preds: PredInput[] = (a.preds || []).map((p) => {
      if (typeof p === 'string') return map.get(p) || p;
      return { ...p, id: map.get(p.id) || p.id };
    });
    return { ...a, id, preds };
  });

  return {
    ok: true,
    mapping: plan.mapping,
    project: { ...project, activities: nextActs },
  };
}

export function nextAutoActivityId(project: P6EditProject | null | undefined, defaults: AutoActivityIdDefaults = {}): string {
  const acts = (project && project.activities) || [];
  const defPrefix = defaults.prefix || '';
  const step = Math.max(1, Number(defaults.step) || 10);
  let detectedPrefix = defPrefix;
  let maxNum = 0;

  for (const a of acts) {
    const m = String(a.id || '').match(/^([A-Za-z_-]+?)(\d+)$/);
    if (!m) continue;
    if (!detectedPrefix) detectedPrefix = m[1];
    if (m[1] === detectedPrefix) {
      const n = parseInt(m[2], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  if (!detectedPrefix) detectedPrefix = 'A';
  const nextNum = maxNum > 0 ? maxNum + step : (Number(defaults.start) || 1000);
  return `${detectedPrefix}${nextNum}`;
}

export function nextAutoResourceId(project: P6EditProject | null | undefined, prefix = 'RES-'): string {
  const resources = (project && project.resources) || [];
  let maxNum = 0;
  for (const r of resources) {
    const m = String(r.id || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}

export function createActivityFromWizard<T extends P6EditProject>(
  project: T,
  spec: ActivityWizardSpec = {},
): { ok: false; error: string } | { ok: true; activity: P6EditActivity; project: T & { activities: P6EditActivity[] } } {
  const id = String(spec.id || '').trim() || nextAutoActivityId(project);
  const acts = (project && project.activities) || [];
  if (acts.some((a) => a.id === id)) return { ok: false, error: `Activity ID ${id} already exists` };
  const preds: NormalizedPred[] = [];
  if (spec.predId && acts.some((a) => a.id === spec.predId)) {
    preds.push({ id: spec.predId, type: spec.predType || 'FS', lag: Number(spec.predLag) || 0 });
  }
  const req: Record<string, number> = {};
  if (spec.resourceId && Number(spec.resourceUnits) > 0) {
    req[spec.resourceId] = Number(spec.resourceUnits);
  }
  const act: P6EditActivity = {
    id,
    name: String(spec.name || 'New Activity').trim(),
    wbs: String(spec.wbs || '').trim() || (acts[0] && acts[0].wbs) || '1',
    type: spec.type || 'task',
    dur: Math.max(0, Number(spec.dur) || 0),
    preds,
    req,
  };
  return {
    ok: true,
    activity: act,
    project: { ...project, activities: [...acts, act] },
  };
}

export function createResourceFromWizard<T extends P6EditProject>(
  project: T,
  spec: ResourceWizardSpec = {},
): { ok: false; error: string } | { ok: true; resource: P6EditResource; project: T & { resources: P6EditResource[] } } {
  const id = String(spec.id || '').trim() || nextAutoResourceId(project);
  const resources = (project && project.resources) || [];
  if (resources.some((r) => r.id === id)) return { ok: false, error: `Resource ID ${id} already exists` };
  const resource: P6EditResource = {
    id,
    name: String(spec.name || id).trim(),
    type: spec.type || 'labor',
    cap: Math.max(1, Number(spec.cap) || 8),
    rate: Math.max(0, Number(spec.rate) || 0),
  };
  return {
    ok: true,
    resource,
    project: { ...project, resources: [...resources, resource] },
  };
}

export function computeActivityCriticalPath(
  project: P6EditProject | null | undefined,
  actId: string,
  mode = 'backward',
  opts: ActivityCriticalPathOptions = {},
): ActivityCriticalPathResult {
  const acts = (project && project.activities) || [];
  const byId = new Map<string, P6EditActivity>(acts.map((a) => [a.id, a]));
  const target = byId.get(actId) || acts[acts.length - 1] || null;
  if (!target) return { ok: false, ids: [], paths: [], mode, maxPaths: 1, groupByPath: false };

  const cpm = opts.cpm || {};
  const TF = cpm.TF || {};
  const ES = cpm.ES || {};
  const EF = cpm.EF || {};
  const maxPaths = Math.max(1, Math.min(10, Number(opts.maxPaths) || 1));
  const groupByPath = !!opts.groupByPath;

  const succMap = new Map<string, Array<{ id: string; lag: number; driving: boolean }>>();
  for (const a of acts) {
    for (const p of a.preds || []) {
      const pid = predId(p);
      if (!pid) continue;
      if (!succMap.has(pid)) succMap.set(pid, []);
      succMap.get(pid)!.push({ id: a.id, lag: typeof p === 'object' ? (Number(p.lag) || 0) : 0, driving: typeof p === 'object' && !!p.driving });
    }
  }

  const backwardIds = new Set<string>();
  const forwardIds = new Set<string>();

  if (mode === 'backward' || mode === 'both' || mode === 'resource_backward') {
    const queue = [target.id];
    const visited = new Set([target.id]);
    while (queue.length) {
      const curId = queue.shift()!;
      backwardIds.add(curId);
      const cur = byId.get(curId);
      if (!cur) continue;
      const preds = (cur.preds || []).map(predObj).filter((p) => byId.has(p.id));
      const scored = preds.map((p) => {
        const pa = byId.get(p.id)!;
        const ef = Number.isFinite(EF[p.id]) ? EF[p.id] : (Number(pa.dur) || 0);
        const esCur = Number.isFinite(ES[curId]) ? ES[curId] : ef;
        const slack = Math.max(0, esCur - (ef + p.lag));
        return { id: p.id, slack, tf: Number.isFinite(TF[p.id]) ? TF[p.id] : 0 };
      }).sort((x, y) => x.slack - y.slack || x.tf - y.tf);
      const take = scored.slice(0, maxPaths);
      for (const item of take) {
        if (!visited.has(item.id)) {
          visited.add(item.id);
          queue.push(item.id);
        }
      }
      if (mode === 'resource_backward' && cur.req) {
        const resKeys = Object.keys(cur.req);
        const curEs = Number.isFinite(ES[curId]) ? ES[curId] : 0;
        for (const other of acts) {
          if (visited.has(other.id) || !other.req) continue;
          const shared = resKeys.some((rk) => Number(other.req![rk]) > 0);
          const otherEf = Number.isFinite(EF[other.id]) ? EF[other.id] : 0;
          if (shared && otherEf <= curEs && curEs - otherEf <= 5) {
            visited.add(other.id);
            queue.push(other.id);
          }
        }
      }
    }
  }

  if (mode === 'forward' || mode === 'both') {
    const queue = [target.id];
    const visited = new Set([target.id]);
    while (queue.length) {
      const curId = queue.shift()!;
      forwardIds.add(curId);
      const succs = (succMap.get(curId) || []).filter((s) => byId.has(s.id));
      const scored = succs.map((s) => {
        const curEf = Number.isFinite(EF[curId]) ? EF[curId] : 0;
        const sEs = Number.isFinite(ES[s.id]) ? ES[s.id] : curEf;
        const slack = Math.max(0, sEs - (curEf + s.lag));
        return { id: s.id, slack, tf: Number.isFinite(TF[s.id]) ? TF[s.id] : 0 };
      }).sort((x, y) => x.slack - y.slack || x.tf - y.tf);
      for (const item of scored.slice(0, maxPaths)) {
        if (!visited.has(item.id)) {
          visited.add(item.id);
          queue.push(item.id);
        }
      }
    }
  }

  const union = new Set([...backwardIds, ...forwardIds]);
  const ids = acts.filter((a) => union.has(a.id)).map((a) => a.id);

  const floatPathGroups = new Map<number, string[]>();
  if (cpm.floatPaths && typeof cpm.floatPaths === 'object') {
    for (const id of ids) {
      const fp = cpm.floatPaths[id] || 1;
      if (fp <= maxPaths) {
        if (!floatPathGroups.has(fp)) floatPathGroups.set(fp, []);
        floatPathGroups.get(fp)!.push(id);
      }
    }
  }
  const paths = floatPathGroups.size ? [...floatPathGroups.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]) : [ids];

  return {
    ok: true,
    mode,
    targetId: target.id,
    maxPaths,
    groupByPath,
    ids,
    paths,
  };
}
