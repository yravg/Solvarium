// Users, access rights, invitations, notifications and chat threads of an organisation (F74: SP-05-31, SP-16-01, SP-AA-21, SP-01-10, SP-19-10, SP-04-15, SP-AB-18, SP-16-03,
// SP-16-04, SP-04-16). Pure: the window keeps the organisation in ext.F74 of the project and every function returns a NEW organisation (never mutates).
//
// Rights: user x WBS node x field group -> none | read | write. The most specific grant wins (exact node beats '*', exact group beats '*', a later grant beats an earlier one),
// and with no grant the role decides: viewer reads, planner and admin write. Viewer mode follows from that: a node where every group is 'none' is HIDDEN (a request for it is
// 404, checked before anything else), a write without 'write' on the group is 403. The same two answers the hosted API gives.
//
//   levelOf(org, userId, node, group)         -> 'none' | 'read' | 'write'
//   visibleNodes(org, userId, nodes)          -> the nodes the user can see
//   checkAccess(org, userId, project, { activityId, group, write }) -> { ok: true } | { ok: false, status: 404 | 403, reason }
//   guardFor(org, userId, project)            -> (entry, stmt) => null | { status, reason }   the script session's `guard`; hiddenFor(...) its `hidden`
//   user groups (COL-002)                     org.groups = [{ id: 'g:<name>', name, members: [user id] }]; a grant whose `user` is a group id applies to every member, a grant
//                                             of the person beats a group grant of the same node and field group. setGroup(org, { id, name, members }, by) is the admin action.
//   canApprove(org, userId, node)             an approver or an admin who can see the node: the approver reads, never writes, and signs off
//   setGrant / clearGrant / invite / acceptInvite / revokeInvite / setRole / setUserPass   admin actions, each leaves one audit row
//   previewNotification / sendNotifications   recipients without e-mail listed and skipped; sending needs the confirmation; one audit row per mail
//   setChat / postMessage / visibleThreads    chat threads: off by default, they follow the access rights
//   securityCard(org)                         what protects the data, checked against the organisation's own settings
import { argDigest } from './argDigest.ts';
import { csvCell } from '../../util/csv.ts';
import { actFinishDay } from '../../util/finishDay.js';

export const GROUPS = ['schedule', 'cost', 'progress', 'notes'];
export const LEVELS = ['none', 'read', 'write'];
export const ROLES = ['viewer', 'approver', 'planner', 'admin'];
export const ROLE_LEVEL: Record<string, string> = { viewer: 'read', approver: 'read', planner: 'write', admin: 'write' };
/** the server's organisation roles in the workspace's role names */
export const SERVER_ROLE: Record<string, string> = { owner: 'admin', editor: 'planner', approver: 'viewer', viewer: 'viewer' }; // an approver runs scripts read-only (FEAT-20)
/** commands the registry shows but this build cannot run: they need a contract (documents, mail, WEB storage) that does not exist here */
export const GATED = [['DOCCLOSE', 'Close'], ['PROJTABDOCCOPY', 'Copy as new document'], ['SM_NOTIFY', 'Send notifications'], ['PROJTABUPLOADTOWEB', 'Upload to WEB']];
/** field group of the SM_ commands (what a write touches) */
const CMD_GROUP: Record<string, string> = { SM_SETDUR: 'schedule', SM_DELAY: 'schedule', SM_SETLAG: 'schedule', SM_SETDEMAND: 'cost', SM_CREATERESDEPS: 'schedule', SM_FIXSKILLS: 'schedule', SM_FIXSKILLSBYWBS: 'schedule' };
/** table a script command writes to, and how */
const CMD_TABLE: Record<string, [string, string]> = { SM_SETDUR: ['activities', 'edit'], SM_DELAY: ['activities', 'edit'], SM_SETLAG: ['links', 'edit'], SM_SETDEMAND: ['assignments', 'edit'], SM_CREATERESDEPS: ['links', 'add'], SM_FIXSKILLS: ['assignments', 'edit'], SM_FIXSKILLSBYWBS: ['assignments', 'edit'] };
const rank = (l: string) => LEVELS.indexOf(l);
const rowOf = (org: any, by: any, action: string, target: any, detail: any, now: number) => ({ at: new Date(now).toISOString(), user: by, action, target: target || '', detail: detail || '' });
const withAudit = (org: any, patch: any, row: any) => ({ ...org, ...patch, audit: [...org.audit, row] });
const userOf = (org: any, id: any) => org.users.find((u: any) => u.id === id || u.email === id) || null;
const inGroup = (org: any, gid: any, uid: any) => (org.groups || []).some((g: any) => g.id === gid && g.members.includes(uid));
const isAdmin = (org: any, by: any) => { const u = userOf(org, by); return !!u && u.role === 'admin'; };
const denied = (reason: string) => ({ ok: false, status: 403, error: reason });

export function newOrg(name?: any): any {
  return { name: String(name || 'Organisation'), users: [], grants: [], invites: [], mail: [], audit: [], chat: { enabled: false, threads: [] }, security: { allowedDomains: [], tokenDays: 30, minAdmins: 2 } };
}
export const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[A-Za-z]{2,}$/;

// ---------------------------------------------------------------- rights
export function levelOf(org: any, userId: any, node: string, group: string): string {
  const u = userOf(org, userId); if (!u) return 'none';
  let best: string | null = null, bs = -1;
  for (const g of org.grants) {
    const own = g.user === u.id;
    if ((!own && !inGroup(org, g.user, u.id)) || (g.node !== '*' && g.node !== node) || (g.group !== '*' && g.group !== group)) continue;
    const s = (g.node === node ? 4 : 0) + (g.group === group ? 2 : 0) + (own ? 1 : 0);
    if (s >= bs) { bs = s; best = g.level; }
  }
  return best || ROLE_LEVEL[u.role] || 'none';
}
export const nodeVisible = (org: any, userId: any, node?: string | null) => GROUPS.some(g => levelOf(org, userId, node || '', g) !== 'none');
export const canApprove = (org: any, userId: any, node: string) => { const u = userOf(org, userId); return !!u && (u.role === 'approver' || u.role === 'admin') && nodeVisible(org, userId, node); };
export const visibleNodes = (org: any, userId: any, nodes: string[]) => nodes.filter(n => nodeVisible(org, userId, n));
/** the matrix the window shows: rows = users, columns = node x group, each cell { level, source: 'grant' | 'role' } */
export function matrix(org: any, nodes: string[]) {
  return org.users.map((u: any) => ({ user: u.id, name: u.name, role: u.role, cells: nodes.flatMap(n => GROUPS.map(g => {
    const lv = levelOf(org, u.id, n, g), role = ROLE_LEVEL[u.role];
    return { node: n, group: g, level: lv, source: lv === role && !org.grants.some((x: any) => (x.user === u.id || inGroup(org, x.user, u.id)) && (x.node === '*' || x.node === n) && (x.group === '*' || x.group === g)) ? 'role' : 'grant' };
  })) }));
}
const nodeOfActivity = (project: any, id: any): string | null => { const a = (project.activities || []).find((x: any) => x.id === id); return a ? a.wbs || '' : null; };
export function checkAccess(org: any, userId: any, project: any, q: any) {
  const node = nodeOfActivity(project, q.activityId);
  if (node == null || !userOf(org, userId) || !nodeVisible(org, userId, node)) return { ok: false, status: 404, reason: 'activity ' + q.activityId + ' does not exist' };
  let lv = levelOf(org, userId, node, q.group || 'schedule');
  const ol = objectLevel(org, userId, 'activity', q.activityId); if (ol && rank(ol) < rank(lv)) lv = ol; // an object rule only limits
  if (q.write && lv !== 'write') return { ok: false, status: 403, reason: 'no write access to ' + (q.group || 'schedule') + ' of "' + node + '" (' + lv + ')' };
  if (!q.write && lv === 'none') return { ok: false, status: 404, reason: 'activity ' + q.activityId + ' does not exist' };
  return { ok: true, level: lv, node };
}
/** a script token is hidden when it names an activity of a node the user cannot see */
export const hiddenFor = (org: any, userId: any, project: any) => (v: any) => { const n = nodeOfActivity(project, v); return n != null && (!nodeVisible(org, userId, n) || objectLevel(org, userId, 'activity', v) === 'none'); };
export function guardFor(org: any, userId: any, project: any) {
  return (entry: any, st: any) => {
    const group = CMD_GROUP[entry.name]; if (!group || entry.effect === 'read') return null;
    const tb = CMD_TABLE[entry.name]; if (tb) { const c = tableAllows(org, userId, tb[0], tb[1]); if (!c.ok) return { status: c.status, reason: c.reason }; }
    const ids = entry.name === 'SM_SETLAG' ? st.pos.slice(0, 2) : entry.name === 'SM_CREATERESDEPS' ? [] : st.pos.slice(0, 1);
    for (const id of ids) { const c = checkAccess(org, userId, project, { activityId: id, group, write: true }); if (!c.ok) return { status: c.status, reason: c.reason }; }
    return null;
  };
}

// ---------------------------------------------------------------- table and object rights (Wave D). Rules only LIMIT: they never lift a role or a node grant, and with none set nothing changes.
//   table right  org.tableRights = [{ user (id | group id | '*'), table (TABLES | '*'), right }]: full > edit (change existing, no add / delete) > ref (change only to a value of a reference book) > view
//   object right org.objectRights = [{ user, kind, id, level }]: the level on one object is at most this (none hides it)
// Enforced where the model already is: script guard (guardFor), checkAccess (scripts, agent Accept), returned distribution rows (rowRightOk). The interactive grids follow the role only.
export const TABLES = ['activities', 'resources', 'calendars', 'links', 'assignments'];
// Help (Access rights properties): Full | Edit existing rows only | Only from corporate reference books (add, delete and edit through them) | Edit rows only from corporate reference books | View only
export const TABLE_RIGHTS = ['full', 'edit', 'refonly', 'ref', 'view'];
export const OBJECT_KINDS = ['activity', 'resource']; // the help sets calendars (Weeks, Calendars, Exceptions) by table right only
const ROLE_TABLE: Record<string, string> = { viewer: 'view', approver: 'view', planner: 'full', admin: 'full' };
const OP_NEEDS: Record<string, number> = { read: 4, editRef: 3, addRef: 2, deleteRef: 2, edit: 1, add: 0, delete: 0 }; // the weakest right (index in TABLE_RIGHTS) that allows the operation
/** best matching rule: a person beats a group beats '*', an exact table or kind beats '*', a later rule beats an earlier one */
function pickRule(org: any, list: any[] | undefined, userId: any, match: (r: any) => number) {
  const u = userOf(org, userId); if (!u) return null;
  let best: any = null, bs = -1;
  for (const r of list || []) {
    const us = r.user === u.id ? 2 : r.user === '*' ? 0 : inGroup(org, r.user, u.id) ? 1 : -1, ms = match(r); if (us < 0 || ms < 0) continue;
    const sc = ms * 3 + us; if (sc >= bs) { bs = sc; best = r; }
  }
  return best;
}
export function tableRightOf(org: any, userId: any, table: string): string {
  const u = userOf(org, userId), cap = u ? ROLE_TABLE[u.role] || 'view' : 'view';
  if (u && u.role === 'admin') return 'full'; // the Administrator's rights cannot be changed (help)
  const r = pickRule(org, org.tableRights, userId, x => (x.table === table ? 1 : x.table === '*' ? 0 : -1));
  return r && TABLE_RIGHTS.indexOf(r.right) > TABLE_RIGHTS.indexOf(cap) ? r.right : cap;
}
/** op = read | editRef | edit | add | delete -> { ok: true } | { ok: false, status: 403, reason }. With no table rule in the organisation: always ok (the role is checked where it always was). */
export function tableAllows(org: any, userId: any, table: string, op: string) {
  if (!(org.tableRights || []).length) return { ok: true };
  const right = tableRightOf(org, userId, table);
  return TABLE_RIGHTS.indexOf(right) <= OP_NEEDS[op] ? { ok: true } : { ok: false, status: 403, reason: 'no right to ' + op + ' in the ' + table + ' table (' + right + ')' };
}
export function objectLevel(org: any, userId: any, kind: string, id: any): string | null {
  const u = userOf(org, userId); if (u && u.role === 'admin') return null;
  const r = pickRule(org, org.objectRights, userId, x => (x.kind === kind && x.id === id ? 0 : -1));
  return r ? r.level : null;
}
const ruleUserOk = (org: any, u: any) => u === '*' || !!userOf(org, u) || (org.groups || []).some((x: any) => x.id === u);
export function setTableRight(org: any, r: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  if (!ruleUserOk(org, r.user)) return { ok: false, status: 404, error: 'no user ' + r.user };
  if (r.table !== '*' && !TABLES.includes(r.table)) return { ok: false, status: 400, error: 'table is ' + TABLES.join(', ') + ' or *' };
  if (!TABLE_RIGHTS.includes(r.right)) return { ok: false, status: 400, error: 'right is ' + TABLE_RIGHTS.join(', ') };
  const rest = (org.tableRights || []).filter((x: any) => !(x.user === r.user && x.table === r.table));
  return { ok: true, org: withAudit(org, { tableRights: [...rest, { user: r.user, table: r.table, right: r.right }] }, rowOf(org, by, 'table-right', r.user, r.table + ' = ' + r.right, now)) };
}
export function clearTableRight(org: any, r: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  const rest = (org.tableRights || []).filter((x: any) => !(x.user === r.user && x.table === r.table)), o = { ...org }; if (rest.length) o.tableRights = rest; else delete o.tableRights;
  return { ok: true, org: withAudit(o, {}, rowOf(org, by, 'table-right-clear', r.user, r.table, now)) };
}
export function setObjectRight(org: any, r: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  if (!ruleUserOk(org, r.user)) return { ok: false, status: 404, error: 'no user ' + r.user };
  if (!OBJECT_KINDS.includes(r.kind)) return { ok: false, status: 400, error: 'kind is ' + OBJECT_KINDS.join(', ') };
  if (!String(r.id || '').trim()) return { ok: false, status: 400, error: 'name the object' };
  if (!LEVELS.includes(r.level)) return { ok: false, status: 400, error: 'level is none, read or write' };
  const rest = (org.objectRights || []).filter((x: any) => !(x.user === r.user && x.kind === r.kind && x.id === r.id));
  return { ok: true, org: withAudit(org, { objectRights: [...rest, { user: r.user, kind: r.kind, id: r.id, level: r.level }] }, rowOf(org, by, 'object-right', r.user, r.kind + ' ' + r.id + ' = ' + r.level, now)) };
}
export function clearObjectRight(org: any, r: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  const rest = (org.objectRights || []).filter((x: any) => !(x.user === r.user && x.kind === r.kind && x.id === r.id)), o = { ...org }; if (rest.length) o.objectRights = rest; else delete o.objectRights;
  return { ok: true, org: withAudit(o, {}, rowOf(org, by, 'object-right-clear', r.user, r.kind + ' ' + r.id, now)) };
}
const ROW_OP: Record<string, [string, string]> = { added: ['activities', 'add'], removed: ['activities', 'delete'], changed: ['activities', 'edit'], 'link+': ['links', 'add'], 'link-': ['links', 'delete'] };
/** a returned distribution row against the table and object rules of the user (true when no rule applies) */
export function rowRightOk(org: any, userId: any, row: any) {
  const op = ROW_OP[row.kind]; if (!op) return true;
  if (!tableAllows(org, userId, op[0], op[1]).ok) return false;
  const ol = objectLevel(org, userId, 'activity', row.id); return !ol || ol === 'write';
}
// Interactive tables (tableEngine editCell / buildRows, E4): the acting user (ctx.by) against the table and object rules of the row. Same rules as above, nothing new: with no user chosen,
// no rule, or the Administrator, every answer is the old one. A row names its objects: activity (links: the successor), resource, or both (assignment 'act|res').
const GRID_TABLE: Record<string, string> = { activities: 'activities', links: 'links', resources: 'resources', assignments: 'assignments' };
function gridObjects(view: string, rowId: any): Array<[string, string]> {
  const id = String(rowId);
  if (view === 'activities') return [['activity', id]];
  if (view === 'links') return [['activity', id.split('<')[0]]];
  if (view === 'resources') return [['resource', id]];
  if (view === 'assignments') { const [a, r] = id.split('|'); return [['activity', a], ['resource', r]]; }
  return [];
}
/** why this user may not change the cell ('' = allowed). A typed value in a table limited to reference books is refused. */
export function gridEditDenied(org: any, by: any, view: string, rowId: any): string {
  if (!org || !by || !GRID_TABLE[view] || !userOf(org, by)) return '';
  const t = GRID_TABLE[view], c = tableAllows(org, by, t, 'edit');
  if (!c.ok) return TABLE_RIGHTS.indexOf(tableRightOf(org, by, t)) === TABLE_RIGHTS.indexOf('ref') ? 'the ' + t + ' table accepts only values picked from the corporate reference books (' + c.reason + ')' : c.reason!;
  for (const [k, id] of gridObjects(view, rowId)) { const l = objectLevel(org, by, k, id); if (l && l !== 'write') return 'no right to change ' + k + ' ' + id + ' (' + (l === 'none' ? 'hidden' : 'view only') + ')'; }
  return '';
}
/** a row of an object hidden from this user (object level none) */
export const gridHidden = (org: any, by: any, view: string, rowId: any) => !!org && !!by && !!userOf(org, by) && gridObjects(view, rowId).some(([k, id]) => objectLevel(org, by, k, id) === 'none');
/** Document users window: one row per user -> { id, name, role, groups: [group names], tables: { table: right }, objects: object rules of the person } */
export const documentUsers = (org: any) => org.users.map((u: any) => ({ id: u.id, name: u.name, role: u.role, groups: (org.groups || []).filter((g: any) => g.members.includes(u.id)).map((g: any) => g.name), tables: Object.fromEntries(TABLES.map(t => [t, tableRightOf(org, u.id, t)])), objects: (org.objectRights || []).filter((r: any) => r.user === u.id).length }));

// ---------------------------------------------------------------- admin actions (each: { ok, org } | { ok: false, status, error })
export function setGrant(org: any, g: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  if (!userOf(org, g.user) && !(org.groups || []).some((x: any) => x.id === g.user)) return { ok: false, status: 404, error: 'no user ' + g.user };
  if (!LEVELS.includes(g.level)) return { ok: false, status: 400, error: 'level is none, read or write' };
  if (g.group !== '*' && !GROUPS.includes(g.group)) return { ok: false, status: 400, error: 'group is ' + GROUPS.join(', ') + ' or *' };
  const rest = org.grants.filter((x: any) => !(x.user === g.user && x.node === g.node && x.group === g.group));
  return { ok: true, org: withAudit(org, { grants: [...rest, { user: g.user, node: g.node, group: g.group, level: g.level }] }, rowOf(org, by, 'grant', g.user, g.node + ' / ' + g.group + ' = ' + g.level, now)) };
}
export function clearGrant(org: any, g: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes access rights');
  const rest = org.grants.filter((x: any) => !(x.user === g.user && x.node === g.node && x.group === g.group));
  return { ok: true, org: withAudit(org, { grants: rest }, rowOf(org, by, 'grant-clear', g.user, g.node + ' / ' + g.group, now)) };
}
/** a user group: create it, rename it or replace its members */
export function setGroup(org: any, g: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes user groups');
  const id = String(g.id || ''), members = [...new Set(g.members || [])];
  if (!/^g:[\w-]{1,40}$/.test(id)) return { ok: false, status: 400, error: 'a group id is g:<name>' };
  const gone = members.find(m => !userOf(org, m)); if (gone) return { ok: false, status: 404, error: 'no user ' + gone };
  const groups = [...(org.groups || []).filter((x: any) => x.id !== id), { id, name: String(g.name || id.slice(2)), members: members.map(m => userOf(org, m).id) }];
  return { ok: true, org: withAudit(org, { groups }, rowOf(org, by, 'group', id, members.length + ' member(s)', now)) };
}
/** removing a group takes its grants with it */
export function removeGroup(org: any, id: string, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes user groups');
  if (!(org.groups || []).some((g: any) => g.id === id)) return { ok: false, status: 404, error: 'no group ' + id };
  return { ok: true, org: withAudit(org, { groups: org.groups.filter((g: any) => g.id !== id), grants: org.grants.filter((g: any) => g.user !== id) }, rowOf(org, by, 'group-remove', id, '', now)) };
}
/** The approval screens' question (COL-002): may the person at this browser sign off these WBS nodes? who = { email, id }: the signed-in e-mail,
 *  else the user picked as "acting as" in F74, else the first admin (a browser nobody signed in to is its owner's). No organisation = no rule.
 *  -> { ok: true } | { ok: false, user: name, node: the first node that person may not approve } */
export function approvalCheck(org: any, who: any = {}, nodes: string[] = ['*']) {
  if (!org || !org.users.length) return { ok: true };
  const u = org.users.find((x: any) => x.email && x.email === who.email) || org.users.find((x: any) => x.id === who.id) || org.users.find((x: any) => x.role === 'admin') || org.users[0];
  const node = nodes.find(n => !canApprove(org, u.id, n));
  return node === undefined ? { ok: true } : { ok: false, user: u.name, node };
}
export function setRole(org: any, userId: any, role: string, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes roles');
  if (!ROLES.includes(role)) return { ok: false, status: 400, error: 'role is ' + ROLES.join(', ') };
  const u = userOf(org, userId); if (!u) return { ok: false, status: 404, error: 'no user ' + userId };
  if (u.role === 'admin' && role !== 'admin' && org.users.filter((x: any) => x.role === 'admin').length < 2) return { ok: false, status: 409, error: 'the last admin keeps the role' };
  return { ok: true, org: withAudit(org, { users: org.users.map((x: any) => (x.id === u.id ? { ...x, role } : x)) }, rowOf(org, by, 'role', u.id, u.role + ' to ' + role, now)) };
}
const token = (s: string) => argDigest({ name: 'INVITE' }, { pos: [s], opts: {} });
export function invite(org: any, i: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin invites people');
  const email = String(i.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, status: 400, error: '"' + i.email + '" is not an e-mail address' };
  if (!ROLES.includes(i.role)) return { ok: false, status: 400, error: 'role is ' + ROLES.join(', ') };
  if (org.users.some((u: any) => (u.email || '').toLowerCase() === email)) return { ok: false, status: 409, error: email + ' is already a user' };
  if (org.invites.some((x: any) => x.email === email && x.status === 'pending')) return { ok: false, status: 409, error: email + ' already has a pending invitation' };
  const inv = { email, role: i.role, by, at: new Date(now).toISOString(), status: 'pending', token: token(email + '|' + now) };
  return { ok: true, invite: inv, org: withAudit(org, { invites: [...org.invites, inv] }, rowOf(org, by, 'invite', email, i.role, now)) };
}
export function acceptInvite(org: any, tok: string, name: any, now = Date.now()) {
  const inv = org.invites.find((x: any) => x.token === tok && x.status === 'pending'); if (!inv) return { ok: false, status: 404, error: 'no pending invitation for this link' };
  const id = 'u' + (org.users.length + 1), user = { id, name: String(name || inv.email.split('@')[0]), email: inv.email, role: inv.role };
  return { ok: true, user, org: withAudit(org, { users: [...org.users, user], invites: org.invites.map((x: any) => (x === inv ? { ...x, status: 'accepted' } : x)) }, rowOf(org, id, 'accept', inv.email, inv.role, now)) };
}
export function revokeInvite(org: any, tok: string, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin revokes invitations');
  const inv = org.invites.find((x: any) => x.token === tok && x.status === 'pending'); if (!inv) return { ok: false, status: 404, error: 'no pending invitation' };
  return { ok: true, org: withAudit(org, { invites: org.invites.map((x: any) => (x === inv ? { ...x, status: 'revoked' } : x)) }, rowOf(org, by, 'invite-revoke', inv.email, '', now)) };
}

// ---------------------------------------------------------------- notifications (a preview first; nothing is sent without the confirmation)
/** to: 'all' | [user ids]; node (optional) = the notice is about this WBS node, so people who cannot see it are skipped. -> { send: [{id,name,email}], skipped: [{id,name,reason}], subject, body } */
export function previewNotification(org: any, n: any) {
  const ids = n.to === 'all' || !n.to ? org.users.map((u: any) => u.id) : n.to, send: any[] = [], skipped: any[] = [];
  for (const id of ids) {
    const u = userOf(org, id); if (!u) { skipped.push({ id, name: String(id), reason: 'not a user' }); continue; }
    if (u.notify === false) skipped.push({ id: u.id, name: u.name, reason: 'notify is off' });
    else if (!u.email) skipped.push({ id: u.id, name: u.name, reason: 'no e-mail address' });
    else if (!EMAIL_RE.test(u.email)) skipped.push({ id: u.id, name: u.name, reason: 'e-mail address is not valid' });
    else if (n.node && !nodeVisible(org, u.id, n.node)) skipped.push({ id: u.id, name: u.name, reason: 'cannot see ' + n.node });
    else send.push({ id: u.id, name: u.name, email: u.email });
  }
  return { send, skipped, subject: String(n.subject || ''), body: String(n.body || ''), node: n.node || null };
}
/** activities starting or finishing in [from, to] (day numbers of the day grid, cpm = { S, F } by id); finish = last day (F - 1); a start milestone finishes on F, a finish milestone on the day of the work it closes (actFinishDay) */
export function periodEvents(project: any, cpm: any, from: number, to: number, mode = 'both') {
  const ev: any[] = [];
  for (const a of project.activities || []) {
    const s = cpm.S[a.id], f = cpm.F[a.id]; if (s == null || f == null) continue;
    const fin = actFinishDay(a, f);
    if (mode !== 'finishes' && a.dur > 0 && s >= from && s <= to) ev.push({ id: a.id, name: a.name, wbs: a.wbs || '', event: 'starts', day: s });
    if (mode !== 'starts' && fin >= from && fin <= to) ev.push({ id: a.id, name: a.name, wbs: a.wbs || '', event: 'finishes', day: fin });
  }
  return ev.sort((x, y) => x.day - y.day || (x.event === y.event ? 0 : x.event === 'starts' ? -1 : 1) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}
/** the exact message one person gets: the intro and the events of the nodes they can see; body null when there is nothing to report */
export function personalNotice(org: any, userId: any, intro: any, events: any[], fmt: any) {
  const mine = events.filter(e => nodeVisible(org, userId, e.wbs));
  return { count: mine.length, body: mine.length ? String(intro || '') + '\n\n' + mine.map(e => '- ' + fmt(e.day) + ': ' + e.id + ' ' + e.name + ' ' + e.event).join('\n') : null };
}
/** the mail log keeps one row per mail; the audit one per mail as well. The mail itself is handed to the transport the host gives (o.transport(mail) -> true), none here = logged as 'not sent: no mail contract'. */
export function sendNotifications(org: any, preview: any, o: any = {}) {
  const now = o.now == null ? Date.now() : o.now, by = o.by;
  if (!isAdmin(org, by) && !(userOf(org, by) && userOf(org, by).role === 'planner')) return denied('only a planner or admin sends notifications');
  if (!o.confirmed) return { ok: false, status: 409, error: 'confirm the preview first: ' + preview.send.length + ' mail(s) would go out' };
  if (!preview.subject.trim()) return { ok: false, status: 400, error: 'a notice needs a subject' };
  if (!preview.send.length) return { ok: false, status: 400, error: 'no recipient has an e-mail address' };
  let next = org; const sent: any[] = [];
  for (const r of preview.send) {
    const delivered = o.transport ? !!o.transport({ to: r.email, subject: preview.subject, body: preview.body }) : false;
    const row = { to: r.email, user: r.id, subject: preview.subject, at: new Date(now).toISOString(), by, delivered };
    next = withAudit(next, { mail: [...next.mail, row] }, rowOf(org, by, 'notify', r.email, preview.subject + (delivered ? '' : ' (not sent: no mail contract)'), now));
    sent.push(row);
  }
  return { ok: true, org: next, sent, skipped: preview.skipped };
}

// ---------------------------------------------------------------- start / finish notice rules (W-67)
// SchedMate's own rule (the Spider PRD only says notices go out on work start / finish; no further spec). Rules live in org.noticeRules, pending notices in org.notices.
// For a data date D (an argument; no clock here): 'starts' of an activity (dur > 0) is due when it has actStart and D - actStart is in [0, N] (basis actual), or none and planned start S with S - D in [0, N] (planned).
// 'finishes': last day F - 1 (milestone: actFinishDay), same with actFinish. One notice per rule + activity + event, ever (key rule|id|event). Nothing is sent: a notice stays pending until a planner or admin marks it sent.
export const NOTICE_ON = ['starts', 'finishes', 'both'];
const canNotice = (org: any, by: any) => isAdmin(org, by) || (userOf(org, by) && userOf(org, by).role === 'planner');
export function setNoticeRule(org: any, rule: any, by: any, now = Date.now()) {
  if (!canNotice(org, by)) return denied('only a planner or admin edits notice rules');
  const id = String(rule && rule.id || '').trim(), within = rule && rule.within;
  if (!id || id.includes('|')) return { ok: false, status: 400, error: 'a rule needs an id without "|"' };
  if (!NOTICE_ON.includes(rule.on)) return { ok: false, status: 400, error: 'on must be starts, finishes or both' };
  if (!Number.isInteger(within) || within < 0) return { ok: false, status: 400, error: 'within is a whole number of days, 0 or more' };
  const to = rule.to === 'all' || rule.to == null ? 'all' : Array.isArray(rule.to) ? rule.to.map(String) : null;
  if (!to) return { ok: false, status: 400, error: 'to is "all" or a list of user ids' };
  const r = { id, on: rule.on, within, to };
  return { ok: true, org: withAudit(org, { noticeRules: [...(org.noticeRules || []).filter((x: any) => x.id !== id), r] }, rowOf(org, by, 'notice-rule', id, rule.on + ' within ' + within, now)) };
}
/** the notices due at data date `day` that the org has not issued yet, ordered by event day, starts first, activity id. Pure. */
export function dueNotices(org: any, project: any, cpm: any, day: number) {
  const have = new Set((org.notices || []).map((n: any) => n.key)), out: any[] = [];
  for (const rule of org.noticeRules || []) {
    const ids = rule.to === 'all' ? org.users.map((u: any) => u.id) : rule.to;
    for (const a of project.activities || []) {
      const s = cpm.S[a.id], f = cpm.F[a.id]; if (s == null || f == null) continue;
      const ev: Array<[string, number | null | undefined, number]> = [];
      if (rule.on !== 'finishes' && a.dur > 0) ev.push(['starts', a.actStart, s]);
      if (rule.on !== 'starts') ev.push(['finishes', a.actFinish == null ? null : actFinishDay(a, a.actFinish), actFinishDay(a, f)]);
      for (const [event, act, plan] of ev) {
        const key = rule.id + '|' + a.id + '|' + event; if (have.has(key)) continue;
        const actual = act != null, d = actual ? act : plan, gap = actual ? day - d : d - day;
        if (gap < 0 || gap > rule.within) continue;
        const to = ids.filter((id: any) => { const u = userOf(org, id); return u && u.notify !== false && nodeVisible(org, u.id, a.wbs || ''); });
        out.push({ key, rule: rule.id, activity: a.id, name: a.name, event, day: d, basis: actual ? 'actual' : 'planned', to, status: 'pending', created: day });
      }
    }
  }
  return out.sort((x, y) => x.day - y.day || (x.event === y.event ? 0 : x.event === 'starts' ? -1 : 1) || (x.activity < y.activity ? -1 : x.activity > y.activity ? 1 : x.key < y.key ? -1 : 1));
}
export function runNoticeRules(org: any, project: any, cpm: any, day: number, by: any, now = Date.now()) {
  if (!canNotice(org, by)) return denied('only a planner or admin runs notice rules');
  const created = dueNotices(org, project, cpm, day);
  if (!created.length) return { ok: true, org, created };
  return { ok: true, created, org: withAudit(org, { notices: [...(org.notices || []), ...created] }, rowOf(org, by, 'notice-run', 'day ' + day, created.length + ' pending', now)) };
}
export function markNoticeSent(org: any, key: string, by: any, now = Date.now()) {
  if (!canNotice(org, by)) return denied('only a planner or admin marks a notice sent');
  const n = (org.notices || []).find((x: any) => x.key === key); if (!n) return { ok: false, status: 404, error: 'no such notice' };
  return { ok: true, org: withAudit(org, { notices: org.notices.map((x: any) => (x === n ? { ...x, status: 'sent', sentAt: new Date(now).toISOString(), sentBy: by } : x)) }, rowOf(org, by, 'notice-sent', key, '', now)) };
}
export const noticeText = (n: any, fmt: (d: number) => string) => n.activity + ' ' + n.name + ' ' + n.event + ' (' + n.basis + ') on ' + fmt(n.day);

// ---------------------------------------------------------------- chat threads (off by default; follow the access rights of the node)
export function setChat(org: any, enabled: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin switches chat');
  return { ok: true, org: withAudit(org, { chat: { ...org.chat, enabled: !!enabled } }, rowOf(org, by, 'chat', enabled ? 'on' : 'off', '', now)) };
}
/** Message window: a picture is a png / jpeg / gif / webp data URL up to 200 KB (no svg: it can carry script). It goes with a text message only. */
export const imageOk = (u: any) => typeof u === 'string' && u.length <= 273000 && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(u);
/** m: { user, text } plus one scope: activityId (default), node (a WBS node) or scope 'project'. Threads: { id, scope, activityId | null, node ('*' = the project), messages } */
export function postMessage(org: any, m: any, project: any, now = Date.now()) {
  if (!org.chat.enabled) return { ok: false, status: 409, error: 'chat is off for this organisation' };
  let scope = 'activity', node: any;
  if (m.scope === 'project') {
    scope = 'project'; node = '*';
    if (!userOf(org, m.user)) return { ok: false, status: 404, error: 'no such user' };
    if (levelOf(org, m.user, '*', 'notes') !== 'write') return { ok: false, status: 403, error: 'no write access to the notes of the project' };
  } else if (m.node != null && m.activityId == null) {
    scope = 'node'; node = m.node;
    if (!(project.activities || []).some((a: any) => (a.wbs || '') === node) || !userOf(org, m.user) || !nodeVisible(org, m.user, node)) return { ok: false, status: 404, error: 'node ' + node + ' does not exist' };
    if (levelOf(org, m.user, node, 'notes') !== 'write') return { ok: false, status: 403, error: 'no write access to the notes of "' + node + '"' };
  } else {
    const c = checkAccess(org, m.user, project, { activityId: m.activityId, group: 'notes', write: true }); if (!c.ok) return { ok: false, status: c.status, error: c.reason };
    node = c.node;
  }
  if (!String(m.text || '').trim()) return { ok: false, status: 400, error: 'a message needs text' };
  if (m.image != null && m.image !== '' && !imageOk(m.image)) return { ok: false, status: 400, error: 'the picture must be a png, jpeg, gif or webp up to 200 KB' };
  const threads = [...org.chat.threads], same = (x: any) => (scope === 'activity' ? x.activityId === m.activityId : (x.scope || 'activity') === scope && x.node === node); let t = threads.find(same);
  if (!t) { t = { id: 'T' + (threads.length + 1), scope, activityId: scope === 'activity' ? m.activityId : null, node, messages: [] }; threads.push(t); }
  const msg = { user: m.user, text: String(m.text), ...(m.image ? { image: m.image } : {}), at: new Date(now).toISOString() };
  return { ok: true, org: { ...org, chat: { ...org.chat, threads: threads.map((x: any) => (x === t ? { ...t, messages: [...t.messages, msg] } : x)) } } };
}
/** what an admin edits in the users table (W-66). email / addressIn / addressOut: an address or empty; flags: booleans; lastSent / lastReceived: stored distribution stamps, YYYY-MM-DD[THH:MM] or empty (nothing here sends or consolidates; GRP-002). Audit names the fields, never an address. */
const USER_TEXT = ['folder', 'notes'], USER_ADDR = ['email', 'addressIn', 'addressOut'], USER_FLAG = ['notify', 'sendWhole', 'remote', 'openPortfolio'], USER_STAMP = ['lastSent', 'lastReceived'];
const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;
const stampOk = (s: string) => { const m = STAMP_RE.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && (m[4] == null || (+m[4] < 24 && +m[5] < 60)); };
export function setUserField(org: any, userId: any, patch: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin edits a user');
  const u = userOf(org, userId); if (!u) return { ok: false, status: 404, error: 'no such user' };
  const next: Record<string, any> = {}, bad = (m: string) => ({ ok: false, status: 400, error: m });
  for (const [k, raw] of Object.entries(patch || {})) {
    if (USER_FLAG.includes(k)) { if (typeof raw !== 'boolean') return bad(k + ' must be true or false'); next[k] = raw; continue; }
    const v = String(raw == null ? '' : raw).trim();
    if (USER_TEXT.includes(k)) next[k] = v;
    else if (USER_ADDR.includes(k)) { if (v && !EMAIL_RE.test(v)) return bad(k + ' is not an e-mail address'); next[k] = v; }
    else if (USER_STAMP.includes(k)) { if (v && !stampOk(v)) return bad(k + ' must be a date like 2024-08-12 or 2024-08-12T09:30'); next[k] = v; }
    else return bad('the users table does not edit "' + k + '"');
  }
  const detail = Object.keys(next).map(k => (k === 'folder' ? 'folder: ' + (next.folder || '(none)') : k)).join(', ');
  return { ok: true, org: withAudit(org, { users: org.users.map((x: any) => (x.id === u.id ? { ...x, ...next } : x)) }, rowOf(org, by, 'user-field', u.id, detail, now)) };
}
/** E-05 sign-in passphrase: `rec` is the salted hash record of logic/loginGate.js makePass (never the passphrase), null clears it. Admin only; the audit row names the user, never a secret. */
export function setUserPass(org: any, userId: any, rec: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin sets a passphrase');
  const u = userOf(org, userId); if (!u) return { ok: false, status: 404, error: 'no such user' };
  if (rec != null && !(typeof rec.s === 'string' && typeof rec.h === 'string' && Number.isInteger(rec.i) && rec.i > 0)) return { ok: false, status: 400, error: 'not a passphrase record' };
  const users = org.users.map((x: any) => { if (x.id !== u.id) return x; const { pass, ...rest } = x; return rec ? { ...rest, pass: rec } : rest; }); // eslint-disable-line no-unused-vars
  return { ok: true, org: withAudit(org, { users }, rowOf(org, by, rec ? 'passphrase-set' : 'passphrase-clear', u.id, '', now)) };
}
/** W8: ask who is opening the project (security.loginRequired, set by an admin); a passphrase or a per-node grant asks regardless (see loginGate.js loginRequired) */
export function setLoginRequired(org: any, on: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin changes the sign-in prompt');
  return { ok: true, org: withAudit(org, { security: { ...org.security, loginRequired: !!on } }, rowOf(org, by, 'login-required-' + (on ? 'on' : 'off'), '', '', now)) };
}
// ---------------------------------------------------------------- areas, distribution and consolidation (GRP-002), stored data and previews only
// The app has no mail transport: nothing here sends or merges. distributionPreview / consolidationPreview say what WOULD go to or come back from each user, recordDistribution stores
// the stamps once you did it yourself. Rules are stated in test-ws-c11.mjs. Addresses appear only in the preview rows (the window shows them to the admin), never in the log or audit.
export const AREA_CONDS = ['=', '<>', '<', '<=', '>', '>='];
const FIELD_ALIAS: Record<string, string> = { id: 'id', Code: 'id', code: 'id', Name: 'name', name: 'name', wbs: 'wbs', Wbs: 'wbs', dur: 'dur', DurPlan: 'dur', DurPlanD: 'dur', DurSum: 'dur', DurSumD: 'dur' };
const fieldOf = (acts: any[], f: string) => FIELD_ALIAS[f] || (acts.some(a => Object.prototype.hasOwnProperty.call(a, f)) ? f : null);
const condHolds = (v: any, cond: string, bound: any) => {
  if (v == null) return false;
  if (typeof bound === 'number') { const n = Number(v); if (!Number.isFinite(n)) return false; return cond === '=' ? n === bound : cond === '<>' ? n !== bound : cond === '<' ? n < bound : cond === '<=' ? n <= bound : cond === '>' ? n > bound : n >= bound; }
  const same = String(v).toLowerCase() === String(bound).toLowerCase(); return cond === '=' ? same : cond === '<>' ? !same : false;
};
const nodesOf = (project: any): string[] => [...new Set<string>((project.activities || []).map((a: any) => a.wbs || ''))];
const planners = (org: any, by: any) => isAdmin(org, by) || (userOf(org, by) && userOf(org, by).role === 'planner');
const stampOf = (now: number) => new Date(now).toISOString().slice(0, 16);

export function setArea(org: any, a: any, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin edits areas');
  const code = String(a && a.code || '').trim(), bad = (m: string) => ({ ok: false, status: 400, error: m });
  if (!code) return bad('an area needs a code');
  const conds: Array<{ field: string; cond: string; bound: string | number }> = [];
  for (const c of a.conds || []) {
    const field = String(c && c.field || '').trim(); if (!field) return bad('a condition needs a field');
    if (!AREA_CONDS.includes(c.cond)) return bad('a condition is one of ' + AREA_CONDS.join(' '));
    const raw = String(c.bound == null ? '' : c.bound).trim(), n = raw === '' ? NaN : Number(raw);
    if (c.cond !== '=' && c.cond !== '<>' && !Number.isFinite(n)) return bad('a numeric comparison needs a number');
    conds.push({ field, cond: c.cond, bound: Number.isFinite(n) ? n : raw });
  }
  const area = { code, name: String(a.name || code).trim() || code, conds };
  return { ok: true, org: withAudit(org, { areas: [...(org.areas || []).filter((x: any) => x.code !== code), area] }, rowOf(org, by, 'area', code, conds.length + ' condition(s)', now)) };
}
export function removeArea(org: any, code: string, by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin edits areas');
  if (!(org.areas || []).some((x: any) => x.code === code)) return { ok: false, status: 404, error: 'no such area' };
  return { ok: true, org: withAudit(org, { areas: org.areas.filter((x: any) => x.code !== code) }, rowOf(org, by, 'area-remove', code, '', now)) };
}
/** per area: the activities that meet every condition (an unknown field matches nothing and is named), their nodes, and how many of them each user can see */
export function areaReport(org: any, project: any) {
  const acts = project.activities || [];
  return (org.areas || []).map((ar: any) => {
    const fields = ar.conds.map((c: any) => fieldOf(acts, c.field)), unknown = ar.conds.filter((c: any, i: number) => !fields[i]).map((c: any) => c.field);
    const hit = unknown.length ? [] : acts.filter((a: any) => ar.conds.every((c: any, i: number) => condHolds(a[fields[i]!], c.cond, c.bound)));
    return { code: ar.code, name: ar.name, conds: ar.conds, unknown, activities: hit.length, nodes: [...new Set(hit.map((a: any) => a.wbs || ''))],
      users: org.users.map((u: any) => ({ id: u.id, name: u.name, sees: hit.filter((a: any) => nodeVisible(org, u.id, a.wbs || '')).length })) };
  });
}
/** the grants of the organisation by node ('*' = every node), in the order they were given */
export function nodeGrants(org: any) {
  const by = new Map<string, any[]>(); for (const g of org.grants) { if (!by.has(g.node)) by.set(g.node, []); by.get(g.node)!.push({ user: g.user, group: g.group, level: g.level }); }
  return [...by].map(([node, grants]) => ({ node, grants }));
}
const addrProblem = (v: any, label: string) => (!v ? 'no address ' + label : !EMAIL_RE.test(v) ? 'address ' + label + ' is not valid' : null);
/** -> one row per user: { id, name, status: 'send' | 'skip', reason, to, scope: 'whole' | 'part', nodes, activities, exposes, lastSent } */
export function distributionPreview(org: any, project: any) {
  const acts = project.activities || [], all = nodesOf(project);
  return org.users.map((u: any) => {
    const reason = u.notify === false ? 'notify is off' : addrProblem(u.addressOut, 'out'), seen = all.filter(n => nodeVisible(org, u.id, n)), whole = u.sendWhole === true;
    const n = whole ? all : seen, count = acts.filter((a: any) => n.includes(a.wbs || '')).length;
    return { id: u.id, name: u.name, status: reason ? 'skip' : 'send', reason: reason || '', to: reason ? '' : u.addressOut, scope: whole ? 'whole' : 'part', nodes: n, activities: count,
      exposes: whole ? acts.filter((a: any) => !seen.includes(a.wbs || '')).length : 0, lastSent: u.lastSent || '' };
  });
}
/** -> { users: [{ id, name, status: 'receive' | 'skip', reason, from, nodes (writable), lastReceived }], conflicts: [{ node, users }] } */
export function consolidationPreview(org: any, project: any) {
  const all = nodesOf(project);
  const users = org.users.map((u: any) => {
    const nodes = all.filter(n => GROUPS.some(g => levelOf(org, u.id, n, g) === 'write')), reason = addrProblem(u.addressIn, 'in') || (nodes.length ? '' : 'no write right');
    return { id: u.id, name: u.name, status: reason ? 'skip' : 'receive', reason, from: reason ? '' : u.addressIn, nodes: reason ? [] : nodes, lastReceived: u.lastReceived || '' };
  });
  const conflicts = all.map(node => ({ node, users: users.filter((r: any) => r.nodes.includes(node)).map((r: any) => r.id) })).filter(c => c.users.length > 1);
  return { users, conflicts };
}
/** after you sent (kind 'sent') or merged (kind 'received') the files yourself: stamp lastSent / lastReceived of the eligible users and keep one log row. Planner or admin. */
export function recordDistribution(org: any, kind: string, ids: any[], project: any, by: any, now = Date.now()) {
  if (!planners(org, by)) return denied('only a planner or admin records a distribution');
  if (kind !== 'sent' && kind !== 'received') return { ok: false, status: 400, error: 'kind is sent or received' };
  const ok = new Set((kind === 'sent' ? distributionPreview(org, project) : consolidationPreview(org, project).users).filter((r: any) => r.status === 'send' || r.status === 'receive').map((r: any) => r.id));
  const list = [...new Set(ids || [])];
  if (!list.length || list.some(id => !ok.has(id))) return { ok: false, status: 400, error: 'only users the preview would ' + (kind === 'sent' ? 'send to' : 'receive from') + ' can be recorded' };
  const at = stampOf(now), key = kind === 'sent' ? 'lastSent' : 'lastReceived';
  return { ok: true, org: withAudit(org, { users: org.users.map((u: any) => (list.includes(u.id) ? { ...u, [key]: at } : u)), distributions: [...(org.distributions || []), { at, kind, users: list, by }] }, rowOf(org, by, 'distribution', kind, list.length + ' user(s)', now)) };
}

/** E-06: after an Admin merged the returned files into the plan: stamp lastReceived of the users whose file was used and keep one log row. A user who is not in the organisation is refused. */
export function recordMerge(org: any, ids: any[], by: any, now = Date.now()) {
  if (!isAdmin(org, by)) return denied('only an admin merges returned files');
  const list = [...new Set(ids || [])];
  if (!list.length || list.some(id => !org.users.some((u: any) => u.id === id))) return { ok: false, status: 400, error: 'a merge names users of this organisation' };
  const at = stampOf(now);
  return { ok: true, org: withAudit(org, { users: org.users.map((u: any) => (list.includes(u.id) ? { ...u, lastReceived: at } : u)), distributions: [...(org.distributions || []), { at, kind: 'received', users: list, by }] }, rowOf(org, by, 'merge', 'received', list.length + ' file(s)', now)) };
}

/** a user sees the threads of the nodes where they can read the notes */
export const visibleThreads = (org: any, userId: any) => (org.chat.enabled ? org.chat.threads.filter((t: any) => levelOf(org, userId, t.node, 'notes') !== 'none') : []);

// ---------------------------------------------------------------- security card
export function securityCard(org: any, o: any = {}) {
  const dom = org.security.allowedDomains || [], admins = org.users.filter((u: any) => u.role === 'admin').length;
  const outside = dom.length ? org.users.filter((u: any) => u.email && !dom.includes(u.email.split('@')[1].toLowerCase())) : [];
  const noMail = org.users.filter((u: any) => !u.email);
  const item = (id: string, ok: boolean, text: string) => ({ id, ok, text });
  return [
    item('roles', true, 'Roles are checked where the data is: a write by a viewer is refused with 403, a request for a node the user cannot see with 404, a refused entitlement with 402'),
    item('tenant', true, 'One organisation never sees another: a non-member gets 404'),
    item('audit', true, 'The audit log is append-only: ' + org.audit.length + ' rows, no edit and no delete'),
    item('tokens', true, 'A personal API token carries the role of its owner and expires after ' + org.security.tokenDays + ' days'),
    item('admins', admins >= org.security.minAdmins, admins + ' admin(s); at least ' + org.security.minAdmins + ' so the last one can be replaced'),
    item('domains', outside.length === 0, dom.length ? (outside.length ? outside.length + ' user(s) outside ' + dom.join(', ') + ': ' + outside.map((u: any) => u.name).join(', ') : 'every user is on ' + dom.join(', ')) : 'no domain restriction set'),
    item('contact', noMail.length === 0, noMail.length ? noMail.length + ' user(s) without an e-mail address cannot be notified: ' + noMail.map((u: any) => u.name).join(', ') : 'every user can be notified'),
    item('invites', !org.invites.some((i: any) => i.status === 'pending'), org.invites.filter((i: any) => i.status === 'pending').length + ' invitation(s) pending'),
    item('exports', true, o.exportEncrypted ? 'Export passphrase: set (exports can be written encrypted with AES-GCM; the passphrase lives in memory for this session only)' : 'Export passphrase: not set (optional; set one to write encrypted exports)'),
    item('chat', true, org.chat.enabled ? 'Chat is on: threads follow the access rights of their node' : 'Chat is off (the default)'),
  ];
}

// ---------------------------------------------------------------- audit log
export const auditCsv = (org: any) => [['At', 'User', 'Action', 'Target', 'Detail'], ...org.audit.map((r: any) => [r.at, r.user, r.action, r.target, r.detail])].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';

// ---------------------------------------------------------------- the Riverside organisation (demo)
export function demoOrg(now = Date.parse('2024-08-12T08:00:00Z')) {
  const o = newOrg('Riverside');
  o.security = { allowedDomains: ['riverside.example'], tokenDays: 30, minAdmins: 2 };
  o.users = [
    { id: 'u1', name: 'Ana Silva', email: 'ana@riverside.example', role: 'admin' },
    { id: 'u2', name: 'Ben Okoro', email: 'ben@riverside.example', role: 'planner' },
    { id: 'u3', name: 'Chen Wei', email: 'chen@riverside.example', role: 'viewer' },
    { id: 'u4', name: 'Dewi Putri', email: '', role: 'planner' },
    { id: 'u5', name: 'Eko Prasetyo', email: 'eko@contractor.example', role: 'viewer' },
  ];
  o.grants = [
    { user: 'u2', node: 'Externals & handover', group: 'schedule', level: 'read' },
    { user: 'u3', node: 'Internals & MEP', group: '*', level: 'none' },
    { user: 'u3', node: '*', group: 'cost', level: 'none' },
    { user: 'u5', node: '*', group: '*', level: 'none' },
    { user: 'u5', node: 'Envelope', group: '*', level: 'read' },
  ];
  o.audit = [rowOf(o, 'u1', 'grant', 'u3', 'Internals & MEP / * = none', now), rowOf(o, 'u1', 'invite', 'fay@riverside.example', 'planner', now + 6e4)];
  o.invites = [{ email: 'fay@riverside.example', role: 'planner', by: 'u1', at: new Date(now + 6e4).toISOString(), status: 'pending', token: token('fay@riverside.example|' + now) }];
  return o;
}
