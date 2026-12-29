// Programme / portfolio logic (F75: SP-17-22, SP-16-05, SP-11-26, SP-16-06, SP-AB-17). Pure: the window keeps the programme (members, PBS, links, priorities, toggle)
// in ext.F75 and recomputes every figure from the member projects each time, so a member is only ever READ. Nothing here edits a member.
//
//   readFacts(E, project, spec)          -> { status:'ok', id, name, version, dataDate, start, finish, makespan, makespanWd, cost, load, progress, health, milestones, cpm } one member read
//   readMember(E, spec, loader)          -> facts, or { status:'failed', error, ... }  (a failed read stays a row: dashboards count it and never sum it)
//   pbsTree / addNode / moveNode / pbsRows   the PBS hierarchy: nesting has no depth limit (iterative walks), a cycle is refused
//   addLink / programmeDates             cross-project links (FS SS FF SF + lag) and the dates they give each member (a link only ever delays)
//   setPriority / ranked / sharedLevel   priorities (1 = first) and the shared-resource levelling that delays whole members, not their activities
//   ganttRows / dashboard / reportRows / reportCsv / reportHtml   the Projects Gantt, the tiles (each figure cites version and data date), the report
//   consolidate(facts)                   what PROJPORTFOLIOCONSOLIDATE reports; the members stay as they were
import { headerScore, maturity } from '../../analysis/quality/scorecard.ts';
import { scheduleOf } from '../../analysis/quality/schedule.ts';
import { runDcma14 } from '../../analysis/quality/dcma14.ts';
import { csvCell } from '../../util/csv.ts';
import { isoOfMs } from '../../util/dates.ts';
import { activityLevel } from './portfolioActivity.ts';
const DAY = 864e5;
export const dayNum = (iso: any) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
export const isoOf = (n: number) => isoOfMs(n * DAY); // util/dates.js
const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- reading a member
const r1 = (x: number) => Math.round(x * 10) / 10;
/** health score of a member (the Assurance scorecard composite, one figure everywhere), its maturity level and the first failing headline check as the top risk */
export function healthOf(project: any, c: any) {
  try {
    const h = headerScore(project, c); if (!h || h.score == null) return { score: null, level: null, topRisk: null };
    const s = scheduleOf(project, c), bad = runDcma14(s, (project.assurance || {}).thresholds || {}).rows.find((x: any) => x.result === 'fail' && x.no !== 12);
    let topRisk = null;
    if (bad) { const id = bad.ids && bad.ids[0], a = id != null && s.acts.find((x: any) => x.id === id), lab = String(bad.name).split(' \u00b7 ')[0]; topRisk = { no: bad.no, text: (a ? id + ' ' + a.name + ': ' : '') + lab.toLowerCase() + (bad.den != null ? ' ' + bad.num + '/' + bad.den : '') }; }
    return { score: r1(h.score), level: h.level, topRisk };
  } catch { return { score: null, level: null, topRisk: null }; }
}
export function readFacts(E: any, project: any, spec: any = {}) {
  const f = readFactsOf(E, project, spec);
  Object.defineProperty(f, 'project', { value: project }); // not enumerable: activity levelling (levelMode 'activity') reads it, serialised facts do not carry it
  return f;
}
function readFactsOf(E: any, project: any, spec: any) {
  const c = E.solveCPM(project);
  if (!c || c.ok === false) throw new Error((c && c.error) || 'the schedule has a logic loop');
  const start = spec.start || project.startDate || '2024-07-15', k = E.computeCosts ? E.computeCosts(project, c) : { total: 0 };
  const load: Record<string, any> = {}; let over = 0;
  for (const r of project.resources || []) {
    const u = c.usage[r.id]; if (!u) continue; let total = 0, peak = 0;
    for (let t = 0; t < u.length; t++) { total += u[t]; if (u[t] > peak) peak = u[t]; if (u[t] > r.cap + 1e-9) over++; }
    // 633: the dates and the smallest total float (working days) of the activities that use the resource
    const mine = (project.activities || []).filter((a: any) => (a.req || {})[r.id] > 0), b0 = dayNum(start);
    load[r.id] = { name: r.name, total, peak, cap: r.cap, ...(mine.length ? { from: isoOf(b0 + Math.min(...mine.map((a: any) => c.ES[a.id] | 0))), to: isoOf(b0 + Math.max(...mine.map((a: any) => Math.max(c.ES[a.id] | 0, (c.EF[a.id] | 0) - 1)))), float: Math.min(...mine.map((a: any) => c.TF[a.id] | 0)) } : {}) };
  }
  const late = project.deadlineWd != null && c.makespanWd > project.deadlineWd;
  const base = dayNum(start), ms = (project.activities || []).filter((a: any) => (a.dur | 0) === 0).map((a: any) => ({ id: a.id, name: a.name, date: isoOf(base + (c.ES[a.id] | 0)) }));
  const hl = healthOf(project, c), prev = spec.prevScore == null ? null : +spec.prevScore;
  return { status: 'ok', id: spec.id, name: spec.name || project.name, score: hl.score, level: hl.level, topRisk: hl.topRisk, trend: hl.score != null && prev != null ? r1(hl.score - prev) : null, rounds: Array.isArray(spec.rounds) ? spec.rounds : null, version: spec.version || 'Update 1', dataDate: spec.dataDate || isoOf(base + (project.dataDate | 0)), start, finish: isoOf(base + Math.max(0, c.makespan - 1)),
    makespan: c.makespan, makespanWd: c.makespanWd, cost: k.total, load, progress: spec.progress == null ? 0 : +spec.progress, health: late ? 'bad' : over ? 'warn' : 'good', overloads: over, milestones: ms, cpm: { ES: c.ES, EF: c.EF }, usage: c.usage, caps: Object.fromEntries((project.resources || []).map((r: any) => [r.id, r.cap])) };
}
export function readMember(E: any, spec: any, loader: any) {
  try { return readFacts(E, loader(spec), spec); } catch (e: any) { return { status: 'failed', id: spec.id, name: spec.name, version: spec.version || null, dataDate: spec.dataDate || null, start: null, finish: null, error: String((e && e.message) || e) }; }
}

// ---------------------------------------------------------------- the PBS (no depth limit)
export const newProgramme = (name?: any) => ({ name: String(name || 'Programme'), members: [], pbs: [], links: [], priority: {}, sharedLevelling: false });
export function addNode(prog: any, node: any) {
  if (!node || !node.id || !String(node.name || '').trim()) return { ok: false, error: 'a PBS node needs an id and a name' };
  if (prog.pbs.some((n: any) => n.id === node.id)) return { ok: false, error: 'PBS node ' + node.id + ' exists' };
  if (node.parent != null && !prog.pbs.some((n: any) => n.id === node.parent)) return { ok: false, error: 'parent ' + node.parent + ' is not a PBS node' };
  return { ok: true, prog: { ...prog, pbs: [...prog.pbs, { id: node.id, name: node.name, parent: node.parent == null ? null : node.parent }] } };
}
/** a node may move under any node that is not itself or one of its descendants */
export function moveNode(prog: any, id: any, parent: any) {
  if (!prog.pbs.some((n: any) => n.id === id)) return { ok: false, error: 'no PBS node ' + id };
  if (parent != null) {
    if (!prog.pbs.some((n: any) => n.id === parent)) return { ok: false, error: 'no PBS node ' + parent };
    const up = new Map(prog.pbs.map((n: any) => [n.id, n.parent])); let p = parent;
    while (p != null) { if (p === id) return { ok: false, error: 'a node cannot move under itself or its own descendant (cycle)' }; p = up.get(p); }
  }
  return { ok: true, prog: { ...prog, pbs: prog.pbs.map((n: any) => (n.id === id ? { ...n, parent: parent == null ? null : parent } : n)) } };
}
export function assignMember(prog: any, memberId: any, nodeId: any) {
  if (nodeId != null && !prog.pbs.some((n: any) => n.id === nodeId)) return { ok: false, error: 'no PBS node ' + nodeId };
  return { ok: true, prog: { ...prog, members: prog.members.map((m: any) => (m.id === memberId ? { ...m, node: nodeId == null ? null : nodeId } : m)) } };
}
/** depth-first rows { kind: 'node' | 'member', id, name, depth, ... } with the roll-up of the members below a node (iterative: any nesting depth) */
export function pbsRows(prog: any, facts: any = {}) {
  const kids = new Map<any, any[]>(), mem = new Map<any, any[]>();
  for (const n of prog.pbs) { const k = n.parent == null ? '' : n.parent; (kids.get(k) || kids.set(k, []).get(k)!).push(n); }
  for (const m of prog.members) { const k = m.node == null ? '' : m.node; (mem.get(k) || mem.set(k, []).get(k)!).push(m); }
  const roll = new Map<any, any>(), order: any[] = [], stack = [...(kids.get('') || [])].reverse().map((n: any) => ({ n, d: 0 }));
  const walked = new Set(); // a node listed under itself (id '' with no parent, a parent chain that closes) is shown once
  while (stack.length) { const { n, d } = stack.pop()!; if (walked.has(n)) continue; walked.add(n); order.push({ n, d }); for (const c of [...(kids.get(n.id) || [])].reverse()) stack.push({ n: c, d: d + 1 }); }
  const add = (acc: any, f: any) => { acc.members++; if (!f || f.status !== 'ok') { acc.failed++; return; } acc.cost += f.cost; if (acc.start == null || f.start < acc.start) acc.start = f.start; if (acc.finish == null || f.finish > acc.finish) acc.finish = f.finish; };
  const empty = () => ({ members: 0, failed: 0, cost: 0, start: null as any, finish: null as any });
  for (const { n } of [...order].reverse()) { // children before parents
    const acc = empty(); for (const m of mem.get(n.id) || []) add(acc, facts[m.id]);
    for (const c of kids.get(n.id) || []) { const r = roll.get(c.id); if (!r) continue; acc.members += r.members; acc.failed += r.failed; acc.cost += r.cost; if (r.start && (acc.start == null || r.start < acc.start)) acc.start = r.start; if (r.finish && (acc.finish == null || r.finish > acc.finish)) acc.finish = r.finish; }
    roll.set(n.id, acc);
  }
  const rows: any[] = [];
  const pushMembers = (key: any, d: number) => { for (const m of mem.get(key) || []) rows.push({ kind: 'member', id: m.id, name: m.name, depth: d, node: key || null, facts: facts[m.id] || null }); };
  pushMembers('', 0);
  for (const { n, d } of order) { rows.push({ kind: 'node', id: n.id, name: n.name, depth: d, roll: roll.get(n.id) }); pushMembers(n.id, d + 1); }
  return rows;
}
export const depthOf = (prog: any, id: any) => { const up = new Map(prog.pbs.map((n: any) => [n.id, n.parent])); let d = 0, p = up.get(id); while (p != null && d <= prog.pbs.length) { d++; p = up.get(p); } return d; };

// ---------------------------------------------------------------- cross-project links and the dates they give
const TYPES = ['FS', 'SS', 'FF', 'SF'], KINDS = ['scheduled', 'carried'];
/** a carried link (P6 inter-project style) is kept and shown, never calculated: it moves nothing and cannot close a loop */
const sched = (prog: any) => prog.links.filter((l: any) => l.kind !== 'carried');
/** link: { id, from: { member, activity }, to: { member, activity }, type, lag } (lag in calendar days, may be negative) */
export function addLink(prog: any, link: any, facts: any = null) {
  const m = new Set(prog.members.map((x: any) => x.id));
  if (!link || !link.from || !link.to) return { ok: false, error: 'a link needs a from and a to' };
  if (!m.has(link.from.member) || !m.has(link.to.member)) return { ok: false, error: 'both ends must be members of the programme' };
  if (link.from.member === link.to.member) return { ok: false, error: 'a cross-project link joins two different projects' };
  const type = link.type || 'FS'; if (!TYPES.includes(type)) return { ok: false, error: 'type is FS, SS, FF or SF' };
  if (facts) for (const e of [link.from, link.to]) { const f = facts[e.member]; if (f && f.status === 'ok' && !(e.activity in f.cpm.ES)) return { ok: false, error: 'no activity ' + e.activity + ' in ' + e.member }; }
  const kind = link.kind || 'scheduled'; if (!KINDS.includes(kind)) return { ok: false, error: 'kind is scheduled or carried' };
  const next = { id: link.id || 'L' + (prog.links.length + 1), from: link.from, to: link.to, type, lag: link.lag | 0, kind };
  if (memberOrder({ ...prog, links: [...prog.links, next] }) == null) return { ok: false, error: 'this link closes a loop between projects' };
  return { ok: true, prog: { ...prog, links: [...prog.links, next] }, link: next };
}
export const removeLink = (prog: any, id: any) => ({ ...prog, links: prog.links.filter((l: any) => l.id !== id) });
export function setLinkKind(prog: any, id: any, kind: any) {
  if (!KINDS.includes(kind)) return { ok: false, error: 'kind is scheduled or carried' };
  const next = { ...prog, links: prog.links.map((l: any) => (l.id === id ? { ...l, kind } : l)) };
  return memberOrder(next) == null ? { ok: false, error: 'making this link scheduled closes a loop between projects' } : { ok: true, prog: next };
}
/** members in link order, the first available of highest priority first (Kahn); null when the member graph has a loop */
function memberOrder(prog: any) {
  const ids = prog.members.map((m: any) => m.id), indeg: Record<string, number> = Object.fromEntries(ids.map((i: any) => [i, 0]));
  const links = sched(prog);
  for (const l of links) indeg[l.to.member]++;
  const rank = (i: any) => (prog.priority[i] == null ? 1e9 : prog.priority[i]), pos: Record<string, number> = Object.fromEntries(ids.map((i: any, k: number) => [i, k])), out: any[] = [], left = new Set<any>(ids);
  while (left.size) {
    const ready = [...left].filter(i => indeg[i] === 0).sort((a, b) => rank(a) - rank(b) || pos[a] - pos[b]);
    if (!ready.length) return null;
    const i = ready[0]; left.delete(i); out.push(i);
    for (const l of links) if (l.from.member === i) indeg[l.to.member]--;
  }
  return out;
}
/** the ASAP date of a project (props.asap, set in Project in portfolio properties) is the earliest day it may start: an offset floor, 0 without one */
const floorOf = (prog: any, id: any, f: any) => { const m = prog.members.find((x: any) => x.id === id), a = m && m.props && m.props.asap; return a ? Math.max(0, dayNum(a) - dayNum(f.start)) : 0; };
const needed = (l: any, ff: any, ft: any, tA: number, tB: number) => { // calendar-day offset member `to` needs so the link holds, given the shifted day numbers of both starts
  const a = l.type[0] === 'F' ? tA + ff.cpm.EF[l.from.activity] : tA + ff.cpm.ES[l.from.activity];
  const b = l.type[1] === 'F' ? tB + ft.cpm.EF[l.to.activity] : tB + ft.cpm.ES[l.to.activity];
  return a + l.lag - b;
};
/** { [member]: { offset, start, finish } }: each member starts no earlier than its own start; every link pushes its successor later. error when a loop exists. */
export function programmeDates(prog: any, facts: any, base: any = {}) {
  const order = memberOrder(prog); if (!order) return { ok: false, error: 'the cross-project links form a loop' };
  const dates: Record<string, any> = {};
  for (const id of order) {
    const f = facts[id]; if (!f || f.status !== 'ok') continue;
    let off = Math.max(floorOf(prog, id, f), base[id] | 0);
    for (const l of sched(prog)) {
      if (l.to.member !== id) continue; const fa = facts[l.from.member], d = dates[l.from.member];
      if (!fa || fa.status !== 'ok' || !d) continue; // a failed predecessor cannot push: said by the window
      off = Math.max(off, needed(l, fa, f, dayNum(fa.start) + d.offset, dayNum(f.start)));
    }
    dates[id] = { offset: off, start: isoOf(dayNum(f.start) + off), finish: isoOf(dayNum(f.finish) + off) };
  }
  return { ok: true, dates, order };
}

// ---------------------------------------------------------------- priorities and shared levelling
export const setPriority = (prog: any, id: any, n: any) => ({ ...prog, priority: { ...prog.priority, [id]: Math.max(1, n | 0) } });
export const ranked = (prog: any) => { const r = (m: any) => (prog.priority[m.id] == null ? 1e9 : prog.priority[m.id]); return [...prog.members].sort((a, b) => r(a) - r(b) || prog.members.indexOf(a) - prog.members.indexOf(b)); };
/**
 * Resources with the same id are one pool across the programme (capacity = the largest a member declares). Members go in link order, highest priority first; each starts at the
 * earliest whole-member offset (>= its link offset) at which the pool is never over capacity. A member that is over capacity on its own is placed at its link offset and flagged.
 * -> { ok, placements: [{ member, offset, delay, selfOver }], over } ; delay = days beyond the link offset. The members themselves are not changed.
 */
export function sharedLevel(prog: any, facts: any) {
  const order = memberOrder(prog); if (!order) return { ok: false, error: 'the cross-project links form a loop' };
  const caps: Record<string, number> = {}, used: Record<string, Record<number, number>> = {}, dates: Record<string, any> = {}, placements: any[] = [], rsv = prog.reserves || {};
  const capFor = (r: string, id: any) => { const h = rsv[r]; return caps[r] - (h && h.member !== id ? h.units : 0); }; // units held for another project are not available to this one
  for (const id of order) { const f = facts[id]; if (f && f.status === 'ok') for (const [r, c] of Object.entries<number>(f.caps)) caps[r] = Math.max(caps[r] || 0, c); }
  for (const id of order) {
    const f = facts[id]; if (!f || f.status !== 'ok') continue;
    let lower = 0;
    for (const l of sched(prog)) if (l.to.member === id && dates[l.from.member]) { const fa = facts[l.from.member]; lower = Math.max(lower, needed(l, fa, f, dayNum(fa.start) + dates[l.from.member].offset, dayNum(f.start))); }
    lower = Math.max(floorOf(prog, id, f), lower);
    const abs0 = dayNum(f.start), fits = (off: number) => {
      for (const [r, u] of Object.entries<any>(f.usage)) for (let t = 0; t < u.length; t++) { if (!u[t]) continue; const day = abs0 + off + t; if ((used[r] && used[r][day] || 0) + u[t] > capFor(r, id) + 1e-9) return false; }
      return true;
    };
    let off = lower; const solo = Object.entries<any>(f.usage).some(([r, u]) => { for (let t = 0; t < u.length; t++) if (u[t] > capFor(r, id) + 1e-9) return true; return false; });
    if (!solo) { const limit = lower + 4000; while (!fits(off) && off < limit) off++; }
    for (const [r, u] of Object.entries<any>(f.usage)) { const m = used[r] || (used[r] = {}); for (let t = 0; t < u.length; t++) if (u[t]) m[abs0 + off + t] = (m[abs0 + off + t] || 0) + u[t]; }
    dates[id] = { offset: off, start: isoOf(abs0 + off), finish: isoOf(dayNum(f.finish) + off) };
    placements.push({ member: id, offset: off, delay: off - lower, selfOver: solo });
  }
  let over = 0; for (const [r, m] of Object.entries(used)) for (const v of Object.values(m)) if (v > caps[r] + 1e-9) over++;
  return { ok: true, placements, dates, over };
}
/** units of a pool held out for one named project: every other project sees the capacity less this reserve. units 0 clears it. */
export function setReserve(prog: any, pool: any, member: any, units: any, facts: any = {}) {
  const cap = Math.max(0, ...prog.members.map((m: any) => (facts[m.id] && facts[m.id].status === 'ok' && facts[m.id].caps[pool]) || 0));
  const n = Math.round(+units);
  if (!cap) return { ok: false, error: 'no pool ' + pool + ' in the projects read' };
  if (!(n >= 0)) return { ok: false, error: 'a reserve is a whole number of units, 0 or more' };
  if (n > cap) return { ok: false, error: 'a reserve cannot exceed the pool capacity (' + cap + ')' };
  if (!prog.members.some((m: any) => m.id === member)) return { ok: false, error: 'no project ' + member + ' in the programme' };
  const reserves = { ...(prog.reserves || {}) };
  if (n === 0) delete reserves[pool]; else reserves[pool] = { member, units: n };
  return { ok: true, prog: { ...prog, reserves } };
}
/** the pool table of the shared-levelling card: per resource id CAP, RESERVE (held for whom), each project's peak and RESULT (days over the pool on the dates shown) */
export function poolTable(prog: any, facts: any) {
  const p = planDates(prog, facts), dates = p.ok ? p.dates : {}, rsv = prog.reserves || {}, merged = p.ok && p.shared && p.shared.overBy; // activity mode: the merged plan's own count
  const ok = prog.members.filter((m: any) => facts[m.id] && facts[m.id].status === 'ok'), caps: Record<string, number> = {};
  for (const m of ok) for (const [r, c] of Object.entries<number>(facts[m.id].caps)) caps[r] = Math.max(caps[r] || 0, c);
  return Object.keys(caps).sort().map(r => {
    const day: Record<number, number> = {}, peaks: Record<string, any> = {};
    for (const m of ok) {
      const f = facts[m.id], u = f.usage[r]; if (!u) continue;
      const abs0 = dayNum(f.start) + (dates[m.id] ? dates[m.id].offset : 0); peaks[m.id] = f.load[r] ? f.load[r].peak : 0;
      for (let t = 0; t < u.length; t++) if (u[t]) day[abs0 + t] = (day[abs0 + t] || 0) + u[t];
    }
    const over = merged ? merged[r] || 0 : Object.values(day).filter(v => v > caps[r] + 1e-9).length, h = rsv[r] || null;
    return { pool: r, cap: caps[r], reserve: h ? { member: h.member, units: h.units } : null, heldFor: h ? h.member : null, peaks, over, result: over ? 'over' : 'ok' };
  });
}
/** the dates the programme shows: the cross links alone, or links plus shared levelling when the toggle is on */
export function planDates(prog: any, facts: any): any {
  let activityError = null;
  if (prog.sharedLevelling && prog.levelMode === 'activity') { // opt-in: project priority as a phase priority between activities; falls back when a member's project is not on its facts
    const projects = Object.fromEntries(prog.members.filter((m: any) => facts[m.id] && facts[m.id].project).map((m: any) => [m.id, facts[m.id].project])), a: any = activityLevel(prog, projects);
    if (a.ok) return { ok: true, dates: a.dates, shared: { ok: true, placements: a.placements.map((q: any) => ({ ...q, offset: a.dates[q.member].offset, delay: 0, selfOver: false })), dates: a.dates, over: a.over, overBy: a.overBy, activity: true, S: a.S, base: a.base, ...(a.fit ? { fit: a.fit } : {}) } };
    activityError = a.error; // the window says why the whole-member plan is shown instead
  }
  if (prog.sharedLevelling) { const s = sharedLevel(prog, facts); return s.ok ? { ok: true, dates: s.dates, shared: activityError ? { ...s, activityError } : s } : s; }
  return programmeDates(prog, facts);
}

// ---------------------------------------------------------------- the Projects Gantt, tiles, report
/** one row per cross-project link for the link table: the offset the target needs for the link to hold, its total float against the dates shown (target offset - needed), whether it drives */
export function linkRows(prog: any, facts: any) {
  const p = planDates(prog, facts), dates = p.ok ? p.dates : {};
  return prog.links.map((l: any) => {
    const fa = facts[l.from.member], ft = facts[l.to.member], kind = l.kind || 'scheduled';
    if (!fa || !ft || fa.status !== 'ok' || ft.status !== 'ok') return { id: l.id, kind, status: 'unread', offset: null, tf: null, drives: false };
    const offFrom = dates[l.from.member] ? dates[l.from.member].offset : 0, offTo = dates[l.to.member] ? dates[l.to.member].offset : 0;
    const need = needed(l, fa, ft, dayNum(fa.start) + offFrom, dayNum(ft.start)), tf = offTo - need;
    return { id: l.id, kind, status: 'ok', offset: need, tf, drives: kind === 'scheduled' && tf === 0 && offTo > 0 };
  });
}
/** the programme line of the report: mean health score of the members read, progress rounds summed, how many were read */
export function programmeScore(prog: any, facts: any) {
  const ok = prog.members.map((m: any) => facts[m.id]).filter((f: any) => f && f.status === 'ok'), sc = ok.filter((f: any) => f.score != null), rd = ok.filter((f: any) => f.rounds);
  const score = sc.length ? r1(sc.reduce((x: number, f: any) => x + f.score, 0) / sc.length) : null, m = maturity(score);
  return { score, level: m ? m.code : null, rounds: rd.length ? [rd.reduce((x: number, f: any) => x + f.rounds[0], 0), rd.reduce((x: number, f: any) => x + f.rounds[1], 0)] : null, read: ok.length, failed: prog.members.length - ok.length };
}
/** days the finish shown is after the project's ALAP date (props.alap); the key is absent without an ALAP date or when the finish is in time */
const alapOf = (m: any, finish: any) => { const a = m.props && m.props.alap, n = a ? dayNum(finish) - dayNum(a) : 0; return n > 0 ? { alapLate: n } : {}; };
export function ganttRows(prog: any, facts: any) {
  const p = planDates(prog, facts), dates = p.ok ? p.dates : {};
  return ranked({ ...prog, members: prog.members }).map((m: any) => {
    const f = facts[m.id], d = dates[m.id];
    if (!f || f.status !== 'ok') return { id: m.id, name: m.name, status: 'failed', error: f && f.error, version: m.version || null, dataDate: m.dataDate || null, priority: prog.priority[m.id] || null };
    return { id: m.id, name: m.name, status: 'ok', version: f.version, dataDate: f.dataDate, start: d ? d.start : f.start, finish: d ? d.finish : f.finish, ownStart: f.start, ownFinish: f.finish, offset: d ? d.offset : 0, health: f.health, score: f.score, level: f.level, trend: f.trend, rounds: f.rounds, topRisk: f.topRisk, progress: f.progress, priority: prog.priority[m.id] || null, milestones: f.milestones.map((x: any) => ({ ...x, date: isoOf(dayNum(x.date) + (d ? d.offset : 0)) })), node: m.node || null, ...alapOf(m, d ? d.finish : f.finish) };
  });
}
/** tiles: cost, resource load and progress summed over the members READ; a failed read stays in `rows` with no figure and is counted, every figure cites version and data date */
export function dashboard(prog: any, facts: any) {
  const rows = prog.members.map((m: any) => { const f = facts[m.id]; return f && f.status === 'ok' ? { id: m.id, name: m.name, status: 'ok', version: f.version, dataDate: f.dataDate, cost: f.cost, progress: f.progress, load: f.load, overloads: f.overloads } : { id: m.id, name: m.name, status: 'failed', version: (f && f.version) || m.version || null, dataDate: (f && f.dataDate) || m.dataDate || null, error: (f && f.error) || 'not read' }; });
  const ok = rows.filter((r: any) => r.status === 'ok'), cite = (r: any, v: any) => ({ member: r.name, version: r.version, dataDate: r.dataDate, value: v });
  const cost = { sum: ok.reduce((s: number, r: any) => s + r.cost, 0), from: ok.map((r: any) => cite(r, r.cost)) };
  const res: Record<string, any> = {};
  for (const r of ok) for (const [id, l] of Object.entries<any>(r.load)) { const x = res[id] || (res[id] = { name: l.name, total: 0, from: [] }); x.total += l.total; x.from.push(cite(r, l.total)); }
  const w = ok.reduce((s: number, r: any) => s + r.cost, 0), progress = { value: ok.length ? r2(w ? ok.reduce((s: number, r: any) => s + r.progress * r.cost, 0) / w : ok.reduce((s: number, r: any) => s + r.progress, 0) / ok.length) : null, weighting: w ? 'cost' : 'equal', from: ok.map((r: any) => cite(r, r.progress)) };
  const overload = { sum: ok.reduce((x: number, r: any) => x + (r.overloads || 0), 0), from: ok.map((r: any) => cite(r, r.overloads || 0)) };
  const last = prog.members.map((m: any) => facts[m.id]).filter((f: any) => f && f.status === 'ok').sort((a: any, b: any) => (a.finish < b.finish ? 1 : a.finish > b.finish ? -1 : 0))[0];
  return { rows, read: ok.length, failed: rows.length - ok.length, members: rows.length, cost, load: res, progress, overload, latestFinish: last ? { date: last.finish, member: last.name, version: last.version, dataDate: last.dataDate } : { date: null, member: '', version: null, dataDate: null } };
}
const sgn = (n: number) => (n > 0 ? '+' : '') + n;
export function reportRows(prog: any, facts: any) {
  const g = ganttRows(prog, facts), pbs = new Map<any, any>(prog.pbs.map((n: any) => [n.id, n.name]));
  return g.map((r: any) => {
    const ok = r.status === 'ok', nx = ok ? r.milestones.filter((x: any) => x.date >= (r.dataDate || '')).sort((a: any, b: any) => (a.date < b.date ? -1 : 1))[0] : null;
    return { member: r.name, pbs: r.node ? pbs.get(r.node) || '' : '', version: r.version || '', dataDate: r.dataDate || '', start: r.start || '', finish: r.finish || '', slip: ok ? r.offset + ' d' : '',
      score: ok && r.score != null ? r.score.toFixed(1) + ' ' + r.level : '', trend: ok && r.trend != null ? sgn(r.trend) : '', rounds: ok && r.rounds ? r.rounds[0] + ' / ' + r.rounds[1] : '', topRisk: ok && r.topRisk ? r.topRisk.text : '',
      nextMs: nx ? nx.name + ' ' + nx.date : '', health: ok ? r.health : 'failed read', cost: ok ? facts[r.id].cost : '', progress: ok ? r.progress : '', priority: r.priority == null ? '' : r.priority, note: ok ? '' : r.error };
  });
}
export const CSV_HEAD = ['Project', 'PBS', 'Version', 'Data date', 'Start', 'Finish', 'Slip', 'Score', 'Trend', 'Rounds', 'Top risk', 'Next milestone', 'Health', 'Cost', 'Progress %', 'Priority', 'Note'];
/** the cells of one report row in CSV_HEAD order (the window table, the CSV and the print page all read this one list) */
export const reportCells = (r: any) => [r.member, r.pbs, r.version, r.dataDate, r.start, r.finish, r.slip, r.score, r.trend, r.rounds, r.topRisk, r.nextMs, r.health, r.cost, r.progress, r.priority, r.note].map(v => (v == null ? '' : v));
export const reportCsv = (rows: any[]) => [CSV_HEAD, ...rows.map(reportCells)].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
const esc = (s: any) => String(s == null ? '' : s).replace(/[&<>"]/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
/** a print-ready page (A4, repeated head): the browser's Print to PDF, or the server's /reports/pdf, turns it into the PDF */
export function reportHtml(prog: any, facts: any, o: any = {}) {
  const rows = reportRows(prog, facts), d = dashboard(prog, facts), ps = programmeScore(prog, facts);
  const body = rows.map((r: any) => '<tr><td>' + reportCells(r).map((v, i) => esc(i === 13 && v !== '' ? Math.round(v).toLocaleString('en-US') : v)).join('</td><td>') + '</td></tr>').join('');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(prog.name) + ' portfolio report</title><style>@page{size:A4;margin:14mm}body{font:11px/1.4 sans-serif;color:#171717}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:3px 5px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}h1{font-size:16px}</style></head><body><h1>' + esc(prog.name) + '</h1><p>'
    + esc(o.line || '') + ' ' + d.read + ' of ' + d.members + ' projects read'+ (ps.score != null ? ', score ' + ps.score.toFixed(1) + ' ' + ps.level : '') + (ps.rounds ? ', rounds ' + ps.rounds[0] + ' / ' + ps.rounds[1] : '') + (d.failed ? ', ' + d.failed + ' failed read (no figure counted)' : '') + '. Cost ' + Math.round(d.cost.sum).toLocaleString('en-US') + '.</p><table><thead><tr>' + CSV_HEAD.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></body></html>';
}
/** what PROJPORTFOLIOCONSOLIDATE reports: the span and cost of the members read; the members are untouched */
export function consolidate(facts: any[]) {
  const ok = facts.filter(f => f && f.status === 'ok');
  if (!ok.length) return { finish: null, makespan: null, cost: 0, members: facts.length, failed: facts.length };
  const s = Math.min(...ok.map(f => dayNum(f.start))), e = Math.max(...ok.map(f => dayNum(f.finish)));
  return { finish: isoOf(e), makespan: e - s + 1, cost: ok.reduce((x, f) => x + f.cost, 0), members: facts.length, failed: facts.length - ok.length };
}
