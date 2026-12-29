// F15 · Half-step (bifurcated) analysis, MIP 3.4.
// A* = update A plus only the actual progress reported in update B (status, actual start/finish,
// remaining duration, data date). No logic, duration, constraint or option revisions from B.
// A* is rescheduled with A's options; progress = A* − A, revision = B − A*, both in working days
// on B's calendar, so progress + revision = total to the day.
import { prep, cloneProject, daysBetweenIso, dataDateIso, finishIso, wdDiff, finishActivity, milestoneIds, optionsOf, progressMode } from './rev.ts';
import { matchActivities, diffRevisions } from './diff.ts';
import { wasmForensicsHalfstepPlanChanges } from '../../engine/analysisWasmBridge.ts';
import { rowsMd } from './xlsx.ts';

export type PlanKind = 'added' | 'deleted' | 'logic' | 'duration' | 'constraint' | 'calendar';

export interface HalfStepActivity {
  id: string;
  name?: string;
  status?: string | null;
  actStart?: number | null;
  actFinish?: number | null;
  remain?: number | null;
  [key: string]: unknown;
}

export interface HalfStepProject {
  key?: string;
  dataDate?: number;
  activities: HalfStepActivity[];
  [key: string]: unknown;
}

export interface HalfStepRevisionInput {
  label?: string;
  projectId?: string | number | null;
  project: HalfStepProject;
  startDate?: string;
  options?: unknown;
  [key: string]: unknown;
}

export interface PreppedHalfStepRev {
  label: string;
  project: HalfStepProject;
  startDate: string;
  byId: Map<string, HalfStepActivity>;
  options?: unknown;
  [key: string]: unknown;
}

export interface HalfStepRow {
  id: string;
  name: string;
  a: string | null;
  s: string | null;
  b: string | null;
  progress: number | null;
  revision: number | null;
  total: number | null;
  finish: boolean;
}

export interface HalfStepResult {
  mip: string;
  note: string;
  A: PreppedHalfStepRev;
  S: PreppedHalfStepRev;
  B: PreppedHalfStepRev;
  rows: HalfStepRow[];
  finish: HalfStepRow | null;
  optionsChanged: [string, string] | null;
}

export interface PairValidationError {
  code: 'missing' | 'project' | 'same-date' | 'reversed' | 'no-shared';
  msg: string;
  date?: string;
  cur?: string;
  base?: string;
}

export interface PairValidationResult {
  ok: boolean;
  errors: PairValidationError[];
}

export interface PlanChangeItem {
  kind: PlanKind;
  id: string;
  item: string;
  field: string;
  a: string;
  b: string;
  note: string;
}

export interface PlanChangesResult {
  changes: PlanChangeItem[];
  counts: Record<PlanKind, number>;
}

export interface HalfStepRecord {
  id?: string | number;
  v: 1;
  at: string;
  baseline: { cid: string | null; label: string; dataDate: string };
  current: { cid: string | null; label: string; dataDate: string };
  milestones: string[];
  finish: HalfStepRow | null;
  rows: HalfStepRow[];
  optionsChanged: [string, string] | null;
  changes: PlanChangeItem[];
  counts: Record<PlanKind, number>;
}

export interface HalfStepRecordMeta {
  baselineCid?: string | null;
  currentCid?: string | null;
  at?: string;
}

export interface HalfStepRecordStore {
  saveRecord: (cid: string, kind: string, rec: HalfStepRecord, opts: { carry: boolean }) => HalfStepRecord;
  loadRecords: (cid: string, kind: string) => HalfStepRecord[];
  deleteRecord: (cid: string, kind: string, id: string | number) => boolean;
}

export const MIP_HALFSTEP = 'MIP 3.4';
export const RESPONSIBILITY_NOTE = 'Responsibility not assigned — needs an event log';

export function buildAStar(A0: HalfStepRevisionInput, B0: HalfStepRevisionInput): HalfStepRevisionInput {
  const A: PreppedHalfStepRev = prep(A0), B: PreppedHalfStepRev = prep(B0), m = matchActivities(A, B);
  const off: number = daysBetweenIso(A.startDate, B.startDate); // B day index + off = A day index
  const sh = (t: number | null | undefined): number | null | undefined => (t == null ? t : t + off);
  const q: HalfStepProject = cloneProject(A.project), byId = new Map(q.activities.map(a => [a.id, a]));
  for (const [x, y] of m.pairs as Array<[string, string]>) {
    const a = byId.get(x), b = B.byId.get(y);
    if (!a || !b) continue;
    a.status = b.status; a.actStart = sh(b.actStart); a.actFinish = sh(b.actFinish); a.remain = b.remain;
    if (a.status == null) delete a.status;
    for (const k of ['actStart', 'actFinish', 'remain'] as const) if (a[k] == null) delete a[k];
  }
  q.dataDate = Math.max(0, ((B.project.dataDate ?? 0) | 0) + off);
  return { label: A.label + ' · A*', project: q, startDate: A.startDate, options: optionsOf(A) };
}

// → { mip, A, S (A*), B, rows: [{ id, name, a, s, b, progress, revision, total, finish? }], finish, optionsChanged }
export function halfStep(A0: HalfStepRevisionInput, B0: HalfStepRevisionInput, ids?: string[] | null): HalfStepResult {
  const A: PreppedHalfStepRev = prep(A0), B: PreppedHalfStepRev = prep(B0), S: PreppedHalfStepRev = prep(buildAStar(A, B)), m = matchActivities(A, B);
  const ba = new Map((m.pairs as Array<[string, string]>).map(([x, y]) => [y, x]));
  const fin: string = finishActivity(B);
  const list = [...new Set([...(ids || milestoneIds(B)), fin])].filter(id => B.byId.has(id) && ba.has(id));
  const rows: HalfStepRow[] = list.map(y => {
    const x = ba.get(y)!, a = finishIso(A, x), s = finishIso(S, x), b = finishIso(B, y);
    const progress = wdDiff(B, a, s), revision = wdDiff(B, s, b);
    return { id: y, name: B.byId.get(y)?.name || '', a, s, b, progress, revision, total: wdDiff(B, a, b), finish: y === fin };
  });
  const oA = optionsOf(A), oB = optionsOf(B);
  return {
    mip: MIP_HALFSTEP, note: RESPONSIBILITY_NOTE, A, S, B, rows, finish: rows.find(r => r.finish) || null,
    optionsChanged: oA && oB && progressMode(oA) !== progressMode(oB) ? [progressMode(oA), progressMode(oB)] : null,
  };
}

// T-33-04 · Can this Baseline → Current pair be half-stepped? → { ok, errors: [{ code, msg }] } in pick order.
// A revision's project is r.projectId, else r.project.key. Messages name the dates, e.g.
// 'Current data date (12 Aug 2026) is earlier than Baseline (19 Aug 2026)'.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const longDate = (iso: string | null | undefined): string =>
  (iso ? +iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : '—');

export function validatePair(A0: HalfStepRevisionInput | null | undefined, B0: HalfStepRevisionInput | null | undefined): PairValidationResult {
  if (!A0 || !B0) return { ok: false, errors: [{ code: 'missing', msg: 'Pick a Baseline update and a Current update.' }] };
  const errors: PairValidationError[] = [];
  const pid = (r: HalfStepRevisionInput): string | number | null => r.projectId ?? (r.project && r.project.key) ?? null;
  const pa = pid(A0), pb = pid(B0);
  if (pa != null && pb != null && pa !== pb) errors.push({ code: 'project', msg: 'The two updates belong to different projects.' });
  const A: PreppedHalfStepRev = prep(A0), B: PreppedHalfStepRev = prep(B0), da: string = dataDateIso(A), db: string = dataDateIso(B);
  if (da === db) errors.push({ code: 'same-date', date: longDate(da), msg: `Both updates have the same data date (${longDate(da)}).` });
  else if (db < da) errors.push({ code: 'reversed', cur: longDate(db), base: longDate(da), msg: `Current data date (${longDate(db)}) is earlier than Baseline (${longDate(da)})` });
  if (!A.project.activities.some(a => B.byId.has(a.id))) errors.push({ code: 'no-shared', msg: 'The two updates share no activity IDs.' });
  return { ok: !errors.length, errors };
}

// T-33-06 · Plan changes between the Half-step schedule (A*) and Current (B): what the revision effect is made of.
// A* already carries B's progress, so only plan edits remain. Kinds, in report order:
export const PLAN_KINDS: readonly PlanKind[] = ['added', 'deleted', 'logic', 'duration', 'constraint', 'calendar'];
interface DiffRowLike {
  cat: string;
  id: string;
  item: string;
  field: string;
  fkey?: string;
  a: string;
  b: string;
  note?: string;
}
const kindOf = (r: DiffRowLike): PlanKind | null => {
  if (r.cat === 'activities') return r.field === 'Added' ? 'added' : r.field === 'Deleted' ? 'deleted' : r.fkey === 'cal' ? 'calendar' : null;
  if (r.cat === 'relationships' || r.cat === 'lags') return 'logic';
  if (r.cat === 'calendars') return 'calendar';
  if (r.fkey === 'dur') return 'duration';
  if (r.fkey === 'cstr' || r.fkey === 'cstr2') return 'constraint';
  return null;
};
// → { changes: [{ kind, id, item, field, a, b, note }] in PLAN_KINDS order, counts: { kind: n } }
export function planChanges(A0: HalfStepRevisionInput, B0: HalfStepRevisionInput, S0?: HalfStepRevisionInput): PlanChangesResult {
  const d: { changes: DiffRowLike[] } = diffRevisions(S0 || buildAStar(A0, B0), B0);
  if (d.changes.length > 0) {
    const n = d.changes.length;
    const cats = new Uint8Array(n);
    const fields = new Uint8Array(n);
    const fkeys = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = d.changes[i];
      cats[i] = r.cat === 'activities' ? 0 : r.cat === 'relationships' ? 1 : r.cat === 'lags' ? 2 : r.cat === 'calendars' ? 3 : 4;
      fields[i] = r.field === 'Added' ? 1 : r.field === 'Deleted' ? 2 : 0;
      fkeys[i] = r.fkey === 'cal' ? 1 : r.fkey === 'dur' ? 2 : r.fkey === 'cstr' ? 3 : r.fkey === 'cstr2' ? 4 : 0;
    }
    const raw = wasmForensicsHalfstepPlanChanges(cats, fields, fkeys);
    if (raw && raw.length >= 6) {
      const counts: Record<PlanKind, number> = {
        added: raw[0], deleted: raw[1], logic: raw[2], duration: raw[3], constraint: raw[4], calendar: raw[5],
      };
      const changes: PlanChangeItem[] = [];
      for (let pos = 6; pos + 1 < raw.length; pos += 2) {
        const r = d.changes[raw[pos]];
        const kind = PLAN_KINDS[raw[pos + 1]];
        changes.push({ kind, id: r.id, item: r.item, field: r.field, a: r.a, b: r.b, note: r.note || '' });
      }
      return { changes, counts };
    }
  }
  const rank = (k: PlanKind): number => PLAN_KINDS.indexOf(k);
  const changes: PlanChangeItem[] = [];
  for (const r of d.changes) {
    const kind = kindOf(r);
    if (kind) changes.push({ kind, id: r.id, item: r.item, field: r.field, a: r.a, b: r.b, note: r.note || '' });
  }
  changes.sort((x, y) => rank(x.kind) - rank(y.kind));
  const counts = Object.fromEntries(PLAN_KINDS.map(k => [k, changes.filter(r => r.kind === k).length])) as Record<PlanKind, number>;
  return { changes, counts };
}

// T-33-09 · Markdown report of a half-step analysis h = halfStep(A, B) with pc = planChanges(A, B, h.S),
// or of a saved record (halfStepRecordMd), so a reopened past analysis exports the same report.
export const halfStepMd = (h: HalfStepResult, pc: PlanChangesResult): string => halfStepRecordMd(halfStepRecord(h, pc));
export function halfStepRecordMd(rec: HalfStepRecord): string {
  const s = (v: number | null | undefined): string => (v == null ? '—' : v > 0 ? '+' + v : String(v)), f = rec.finish, A = rec.baseline, B = rec.current;
  const out = [`# Half-step analysis: ${A.label} → ${B.label}`, '', `${MIP_HALFSTEP} (bifurcated) · working days`, '',
    rowsMd([['Update', 'Role', 'Data date'], [A.label, 'Baseline', A.dataDate], [B.label, 'Current', B.dataDate]])];
  if (f) out.push(`## Finish ${f.id} ${f.name}`, '', rowsMd([['Baseline', 'Half-step', 'Current'], [f.a, f.s, f.b]]),
    `Progress effect ${s(f.progress)} wd + revision effect ${s(f.revision)} wd = total ${s(f.total)} wd.`, '');
  out.push('## Tracked milestones', '', rowsMd([['Milestone', 'Baseline', 'Half-step', 'Current', 'Progress effect (wd)', 'Revision effect (wd)', 'Total (wd)'],
    ...rec.rows.map(r => [r.id + ' ' + r.name, r.a, r.s, r.b, s(r.progress), s(r.revision), s(r.total)])]));
  if (rec.optionsChanged) out.push(`Scheduling option changed: ${rec.optionsChanged.join(' → ')}; the revision effect includes it.`, '');
  out.push(`## Plan changes (${rec.changes.length})`, '');
  out.push(rec.changes.length ? rowsMd([['Kind', 'ID', 'Activity / item', 'Field', 'Half-step', 'Current'], ...rec.changes.map(c => [c.kind, c.id, c.item, c.field, c.a, c.b])])
    : 'No plan changes: the whole movement came from progress.\n');
  out.push(`> ${RESPONSIBILITY_NOTE}`, '');
  return out.join('\n');
}

// T-33-03 · Saved half-step analyses: 'halfstep-analysis' records of a Projects-store version (the version the
// page runs on), carried into each new version so the Past analyses list survives Save version. Newest 200 kept.
// Record: { id, v: 1, at, baseline: { cid, label, dataDate }, current: { … }, milestones: [ids],
//   finish: { id, name, a, s, b, progress, revision, total } | null, rows: [same shape], optionsChanged, changes, counts }
export const HALFSTEP_KIND = 'halfstep-analysis';
export const HALFSTEP_CAP = 200;
export function halfStepRecord(
  h: HalfStepResult,
  pc: PlanChangesResult,
  { baselineCid = null, currentCid = null, at = new Date().toISOString() }: HalfStepRecordMeta = {},
): HalfStepRecord {
  const row = (r: HalfStepRow): HalfStepRow => ({ id: r.id, name: r.name, a: r.a, s: r.s, b: r.b, progress: r.progress, revision: r.revision, total: r.total, finish: !!r.finish });
  return {
    v: 1, at, baseline: { cid: baselineCid, label: h.A.label, dataDate: dataDateIso(h.A) }, current: { cid: currentCid, label: h.B.label, dataDate: dataDateIso(h.B) },
    milestones: h.rows.map(r => r.id), finish: h.finish ? row(h.finish) : null, rows: h.rows.map(row), optionsChanged: h.optionsChanged || null,
    changes: pc.changes.map(c => ({ ...c })), counts: { ...pc.counts },
  };
}
// store = Projects store (sync record calls). → the stored row; throws on a read-only version or full storage.
export function saveHalfStep(store: HalfStepRecordStore, cid: string, rec: HalfStepRecord): HalfStepRecord {
  const row = store.saveRecord(cid, HALFSTEP_KIND, rec, { carry: true });
  const all = store.loadRecords(cid, HALFSTEP_KIND);
  for (const old of all.slice(0, Math.max(0, all.length - HALFSTEP_CAP))) {
    if (old.id != null) store.deleteRecord(cid, HALFSTEP_KIND, old.id);
  }
  return row;
}
export const loadHalfSteps = (store: HalfStepRecordStore, cid: string): HalfStepRecord[] => store.loadRecords(cid, HALFSTEP_KIND).reverse(); // newest first
// T-33-08 · the rest of the REST shape: GET one (null when gone) and DELETE (true when a row was removed).
export const getHalfStep = (store: HalfStepRecordStore, cid: string, id: string | number): HalfStepRecord | null =>
  store.loadRecords(cid, HALFSTEP_KIND).find(r => r.id === id) || null;
export const deleteHalfStep = (store: HalfStepRecordStore, cid: string, id: string | number): boolean =>
  store.deleteRecord(cid, HALFSTEP_KIND, id);
