const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v == null ? null : v)) as T;

export type ExternalLinkType = 'FS' | 'SS' | 'FF' | 'SF';

export interface EpsNode {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  manager: string;
  sortOrder: number;
  projectIds: string[];
}

export interface EpsExternalLink {
  id: string;
  predProjectId: string;
  predActivityId: string;
  succProjectId: string;
  succActivityId: string;
  linkType: ExternalLinkType;
  lagDays: number;
}

export interface EpsState {
  schema_version: number;
  nodes: EpsNode[];
  externalLinks: EpsExternalLink[];
  updatedAt: string | null;
}

export interface EpsTreeRow extends EpsNode {
  depth: number;
}

export interface ProjectKpis {
  activityCount: number;
  earlyStart: number;
  earlyFinish: number;
  makespanDays: number;
  minTotalFloat: number;
  totalCost: number;
  healthScore: number;
  uniqueResources: number;
  occupancyPct: number;
}

export interface EpsRollup extends ProjectKpis {
  projectCount: number;
}

export interface ExternalLinkImpact {
  linkId: string | null;
  predProjectId: string;
  predActivityId: string;
  succProjectId: string;
  succActivityId: string;
  externalDateDay: number;
  driving: boolean;
  succTotalFloat: number;
}

export const EXTERNAL_LINK_TYPES: readonly ExternalLinkType[] = ['FS', 'SS', 'FF', 'SF'];

export function createDefaultEpsState(projects: ReadonlyArray<{ id: string | number }> = []): EpsState {
  const ids = (projects || []).map((p) => String(p.id));
  return {
    schema_version: 1,
    nodes: [
      {
        id: 'EPS-ROOT',
        code: 'EPS',
        name: 'Enterprise Portfolio',
        parentId: null,
        manager: 'Enterprise PMO',
        sortOrder: 0,
        projectIds: ids,
      },
    ],
    externalLinks: [],
    updatedAt: null,
  };
}

export function normalizeEpsState(raw: Record<string, unknown> | EpsState | null | undefined, projects: ReadonlyArray<{ id: string | number }> = []): EpsState {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== 'object' || !Array.isArray(r.nodes) || r.nodes.length === 0) {
    return createDefaultEpsState(projects);
  }
  const nodes: EpsNode[] = (r.nodes as Array<Record<string, unknown>>).map((n, i) => ({
    id: String(n.id || `EPS-${i + 1}`),
    code: String(n.code || n.id || `EPS-${i + 1}`),
    name: String(n.name || n.code || `EPS Node ${i + 1}`),
    parentId: (n.parentId || n.parent_id || null) as string | null,
    manager: String(n.manager || ''),
    sortOrder: Number.isFinite(Number(n.sortOrder ?? n.sort_order)) ? Number(n.sortOrder ?? n.sort_order) : i,
    projectIds: Array.isArray(n.projectIds || n.project_ids) ? ((n.projectIds || n.project_ids) as unknown[]).map(String) : [],
  }));
  const assigned = new Set(nodes.flatMap((n) => n.projectIds));
  for (const p of (projects || [])) {
    const pid = String(p.id);
    if (!assigned.has(pid)) {
      nodes[0].projectIds.push(pid);
      assigned.add(pid);
    }
  }
  const rawLinks = r.externalLinks || r.external_links;
  const externalLinks: EpsExternalLink[] = Array.isArray(rawLinks)
    ? (rawLinks as Array<Record<string, unknown>>).map((l, i) => {
        const lt = (l.linkType || l.link_type) as ExternalLinkType;
        return {
          id: String(l.id || `EXT-${i + 1}`),
          predProjectId: String(l.predProjectId || l.pred_project_id || ''),
          predActivityId: String(l.predActivityId || l.pred_activity_id || ''),
          succProjectId: String(l.succProjectId || l.succ_project_id || ''),
          succActivityId: String(l.succActivityId || l.succ_activity_id || ''),
          linkType: EXTERNAL_LINK_TYPES.includes(lt) ? lt : 'FS',
          lagDays: Number(l.lagDays ?? l.lag_days ?? 0) || 0,
        };
      })
    : [];
  return {
    schema_version: 1,
    nodes,
    externalLinks,
    updatedAt: (r.updatedAt as string | null) || null,
  };
}

export function upsertEpsNode(
  state: EpsState | Record<string, unknown> | null | undefined,
  node: Partial<EpsNode> | null | undefined,
): { ok: boolean; error?: string; state: EpsState; node?: EpsNode } {
  const next = clone(normalizeEpsState(state));
  const id = String((node && node.id) || `EPS-${next.nodes.length + 1}`).trim();
  const clean: EpsNode = {
    id,
    code: String((node && node.code) || id).trim(),
    name: String((node && node.name) || id).trim(),
    parentId: node && node.parentId ? String(node.parentId) : null,
    manager: String((node && node.manager) || '').trim(),
    sortOrder: Number.isFinite(Number(node && node.sortOrder)) ? Number(node && node.sortOrder) : next.nodes.length,
    projectIds: Array.isArray(node && node.projectIds) ? node!.projectIds!.map(String) : [],
  };
  if (clean.parentId === id) {
    return { ok: false, error: 'EPS node cannot be its own parent.', state: next };
  }
  const idx = next.nodes.findIndex((n) => n.id === id);
  if (idx >= 0) {
    clean.projectIds = Array.isArray(node && node.projectIds) ? node!.projectIds!.map(String) : next.nodes[idx].projectIds;
    next.nodes[idx] = clean;
  } else {
    next.nodes.push(clean);
  }
  if (hasCycle(next.nodes)) {
    return { ok: false, error: 'EPS hierarchy cannot contain cycles.', state: normalizeEpsState(state) };
  }
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next, node: clean };
}

function hasCycle(nodes: EpsNode[]): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    const seen = new Set<string>([n.id]);
    let cur = n.parentId;
    while (cur) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      const p = byId.get(cur);
      cur = p ? p.parentId : null;
    }
  }
  return false;
}

export function moveEpsNode(
  state: EpsState | Record<string, unknown> | null | undefined,
  nodeId: string,
  action: 'up' | 'down' | 'indent' | 'outdent' | string,
): { ok: boolean; error?: string; state: EpsState } {
  const next = clone(normalizeEpsState(state));
  const idx = next.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return { ok: false, error: 'EPS node not found.', state: next };
  const node = next.nodes[idx];
  if (action === 'up' && idx > 0) {
    const tmp = next.nodes[idx - 1];
    next.nodes[idx - 1] = node;
    next.nodes[idx] = tmp;
  } else if (action === 'down' && idx < next.nodes.length - 1) {
    const tmp = next.nodes[idx + 1];
    next.nodes[idx + 1] = node;
    next.nodes[idx] = tmp;
  } else if (action === 'indent' && idx > 0) {
    const prevSibling = next.nodes.slice(0, idx).reverse().find((n) => n.parentId === node.parentId);
    if (prevSibling) node.parentId = prevSibling.id;
  } else if (action === 'outdent' && node.parentId) {
    const parent = next.nodes.find((n) => n.id === node.parentId);
    node.parentId = parent ? parent.parentId : null;
  }
  if (hasCycle(next.nodes)) {
    return { ok: false, error: 'Move would create a cycle.', state: normalizeEpsState(state) };
  }
  next.nodes.forEach((n, i) => { n.sortOrder = i; });
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next };
}

export function assignProjectToEps(
  state: EpsState | Record<string, unknown> | null | undefined,
  projectId: string | number,
  targetNodeId: string,
): { ok: boolean; error?: string; state: EpsState } {
  const next = clone(normalizeEpsState(state));
  const pid = String(projectId);
  const target = next.nodes.find((n) => n.id === targetNodeId);
  if (!target) return { ok: false, error: 'Target EPS node not found.', state: next };
  for (const n of next.nodes) {
    n.projectIds = (n.projectIds || []).filter((id) => id !== pid);
  }
  target.projectIds.push(pid);
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next };
}

export function deleteEpsNode(
  state: EpsState | Record<string, unknown> | null | undefined,
  nodeId: string,
): { ok: boolean; error?: string; state: EpsState; projectIds: string[] } {
  const next = clone(normalizeEpsState(state));
  if (next.nodes.length <= 1) {
    return { ok: false, error: 'Cannot delete the last EPS root node.', state: next, projectIds: [] };
  }
  const collectSubtree = (rootId: string): Set<string> => {
    const ids = new Set<string>([rootId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of next.nodes) {
        if (n.parentId && ids.has(n.parentId) && !ids.has(n.id)) {
          ids.add(n.id);
          changed = true;
        }
      }
    }
    return ids;
  };
  const subtree = collectSubtree(nodeId);
  const blocking: string[] = [];
  for (const n of next.nodes) {
    if (subtree.has(n.id) && (n.projectIds || []).length) {
      blocking.push(...n.projectIds);
    }
  }
  if (blocking.length > 0) {
    return {
      ok: false,
      error: `Cannot delete EPS node — ${blocking.length} project(s) assigned inside it. Move projects first.`,
      state: next,
      projectIds: blocking,
    };
  }
  next.nodes = next.nodes.filter((n) => !subtree.has(n.id));
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next, projectIds: [] };
}

export function buildEpsTreeRows(state: EpsState | Record<string, unknown> | null | undefined): EpsTreeRow[] {
  const norm = normalizeEpsState(state);
  const byParent = new Map<string, EpsNode[]>();
  for (const n of norm.nodes) {
    const p = n.parentId && norm.nodes.some((x) => x.id === n.parentId) ? n.parentId : '__root__';
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(n);
  }
  const rows: EpsTreeRow[] = [];
  const visit = (parentKey: string, depth: number): void => {
    const kids = (byParent.get(parentKey) || []).sort((a, b) => a.sortOrder - b.sortOrder);
    for (const k of kids) {
      rows.push({ ...k, depth });
      visit(k.id, depth + 1);
    }
  };
  visit('__root__', 0);
  return rows;
}

function collectResourceIds(project: Record<string, any> | null | undefined): Set<string> {
  const ids = new Set<string>();
  for (const r of (project && project.resources) || []) {
    const id = String((r && (r.id || r.code || r.name)) || '').trim();
    if (id) ids.add(id);
  }
  for (const a of (project && project.activities) || []) {
    if (a.resource) ids.add(String(a.resource));
    for (const r of a.res || a.assignments || a.rsrc || []) {
      const id = String((typeof r === 'string' ? r : (r && (r.resId || r.id || r.resourceId || r.code))) || '').trim();
      if (id) ids.add(id);
    }
  }
  return ids;
}

function peakConcurrentActs(acts: Array<Record<string, any>>): number {
  const events: Array<[number, number]> = [];
  for (const a of acts) {
    const dur = Math.max(0, Number(a.d ?? a.dur ?? 0));
    const es = Number(a.es ?? a.start ?? 0);
    const ef = Number(a.ef ?? (es + dur));
    events.push([es, 1], [ef, -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let peak = 0;
  for (const ev of events) {
    cur += ev[1];
    if (cur > peak) peak = cur;
  }
  return peak;
}

export function computeProjectKpis(project: Record<string, any> | null | undefined): ProjectKpis {
  const acts: Array<Record<string, any>> = (project && project.activities) || [];
  let minEs = Infinity;
  let maxEf = 0;
  let minTf = Infinity;
  let totalCost = 0;
  let openEnds = 0;
  let negFloat = 0;
  for (const a of acts) {
    const dur = Math.max(0, Number(a.d ?? a.dur ?? 0));
    const es = Number(a.es ?? a.start ?? 0);
    const ef = Number(a.ef ?? (es + dur));
    const tf = Number(a.tf ?? a.totalFloat ?? 0);
    if (es < minEs) minEs = es;
    if (ef > maxEf) maxEf = ef;
    if (tf < minTf) minTf = tf;
    if (tf < 0) negFloat++;
    if (!((a.preds || []).length) && acts.length > 1) openEnds++;
    totalCost += Number(a.cost || a.budgetedCost || 0);
    for (const e of (a.expenses || [])) totalCost += Number(e.budgetedCost || 0);
  }
  const expenses: Array<Record<string, any>> = (project && project.expenses) || (project && project.dictionaries && project.dictionaries.expenses) || [];
  for (const e of expenses) totalCost += Number(e.budgetedCost || 0);
  const makespan = acts.length ? Math.max(0, maxEf - (Number.isFinite(minEs) ? minEs : 0)) : 0;
  const penalty = acts.length ? Math.min(60, Math.round((negFloat * 15 + Math.max(0, openEnds - 1) * 5) / Math.max(1, acts.length) * 10)) : 0;
  const uniqueResources = collectResourceIds(project).size;
  const peak = peakConcurrentActs(acts);
  const occupancyPct = uniqueResources
    ? Math.min(100, Math.round((peak / uniqueResources) * 100))
    : (acts.length ? Math.min(100, Math.round((peak / acts.length) * 100)) : 0);
  return {
    activityCount: acts.length,
    earlyStart: Number.isFinite(minEs) ? minEs : 0,
    earlyFinish: maxEf,
    makespanDays: makespan,
    minTotalFloat: Number.isFinite(minTf) ? minTf : 0,
    totalCost,
    healthScore: Math.max(40, 100 - penalty),
    uniqueResources,
    occupancyPct,
  };
}

export function computeEpsRollups(
  state: EpsState | Record<string, unknown> | null | undefined,
  projectsById: Record<string, Record<string, any>>,
): Record<string, EpsRollup> {
  const norm = normalizeEpsState(state);
  const childrenMap = new Map<string, string[]>();
  for (const n of norm.nodes) {
    if (n.parentId) {
      if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
      childrenMap.get(n.parentId)!.push(n.id);
    }
  }
  const nodeMap = new Map(norm.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, EpsRollup>();
  const compute = (id: string): EpsRollup => {
    if (memo.has(id)) return memo.get(id)!;
    const n = nodeMap.get(id);
    if (!n) return { projectCount: 0, activityCount: 0, earlyStart: 0, earlyFinish: 0, makespanDays: 0, minTotalFloat: 0, totalCost: 0, healthScore: 100, uniqueResources: 0, occupancyPct: 0 };
    let projectCount = 0;
    let activityCount = 0;
    let minEs = Infinity;
    let maxEf = 0;
    let minTf = Infinity;
    let totalCost = 0;
    let healthSum = 0;
    let uniqueResources = 0;
    let occWeighted = 0;
    for (const pid of (n.projectIds || [])) {
      const p = projectsById[pid];
      if (!p) continue;
      const k = computeProjectKpis(p.project || p);
      projectCount++;
      activityCount += k.activityCount;
      if (k.activityCount > 0) {
        if (k.earlyStart < minEs) minEs = k.earlyStart;
        if (k.earlyFinish > maxEf) maxEf = k.earlyFinish;
        if (k.minTotalFloat < minTf) minTf = k.minTotalFloat;
      }
      totalCost += k.totalCost;
      healthSum += k.healthScore;
      uniqueResources += k.uniqueResources;
      occWeighted += k.occupancyPct;
    }
    for (const cid of (childrenMap.get(id) || [])) {
      const ck = compute(cid);
      if (ck.projectCount > 0) {
        projectCount += ck.projectCount;
        activityCount += ck.activityCount;
        if (ck.activityCount > 0) {
          if (ck.earlyStart < minEs) minEs = ck.earlyStart;
          if (ck.earlyFinish > maxEf) maxEf = ck.earlyFinish;
          if (ck.minTotalFloat < minTf) minTf = ck.minTotalFloat;
        }
        totalCost += ck.totalCost;
        healthSum += ck.healthScore * ck.projectCount;
        uniqueResources += ck.uniqueResources;
        occWeighted += ck.occupancyPct * ck.projectCount;
      }
    }
    const res: EpsRollup = {
      projectCount,
      activityCount,
      earlyStart: Number.isFinite(minEs) ? minEs : 0,
      earlyFinish: maxEf,
      makespanDays: activityCount ? Math.max(0, maxEf - (Number.isFinite(minEs) ? minEs : 0)) : 0,
      minTotalFloat: Number.isFinite(minTf) ? minTf : 0,
      totalCost,
      healthScore: projectCount ? Math.round(healthSum / projectCount) : 100,
      uniqueResources,
      occupancyPct: projectCount ? Math.round(occWeighted / projectCount) : 0,
    };
    memo.set(id, res);
    return res;
  };
  const out: Record<string, EpsRollup> = {};
  for (const n of norm.nodes) out[n.id] = compute(n.id);
  return out;
}

export function addExternalLink(
  state: EpsState | Record<string, unknown> | null | undefined,
  link: Partial<EpsExternalLink> | null | undefined,
): { ok: boolean; error?: string; state: EpsState; link?: EpsExternalLink } {
  const next = clone(normalizeEpsState(state));
  const lt = link && link.linkType;
  const clean: EpsExternalLink = {
    id: String((link && link.id) || `EXT-${next.externalLinks.length + 1}`).trim(),
    predProjectId: String((link && link.predProjectId) || '').trim(),
    predActivityId: String((link && link.predActivityId) || '').trim(),
    succProjectId: String((link && link.succProjectId) || '').trim(),
    succActivityId: String((link && link.succActivityId) || '').trim(),
    linkType: lt && EXTERNAL_LINK_TYPES.includes(lt) ? lt : 'FS',
    lagDays: Number((link && link.lagDays) ?? 0) || 0,
  };
  if (!clean.predProjectId || !clean.predActivityId || !clean.succProjectId || !clean.succActivityId) {
    return { ok: false, error: 'Predecessor and successor project + activity are required.', state: next };
  }
  if (clean.predProjectId === clean.succProjectId && clean.predActivityId === clean.succActivityId) {
    return { ok: false, error: 'Cannot link an activity to itself.', state: next };
  }
  const idx = next.externalLinks.findIndex((l) => l.id === clean.id);
  if (idx >= 0) next.externalLinks[idx] = clean;
  else next.externalLinks.push(clean);
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next, link: clean };
}

export function deleteExternalLink(state: EpsState | Record<string, unknown> | null | undefined, linkId: string): { ok: true; state: EpsState } {
  const next = clone(normalizeEpsState(state));
  next.externalLinks = next.externalLinks.filter((l) => l.id !== linkId);
  next.updatedAt = new Date().toISOString();
  return { ok: true, state: next };
}

interface MultiProjEdge {
  from: string;
  to: string;
  type: string;
  lag: number;
  external: boolean;
  linkId: string | null;
}

interface MultiProjNode {
  key: string;
  pid: string;
  act: Record<string, any>;
  dur: number;
  preds: MultiProjEdge[];
  succs: MultiProjEdge[];
  es: number;
  ef: number;
  ls: number;
  lf: number;
  tf: number;
}

export function runMultiProjectSchedule(
  projectsMap: Record<string, Record<string, any>> | null | undefined,
  externalLinks: ReadonlyArray<EpsExternalLink> = [],
): { projects: Record<string, Record<string, any>>; horizon: number; linkImpacts: ExternalLinkImpact[] } {
  const out = clone(projectsMap || {});
  const nodeKeys: string[] = [];
  const actMap = new Map<string, MultiProjNode>();
  for (const [pid, entry] of Object.entries(out)) {
    const proj = entry && entry.project ? entry.project : entry;
    if (!proj || !Array.isArray(proj.activities)) continue;
    for (const a of proj.activities) {
      const key = `${pid}::${a.id}`;
      nodeKeys.push(key);
      actMap.set(key, {
        key,
        pid,
        act: a,
        dur: Math.max(0, Number(a.d ?? a.dur ?? 0)),
        preds: [],
        succs: [],
        es: 0,
        ef: 0,
        ls: 0,
        lf: 0,
        tf: 0,
      });
    }
  }
  for (const [, node] of actMap) {
    const rawPreds = Array.isArray(node.act.preds) ? node.act.preds : [];
    for (const pr of rawPreds) {
      const predId = typeof pr === 'string' || typeof pr === 'number' ? String(pr) : String(pr.id || pr.pred || '');
      const predKey = `${node.pid}::${predId}`;
      if (!actMap.has(predKey)) continue;
      const type = (typeof pr === 'object' && pr && (pr.type || pr.linkType)) || 'FS';
      const lag = (typeof pr === 'object' && pr && Number(pr.lag || 0)) || 0;
      const edge: MultiProjEdge = { from: predKey, to: node.key, type, lag, external: false, linkId: null };
      node.preds.push(edge);
      actMap.get(predKey)!.succs.push(edge);
    }
  }
  const activeExtLinks: MultiProjEdge[] = [];
  for (const l of (externalLinks || [])) {
    const fromKey = `${l.predProjectId}::${l.predActivityId}`;
    const toKey = `${l.succProjectId}::${l.succActivityId}`;
    if (!actMap.has(fromKey) || !actMap.has(toKey)) continue;
    const edge: MultiProjEdge = { from: fromKey, to: toKey, type: l.linkType || 'FS', lag: Number(l.lagDays || 0), external: true, linkId: l.id };
    actMap.get(toKey)!.preds.push(edge);
    actMap.get(fromKey)!.succs.push(edge);
    activeExtLinks.push(edge);
  }

  const indeg = new Map<string, number>();
  for (const k of nodeKeys) indeg.set(k, actMap.get(k)!.preds.length);
  const q = nodeKeys.filter((k) => indeg.get(k) === 0);
  const order: string[] = [];
  while (q.length) {
    const u = q.shift()!;
    order.push(u);
    for (const e of actMap.get(u)!.succs) {
      const d = indeg.get(e.to)! - 1;
      indeg.set(e.to, d);
      if (d === 0) q.push(e.to);
    }
  }
  for (const k of nodeKeys) if (!order.includes(k)) order.push(k);

  for (const k of order) {
    const n = actMap.get(k)!;
    let es = 0;
    for (const e of n.preds) {
      const p = actMap.get(e.from)!;
      let req = 0;
      if (e.type === 'FS') req = p.ef + e.lag;
      else if (e.type === 'SS') req = p.es + e.lag;
      else if (e.type === 'FF') req = p.ef + e.lag - n.dur;
      else if (e.type === 'SF') req = p.es + e.lag - n.dur;
      if (req > es) es = req;
    }
    n.es = Math.max(0, Math.round(es * 100) / 100);
    n.ef = Math.round((n.es + n.dur) * 100) / 100;
  }

  const horizon = Math.max(0, ...order.map((k) => actMap.get(k)!.ef));
  for (let i = order.length - 1; i >= 0; i--) {
    const n = actMap.get(order[i])!;
    let lf = horizon;
    for (const e of n.succs) {
      const s = actMap.get(e.to)!;
      let allow = horizon;
      if (e.type === 'FS') allow = s.ls - e.lag;
      else if (e.type === 'SS') allow = s.ls - e.lag + n.dur;
      else if (e.type === 'FF') allow = s.lf - e.lag;
      else if (e.type === 'SF') allow = s.lf - e.lag + n.dur;
      if (allow < lf) lf = allow;
    }
    n.lf = Math.round(lf * 100) / 100;
    n.ls = Math.round((n.lf - n.dur) * 100) / 100;
    n.tf = Math.round((n.ls - n.es) * 100) / 100;
    n.act.es = n.es;
    n.act.ef = n.ef;
    n.act.ls = n.ls;
    n.act.lf = n.lf;
    n.act.tf = n.tf;
    n.act.critical = n.tf <= 0;
  }

  const linkImpacts: ExternalLinkImpact[] = activeExtLinks.map((e) => {
    const p = actMap.get(e.from)!;
    const s = actMap.get(e.to)!;
    const req = e.type === 'FS' ? p.ef + e.lag : e.type === 'SS' ? p.es + e.lag : e.type === 'FF' ? p.ef + e.lag - s.dur : p.es + e.lag - s.dur;
    const driving = Math.abs(s.es - Math.max(0, req)) < 0.01 && req > 0;
    return {
      linkId: e.linkId,
      predProjectId: p.pid,
      predActivityId: p.act.id,
      succProjectId: s.pid,
      succActivityId: s.act.id,
      externalDateDay: Math.max(0, Math.round(req * 100) / 100),
      driving,
      succTotalFloat: s.tf,
    };
  });

  for (const [pid, entry] of Object.entries(out)) {
    const proj = entry && entry.project ? entry.project : entry;
    if (!proj) continue;
    proj.externalLinks = (externalLinks || []).filter((l) => l.predProjectId === pid || l.succProjectId === pid);
  }

  return { projects: out, horizon, linkImpacts };
}
