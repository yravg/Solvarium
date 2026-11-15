// T-DEMO-02 Run B (DEMO-R-004): a generated XER through Solvarium's own import and engine.
//   solvCheck(text, name) -> { errors, warnings, projects: [{ projId, short, dataDate, finish, activities: [{ code, type, start, finish, S, F }] }], agree }
// errors: the import-check message (io/importCheck.js), an importer throw, an empty project or a CPM failure; zero is the DEMO-R-004 bar.
// Dates are stamped back from the engine's day grid with each calendar's shift times: start = first shift start of the start day,
// finish = last shift end of the last working day (P6's convention). `agree` counts activities whose engine dates equal the dates the
// generator wrote into the file (an independent CPM), a cross-check before anyone opens the files in P6.
import { parseXER, xerToProject } from '../../app/src/io/xer.js';
import { precheck, noActivities } from '../../app/src/io/importCheck.js';
import { solveCPM } from '../../app/src/engine/engine.js';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
// first shift start and last shift finish of the working week in a clndr_data blob
export function shiftTimes(blob) {
  const s = String(blob || ''), dow = s.slice(s.indexOf('DaysOfWeek'), s.indexOf('Exceptions') > 0 ? s.indexOf('Exceptions') : undefined);
  const starts = [...dow.matchAll(/s\|(\d{2}:\d{2})/g)].map((m) => m[1]), ends = [...dow.matchAll(/f\|(\d{2}:\d{2})/g)].map((m) => m[1]);
  return { start: starts.length ? starts.sort()[0] : '08:00', end: ends.length ? ends.sort().pop() : '17:00' };
}

export function solvCheck(text, name = 'demo.xer') {
  const errors = [], warnings = [], projects = [];
  let agree = { match: 0, total: 0 };
  const pre = precheck(new TextEncoder().encode(text), name);
  if (pre) return { errors: [pre], warnings, projects, agree };
  let px;
  try { px = parseXER(text); } catch (e) { return { errors: ['parseXER: ' + e.message], warnings, projects, agree }; }
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const calRow = new Map(T('CALENDAR').map((c) => [c.clndr_id, c]));
  const taskRow = new Map(T('TASK').map((t) => [t.proj_id + '|' + t.task_code, t]));
  const withTasks = T('PROJECT').filter((p) => T('TASK').some((t) => t.proj_id === p.proj_id));
  for (const pr of withTasks) {
    let res;
    try { res = xerToProject(px, { projId: pr.proj_id }); } catch (e) { errors.push(pr.proj_id + ': xerToProject: ' + e.message); continue; }
    const { project, meta } = res;
    const empty = noActivities(project); if (empty) { errors.push(pr.proj_id + ': ' + empty); continue; }
    for (const w of meta.warnings) warnings.push(pr.proj_id + ': ' + w);
    const cpm = solveCPM(project);
    if (!cpm.ok) { errors.push(pr.proj_id + ': solveCPM: ' + cpm.error); continue; }
    const day0 = Date.UTC(+meta.day0.slice(0, 4), +meta.day0.slice(5, 7) - 1, +meta.day0.slice(8, 10)), DD = project.dataDate;
    const acts = [];
    for (const a of project.activities) {
      const cal = project.calendars[a.cal] || project.calendars[project.defaultCal], sh = shiftTimes(calRow.get(String(cal.p6Id))?.clndr_data);
      const fwd = (d) => { while (d < cal.horizon && !cal.isWork[d]) d++; return d; }, back = (d) => { while (d > 0 && !cal.isWork[d]) d--; return d; };
      const S = cpm.S[a.id], F = cpm.F[a.id], done = a.status === 'Complete';
      const st = (d) => isoDay(day0 + fwd(d) * DAY) + ' ' + sh.start, fin = (f) => isoDay(day0 + back(f - 1) * DAY) + ' ' + sh.end;
      let start, finish;
      if (a.msKind === 'start') { start = st(S); finish = start; }
      else if (a.msKind === 'finish') { finish = !done && F <= DD ? st(DD) : F > 0 ? fin(F) : st(F); start = finish; }
      else { start = st(S); finish = F > S ? fin(F) : start; }
      acts.push({ code: a.id, type: a.msKind || (a.kind === 'LOE' ? 'summary' : 'task'), start, finish, S, F });
      const row = taskRow.get(pr.proj_id + '|' + a.id);
      if (row) { agree.total++; if ((row.act_start_date || row.early_start_date) === start && (row.act_end_date || row.early_end_date) === finish) agree.match++; }
    }
    projects.push({ projId: pr.proj_id, short: pr.proj_short_name, dataDate: meta.dataDate, finish: acts.reduce((m, x) => (x.finish > m ? x.finish : m), ''), activities: acts });
  }
  if (!withTasks.length) errors.push('no project with activities');
  return { errors, warnings, projects, agree };
}

// One slot end to end: generate, check, summarise. summary = what demos/expected/p6-sha256.json pins per slot.
import { createHash } from 'node:crypto';
import { generateP6 } from './p6gen.mjs';
export function buildSlot(spec, ctx, opts = {}) {
  const g = generateP6(spec, ctx, opts), chk = solvCheck(g.text, spec.slot + '.xer');
  const summary = { sha256: createHash('sha256').update(g.text, 'utf8').digest('hex'), bytes: Buffer.byteLength(g.text, 'utf8'),
    activities: chk.projects.reduce((s, p) => s + p.activities.length, 0), projects: chk.projects.map((p) => ({ short: p.short, finish: p.finish })) };
  const dates = { slot: spec.slot, note: 'Solvarium dates per activity (T2 reference): start / finish = engine day grid stamped with the calendar shift times', projects: chk.projects.map((p) => ({ short: p.short, dataDate: p.dataDate, finish: p.finish, activities: p.activities.map(({ code, type, start, finish }) => ({ code, type, start, finish })) })) };
  return { ...g, chk, summary, dates };
}
