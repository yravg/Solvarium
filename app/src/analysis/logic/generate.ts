// Logic generation for schedules that have no usable network (e.g. an Excel export whose only linkage is
// shared resources). Pure functions: nothing here mutates the project or touches the UI.
//   detectNoLogic  -> does this schedule need generated logic?
//   generateLogic  -> candidate links {from,to,type,lag,rule,confidence}; real links are never changed
//   applyLogic     -> a copy of the project with the candidates added as predecessors (ai:true)
//   scoreLogic     -> open ends, loops and the longest path after CPM (P6 style: total float <= 0)
// Depth: 1 resource chain + open-end closure; 2 adds WBS and date sequencing; 3 adds loop / date-conflict checks.
import * as E from '../../engine/engine.js';
import { requireAnalysisWasm, wasmLogicGenerate, wasmLogicOpenCounts } from '../../engine/analysisWasmBridge.ts';

export interface LogicPred {
  id: string;
  type?: string;
  lag?: number;
  ai?: boolean;
  rule?: string;
}

export interface LogicActivity {
  id: string;
  dur?: number;
  kind?: string;
  status?: string;
  wbs?: string;
  preds?: LogicPred[];
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface LogicProject {
  activities: LogicActivity[];
  resources?: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface OpenCountsResult {
  openStarts: number;
  openEnds: number;
  total: number;
}

export interface ScoreLogicResult {
  ok: boolean;
  openStarts: number;
  openEnds: number;
  loops: number;
  longestPath: string[];
  continuousLongestPath: boolean;
  finish: number | null;
  score: number;
  [key: string]: unknown;
}

export interface DetectNoLogicResult {
  needed: boolean;
  openEnds: number;
  openStarts: number;
  openFinishes: number;
  total: number;
  hasLongestPath: boolean;
}

export interface GeneratedLink {
  from: string;
  to: string;
  type?: 'FS' | 'SS' | 'FF' | string;
  lag?: number;
  rule?: string;
  confidence?: number;
}

export interface GenerateLogicOptions {
  depth?: number;
  dates?: Record<string, { start: number; finish: number }> | null;
  pass?: number;
}

export interface GenerateLogicChecks {
  loops: number;
  dateConflicts: Array<{ from: string; to: string }>;
}

export interface GenerateLogicResult {
  links: GeneratedLink[];
  checks: GenerateLogicChecks | null;
}

const skip = (a: LogicActivity): boolean => a.kind === 'LOE' || a.status === 'Complete';
const idKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function adjacency(acts: LogicActivity[]): Map<string, Set<string>> {
  const succ = new Map<string, Set<string>>(acts.map(a => [a.id, new Set<string>()]));
  for (const a of acts) for (const p of a.preds || []) if (succ.has(p.id)) succ.get(p.id)!.add(a.id);
  return succ;
}
function reaches(succ: Map<string, Set<string>>, from: string, to: string): boolean {
  if (from === to) return true;
  const seen = new Set<string>([from]), st = [from];
  while (st.length) for (const n of succ.get(st.pop()!) || []) { if (n === to) return true; if (!seen.has(n)) { seen.add(n); st.push(n); } }
  return false;
}

export function openCounts(project: LogicProject): OpenCountsResult {
  const rawActs = project.activities || [];
  const n = rawActs.length;
  if (n > 0) {
    const idToIdx = new Map<string, number>();
    const flags = new Uint8Array(n);
    const predOffsets = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) {
      const a = rawActs[i];
      idToIdx.set(a.id, i);
      flags[i] = (a.kind === 'LOE' ? 1 : 0) | (a.status === 'Complete' ? 2 : 0);
    }
    let m = 0;
    for (let i = 0; i < n; i++) {
      const ps = rawActs[i].preds;
      if (ps) {
        for (let k = 0; k < ps.length; k++) if (idToIdx.has(ps[k].id)) m++;
      }
      predOffsets[i + 1] = m;
    }
    const predFrom = new Uint32Array(m);
    let pos = 0;
    for (let i = 0; i < n; i++) {
      const ps = rawActs[i].preds;
      if (ps) {
        for (let k = 0; k < ps.length; k++) {
          const idx = idToIdx.get(ps[k].id);
          if (idx !== undefined) predFrom[pos++] = idx;
        }
      }
    }
    const w = requireAnalysisWasm('openCounts', wasmLogicOpenCounts(flags, predOffsets, predFrom), new Uint32Array([0, 0, 0]));
    return { openStarts: w[0], openEnds: w[1], total: w[2] };
  }
  return { openStarts: 0, openEnds: 0, total: 0 };
}

export function scoreLogic(project: LogicProject): ScoreLogicResult {
  const c = openCounts(project), cpm = E.solveCPM(project) as { ok: boolean; EF: Record<string, number>; TF: Record<string, number> };
  if (!cpm.ok) return { ok: false, openStarts: c.openStarts, openEnds: c.openEnds, loops: 1, longestPath: [], continuousLongestPath: false, finish: null, score: Infinity };
  const acts = project.activities.filter(a => !skip(a)), byId = new Map(acts.map(a => [a.id, a]));
  const last = acts.reduce<LogicActivity | null>((m, a) => (!m || cpm.EF[a.id] > cpm.EF[m.id] || (cpm.EF[a.id] === cpm.EF[m.id] && idKey(a.id, m.id) > 0) ? a : m), null);
  const path: string[] = [];
  let cur: LogicActivity | undefined | null = last;
  while (cur && cpm.TF[cur.id] <= 0) {
    path.unshift(cur.id);
    const ps: LogicActivity[] = (cur.preds || []).map(p => byId.get(p.id)).filter((p): p is LogicActivity => Boolean(p && cpm.TF[p.id] <= 0));
    cur = ps.sort((x: LogicActivity, y: LogicActivity) => cpm.EF[y.id] - cpm.EF[x.id] || idKey(x.id, y.id))[0];
  }
  const first = byId.get(path[0]);
  const continuousLongestPath = !!first && !(first.preds || []).some(p => byId.has(p.id));
  return { ok: true, openStarts: c.openStarts, openEnds: c.openEnds, loops: 0, longestPath: path, continuousLongestPath, finish: last ? cpm.EF[last.id] : null, score: c.openStarts + c.openEnds + (continuousLongestPath ? 0 : 5) };
}

export function detectNoLogic(project: LogicProject, { threshold = 0.1 }: { threshold?: number } = {}): DetectNoLogicResult {
  const c = openCounts(project);
  const openEnds = c.openStarts + c.openEnds;
  const hasLongestPath = E.solveCPM(project).ok ? scoreLogic(project).continuousLongestPath : false;
  return { needed: c.total > 1 && (openEnds / c.total > threshold || !hasLongestPath), openEnds, openStarts: c.openStarts, openFinishes: c.openEnds, total: c.total, hasLongestPath };
}

export function applyLogic<T extends LogicProject>(project: T, links: GeneratedLink[]): T {
  const add = new Map<string, LogicPred[]>();
  for (const l of links) { if (!add.has(l.to)) add.set(l.to, []); add.get(l.to)!.push({ id: l.from, type: l.type || 'FS', lag: l.lag || 0, ai: true, rule: l.rule }); }
  return { ...project, activities: project.activities.map(a => ({ ...a, preds: [...(a.preds || []), ...(add.get(a.id) || [])] })) };
}

function rng(seed: number): () => number { let s = (seed + 1) * 2654435761 >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0) / 4294967296); }

const LINK_TYPE_NAMES: ReadonlyArray<'FS' | 'SS' | 'FF'> = ['FS', 'SS', 'FF'];
const RULE_NAMES: readonly string[] = ['resource', 'wbs', 'date', 'closure'];

export function generateLogic(project: LogicProject, { depth = 1, dates = null, pass = 0 }: GenerateLogicOptions = {}): GenerateLogicResult {
  const rawActs = project.activities;
  const n = rawActs.length;
  const cpm0 = dates ? null : E.solveCPM(project) as { ok: boolean; ES: Record<string, number>; EF: Record<string, number> };
  const D = (a: LogicActivity): { start: number; finish: number } => (dates && dates[a.id]) || { start: cpm0 && cpm0.ok ? cpm0.ES[a.id] : 0, finish: cpm0 && cpm0.ok ? cpm0.EF[a.id] : (a.dur || 0) };

  if (n > 0) {
    const idToIdx = new Map<string, number>();
    const flags = new Uint8Array(n);
    const starts = new Float64Array(n);
    const finishes = new Float64Array(n);
    const reqCounts = new Uint32Array(n);
    const wbsGroups = new Int32Array(n);
    const wbsMap = new Map<string, number>();
    let nextWbs = 0;

    for (let i = 0; i < n; i++) {
      const a = rawActs[i];
      idToIdx.set(a.id, i);
      const hasAnyPred = Boolean(a.preds && a.preds.length > 0);
      flags[i] = (a.kind === 'LOE' ? 1 : 0) | (a.status === 'Complete' ? 2 : 0) | (hasAnyPred ? 4 : 0);
      const d = D(a);
      starts[i] = d.start;
      finishes[i] = d.finish;
      reqCounts[i] = a.req ? Object.keys(a.req).length : 0;
      if (a.wbs) {
        let g = wbsMap.get(a.wbs);
        if (g === undefined) { g = nextWbs++; wbsMap.set(a.wbs, g); }
        wbsGroups[i] = g;
      } else {
        wbsGroups[i] = -1;
      }
    }

    const orderById = new Uint32Array(n);
    for (let i = 0; i < n; i++) orderById[i] = i;
    orderById.sort((x, y) => idKey(rawActs[x].id, rawActs[y].id));
    const idRank = new Uint32Array(n);
    for (let r = 0; r < n; r++) idRank[orderById[r]] = r;

    const predOffsets = new Uint32Array(n + 1);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const ps = rawActs[i].preds;
      if (ps) for (let k = 0; k < ps.length; k++) if (idToIdx.has(ps[k].id)) m++;
      predOffsets[i + 1] = m;
    }
    const predFrom = new Uint32Array(m);
    let pPos = 0;
    for (let i = 0; i < n; i++) {
      const ps = rawActs[i].preds;
      if (ps) {
        for (let k = 0; k < ps.length; k++) {
          const idx = idToIdx.get(ps[k].id);
          if (idx !== undefined) predFrom[pPos++] = idx;
        }
      }
    }

    const resList = project.resources || [];
    const rLen = resList.length;
    const resOffsets = new Uint32Array(rLen + 1);
    const resBuckets: number[][] = Array.from({ length: rLen }, () => []);
    const resIdToIdx = new Map<string, number>();
    for (let r = 0; r < rLen; r++) resIdToIdx.set(resList[r].id, r);
    for (let i = 0; i < n; i++) {
      if ((flags[i] & 3) !== 0) continue;
      const req = rawActs[i].req;
      if (!req) continue;
      for (const rid in req) {
        if ((req[rid] ?? 0) > 0) {
          const rIdx = resIdToIdx.get(rid);
          if (rIdx !== undefined) resBuckets[rIdx].push(i);
        }
      }
    }
    let totalResActs = 0;
    for (let r = 0; r < rLen; r++) {
      totalResActs += resBuckets[r].length;
      resOffsets[r + 1] = totalResActs;
    }
    const resActs = new Uint32Array(totalResActs);
    let rPos = 0;
    for (let r = 0; r < rLen; r++) {
      const b = resBuckets[r];
      for (let k = 0; k < b.length; k++) resActs[rPos++] = b[k];
    }

    const rawOut = requireAnalysisWasm(
      'generateLogic',
      wasmLogicGenerate(
        flags, idRank, starts, finishes, reqCounts, wbsGroups,
        predOffsets, predFrom, resOffsets, resActs, depth, pass,
      ),
      new Float64Array(0),
    );
    const linkCount = Math.floor(rawOut.length / 6);
    const links: GeneratedLink[] = new Array(linkCount);
    for (let k = 0; k < linkCount; k++) {
      const off = k * 6;
      links[k] = {
        from: rawActs[rawOut[off]].id,
        to: rawActs[rawOut[off + 1]].id,
        type: LINK_TYPE_NAMES[rawOut[off + 2]] || 'FS',
        lag: rawOut[off + 3],
        rule: RULE_NAMES[rawOut[off + 4]] || 'closure',
        confidence: rawOut[off + 5],
      };
    }
    const out: GenerateLogicResult = { links, checks: null };
    if (depth >= 3) {
      const dateConflicts: Array<{ from: string; to: string }> = [];
      for (let k = 0; k < linkCount; k++) {
        const off = k * 6;
        if (rawOut[off + 2] === 0) {
          const fi = rawOut[off];
          const ti = rawOut[off + 1];
          if ((flags[fi] & 3) === 0 && (flags[ti] & 3) === 0 && finishes[fi] > starts[ti]) {
            dateConflicts.push({ from: rawActs[fi].id, to: rawActs[ti].id });
          }
        }
      }
      out.checks = { loops: E.solveCPM(applyLogic(project, links)).ok ? 0 : 1, dateConflicts };
    }
    return out;
  }
  return { links: [], checks: depth >= 3 ? { loops: 0, dateConflicts: [] } : null };
}
