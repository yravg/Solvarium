import {
  BUILTIN_BROWSER_PLUGINS,
  SOLVER_PROTOCOL,
  buildCleanRoomBenchSchedule,
} from './solverPluginClient.js';

export interface SolverPluginMeta {
  id: string;
  name: string;
  version?: string;
  language?: string;
  transport?: string;
  enabled?: boolean;
  protocol?: string;
}

export interface SolverContractInfo {
  protocol: string;
  builtinCount: number;
  externalCount: number;
  hasExternal: boolean;
  transports: string[];
}

export interface SolverRequestPreview {
  protocol: string;
  requestId: string;
  seed: number;
  objective: string;
  options: { priorityRule: string };
  project: ReturnType<typeof buildCleanRoomBenchSchedule>;
}

export interface SolverValidation {
  ok: boolean;
  errors: string[];
}

export interface ScheduledActivityItem {
  id: string;
  start: number;
  finish: number;
}

export interface ScheduleParityMismatch {
  id: string;
  candidateStart: number | null;
  candidateFinish: number | null;
  referenceStart: number | null;
  referenceFinish: number | null;
  delta: number;
}

export interface ScheduleParityResult {
  exact: boolean;
  parityPct: number;
  matched: number;
  total: number;
  maxDelta: number;
  mismatches: ScheduleParityMismatch[];
}

const FINITE = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function isExternalSolverPlugin(plugin: SolverPluginMeta | null | undefined): boolean {
  if (!plugin || plugin.enabled === false) return false;
  return (
    plugin.transport !== 'browser'
    && plugin.transport !== 'wasm'
    && plugin.id !== 'browser-js-ssgs'
    && plugin.id !== 'wasm-rust-ssgs'
  );
}

export function compareSchedulesParity(
  candidate: ScheduledActivityItem[] | null | undefined,
  reference: ScheduledActivityItem[] | null | undefined,
  eps = 1e-6,
): ScheduleParityResult {
  const candList = Array.isArray(candidate) ? candidate : [];
  const refList = Array.isArray(reference) ? reference : [];
  const candMap = new Map(candList.map((item) => [item.id, item]));
  const refMap = new Map(refList.map((item) => [item.id, item]));
  const ids = [...new Set([...refMap.keys(), ...candMap.keys()])];
  const mismatches: ScheduleParityMismatch[] = [];
  let matched = 0;
  let maxDelta = 0;

  for (const id of ids) {
    const c = candMap.get(id);
    const r = refMap.get(id);
    if (!c || !r) {
      mismatches.push({
        id,
        candidateStart: c ? c.start : null,
        candidateFinish: c ? c.finish : null,
        referenceStart: r ? r.start : null,
        referenceFinish: r ? r.finish : null,
        delta: Number.POSITIVE_INFINITY,
      });
      continue;
    }
    const ds = Math.abs(Number(c.start) - Number(r.start));
    const df = Math.abs(Number(c.finish) - Number(r.finish));
    const delta = Math.max(ds, df);
    if (delta > maxDelta) maxDelta = delta;
    if (delta <= eps) {
      matched++;
    } else {
      mismatches.push({
        id,
        candidateStart: c.start,
        candidateFinish: c.finish,
        referenceStart: r.start,
        referenceFinish: r.finish,
        delta,
      });
    }
  }

  const total = ids.length;
  const parityPct = total > 0 ? Math.round((matched / total) * 1000) / 10 : 100;
  return {
    exact: mismatches.length === 0 && total > 0,
    parityPct,
    matched,
    total,
    maxDelta: Number.isFinite(maxDelta) ? Math.round(maxDelta * 1e6) / 1e6 : maxDelta,
    mismatches,
  };
}

export function solverContractInfo(plugins: SolverPluginMeta[]): SolverContractInfo {
  const list = Array.isArray(plugins) ? plugins : [];
  const external = list.filter(isExternalSolverPlugin);
  const transports = [...new Set(list.map((p) => String(p.transport || 'unknown')))];
  return {
    protocol: SOLVER_PROTOCOL,
    builtinCount: list.filter((p) => !isExternalSolverPlugin(p)).length || BUILTIN_BROWSER_PLUGINS.length,
    externalCount: external.length,
    hasExternal: external.length > 0,
    transports,
  };
}

export function buildSolverRequestPreview(
  preset: string,
  seed = 42,
  priorityRule = 'LFT',
): SolverRequestPreview {
  return {
    protocol: SOLVER_PROTOCOL,
    requestId: 'preview',
    seed,
    objective: 'makespan',
    options: { priorityRule },
    project: buildCleanRoomBenchSchedule(preset),
  };
}

export function formatSolverRequestJson(preview: SolverRequestPreview): string {
  return JSON.stringify(preview, null, 2);
}

export function validateSolverRequest(preview: SolverRequestPreview | null | undefined): SolverValidation {
  const errors: string[] = [];
  if (!preview || typeof preview !== 'object') {
    return { ok: false, errors: ['Missing solver request.'] };
  }
  if (preview.protocol !== SOLVER_PROTOCOL) {
    errors.push(`Protocol must be ${SOLVER_PROTOCOL}.`);
  }
  if (!FINITE(preview.seed) || preview.seed < 0) {
    errors.push('Seed must be a finite non-negative number.');
  }
  const acts = (preview.project && preview.project.activities) as Array<{ id?: string; duration?: unknown }> | undefined;
  if (!Array.isArray(acts) || acts.length === 0) {
    errors.push('Project must include at least one activity.');
  } else {
    for (const a of acts) {
      if (!a || !a.id) errors.push('Every activity needs an id.');
      if (a && a.duration != null && !FINITE(Number(a.duration))) errors.push(`Activity '${a.id}' has a non-numeric duration.`);
    }
  }
  const res = (preview.project && preview.project.resources) as Array<{ id?: string; capacity?: unknown }> | undefined;
  if (Array.isArray(res)) {
    for (const r of res) {
      if (r && !FINITE(Number(r.capacity))) errors.push(`Resource '${r.id || '?'}' has a non-numeric capacity.`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function noExternalPluginMessage(): string {
  return 'No external solver plugin is attached. The built-in browser solver still runs against the Solvarium baseline.';
}
