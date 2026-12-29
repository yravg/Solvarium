// Previous version (RCS-009): the activity order of a chosen version of the SAME project, or of the plan on screen, as the priority list of the next levelling.
//
//   otherVersions(app)                 the other versions of the open project, newest first (the version store: Spider's "storage")
//   canPrevious(app, rcs, profile)     a version is chosen or a plan is on screen
//   screenPrevious(app, profile)       the plan on screen as a previous version: { spider: { starts, dur } } | { record } | null
//   versionsOfCode(rows, code, openId) the versions stored under a project code (any project of the store; the open version is left out), { found, row, versions }
//   findCutoff(rows, id)               { row, cutoff } of a version id in any project, or null
//   matchStats(prev, open)             how many activities of the open project the version has by ID: { n, matched, missing }
//   readPrevFile(name, buf)            Storage = File: read a schedule file (.sprj / Spider JSON) and keep it for this session: { ok, project } | { ok: false, error }
//   prevFileProject(name)              the project readPrevFile kept under that name, or null
//   resolvePrevious(app, rcs, profile) the chosen version (rcs.previousVersion = its cutoff id) read from the store, or the file rcs.previousFile (a name, read before): same shapes, or { error: 'prevVersionMissing' }
//
// A stored version keeps no placement order, so it is recomputed from the version (ASSUMED, see scripts/test-prev-version.mjs): on the Spider profile it is levelled with the
// choice saved with that version, on the day grid with the rule order of the open session. { spider } goes to the Spider RSC as opts.previous (spiderRsc.js), { record }
// to the day-grid F18b engine option (engineOptions.js previousOrder: activities the version lacks are placed by their early start).
import { levelWithOptions, snapshotVersion } from './engineOptions.js';
import { runSpiderLevel, previousVersionOf } from '../../analysis/parity/spiderLevel.js';
import { loadSpiderCalc } from '../../projects/spiderCalc.ts';
import { readSchedule } from '../../io/readSchedule.js';

export type PreviousResolved = { spider: any } | { record: any };

export interface MatchStats {
  n: number;
  matched: number;
  missing: string[];
}

export const otherVersions = (app: any): any[] => {
  const a = app.projActive && app.projActive();
  return a ? a.project.cutoffs.filter((c: any) => c.id !== a.cutoff.id).sort((x: any, y: any) => y.ver - x.ver) : [];
};

const norm = (s: unknown): string => String(s || '').trim().toUpperCase();
export function versionsOfCode(rows: any[], code: string, openId?: any): { found: boolean; row: any; versions: any[] } {
  const row = rows.find(r => norm(r.code) === norm(code));
  return { found: !!row, row, versions: row ? row.cutoffs.filter((c: any) => c.id !== openId).sort((x: any, y: any) => y.ver - x.ver) : [] };
}
export function findCutoff(rows: any[], id: any): { row: any; cutoff: any } | null {
  for (const row of rows) { const cutoff = row.cutoffs.find((c: any) => c.id === id); if (cutoff) return { row, cutoff }; }
  return null;
}
export function matchStats(prev: any, open: any): MatchStats {
  const have = new Set(prev.activities.map((a: any) => a.id)), missing: string[] = open.activities.filter((a: any) => !have.has(a.id)).map((a: any) => a.id);
  return { n: open.activities.length, matched: open.activities.length - missing.length, missing };
}

const onScreen = (app: any, profile: string): any => (profile === 'spider' ? app.spiderRunOf && app.spiderRunOf(app.leveled) : app.leveled && app.leveled.events && app.leveled);
/** can a Previous version run start: a version is chosen, or a plan is on screen */
export const canPrevious = (app: any, rcs: any, profile: string): boolean => !!(rcs.previousVersion || rcs.previousFile != null || onScreen(app, profile));

export function screenPrevious(app: any, profile: string): PreviousResolved | null {
  const s = onScreen(app, profile);
  if (!s) return null;
  if (profile === 'spider') return { spider: previousVersionOf(s) };
  const record = snapshotVersion(s);
  return record ? { record } : null;
}

// Storage = File: the file is read once when it is picked and kept here by name (the saved options hold the name only; after a reload the file is picked again,
// until then the run aborts as Spider's does with a missing file).
const files = new Map<string, any>();
export function readPrevFile(name: string, buf: any): { ok: true; project: any } | { ok: false; error: string } {
  try {
    const r: any = readSchedule(buf, name);
    if (r.kind === 'SM' || !r.project) throw new Error('not a schedule file Solvarium can read as a version');
    files.set(name, r.project);
    return { ok: true, project: r.project };
  } catch (e: unknown) { files.delete(name); return { ok: false, error: String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e) }; }
}
export const prevFileProject = (name: string): any => files.get(name) || null;

// ASSUMED: neither a stored version nor a file keeps the placement order, so it is recomputed from the project: the Spider profile levels it with the choice saved with
// the version (a file has none: the default options), the day grid with the rule order of the open session.
function previousOf(app: any, project: any, profile: string, level: Record<string, any>, meta: Record<string, any>): PreviousResolved | null {
  if (profile === 'spider') {
    if (!project.spiderSource) return null;
    const run = runSpiderLevel(project, level);
    return run.ok ? { spider: previousVersionOf(run) } : null;
  }
  const record = snapshotVersion(levelWithOptions(app.E, project, app.E.makeOrder(project, app.orderRule || 'LST')), meta);
  return record ? { record } : null;
}

export async function resolvePrevious(app: any, rcs: any, profile: string): Promise<PreviousResolved | { error: 'prevVersionMissing' }> {
  const gone = { error: 'prevVersionMissing' as const };
  try {
    if (rcs.previousFile != null) { // Storage = File
      const project = prevFileProject(rcs.previousFile);
      return (project && previousOf(app, project, profile, {}, { code: rcs.previousFile, version: '0', storage: 'file' })) || gone;
    }
    if (!app.projApi) return gone;
    const found = findCutoff(await app.projApi.projects(), rcs.previousVersion), cut = found && found.cutoff;
    if (!cut) return gone;
    const { project } = await app.projApi.loadVersion(cut.id);
    const { on: _on, ...level } = (loadSpiderCalc(app.projApi, cut.id) || { level: {} }).level;
    return previousOf(app, project, profile, level, { code: found.row.code, version: cut.label, storage: 'project' }) || gone;
  } catch { return gone; }
}
