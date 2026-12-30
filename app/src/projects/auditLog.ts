// @ts-nocheck — public logAudit / createAuditLog API is unchanged; row shapes stay as stored JSON.
// Append-only project audit log (T-12-05). One row per accepted agent proposal: who, when, which
// project, the proposal text and the before/after values. The API has append, list and csv only:
// there is no path to edit or delete a row. Rows are frozen when read.
// Local backend: localStorage key airl.audit.v1. The row shape matches the store audit rows
// ({ at, user, action, ... }); normalizeRow() maps a local row, a store row or a server row to ONE shape
// ({ at ISO, user, action, project, version, subject, result, message, detail, ref }) and the server log
// (server/audit.mjs, POST / GET /api/orgs/:org/audit) takes it unchanged.
//
// logAudit(kind, detail) is the one call every screen makes to record what the user did:
//   logAudit('import',     { subject: file name, message, kind, activities, ... })        state/io.js (wired)
//   logAudit('dcma',       { project, version, subject: 'DCMA 14-point', result, message }) after a DCMA run
//   logAudit('parity',     { project, version, subject: 'Parity', result: state, message }) after a parity run
//   logAudit('montecarlo', { project, version, subject: 'Monte Carlo', message: 'N iterations · P80 ...' })
//   logAudit('export',     { project, version, subject: report name, message: format })    each report / file export
// project / version / subject / result / message are columns; any other key goes to detail. Never throws.
// The user is the signed-in member (setAuditContext, called by chooseStorage), else 'local user'.
// Nothing is dropped: no row cap. The browser has a storage quota, so status() warns at WARN_BYTES and
// reports a write the quota refused; the answer is to export the CSV, never to trim the log.

const KEY = 'airl.audit.v1';
const SYNCED = 'airl.audit.v1.synced'; // seq of the last local row the server has (or was offered)
export const WARN_BYTES = 3_000_000;
let failed = false; // the last write the browser refused (shared: the log is opened from several screens)

// ---------- who is acting, and where the server log is ----------
const LOCAL_USER = 'local user';
let ctx = { user: null, org: null, fetchImpl: null, base: '' };
let inflight = Promise.resolve();
/** { user: 'ana@x' | { email, name }, org, fetchImpl, base } — set when a member is signed in; { user: null } clears it. */
export function setAuditContext(o = {}) {
  const u = o.user;
  const label = u && typeof u === 'object' ? (u.email || u.name || null) : (u || null);
  ctx = { user: label, org: o.org == null ? null : o.org, fetchImpl: o.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null), base: o.base || '' };
}
export const auditUser = () => ctx.user || LOCAL_USER;
export const auditOrg = () => ctx.org;
/** Resolves when every row mirrored to the server so far has been sent (tests, unload). */
export const auditFlush = () => inflight;

const iso = (t) => { const ms = typeof t === 'number' ? t : Date.parse(t); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; };
const str = (v) => (v == null || v === '' ? null : String(v));

/** One row shape for the three lists: the local proposal log, the store's plan rows and the server rows. */
export function normalizeRow(r) {
  if (!r) return null;
  const known = new Set(['seq', 'id', 'at', 'user', 'action', 'kind', 'project', 'version', 'subject', 'result', 'message', 'text', 'detail', 'ref', 'before', 'after', 'changes', 'code', 'name', 'rationale']);
  const extra = Object.fromEntries(Object.entries(r).filter(([k, v]) => !known.has(k) && v !== undefined));
  const detail = { ...(r.detail && typeof r.detail === 'object' ? r.detail : {}), ...extra,
    ...(r.before !== undefined ? { before: r.before } : {}), ...(r.after !== undefined ? { after: r.after } : {}), ...(r.changes ? { changes: r.changes } : {}),
    ...(r.rationale ? { rationale: String(r.rationale) } : {}) };
  const local = r.seq != null && r.id == null; // the proposal log's own rows
  return {
    at: iso(r.at), user: str(r.user) || LOCAL_USER, action: str(r.action || r.kind) || 'other',
    project: str(r.project), version: str(r.version), subject: str(r.subject || r.name || (local ? r.text : null)),
    result: str(r.result), message: str(r.message || (local ? r.text : null)),
    detail: Object.keys(detail).length ? detail : null,
    ref: str(r.ref) || (local ? 'l:' + r.seq + ':' + iso(r.at) : null),
    ...(r.id != null ? { id: r.id } : {}),
  };
}
const refOf = (r) => r.ref || r.at + '|' + r.user + '|' + r.action + '|' + (r.subject || '');
/** Several lists merged into one, oldest first; a local row that also reached the server (same ref) appears once. */
export function mergeAudit(...lists) {
  const seen = new Map();
  for (const list of lists) for (const raw of list || []) {
    const r = normalizeRow(raw); if (!r || !r.at) continue;
    const k = refOf(r), prev = seen.get(k);
    if (!prev || (r.id != null && prev.id == null)) seen.set(k, r); // the server's copy wins: it carries the stored time and id
  }
  return [...seen.values()].sort((a, b) => a.at.localeCompare(b.at) || (a.id || 0) - (b.id || 0));
}

const endpoint = () => `${ctx.base}/api/orgs/${encodeURIComponent(ctx.org)}/audit`;
const post = (body) => ctx.fetchImpl(endpoint(), { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
// fire and forget: the local row is the record; a failed send is retried by syncLocalAudit on the next sign-in
function mirror(row) {
  if (!ctx.org || !ctx.fetchImpl) return;
  const { at, ...rest } = normalizeRow(row);
  inflight = inflight.then(() => post({ ...rest, clientAt: at })).catch(() => {});
}
/** The server's trail for the open organisation ({ rows, total }), or null when signed out or unreachable. */
export async function fetchServerAudit({ limit, action, project } = {}) {
  if (!ctx.org || !ctx.fetchImpl) return null;
  const q = new URLSearchParams(Object.entries({ limit, action, project }).filter(([, v]) => v != null));
  try { const r = await ctx.fetchImpl(endpoint() + (q.toString() ? '?' + q : ''), { credentials: 'include' }); return r.ok ? await r.json() : null; } catch { return null; }
}
/** Local rows the server has not been offered yet go up in one batch (the ref makes a repeat harmless). → rows sent */
export async function syncLocalAudit({ storage } = {}) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st || !ctx.org || !ctx.fetchImpl) return 0;
  let all = []; let from = 0;
  try { all = JSON.parse(st.getItem(KEY) || '[]'); from = Number(st.getItem(SYNCED)) || 0; } catch { return 0; }
  const rows = all.filter(r => (r.seq || 0) > from);
  if (!rows.length) return 0;
  try {
    for (let i = 0; i < rows.length; i += 400) {
      const batch = rows.slice(i, i + 400).map(r => { const { at, ...rest } = normalizeRow(r); return { ...rest, clientAt: at }; });
      const res = await post({ rows: batch });
      if (!res.ok) return i;
    }
    try { st.setItem(SYNCED, String(rows[rows.length - 1].seq)); } catch { /* quota: the ref dedupes the next try */ }
    return rows.length;
  } catch { return 0; }
}

// Before/after values between two projects: finish span plus every activity whose duration or links changed.
export function diffProjects(before, after) {
  const map = (p) => new Map((p && p.activities || []).map(a => [a.id, a]));
  const b = map(before), a = map(after);
  const links = (x) => (x.preds || []).map(l => l.id + ':' + (l.type || 'FS') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')).join(' ');
  const rows = [];
  for (const [id, x] of b) {
    const y = a.get(id);
    if (!y) { rows.push({ id, field: 'activity', before: x.name || id, after: '(removed)' }); continue; }
    if (x.dur !== y.dur) rows.push({ id, field: 'duration', before: String(x.dur), after: String(y.dur) });
    if (links(x) !== links(y)) rows.push({ id, field: 'links', before: links(x), after: links(y) });
  }
  for (const [id, y] of a) if (!b.has(id)) rows.push({ id, field: 'activity', before: '(new)', after: y.name || id });
  return rows;
}

export function createAuditLog({ storage, clock }: { storage?: any; clock?: any } = {}): any {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const now = clock || (() => Date.now());
  const read = () => { try { return JSON.parse((st && st.getItem(KEY)) || '[]'); } catch { return []; } };
  return {
    // row: { user, project, version, action, text, before, after, changes: [{ id, field, before, after }] }
    append(row) {
      const all = read();
      const why = row && row.rationale != null ? String(row.rationale).trim().slice(0, 500) : '';
      const out = { seq: (all.length ? all[all.length - 1].seq : 0) + 1, at: now(), action: 'accept', ...row };
      if (why) out.rationale = why; else delete out.rationale;
      if (!out.user || out.user === LOCAL_USER) out.user = auditUser(); // the signed-in member, not the literal
      try { st && st.setItem(KEY, JSON.stringify([...all, out])); failed = false; } catch { failed = true; }
      try { mirror(out); } catch { /* the local row stands */ }
      return Object.freeze({ ...out });
    },
    // rows, bytes held, near (size threshold reached), failed (the last write was refused by the browser)
    status() {
      let raw = ''; try { raw = (st && st.getItem(KEY)) || ''; } catch { /* blocked */ }
      return { rows: read().length, bytes: raw.length, near: raw.length >= WARN_BYTES, failed };
    },
    list(project?: any) {
      return read().filter(r => project == null || r.project === project).map(r => Object.freeze(r));
    },
  };
}

/** Record what the user did (see the list at the top). Never throws; returns the stored local row, or null. */
export function logAudit(kind?: any, detail: any = {}, { log }: any = {}) {
  try {
    const { project, version, subject, result, message, ...rest } = detail || {};
    return (log || createAuditLog()).append({
      action: String(kind), project: str(project), version: str(version), subject: str(subject), result: str(result), message: str(message),
      ...(Object.keys(rest).length ? { detail: rest } : {}),
    });
  } catch { return null; }
}

const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// One CSV line per changed value; a proposal with no value change still gets one line.
export function auditCsv(rows) {
  const head = ['time', 'user', 'project', 'version', 'action', 'proposal', 'finish before', 'finish after', 'rationale', 'activity', 'field', 'value before', 'value after'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const base = [new Date(r.at).toISOString(), r.user, r.project, r.version, r.action, r.text, r.before, r.after, r.rationale || ''];
    const ch = r.changes && r.changes.length ? r.changes : [{}];
    for (const c of ch) lines.push([...base, c.id, c.field, c.before, c.after].map(cell).join(','));
  }
  return lines.join('\n') + '\n';
}
