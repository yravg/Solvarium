// Previous version (RCS-009): the activity order of a chosen version of the SAME project, or of the plan on screen, as the priority list of the next levelling.
//
//   otherVersions(app)                 the other versions of the open project, newest first (the version store: Spider's "storage")
//   canPrevious(app, rcs, profile)     a version is chosen or a plan is on screen
//   screenPrevious(app, profile)       the plan on screen as a previous version: { spider: { starts, dur } } | { record } | null
//   versionsOfCode(rows, code, openId) the versions stored under a project code (any project of the store; the open version is left out), { found, row, versions }
//   findCutoff(rows, id)               { row, cutoff } of a version id in any project, or null
//   matchStats(prev, open)             how many activities of the open project the version has by ID: { n, matched, missing }
//   resolvePrevious(app, rcs, profile) the chosen version (rcs.previousVersion = its cutoff id), read from the store: same shapes, or { error: 'prevVersionMissing' }
//
// A stored version keeps no placement order, so it is recomputed from the version (ASSUMED, see scripts/test-prev-version.mjs): on the Spider profile it is levelled with the
// choice saved with that version, on the day grid with the rule order of the open session. { spider } goes to the Spider RSC as opts.previous (spiderRsc.js), { record }
// to the day-grid F18b engine option (engineOptions.js previousOrder: activities the version lacks are placed by their early start).
import { levelWithOptions, snapshotVersion } from './engineOptions.js';
import { runSpiderLevel, previousVersionOf } from '../../analysis/parity/spiderLevel.js';
import { loadSpiderCalc } from '../../projects/spiderCalc.js';

export const otherVersions = (app) => {
  const a = app.projActive && app.projActive();
  return a ? a.project.cutoffs.filter(c => c.id !== a.cutoff.id).sort((x, y) => y.ver - x.ver) : [];
};

const norm = (s) => String(s || '').trim().toUpperCase();
export function versionsOfCode(rows, code, openId) {
  const row = rows.find(r => norm(r.code) === norm(code));
  return { found: !!row, row, versions: row ? row.cutoffs.filter(c => c.id !== openId).sort((x, y) => y.ver - x.ver) : [] };
}
export function findCutoff(rows, id) {
  for (const row of rows) { const cutoff = row.cutoffs.find(c => c.id === id); if (cutoff) return { row, cutoff }; }
  return null;
}
export function matchStats(prev, open) {
  const have = new Set(prev.activities.map(a => a.id)), missing = open.activities.filter(a => !have.has(a.id)).map(a => a.id);
  return { n: open.activities.length, matched: open.activities.length - missing.length, missing };
}

const onScreen = (app, profile) => (profile === 'spider' ? app.spiderRunOf && app.spiderRunOf(app.leveled) : app.leveled && app.leveled.events && app.leveled);
/** can a Previous version run start: a version is chosen, or a plan is on screen */
export const canPrevious = (app, rcs, profile) => !!(rcs.previousVersion || onScreen(app, profile));

export function screenPrevious(app, profile) {
  const s = onScreen(app, profile);
  if (!s) return null;
  if (profile === 'spider') return { spider: previousVersionOf(s) };
  const record = snapshotVersion(s);
  return record ? { record } : null;
}

export async function resolvePrevious(app, rcs, profile) {
  const gone = { error: 'prevVersionMissing' };
  if (!app.projApi) return gone;
  try {
    const found = findCutoff(await app.projApi.projects(), rcs.previousVersion), cut = found && found.cutoff;
    if (!cut) return gone;
    const { project } = await app.projApi.loadVersion(cut.id);
    if (profile === 'spider') {
      if (!project.spiderSource) return gone;
      const { on: _on, ...level } = (loadSpiderCalc(app.projApi, cut.id) || { level: {} }).level, run = runSpiderLevel(project, level);
      return run.ok ? { spider: previousVersionOf(run) } : gone;
    }
    const res = levelWithOptions(app.E, project, app.E.makeOrder(project, app.orderRule || 'LST'));
    const record = snapshotVersion(res, { code: found.row.code, version: cut.label, storage: 'project' });
    return record ? { record } : gone;
  } catch { return gone; }
}
