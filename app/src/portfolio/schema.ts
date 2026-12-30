// Portfolio snapshot shape (T-56-05): one row per project in the Projects store, built from its latest versions.
//
// snapshot {
//   projectId, code, name, sub, status 'active'|'archived'
//   version   { id, label, dataDate 'yyyy-mm-dd' }   latest version the numbers come from
//   score     0–100 | null        DCMA health score of that version
//   trend     [score|null, …]     oldest → newest, at most TREND_MAX versions
//   slipWd    number              working days the finish moved since the first version in the trend (+ = later)
//   next      { id, name, date 'yyyy-mm-dd'|null, tf } | null   next open milestone
//   p80       'yyyy-mm-dd' | null null = no Monte Carlo run ("No simulation")
//   exposure  number | null       working days past the LD date at P80; null with no simulation
//   updatedAt ISO string          project's last update in the store
//   rag       'red'|'amber'|'green'
//   error     string | null       set when the project could not be read; every figure above is then null
// }
export type PortfolioStatus = 'active' | 'archived';
export type PortfolioRag = 'red' | 'amber' | 'green';

export interface PortfolioVersionSummary {
  id: string;
  label?: string;
  dataDate: string;
}

export interface PortfolioNextMilestone {
  id: string;
  name: string;
  date: string | null;
  tf: number | null;
}

export interface PortfolioSnapshot {
  projectId: string;
  code: string;
  name: string;
  sub: string;
  status: PortfolioStatus;
  version: PortfolioVersionSummary | null;
  score: number | null;
  trend: Array<number | null>;
  slipWd: number | null;
  next: PortfolioNextMilestone | null;
  p80: string | null;
  exposure: number | null;
  updatedAt: string | null;
  rag: PortfolioRag;
  error: string | null;
}

export interface PortfolioSnapshotInput {
  projectId: string;
  code?: string;
  name?: string;
  sub?: string;
  status?: PortfolioStatus;
  version?: PortfolioVersionSummary | null;
  score?: number | null;
  trend?: Array<number | null | undefined>;
  slipWd?: number | null;
  next?: PortfolioNextMilestone | null;
  p80?: string | null;
  exposure?: number | null;
  updatedAt?: string | null;
  rag?: PortfolioRag;
  error?: string | null;
}

export interface PortfolioProjectRow {
  id: string;
  code?: string;
  name?: string;
  archived_at?: string | null;
  updated_at?: string | null;
}

export const TREND_MAX = 6;
export const SNAPSHOT_FIELDS = ['projectId', 'code', 'name', 'sub', 'status', 'version', 'score', 'trend', 'slipWd', 'next', 'p80', 'exposure', 'updatedAt', 'rag', 'error'] as const;
const ISO = /^\d{4}-\d{2}-\d{2}/;

export function makeSnapshot(f: PortfolioSnapshotInput): PortfolioSnapshot {
  return {
    projectId: f.projectId, code: f.code || '', name: f.name || '', sub: f.sub || '', status: f.status || 'active',
    version: f.version || null, score: f.score ?? null, trend: (f.trend || []).slice(-TREND_MAX).map(v => v ?? null), slipWd: f.slipWd ?? null,
    next: f.next || null, p80: f.p80 || null, exposure: f.exposure ?? null, updatedAt: f.updatedAt || null,
    rag: f.rag || 'amber', error: f.error || null,
  };
}
// A project that cannot be read still gets a row, so the rest of the list loads.
export const failedSnapshot = (row: PortfolioProjectRow, error: unknown): PortfolioSnapshot =>
  makeSnapshot({ projectId: row.id, code: row.code, name: row.name, status: row.archived_at ? 'archived' : 'active', updatedAt: row.updated_at, error: String(error || 'could not read project') });

// → null when the snapshot has the shape above, else the first problem in plain words.
export function checkSnapshot(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'not an object';
  const rec = s as Record<string, unknown>;
  const miss = SNAPSHOT_FIELDS.find(k => !(k in rec)); if (miss) return 'missing ' + miss;
  if (rec.error) return rec.score === null && rec.p80 === null ? null : 'a failed snapshot carries no figures';
  const ver = rec.version as PortfolioVersionSummary | null;
  if (!ver || !ISO.test(ver.dataDate || '')) return 'version needs a yyyy-mm-dd data date';
  const score = rec.score as number | null;
  if (!(score === null || (typeof score === 'number' && score >= 0 && score <= 100))) return 'score must be 0 to 100';
  if (!Array.isArray(rec.trend) || rec.trend.length > TREND_MAX) return 'trend must be a list of at most ' + TREND_MAX;
  if (typeof rec.slipWd !== 'number') return 'slip must be a number of working days';
  if (rec.p80 !== null && (typeof rec.p80 !== 'string' || !ISO.test(rec.p80))) return 'P80 must be a yyyy-mm-dd date or null';
  if (rec.p80 === null && rec.exposure !== null) return 'exposure needs a simulation (P80)';
  if (!['red', 'amber', 'green'].includes(String(rec.rag))) return 'rag must be red, amber or green';
  return null;
}
