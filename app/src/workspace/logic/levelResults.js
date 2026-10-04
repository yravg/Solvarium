// F44 Levelling results: what the planner sees after levelling, for an AIRL plan (day grid) and a Spider RSC plan, from the engines' own results.
//
//   levelResults(app)       -> null (no levelled plan) | { mode, unit, finish, cpm, links, delays, rows, rcp, assign, unlimited, determinism }
//     links   resource dependencies: AIRL = analysis/gantt/layers.js resourceDependencies (blocker -> delayed activity), Spider = the run's generated links
//     rows    per activity: levelled start / finish, CPM float, RC float (total float of the logic network PLUS the resource dependencies), rcCritical
//     rcp     the Resource Critical Path (RC float 0), in start order
//     assign  assignment floats: per activity and resource, how far the assignment can slip before the next use of that resource or its RC float runs out
//     unlimited  the RCP of a copy with unlimited resources equals the CPM critical path (the check the screen shows as a chip)
//     determinism  the same plan levelled again gives identical dates (AIRL: the plan's order replays through plain airl())
//     NFR-003: from 2,000 activities the two checks that level the plan again are not made here: unlimited / determinism are null and
//     checks() is the promise of { unlimited, determinism } from a worker (offPage.js), the same values airlChecks / spiderChecks give here
//   withResourceLinks(project, links)  -> project with the dependencies as FS logic links flagged { rl: true } (Add as logic links, one commit)
//   withoutResourceLinks(project, pairs) -> the same links removed again (Disable)
//   replayJ12051(E, smText, order)     -> { mk, ok }   the stored 227-day order through plain airl() (engine invariant chip)
import { runSpiderLevel } from '../../analysis/parity/spiderLevel.js';
import { spiderAnalysis } from '../../analysis/parity/api.js';
import { setResourceLevelling } from './calcOptions.js';
import { offPage, BIG } from './offPage.js';

const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

export function withResourceLinks(project, links) {
  const add = new Map();
  for (const l of links) { const k = l.to; (add.get(k) || add.set(k, []).get(k)).push(l.from); }
  return { ...project, activities: project.activities.map(a => {
    const extra = (add.get(a.id) || []).filter(f => !(a.preds || []).some(p => p.id === f));
    return extra.length ? { ...a, preds: [...(a.preds || []), ...extra.map(f => ({ id: f, type: 'FS', lag: 0, rl: true }))] } : a;
  }) };
}
export function withoutResourceLinks(project, pairs) {
  const drop = new Set(pairs.map(l => l.from + '>' + l.to));
  return { ...project, activities: project.activities.map(a => ((a.preds || []).some(p => p.rl && drop.has(p.id + '>' + a.id)) ? { ...a, preds: a.preds.filter(p => !(p.rl && drop.has(p.id + '>' + a.id))) } : a)) };
}
export const storedResourceLinks = (project) => project.activities.flatMap(a => (a.preds || []).filter(p => p.rl).map(p => ({ from: p.id, to: a.id })));

export function levelResults(app) {
  const project = app.project, plan = app.leveled, E = app.E;
  if (!project || !plan || !plan.S) return null;
  const run = app.spiderRunOf ? app.spiderRunOf(plan) : null;
  return run ? spiderResults(app, project, run) : airlResults(app, project, plan, E);
}

// The blocker of every activity the AIRL placement delayed (events[].delayed > 0): the latest-finishing activity sharing a resource that overlaps the delay
// window and held the resource full on the LAST WORKING DAY before the delayed start. layers.js resourceDependencies reads the day before the start, which
// misses every delay that ends after a weekend (that day has no usage), so it is not used here.
export function airlDependencies(project, plan) {
  if (!plan || !plan.events) return [];
  const byId = new Map(project.activities.map(a => [a.id, a])), cap = Object.fromEntries((project.resources || []).map(r => [r.id, r.cap])), out = [];
  for (const ev of plan.events) {
    if (!(ev.delayed > 0)) continue;
    const a = byId.get(ev.id); if (!a) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
    let t = ev.start - 1; while (t > ev.precStart && cal && cal.isWork && !cal.isWork[t]) t--;
    const mine = Object.keys(a.req || {}).filter(k => a.req[k] > 0);
    let best = null;
    for (const b of project.activities) {
      if (b.id === a.id || plan.S[b.id] === undefined) continue;
      const sh = mine.filter(k => (b.req || {})[k] > 0); if (!sh.length) continue;
      const bs = plan.S[b.id], bf = plan.F[b.id];
      if (!(bs < ev.start && bf > ev.precStart && bf <= ev.start)) continue;
      if (!sh.some(k => ((((plan.usage || {})[k] || [])[t] || 0) + a.req[k] > (cap[k] || 0)) && bs <= t && bf > t)) continue;
      if (!best || bf > plan.F[best.id]) best = b;
    }
    if (best) out.push({ from: best.id, to: a.id });
  }
  return out;
}

function airlResults(app, project, plan, E) {
  const cal = project.calendars[project.defaultCal], byId = new Map(project.activities.map(a => [a.id, a]));
  const wdB = (s, f) => E.wdBetween(cal, s, f);
  const shared = (a, b) => Object.keys((byId.get(a) || {}).req || {}).filter(k => ((byId.get(b) || {}).req || {})[k] > 0 && byId.get(a).req[k] > 0);
  const links = airlDependencies(project, plan).map(l => ({ ...l, resource: shared(l.from, l.to).join(', '), gap: wdB(plan.F[l.from], plan.S[l.to]) }));
  const cpm = app.baseline;
  const aug = E.solveCPM(withResourceLinks(project, links));
  const rows = project.activities.map(a => {
    const tf = aug.ok ? aug.TF[a.id] : null;
    return { id: a.id, name: a.name, S: plan.S[a.id], F: plan.F[a.id], dur: a.dur, cpmTf: cpm.TF[a.id], rcTf: tf, rcCritical: tf != null && tf <= 0 && a.dur >= 0 };
  });
  const ev = new Map((plan.events || []).map(e => [e.id, e]));
  const delays = project.activities.map(a => {
    const e = ev.get(a.id); if (!e || !(e.delayed > 0)) return null;
    const l = links.find(x => x.to === a.id);
    return { id: a.id, name: a.name, delay: wdB(e.precStart, e.start), resource: l ? l.resource : '', blocker: l ? l.from : null, until: l ? plan.F[l.from] : null };
  }).filter(Boolean);
  const rcp = rows.filter(r => r.rcCritical).sort((x, y) => x.S - y.S || x.F - y.F || (x.id > y.id ? 1 : -1)).map(r => r.id);
  // assignment float: working days until the next activity using the same resource starts, never more than the RC float
  const assign = [];
  for (const a of project.activities) for (const [res, u] of Object.entries(a.req || {})) {
    if (!(u > 0) || plan.F[a.id] == null) continue;
    let next = null;
    for (const b of project.activities) if (b.id !== a.id && ((b.req || {})[res] > 0) && plan.S[b.id] >= plan.F[a.id] && (next == null || plan.S[b.id] < next)) next = plan.S[b.id];
    const row = rows.find(r => r.id === a.id), gap = next == null ? null : wdB(plan.F[a.id], next);
    assign.push({ id: a.id, res, units: u, rcTf: row.rcTf, float: gap == null ? row.rcTf : Math.min(gap, row.rcTf ?? gap) });
  }
  const cpmCrit = [...cpm.critical].sort(), dates = { S: plan.S, F: plan.F };
  return {
    mode: 'airl', unit: 'wd', project,
    finish: { wd: plan.makespanWd, day: plan.makespan }, cpm: { wd: cpm.makespanWd, day: cpm.makespan },
    links, delays, rows, rcp, assign,
    ...(project.activities.length >= BIG ? { ...LATER, checks: () => offPage('airlChecks', [project, app.order, dates, cpmCrit], () => airlChecks(E, project, app.order, dates, cpmCrit)) } : airlChecks(E, project, app.order, dates, cpmCrit)),
  };
}
const LATER = { unlimited: null, determinism: null };
/** the two checks that level the plan again; plan = { S, F } of the plan on screen, cpmCrit = the CPM critical path, sorted */
export function airlChecks(E, project, order, plan, cpmCrit) {
  // unlimited resources: AIRL equals the CPM and its RC critical path is the CPM critical path
  const capOverride = Object.fromEntries(project.resources.map(r => [r.id, 1e6]));
  const unl = E.airl(project, order, { capOverride });
  const unlLinks = airlDependencies(project, unl);
  const unlAug = E.solveCPM(withResourceLinks(project, unlLinks));
  const unlRcp = project.activities.filter(a => unlAug.ok && unlAug.TF[a.id] <= 0).map(a => a.id).sort();
  const again = E.airl(project, order);
  const same = project.activities.every(a => again.S[a.id] === plan.S[a.id] && again.F[a.id] === plan.F[a.id]);
  return {
    unlimited: { equal: unlLinks.length === 0 && JSON.stringify(unlRcp) === JSON.stringify(cpmCrit), rcp: unlRcp, cpm: cpmCrit },
    determinism: { identical: same, how: 'airl' },
  };
}

function spiderResults(app, project, run) {
  const net = run.net, pc = net.cals[net.options.projCal], U = 3600000 / net.unit;
  const a = spiderAnalysis(project);
  const rows = [...run.rows.values()].filter(r => !r.hammock).map(r => ({ id: r.code, name: r.name, S: r.S, F: r.F, dur: r.dur, cpmTf: r2(r.cpmTfH), rcTf: r2(r.rcTfH), rcCritical: r.rcCritical }));
  const links = run.links.map(l => ({ from: l.pred, to: l.succ, resource: l.resource, gap: r2(l.delayH) }));
  const delays = rows.map(r => {
    const row = run.rows.get(r.id), d = row.delay;
    if (!d || d.kind !== 'resource') return null;
    return { id: r.id, name: r.name, delay: r2((pc.idx(row.S) - pc.idx(d.from)) / U), resource: d.resourceName || d.resource, blocker: d.blocker, until: row.S };
  }).filter(Boolean);
  const rcp = rows.filter(r => r.rcCritical).sort((x, y) => x.S - y.S || x.F - y.F || (x.id > y.id ? 1 : -1)).map(r => r.id);
  const assign = [];
  net.tasks.forEach((t, i) => {
    const booked = (run.res.assigned && run.res.assigned[i]) || [];
    const row = run.rows.get(t.code); if (!row || t.type === 'hammock') return;
    for (const b of booked) {
      let next = null;
      net.tasks.forEach((t2, j) => { if (j === i) return; const r = run.rows.get(t2.code); if (!r || r.S < row.F) return; if (((run.res.assigned && run.res.assigned[j]) || []).some(x => x.res === b.res) && (next == null || r.S < next)) next = r.S; });
      const gap = next == null ? null : (pc.idx(next) - pc.idx(row.F)) / U;
      const rc = row.rcTfH;
      assign.push({ id: t.code, res: b.res, units: r2(b.units), rcTf: r2(rc), float: r2(gap == null ? rc : Math.min(gap, rc ?? gap)) });
    }
  });
  const cpmCrit = a && a.ok ? a.rows.filter(r => r.critical && !r.hammock).map(r => r.code).sort() : [];
  const ck = [project, run.options, run.picked, [...run.rows.values()].map(r => [r.code, r.S, r.F]), cpmCrit];
  return {
    mode: 'spider-rsc', unit: 'h', project,
    finish: { h: r2(run.workingH), ms: run.finish, wd: r2(run.summary.durPlanD) }, cpm: { h: r2(run.cpmWorkingH), ms: run.cpmFinish, wd: a && a.ok ? r2(a.project.durPlanD) : null },
    links, delays, rows, rcp, assign,
    ...(project.activities.length >= BIG ? { ...LATER, checks: () => offPage('spiderChecks', ck, () => spiderChecks(...ck)) } : spiderChecks(...ck)), options: run.picked ? { ...run.options, field: run.picked.field, direction: run.picked.direction } : run.options,
  };
}

/** the same two checks of a Spider RSC run: options / picked of the run, dates = [code, S, F] of its rows */
export function spiderChecks(project, options, picked, dates, cpmCrit) {
  // unlimited: every resource "do not level" (Spider's f_UseInSched = No): no dependency, the RC critical path is the CPM critical path
  const free = Object.fromEntries((project.spiderSource.resources || []).map(r => [String(r.Code), false]));
  const unl = runSpiderLevel(setResourceLevelling(project, free), options);
  const unlRcp = unl.ok ? unl.resourceCritical.slice().sort() : [];
  const again = runSpiderLevel(project, { ...options, ...(picked ? { field: picked.field, direction: picked.direction, variant: 'advance' } : {}) });
  const same = again.ok && dates.every(([code, S, F]) => { const x = again.rows.get(code); return x && x.S === S && x.F === F; });
  return {
    unlimited: { equal: unl.ok && unl.links.length === 0 && JSON.stringify(unlRcp) === JSON.stringify(cpmCrit), rcp: unlRcp, cpm: cpmCrit },
    determinism: { identical: same, how: 'spider' },
  };
}

export function replayJ12051(E, smText, order) {
  try {
    const p = E.buildFromSMText(smText, 'j12051_2.sm');
    const res = E.airl(p, order);
    const audit = E.auditSchedule(p, res);
    return { mk: res.makespan, ok: res.ok && audit.ok };
  } catch (e) { return { mk: null, ok: false, error: (e && e.message) || String(e) }; }
}

// Spider keeps the dependencies a levelling generated as links flagged f_ResourLink = Yes and not used in scheduling (f_UseInSched = No): the CPM ignores
// them, the next levelling reads them for its priority values (spiderRsc.js). Stored in the Spider source of the project (saved with the version).
const isResLink = (l) => String(l.f_ResourLink) === 'Yes';
export const spiderStoredLinks = (project) => (((project && project.spiderSource) || {}).links || []).filter(isResLink).map(l => ({ from: String(l.PredCode), to: String(l.SuccCode) }));
export function storeSpiderResourceLinks(project, links) {
  const src = project && project.spiderSource; if (!src) return project;
  const have = new Set(spiderStoredLinks(project).map(l => l.from + '>' + l.to));
  const cal = String(((src.obsCont || [])[0] || {}).Calen || '');
  const add = links.filter(l => !have.has(l.from + '>' + l.to)).map(l => ({ PredCode: l.from, SuccCode: l.to, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', ...(cal ? { Calen: cal } : {}), f_UseInSched: 'No', f_ResourLink: 'Yes' }));
  return add.length ? { ...project, spiderSource: { ...src, links: [...(src.links || []), ...add] } } : project;
}
export function dropSpiderResourceLinks(project, pairs) {
  const src = project && project.spiderSource; if (!src) return project;
  const drop = new Set(pairs.map(l => l.from + '>' + l.to));
  const links = (src.links || []).filter(l => !(isResLink(l) && drop.has(String(l.PredCode) + '>' + String(l.SuccCode))));
  return links.length === (src.links || []).length ? project : { ...project, spiderSource: { ...src, links } };
}
