import { runHealth } from '../../agent/dcma.js';
import { buildProblems, counts } from '../logic/problems.js';

export interface ProblemRow {
  id?: string;
  kind?: string;
  sev?: string;
  [key: string]: unknown;
}

export interface ProblemCounts {
  error: number;
  warn: number;
  info: number;
}

export interface ProblemsAppLike {
  project?: {
    resources?: unknown[];
    activities?: unknown[];
    [key: string]: unknown;
  } | null;
  state?: { ready?: boolean } | null;
  leveled?: unknown;
  baseline?: unknown;
  _bigJob?: unknown;
  _bigHealth?: { cpm?: unknown; findings?: unknown[] } | null;
  displayData: () => { kind?: string; overloads?: unknown[] } | null;
  cpmForView: () => unknown;
  activeScheme?: () => unknown;
}

let memo: { key: unknown[]; rows: ProblemRow[] } | null = null;

export function problemsOf(app: ProblemsAppLike | null | undefined): ProblemRow[] {
  const p = app && app.project;
  if (!p || !app.state || !app.state.ready) return [];
  try {
    const dd = app.displayData();
    const cpm = app.cpmForView();
    const key: unknown[] = [p, cpm, app.leveled, dd && dd.kind];
    if (memo && (memo.key.every((x, i) => x === key[i]) || app._bigJob === p)) return memo.rows;
    const big = app._bigHealth;
    const findings = big && big.cpm === cpm ? big.findings : runHealth(p, cpm, app.activeScheme ? app.activeScheme() : undefined);
    const rows: ProblemRow[] = buildProblems({
      cpm: app.baseline,
      overloads: dd ? dd.overloads : [],
      resources: p.resources,
      findings,
      activities: p.activities,
    });
    memo = { key, rows };
    return rows;
  } catch {
    return [];
  }
}

export const problemCounts = (app: ProblemsAppLike | null | undefined): ProblemCounts => counts(problemsOf(app));
