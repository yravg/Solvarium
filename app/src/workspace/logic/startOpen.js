// What the page opens with (owner, 2026-11-09): never the demo by default. A blank schedule, unsaved, unless the last session is
// fresh; a session left an hour or more ago, or on another day, is offered back in a "Continue from ...?" prompt over the blank page.
//   RESUME_GAP_MS                    one hour: a visit closer than this to the last one, on the same local day, is a reload
//   startMode({ automated, search }) -> 'blank' | 'sample'   'sample' keeps the Riverside start the browser suites were written on: a
//       page driven by automation (navigator.webdriver) unless the URL asks ?start=blank; ?start=sample asks for it anywhere
//   resumeChoice(session, rows, now) -> { mode: 'resume' | 'ask' | 'none', project, cutoffId, seen }
//       session as projects/store.js keeps it ({ project_id, cutoff_id, seen }); rows the store's projects. No session, or its project
//       gone: 'none'. seen within RESUME_GAP_MS before now and on the same local day: 'resume'. Anything else (older, another day, no
//       seen time as sessions written before 2026-11-09, a seen time in the future): 'ask'. cutoffId is null when that version is gone.
// Refusals: nothing throws; unknown input gives 'none' / 'blank'.
export const RESUME_GAP_MS = 60 * 60 * 1000;

export function startMode({ automated, search } = {}) {
  let start = null;
  try { start = new URLSearchParams(search || '').get('start'); } catch { start = null; }
  if (start === 'sample') return 'sample';
  if (start === 'blank') return 'blank';
  return automated ? 'sample' : 'blank';
}

const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };

export function resumeChoice(session, rows, now) {
  const none = { mode: 'none', project: null, cutoffId: null, seen: null };
  if (!session || session.project_id == null || !Array.isArray(rows)) return none;
  const project = rows.find(r => r && r.id === session.project_id);
  if (!project) return none;
  const cutoffId = (project.cutoffs || []).some(c => c && c.id === session.cutoff_id) ? session.cutoff_id : null;
  const seen = Number.isFinite(+session.seen) && session.seen !== null ? +session.seen : null;
  const fresh = seen !== null && now >= seen && now - seen < RESUME_GAP_MS && sameDay(seen, now);
  return { mode: fresh ? 'resume' : 'ask', project, cutoffId, seen };
}
