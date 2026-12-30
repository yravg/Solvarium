// Activity Details wave W5. Posts, notes, feedback, documents and risk links sit on project.ext.P6BP[activityId].
// Expense lines sit on a.exp[]. a.actCost stays the sum: resource actuals plus these lines.
export const EXT = 'P6BP';
const ACCRUAL_CODES = ['CL_Start', 'CL_End', 'CL_Uniform'];
export const ACCRUAL = [
  ['CL_Start', 'ws.p6bp5.acc_start'],
  ['CL_End', 'ws.p6bp5.acc_end'],
  ['CL_Uniform', 'ws.p6bp5.acc_uniform'],
];

let seq = 0;
const nid = (p?: any) => { seq += 1; return p + seq.toString(36) + Date.now().toString(36); };
const num = (v?: any) => { const n = Number(String(v == null ? '' : v).trim()); return Number.isFinite(n) ? n : null; };
const round = (n?: any) => +((Number(n) || 0).toFixed(6));

export function rowOf(bag?: any, aid?: any) {
  const r = bag && bag[aid];
  return r && typeof r === 'object' ? r : {};
}
function put(bag?: any, aid?: any, patch?: any) {
  const base = bag && typeof bag === 'object' ? bag : {};
  return { ...base, [aid]: { ...rowOf(base, aid), ...patch } };
}

export function authorOf(state?: any) {
  const n = state && String(state.userName || '').trim();
  return n || 'You';
}

export function addPost(bag?: any, aid?: any, text?: any, author?: any, at = Date.now()) {
  const t = String(text == null ? '' : text).trim();
  if (!t || !aid) return null;
  const posts = [...(rowOf(bag, aid).posts || []), { id: nid('d'), author: author || 'You', at, text: t }];
  return put(bag, aid, { posts });
}

export function visiblePosts(posts?: any, show?: any, author?: any, sort?: any) {
  const who = author || 'You';
  let list = posts || [];
  if (show === 'sent') list = list.filter((p?: any) => p.author === who);
  else if (show === 'received') list = list.filter((p?: any) => p.author !== who);
  const dir = sort === 'oldest' ? 1 : -1;
  return list.slice().sort((a?: any, b?: any) => (a.at - b.at) * dir || String(a.id).localeCompare(String(b.id)));
}

export function addNote(bag?: any, aid?: any, text?: any, at = Date.now()) {
  const t = String(text == null ? '' : text).trim();
  if (!t || !aid) return null;
  return put(bag, aid, { notes: [...(rowOf(bag, aid).notes || []), { id: nid('n'), at, text: t }] });
}

export function addFeedback(bag?: any, aid?: any, text?: any, at = Date.now()) {
  const t = String(text == null ? '' : text).trim();
  if (!t || !aid) return null;
  const feedback = [...(rowOf(bag, aid).feedback || []), { id: nid('f'), at, text: t }];
  return put(bag, aid, { feedback, feedbackNew: true });
}

export function setFeedbackNew(bag?: any, aid?: any, on?: any) {
  if (!aid) return null;
  return put(bag, aid, { feedbackNew: !!on });
}

function recompute(e?: any, pct?: any) {
  const units = Number(e.units) || 0;
  const price = Number(e.price) || 0;
  const budgeted = e.budgetedTyped ? (Number(e.budgeted) || 0) : round(units * price);
  let actual = Number(e.actual) || 0;
  let remaining = e.remainingTyped ? (Number(e.remaining) || 0) : round(budgeted - actual);
  if (e.auto) {
    actual = round(budgeted * (Number(pct) || 0) / 100);
    remaining = round(budgeted - actual);
  }
  return { ...e, units, price, budgeted, actual, remaining };
}

export function addExpense(exp?: any) {
  return [...(exp || []), recompute({
    id: nid('e'), item: '(New Expense Item)', category: '', accrual: 'CL_Uniform', units: 0, price: 0,
    budgeted: 0, budgetedTyped: false, actual: 0, remaining: 0, remainingTyped: false,
    vendor: '', auto: false, acct: '', doc: '', uom: '', actUnits: 0, remainUnits: 0,
  }, 0)];
}

const NUM_FIELDS = new Set(['units', 'price', 'budgeted', 'actual', 'remaining', 'actUnits', 'remainUnits']);
export function patchExpense(exp?: any, id?: any, field?: any, raw?: any, pct?: any) {
  let changed = false;
  const out = (exp || []).map((e?: any) => {
    if (e.id !== id) return e;
    const next = { ...e };
    if (field === 'auto') {
      const on = raw === true || raw === 'true';
      if (!!e.auto === on) return e;
      next.auto = on;
    } else if (field === 'accrual') {
      if (!ACCRUAL_CODES.includes(raw) || e.accrual === raw) return e;
      next.accrual = raw;
    } else if (NUM_FIELDS.has(field)) {
      const n = num(raw);
      if (n == null) return e;
      const lockBudget = field === 'budgeted' && !e.budgetedTyped;
      const clearAuto = field === 'actual' && e.auto;
      if (e[field] === n && !lockBudget && !clearAuto) return e;
      next[field] = n;
      if (field === 'budgeted') next.budgetedTyped = true;
      if (field === 'remaining') next.remainingTyped = true;
      if (field === 'actual') next.auto = false;
    } else if (String(e[field] == null ? '' : e[field]) === String(raw)) return e;
    else next[field] = String(raw);
    changed = true;
    return recompute(next, pct);
  });
  return changed ? out : exp;
}

export function deleteExpense(exp?: any, id?: any) {
  const next = (exp || []).filter((e?: any) => e.id !== id);
  return next.length === (exp || []).length ? exp : next;
}

function actualSum(exp?: any) {
  return round((exp || []).reduce((s?: any, e?: any) => s + (Number(e.actual) || 0), 0));
}

export function commitExpenses(project?: any, id?: any, exp?: any) {
  const a = project && project.activities && project.activities.find((x?: any) => x.id === id);
  if (!a || !Array.isArray(exp)) return { ok: false, error: 'ws.p6bp5.err_act' };
  const actCost = round((Number(a.actCost) || 0) - actualSum(a.exp) + actualSum(exp));
  return {
    ok: true,
    label: 'ws.p6bp5.exp_save',
    project: { ...project, activities: project.activities.map((x?: any) => (x.id === id ? { ...x, exp, actCost } : x)) },
  };
}

export function actPct(a?: any) {
  if (!a) return 0;
  const n = Number(a.phys != null ? a.phys : a.pct);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

export function projectExpenseCount(project?: any) {
  return (project && project.activities || []).reduce((n?: any, a?: any) => n + ((a.exp && a.exp.length) || 0), 0);
}

export function derived(e?: any, ctx?: any) {
  const budgeted = Number(e.budgeted) || 0;
  const actual = Number(e.actual) || 0;
  const remaining = Number(e.remaining) || 0;
  const c = ctx || {};
  return {
    atCost: round(actual + remaining),
    expPct: budgeted ? +(100 * actual / budgeted).toFixed(2) : 0,
    over: actual > budgeted,
    atUnits: round((Number(e.actUnits) || 0) + (Number(e.remainUnits) || 0)),
    actName: c.actName || '',
    project: c.projectName || '',
    count: c.count || 0,
  };
}

// Captions trimmed. Groups follow the Expenses chooser (P6BP-118): Costs, then General, then Units.
const EXP_CATALOGUE = [
  { field: 'atCost', group: 'ws.p6bp5.grp_costs', key: 'ws.p6bp5.col_at_cost', edit: 'ro' },
  { field: 'item', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_item', edit: 'text' },
  { field: 'category', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_category', edit: 'text' },
  { field: 'accrual', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_accrual', edit: 'accrual' },
  { field: 'price', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_price', edit: 'num' },
  { field: 'budgeted', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_budget', edit: 'num' },
  { field: 'actual', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_actual', edit: 'num' },
  { field: 'remaining', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_remain', edit: 'num' },
  { field: 'vendor', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_vendor', edit: 'text' },
  { field: 'auto', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_auto', edit: 'check' },
  { field: 'actName', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_act_name', edit: 'ro' },
  { field: 'acct', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_acct', edit: 'text' },
  { field: 'doc', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_doc', edit: 'text' },
  { field: 'expPct', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_exp_pct', edit: 'ro' },
  { field: 'over', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_over', edit: 'ro' },
  { field: 'project', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_project', edit: 'ro' },
  { field: 'count', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_count', edit: 'ro' },
  { field: 'uom', group: 'ws.p6bp5.grp_general', key: 'ws.p6bp5.col_uom', edit: 'text' },
  { field: 'units', group: 'ws.p6bp5.grp_units', key: 'ws.p6bp5.col_units', edit: 'num' },
  { field: 'actUnits', group: 'ws.p6bp5.grp_units', key: 'ws.p6bp5.col_act_units', edit: 'num' },
  { field: 'atUnits', group: 'ws.p6bp5.grp_units', key: 'ws.p6bp5.col_at_units', edit: 'ro' },
  { field: 'remainUnits', group: 'ws.p6bp5.grp_units', key: 'ws.p6bp5.col_rem_units', edit: 'num' },
];
const EXP_DEFAULT = ['item', 'category', 'accrual', 'units', 'price', 'budgeted', 'actual', 'remaining', 'vendor', 'auto'];

export function colsOf(p6?: any) {
  if (p6 !== 'expenses') return null;
  return { catalogue: EXP_CATALOGUE, defaults: EXP_DEFAULT, pref: 'expCols' };
}

export function linkRisk(bag?: any, aid?: any, riskId?: any, register?: any) {
  if (!aid || !riskId || !(register || []).some((r?: any) => r && r.id === riskId)) return null;
  const cur = rowOf(bag, aid).risks || [];
  if (cur.includes(riskId)) return null;
  return put(bag, aid, { risks: [...cur, riskId] });
}

export function unlinkRisk(bag?: any, aid?: any, riskId?: any) {
  const cur = rowOf(bag, aid).risks || [];
  if (!cur.includes(riskId)) return null;
  return put(bag, aid, { risks: cur.filter((id?: any) => id !== riskId) });
}

export function riskRows(register?: any, ids?: any) {
  const by = new Map((register || []).filter((r?: any) => r && r.id).map((r?: any) => [r.id, r]));
  const out: any[] = [];
  for (const id of ids || []) {
    const r = by.get(id);
    if (!r) continue;
    out.push({ id: (r as any).id, name: (r as any).title || (r as any).name || '', category: (r as any).category || '', type: (r as any).type || (r as any).source || '', status: (r as any).status || '', owner: (r as any).owner || '' });
  }
  return out;
}

export function riskChoices(register?: any, ids?: any) {
  const have = new Set(ids || []);
  return (register || []).filter((r?: any) => r && r.id && !have.has(r.id));
}

export function pickRegister(live?: any, stored?: any) {
  if (Array.isArray(live) && live.length) return live;
  return Array.isArray(stored) ? stored : [];
}

export const RISK_COLS = [
  { field: 'id', key: 'ws.p6bp5.col_rid' },
  { field: 'name', key: 'ws.p6bp5.col_rname' },
  { field: 'category', key: 'ws.p6bp5.col_rcat' },
  { field: 'type', key: 'ws.p6bp5.col_rtype' },
  { field: 'status', key: 'ws.p6bp5.col_rstat' },
  { field: 'owner', key: 'ws.p6bp5.col_rowner' },
];

function httpUrl(raw?: any) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  let u: any;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u.href;
}

export function addDoc(bag?: any, aid?: any, draft?: any) {
  const title = String((draft && draft.title) || '').trim();
  if (!title || !aid) return { error: 'ws.p6bp5.err_title' };
  const url = httpUrl(draft.url);
  if (url == null) return { error: 'ws.p6bp5.err_url' };
  const docs = [...(rowOf(bag, aid).docs || []), { id: nid('w'), title, status: String(draft.status || '').trim(), wp: !!draft.wp, url }];
  return { bag: put(bag, aid, { docs }) };
}

export function patchDoc(bag?: any, aid?: any, id?: any, draft?: any) {
  const docs = rowOf(bag, aid).docs || [];
  const cur = docs.find((d?: any) => d.id === id);
  if (!cur) return { error: 'ws.p6bp5.err_act' };
  const title = String(draft.title == null ? cur.title : draft.title).trim();
  if (!title) return { error: 'ws.p6bp5.err_title' };
  const url = httpUrl(draft.url == null ? cur.url : draft.url);
  if (url == null) return { error: 'ws.p6bp5.err_url' };
  const next = docs.map((d?: any) => (d.id === id ? { ...d, title, status: String(draft.status == null ? d.status : draft.status).trim(), wp: draft.wp == null ? !!d.wp : !!draft.wp, url } : d));
  return { bag: put(bag, aid, { docs: next }) };
}

export function removeDoc(bag?: any, aid?: any, id?: any) {
  const cur = rowOf(bag, aid).docs || [];
  const docs = cur.filter((d?: any) => d.id !== id);
  if (docs.length === cur.length) return null;
  return put(bag, aid, { docs });
}

export const DOC_COLS = [
  { field: 'title', key: 'ws.p6bp5.col_title' },
  { field: 'status', key: 'ws.p6bp5.col_dstat' },
  { field: 'wp', key: 'ws.p6bp5.col_wp' },
];

// LEANTASK display captions (raw id columns left out). Empty grid: the Lean integration is not connected.
export const TASK_COLS = [
  ['t_seq', 'ws.p6bp5.t_seq'], ['t_project', 'ws.p6bp5.t_project'], ['t_name', 'ws.p6bp5.t_name'], ['t_id', 'ws.p6bp5.t_id'],
  ['t_start', 'ws.p6bp5.t_start'], ['t_work', 'ws.p6bp5.t_work'], ['t_flag', 'ws.p6bp5.t_flag'], ['t_done', 'ws.p6bp5.t_done'],
  ['t_due', 'ws.p6bp5.t_due'], ['t_dur', 'ws.p6bp5.t_dur'], ['t_co', 'ws.p6bp5.t_co'], ['t_over', 'ws.p6bp5.t_over'],
  ['t_status', 'ws.p6bp5.t_status'], ['t_sc', 'ws.p6bp5.t_sc'], ['t_sd', 'ws.p6bp5.t_sd'], ['t_type', 'ws.p6bp5.t_type'],
  ['t_added', 'ws.p6bp5.t_added'], ['t_mod', 'ws.p6bp5.t_mod'], ['t_by', 'ws.p6bp5.t_by'], ['t_mby', 'ws.p6bp5.t_mby'],
  ['t_count', 'ws.p6bp5.t_count'],
];

export const CM_COLS = [
  ['name', 'ws.p6bp5.cm_name'], ['type', 'ws.p6bp5.cm_type'], ['bic', 'ws.p6bp5.cm_bic'], ['bicini', 'ws.p6bp5.cm_bicini'], ['status', 'ws.p6bp5.cm_status'],
];
