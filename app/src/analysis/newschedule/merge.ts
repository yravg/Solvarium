// New schedule wizard (docs/requirements/new-schedule.prd.md NS-S4, D2, D3): merge a dropped file's activities into a template project.
// Pure: no React, no DOM, no storage, no clock, no engine. The caller re-solves CPM on the result (engine stays trusted math).

export interface MergePredLink {
  id: string;
  type?: string;
  lag?: number;
}

export interface MergeActivityInput {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  preds?: MergePredLink[];
  req?: Record<string, number>;
  cal?: string;
  fromFile?: boolean;
  [key: string]: unknown;
}

export interface MergeProjectInput {
  activities?: MergeActivityInput[];
  defaultCal?: string;
  [key: string]: unknown;
}

export interface MergePlanOptions {
  keepUnmatched?: boolean;
}

export interface MergeChanges {
  dur?: number;
  name?: string;
  wbs?: string;
  preds?: Array<{ id: string; type: string; lag: number }>;
}

export interface MergeMatchedRow {
  id: string;
  fileId: string;
  by: 'id' | 'wbsname';
  changes: MergeChanges;
}

export interface MergeAddedRow {
  id: string;
  name: string;
  wbs: string | undefined;
  dur: number;
  preds: Array<{ id: string; type: string; lag: number }>;
}

export interface MergeWarning {
  kind: 'duplicate_file_id' | 'bad_duration' | 'missing_pred' | 'loop';
  id: string;
  pred?: string;
}

export interface MergePlanCounts {
  matched: number;
  added: number;
  kept: number;
  dropped: number;
}

export interface MergePlanResult {
  matched: MergeMatchedRow[];
  added: MergeAddedRow[];
  kept: string[];
  dropped: string[];
  warnings: MergeWarning[];
  counts: MergePlanCounts;
}

export const normKey = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const idKey = (s: unknown): string => String(s ?? '').trim();
const validDur = (d: unknown): d is number => Number.isInteger(d) && (d as number) >= 0;
const samePreds = (a: MergePredLink[] | undefined, b: MergePredLink[] | undefined): boolean =>
  JSON.stringify((a || []).map((p) => [p.id, p.type || 'FS', p.lag || 0])) ===
  JSON.stringify((b || []).map((p) => [p.id, p.type || 'FS', p.lag || 0]));

function loopMembers(acts: MergeActivityInput[]): string[] {
  const preds = new Map<string, string[]>(acts.map((a) => [a.id, (a.preds || []).map((p) => p.id)]));
  const state = new Map<string, number>();
  const bad = new Set<string>();
  const visit = (id: string, stack: string[]): void => {
    state.set(id, 1); stack.push(id);
    for (const p of preds.get(id) || []) {
      if (!preds.has(p)) continue;
      if (state.get(p) === 1) stack.slice(stack.indexOf(p)).forEach((x) => bad.add(x));
      else if (!state.get(p)) visit(p, stack);
    }
    stack.pop(); state.set(id, 2);
  };
  for (const id of preds.keys()) if (!state.get(id)) visit(id, []);
  return [...bad];
}

export function mergePlan(base: MergeProjectInput | null | undefined, file: MergeProjectInput | null | undefined, opts: MergePlanOptions = {}): MergePlanResult {
  const keepUnmatched = opts.keepUnmatched !== false;
  const baseActs = (base && base.activities) || [];
  const warnings: MergeWarning[] = [], seen = new Set<string>(), rows: MergeActivityInput[] = [];
  for (const f of (file && file.activities) || []) {
    const id = idKey(f.id);
    if (seen.has(id)) { warnings.push({ kind: 'duplicate_file_id', id }); continue; }
    seen.add(id); rows.push({ ...f, id });
  }
  const byId = new Map<string, MergeActivityInput>(baseActs.map((a) => [idKey(a.id), a]));
  const byWn = new Map<string, MergeActivityInput | null>();
  for (const a of baseActs) { const k = normKey(a.wbs) + '|' + normKey(a.name); byWn.set(k, byWn.has(k) ? null : a); }
  const taken = new Set<MergeActivityInput>(), pair = new Map<string, { base: MergeActivityInput; by: 'id' | 'wbsname' }>();
  for (const f of rows) { const b = byId.get(f.id); if (b && !taken.has(b)) { taken.add(b); pair.set(f.id, { base: b, by: 'id' }); } }
  for (const f of rows) {
    if (pair.has(f.id)) continue;
    const b = byWn.get(normKey(f.wbs) + '|' + normKey(f.name));
    if (b && !taken.has(b)) { taken.add(b); pair.set(f.id, { base: b, by: 'wbsname' }); }
  }
  const resultId = (fid: string): string => (pair.has(fid) ? idKey(pair.get(fid)!.base.id) : fid);
  const mapPreds = (f: MergeActivityInput): Array<{ id: string; type: string; lag: number }> => {
    const out: Array<{ id: string; type: string; lag: number }> = [];
    for (const p of f.preds || []) {
      const pid = idKey(p.id);
      const rid = seen.has(pid) ? resultId(pid) : byId.has(pid) ? pid : null;
      if (!rid) { warnings.push({ kind: 'missing_pred', id: f.id, pred: pid }); continue; }
      out.push({ id: rid, type: p.type || 'FS', lag: p.lag || 0 });
    }
    return out;
  };
  const matched: MergeMatchedRow[] = [], added: MergeAddedRow[] = [];
  for (const f of rows) {
    const m = pair.get(f.id);
    if (m) {
      const changes: MergeChanges = {}, b = m.base;
      if (f.dur != null && f.dur !== b.dur) { if (validDur(f.dur)) changes.dur = f.dur; else warnings.push({ kind: 'bad_duration', id: f.id }); }
      if (f.name && normKey(f.name) !== normKey(b.name)) changes.name = String(f.name);
      if (f.wbs && normKey(f.wbs) !== normKey(b.wbs)) changes.wbs = String(f.wbs);
      if ((f.preds || []).length) { const p = mapPreds(f); if (p.length && !samePreds(p, b.preds)) changes.preds = p; }
      matched.push({ id: idKey(b.id), fileId: f.id, by: m.by, changes });
    } else if (!validDur(f.dur)) warnings.push({ kind: 'bad_duration', id: f.id });
    else added.push({ id: f.id, name: String(f.name || f.id), wbs: f.wbs ? String(f.wbs) : undefined, dur: f.dur, preds: mapPreds(f) });
  }
  const left = baseActs.filter((a) => !taken.has(a)).map((a) => idKey(a.id));
  const plan: MergePlanResult = {
    matched,
    added,
    kept: keepUnmatched ? left : [],
    dropped: keepUnmatched ? [] : left,
    warnings,
    counts: { matched: matched.length, added: added.length, kept: keepUnmatched ? left.length : 0, dropped: keepUnmatched ? 0 : left.length },
  };
  for (const id of loopMembers(applyMerge(base || { activities: [] }, plan).activities || [])) warnings.push({ kind: 'loop', id });
  return plan;
}

export function applyMerge<T extends MergeProjectInput>(base: T, plan: Partial<MergePlanResult>): T & { activities: MergeActivityInput[] } {
  const drop = new Set<string>(plan.dropped || []), change = new Map<string, MergeChanges>((plan.matched || []).map((m) => [m.id, m.changes]));
  const keepLinks = (preds: MergePredLink[] | undefined): MergePredLink[] => (preds || []).filter((p) => !drop.has(p.id));
  const acts: MergeActivityInput[] = (base.activities || []).filter((a) => !drop.has(idKey(a.id))).map((a) => {
    const c = change.get(idKey(a.id)) || {};
    return { ...a, ...c, preds: keepLinks(c.preds || a.preds) };
  });
  const cal = base.defaultCal || 'main';
  for (const a of plan.added || []) acts.push({ ...a, preds: keepLinks(a.preds), req: {}, cal, fromFile: true });
  return { ...base, activities: acts };
}
