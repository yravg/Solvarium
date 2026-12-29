// ALICE automatic parametrization on upload (G11, docs/roadmap/alice-parity.md; One Pager: "every task gets a variable range" without manual
// setup). For any schedule (P6, Excel, ...): each task that uses a crew gets strategy modes (ext.OPT.cfg.modes, the generator's mode lever)
// for its main crew (the crew-like resource it needs most) from half to double its count, within the resource's capacity; duration scales as
// dur x count / k (whole days, at least 1); other resources stay as they are. Left alone: tasks with modes already set, done or started tasks,
// zero-length tasks, LOE, tasks without a crew. ASSUMED: ALICE's default range is not documented; half to double mirrors the generator's scale
// lever (cap .. 2 cap).
import { crewLike } from '../../workspace/logic/generate.js';
import { wasmAliceAutoparamModes } from '../../engine/analysisWasmBridge.ts';

export interface AutoParamResource {
  id: string;
  name?: string;
  cap?: number;
  kind?: string;
  type?: string;
  [k: string]: unknown;
}

export interface AutoParamActivity {
  id: string;
  dur: number;
  kind?: string;
  status?: string;
  req?: Record<string, number>;
  [k: string]: unknown;
}

export interface AutoParamMode {
  name: string;
  dur: number;
  req: Record<string, number>;
  cost: number;
}

export interface AutoParamProject {
  resources: AutoParamResource[];
  activities: AutoParamActivity[];
  ext?: {
    OPT?: {
      cfg?: {
        modes?: Record<string, AutoParamMode[]>;
        [k: string]: unknown;
      };
      [k: string]: unknown;
    };
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface AutoParamResult {
  project: AutoParamProject;
  added: number;
}

/** -> { project (copy, ext.OPT.cfg.modes merged), added: number of tasks given a range } */
export function autoParametrize(project: AutoParamProject): AutoParamResult {
  const res = new Map(project.resources.map((r) => [r.id, r])), opt = (project.ext && project.ext.OPT) || {}, cfg = opt.cfg || {};
  const modes: Record<string, AutoParamMode[]> = { ...(cfg.modes || {}) };
  const acts = project.activities;
  const rList = project.resources;
  if (acts.length > 0 && rList.length > 0) {
    const rIdx = new Map<string, number>();
    const resIsCrew = new Uint8Array(rList.length);
    const resCap = new Float64Array(rList.length);
    for (let i = 0; i < rList.length; i++) {
      rIdx.set(rList[i].id, i);
      resIsCrew[i] = crewLike(rList[i]) ? 1 : 0;
      resCap[i] = rList[i].cap || 0;
    }
    const actElig = new Uint8Array(acts.length);
    const actDur = new Float64Array(acts.length);
    const reqOff = new Uint32Array(acts.length + 1);
    const rr: number[] = [];
    const rq: number[] = [];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      actElig[i] = !modes[a.id] && a.dur > 0 && a.kind !== 'LOE' && (!a.status || a.status === 'NotStart') ? 1 : 0;
      actDur[i] = a.dur || 0;
      if (actElig[i] && a.req) {
        for (const [id, q] of Object.entries(a.req)) {
          const ri = rIdx.get(id);
          if (ri !== undefined) { rr.push(ri); rq.push(q); }
        }
      }
      reqOff[i + 1] = rr.length;
    }
    const w = wasmAliceAutoparamModes(actElig, actDur, reqOff, Uint32Array.from(rr), Float64Array.from(rq), resIsCrew, resCap);
    if (w) {
      const addedW = w[0] | 0;
      for (let p = 1; p + 3 < w.length; p += 4) {
        const a = acts[w[p] | 0];
        const r = rList[w[p + 1] | 0];
        const k = w[p + 2];
        const dur = w[p + 3];
        if (!modes[a.id]) modes[a.id] = [];
        modes[a.id].push({ name: `${k} ${r.name || r.id}`, dur, req: { ...a.req, [r.id]: k }, cost: 0 });
      }
      return { project: { ...project, ext: { ...(project.ext || {}), OPT: { ...opt, cfg: { ...cfg, modes } } } }, added: addedW };
    }
  }
  let added = 0;
  for (const a of project.activities) {
    if (modes[a.id] || !(a.dur > 0) || a.kind === 'LOE' || (a.status && a.status !== 'NotStart')) continue;
    const crew = Object.entries(a.req || {}).filter(([id, q]) => q >= 1 && res.has(id) && crewLike(res.get(id))).sort((x, y) => y[1] - x[1])[0];
    if (!crew) continue;
    const [id, q] = crew, r = res.get(id)!, cap = r.cap || q, ms: AutoParamMode[] = [];
    for (let k = Math.max(1, Math.ceil(q / 2)); k <= Math.min(cap, 2 * q); k++) if (k !== q) ms.push({ name: `${k} ${r.name || id}`, dur: Math.max(1, Math.ceil(a.dur * q / k)), req: { ...a.req, [id]: k }, cost: 0 });
    if (ms.length) { modes[a.id] = ms; added++; }
  }
  return { project: { ...project, ext: { ...(project.ext || {}), OPT: { ...opt, cfg: { ...cfg, modes } } } }, added };
}
