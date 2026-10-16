// Portfolio properties and the records the Spider help adds around a programme (Wave D). Pure. A programme without any of these records is byte-identical to before:
// `prog.props`, `prog.sources` and `member.props` exist only once set.
//
//   portfolioProps / setPortfolioProps        Portfolio properties: code, version, storage (document | file | server), discount rate (% a year, used by the NPV / IRR columns)
//   addProjectFromFile / fileLoader / removeMember   Add project from file: the project is kept as text in prog.sources[id] (2 MB each), member src 'file'
//   memberProps / setMemberProps              Multi-project properties (one patch, several projects) and Project in portfolio properties: type, short name, calendar,
//                                             ASAP / ALAP date, manager, responsible, storage. ASAP is a start floor in portfolio.js (links and shared levelling);
//                                             ALAP only flags a late finish (`alapLate` on the Gantt row). Calendar, manager, responsible and storage are labels the plan does not use.
//   resourceAssignments / resourceAssignmentsCsv   the 'Resource assignments to projects' view: per resource, capacity, unit-days, each project's peak
//   financeOfFlows / memberFinance / registerRows  NPV and IRR of each project's cash flow (the F78 monthly net flow, spend negative) for the register
//   treeDiagram                                the Projects Hierarchy as a tree: column = depth, row = leaf order, a node at the mean row of its children (iterative)
import { serializeProject, reviveProject } from '../../projects/store.js';
import { analyse } from './finance.js';
import { readMemberCost, expenses } from './portfolioExpenses.js';
import { reportCells, CSV_HEAD, ranked } from './portfolio.js';
import { csvCell } from '../../util/csv.js';
import { writeXlsx } from '../../analysis/forensics/xlsx.js';

export const STORAGE_KINDS = ['document', 'file', 'server'];
export const PROJECT_TYPES = ['project', 'subproject', 'template']; // ASSUMED list: the help text names no other types
const MAX_SOURCE = 2e6, text = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const validIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const codeOk = (c) => !/[\s.\/:*?"<>|]/.test(c); // Help (Portfolio properties): the code names the portfolio file; no spaces or periods
const storageOf = (s) => ({ kind: STORAGE_KINDS.includes(s && s.kind) ? s.kind : 'document', ref: text(s && s.ref, 300) });

// ---------------------------------------------------------------- Portfolio properties
export const portfolioProps = (prog) => { const p = prog.props || {}; return { code: p.code || '', version: p.version || '', storage: storageOf(p.storage), rate: p.rate == null ? 10 : p.rate, note: p.note || '', targetFinish: p.targetFinish || '' }; };
export function setPortfolioProps(prog, patch) {
  const cur = portfolioProps(prog), n = { ...cur };
  if ('code' in patch) n.code = text(patch.code, 40);
  if ('version' in patch) n.version = text(patch.version, 40);
  if ('storage' in patch) { if (!STORAGE_KINDS.includes(patch.storage && patch.storage.kind)) return { ok: false, error: 'storage is document, file or server' }; n.storage = storageOf(patch.storage); }
  if ('code' in patch && !codeOk(n.code)) return { ok: false, error: 'the code is a file name: no spaces or periods' };
  if ('note' in patch) n.note = text(patch.note, 500);
  if ('targetFinish' in patch) { if (patch.targetFinish && !validIso(patch.targetFinish)) return { ok: false, error: 'target finish is a date (yyyy-mm-dd)' }; n.targetFinish = patch.targetFinish || ''; }
  if ('rate' in patch) { const r = +patch.rate; if (!Number.isFinite(r)) return { ok: false, error: 'the rate is a number' }; n.rate = Math.min(100, Math.max(0, r)); }
  return { ok: true, prog: { ...prog, props: n } };
}

// ---------------------------------------------------------------- Add project from file
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'project';
/** project: an engine project already read from a file by the window (readSchedule). The member keeps its own copy as text, so the programme file carries it.
 *  idBase / title name the member instead of the file name; member: more fields of the member record (group work adds props and group). */
export function addProjectFromFile(E, prog, { name, project, idBase, title, member: extra }) {
  if (!project || !(project.activities || []).length) return { ok: false, error: 'the file has no activities' };
  const stored = serializeProject(project);
  if (stored.length > MAX_SOURCE) return { ok: false, error: 'the project is over 2 MB; open it as its own project instead' };
  const label = title || String(name || 'Project').replace(/\.[^.]*$/, '').trim() || 'Project', base = slug(idBase || label), ids = new Set(prog.members.map(m => m.id));
  let id = base, k = 1; while (ids.has(id)) id = base + '_' + (++k);
  const start = project.startDate || '2024-07-15';
  const member = { id, name: k > 1 ? label + ' (' + k + ')' : label, src: 'file', version: 'Update 1', dataDate: start, start, progress: 0, node: null, ...(extra || {}) };
  return { ok: true, id, prog: { ...prog, members: [...prog.members, member], sources: { ...(prog.sources || {}), [id]: stored } } };
}
export const fileLoader = (E, prog, base) => (spec) => {
  if (spec.src !== 'file') return base(spec);
  const t = (prog.sources || {})[spec.id]; if (!t) throw new Error('the stored file of ' + spec.id + ' is missing');
  return reviveProject(E, t);
};
export function removeMember(prog, id) {
  const next = { ...prog, members: prog.members.filter(m => m.id !== id), links: prog.links.filter(l => l.from.member !== id && l.to.member !== id), priority: { ...prog.priority } };
  delete next.priority[id];
  if (prog.sources && id in prog.sources) { next.sources = { ...prog.sources }; delete next.sources[id]; }
  if (prog.reserves) next.reserves = Object.fromEntries(Object.entries(prog.reserves).filter(([, h]) => h.member !== id));
  return next;
}

// ---------------------------------------------------------------- Multi-project / Project in portfolio properties
export const memberProps = (m) => { const p = (m && m.props) || {}; return { type: p.type || 'project', shortName: p.shortName || '', calendar: p.calendar || '', asap: p.asap || '', alap: p.alap || '', manager: p.manager || '', responsible: p.responsible || '', storage: storageOf(p.storage), code: p.code || '', color: p.color || '' }; };
export function setMemberProps(prog, ids, patch) {
  if (!ids || !ids.length) return { ok: false, error: 'choose at least one project' };
  const known = new Set(prog.members.map(m => m.id)); for (const i of ids) if (!known.has(i)) return { ok: false, error: 'no project ' + i };
  if ('type' in patch && !PROJECT_TYPES.includes(patch.type)) return { ok: false, error: 'type is ' + PROJECT_TYPES.join(', ') };
  for (const k of ['asap', 'alap']) if (patch[k] && !validIso(patch[k])) return { ok: false, error: k.toUpperCase() + ' is a date (yyyy-mm-dd)' };
  if ('storage' in patch && !STORAGE_KINDS.includes(patch.storage && patch.storage.kind)) return { ok: false, error: 'storage is document, file or server' };
  if ('code' in patch && patch.code) {
    if (ids.length > 1) return { ok: false, error: 'one code cannot go to several projects' };
    if (!codeOk(patch.code)) return { ok: false, error: 'the code has no spaces or periods' };
    if (prog.members.some(m => m.id !== ids[0] && memberProps(m).code === patch.code)) return { ok: false, error: 'the code ' + patch.code + ' is used by another project' };
  }
  if (patch.color && !/^#[0-9a-fA-F]{6}$/.test(patch.color)) return { ok: false, error: 'the colour is #rrggbb' };
  const members = [];
  for (const m of prog.members) {
    if (!ids.includes(m.id)) { members.push(m); continue; }
    const n = memberProps(m);
    for (const k of ['manager', 'responsible', 'calendar']) if (k in patch) n[k] = text(patch[k], 80);
    if ('type' in patch) n.type = patch.type;
    if ('code' in patch) n.code = text(patch.code, 40);
    if ('color' in patch) n.color = patch.color || '';
    if ('shortName' in patch) n.shortName = text(patch.shortName, 12);
    if ('asap' in patch) n.asap = patch.asap || '';
    if ('alap' in patch) n.alap = patch.alap || '';
    if ('storage' in patch) n.storage = storageOf(patch.storage);
    if (n.asap && n.alap && n.asap > n.alap) return { ok: false, error: 'the ASAP date is after the ALAP date (' + m.name + ')' };
    members.push({ ...m, props: n });
  }
  return { ok: true, prog: { ...prog, members } };
}

// ---------------------------------------------------------------- Resource assignments to projects
export function resourceAssignments(prog, facts) {
  const ok = prog.members.filter(m => facts[m.id] && facts[m.id].status === 'ok'), by = {};
  for (const m of ok) for (const [id, l] of Object.entries(facts[m.id].load)) {
    const r = by[id] || (by[id] = { id, name: l.name, cap: 0, total: 0, peakSum: 0, cells: {} });
    r.cap = Math.max(r.cap, l.cap); r.total += l.total; r.peakSum += l.peak; r.cells[m.id] = { total: l.total, peak: l.peak, from: l.from || '', to: l.to || '', float: l.float == null ? '' : l.float };
  }
  const rows = Object.values(by).sort((a, b) => (a.id < b.id ? -1 : 1)).map(r => ({ ...r, over: r.peakSum > r.cap + 1e-9 }));
  return { members: ok.map(m => ({ id: m.id, name: m.name })), rows, failed: prog.members.filter(m => !(facts[m.id] && facts[m.id].status === 'ok')).map(m => m.id) };
}
export const resourceAssignmentsCsv = (t) => [['Resource', 'Name', 'Capacity', 'Unit-days', 'Sum of peaks', ...t.members.map(m => m.name)],
  ...t.rows.map(r => [r.id, r.name, r.cap, r.total, r.peakSum, ...t.members.map(m => (r.cells[m.id] ? r.cells[m.id].peak : ''))])].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';

// ---------------------------------------------------------------- NPV / IRR of each project (register columns)
/** flows: net cash flow per period (income positive); rate: % a year. -> { npv, irr (% per period), irrAnnual, irrStatus } */
export function financeOfFlows(flows, { rate = 10, period = 'month' } = {}) {
  const a = analyse({ components: [{ name: 'Net', rate, flows }], period, rateBasis: 'annual' });
  return { npv: a.npv, irr: a.irr, irrAnnual: a.irrAnnual, irrStatus: a.irrInfo.status };
}
/** { [member]: { npv, irr (% a year or null), irrStatus } } from the F78 monthly cash flow of each project read (spend = negative flow); a failed read has no entry */
export function memberFinance(E, prog, loader) {
  const rate = portfolioProps(prog).rate, out = {};
  for (const m of prog.members) {
    const read = readMemberCost(E, m, loader); if (read.status !== 'ok') continue;
    const v = expenses([read], { basis: 'total', period: 'month' }).series, f = financeOfFlows((v ? v.values : []).map(x => -x), { rate, period: 'month' });
    out[m.id] = { npv: f.npv, irr: f.irrAnnual, irrStatus: f.irrStatus };
  }
  return out;
}
export const REGISTER_EXTRA = ['NPV', 'IRR % a year'];
/** [header, ...rows]: the report columns plus NPV and IRR; no IRR (cost only, several roots) is blank */
export function registerRows(rows, fin, prog) {
  const ids = ranked(prog).map(m => m.id), r2 = (x) => Math.round(x * 100) / 100;
  return [[...CSV_HEAD, ...REGISTER_EXTRA], ...rows.map((r, i) => { const f = fin[ids[i]]; return [...reportCells(r), f ? r2(f.npv) : '', f && f.irr != null ? r2(f.irr) : '']; })];
}

/** the register as an .xlsx (Uint8Array), and one project as an .xer text (Primavera export of the member, on its own start date) */
export const registerXlsx = (rows) => writeXlsx([{ name: 'Register', rows }]);
export function memberXer(E, spec, loader) {
  const p = loader(spec), c = E.solveCPM(p); if (!c || c.ok === false) throw new Error((c && c.error) || 'the schedule has a logic loop');
  return E.toXER(p, c, { start: spec.start || p.startDate || '2024-07-15' });
}

// ---------------------------------------------------------------- Projects Hierarchy as a tree diagram
export function treeDiagram(prog, facts = {}) {
  const kids = new Map(), push = (k, v) => (kids.get(k) || kids.set(k, []).get(k)).push(v);
  const nodeIds = new Set(prog.pbs.map(n => n.id));
  for (const n of prog.pbs) push(n.parent == null || !nodeIds.has(n.parent) ? '' : n.parent, { kind: 'node', id: n.id, name: n.name });
  for (const m of prog.members) push(m.node == null || !nodeIds.has(m.node) ? '' : m.node, { kind: 'member', id: m.id, name: m.name, failed: !(facts[m.id] && facts[m.id].status === 'ok') && m.id in facts });
  const boxes = [], edges = [], seen = new Set(), place = new Map(); let leaf = 0, maxCol = 0;
  const stack = [{ key: '', col: -1, post: false, self: null }];
  while (stack.length) {
    const t = stack.pop();
    if (t.post) { const rs = (t.self.kind === 'node' ? kids.get(t.self.id) || [] : []).map(c => place.get(c.kind + ':' + c.id)); const row = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : leaf++; place.set(t.self.kind + ':' + t.self.id, row); boxes.push({ ...t.self, col: t.col, row }); continue; }
    const list = kids.get(t.self ? t.self.id : '') || [];
    if (t.self) stack.push({ ...t, post: true });
    for (const c of [...list].reverse()) {
      const key = c.kind + ':' + c.id; if (seen.has(key)) continue; seen.add(key);
      maxCol = Math.max(maxCol, t.col + 1); if (t.self) edges.push({ from: t.self.id, to: c.id });
      if (c.kind === 'node') stack.push({ key, col: t.col + 1, post: false, self: c }); else stack.push({ key, col: t.col + 1, post: true, self: c });
    }
  }
  return { boxes, edges, cols: boxes.length ? maxCol + 1 : 0, rows: leaf };
}
