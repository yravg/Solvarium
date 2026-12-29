// Crews (multi-resources), skill pools and teams (F51). Pure; every writer returns a new project ({ project, ... }) or { error }.
//
// Where it lives:
//   * Spider source: crews = resourcesMults (ContentCodes "units code R|P load |..."), their use = assignsResourcesMults, skill pools = resourcesSkills
//     (ContentCodes "R code load |...": the ORDER is the member priority; the Spider levelling takes the first member in that order that fits, the members
//     the activity is itself assigned to first). The levelling reads exactly these tables (analysis/parity/spiderRsc.js readSpiderResourceModel), so a
//     change here changes the levelled plan. Crew demand is not mirrored into the day grid (the importer does not either).
//   * a project without a Spider source: crews and their use live in ext.F51 and EXPAND into the whole-unit demand (activity.req) the day grid books;
//     ext.F51.contrib remembers what each crew added to each activity so a crew edit changes exactly that part.
//   * data no engine reads (skill type By Quantity / By Productivity, productivity per member, team parameters) lives in ext.F51 in every case.
import { srcOf, extOf, withExt, readResources, readAssignments, rollup, hoursPerDay, activityHours, volumeOf, num, str, round6, parseKey } from './resModel.js';
import { parseContentCodes } from '../../analysis/parity/spiderRsc.ts';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';

const clone = (x: any) => JSON.parse(JSON.stringify(x));
const fresh = (p: any) => !!srcOf(p) && p.spiderFp !== undefined && p.spiderFp === spiderFingerprint(p) && p.spiderFpR === spiderResourceFingerprint(p);
const stamp = (p: any, was: boolean) => { if (was) { p.spiderFp = spiderFingerprint(p); p.spiderFpR = spiderResourceFingerprint(p); } return p; };
const f51 = (p: any) => clone(extOf(p, 'F51') || { v: 1 });
const CODE = /^[A-Za-z0-9_.~-]{1,24}$/;
const contentOf = (members: any[]) => members.map(m => `${round6(m.units)} ${m.code} ${m.kind} ${round6(m.load == null ? 100 : m.load)}`).join(' |');

// ------------------------------------------------------------------------------------------------------------ reading
/** every crew: { code, name, members: [{ kind: 'R' | 'P', code, name, units, load, perHour }], costDay, costHour, usedBy: [activity ids], store: 'spider' | 'ext' } */
export function readCrews(project: any) {
  const src = srcOf(project), res = new Map<string, any>(readResources(project).map((r: any) => [r.id, r])), hpd = hoursPerDay(project, project.defaultCal);
  const skills = new Map<string, any>(readSkills(project).map((s: any) => [s.code, s]));
  const decorate = (code: string, name: string, members: any[], usedBy: string[], store: string) => {
    const ms = members.map(m => {
      const rid = m.kind === 'P' ? ((skills.get(m.code) || {}).resolves || [])[0] : m.code;
      return { ...m, name: m.kind === 'P' ? ((skills.get(m.code) || {}).name || m.code) : (res.get(m.code) || {}).name || m.code, perHour: ((res.get(rid) || {}).perHour || 0) };
    });
    const costHour = ms.reduce((s, m) => s + m.units * m.load / 100 * m.perHour, 0);
    return { code, name, members: ms, costHour, costDay: costHour * hpd, usedBy, store, imported: false };
  };
  if (src) {
    const use = new Map<string, string[]>();
    for (const r of src.assignsResourcesMults || []) { const k = str(r.Code); if (!use.has(k)) use.set(k, []); if (!use.get(k)!.includes(str(r.OperCode))) use.get(k)!.push(str(r.OperCode)); }
    const made = new Set((extOf(project, 'F51') || {}).added || []); // crews made in the app; the others came with the imported file
    return (src.resourcesMults || []).map((m: any) => ({ ...decorate(str(m.Code), str(m.Name, m.Code), parseContentCodes(m.ContentCodes), use.get(str(m.Code)) || [], 'spider'), imported: !made.has(str(m.Code)) && !/~\d+$/.test(str(m.Code)) }));
  }
  const x = extOf(project, 'F51') || {}, use = x.use || {};
  return (x.crews || []).map((c: any) => decorate(c.code, c.name, (c.members || []).map((m: any) => ({ kind: m.kind || 'R', code: m.code, units: num(m.units, 1), load: m.load == null ? 100 : num(m.load, 100) })), Object.keys(use).filter(a => (use[a] || []).includes(c.code)), 'ext'));
}

/**
 * skill pools: { code, name, type: 'quantity' | 'productivity', members: [{ res, name, priority (1 = first), load, prod (volume per hour | null), perHour }], resolves: [resource ids in resolution order] }
 * Resolution order (the order the Spider levelling tries the members): priority, then the additional field when the project asks for one (skillOrder), then cost per hour
 * (the cheaper first), then the order given.
 */
export function readSkills(project: any) {
  const src = srcOf(project), res = new Map<string, any>(readResources(project).map((r: any) => [r.id, r]));
  const x = extOf(project, 'F51') || {}, meta = x.skills || {}, byField = fieldCmp(project, res);
  const decorate = (code: string, name: string, list: any[], store: string) => {
    const m = meta[code] || {}, prods = m.prod || {};
    let members = list.map((it, i) => ({ res: it.code, name: (res.get(it.code) || {}).name || it.code, priority: (m.prio && m.prio[it.code]) != null ? num(m.prio[it.code], i + 1) : i + 1, load: it.load, prod: prods[it.code] != null ? num(prods[it.code]) : null, perHour: (res.get(it.code) || {}).perHour || 0, order: i }));
    members = members.sort((a, b) => a.priority - b.priority || byField(a.res, b.res) || a.perHour - b.perHour || a.order - b.order);
    return { code, name, type: m.type === 'productivity' ? 'productivity' : 'quantity', members: members.map(({ order, ...rest }) => rest), resolves: members.map(o => o.res), store };
  };
  if (src) return (src.resourcesSkills || []).map((s: any) => decorate(str(s.Code), str(s.Name, s.Code), parseContentCodes(s.ContentCodes).filter((i: any) => i.kind === 'R'), 'spider'));
  return (x.skillList || []).map((s: any) => decorate(s.code, s.name, (s.members || []).map((r: any) => ({ code: r, load: 100 })), 'ext'));
}

/**
 * The priority order of the members of a skill beyond the resource's own priority (Spider PRIORPOOL / PRIORPOOLFIELD / POOLORDERASC): { use, field: 'code' | 'name', asc }.
 * ASSUMED: the docs name "an additional field" without listing the fields; the resource Code and Name are the ones this model holds.
 */
export const skillOrder = (project: any) => { const o = (extOf(project, 'F51') || {}).skillOrder || {}; return { use: !!o.use, field: o.field === 'name' ? 'name' : 'code', asc: o.asc !== false }; };
const fieldCmp = (project: any, res: Map<string, any>) => {
  const o = skillOrder(project); if (!o.use) return () => 0;
  const key = (id: string) => (o.field === 'name' ? str((res.get(id) || {}).name, id) : id);
  return (a: string, b: string) => key(a).localeCompare(key(b), undefined, { numeric: true }) * (o.asc ? 1 : -1);
};

/** where a crew or a skill is used: [{ act, name, wd, via: 'crew' | 'skill' | 'crew+skill', crew?, team? }] */
export function whereUsed(project: any, kind: string, code: string) {
  const out: any[] = [], byAct = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), crews = readCrews(project);
  const x11 = (extOf(project, 'F11') || {}).asg || {};
  const push = (act: string, via: string, crew: string) => { const a = byAct.get(act); if (!a || out.some(o => o.act === act && o.via === via && o.crew === crew)) return; out.push({ act, name: a.name, wd: a.dur, via, crew, team: str((x11[`${act}|c|${crew || code}`] || {}).team) }); };
  if (kind === 'crew') { const c = crews.find((k: any) => k.code === code); for (const a of (c ? c.usedBy : [])) push(a, 'crew', code); }
  if (kind === 'skill') for (const c of crews) if (c.members.some((m: any) => m.kind === 'P' && m.code === code)) for (const a of c.usedBy) push(a, 'skill', c.code);
  return out;
}

// ------------------------------------------------------------------------------------------------------------ crew writers
const checkMembers = (project: any, members: any) => {
  const ids = new Set(project.resources.map((r: any) => r.id)), skills = new Set(readSkills(project).map((s: any) => s.code));
  if (!Array.isArray(members) || !members.length) return 'members';
  for (const m of members) {
    if (!(Number.isFinite(+m.units) && +m.units > 0)) return 'units';
    const l = m.load == null || m.load === '' ? 100 : +m.load;
    if (!(Number.isFinite(l) && l > 0 && l <= 100)) return 'load';
    if ((m.kind || 'R') === 'P' ? !skills.has(m.code) : !ids.has(m.code)) return 'member';
  }
  return null;
};
const norm = (members: any[]) => members.map(m => ({ kind: m.kind || 'R', code: str(m.code), units: +m.units, load: m.load == null || m.load === '' ? 100 : +m.load }));
/** demand a crew adds to one activity (whole resources only; a skill member is left to the levelling): { resource: units } */
export const crewDemand = (members: any[]) => { const d: Record<string, number> = {}; for (const m of members) if (m.kind === 'R') d[m.code] = (d[m.code] || 0) + m.units * m.load / 100; return d; };

/** the activity-by-activity effect of changing a crew's members: [{ act, name, wd, before: { res: units }, after: { res: units }, costBefore, costAfter }] and the total */
export function crewChangeList(project: any, code: string, members: any[], { only = null }: { only?: Set<string> | null } = {}) {
  const crew = readCrews(project).find((c: any) => c.code === code); if (!crew) return { rows: [], total: 0 };
  const res = new Map<string, any>(readResources(project).map((r: any) => [r.id, r])), byAct = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const before = crewDemand(crew.members), after = crewDemand(norm(members));
  const cost = (d: Record<string, number>, durH: number) => Object.entries(d).reduce((s, [r, u]) => s + u * durH * ((res.get(r) || {}).perHour || 0), 0);
  const rows = crew.usedBy.filter((a: string) => !only || only.has(a)).map((a: string) => {
    const act = byAct.get(a), h = act ? activityHours(project, act) : 0;
    return { act: a, name: act ? act.name : a, wd: act ? act.dur : 0, durH: h, before, after, costBefore: cost(before, h), costAfter: cost(after, h) };
  });
  return { rows, total: rows.reduce((s: number, r: any) => s + r.costAfter - r.costBefore, 0) };
}

const addContrib = (x: any, act: string, crew: string, d: Record<string, number>) => { x.contrib = x.contrib || {}; x.contrib[act] = x.contrib[act] || {}; x.contrib[act][crew] = d; };
const applyDelta = (project: any, act: string, oldD: Record<string, number>, newD: Record<string, number>) => ({ ...project, activities: project.activities.map((a: any) => { if (a.id !== act) return a; const req = { ...(a.req || {}) }; for (const r of new Set([...Object.keys(oldD), ...Object.keys(newD)])) { const v = Math.max(0, (req[r] || 0) - (oldD[r] || 0) + (newD[r] || 0)); if (v > 0) req[r] = v; else delete req[r]; } return { ...a, req }; }) });
const wholeDemand = (members: any[]) => Object.values(crewDemand(members)).every(Number.isInteger);

/** create a crew -> { project } | { error: 'code' | 'exists' | 'members' | 'units' | 'load' | 'member' | 'name' } */
export function addCrew(project: any, { code, name, members }: { code: any; name: any; members: any }) {
  const c = str(code).trim(); if (!CODE.test(c)) return { error: 'code' };
  if (readCrews(project).some((k: any) => k.code === c)) return { error: 'exists' };
  if (!str(name).trim()) return { error: 'name' };
  const bad = checkMembers(project, members); if (bad) return { error: bad };
  const ms = norm(members), src = srcOf(project);
  if (src) { const s = clone(src); (s.resourcesMults = s.resourcesMults || []).push({ Code: c, Name: str(name).trim(), ContentCodes: contentOf(ms) }); const x = f51(project); x.added = [...(x.added || []), c]; return { project: withExt({ ...project, spiderSource: s }, 'F51', x) }; }
  const x = f51(project); x.crews = [...(x.crews || []), { code: c, name: str(name).trim(), members: ms }];
  return { project: withExt(project, 'F51', x) };
}

/**
 * Change a crew. patch { name, members }. With `futureOnly` and `started` (a Set of activity ids that have started), those activities keep the OLD members:
 *   Spider: they are re-pointed to a frozen copy of the crew (code "<code>~<n>", the old members); day grid: their expanded demand is left as it was.
 * -> { project, changed: [activity ids that take the new members], frozen: [activity ids that keep the old], copy? } | { error }
 */
export function setCrew(project: any, code: string, patch: any, { futureOnly = false, started = new Set<string>() }: { futureOnly?: boolean; started?: Set<string> } = {}) {
  const crew = readCrews(project).find((c: any) => c.code === code); if (!crew) return { error: 'unknown' };
  if (patch.name !== undefined && !str(patch.name).trim()) return { error: 'name' };
  if (patch.members !== undefined) { const bad = checkMembers(project, patch.members); if (bad) return { error: bad }; }
  const members = patch.members !== undefined ? norm(patch.members) : crew.members.map(({ kind, code: c, units, load }: any) => ({ kind, code: c, units, load }));
  const src = srcOf(project), was = fresh(project);
  const frozen = futureOnly ? crew.usedBy.filter((a: string) => started.has(a)) : [], changed = crew.usedBy.filter((a: string) => !frozen.includes(a));
  if (src) {
    const s = clone(src), row = (s.resourcesMults || []).find((m: any) => str(m.Code) === code);
    let copy: string | null = null;
    if (frozen.length && patch.members !== undefined) {
      let k = 1; while ((s.resourcesMults || []).some((m: any) => str(m.Code) === `${code}~${k}`)) k++;
      copy = `${code}~${k}`;
      s.resourcesMults.push({ Code: copy, Name: `${str(row.Name, code)} (before)`, ContentCodes: row.ContentCodes });
      for (const r of s.assignsResourcesMults || []) if (str(r.Code) === code && frozen.includes(str(r.OperCode))) r.Code = copy;
    }
    if (patch.name !== undefined) row.Name = str(patch.name).trim();
    if (patch.members !== undefined) row.ContentCodes = contentOf(members);
    return { project: stamp({ ...project, spiderSource: s }, was), changed, frozen, copy };
  }
  const x = f51(project), rec = (x.crews || []).find((c: any) => c.code === code);
  const newD = crewDemand(members);
  if (patch.members !== undefined && !wholeDemand(members)) return { error: 'fraction' };
  let next = project;
  if (patch.members !== undefined) for (const a of changed) { const old = ((x.contrib || {})[a] || {})[code] || {}; next = applyDelta(next, a, old, newD); addContrib(x, a, code, newD); }
  if (patch.name !== undefined) rec.name = str(patch.name).trim();
  if (patch.members !== undefined) rec.members = members;
  return { project: withExt(next, 'F51', x), changed, frozen };
}

/** delete a crew; refused while it is assigned unless { withAssignments } (then the assignments, and on the day grid the demand it added, go too) */
export function removeCrew(project: any, code: string, { withAssignments = false }: { withAssignments?: boolean } = {}) {
  const crew = readCrews(project).find((c: any) => c.code === code); if (!crew) return { error: 'unknown' };
  if (crew.usedBy.length && !withAssignments) return { error: 'in-use', n: crew.usedBy.length };
  const src = srcOf(project), was = fresh(project);
  if (src) {
    const s = clone(src);
    s.resourcesMults = (s.resourcesMults || []).filter((m: any) => str(m.Code) !== code);
    s.assignsResourcesMults = (s.assignsResourcesMults || []).filter((r: any) => str(r.Code) !== code);
    return { project: stamp({ ...project, spiderSource: s }, was) };
  }
  let next = project; const x = f51(project);
  for (const a of crew.usedBy) { next = applyDelta(next, a, ((x.contrib || {})[a] || {})[code] || {}, {}); if (x.contrib && x.contrib[a]) delete x.contrib[a][code]; x.use[a] = (x.use[a] || []).filter((c: string) => c !== code); }
  x.crews = x.crews.filter((c: any) => c.code !== code);
  return { project: withExt(next, 'F51', x) };
}

/** assign a crew to an activity (the Spider levelling books its members; the day grid gets their whole units added to the demand) */
export function assignCrew(project: any, act: string, code: string) {
  const a = project.activities.find((x: any) => x.id === act), crew = readCrews(project).find((c: any) => c.code === code);
  if (!a || !crew) return { error: 'unknown' };
  if (crew.usedBy.includes(act)) return { error: 'exists' };
  const src = srcOf(project), was = fresh(project);
  if (src) { const s = clone(src); (s.assignsResourcesMults = s.assignsResourcesMults || []).push({ OperCode: act, Code: code, Number: '1' }); return { project: stamp({ ...project, spiderSource: s }, was) }; }
  const d = crewDemand(crew.members.map((m: any) => ({ kind: m.kind, code: m.code, units: m.units, load: m.load })));
  if (!Object.values(d).every(Number.isInteger)) return { error: 'fraction' };
  const x = f51(project); x.use = x.use || {}; x.use[act] = [...(x.use[act] || []), code]; addContrib(x, act, code, d);
  return { project: withExt(applyDelta(project, act, {}, d), 'F51', x) };
}
export function unassignCrew(project: any, act: string, code: string) {
  const crew = readCrews(project).find((c: any) => c.code === code);
  if (!crew || !crew.usedBy.includes(act)) return { error: 'unknown' };
  const src = srcOf(project), was = fresh(project);
  if (src) { const s = clone(src); s.assignsResourcesMults = (s.assignsResourcesMults || []).filter((r: any) => !(str(r.OperCode) === act && str(r.Code) === code)); return { project: stamp({ ...project, spiderSource: s }, was) }; }
  const x = f51(project), old = ((x.contrib || {})[act] || {})[code] || {};
  x.use[act] = x.use[act].filter((c: string) => c !== code); if (x.contrib && x.contrib[act]) delete x.contrib[act][code];
  return { project: withExt(applyDelta(project, act, old, {}), 'F51', x) };
}

// ------------------------------------------------------------------------------------------------------------ skill writers
const checkSkillMembers = (project: any, members: any) => {
  const ids = new Set(project.resources.map((r: any) => r.id));
  if (!Array.isArray(members) || !members.length) return 'members';
  const seen = new Set();
  for (const m of members) {
    if (!ids.has(m.res) || seen.has(m.res)) return 'member'; seen.add(m.res);
    if (!(Number.isFinite(+m.priority) && +m.priority >= 1)) return 'priority';
    const l = m.load == null || m.load === '' ? 100 : +m.load; if (!(l > 0 && l <= 100)) return 'load';
    if (m.prod != null && m.prod !== '' && !(Number.isFinite(+m.prod) && +m.prod > 0)) return 'prod';
  }
  return null;
};
/** create or change a skill pool: { code, name, type: 'quantity' | 'productivity', members: [{ res, priority, load, prod }] } -> { project } | { error } */
export function setSkill(project: any, skill: any) {
  const code = str(skill.code).trim();
  if (!CODE.test(code)) return { error: 'code' };
  if (!str(skill.name).trim()) return { error: 'name' };
  if (skill.type !== 'quantity' && skill.type !== 'productivity') return { error: 'type' };
  const bad = checkSkillMembers(project, skill.members); if (bad) return { error: bad };
  const rs = new Map<string, any>(readResources(project).map((r: any) => [r.id, r])), byField = fieldCmp(project, rs);
  const order = skill.members.map((m: any, i: number) => ({ ...m, i })).sort((a: any, b: any) => +a.priority - +b.priority || byField(a.res, b.res) || (rs.get(a.res) || {}).perHour - (rs.get(b.res) || {}).perHour || a.i - b.i);
  const src = srcOf(project), was = fresh(project);
  let next = project;
  if (src) {
    const s = clone(src), rec = { Code: code, Name: str(skill.name).trim(), ContentCodes: order.map((m: any) => `R ${m.res} ${round6(m.load == null || m.load === '' ? 100 : +m.load)}`).join(' |') };
    s.resourcesSkills = s.resourcesSkills || [];
    const at = s.resourcesSkills.findIndex((r: any) => str(r.Code) === code);
    if (at >= 0) s.resourcesSkills[at] = { ...s.resourcesSkills[at], ...rec }; else s.resourcesSkills.push(rec);
    next = stamp({ ...project, spiderSource: s }, was);
  }
  const x = f51(next);
  x.skills = x.skills || {};
  x.skills[code] = { type: skill.type, prio: Object.fromEntries(skill.members.map((m: any) => [m.res, +m.priority])), prod: Object.fromEntries(skill.members.filter((m: any) => m.prod != null && m.prod !== '').map((m: any) => [m.res, +m.prod])) };
  if (!src) { x.skillList = x.skillList || []; const rec = { code, name: str(skill.name).trim(), members: order.map((m: any) => m.res) }; const at = x.skillList.findIndex((s2: any) => s2.code === code); if (at >= 0) x.skillList[at] = rec; else x.skillList.push(rec); }
  return { project: withExt(next, 'F51', x) };
}
/** set how equal-priority skill members are ordered: { use, field: 'code' | 'name', asc } -> { project } | { error: 'field' }; the Spider pools are rewritten in the new order (the levelling takes the first member that fits) */
export function setSkillOrder(project: any, opts: any) {
  if (!opts || (opts.field !== 'code' && opts.field !== 'name')) return { error: 'field' };
  const x = f51(project); x.skillOrder = { use: !!opts.use, field: opts.field, asc: opts.asc !== false };
  let next = withExt(project, 'F51', x);
  const src = srcOf(next);
  if (src) {
    const was = fresh(project), s = clone(src), sk = new Map<string, any>(readSkills(next).map((k: any) => [k.code, k]));
    for (const row of s.resourcesSkills || []) {
      const k = sk.get(str(row.Code)), load = new Map<string, number>(parseContentCodes(row.ContentCodes).filter((i: any) => i.kind === 'R').map((i: any) => [i.code, i.load]));
      if (k) row.ContentCodes = k.resolves.map((r: string) => `R ${r} ${round6(load.has(r) ? load.get(r) : 100)}`).join(' |');
    }
    next = stamp({ ...next, spiderSource: s }, was);
  }
  return { project: next };
}

// ------------------------------------------------------------------------------------------------------------ skill fixing by WBS
/** the WBS phase of an activity: the first `level` nodes of its WBS path ('A / B / C'); '' without a WBS or at level 0 */
export const phaseOf = (project: any, act: string, level: number) => { const a = project.activities.find((x: any) => x.id === act); return a && a.wbs && level > 0 ? String(a.wbs).split(' / ').slice(0, level).join(' / ') : ''; };
/** the WBS level skill fixing works at (ext.F51.fixing), { level } or null; 0 = no phase: every activity keeps the resource the levelling picked for it */
export const skillFixing = (project: any) => { const f = (extOf(project, 'F51') || {}).fixing; return f && Number.isInteger(f.level) ? { level: f.level } : null; };
export function setSkillFixing(project: any, level: any) {
  const x = f51(project);
  if (level == null) delete x.fixing;
  else if (!(typeof level === 'number' || (typeof level === 'string' && level.trim() !== '')) || !Number.isInteger(+level) || +level < 0) return { error: 'level' };
  else x.fixing = { level: +level };
  return { project: withExt(project, 'F51', x) };
}
/**
 * What fixing the skills by WBS would do to a levelled plan. picked: Map(activity -> [{ res, units, pool }]) as the levelling booked it (planContext assigned); starts: Map(activity -> start).
 * Within a phase (the WBS path to opts.level) and a skill, every activity takes the resource the EARLIEST-starting activity of that phase got. ASSUMED: the docs say "reuse the same
 * resource within a phase" only; the earliest start decides, ties by the order of the plan; an activity with no WBS (or level 0) keeps its own pick.
 * -> { rows: [{ act, pool, phase, from, to, changed }], phases: [{ phase, pool, res, acts, changed }] }
 */
export function fixSkillsPlan(project: any, picked: any, { level, starts }: { level?: number; starts?: Map<string, number> } = {}) {
  const lv = level != null ? level : ((skillFixing(project) || {}).level || 0), at = (a: string) => (starts && starts.get(a) != null ? starts.get(a)! : Number.MAX_SAFE_INTEGER);
  const order = new Map<string, number>(project.activities.map((a: any, i: number) => [a.id, i])), items: any[] = [];
  for (const [act, list] of picked || []) {
    const by = new Map<string, any[]>();
    for (const p of list || []) if (p.pool) (by.get(p.pool) || by.set(p.pool, []).get(p.pool)!).push(p);
    for (const [pool, ps] of by) if (ps.length === 1) items.push({ act, pool, phase: phaseOf(project, act, lv), from: ps[0].res });
  }
  items.sort((a, b) => at(a.act) - at(b.act) || (order.get(a.act)! - order.get(b.act)!));
  const first = new Map<string, string>(), phases = new Map<string, any>();
  for (const it of items) {
    const k = it.phase && it.phase + '\0' + it.pool;
    it.to = k ? (first.has(k) ? first.get(k) : (first.set(k, it.from), it.from)) : it.from; it.changed = it.to !== it.from;
    if (k) { const g = phases.get(k) || phases.set(k, { phase: it.phase, pool: it.pool, res: it.to, acts: [], changed: 0 }).get(k); g.acts.push(it.act); if (it.changed) g.changed++; }
  }
  return { rows: items.sort((a, b) => order.get(a.act)! - order.get(b.act)!), phases: [...phases.values()] };
}
/**
 * Fix the skills: every skill demand the plan booked becomes the plain resource the plan above gives, in a copy of the crew ("<crew>~<n>", shared by the activities
 * that end up with the same content) the activity is re-pointed to, so the Spider levelling reads resources and no pool is left to pick from.
 * -> { project, fixed (skill demands turned into resources), plan } | { error: 'no-source' }
 */
export function fixSkills(project: any, picked: any, opts: any = {}) {
  const src = srcOf(project); if (!src) return { error: 'no-source' };
  const plan = fixSkillsPlan(project, picked, opts), was = fresh(project), s = clone(src);
  const to = new Map<string, string>(plan.rows.map(r => [r.act + '\0' + r.pool, r.to])), crews = new Map<string, any>((s.resourcesMults || []).map((m: any) => [str(m.Code), m])), made = new Map<string, string>();
  let fixed = 0;
  for (const row of s.assignsResourcesMults || []) {
    const crew = crews.get(str(row.Code)); if (!crew) continue;
    let hit = 0;
    const items = parseContentCodes(crew.ContentCodes).map((it: any) => { const r = it.kind === 'P' && to.get(str(row.OperCode) + '\0' + it.code); if (!r) return it; hit++; return { ...it, kind: 'R', code: r }; });
    if (!hit) continue;
    const content = contentOf(items), key = str(row.Code) + '\0' + content;
    if (!made.has(key)) { let k = 1; while ((s.resourcesMults || []).some((m: any) => str(m.Code) === `${crew.Code}~${k}`)) k++; made.set(key, `${crew.Code}~${k}`); s.resourcesMults.push({ Code: made.get(key), Name: `${str(crew.Name, crew.Code)} (fixed)`, ContentCodes: content }); }
    row.Code = made.get(key); fixed += hit;
  }
  return { project: stamp({ ...project, spiderSource: s }, was), fixed, plan };
}

export function removeSkill(project: any, code: string) {
  const used = readCrews(project).filter((c: any) => c.members.some((m: any) => m.kind === 'P' && m.code === code));
  if (used.length) return { error: 'in-use', n: used.length };
  const src = srcOf(project), was = fresh(project);
  let next = project;
  if (src) { const s = clone(src); s.resourcesSkills = (s.resourcesSkills || []).filter((r: any) => str(r.Code) !== code); next = stamp({ ...project, spiderSource: s }, was); }
  const x = f51(next); if (x.skills) delete x.skills[code]; if (x.skillList) x.skillList = x.skillList.filter((s2: any) => s2.code !== code);
  return { project: withExt(next, 'F51', x) };
}

// ------------------------------------------------------------------------------------------------------------ hierarchy
/** the assignment hierarchy of one activity: team -> multi-resource -> skill -> resource. [{ team, lag, crews: [{ code, name, skills: [{ code, name, type, member, ... }], resources: [...] }], resources: [...] }] */
export function hierarchy(project: any, act: string) {
  const A = readAssignments(project), rows = A.rows.filter((r: any) => r.act === act), res = new Map<string, any>(readResources(project).map((r: any) => [r.id, r])), skills = new Map<string, any>(readSkills(project).map((s: any) => [s.code, s]));
  const hpd = hoursPerDay(project, project.defaultCal), tm = ((extOf(project, 'F51') || {}).teams || {})[act] || {};
  const teams = new Map<string, any>();
  const team = (id: string) => { if (!teams.has(id)) teams.set(id, { team: id, lag: num((tm[id] || {}).lag, 0), crews: [], resources: [] }); return teams.get(id); };
  const leaf = (rid: string, units: number, load: number) => { const r = res.get(rid) || {}; return { res: rid, name: r.name || rid, units, load, costDay: units * load / 100 * (r.perHour || 0) * hpd }; };
  for (const r of rows) {
    const t = team(r.team || '');
    if (r.members) {
      const node: any = { code: r.crew || r.code, name: r.name, skills: [], resources: [] };
      for (const m of r.members) {
        if (m.kind === 'P') { const sk = skills.get(m.code) || {}; node.skills.push({ code: m.code, name: sk.name || m.code, type: sk.type || 'quantity', priority: (sk.resolves || [])[0] || null, units: m.units, member: m.res ? leaf(m.res, m.units, m.load) : null }); }
        else node.resources.push(leaf(m.code, m.units, m.load));
      }
      t.crews.push(node);
    } else t.resources.push(leaf(r.code, r.number, r.load));
  }
  return [...teams.values()].sort((a, b) => a.team.localeCompare(b.team));
}

// ------------------------------------------------------------------------------------------------------------ teams
/**
 * Calendar overlap of two calendars of the project (day grid: the days both are working over the horizon).
 * -> { days (shared working days), of (working days of `b`), pct (shared / b x 100) }
 */
export function calendarOverlap(project: any, a: string, b: string) {
  const ca = project.calendars && project.calendars[a], cb = project.calendars && project.calendars[b];
  if (!ca || !cb) return { days: 0, of: 0, pct: 0, unknown: true };
  const n = Math.min(ca.horizon, cb.horizon);
  let both = 0, onlyB = 0;
  for (let t = 0; t <= n; t++) { if (cb.isWork[t]) { onlyB++; if (ca.isWork[t]) both++; } }
  return { days: both, of: onlyB, pct: onlyB ? Math.round(both / onlyB * 1000) / 10 : 0 };
}

/** teams of an activity as the F11 team labels group its assignments, with the parameters kept in ext.F51.teams[act][team] = { lag (hours from the first team), prio, calendar, share (manual %) } */
// Team lag unit (Spider team properties: Lag Type Time (Hours, Days) or Volume (Units, Percent of the activity volume)); Time units convert to hours here
const LAG_UNITS = ['h', 'd', 'units', 'percent'], LAG_UNITS_H: Record<string, (project: any) => number> = { h: () => 1, d: (project) => hoursPerDay(project, project.defaultCal) };
export function readTeams(project: any, act: string) {
  const A = readAssignments(project), rows = A.rows.filter((r: any) => r.act === act && r.team);
  const tm = ((extOf(project, 'F51') || {}).teams || {})[act] || {};
  const ids = [...new Set<string>(rows.map((r: any) => r.team))];
  return ids.map((id, i) => { const p = tm[id] || {}; return { id, name: str(p.name) || id, rows: rows.filter((r: any) => r.team === id), lag: LAG_UNITS_H[p.lagUnit] ? num(p.lag, 0) * LAG_UNITS_H[p.lagUnit](project) : p.lagUnit === 'units' || p.lagUnit === 'percent' ? 0 : num(p.lag, 0), lagUnit: LAG_UNITS.includes(p.lagUnit) ? p.lagUnit : 'h', lagValue: num(p.lag, 0), prio: p.prio != null ? num(p.prio) : i + 1, calendar: str(p.calendar), color: str(p.color), share: p.share != null ? num(p.share) : null }; });
}
/**
 * The F51 teams of the activities as the leveller reads them (opts.teams, spiderRsc.js): the F11 team labels group the plain resource assignments, the F51 lag (hours) becomes engine
 * units (perHour = 3600 for the 1 s unit of runSpiderLevel), the engine takes the HIGHER priority first so a lower F51 number is the negative. The engine replaces ALL demands of the activity by
 * its teams, so an activity with an assignment that has no team (or is a crew / skill pool) is left out and levels flat. The F51 team calendar, the productivity of the assignments and (share
 * rule 'manual') the percentages ride along when set, so the leveller joins the calendars and splits the volume the way F51 does. { code: { volume?, maxTeams?, teams } } | null
 */
export function teamsForEngine(project: any, perHour = 3600) {
  const byAct = new Map<string, any[]>();
  for (const r of readAssignments(project).rows) (byAct.get(r.act) || byAct.set(r.act, []).get(r.act)!).push(r);
  const out: Record<string, any> = {};
  for (const [act, rows] of byAct) {
    if (!rows.some(r => r.team) || rows.some(r => !r.team || r.kind !== 'res')) continue;
    const rule = teamRule(project, act), vol = volumeOf(project, act);
    // Fixed teams and volume lags (F104 team props, F51 lag unit): the engine knows manual shares and time lags only, so hand it the shares and start hours teamModel works out
    const tms = readTeams(project, act), special = tms.some(t => t.lagUnit === 'units' || t.lagUnit === 'percent') || tms.some(t => ['units', 'percent', 'duration'].includes(((((extOf(project, 'F104') || {}).props || {}).team || {})[act + '|' + t.id] || {}).fixedMode));
    const m: any = special ? teamModel(project, act) : null, calc = m && m.ok ? new Map<string, any>(m.teams.filter((x: any) => x.used).map((x: any) => [x.id, x])) : null;
    out[act] = {
      ...(vol && vol.vol > 0 ? { volume: vol.vol } : {}), ...(rule.maxTeams ? { maxTeams: rule.maxTeams } : {}),
      teams: readTeams(project, act).map(t => ({ id: t.id, lag: (calc && calc.get(t.id) ? calc.get(t.id).start : t.lag) * perHour, priority: -t.prio, ...(t.calendar ? { calendar: t.calendar } : {}), ...(calc && calc.get(t.id) ? { share: calc.get(t.id).share } : rule.share === 'manual' && t.share != null ? { share: t.share } : {}),
        members: t.rows.map((r: any) => ({ res: r.code, units: r.number * r.load / 100, ...(r.prod > 0 ? { prod: r.prod } : {}) })) })),
    };
  }
  return Object.keys(out).length ? out : null;
}
/**
 * What the last Spider levelling gave the teams of an activity (run.res.teams, ASG-003), for F51: the start lag in hours, when the team works (UTC wall-clock ms, null when its lag reaches the
 * finish), its share of the volume and that share in percent. null when the run has no teams for the activity (levelled without "Level with the teams").
 */
export function levelledTeams(run: any, act: string) {
  const i = run && run.ok && run.res.teams ? run.net.tasks.findIndex((t: any) => t.code === act) : -1, list = i >= 0 ? run.res.teams[i] : null;
  if (!list) return null;
  const perHour = 3600000 / run.unit, tot = list.reduce((s: number, x: any) => s + (x.share || 0), 0);
  return list.map((x: any) => ({ id: x.id, lag: x.lag / perHour, start: x.start, finish: x.finish, members: x.members, share: x.share ?? null, pct: x.share != null && tot > 0 ? x.share / tot * 100 : null }));
}
export function setTeam(project: any, act: any, id: any, patch: any) {
  if (!project.activities.some((a: any) => a.id === act)) return { error: 'unknown' };
  if (patch.lag !== undefined && !(Number.isFinite(+patch.lag) && +patch.lag >= 0)) return { error: 'lag' };
  if (patch.prio !== undefined && !(Number.isFinite(+patch.prio) && +patch.prio >= 1)) return { error: 'prio' };
  if (patch.lagUnit !== undefined && patch.lagUnit !== null && patch.lagUnit !== '' && !LAG_UNITS.includes(patch.lagUnit)) return { error: 'lagUnit' };
  if (patch.share !== undefined && patch.share !== null && !(Number.isFinite(+patch.share) && +patch.share >= 0 && +patch.share <= 100)) return { error: 'share' };
  if (patch.calendar !== undefined && patch.calendar !== '' && !(project.calendars && project.calendars[patch.calendar])) return { error: 'calendar' };
  const x = f51(project); x.teams = x.teams || {}; const m = x.teams[act] = x.teams[act] || {}; const e = { ...(m[id] || {}) };
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === '') delete e[k]; else e[k] = k === 'calendar' || k === 'name' || k === 'lagUnit' || k === 'color' ? str(v) : +(v as any); }
  m[id] = e;
  return { project: withExt(project, 'F51', x) };
}
export function setTeamRule(project: any, act: string, patch: any) {
  const x = f51(project); x.teamRule = x.teamRule || {}; const e = { ...(x.teamRule[act] || {}) };
  if (patch.share !== undefined) { if (patch.share !== 'productivity' && patch.share !== 'manual') return { error: 'share' }; e.share = patch.share; }
  if (patch.maxTeams !== undefined) { if (patch.maxTeams === null || patch.maxTeams === '') delete e.maxTeams; else if (!(Number.isInteger(+patch.maxTeams) && +patch.maxTeams >= 1)) return { error: 'maxTeams' }; else e.maxTeams = +patch.maxTeams; }
  x.teamRule[act] = e;
  return { project: withExt(project, 'F51', x) };
}
export const teamRule = (project: any, act: string) => ({ share: 'productivity', maxTeams: null, ...(((extOf(project, 'F51') || {}).teamRule || {})[act] || {}) });

/**
 * The independent teams of an activity worked out together (SP-06-22, SP-07-11).
 *   rate of a team = sum of (prod x number x load / 100) of its assignments (volume per working hour); a team without productivity cannot share by productivity
 *   share rule 'productivity': each team gets volume x rate / total rate; 'manual': the percentages entered (they must add to 100)
 *   a team works from its start lag (hours after the first team starts) for share / rate hours; the activity lasts until the last team finishes:
 *       duration = max over used teams of (lag + share / rate)
 *   maxTeams caps the number of teams working: the highest priority (lowest number) first, the rest are listed as not used
 *   calendar check: a team's calendar must share working time with the activity's calendar, else the whole calculation is aborted (error 'no-overlap')
 * -> { ok, error?, teams: [{ id, rate, share, vol, hours, start, finish, used, overlap }], hours (activity duration in working hours), vol, cost }
 */
export function teamModel(project: any, act: string) {
  const a = project.activities.find((x: any) => x.id === act); if (!a) return { ok: false, error: 'unknown' };
  const vol = volumeOf(project, act), rule = teamRule(project, act), teams = readTeams(project, act);
  if (!teams.length) return { ok: false, error: 'no-teams', teams: [] };
  if (!vol || !(vol.vol > 0)) return { ok: false, error: 'no-volume', teams: [] };
  const res = new Map<string, any>(readResources(project).map((r: any) => [r.id, r])), actCal = a.cal || project.defaultCal;
  const fixedOf = (id: string) => { const f = ((((extOf(project, 'F104') || {}).props || {}).team || {})[act + '|' + id]) || {}; return f.fixedValue > 0 && ['units', 'percent', 'duration'].includes(f.fixedMode) ? { mode: f.fixedMode, value: +f.fixedValue } : null; };
  const info = teams.map(t => {
    const rate = t.rows.reduce((s: number, r: any) => s + (r.prod != null ? r.prod * r.number * r.load / 100 : 0), 0);
    const overlap = t.calendar ? calendarOverlap(project, actCal, t.calendar) : { days: 1, of: 1, pct: 100 };
    return { ...t, rate, overlap, fixed: fixedOf(t.id) };
  });
  const bad = info.find(t => t.calendar && (t.overlap.unknown || t.overlap.days === 0));
  if (bad) return { ok: false, error: 'no-overlap', team: bad.id, calendar: bad.calendar, teams: info };
  const sorted = [...info].sort((x, y) => x.prio - y.prio);
  const usedIds = new Set((rule.maxTeams ? sorted.slice(0, rule.maxTeams) : sorted).map(t => t.id));
  const used = info.filter(t => usedIds.has(t.id)), free = used.filter(t => !t.fixed);
  if (rule.share === 'productivity') { if (used.some(t => !(t.rate > 0))) return { ok: false, error: 'no-prod', teams: info, team: used.find(t => !(t.rate > 0))!.id }; }
  else { const tot = free.reduce((s, t) => s + (t.share || 0), 0); if (free.length && Math.abs(tot - 100) > 1e-6) return { ok: false, error: 'share-sum', teams: info, total: tot }; if (used.some(t => !(t.rate > 0))) return { ok: false, error: 'no-prod', teams: info, team: used.find(t => !(t.rate > 0))!.id }; }
  // Fixed teams (F104 team properties) take their part first; the rest of the volume goes to the other teams by the share rule
  const fixedVol = (t: any) => t.fixed.mode === 'units' ? t.fixed.value : t.fixed.mode === 'percent' ? vol.vol * t.fixed.value / 100 : t.fixed.value * t.rate;
  const rest = Math.max(0, vol.vol - used.reduce((s, t) => s + (t.fixed ? fixedVol(t) : 0), 0));
  const totalRate = free.reduce((s, t) => s + t.rate, 0);
  const volLag = (t: any) => t.lagUnit === 'units' || t.lagUnit === 'percent';
  const timed = used.filter(t => !volLag(t)), first = timed.length ? Math.min(...timed.map(t => t.lag)) : 0;
  const shareOf = (t: any) => t.fixed ? fixedVol(t) : rest * (rule.share === 'productivity' ? t.rate / totalRate : (t.share || 0) / 100);
  // a team with a volume lag starts when the teams with a time lag have made that volume together
  const refs = timed.map(t => ({ s: t.lag - first, r: t.rate, f: t.lag - first + shareOf(t) / t.rate }));
  const startVol = (t: any): number | null => {
    const need = t.lagUnit === 'units' ? t.lagValue : vol.vol * t.lagValue / 100;
    if (!(need > 0)) return 0;
    const pts = [...new Set(refs.flatMap(x => [x.s, x.f]))].sort((a, b) => a - b);
    let made = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const slope = refs.reduce((q, x) => q + (x.s <= pts[i] && x.f >= pts[i + 1] ? x.r : 0), 0), seg = slope * (pts[i + 1] - pts[i]);
      if (made + seg >= need - 1e-9) return slope > 0 ? pts[i] + (need - made) / slope : pts[i];
      made += seg;
    }
    return null;
  };
  let hours = 0, cost = 0, lagFail: string | null = null;
  const out = info.map(t => {
    const on = usedIds.has(t.id);
    if (!on) return { ...t, used: false, share: 0, vol: 0, hours: 0, start: null, finish: null };
    const v = shareOf(t), pct = v / vol.vol * 100, h = v / t.rate, start = volLag(t) ? startVol(t) : t.lag - first;
    if (start == null) { lagFail = lagFail || t.id; return { ...t, used: true, share: 0, vol: 0, hours: 0, start: null, finish: null }; }
    const finish = start + h;
    hours = Math.max(hours, finish);
    for (const r of t.rows) { const rr = res.get(r.code); cost += h * r.number * r.load / 100 * ((rr || {}).perHour || 0); }
    return { ...t, used: true, share: round6(pct), vol: round6(v), hours: round6(h), start: round6(start), finish: round6(finish) };
  });
  if (lagFail) return { ok: false, error: 'lag-volume', team: lagFail, teams: out };
  return { ok: true, teams: out, hours: round6(hours), vol: vol.vol, unit: vol.unit, cost: round6(cost), rule };
}
