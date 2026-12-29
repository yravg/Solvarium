// Generative what-if intents (GEN-010..GEN-014, PlanLab / ALICE parity): the pure half of the agent's "what if" skills. Each intent is one
// Tri-Constraint move (Custovic, Sriram & Hall 2021): precedence (links), resources (AIRL capacity / demand) or space (exclusion groups,
// time windows). applyIntent never edits the open schedule: it returns a NEW project the chat turns into a scenario, with a change set
// (scenarioOps.changeSet keys for activities, `res:<id>|add` / `res:<id>|cap` for resources), notes and caveats. Nothing is guessed: a missing
// id, resource, mode or amount answers with { ok: false, clarify } and no project. Numbers come from the engine or the sentence, never from here.
//
//   applyIntent(project, intent) -> { ok, kind, project, changeSet, notes, caveats, summary, order? } | { ok: false, kind, clarify }
//     add_resource     { name, cap?, like?, assignTo? }   a new resource row; `like` copies rate / colour / calendar (cap too when none given);
//                                                         assignTo (ids | WBS names) moves the demand of those activities from the like-resource
//     scale_resource   { res, cap }                       the capacity of an existing resource
//     resequence       { ids, groups?, mode }             chain: soft FS links in the given order (per shared resource for WBS groups), hard logic
//                                                         wins (nearest feasible order + caveat); priority: no link, the AIRL priority list
//     swap_order       { a, b }                           b runs before a: reverse a direct hard FS link, else a soft FS link; a swap hard logic forbids
//                                                         changes nothing and says why
//     parallelise      { ids }                            soft links among ids dropped, a direct hard FS between them becomes SS+0; reports the peak
//     change_method    { ids, mode, factor?, scope? }     FEAT-15: a method of the library (ext.OPT.methods, methods.js) on the scope (activity / WBS / code /
//                                                         resource / field / filter; else the ids); a more specific assignment already on the schedule
//                                                         wins and is listed; else a mode of project.ext.OPT.cfg.modes (dur / req / cost), or explicit { dur, req } multipliers
//     weather_downtime { pct, res? | cal? }               durations of the activities on that vessel / calendar x 1 / (1 - pct), rounded up; with
//                                                         opts.weather (the Weather screen's hindcast rows, FEAT-03) duration / workable share of the start month
//     compare          { whatIfs }                        handled by optRun.promptScenarios (one scenario per sentence); here a pointer
//   applyIntent(project, intent, { solve })             every result then passes the space check (FEAT-02): the exclusion groups of ext.OPT.exclusion
//                                                         (SIMOPS) are serialised with soft FS links (run gen) where the levelled plan (`solve`, default
//                                                         AIRL on the LST order) overlaps them, and time windows (domain.timeWindows) are checked;
//                                                         result.space = { groups, resolved: [{ group, a, b }], left: [{ group, a, b }], windows: [{ id, due, release, S, F }] }
//   whatIfRows(list, solve, cost) / whatIfTable(rows, labels?)  compareRows + the resource peak (+ CPM finish, + SIMOPS clashes) of each schedule, and the Markdown table
//   resourcePeaks(project, res)                         [{ res, peak, cap }] of a plan (CPM or levelled)
import * as E from '../../engine/engine.js';
import { changeSet, compareRows } from './scenarioOps.js';
import { sequenceLinks, addLinks, normalizeExclusion, exclusionViolations, resolveExclusion } from './optSoft.ts';
import { GENERATIVE_KINDS } from '../../agent/intents.ts';
import { methodsOf, findMethod, resolveMethods, methodOn, methodLabel, scopeLabel, scopeIds, normalizeMethods } from './methods.ts';

const eqi = (a?: any, b?: any) => String(a).toLowerCase() === String(b).toLowerCase();
const cloneP = (p?: any) => ({ ...p, activities: p.activities.map((a?: any) => ({ ...a, preds: (a.preds || []).map((l?: any) => ({ ...l })), req: { ...(a.req || {}) } })), resources: (p.resources || []).map((r?: any) => ({ ...r })) });
const resList = (p?: any) => (p.resources || []).map((r?: any) => r.name + ' (' + r.id + ')').join(', ');
const wbsOf = (p?: any) => [...new Set(p.activities.map((a?: any) => a.wbs).filter(Boolean))];
const no = (kind?: any, clarify?: any) => ({ ok: false, kind, clarify });
const RUN = 'gen';

export function findResource(project?: any, key?: any) {
  if (key == null || key === '') return null;
  const k = String(key).trim();
  return (project.resources || []).find((r?: any) => eqi(r.id, k)) || (project.resources || []).find((r?: any) => eqi(r.name, k)) || null;
}

/** an id token -> { kind: 'activity', ids: [id] } | { kind: 'group', label, ids } | null (WBS path, P6 WBS name, or an exact activity id). */
export function resolveGroup(project?: any, token?: any) {
  const t = String(token || '').trim();
  if (!t) return null;
  const a = project.activities.find((x?: any) => eqi(x.id, t));
  if (a) return { kind: 'activity', label: a.id, ids: [a.id] };
  const paths = wbsOf(project);
  const names = project.wbsNames || {};
  const hit = paths.filter((w?: any) => eqi(w, t) || (names[w] && eqi(names[w], t)) || w.startsWith(t + ' / '));
  if (hit.length) { const set = new Set(hit); return { kind: 'group', label: t, ids: project.activities.filter((x?: any) => set.has(x.wbs)).map((x?: any) => x.id) }; }
  return null;
}

// reachability on hard + soft logic: reaches(from, to) = a path from -> to exists
function reacher(project?: any) {
  const succ = new Map<any, any>();
  for (const a of project.activities) for (const l of a.preds || []) { if (!succ.has(l.id)) succ.set(l.id, []); succ.get(l.id).push(a.id); }
  const memo = new Map<any, any>();
  return (from?: any, to?: any) => {
    if (!memo.has(from)) { const seen = new Set<any>(); const st = [from]; while (st.length) for (const s of succ.get(st.pop()) || []) if (!seen.has(s)) { seen.add(s); st.push(s); } memo.set(from, seen); }
    return memo.get(from).has(to);
  };
}
const stripSoftAmong = (project?: any, ids?: any) => { const set = new Set(ids); return { ...project, activities: project.activities.map((a?: any) => (set.has(a.id) && (a.preds || []).some((l?: any) => l.soft && set.has(l.id)) ? { ...a, preds: a.preds.filter((l?: any) => !(l.soft && set.has(l.id))) } : a)) }; };

/** the order closest to `ids` that hard logic allows: earliest requested item whose required predecessors (among ids) are already placed */
export function feasibleOrder(project?: any, ids?: any) {
  const reach = reacher(project), out: any[] = [], left = ids.slice();
  while (left.length) {
    const i = left.findIndex((id?: any) => !left.some((o?: any) => o !== id && reach(o, id)));
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

export function resourcePeaks(project?: any, res?: any) {
  return (project.resources || []).map((r?: any) => { const u = res.usage && res.usage[r.id]; let peak = 0; if (u) for (let t = 0; t <= res.makespan && t < u.length; t++) if (u[t] > peak) peak = u[t]; return { res: r.id, peak, cap: r.cap }; });
}
const peakLine = (project?: any, res?: any) => 'Peak use: ' + resourcePeaks(project, res).filter((x?: any) => x.peak > 0).map((x?: any) => `${x.res} ${x.peak}/${x.cap}`).join(', ') + '.';
const esOrder = (project?: any, ids?: any) => { const c = E.solveCPM(project); const set = new Set(ids); return project.activities.filter((a?: any) => set.has(a.id)).sort((a?: any, b?: any) => (c.ES ? c.ES[a.id] - c.ES[b.id] : 0) || (a.id < b.id ? -1 : 1)).map((a?: any) => a.id); };

function done(kind?: any, base?: any, project?: any, extra: any = {}) {
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return no(kind, 'The change would make a logic loop (' + cpm.error + '); nothing applied.');
  const items = [...changeSet(base, project), ...(extra.resItems || [])];
  return { ok: true, kind, project, changeSet: items, notes: extra.notes || [], caveats: extra.caveats || [], summary: extra.summary || kind, ...(extra.order ? { order: extra.order } : {}), ...(extra.weather ? { weather: extra.weather } : {}) };
}

// ---------------------------------------------------------------- resources
function addResource(project?: any, it?: any) {
  const like = it.like != null && it.like !== '' ? findResource(project, it.like) : null;
  if (it.like != null && it.like !== '' && !like) return no('add_resource', `I do not know a resource called "${it.like}". The schedule has: ${resList(project)}. Which one should the new one copy?`);
  const cap = it.cap != null ? Math.round(+it.cap) : like ? like.cap : null;
  if (!(cap > 0)) return no('add_resource', `How many units (capacity) should "${it.name || 'the new resource'}" have?${like ? '' : ' Name an existing resource to copy (like: <id>) or give the capacity.'}`);
  const name = String(it.name || (like ? like.name + ' 2' : '')).trim();
  if (!name) return no('add_resource', 'What is the new resource called?');
  const taken = new Set(project.resources.map((r?: any) => r.id.toUpperCase()));
  let id = (like ? like.id : name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'RES'), k = 2;
  while (taken.has(id.toUpperCase())) id = (like ? like.id : name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'RES') + k++;
  const row = { id, name, cap, rate: like ? like.rate : 0, color: like ? like.color : '#636363', ...(like && like.cal ? { cal: like.cal } : {}) };
  const p = cloneP(project); p.resources.push(row);
  const notes = [`New resource ${name} (${id}), capacity ${cap}${like ? ', rate and calendar copied from ' + like.name : ''}.`], caveats: any[] = [];
  let moved = 0;
  if (it.assignTo != null && like) {
    const want = new Set<any>();
    for (const tok of (Array.isArray(it.assignTo) ? it.assignTo : [it.assignTo])) { const g = resolveGroup(project, tok); if (!g) return no('add_resource', `I do not know an activity or WBS called "${tok}" to assign ${name} to.`); g.ids.forEach((x?: any) => want.add(x)); }
    for (const a of p.activities) if (want.has(a.id) && a.req[like.id] > 0) { a.req[id] = a.req[like.id]; delete a.req[like.id]; moved++; }
    if (moved) notes.push(`${moved} activit${moved > 1 ? 'ies' : 'y'} moved from ${like.name} to ${name}.`);
    else caveats.push(`None of the named activities used ${like.name}; nothing moved.`);
  } else if (it.assignTo != null) caveats.push('assignTo needs a resource to copy (like); no demand moved.');
  if (!moved) caveats.push(`No activity uses ${name} yet: assign it to activities (assignTo, or "X needs 1 ${name}") or the levelled plan does not change.`);
  return done('add_resource', project, p, { notes, caveats, summary: `Add ${name} (cap ${cap})`, resItems: [{ key: 'res:' + id + '|add', id, name, kind: 'added', field: 'resource', before: null, after: name + ' cap ' + cap }] });
}
function scaleResource(project?: any, it?: any) {
  const r = findResource(project, it.res);
  if (!r) return no('scale_resource', `Which resource? I do not know "${it.res ?? ''}". The schedule has: ${resList(project)}.`);
  const cap = Math.round(+it.cap);
  if (!(cap > 0)) return no('scale_resource', `What capacity should ${r.name} have (a whole number above zero; it is ${r.cap} now)?`);
  const p = cloneP(project); p.resources.find((x?: any) => x.id === r.id).cap = cap;
  const caveats: any[] = [], over = p.activities.filter((a?: any) => (a.req || {})[r.id] > cap);
  if (over.length) caveats.push(`${over.length} activit${over.length > 1 ? 'ies' : 'y'} demand more than ${cap} ${r.name} (${over.slice(0, 5).map((a?: any) => a.id).join(', ')}): they can never be levelled at this capacity.`);
  if (cap === r.cap) caveats.push(`${r.name} already has capacity ${cap}; nothing changes.`);
  return done('scale_resource', project, p, { notes: [`${r.name}: capacity ${r.cap} -> ${cap}.`], caveats, summary: `${r.name} capacity ${cap}`, resItems: cap === r.cap ? [] : [{ key: 'res:' + r.id + '|cap', id: r.id, name: r.name, kind: 'changed', field: 'cap', before: r.cap, after: cap }] });
}

// ---------------------------------------------------------------- sequence
function resolveItems(project?: any, it?: any, kind?: any) {
  if (it.groups && it.groups.length) return { groups: it.groups.map((g?: any) => ({ label: g.label, ids: g.ids.filter((id?: any) => project.activities.some((a?: any) => a.id === id)) })) };
  const out: any[] = [];
  for (const tok of it.ids || []) { const g = resolveGroup(project, tok); if (!g) return { clarify: no(kind, `I do not know an activity or WBS called "${tok}". Use #ids from the schedule.`) }; out.push(g); }
  return { groups: out };
}
/** soft FS links that run the groups in order: per shared resource (the HLV does PLTB, then PLTF ...), ES order inside a group; the activities of the groups that
 *  demand no shared resource (P6 schedules with 0..1 resources) are ordered at the group boundary instead: every sink of group i (no successor inside it) precedes
 *  every source of group i+1 (no predecessor inside it), so the work inside a group keeps its own parallelism. Hard logic wins (a link that would loop is skipped). */
export function chainGroups(project?: any, groups?: any, run = RUN) {
  const all = groups.flatMap((g?: any) => g.ids), base = stripSoftAmong(project, all);
  const seqs: any[] = [];
  const flat = groups.flatMap((g?: any) => esOrder(base, g.ids));
  const byId = new Map(base.activities.map((a?: any) => [a.id, a]));
  const covered = new Set<any>();
  if (groups.every((g?: any) => g.ids.length === 1)) seqs.push({ label: '', ids: flat });
  else {
    for (const r of base.resources || []) { const s = flat.filter((id?: any) => ((byId as any).get(id).req || {})[r.id] > 0), set = new Set(s); if (s.length > 1 && groups.filter((g?: any) => g.ids.some((id?: any) => set.has(id))).length > 1) { seqs.push({ label: r.id, ids: s }); s.forEach((id?: any) => covered.add(id)); } }
  }
  let p = base; const links: any[] = [], skipped: any[] = [];
  const reach = reacher(base);
  for (const s of seqs) {
    for (let i = 0; i + 1 < s.ids.length; i++) if (reach(s.ids[i + 1], s.ids[i])) skipped.push(s.ids[i] + ' before ' + s.ids[i + 1]);
    const add = sequenceLinks(p, s.ids, run); links.push(...add); p = addLinks(p, add);
  }
  if (!groups.every((g?: any) => g.ids.length === 1)) { // the uncovered remainder: group boundary links
    const rest = groups.map((g?: any) => g.ids.filter((id?: any) => !covered.has(id)));
    if (rest.some((ids?: any) => ids.length)) { const b = boundaryLinks(p, rest, run); links.push(...b.links); skipped.push(...b.skipped); p = b.project; }
  }
  return { project: p, links, seqs, skipped };
}
/** sinks of group i -> sources of group i+1 as soft FS links, with an incremental reachability check (no loop, no redundant link) */
function boundaryLinks(project?: any, groups?: any, run?: any) {
  const succ = new Map<any, any>(), inSet = groups.map((ids?: any) => new Set(ids)), byId = new Map(project.activities.map((a?: any) => [a.id, a]));
  for (const a of project.activities) for (const l of a.preds || []) { if (!succ.has(l.id)) succ.set(l.id, []); succ.get(l.id).push(a.id); }
  const reaches = (from?: any, to?: any) => { const seen = new Set([from]), st = [from]; while (st.length) for (const n of succ.get(st.pop()) || []) { if (n === to) return true; if (!seen.has(n)) { seen.add(n); st.push(n); } } return false; };
  const sinks = (i?: any) => groups[i].filter((id?: any) => !(succ.get(id) || []).some((s?: any) => inSet[i].has(s)));
  const sources = (i?: any) => groups[i].filter((id?: any) => !((byId as any).get(id).preds || []).some((l?: any) => inSet[i].has(l.id)));
  const links: any[] = [], skipped: any[] = [];
  for (let i = 0; i + 1 < groups.length; i++) {
    if (!groups[i].length || !groups[i + 1].length) continue;
    let bad = 0;
    for (const from of sinks(i)) for (const to of sources(i + 1)) {
      if (reaches(from, to)) continue;
      if (reaches(to, from)) { bad++; continue; }
      links.push({ from, to, type: 'FS', lag: 0, soft: true, run }); if (!succ.has(from)) succ.set(from, []); succ.get(from).push(to);
    }
    if (bad) skipped.push(`${bad} pair${bad > 1 ? 's' : ''} of group ${i + 1} before group ${i + 2}`);
  }
  return { project: addLinks(project, links), links, skipped };
}
function resequence(project?: any, it?: any) {
  if (!it.ids || it.ids.length < 2) return no('resequence', 'Give the order as two or more activities or WBS groups, e.g. "sequence #A, #B, #C".');
  const r = resolveItems(project, it, 'resequence'); if (r.clarify) return r.clarify;
  const singles = r.groups.every((g?: any) => g.kind === 'activity' || g.ids.length === 1);
  const mode = it.mode === 'priority' ? 'priority' : 'chain';
  const caveats: any[] = [], notes: any[] = [];
  if (singles) {
    const ids = r.groups.map((g?: any) => g.ids[0]), feas = feasibleOrder(project, ids);
    if (feas.join() !== ids.join()) caveats.push(`Hard logic already orders some of these (${ids.join(' > ')} is not possible); the nearest feasible order is ${feas.join(' > ')}.`);
    if (mode === 'priority') {
      const rest = E.makeOrder(project, 'LST').filter((id?: any) => !feas.includes(id));
      return done('resequence', project, project, { notes: ['Priority order only: no link changes; the levelling places ' + feas.join(', ') + ' first.'], caveats, summary: 'Priority ' + feas.join(' > '), order: [...feas, ...rest] });
    }
    const c = chainGroups(project, feas.map((id?: any) => ({ label: id, ids: [id] })));
    notes.push(c.links.length ? `${c.links.length} soft FS link${c.links.length > 1 ? 's' : ''} added (run ${RUN}): ${c.links.map((l?: any) => l.from + ' > ' + l.to).join(', ')}.` : 'The logic already runs them in this order; no link added.');
    return done('resequence', project, c.project, { notes, caveats, summary: 'Sequence ' + feas.join(' > '), order: feas });
  }
  const c = chainGroups(project, r.groups);
  if (c.skipped.length) caveats.push('Hard logic forbids: ' + c.skipped.join(', ') + '; those pairs keep their logic.');
  notes.push(...c.seqs.map((s?: any) => (s.label ? s.label + ': ' : 'Order: ') + s.ids.join(' > ')));
  notes.push(`${c.links.length} soft FS link${c.links.length === 1 ? '' : 's'} added (run ${RUN}); hard logic untouched.`);
  return done('resequence', project, c.project, { notes, caveats, summary: 'Sequence ' + r.groups.map((g?: any) => g.label).join(' > ') });
}
function swapOrder(project?: any, it?: any) {
  if (!it.a || !it.b) return no('swap_order', 'Which two activities? Say "do #X before #Y".');
  const A = resolveGroup(project, it.a), B = resolveGroup(project, it.b);
  if (!A || !B) return no('swap_order', `I do not know "${!A ? it.a : it.b}". Use #ids or WBS names from the schedule.`);
  if (A.ids.length > 1 || B.ids.length > 1) { const r = resequence(project, { ids: [it.b, it.a], groups: [B, A], mode: 'chain' }); return r.ok ? { ...r, kind: 'swap_order', summary: `${B.label} before ${A.label}` } : r; }
  const a = A.ids[0], b = B.ids[0], reach = reacher(project), caveats: any[] = [], notes: any[] = [];
  let p = stripSoftAmong(project, [a, b]);
  const succB = p.activities.find((x?: any) => x.id === b), direct = (succB.preds || []).find((l?: any) => l.id === a && !l.soft);
  if (direct) {
    const q = { ...p, activities: p.activities.map((x?: any) => (x.id === b ? { ...x, preds: x.preds.filter((l?: any) => l !== direct) } : x.id === a ? { ...x, preds: [...x.preds, { id: b, type: direct.type || 'FS', lag: direct.lag || 0 }] } : x)) };
    if (!E.solveCPM(q).ok) { caveats.push(`Reversing ${a} > ${b} would close a loop; nothing changed.`); return done('swap_order', project, project, { caveats, summary: `${b} before ${a}` }); }
    caveats.push(`The hard link ${a} > ${b} (${direct.type || 'FS'}${direct.lag ? (direct.lag > 0 ? '+' : '') + direct.lag : ''}) is reversed to ${b} > ${a}: review that the logic still means what it should.`);
    return done('swap_order', project, q, { caveats, notes, summary: `${b} before ${a}` });
  }
  if (reach(a, b)) { caveats.push(`Hard logic runs ${a} before ${b} through other activities; ${b} cannot go first. Nothing changed.`); return done('swap_order', project, project, { caveats, summary: `${b} before ${a}` }); }
  if (reach(b, a)) { notes.push(`${b} already runs before ${a}; no link added.`); return done('swap_order', project, p, { notes, summary: `${b} before ${a}` }); }
  const l = { from: b, to: a, type: 'FS', lag: 0, soft: true, run: RUN };
  notes.push(`Soft FS link ${b} > ${a} added (run ${RUN}).`);
  return done('swap_order', project, addLinks(p, [l]), { notes, summary: `${b} before ${a}` });
}
function parallelise(project?: any, it?: any) {
  if (!it.ids || it.ids.length < 2) return no('parallelise', 'Which activities should overlap? Name two or more, e.g. "run #A and #B in parallel".');
  const r = resolveItems(project, it, 'parallelise'); if (r.clarify) return r.clarify;
  const ids = [...new Set(r.groups.flatMap((g?: any) => g.ids))], set = new Set(ids);
  if (ids.length < 2) return no('parallelise', 'That is one activity; name two or more to run in parallel.');
  const stripped = stripSoftAmong(project, ids), caveats: any[] = [], notes: any[] = [];
  const soft = project.activities.reduce((n?: any, a?: any) => n + (set.has(a.id) ? (a.preds || []).filter((l?: any) => l.soft && set.has(l.id)).length : 0), 0);
  if (soft) notes.push(`${soft} soft sequence link${soft > 1 ? 's' : ''} among them removed.`);
  const p = { ...stripped, activities: stripped.activities.map((a?: any) => {
    if (!set.has(a.id)) return a;
    const preds = (a.preds || []).map((l?: any) => (set.has(l.id) && (l.type || 'FS') === 'FS' ? (caveats.push(`Hard link ${l.id} > ${a.id} FS becomes SS${l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '+0'} so they may overlap; the logic still says ${l.id} starts first.`), { ...l, type: 'SS' }) : l));
    return { ...a, preds };
  }) };
  const res = E.airl(p, E.makeOrder(p, 'LST'));
  if (res.ok) { notes.push(peakLine(p, res)); const shared = project.resources.filter((x?: any) => ids.filter((id?: any) => (p.activities.find((a?: any) => a.id === id).req || {})[x.id] > 0).length > 1 && resourcePeaks(p, res).find((k?: any) => k.res === x.id).peak >= x.cap); if (shared.length) caveats.push(`They share ${shared.map((x?: any) => x.name).join(', ')} at full capacity: the levelling may still run them one after the other.`); }
  return done('parallelise', project, p, { notes, caveats, summary: 'Parallel ' + ids.join(', ') });
}

// ---------------------------------------------------------------- method and weather
function changeMethod(project?: any, it?: any) {
  if (it.scope && it.scope.kind && !it.factor) { const sc = scopeIds(project, it.scope); if (sc.length) it = { ...it, ids: sc, groups: null }; } // FEAT-15: the scope decides the activities
  if (!it.ids || !it.ids.length) return no('change_method', 'Which activities should change method? Name them with #, a WBS (WBS 1.2), a code, a resource or a saved filter.');
  const r = resolveItems(project, it, 'change_method'); if (r.clarify) return r.clarify;
  const ids = [...new Set(r.groups.flatMap((g?: any) => g.ids))];
  const want0 = String(it.mode || '').trim(), lib = methodsOf(project), libM = !it.factor && findMethod(lib.library, want0);
  if (libM) return libraryMethod(project, it, ids, libM);
  const modes = ((project.ext || {}).OPT || {}).cfg?.modes || {}, want = want0.toLowerCase();
  const defined = [...new Set([...(Object.values(modes) as any[]).flat().map((m?: any) => String(m.name || '').toLowerCase()), ...lib.library.map((m?: any) => m.name)].filter(Boolean))];
  const f = it.factor && (it.factor.dur != null || it.factor.req != null) ? { dur: it.factor.dur != null ? +it.factor.dur : 1, req: it.factor.req != null ? +it.factor.req : 1 } : null;
  if (!want && !f) return no('change_method', `Which method? ${defined.length ? 'Defined: ' + defined.join(', ') + '.' : 'No method is defined on this schedule (ext.OPT.cfg.modes): say the multipliers instead, e.g. "duration x0.8, demand x1.5".'}`);
  const pick = (id?: any) => { const list = modes[id] || []; const i = list.findIndex((m?: any, k?: any) => eqi(m.name || '', want) || String(k + 1) === want); return i >= 0 ? { ...list[i], index: i + 1 } : null; };
  const hits = ids.map((id?: any) => [id, pick(id)]);
  if (!f && !hits.some(([, m]: any) => m)) return no('change_method', `No "${want}" method is defined on ${ids.join(', ')}. ${defined.length ? 'Defined methods: ' + defined.join(', ') + '.' : 'Define modes in the Optimiser levers (ext.OPT.cfg.modes) or say the multipliers, e.g. "duration x0.8, demand x1.5".'}`);
  const p = cloneP(project), notes: any[] = [], caveats: any[] = []; let cost = 0;
  for (const [id, m] of hits) {
    const a = p.activities.find((x?: any) => x.id === id);
    if (m) { a.dur = m.dur != null ? m.dur : a.dur; if (m.req) a.req = { ...m.req }; cost += m.cost || 0; notes.push(`${id}: method ${m.name || m.index} (dur ${m.dur}${m.cost ? ', cost ' + m.cost : ''}).`); }
    else if (f) { if (a.dur > 0) a.dur = Math.max(1, Math.ceil(a.dur * f.dur)); for (const k of Object.keys(a.req)) a.req[k] = Math.max(0, Math.round(a.req[k] * f.req)); }
    else caveats.push(`${id} has no "${want}" method; left as is.`);
  }
  if (f) notes.push(`Multipliers applied: duration x${f.dur} (rounded up), demand x${f.req}.`);
  if (cost) notes.push(`Method cost: ${cost} (ext.OPT.cfg).`);
  for (const a of p.activities) for (const [k, v] of (Object.entries(a.req) as [string, any][])) { const r0 = p.resources.find((x?: any) => x.id === k); if (r0 && v > r0.cap) caveats.push(`${a.id} now demands ${v} ${r0.name}, above the capacity ${r0.cap}: it can never be levelled unless the capacity grows.`); }
  return done('change_method', project, p, { notes, caveats, summary: `Method ${want || 'x'} on ${ids.join(', ')}` });
}
// FEAT-15: a library method on a scope. The new assignment joins the stored ones and the specificity rule decides (activity > code / filter / resource /
// field > WBS): the activities a more specific stored assignment holds keep their method and are named. The scenario keeps the assignment
// (ext.OPT.methods), so merging it back carries the choice.
function libraryMethod(project?: any, it?: any, ids?: any, m?: any) {
  const lib = methodsOf(project), scope = it.scope && it.scope.kind ? it.scope : { kind: 'activity', ids };
  const keep = lib.assign.filter((a?: any) => JSON.stringify(a.scope) !== JSON.stringify(scope)); // the same scope is replaced, not overruled
  const mine = { id: 'whatif', scope, method: m.id }, { byAct, conflicts } = resolveMethods(project, [...keep, mine], { library: lib.library });
  const won = ids.filter((id?: any) => byAct[id] && byAct[id].assign === mine), lost = ids.filter((id?: any) => byAct[id] && byAct[id].assign !== mine);
  if (!won.length) return no('change_method', `Method ${m.name} cannot take ${scopeLabel(project, scope)}: a more specific assignment holds every activity (${lost.slice(0, 6).join(', ')}).`);
  const set = new Set(won), notes: any[] = [], caveats: any[] = [];
  let cost = 0, same = 0;
  const p0 = cloneP(project);
  const p = { ...p0, activities: p0.activities.map((a?: any) => { if (!set.has(a.id)) return a; if (a.method === m.id) { same++; return a; } cost += m.cost || 0; return methodOn(a, m); }) };
  const methods = normalizeMethods({ library: lib.library, assign: [...keep, { scope, method: m.id }] }, p);
  p.ext = { ...(p.ext || {}), OPT: { ...((p.ext || {}).OPT || {}), methods: { library: methods.library, assign: methods.assign } } };
  notes.push(`Method ${m.name} (${methodLabel(m)}) on ${scopeLabel(project, scope)}: ${won.length} activit${won.length > 1 ? 'ies' : 'y'}${same ? `, ${same} already on it` : ''}.`);
  if (cost) notes.push(`Method cost: ${cost > 0 ? '+' : ''}${cost} (${m.cost} per activity).`);
  if (lost.length) caveats.push(`${lost.length} activit${lost.length > 1 ? 'ies keep their' : 'y keeps its'} method from a more specific assignment: ` + lost.slice(0, 8).map((id?: any) => `${id} (${byAct[id].method.name}, ${byAct[id].assign.scope.kind})`).join(', ') + (lost.length > 8 ? ', …' : '') + '.');
  const tie = conflicts.filter((c?: any) => set.has(c.id) && c.tie);
  if (tie.length) caveats.push(`${tie.length} activit${tie.length > 1 ? 'ies are' : 'y is'} covered by another assignment of the same rank; the newest (this one) wins.`);
  if (m.simops) caveats.push(`SIMOPS: ${m.simops}`);
  for (const a of p.activities) if (set.has(a.id)) for (const [k, v] of (Object.entries(a.req || {}) as [string, any][])) { const r0 = p.resources.find((x?: any) => x.id === k); if (r0 && v > r0.cap) caveats.push(`${a.id} now demands ${v} ${r0.name}, above the capacity ${r0.cap}: it can never be levelled unless the capacity grows.`); }
  return done('change_method', project, p, { notes, caveats, summary: `Method ${m.name} on ${scopeLabel(project, scope)}` });
}
// FEAT-03: weather = { perAct: { actId: [12 workable shares] }, startMonth(actId) -> 0..11 | null, source? } from the Weather screen (risk/weather.js
// wxPerAct over the version's hindcast and operation limits). An activity with a row is stretched by 1 / workable share of its start month;
// the others keep the planner's percentage, and the notes say which is which.
function weatherDowntime(project?: any, it?: any, weather: any = null) {
  const pct = +it.pct, per = (weather && weather.perAct) || {};
  if (!(pct > 0 && pct < 100)) return no('weather_downtime', 'What share of the time is lost (a percentage above 0 and below 100)?');
  let acts: any, label: any;
  if (it.res) { const r = findResource(project, it.res); if (!r) return no('weather_downtime', `Which vessel or crew? I do not know "${it.res}". The schedule has: ${resList(project)}.`); acts = project.activities.filter((a?: any) => (a.req || {})[r.id] > 0); label = r.name; }
  else { const cal = it.cal || project.defaultCal; if (!project.calendars || !project.calendars[cal]) return no('weather_downtime', `Which calendar? "${cal}" is not one of ${Object.keys(project.calendars || {}).join(', ')}.`); acts = project.activities.filter((a?: any) => (a.cal || project.defaultCal) === cal); label = 'calendar ' + cal; }
  const f = 1 / (1 - pct / 100), set = new Set(acts.filter((a?: any) => a.dur > 0).map((a?: any) => a.id));
  if (!set.size) return no('weather_downtime', `No activity with a duration uses ${label}; nothing to inflate.`);
  const hc = new Map<any, any>();
  for (const id of set) { const row = per[(id as any)], m = row && weather.startMonth ? weather.startMonth(id) : null, w = row && m != null ? row[m] : null; if (w != null && w > 0.02) hc.set(id, { m, w }); }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = { ...project, activities: project.activities.map((a?: any) => (!set.has(a.id) ? a : hc.has(a.id) ? { ...a, dur: Math.ceil(a.dur / hc.get(a.id).w) } : { ...a, dur: Math.ceil(a.dur * f) })) };
  if (hc.size) {
    const src = weather.source && weather.source.dataset ? ` (${weather.source.dataset}${weather.source.location ? ', ' + weather.source.location : ''})` : '';
    const notes = [`Hindcast${src}: ${hc.size} of ${set.size} activit${set.size > 1 ? 'ies' : 'y'} on ${label} take duration / workable share of their start month, from their own Hs / Tp limits: ` + [...hc].slice(0, 6).map(([id, x]: any) => `${id} ${MON[x.m]} ${Math.round(x.w * 100)}% -> x${Math.round(1000 / x.w) / 1000}`).join(', ') + (hc.size > 6 ? ', …' : '') + '.'];
    if (hc.size < set.size) notes.push(`${set.size - hc.size} without a limit or hindcast row keep the ${pct}% downtime (x${Math.round(f * 1000) / 1000}).`);
    return done('weather_downtime', project, p, { notes, caveats: ['Workable share by start month is the Weather screen data; waiting for a full weather window (P50 / P90) is in the Risk Monte Carlo, not here.'], summary: `${pct}% downtime on ${label} (hindcast where stored)`, weather: { hindcast: hc.size, percent: set.size - hc.size } });
  }
  const notes = [`${pct}% downtime on ${label}: ${set.size} activit${set.size > 1 ? 'ies' : 'y'} take 1 / (1 - ${pct / 100}) = x${Math.round(f * 1000) / 1000} longer, rounded up to whole days on the engine day grid (durations, not calendar exceptions: the engine calendar takes fixed non-working days, not a random share of them).`];
  const caveats = ['A percentage spreads the lost time evenly over every activity; a monsoon window is better modelled as calendar exceptions (fixed non-working days) when the dates are known.'];
  return done('weather_downtime', project, p, { notes, caveats, summary: `${pct}% downtime on ${label}` });
}

export function applyIntent(project?: any, intent?: any, opts: any = {}) {
  const kind = intent && intent.kind;
  if (!project || !GENERATIVE_KINDS.includes(kind)) return no(kind, `Unknown what-if kind "${kind}". I can: ${GENERATIVE_KINDS.join(', ')}.`);
  const r = applyKind(project, intent, opts);
  return r.ok ? enforceSpace(project, r, opts.solve) : r;
}

// ---------------------------------------------------------------- space (FEAT-02): exclusion groups and time windows on every single what-if
const levelLST = (q?: any) => E.airl(q, E.makeOrder(q, 'LST'));
const windowMisses = (tw?: any, s?: any) => (Object.entries(tw || {}) as [string, any][]).filter(([id, w]: any) => s.F && s.F[id] != null && ((w.due != null && s.F[id] > w.due) || (w.release != null && s.S[id] < w.release))).map(([id, w]: any) => ({ id, due: w.due ?? null, release: w.release ?? null, S: s.S[id], F: s.F[id] }));
/** r = an applyIntent result; the scenario project gets soft FS links (run gen) that serialise each SIMOPS clash of its levelled plan, never a hard-logic change */
export function enforceSpace(base?: any, r?: any, solve = levelLST) {
  const p0 = r.project, groups = normalizeExclusion(((p0.ext || {}).OPT || {}).exclusion, p0), tw = (p0.domain && p0.domain.timeWindows) || null;
  if (!groups.length && !tw) return r;
  let p = p0, resolved: any[] = [], left: any[] = [], sched = solve(p0);
  if (groups.length && sched && sched.ok !== false) {
    const v0 = exclusionViolations(groups, sched as any);
    if (v0.length) {
      const ex = resolveExclusion(p0, groups, solve, RUN, [], false);
      if (E.solveCPM(ex.project).ok) {
        p = ex.project; sched = ex.schedule; left = ex.violations;
        const still = new Set(left.map((x?: any) => x.a + '|' + x.b));
        resolved = v0.filter((x?: any) => !still.has(x.a + '|' + x.b));
      } else left = v0;
    }
  }
  const windows = tw && sched && sched.ok !== false ? windowMisses(tw, sched) : [];
  const items = p === p0 ? r.changeSet : [...changeSet(base, p), ...r.changeSet.filter((c?: any) => String(c.key).startsWith('res:'))];
  return { ...r, project: p, changeSet: items, space: { groups: groups.length, resolved, left, windows } };
}

function applyKind(project?: any, intent?: any, opts: any = {}) {
  const kind = intent.kind;
  switch (kind) {
    case 'add_resource': return addResource(project, intent);
    case 'scale_resource': return scaleResource(project, intent);
    case 'resequence': return resequence(project, intent);
    case 'swap_order': return swapOrder(project, intent);
    case 'parallelise': return parallelise(project, intent);
    case 'change_method': return changeMethod(project, intent);
    case 'weather_downtime': return weatherDowntime(project, intent, opts.weather);
    case 'mc_what_if': return no('mc_what_if', 'A Monte Carlo what-if is a risk run, not a scenario: ask it on its own, for example "what if there is weather risk with about 10% downtime on the overall schedule, give P50/P80/P90".');
    default: return no('compare', 'Say "Compare: A vs B" with one what-if per side; each becomes a scenario.');
  }
}

// ---------------------------------------------------------------- the comparison table (finish, delta, cost, peak)
// solve(project) -> { makespan, res, cpm? }: `cpm` (the CPM finish) is listed next to the finish when the rows are scored on a levelled plan (FEAT-01).
// The SIMOPS column (clashes of the exclusion groups in each row's plan, and how many the what-if serialised) shows only when the schedule has exclusion groups.
export function whatIfRows(list?: any, solve?: any, cost: any = null) {
  const solved = list.map((x?: any) => solve(x.project, x.order)); // order: a priority what-if (resequence mode priority) levels on its own order
  const rows = compareRows(list.map((x?: any, i?: any) => ({ name: x.name, project: i })), (i?: any) => solved[i], (cost ? (i?: any, res?: any) => cost(list[i].project, res) : null) as any);
  return rows.map((r?: any, i?: any) => {
    const s = solved[i], pk = s.res && s.res.usage ? resourcePeaks(list[i].project, s.res).filter((x?: any) => x.peak > 0).sort((a?: any, b?: any) => b.peak / b.cap - a.peak / a.cap || (a.res < b.res ? -1 : 1))[0] : null;
    const groups = normalizeExclusion((((list[i].project || {}).ext || {}).OPT || {}).exclusion, list[i].project), sp = list[i].space;
    const clashes = groups.length && s.res && s.res.S ? exclusionViolations(groups, s.res).length : null;
    return { ...r, peak: pk ? `${pk.res} ${pk.peak}/${pk.cap}` : '', ...(s.cpm != null ? { cpm: s.cpm } : {}), ...(clashes != null ? { clashes, resolved: sp ? sp.resolved.length : 0 } : {}) };
  });
}
const TABLE_EN = { scenario: 'Scenario', finish: 'Finish', change: 'Change (days)', cost: 'Cost', peak: 'Peak use', cpm: 'CPM finish', space: 'SIMOPS clashes', resolved: '{n} serialised' };
export function whatIfTable(rows?: any, labels = TABLE_EN) {
  const L = { ...TABLE_EN, ...labels }, sign = (d?: any) => (d > 0 ? '+' : '') + d, withCpm = rows.some((r?: any) => r.cpm != null && r.cpm !== r.finish), withSpace = rows.some((r?: any) => r.clashes != null);
  const head = [L.scenario, L.finish, L.change, L.cost, L.peak, ...(withCpm ? [L.cpm] : []), ...(withSpace ? [L.space] : [])];
  const space = (r?: any) => (r.clashes == null ? '' : String(r.clashes) + (r.resolved ? ' (' + L.resolved.replace('{n}', r.resolved) + ')' : ''));
  return ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---|').join(''), ...rows.map((r?: any, i?: any) => `| ${r.name} | ${r.finish} | ${i ? sign(r.delta) : ''} | ${r.cost == null ? '' : Math.round(r.cost)} | ${r.peak || ''} |` + (withCpm ? ` ${r.cpm ?? ''} |` : '') + (withSpace ? ` ${space(r)} |` : ''))].join('\n');
}
