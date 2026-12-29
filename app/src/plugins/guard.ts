// PLG-022: the scope guard in front of plugins/host.js. Every call of an extension (window frame through plugins/bridge.js, JS command
// through the skill worker) passes here first, so the same rules hold whatever runtime the code runs in:
//
//   const g = guardHost(host, record, { app, by, audit, now, limits })
//   await g.call({ v: 1, id, method, args })  -> the host answer, or { v: 1, id, ok: false, error: { code, message } }
//
// Order of the checks (each refusal has its own code, schema ERROR_CODES):
//   VALIDATION        the message or the arguments do not match the schema row (count and JSON types)       (the "bad args" refusal)
//   NOT_FOUND         no such method
//   SCOPE_DENIED      the manifest does not ask for the scope, or the run's caller stops below the method's tier
//                     (agent/tiers.js: T0 read, T1 propose, T2 commit, T3 leaves the app; a model and an extension hook ('ext-hook', PLG-042) propose, any other caller reads)
//   ROLE_DENIED       a registry command needs a higher role than the user (cmdRegistry policyOf 403)
//   VIEWER            a viewer calls a method that writes
//   READ_ONLY_PROJECT a write on an archived / read-only project (policyOf 402)
//   RATE_LIMITED      more calls of a tier in the last minute than `limits` allows
// Every call of tier T1 and above and every refusal is one audit row: actor x:<key>@<version>, method, ids, argDigest of the arguments.
//
// Wire forms (functions cannot cross a port): changes.transaction takes [label, ops] with ops = [['fields.set', id, key, value], ...]
// (the SDK records them), and storage.collection takes [name, op, ...args]; the guard turns both back into the host's own calls.
import { METHODS, TX_METHODS, COLLECTION_METHODS } from './schema.ts';
import { scopeTier } from './manifest.js';
import { tierRank, callerMax, type ToolTier } from '../agent/tiers.ts';
import { entryOf, policyOf, argDigest } from '../workspace/logic/cmdRegistry.js';
import { parseScript } from '../workspace/logic/cmdScript.js';
import { makeApi } from '../workspace/api.js';
import { logAudit } from '../projects/auditLog.ts';
import { bestEffort } from '../util/safe.ts';

export interface GuardHostOptions {
  app?: any;
  by?: string;
  audit?: (row: Record<string, any>) => void;
  now?: () => number;
  limits?: Partial<Record<'T0' | 'T1' | 'T2' | 'T3', number>>;
  role?: () => string;
  readOnly?: () => boolean;
}

export interface GuardedHost {
  call(msg: Record<string, any>): Promise<any>;
  key: string;
  actor: string;
}

export const LIMITS: Record<string, number> = { T0: 600, T1: 60, T2: 30, T3: 10 }; // calls a minute per extension and tier
const WINDOW_MS = 60000;
const TX_OPS = new Set(Object.keys(TX_METHODS).map((k) => k.slice(3)));       // fields.set, activities.update, links.add, links.remove
const COL_OPS = new Set(Object.keys(COLLECTION_METHODS).map((k) => k.slice(11))); // insert, get, update, remove, find
const PROJECT_WRITES = new Set(['storage.project.set', 'storage.project.remove']);

const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Does a value fit a schema arg type? Named and literal object types are plain objects; '(...) => ...' is a function. */
export function fits(type: unknown, v: unknown): boolean {
  const t = String(type);
  if (v == null) return /\bnull\b|\bunknown\b/.test(t);
  if (t === 'unknown') return true;
  if (t === 'string') return typeof v === 'string';
  if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (t === 'boolean') return typeof v === 'boolean';
  if (t === 'string[]') return Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (t.startsWith('(')) return typeof v === 'function';
  if (/^"/.test(t)) return typeof v === 'string' && t.split('|').map((s) => s.trim().replace(/"/g, '')).includes(v);
  if (/^string \|/.test(t)) return typeof v === 'string' || fits(t.replace(/^string \|\s*/, ''), v);
  return isObj(v);
}

/** The approval tier of one call: the tier of its scope; a command that may commit is T2, else a read. */
export function tierOfCall(method: string, args: any[], scopes: Set<string>): string {
  const row = METHODS[method];
  if (!row) return 'T0';
  if (row.writeScope) { const o = args[method === 'cmd.run' ? 2 : 1]; return o && o.dryRun === false && scopes.has(row.writeScope) ? scopeTier(row.writeScope) : 'T0'; }
  return row.scope ? scopeTier(row.scope) || 'T3' : 'T0';
}

const idsOf = (method: string, args: any[] | null | undefined): string[] => {
  const a = args || [];
  if (method === 'changes.propose') return ((a[0] && a[0].edits) || []).map((e: any) => e && e.activityId).filter(Boolean);
  if (method === 'changes.transaction') return Array.isArray(a[1]) ? a[1].map((op: any) => (Array.isArray(op) ? (op[1] && op[1].to) || op[1] : null)).filter((x: unknown): x is string => typeof x === 'string') : [];
  if (/^(activities|fields|links|resources|calendars|codes)\.get$/.test(method) && typeof a[0] === 'string') return [a[0]];
  if (Array.isArray(a[0]) && a[0].every((x: unknown) => typeof x === 'string')) return a[0].slice(0, 50);
  return [];
};
const digestOf = (method: string, args: any[] | null | undefined): string => { let s: string; try { s = JSON.stringify(args || []); } catch { s = '?'; } return argDigest({ name: method }, { pos: [s], opts: {} }); };

const RATE = new Map<string, Record<string, number[]>>(); // extension key -> { T0..T3: call times }
/** Tests: forget every extension's rate window. */
export function resetRateLimits(): void { RATE.clear(); }

export function guardHost(host: any, record: any, o: GuardHostOptions = {}): GuardedHost {
  const m = record.manifest, actor = 'x:' + m.key + '@' + m.version, scopes = new Set<string>(m.scopes || []);
  const app = o.app || null, by = o.by || 'planner', now = o.now || Date.now, limits: Record<string, number> = { ...LIMITS, ...(o.limits || {}) };
  const api = app ? makeApi(app) : null;
  const role = o.role || (() => (api ? api.role() : 'planner'));
  const readOnly = o.readOnly || (() => { const a = app && app.projActive ? app.projActive() : null; return !!(a && a.project && a.project.archived_at); });
  const audit = o.audit || ((row: any) => logAudit('extension', { subject: row.method, result: row.ok ? 'ok' : row.code, message: row.actor + ' ' + row.digest, actor: row.actor, by: row.by, ids: row.ids, digest: row.digest }));
  // one window per extension, shared by its frames, JS command runs and reloads (a new guardHost must not start a fresh minute)
  if (!RATE.has(m.key)) RATE.set(m.key, { T0: [], T1: [], T2: [], T3: [] });
  const calls = RATE.get(m.key)!;

  const refuse = (code: string, message: string) => ({ code, message });
  const checkArgs = (method: string, row: any, args: any[]): string | null => {
    if (method === 'changes.transaction') {
      if (typeof args[0] !== 'string' || !args[0]) return 'a transaction needs a label';
      if (typeof args[1] === 'function') return null; // in-process callers (Dev Tools, tests) may pass the callback itself
      if (!Array.isArray(args[1]) || args.length > 2) return 'a transaction is [label, ops]';
      for (const op of args[1]) if (!Array.isArray(op) || !TX_OPS.has(op[0])) return 'a transaction op is one of ' + [...TX_OPS].join(', ');
      return null;
    }
    if (method === 'storage.collection' && args.length > 1) {
      if (!COL_OPS.has(args[1])) return 'a collection op is one of ' + [...COL_OPS].join(', ');
      const op = COLLECTION_METHODS['collection.' + args[1]], rest = args.slice(2);
      return rest.length > op.args.length ? 'too many arguments for ' + args[1] : (op.args.find((x: any, i: number) => !(x.optional && rest[i] == null) && !fits(x.type, rest[i])) ? args[1] + ': an argument has the wrong type' : null);
    }
    if (args.length > row.args.length) return method + ' takes at most ' + row.args.length + ' argument(s)';
    const bad = row.args.find((x: any, i: number) => !(x.optional && args[i] == null) && !fits(x.type, args[i]));
    return bad ? method + ': ' + bad.name + ' must be ' + bad.type : null;
  };
  const commandsOf = (method: string, args: any[]): string[] => {
    if (method === 'cmd.run') return [String(args[0] || '')];
    if (method !== 'cmd.script') return [];
    try { return parseScript(String(args[0] || '')).statements.map((s: any) => s.name); } catch { return []; }
  };
  const rateOk = (tier: string): boolean => {
    const t = now(), q = calls[tier];
    while (q.length && t - q[0] >= WINDOW_MS) q.shift();
    if (q.length >= limits[tier]) return false;
    q.push(t); return true;
  };

  function check(msg: any): [{ code: string; message: string } | null, ToolTier] {
    if (!msg || msg.v !== 1 || (typeof msg.id !== 'string' && typeof msg.id !== 'number') || typeof msg.method !== 'string') return [refuse('VALIDATION', 'a message is { v: 1, id, method, args }'), 'T0'];
    const { method } = msg, row = METHODS[method], args = msg.args == null ? [] : msg.args;
    if (!row) return [refuse('NOT_FOUND', 'no method ' + method), 'T0'];
    if (!Array.isArray(args)) return [refuse('VALIDATION', 'args is a list'), 'T0'];
    const bad = checkArgs(method, row, args);
    if (bad) return [refuse('VALIDATION', bad), 'T0'];
    if (row.scope && !scopes.has(row.scope)) return [refuse('SCOPE_DENIED', 'the manifest does not ask for ' + row.scope), 'T0'];
    const tier = tierOfCall(method, args, scopes) as ToolTier, max = callerMax(by);
    if (tierRank(tier) > tierRank(max)) return [refuse('SCOPE_DENIED', method + ' needs approval tier ' + tier + '; a run started by ' + by + ' stops at ' + max + ' and leaves it for the planner'), tier];
    const r = role(), writes = tierRank(tier) >= 2 || PROJECT_WRITES.has(method);
    for (const name of commandsOf(method, args)) {
      const e = entryOf(name); if (!e) continue; // the session reports an unknown command with its own exit code
      const p = policyOf(e, { role: r, readOnly: writes && readOnly() });
      if (p && p.status === 403) return [refuse('ROLE_DENIED', p.reason), tier];
      if (p && p.status === 402) return [refuse('READ_ONLY_PROJECT', p.reason), tier];
    }
    if (writes && r === 'viewer') return [refuse('VIEWER', 'a viewer cannot change the project'), tier];
    if (writes && readOnly()) return [refuse('READ_ONLY_PROJECT', 'this project is archived and read-only'), tier];
    if (!rateOk(tier)) return [refuse('RATE_LIMITED', 'more than ' + limits[tier] + ' ' + tier + ' calls a minute; wait and try again'), tier];
    return [null, tier];
  }

  // the wire forms back into host calls
  async function forward(msg: any) {
    const { method } = msg, args = msg.args || [];
    if (method === 'changes.transaction' && Array.isArray(args[1])) {
      const ops = args[1];
      return host.call({ ...msg, args: [args[0], (tx: any) => { for (const [op, ...a] of ops) { const [ns, fn] = op.split('.'); tx[ns][fn](...a); } }] });
    }
    if (method === 'storage.collection' && args.length > 1) {
      const h = await host.call({ ...msg, args: [args[0]] });
      if (!h.ok) return h;
      try { return { v: 1, id: msg.id, ok: true, data: await h.data[args[1]](...args.slice(2)) }; }
      catch (e: any) { return { v: 1, id: msg.id, ok: false, error: { code: (e && e.code) || 'INTERNAL', message: (e && e.message) || String(e) } }; }
    }
    return host.call(msg);
  }

  async function call(msg: any) {
    const [no, tier] = check(msg), method = msg && typeof msg.method === 'string' ? msg.method : '?', args = msg && Array.isArray(msg.args) ? msg.args : [];
    const row = (ok: boolean, code: string | null) => { try { audit({ at: new Date(now()).toISOString(), actor, by, method, tier, ids: idsOf(method, args), digest: digestOf(method, args), ok, code: code || null }); } catch (e) { bestEffort('extension audit row')(e); } }; // the audit never breaks a call
    if (no) { if (rateOk('T0')) row(false, no.code); return { v: 1, id: msg && msg.id, ok: false, error: no }; }
    const answer = await forward(msg);
    if (tierRank(tier) >= 1 || PROJECT_WRITES.has(method) || !answer.ok) row(answer.ok, answer.ok ? null : answer.error && answer.error.code);
    return answer;
  }
  return { call, key: m.key, actor };
}
