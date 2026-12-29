// Problems (U05 SP-UX-05-04): what the schedule calculation and the integrity checks already report, as one list.
//   errors:   the calculation aborted (a precedence cycle) or a mandatory date the logic cannot meet (MSO / MFO violation)
//   warnings: resource overloads of the plan on screen and every health check (agent/dcma.js runHealth) that warns or fails
// Pure: the adapter (shell/problemsFeed.js) feeds the engine results, the panel renders the rows, node tests check the rows.
export type ProblemSeverity = 'error' | 'warn' | 'info';

export const SEV_RANK: Record<ProblemSeverity, number> = { error: 0, warn: 1, info: 2 };

export interface OverloadWindow {
  res: string;
  from: number;
  to: number;
  peak: number;
}

export interface ProblemResource {
  id: string;
  name?: string;
  cap: number;
}

export interface ProblemActivity {
  id: string;
  req?: Record<string, number>;
}

export interface HealthFinding {
  id: string;
  code?: string;
  title: string;
  status: string;
  message?: string;
  ids?: string[];
}

export interface CpmProblemInput {
  ok?: boolean;
  error?: string;
  violations?: Array<{ type: string; id: string; msg?: string }>;
}

export type ProblemGoto =
  | { kind: 'resource'; res: string; from: number }
  | { kind: 'acts'; label: string }
  | null;

export interface ProblemRow {
  id: string;
  sev: ProblemSeverity;
  source: 'resource' | 'dcma' | 'calc';
  title: string;
  code: string;
  status?: string;
  message: string;
  tip?: string;
  ids: string[];
  count: number;
  goto: ProblemGoto;
  i?: number;
  [key: string]: unknown;
}

export interface BuildProblemsInput {
  cpm?: CpmProblemInput | unknown;
  overloads?: OverloadWindow[] | unknown[] | null;
  resources?: ProblemResource[] | unknown[] | null;
  findings?: HealthFinding[] | unknown[] | null;
  activities?: ProblemActivity[] | unknown[] | null;
}

export interface ProblemCounts {
  error: number;
  warn: number;
  info: number;
}

// overloads: [{ res, from, to, peak }] windows of the plan (engine findOverloads). resources: project.resources (cap, name). activities: the ones that demand the resource are the row's ids.
export function overloadRows(
  overloads: OverloadWindow[] | null | undefined,
  resources: ProblemResource[] | null | undefined,
  activities: ProblemActivity[] | null | undefined,
): ProblemRow[] {
  const byRes = new Map<string, { res: string; days: number; windows: number; peak: number; from: number }>();
  for (const o of overloads || []) {
    const g = byRes.get(o.res) || { res: o.res, days: 0, windows: 0, peak: 0, from: o.from };
    g.days += Math.max(0, (o.to | 0) - (o.from | 0)); g.windows++; g.peak = Math.max(g.peak, o.peak | 0); g.from = Math.min(g.from, o.from);
    byRes.set(o.res, g);
  }
  return [...byRes.values()].map(g => {
    const r = (resources || []).find(x => x.id === g.res) || { id: g.res, name: g.res, cap: 0 };
    return {
      id: 'over:' + g.res, sev: 'warn', source: 'resource', title: r.name || g.res, code: g.res,
      message: g.days + (g.days === 1 ? ' resource-day' : ' resource-days') + ' over capacity (peak ' + g.peak + ' against ' + r.cap + ')',
      tip: g.windows + (g.windows === 1 ? ' window' : ' windows') + ' of overload in the plan',
      ids: (activities || []).filter(a => a.req && a.req[g.res] > 0).map(a => a.id), count: g.days, goto: { kind: 'resource', res: g.res, from: g.from },
    };
  });
}

// What the row says about a check, where the mock words it; every other check shows its metric text. The full text (count and formula) is always the row's tip.
const PLAIN: Record<string, string> = { 'dcma-lag-presence': 'positive-lag links' };

// findings: runHealth() rows { id, code, title, status, message, ids }; status 'pass' is not a problem.
export function healthRows(findings: HealthFinding[] | null | undefined): ProblemRow[] {
  return (findings || []).filter(f => f.status === 'warn' || f.status === 'fail').map(f => ({
    id: 'dcma:' + f.id, sev: 'warn', source: 'dcma', title: f.title, code: f.code || '', status: f.status,
    message: PLAIN[f.id] || f.message || '', tip: f.message || '', ids: f.ids || [], count: (f.ids || []).length, goto: { kind: 'acts', label: f.title },
  }));
}

export function calcRows(cpm: CpmProblemInput | null | undefined): ProblemRow[] {
  const out: ProblemRow[] = [];
  if (cpm && cpm.ok === false) out.push({ id: 'calc:abort', sev: 'error', source: 'calc', title: 'Calculation aborted', code: '', message: cpm.error || 'schedule cannot be solved', ids: [], count: 1, goto: null });
  for (const v of (cpm && cpm.violations) || []) out.push({ id: 'calc:' + v.type + ':' + v.id, sev: 'error', source: 'calc', title: v.type + ' ' + v.id, code: v.type, message: v.msg || '', ids: [v.id], count: 1, goto: { kind: 'acts', label: v.type + ' ' + v.id } });
  return out;
}

export function buildProblems({ cpm, overloads, resources, findings, activities }: BuildProblemsInput): ProblemRow[] {
  const rows = [
    ...calcRows(cpm as CpmProblemInput | null | undefined),
    ...overloadRows(overloads as OverloadWindow[] | null | undefined, resources as ProblemResource[] | null | undefined, activities as ProblemActivity[] | null | undefined),
    ...healthRows(findings as HealthFinding[] | null | undefined),
  ];
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => SEV_RANK[a.sev] - SEV_RANK[b.sev] || (a.i ?? 0) - (b.i ?? 0));
}

export function counts(rows: Array<{ sev?: ProblemSeverity | string; [key: string]: unknown }> | null | undefined): ProblemCounts {
  const c: ProblemCounts = { error: 0, warn: 0, info: 0 };
  for (const r of rows || []) if (r.sev === 'error' || r.sev === 'warn' || r.sev === 'info') c[r.sev] = (c[r.sev] || 0) + 1;
  return c;
}
