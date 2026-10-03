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
const DAY = 864e5;
export const dayNum = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
export const isoOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- reading a member
export function readFacts(E, project, spec = {}) {
  const c = E.solveCPM(project);
  if (!c || c.ok === false) throw new Error((c && c.error) || 'the schedule has a logic loop');
  const start = spec.start || project.startDate || '2024-07-15', k = E.computeCosts ? E.computeCosts(project, c) : { total: 0 };
  const load = {}; let over = 0;
  for (const r of project.resources || []) {
    const u = c.usage[r.id]; if (!u) continue; let total = 0, peak = 0;
    for (let t = 0; t < u.length; t++) { total += u[t]; if (u[t] > peak) peak = u[t]; if (u[t] > r.cap + 1e-9) over++; }
    load[r.id] = { name: r.name, total, peak, cap: r.cap };
  }
  const late = project.deadlineWd != null && c.makespanWd > project.deadlineWd;
  const base = dayNum(start), ms = (project.activities || []).filter(a => (a.dur | 0) === 0).map(a => ({ id: a.id, name: a.name, date: isoOf(base + (c.ES[a.id] | 0)) }));
  return { status: 'ok', id: spec.id, name: spec.name || project.name, version: spec.version || 'Update 1', dataDate: spec.dataDate || isoOf(base + (project.dataDate | 0)), start, finish: isoOf(base + Math.max(0, c.makespan - 1)),
    makespan: c.makespan, makespanWd: c.makespanWd, cost: k.total, load, progress: spec.progress == null ? 0 : +spec.progress, health: late ? 'bad' : over ? 'warn' : 'good', overloads: over, milestones: ms, cpm: { ES: c.ES, EF: c.EF }, usage: c.usage, caps: Object.fromEntries((project.resources || []).map(r => [r.id, r.cap])) };
}
export function readMember(E, spec, loader) {
  try { return readFacts(E, loader(spec), spec); } catch (e) { return { status: 'failed', id: spec.id, name: spec.name, version: spec.version || null, dataDate: spec.dataDate || null, start: null, finish: null, error: String((e && e.message) || e) }; }
}

// ---------------------------------------------------------------- the PBS (no depth limit)
export const newProgramme = (name) => ({ name: String(name || 'Programme'), members: [], pbs: [], links: [], priority: {}, sharedLevelling: false });
export function addNode(prog, node) {
  if (!node || !node.id || !String(node.name || '').trim()) return { ok: false, error: 'a PBS node needs an id and a name' };
  if (prog.pbs.some(n => n.id === node.id)) return { ok: false, error: 'PBS node ' + node.id + ' exists' };
  if (node.parent != null && !prog.pbs.some(n => n.id === node.parent)) return { ok: false, error: 'parent ' + node.parent + ' is not a PBS node' };
  return { ok: true, prog: { ...prog, pbs: [...prog.pbs, { id: node.id, name: node.name, parent: node.parent == null ? null : node.parent }] } };
}
/** a node may move under any node that is not itself or one of its descendants */
export function moveNode(prog, id, parent) {
  if (!prog.pbs.some(n => n.id === id)) return { ok: false, error: 'no PBS node ' + id };
  if (parent != null) {
    if (!prog.pbs.some(n => n.id === parent)) return { ok: false, error: 'no PBS node ' + parent };
    const up = new Map(prog.pbs.map(n => [n.id, n.parent])); let p = parent;
    while (p != null) { if (p === id) return { ok: false, error: 'a node cannot move under itself or its own descendant (cycle)' }; p = up.get(p); }
  }
  return { ok: true, prog: { ...prog, pbs: prog.pbs.map(n => (n.id === id ? { ...n, parent: parent == null ? null : parent } : n)) } };
}
export function assignMember(prog, memberId, nodeId) {
  if (nodeId != null && !prog.pbs.some(n => n.id === nodeId)) return { ok: false, error: 'no PBS node ' + nodeId };
  return { ok: true, prog: { ...prog, members: prog.members.map(m => (m.id === memberId ? { ...m, node: nodeId == null ? null : nodeId } : m)) } };
}
/** depth-first rows { kind: 'node' | 'member', id, name, depth, ... } with the roll-up of the members below a node (iterative: any nesting depth) */
export function pbsRows(prog, facts = {}) {
  const kids = new Map(), mem = new Map();
  for (const n of prog.pbs) { const k = n.parent == null ? '' : n.parent; (kids.get(k) || kids.set(k, []).get(k)).push(n); }
  for (const m of prog.members) { const k = m.node == null ? '' : m.node; (mem.get(k) || mem.set(k, []).get(k)).push(m); }
  const roll = new Map(), order = [], stack = [...(kids.get('') || [])].reverse().map(n => ({ n, d: 0 }));
  while (stack.length) { const { n, d } = stack.pop(); order.push({ n, d }); for (const c of [...(kids.get(n.id) || [])].reverse()) stack.push({ n: c, d: d + 1 }); }
  const add = (acc, f) => { acc.members++; if (!f || f.status !== 'ok') { acc.failed++; return; } acc.cost += f.cost; if (acc.start == null || f.start < acc.start) acc.start = f.start; if (acc.finish == null || f.finish > acc.finish) acc.finish = f.finish; };
  const empty = () => ({ members: 0, failed: 0, cost: 0, start: null, finish: null });
  for (const { n } of [...order].reverse()) { // children before parents
    const acc = empty(); for (const m of mem.get(n.id) || []) add(acc, facts[m.id]);
    for (const c of kids.get(n.id) || []) { const r = roll.get(c.id); acc.members += r.members; acc.failed += r.failed; acc.cost += r.cost; if (r.start && (acc.start == null || r.start < acc.start)) acc.start = r.start; if (r.finish && (acc.finish == null || r.finish > acc.finish)) acc.finish = r.finish; }
    roll.set(n.id, acc);
  }
  const rows = [];
  const pushMembers = (key, d) => { for (const m of mem.get(key) || []) rows.push({ kind: 'member', id: m.id, name: m.name, depth: d, node: key || null, facts: facts[m.id] || null }); };
  pushMembers('', 0);
  for (const { n, d } of order) { rows.push({ kind: 'node', id: n.id, name: n.name, depth: d, roll: roll.get(n.id) }); pushMembers(n.id, d + 1); }
  return rows;
}
export const depthOf = (prog, id) => { const up = new Map(prog.pbs.map(n => [n.id, n.parent])); let d = 0, p = up.get(id); while (p != null) { d++; p = up.get(p); } return d; };

// ---------------------------------------------------------------- cross-project links and the dates they give
const TYPES = ['FS', 'SS', 'FF', 'SF'];
/** link: { id, from: { member, activity }, to: { member, activity }, type, lag } (lag in calendar days, may be negative) */
export function addLink(prog, link, facts = null) {
  const m = new Set(prog.members.map(x => x.id));
  if (!link || !link.from || !link.to) return { ok: false, error: 'a link needs a from and a to' };
  if (!m.has(link.from.member) || !m.has(link.to.member)) return { ok: false, error: 'both ends must be members of the programme' };
  if (link.from.member === link.to.member) return { ok: false, error: 'a cross-project link joins two different projects' };
  const type = link.type || 'FS'; if (!TYPES.includes(type)) return { ok: false, error: 'type is FS, SS, FF or SF' };
  if (facts) for (const e of [link.from, link.to]) { const f = facts[e.member]; if (f && f.status === 'ok' && !(e.activity in f.cpm.ES)) return { ok: false, error: 'no activity ' + e.activity + ' in ' + e.member }; }
  const next = { id: link.id || 'L' + (prog.links.length + 1), from: link.from, to: link.to, type, lag: link.lag | 0 };
  if (memberOrder({ ...prog, links: [...prog.links, next] }) == null) return { ok: false, error: 'this link closes a loop between projects' };
  return { ok: true, prog: { ...prog, links: [...prog.links, next] }, link: next };
}
export const removeLink = (prog, id) => ({ ...prog, links: prog.links.filter(l => l.id !== id) });
/** members in link order, the first available of highest priority first (Kahn); null when the member graph has a loop */
function memberOrder(prog) {
  const ids = prog.members.map(m => m.id), indeg = Object.fromEntries(ids.map(i => [i, 0]));
  for (const l of prog.links) indeg[l.to.member]++;
  const rank = (i) => (prog.priority[i] == null ? 1e9 : prog.priority[i]), pos = Object.fromEntries(ids.map((i, k) => [i, k])), out = [], left = new Set(ids);
  while (left.size) {
    const ready = [...left].filter(i => indeg[i] === 0).sort((a, b) => rank(a) - rank(b) || pos[a] - pos[b]);
    if (!ready.length) return null;
    const i = ready[0]; left.delete(i); out.push(i);
    for (const l of prog.links) if (l.from.member === i) indeg[l.to.member]--;
  }
  return out;
}
const needed = (l, ff, ft, tA, tB) => { // calendar-day offset member `to` needs so the link holds, given the shifted day numbers of both starts
  const a = l.type[0] === 'F' ? tA + ff.cpm.EF[l.from.activity] : tA + ff.cpm.ES[l.from.activity];
  const b = l.type[1] === 'F' ? tB + ft.cpm.EF[l.to.activity] : tB + ft.cpm.ES[l.to.activity];
  return a + l.lag - b;
};
/** { [member]: { offset, start, finish } }: each member starts no earlier than its own start; every link pushes its successor later. error when a loop exists. */
export function programmeDates(prog, facts, base = {}) {
  const order = memberOrder(prog); if (!order) return { ok: false, error: 'the cross-project links form a loop' };
  const dates = {};
  for (const id of order) {
    const f = facts[id]; if (!f || f.status !== 'ok') continue;
    let off = Math.max(0, base[id] | 0);
    for (const l of prog.links) {
      if (l.to.member !== id) continue; const fa = facts[l.from.member], d = dates[l.from.member];
      if (!fa || fa.status !== 'ok' || !d) continue; // a failed predecessor cannot push: said by the window
      off = Math.max(off, needed(l, fa, f, dayNum(fa.start) + d.offset, dayNum(f.start)));
    }
    dates[id] = { offset: off, start: isoOf(dayNum(f.start) + off), finish: isoOf(dayNum(f.finish) + off) };
  }
  return { ok: true, dates, order };
}

// ---------------------------------------------------------------- priorities and shared levelling
export const setPriority = (prog, id, n) => ({ ...prog, priority: { ...prog.priority, [id]: Math.max(1, n | 0) } });
export const ranked = (prog) => { const r = (m) => (prog.priority[m.id] == null ? 1e9 : prog.priority[m.id]); return [...prog.members].sort((a, b) => r(a) - r(b) || prog.members.indexOf(a) - prog.members.indexOf(b)); };
/**
 * Resources with the same id are one pool across the programme (capacity = the largest a member declares). Members go in link order, highest priority first; each starts at the
 * earliest whole-member offset (>= its link offset) at which the pool is never over capacity. A member that is over capacity on its own is placed at its link offset and flagged.
 * -> { ok, placements: [{ member, offset, delay, selfOver }], over } ; delay = days beyond the link offset. The members themselves are not changed.
 */
export function sharedLevel(prog, facts) {
  const order = memberOrder(prog); if (!order) return { ok: false, error: 'the cross-project links form a loop' };
  const caps = {}, used = {}, dates = {}, placements = [];
  for (const id of order) { const f = facts[id]; if (f && f.status === 'ok') for (const [r, c] of Object.entries(f.caps)) caps[r] = Math.max(caps[r] || 0, c); }
  for (const id of order) {
    const f = facts[id]; if (!f || f.status !== 'ok') continue;
    let lower = 0;
    for (const l of prog.links) if (l.to.member === id && dates[l.from.member]) { const fa = facts[l.from.member]; lower = Math.max(lower, needed(l, fa, f, dayNum(fa.start) + dates[l.from.member].offset, dayNum(f.start))); }
    lower = Math.max(0, lower);
    const abs0 = dayNum(f.start), fits = (off) => {
      for (const [r, u] of Object.entries(f.usage)) for (let t = 0; t < u.length; t++) { if (!u[t]) continue; const day = abs0 + off + t; if ((used[r] && used[r][day] || 0) + u[t] > caps[r] + 1e-9) return false; }
      return true;
    };
    let off = lower; const solo = Object.entries(f.usage).some(([r, u]) => { for (let t = 0; t < u.length; t++) if (u[t] > caps[r] + 1e-9) return true; return false; });
    if (!solo) { const limit = lower + 4000; while (!fits(off) && off < limit) off++; }
    for (const [r, u] of Object.entries(f.usage)) { const m = used[r] || (used[r] = {}); for (let t = 0; t < u.length; t++) if (u[t]) m[abs0 + off + t] = (m[abs0 + off + t] || 0) + u[t]; }
    dates[id] = { offset: off, start: isoOf(abs0 + off), finish: isoOf(dayNum(f.finish) + off) };
    placements.push({ member: id, offset: off, delay: off - lower, selfOver: solo });
  }
  let over = 0; for (const [r, m] of Object.entries(used)) for (const v of Object.values(m)) if (v > caps[r] + 1e-9) over++;
  return { ok: true, placements, dates, over };
}
/** the dates the programme shows: the cross links alone, or links plus shared levelling when the toggle is on */
export function planDates(prog, facts) {
  if (prog.sharedLevelling) { const s = sharedLevel(prog, facts); return s.ok ? { ok: true, dates: s.dates, shared: s } : s; }
  return programmeDates(prog, facts);
}

// ---------------------------------------------------------------- the Projects Gantt, tiles, report
export function ganttRows(prog, facts) {
  const p = planDates(prog, facts), dates = p.ok ? p.dates : {};
  return ranked({ ...prog, members: prog.members }).map(m => {
    const f = facts[m.id], d = dates[m.id];
    if (!f || f.status !== 'ok') return { id: m.id, name: m.name, status: 'failed', error: f && f.error, version: m.version || null, dataDate: m.dataDate || null, priority: prog.priority[m.id] || null };
    return { id: m.id, name: m.name, status: 'ok', version: f.version, dataDate: f.dataDate, start: d ? d.start : f.start, finish: d ? d.finish : f.finish, ownStart: f.start, ownFinish: f.finish, offset: d ? d.offset : 0, health: f.health, progress: f.progress, priority: prog.priority[m.id] || null, milestones: f.milestones.map(x => ({ ...x, date: isoOf(dayNum(x.date) + (d ? d.offset : 0)) })), node: m.node || null };
  });
}
/** tiles: cost, resource load and progress summed over the members READ; a failed read stays in `rows` with no figure and is counted, every figure cites version and data date */
export function dashboard(prog, facts) {
  const rows = prog.members.map(m => { const f = facts[m.id]; return f && f.status === 'ok' ? { id: m.id, name: m.name, status: 'ok', version: f.version, dataDate: f.dataDate, cost: f.cost, progress: f.progress, load: f.load } : { id: m.id, name: m.name, status: 'failed', version: (f && f.version) || m.version || null, dataDate: (f && f.dataDate) || m.dataDate || null, error: (f && f.error) || 'not read' }; });
  const ok = rows.filter(r => r.status === 'ok'), cite = (r, v) => ({ member: r.name, version: r.version, dataDate: r.dataDate, value: v });
  const cost = { sum: ok.reduce((s, r) => s + r.cost, 0), from: ok.map(r => cite(r, r.cost)) };
  const res = {};
  for (const r of ok) for (const [id, l] of Object.entries(r.load)) { const x = res[id] || (res[id] = { name: l.name, total: 0, from: [] }); x.total += l.total; x.from.push(cite(r, l.total)); }
  const w = ok.reduce((s, r) => s + r.cost, 0), progress = { value: ok.length ? r2(w ? ok.reduce((s, r) => s + r.progress * r.cost, 0) / w : ok.reduce((s, r) => s + r.progress, 0) / ok.length) : null, weighting: w ? 'cost' : 'equal', from: ok.map(r => cite(r, r.progress)) };
  return { rows, read: ok.length, failed: rows.length - ok.length, members: rows.length, cost, load: res, progress };
}
export function reportRows(prog, facts) {
  const g = ganttRows(prog, facts), pbs = new Map(prog.pbs.map(n => [n.id, n.name]));
  return g.map(r => ({ member: r.name, pbs: r.node ? pbs.get(r.node) || '' : '', version: r.version || '', dataDate: r.dataDate || '', start: r.start || '', finish: r.finish || '', health: r.status === 'ok' ? r.health : 'failed read', cost: r.status === 'ok' ? facts[r.id].cost : '', progress: r.status === 'ok' ? r.progress : '', priority: r.priority == null ? '' : r.priority, note: r.status === 'ok' ? '' : r.error }));
}
const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const CSV_HEAD = ['Project', 'PBS', 'Version', 'Data date', 'Start', 'Finish', 'Health', 'Cost', 'Progress %', 'Priority', 'Note'];
export const reportCsv = (rows) => [CSV_HEAD, ...rows.map(r => [r.member, r.pbs, r.version, r.dataDate, r.start, r.finish, r.health, r.cost, r.progress, r.priority, r.note])].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** a print-ready page (A4, repeated head): the browser's Print to PDF, or the server's /reports/pdf, turns it into the PDF */
export function reportHtml(prog, facts, o = {}) {
  const rows = reportRows(prog, facts), d = dashboard(prog, facts);
  const body = rows.map(r => '<tr><td>' + [r.member, r.pbs, r.version, r.dataDate, r.start, r.finish, r.health, r.cost === '' ? '' : Math.round(r.cost).toLocaleString('en-US'), r.progress, r.priority, r.note].map(esc).join('</td><td>') + '</td></tr>').join('');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(prog.name) + ' portfolio report</title><style>@page{size:A4;margin:14mm}body{font:11px/1.4 sans-serif;color:#16261F}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:3px 5px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}h1{font-size:16px}</style></head><body><h1>' + esc(prog.name) + '</h1><p>'
    + esc(o.line || '') + ' ' + d.read + ' of ' + d.members + ' projects read' + (d.failed ? ', ' + d.failed + ' failed read (no figure counted)' : '') + '. Cost ' + Math.round(d.cost.sum).toLocaleString('en-US') + '.</p><table><thead><tr>' + CSV_HEAD.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + body + '</tbody></table></body></html>';
}
/** what PROJPORTFOLIOCONSOLIDATE reports: the span and cost of the members read; the members are untouched */
export function consolidate(facts) {
  const ok = facts.filter(f => f && f.status === 'ok');
  if (!ok.length) return { finish: null, makespan: null, cost: 0, members: facts.length, failed: facts.length };
  const s = Math.min(...ok.map(f => dayNum(f.start))), e = Math.max(...ok.map(f => dayNum(f.finish)));
  return { finish: isoOf(e), makespan: e - s + 1, cost: ok.reduce((x, f) => x + f.cost, 0), members: facts.length, failed: facts.length - ok.length };
}
