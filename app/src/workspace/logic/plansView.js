// F37 Plans, limits and editions: pure view logic on top of the real plan rules. The limits, the refusal wording and the status codes are NOT
// recomputed here: decide() / planStatus() (analysis/reports/plan.js, F46), PLANS / BUYABLE (billing/plans.js) and the server's refusal codes
// (server/plans.mjs) are called or cross-checked by scripts/test-ws-c10.mjs. SchedMate ships no edition flags (decision D4).
import { FREE_PLAN, decide, planStatus } from '../../analysis/reports/plan.js';
import { PLANS, BUYABLE } from '../../billing/plans.js';

const inf = (n) => (n === Infinity ? null : n);
const plain = (rows) => (rows || []).filter(p => p.kind !== 'catalog');
const activities = (p) => { const c = (p.cutoffs || []).reduce((a, b) => (!a || b.cutoff_date > a.cutoff_date ? b : a), null); return c ? c.activity_count || 0 : 0; };

// Plan catalogue: free / pro / team as PLANS defines them. priceText: '0 USD', '29 USD / month', null when there is no price.
export function catalogue(currentTier = 'free') {
  return Object.entries(PLANS).map(([id, p]) => ({
    id, current: id === currentTier, buyable: BUYABLE.includes(id), available: p.available !== false, draft: !!p.draft,
    activeLimit: inf(p.activeLimit), archivesPerWeek: inf(p.archivesPerWeek), unlimited: p.activeLimit === Infinity,
    priceText: p.price == null ? null : p.price + ' ' + (p.currency || 'USD') + (p.period ? ' / ' + p.period : ''),
  }));
}

// Academic licence tier: shown for reference only. It is NOT in PLANS (the test asserts that), so nothing enforces it.
export const ACADEMIC = { built: false, activityCap: 200, openProjects: 12 };

/**
 * The tier table: one row per tier (free, pro, team, academic) with the limits side by side. state: 'enforced' (the store and the server apply it), 'draft' (a placeholder price),
 * 'not-buyable', 'reference' (the Academic tier: shown, not enforced; it is not in PLANS). A null limit = no limit.
 */
export function tierTable(currentTier = 'free') {
  const rows = catalogue(currentTier).map(c => ({
    id: c.id, current: c.current, price: c.priceText, activeProjects: c.available ? c.activeLimit : null, archivesPerWeek: c.available ? c.archivesPerWeek : null, activityCap: null,
    state: !c.available ? 'not-buyable' : c.draft ? 'draft' : 'enforced',
  }));
  return [...rows, { id: 'academic', current: false, price: null, activeProjects: ACADEMIC.openProjects, archivesPerWeek: null, activityCap: ACADEMIC.activityCap, state: 'reference' }];
}

// "2 of 2 active projects", with the projects the limit blocks.
export function capStatement(s) {
  const unlimited = s.limit === Infinity;
  return { inUse: unlimited ? s.used : Math.min(s.used, s.limit), limit: inf(s.limit), blocked: unlimited ? 0 : Math.max(0, s.used - s.limit), unit: 'projects', unlimited, enforced: !!s.enforced };
}

// One row per project of the account: active k of N, read-only beyond the limit, or archived (holdsSlot while its slot waits for the Monday reset).
export function projectRows(rows, s) {
  const ro = new Set(s.readOnlyIds || []), pend = new Set(s.pendingIds || []);
  const active = plain(rows).filter(p => !p.archived_at).sort((a, b) => a.id - b.id).map(p => p.id);
  return plain(rows).slice().sort((a, b) => a.id - b.id).map(p => ({
    id: p.id, code: p.code, name: p.name, activities: activities(p), limit: inf(s.limit), holdsSlot: pend.has(p.id),
    state: p.archived_at ? 'archived' : ro.has(p.id) ? 'readonly' : 'active',
    slot: !p.archived_at && !ro.has(p.id) ? active.indexOf(p.id) + 1 : null,
  }));
}

// The store keeps its archive log private; the archived rows carry the same instants (an un-archived project drops out of the log).
export const archivesFromRows = (rows) => plain(rows).filter(p => p.archived_at).map(p => ({ at: p.archived_at, id: p.id }));

// Downgrade to a plan: how many stay active, how many open read-only. Nothing is ever deleted.
export function downgradePreview(rows, archives, now, plan = FREE_PLAN, tz) {
  const s = planStatus(plain(rows), archives, now, plan, tz);
  return { stay: Math.min(s.used, s.limit), readOnly: s.readOnlyIds.length, deleted: 0, readOnlyIds: s.readOnlyIds };
}

// "What if I had N projects": synthetic active rows (negative ids) up to N active; never fewer than there are.
export function padRows(rows, n) {
  const have = plain(rows).filter(p => !p.archived_at).length;
  const extra = [];
  for (let i = have; i < n; i++) extra.push({ id: -(i + 1), code: 'WHAT-IF-' + (i + 1), name: 'Project ' + (i + 1), kind: 'my', archived_at: null, cutoffs: [] });
  return [...(rows || []), ...extra];
}

// Refusal codes, exactly the strings plan.js decide() and server/plans.mjs write (test cross-checks both files). The server prefixes 'entitlement_'.
export const ERROR_CODES = ['limit', 'project_archived', 'not_found', 'already_archived', 'not_archived', 'no_slot', 'unknown_action', 'project_read_only'];
const STATUS = { not_found: 404, already_archived: 409, not_archived: 409 };
export const httpFor = (code) => STATUS[code] || 402;

// Dry run of an import through the real decide(): what the store (and the server) would answer, without changing anything.
export function importCheck(rows, archives, now, plan, identity, tz) {
  const d = decide('import', { projects: plain(rows), archives, now, plan, identity, tz });
  return { allow: d.allow, code: d.code ? 'entitlement_' + d.code : null, http: d.allow ? null : httpFor(d.code), revisionOf: d.revisionOf == null ? null : d.revisionOf, message: d.message };
}

// Activity-cap what-if: a project of `n` activities under a cap (null = no cap, today's state). The first blocked activity is cap + 1.
export function capWhatIf(n, cap) {
  if (cap == null) return { activities: n, cap: null, editable: true, over: 0, firstBlocked: null };
  return { activities: n, cap, editable: n <= cap, over: Math.max(0, n - cap), firstBlocked: cap + 1 };
}

// Viewer mode: what a read-only viewer can do. canEdit('viewer') is false in projects/role.js (the test reads it).
export const VIEWER = { allowed: ['open', 'filter', 'reports', 'print'], refused: [{ id: 'edit', http: 403 }, { id: 'save', http: 403 }] };

// Spider edition matrix (Pro / Plus / Desktop / Lite), reference only: SchedMate keeps every feature on every plan.
export const FLAGS_ENFORCED = false;
export const EDITION_MATRIX = [
  { id: 'optimisation', flags: [true, false, false, false] },
  { id: 'crews', flags: [true, true, true, false] },
  { id: 'risk', flags: [true, true, true, false] },
  { id: 'portfolio', flags: [true, false, false, false] },
  { id: 'web_api', flags: [true, true, false, false] },
  { id: 'exchange', flags: [true, true, true, true] },
  { id: 'bim', flags: [true, true, false, false] },   // I-09, ASSUMED columns: IFC 4D binding and the 3D viewer
];
export const EDITIONS = ['pro', 'plus', 'desktop', 'lite'];

// Owner decision record (Q2, G-15, SP-21-05).
export const DECISIONS = [
  { id: 'free_counts_projects', date: '2026-09-29', state: 'decided' },
  { id: 'cap_40_or_200', date: null, state: 'open' },
];

// Refusal rows of the audit trail, newest first.
export function auditRows(audit, n = 5) {
  return (audit || []).filter(r => r.result === 'refuse').sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, n)
    .map(r => ({ at: r.at, user: r.user || '', action: r.action || '', subject: r.subject || '', result: r.result, message: r.message || '' }));
}
