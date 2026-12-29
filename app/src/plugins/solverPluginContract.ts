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

const FINITE = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function isExternalSolverPlugin(plugin: SolverPluginMeta | null | undefined): boolean {
  if (!plugin || plugin.enabled === false) return false;
  return plugin.transport !== 'browser' && plugin.id !== 'browser-js-ssgs';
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
