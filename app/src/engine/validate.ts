// validateProject: the one pure check of a day-grid project before the engine sees it (D2).
// Delegates pure validation, issue formatting, and diffing to Rust/WASM via solvarium-core::validate.
import { requireAgentWasm, wasmValidateProject, wasmValidateDiff } from './agentWasmBridge.ts';

export interface ValidationIssue {
  code: string;
  id?: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  nErrors: number;
  nWarnings: number;
}

export interface CalendarCheckLike {
  workList?: unknown[];
  horizon?: number;
}

export interface ResourceCheckLike {
  id?: string | null;
  cap?: unknown;
}

export interface PredCheckLike {
  id?: string | null;
  type?: string | null;
  lag?: unknown;
}

export interface ActivityCheckLike {
  id?: string | null;
  name?: string;
  dur?: unknown;
  cal?: string;
  preds?: unknown;
  req?: Record<string, unknown> | null;
}

export interface ValidatableProject {
  horizon?: unknown;
  defaultCal?: string;
  calendars?: Record<string, CalendarCheckLike> | null;
  resources?: ReadonlyArray<ResourceCheckLike | null | undefined>;
  activities?: ReadonlyArray<ActivityCheckLike | null | undefined>;
}

export interface CpmCheckLike {
  ok?: boolean;
  makespan?: number;
}

export interface ValidateProjectOptions {
  cpm?: CpmCheckLike | null;
}

function sanitizeValidateProject(project: ValidatableProject | null | undefined): unknown {
  if (!project || typeof project !== 'object') return project ?? null;
  const normVal = (v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v);
  const calendars = project.calendars && typeof project.calendars === 'object'
    ? Object.fromEntries(
        Object.entries(project.calendars).map(([k, c]) => [
          k,
          c && typeof c === 'object'
            ? {
                workList: Array.isArray(c.workList) ? (c.workList.length ? [0] : []) : c.workList,
                horizon: normVal(c.horizon),
              }
            : c,
        ]),
      )
    : project.calendars;
  return {
    horizon: normVal(project.horizon),
    defaultCal: project.defaultCal,
    calendars,
    resources: Array.isArray(project.resources)
      ? project.resources.map((r) => (r && typeof r === 'object' ? { id: r.id, cap: normVal(r.cap) } : r))
      : project.resources,
    activities: Array.isArray(project.activities)
      ? project.activities.map((a) => {
          if (!a || typeof a !== 'object') return a;
          const preds = Array.isArray(a.preds)
            ? a.preds.map((p: any) => (p && typeof p === 'object' ? { id: p.id, type: p.type, lag: normVal(p.lag) } : p))
            : a.preds;
          const req = a.req && typeof a.req === 'object'
            ? Object.fromEntries(Object.entries(a.req).map(([k, v]) => [k, normVal(v)]))
            : a.req;
          return { id: a.id, name: a.name, dur: normVal(a.dur), cal: a.cal, preds, req };
        })
      : project.activities,
  };
}

export function validateProject(
  project: ValidatableProject | null | undefined,
  { cpm }: ValidateProjectOptions = {},
): ValidationResult {
  const cpmSlim = cpm ? { ok: cpm.ok, makespan: cpm.makespan } : null;
  const w = requireAgentWasm(
    'validateProject',
    wasmValidateProject<{ result?: ValidationResult }>({ project: sanitizeValidateProject(project), cpm: cpmSlim }),
    () => ({ result: { ok: true, errors: [], warnings: [], nErrors: 0, nWarnings: 0 } }),
  );
  return w.result ?? { ok: true, errors: [], warnings: [], nErrors: 0, nWarnings: 0 };
}

export function issueText(list: ReadonlyArray<ValidationIssue>, n = 3, total = list.length): string {
  return requireAgentWasm(
    'issueText',
    wasmValidateProject<string>({ fn: 'issue_text', list, n, total }),
    () => list.slice(0, n).map((i) => i.message).join(' '),
  );
}

export function issueLines(v: Pick<ValidationResult, 'errors' | 'warnings'>): string[] {
  return requireAgentWasm(
    'issueLines',
    wasmValidateProject<string[]>({
      fn: 'issue_lines',
      result: { ok: v.errors.length === 0, errors: v.errors, warnings: v.warnings, nErrors: v.errors.length, nWarnings: v.warnings.length },
    }),
    () => [],
  );
}

export function newIssues(
  before: Pick<ValidationResult, 'errors' | 'warnings'> | null | undefined,
  after: Pick<ValidationResult, 'errors' | 'warnings'>,
  kind: 'errors' | 'warnings' = 'errors',
): ValidationIssue[] {
  const toRes = (x: Pick<ValidationResult, 'errors' | 'warnings'> | null | undefined) =>
    x ? { ok: x.errors.length === 0, errors: x.errors, warnings: x.warnings, nErrors: x.errors.length, nWarnings: x.warnings.length } : null;
  return requireAgentWasm(
    'newIssues',
    wasmValidateDiff<ValidationIssue[]>({ before: toRes(before), after: toRes(after), warnings: kind === 'warnings' }),
    () => [],
  );
}
