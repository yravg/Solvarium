// WF-T21 · one-time re-date of a first version an import made before WF-T04. Before WF-T04, projCreateImported stored a new project's
// first version under the save date (store isoToday), not the file's data date, so a later file attached as Update 2 (dated by its data
// date) sorted before Update 1 and every diff read newer -> older. Pure: no storage, no clock.
//
// importRedates(rows, { dataDateOf, saves }) -> [{ projectId, cid, from, to }]
//   rows: store project rows; dataDateOf(cid) -> 'yyyy-mm-dd' | null, the version's own data date (payload day 0 + data day);
//   saves: audit rows (projects/auditLog.ts) - the import wrote { at, action: 'save', project: code, version: label,
//   message: 'new project from <kind> import' } when it created the project.
// A version is re-dated only when ALL hold: the project was made by an import (industry '<kind> import', kind 'my'); it is the first
// version (ver 1, not copied from another: no `from`); it was never re-dated (`redated`) nor dated by hand (`dated_by`); the audit row of
// its creation exists and was written on the stored date (so the stored date is the save date, not a date the user typed); the data date is
// earlier than the stored date; no other version of the project already has that date. Anything else is left alone.
// The caller keeps the stored date in `redated.from`, so the change can be reverted.
export interface RedateCutoffRow {
  id: string | number;
  ver?: number;
  label?: string;
  cutoff_date?: string;
  from?: unknown;
  redated?: unknown;
  dated_by?: unknown;
}

export interface RedateProjectRow {
  id: string | number;
  code?: string;
  kind?: string;
  industry?: string;
  cutoffs?: RedateCutoffRow[];
}

export interface RedateAuditRow {
  at?: number | string;
  action?: string;
  project?: string;
  version?: string;
  message?: string;
}

export interface ImportRedatesOptions {
  dataDateOf: (cid: string | number) => string | null | undefined;
  saves?: RedateAuditRow[];
}

export interface ImportRedateItem {
  projectId: string | number;
  cid: string | number;
  from: string;
  to: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (at: number | string | undefined): string => (typeof at === 'number' && Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : String(at || '').slice(0, 10)); // a local row keeps ms, a server row ISO

export function importRedates(rows: RedateProjectRow[] | null | undefined, { dataDateOf, saves = [] }: Partial<ImportRedatesOptions> = {}): ImportRedateItem[] {
  const out: ImportRedateItem[] = [];
  for (const p of rows || []) {
    if (!p || p.kind !== 'my' || !/\bimport$/i.test(String(p.industry || ''))) continue;
    const c = (p.cutoffs || []).find(x => x.ver === 1);
    if (!c || c.from || c.redated || c.dated_by || !ISO.test(String(c.cutoff_date || ''))) continue;
    const made = saves.find(s => s && s.action === 'save' && s.project === p.code && s.version === c.label && /^new project from .* import$/.test(String(s.message || '')));
    if (!made || dayOf(made.at) !== c.cutoff_date) continue;
    const to = dataDateOf ? dataDateOf(c.id) : null;
    if (!to || !ISO.test(String(to)) || to >= c.cutoff_date! || (p.cutoffs || []).some(x => x.id !== c.id && x.cutoff_date === to)) continue;
    out.push({ projectId: p.id, cid: c.id, from: c.cutoff_date!, to });
  }
  return out;
}
