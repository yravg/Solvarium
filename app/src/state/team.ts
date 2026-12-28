// Team settings tab (Hub T-13-04). Mixed into App: loads the organisation (members, pending invites, plan) from the SchedMate API,
// invites and removes through the same routes the Settings > Members panel uses (server/index.mjs, server/account.mjs), and keeps the
// shared knowledge list of the organisation. Rules live in workspace/logic/team.js. Without an API (the dev server, the single-file
// build, signed out) the tab shows you as the one owner of a local organisation on the Free plan, so the seat limit is visible at once.
import { tr } from '../i18n/index.js';
import { confirmDialog } from '../util/appDialog.ts';
import '../views/adminStrings.ts';
import { readAccount, pickOrg, savedOrg } from '../projects/account.js';
import { ROLES } from '../projects/role.js';
import { bestEffort } from '../util/safe.js';
import { createLessons } from '../agent/brain.js';
import { seatStatus, canInvite, canRemove, addShared, removeShared, loadShared, saveShared, SHARED_KINDS } from '../workspace/logic/team.js';
import type { MethodGroup } from './mixin.ts';

export interface TeamMessage {
  kind: 'ok' | 'error';
  text: string;
  reason?: string;
}

export interface TeamState {
  loaded: boolean;
  source: 'local' | 'api';
  org: Record<string, any> | null;
  me: Record<string, any> | null;
  role: string;
  members: Array<Record<string, any>>;
  invites: Array<Record<string, any>>;
  plan: { tier: string; seats?: number };
  shared: Array<Record<string, any>>;
  msg: TeamMessage | null;
  busy: boolean;
}

const EMPTY: TeamState = { loaded: false, source: 'local', org: null, me: null, role: 'owner', members: [], invites: [], plan: { tier: 'free' }, shared: [], msg: null, busy: false };
const store = (): Storage | { getItem: () => null; setItem: () => void } =>
  (typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} });

const getJson = async (url: string, opts?: RequestInit): Promise<any> => {
  const r = await fetch(url, { credentials: 'same-origin', ...opts });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error((data && data.error) || 'HTTP ' + r.status);
  return data;
};
const post = (url: string, method: string, body: Record<string, unknown>): Promise<any> =>
  getJson(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
const netText = (err: unknown): string => {
  const m = String((err && typeof err === 'object' && 'message' in err ? (err as { message?: unknown }).message : '') || '');
  return !m || /failed to fetch|network|load failed|ECONN/i.test(m) ? tr('admin.network') : m;
};

export const teamActions: MethodGroup = {
  teamState(this: any): TeamState { return this.state.team || EMPTY; },
  teamSet(this: any, patch: Partial<TeamState> | ((cur: TeamState) => Partial<TeamState>)): void {
    this.setState((s: any) => ({ team: { ...(s.team || EMPTY), ...(typeof patch === 'function' ? patch(s.team || EMPTY) : patch) } }));
  },
  // Members, invites and plan of the organisation in the switcher; local when there is no account here.
  async teamLoad(this: any): Promise<void> {
    if (this.teamState().loaded || this.teamState().busy) return;
    this.teamSet({ busy: true });
    const acct = await readAccount().catch(() => ({ state: 'none', me: null }));
    const org = acct.state === 'signed-in' ? pickOrg(acct.me, savedOrg(store())) : null;
    if (!org) {
      const me = acct.me && acct.me.user ? acct.me.user : { id: 'local', email: tr('team.local_you'), name: '' };
      this.teamSet({ loaded: true, busy: false, source: 'local', org: null, me, role: 'owner', members: [{ ...me, role: 'owner' }], invites: [], plan: { tier: 'free' }, shared: loadShared(store(), null) });
      return;
    }
    let members: any[] = [], invites: any[] = [], plan: { tier?: string; seats?: number } = { tier: 'free' }, msg: TeamMessage | null = null;
    try { members = await getJson(`/api/orgs/${org.id}/members`); }
    catch (e) { msg = { kind: 'error', text: netText(e) }; }
    try { invites = await getJson(`/api/orgs/${org.id}/invites`); }
    catch (e) { if (!msg) msg = { kind: 'error', text: netText(e) }; }
    try { plan = await getJson(`/api/orgs/${org.id}/plan`); }
    catch (e) { bestEffort('team plan: the seat chip falls back to Free')(e); }
    if (!Array.isArray(members)) members = [];
    if (!Array.isArray(invites)) invites = [];
    this.teamSet({ loaded: true, busy: false, source: 'api', org, me: acct.me.user, role: ROLES.includes(org.role) ? org.role : 'viewer', members, invites, plan: { tier: plan.tier || 'free', seats: plan.seats }, shared: loadShared(store(), org.id), msg });
  },
  teamInvite(this: any, email: string, role = 'editor'): Promise<boolean> {
    const t: TeamState = this.teamState();
    const d = (canInvite as (o: Record<string, any>) => any)({ role: t.role, email, members: t.members, invites: t.invites, plan: t.plan });
    if (!d.ok) { this.teamSet({ msg: { kind: 'error', reason: d.reason, text: tr('team.invite_' + d.reason, { used: d.used, limit: d.limit }) } }); return Promise.resolve(false); }
    const e = String(email).trim().toLowerCase(), r = ROLES.includes(role) ? role : 'editor';
    const done = (): boolean => { this.teamSet((s: TeamState) => ({ invites: [...s.invites, { email: e, role: r, status: 'pending' }], msg: { kind: 'ok', text: tr('members.invited', { email: e }) } })); return true; };
    if (t.source !== 'api') return Promise.resolve(done());
    return post(`/api/orgs/${t.org!.id}/invites`, 'POST', { email: e, role: r }).then(done).catch(err => { this.teamSet({ msg: { kind: 'error', text: netText(err) } }); return false; });
  },
  async teamRemove(this: any, member: Record<string, any>): Promise<boolean> {
    const t: TeamState = this.teamState();
    const d = (canRemove as (o: Record<string, any>) => any)({ role: t.role, me: t.me, target: member, members: t.members });
    if (!d.ok) { this.teamSet({ msg: { kind: 'error', reason: d.reason, text: tr('team.remove_' + d.reason) } }); return false; }
    if (!(await confirmDialog({ title: tr('ws.dlg.remove_title'), message: tr('team.remove_confirm', { email: member.email }), confirmLabel: tr('ws.dlg.remove'), tone: 'danger', testid: 'team-remove' }))) return false;
    const done = (): boolean => { this.teamSet((s: TeamState) => ({ members: s.members.filter(m => m.id !== member.id), msg: { kind: 'ok', text: tr('team.removed', { email: member.email }) } })); return true; };
    if (t.source !== 'api') return done();
    return getJson(`/api/orgs/${t.org!.id}/members/${member.id}`, { method: 'DELETE' }).then(done).catch(err => { this.teamSet({ msg: { kind: 'error', text: netText(err) } }); return false; });
  },
  teamResend(this: any, email: string): Promise<boolean> {
    const t: TeamState = this.teamState();
    if (t.role !== 'owner') { this.teamSet({ msg: { kind: 'error', text: tr('admin.owner_only') } }); return Promise.resolve(false); }
    if (t.source !== 'api' || !t.org) { this.teamSet({ msg: { kind: 'error', text: tr('admin.needs_server') } }); return Promise.resolve(false); }
    return post(`/api/orgs/${t.org.id}/invites/resend`, 'POST', { email }).then(() => { this.teamSet({ msg: { kind: 'ok', text: tr('admin.resent', { email }) } }); return true; })
      .catch(err => { this.teamSet({ msg: { kind: 'error', text: netText(err) } }); return false; });
  },
  teamSetActive(this: any, member: Record<string, any>, active: boolean): Promise<boolean> {
    const t: TeamState = this.teamState();
    if (t.role !== 'owner') { this.teamSet({ msg: { kind: 'error', text: tr('admin.owner_only') } }); return Promise.resolve(false); }
    if (t.source !== 'api' || !t.org) { this.teamSet({ msg: { kind: 'error', text: tr('admin.needs_server') } }); return Promise.resolve(false); }
    const path = active ? 'reactivate' : 'deactivate';
    return post(`/api/orgs/${t.org.id}/members/${member.id}/${path}`, 'POST', {}).then(() => {
      this.teamSet((s: TeamState) => ({ members: s.members.map(m => (String(m.id) === String(member.id) ? { ...m, deactivatedAt: active ? null : new Date().toISOString() } : m)), msg: { kind: 'ok', text: tr(active ? 'admin.reactivated' : 'admin.deactivated_done', { email: member.email }) } }));
      return true;
    }).catch(err => { this.teamSet({ msg: { kind: 'error', text: netText(err) } }); return false; });
  },
  teamSharedAdd(this: any, item: Record<string, unknown>): boolean {
    const t: TeamState = this.teamState(), by = t.me ? (t.me.email || t.me.name) : null;
    const next = addShared(t.shared, { ...item, by });
    if (next === t.shared) return false;
    saveShared(store(), t.org ? t.org.id : null, next);
    this.teamSet({ shared: next, msg: null });
    return true;
  },
  teamSharedRemove(this: any, id: string): boolean {
    const t: TeamState = this.teamState(), next = removeShared(t.shared, id);
    if (next === t.shared) return false;
    saveShared(store(), t.org ? t.org.id : null, next);
    this.teamSet({ shared: next });
    return true;
  },
  // WS-001: the owner gives the organisation its address (PUT /api/orgs/:org/subdomain). -> { ok, host?, error? }; host is null while the server has no base domain
  async teamSetSubdomain(this: any, value: string): Promise<{ ok: boolean; subdomain?: string; host?: string | null; error?: string }> {
    const t: TeamState = this.teamState();
    if (t.source !== 'api' || !t.org) return { ok: false, error: tr('ws.ui6.addr_local') };
    if (t.role !== 'owner') return { ok: false, error: tr('ws.ui6.owner_only') };
    try {
      const r = await post(`/api/orgs/${t.org.id}/subdomain`, 'PUT', { subdomain: value });
      const base = await getJson('/api/tenant').then(x => x.baseDomain).catch(() => null);
      return { ok: true, subdomain: r.subdomain, host: r.host || (r.subdomain && base ? r.subdomain + '.' + base : null) };
    } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  },
  teamOpenBilling(this: any): void { this.setState({ team: { ...this.teamState(), msg: null } }); import('../help/open.js').then(m => m.openHelp('pricing')); },
  teamVals(this: any, st: Record<string, any>): Record<string, unknown> {
    if (st.tab !== 'team') return { teamVisible: false };
    const t: TeamState = st.team || EMPTY, seats = seatStatus(t.members, t.invites, t.plan);
    const canManage = t.role === 'owner';
    return {
      teamVisible: true,
      team: {
        ...t, seats, canManage, kinds: SHARED_KINDS, roles: ROLES,
        lessons: canManage ? createLessons(store()).list().slice(-20).reverse() : [],
        canRemove: (m: Record<string, any>) => (canRemove as (o: Record<string, any>) => any)({ role: t.role, me: t.me, target: m, members: t.members }).ok,
        onLoad: this.teamLoad, onInvite: this.teamInvite, onRemove: this.teamRemove, onResend: this.teamResend, onSetActive: this.teamSetActive, onAddSeats: this.teamOpenBilling,
        onShare: this.teamSharedAdd, onUnshare: this.teamSharedRemove, onDismiss: () => this.teamSet({ msg: null }),
      },
    };
  },
};
