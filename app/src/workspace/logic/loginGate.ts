// E-05 Login gate (GRP-001): a project whose organisation lists users asks who is opening it. Pure rules plus one WebCrypto hash; the session is module state.
// What this is, and is not: a gate on THIS DEVICE. The organisation lives in the project file (ext.F74.org), so the passphrase hash travels with it and the data is
// not encrypted by it. It stops a casual "act as" pick, it does not protect the file. Where a server session exists (hosted account) the server's role applies and the
// gate does not show; the server checks every request (server/auth.mjs). Nothing here is claimed as access control.
// ASSUMED: a passphrase per user (the engine has no user secret) stored as a salted PBKDF2-SHA-256 record { s, i, h } on the user, 8+ characters, set by an Admin in F74;
// a user without one is picked by name; "Open as viewer" is open to anyone and read-only; no lockout after wrong tries; Cancel returns to Projects home;
// the four field-group levels shown after sign-in are the highest the user holds on any node of the project; user role -> app role: admin owner, planner editor,
// approver approver, viewer viewer. Spider's own login dialog is not documented.
import { GROUPS, levelOf, visibleNodes } from './access.js';
import { readAccount, login, signOut } from '../../projects/account.ts';
import { bestEffort } from '../../util/safe.ts';

export type GateMode = 'device' | 'server';

export interface PassRecord {
  s: string;
  i: number;
  h: string;
}

export interface GateChoice {
  id: string;
  name: string;
  role: string;
  secret: boolean;
  access: boolean;
}

export interface GateSession {
  key: string;
  userId: string | null;
  name: string;
  role: string;
}

export type SignInResult =
  | { ok: true; user: any }
  | { ok: false; code: 'nouser' | 'noaccess' | 'empty' | 'pass' | 'sempty' | 'spass' | 'sdown' | 'snot'; name: string; text?: string };

// Two ways to sign in, a switch in the dialog kept per device (prefs F74 'gateMode'): 'device' (default, everything above) or 'server' (the e-mail and password of an
// account on the server, checked by /api/auth/login; the e-mail must be a user of the project's organisation, whose rights then apply). Recommended: 'server' where a
// server is configured, else 'device'. ASSUMED: users are matched to server accounts by e-mail; a server account that is not listed is signed out again at once.
export const GATE_MODES: readonly GateMode[] = ['device', 'server'];
export const cleanMode = (m: unknown): GateMode => (GATE_MODES.includes(m as GateMode) ? (m as GateMode) : 'device');
export const MIN_PASS = 8, ITER = 150000;
export const APP_ROLE: Record<string, string> = { admin: 'owner', planner: 'editor', approver: 'approver', viewer: 'viewer' };
const LV = ['none', 'read', 'write'];

const b64 = (u8: Uint8Array): string => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
async function derive(pass: unknown, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const c = globalThis.crypto; if (!c || !c.subtle) throw new Error('this browser has no WebCrypto');
  const base = await c.subtle.importKey('raw', new TextEncoder().encode(String(pass)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await c.subtle.deriveBits({ name: 'PBKDF2', salt: salt as BufferSource, iterations: iter, hash: 'SHA-256' }, base, 256));
}
/** the stored record of a passphrase: { s: salt, i: iterations, h: hash }, all base64 / number; never the passphrase */
export async function makePass(pass: unknown): Promise<PassRecord> {
  if (String(pass || '').length < MIN_PASS) throw new Error('a passphrase is at least ' + MIN_PASS + ' characters');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return { s: b64(salt), i: ITER, h: b64(await derive(pass, salt, ITER)) };
}
/** does `pass` match the record? the compare reads every byte */
export async function checkPass(rec: PassRecord | null | undefined, pass: unknown): Promise<boolean> {
  if (!rec || typeof rec.s !== 'string' || typeof rec.h !== 'string') return false;
  try {
    const got = await derive(pass, unb64(rec.s), rec.i | 0 || ITER), want = unb64(rec.h);
    let d = got.length ^ want.length; for (let k = 0; k < got.length; k++) d |= got[k] ^ want[k];
    return d === 0;
  } catch { return false; }
}

export const nodesOf = (project: any): string[] => [...new Set<string>(((project && project.activities) || []).map((a: any) => a.wbs || ''))];
/** W8: does the organisation declare a login requirement? An admin's switch (security.loginRequired), or anything that restricts who sees what: a user with a passphrase,
 *  a per-node grant. Those two can never be switched off here (a real access rule always asks). A bare user list (a Spider export lists its users, 1km road, demos) does not. */
export const loginRequired = (org: any): boolean => !!org && ((org.security && org.security.loginRequired === true) || (org.users || []).some((u: any) => u.pass) || (org.grants || []).length > 0);
/** the gate shows for an organisation that lists at least one user and declares a login requirement */
export const gateNeeded = (org: any): boolean => !!org && Array.isArray(org.users) && org.users.length > 0 && loginRequired(org);
/** the people in the picker: { id, name, role, secret (a passphrase is set), access (sees at least one node of the project) } */
export function choices(org: any, nodes: string[]): GateChoice[] {
  return org.users.map((u: any) => ({ id: u.id, name: u.name, role: u.role, secret: !!u.pass, access: !nodes.length || visibleNodes(org, u.id, nodes).length > 0 }));
}
/** the four field groups with the highest level the user holds on any node: { schedule, cost, progress, notes } */
export function levels(org: any, userId: string, nodes: string[]): Record<string, string> {
  const ns = nodes.length ? nodes : ['*'], out: Record<string, string> = {};
  for (const g of GROUPS) out[g] = ns.reduce((best: string, n: string) => { const l = levelOf(org, userId, n, g); return LV.indexOf(l) > LV.indexOf(best) ? l : best; }, 'none');
  return out;
}
/** -> { ok: true, user } | { ok: false, code: 'nouser' | 'noaccess' | 'empty' | 'pass', name } */
export async function signIn(org: any, userId: string, pass: unknown, nodes: string[]): Promise<SignInResult> {
  const u = org.users.find((x: any) => x.id === userId); if (!u) return { ok: false, code: 'nouser', name: '' };
  if (nodes.length && !visibleNodes(org, u.id, nodes).length) return { ok: false, code: 'noaccess', name: u.name };
  if (u.pass) {
    if (!String(pass || '')) return { ok: false, code: 'empty', name: u.name };
    if (!(await checkPass(u.pass, pass))) return { ok: false, code: 'pass', name: u.name };
  }
  return { ok: true, user: u };
}

/** does a server with accounts answer here? (false on the dev server, the single file and offline) */
export async function serverAvailable(fetchImpl: typeof fetch = globalThis.fetch): Promise<boolean> { return (await readAccount({ fetchImpl })).state !== 'none'; }
/** server mode: -> { ok: true, user } | { ok: false, code: 'sempty' | 'spass' | 'sdown' | 'snot' | 'noaccess', name, text? }; the server checks the password, the organisation decides the rights */
export async function signInServer(org: any, email: unknown, pass: unknown, nodes: string[], fetchImpl: typeof fetch = globalThis.fetch): Promise<SignInResult> {
  const mail = String(email || '').trim().toLowerCase();
  if (!mail || !String(pass || '')) return { ok: false, code: 'sempty', name: mail };
  try { await login(mail, String(pass), fetchImpl); } catch (e: unknown) {
    const text = String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e);
    return /^wrong email or password/i.test(text) ? { ok: false, code: 'spass', name: mail } : { ok: false, code: 'sdown', name: mail, text };
  }
  const u = org.users.find((x: any) => String(x.email || '').trim().toLowerCase() === mail);
  const refuse = async (r: SignInResult): Promise<SignInResult> => { try { await signOut(fetchImpl); } catch (e) { bestEffort('login gate: could not end the server session of a refused account')(e); } return r; };
  if (!u) return refuse({ ok: false, code: 'snot', name: mail });
  if (nodes.length && !visibleNodes(org, u.id, nodes).length) return refuse({ ok: false, code: 'noaccess', name: u.name });
  return { ok: true, user: u };
}

// ---------------------------------------------------------------- the session of this tab (memory only: a reload asks again)
let sess: GateSession | null = null; const subs = new Set<() => void>();
const ping = (): void => { subs.forEach(f => f()); };
export const subscribe = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** { key, userId | null (opened as viewer), name, role } or null */
export const getSession = (): GateSession | null => sess;
export const startSession = (key: string, user?: { id: string; name: string; role: string } | null): GateSession => { sess = user ? { key, userId: user.id, name: user.name, role: user.role } : { key, userId: null, name: '', role: 'viewer' }; ping(); return sess; };
/** the name of a user signed in with the Viewer role (the banner names them), null for any other session and for "Open as viewer" */
export const viewerWho = (s: GateSession | null | undefined): string | null => (s && s.userId != null && s.role === 'viewer' ? s.name : null);
export const endSession = (): void => { if (!sess) return; sess = null; ping(); };
