import {
  BUILTIN_BROWSER_PLUGINS,
  SOLVER_PROTOCOL,
  buildCleanRoomBenchSchedule,
} from './solverPluginClient.ts';
import { requireAgentWasm, wasmPluginSolverContract } from '../engine/agentWasmBridge.ts';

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

interface WasmSolverContractOut {
  externalFlags: boolean[];
  info: SolverContractInfo;
  parity: ScheduleParityResult;
  requestValidation: SolverValidation;
  noExternalMsg: string;
}

export function isExternalSolverPlugin(plugin: SolverPluginMeta | null | undefined): boolean {
  if (!plugin) return false;
  const w = requireAgentWasm(
    'isExternalSolverPlugin',
    wasmPluginSolverContract<WasmSolverContractOut>({ plugins: [plugin] }),
    () => ({ externalFlags: [false], info: { protocol: SOLVER_PROTOCOL, builtinCount: BUILTIN_BROWSER_PLUGINS.length, externalCount: 0, hasExternal: false, transports: [] }, parity: { exact: false, parityPct: 100, matched: 0, total: 0, maxDelta: 0, mismatches: [] }, requestValidation: { ok: true, errors: [] }, noExternalMsg: '' }),
  );
  return Boolean(w.externalFlags && w.externalFlags[0]);
}

export function compareSchedulesParity(
  candidate: ScheduledActivityItem[] | null | undefined,
  reference: ScheduledActivityItem[] | null | undefined,
  eps = 1e-6,
): ScheduleParityResult {
  const w = requireAgentWasm(
    'compareSchedulesParity',
    wasmPluginSolverContract<WasmSolverContractOut>({
      candidate: Array.isArray(candidate) ? candidate : [],
      reference: Array.isArray(reference) ? reference : [],
      eps,
    }),
    () => ({ externalFlags: [], info: { protocol: SOLVER_PROTOCOL, builtinCount: BUILTIN_BROWSER_PLUGINS.length, externalCount: 0, hasExternal: false, transports: [] }, parity: { exact: false, parityPct: 100, matched: 0, total: 0, maxDelta: 0, mismatches: [] }, requestValidation: { ok: true, errors: [] }, noExternalMsg: '' }),
  );
  const p = w.parity;
  return {
    ...p,
    maxDelta: p.maxDelta == null ? Number.POSITIVE_INFINITY : p.maxDelta,
    mismatches: (p.mismatches || []).map((m) => ({
      ...m,
      delta: m.delta == null ? Number.POSITIVE_INFINITY : m.delta,
    })),
  };
}

export function solverContractInfo(plugins: SolverPluginMeta[]): SolverContractInfo {
  const list = Array.isArray(plugins) ? plugins : [];
  const w = requireAgentWasm(
    'solverContractInfo',
    wasmPluginSolverContract<WasmSolverContractOut>({ plugins: list }),
    () => ({ externalFlags: [], info: { protocol: SOLVER_PROTOCOL, builtinCount: BUILTIN_BROWSER_PLUGINS.length, externalCount: 0, hasExternal: false, transports: [] }, parity: { exact: false, parityPct: 100, matched: 0, total: 0, maxDelta: 0, mismatches: [] }, requestValidation: { ok: true, errors: [] }, noExternalMsg: '' }),
  );
  return w.info;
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
  const w = requireAgentWasm(
    'validateSolverRequest',
    wasmPluginSolverContract<WasmSolverContractOut>({ request: preview ?? null }),
    () => ({ externalFlags: [], info: { protocol: SOLVER_PROTOCOL, builtinCount: BUILTIN_BROWSER_PLUGINS.length, externalCount: 0, hasExternal: false, transports: [] }, parity: { exact: false, parityPct: 100, matched: 0, total: 0, maxDelta: 0, mismatches: [] }, requestValidation: { ok: true, errors: [] }, noExternalMsg: '' }),
  );
  return w.requestValidation;
}

export function noExternalPluginMessage(): string {
  const w = requireAgentWasm(
    'noExternalPluginMessage',
    wasmPluginSolverContract<WasmSolverContractOut>({}),
    () => ({ externalFlags: [], info: { protocol: SOLVER_PROTOCOL, builtinCount: BUILTIN_BROWSER_PLUGINS.length, externalCount: 0, hasExternal: false, transports: [] }, parity: { exact: false, parityPct: 100, matched: 0, total: 0, maxDelta: 0, mismatches: [] }, requestValidation: { ok: true, errors: [] }, noExternalMsg: 'No external solver plugin is attached. The built-in browser solver still runs against the Solvarium baseline.' }),
  );
  return w.noExternalMsg;
}
