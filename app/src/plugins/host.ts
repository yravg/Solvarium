// PLG-002: the host side of the extension API `sol.*`. One function per row of plugins/schema.js METHODS (test:plg-schema holds the two
// lists equal), each reached through `call`, which checks the scope, the role and the project before it runs the method:
//
//   const host = createHost(app, record, { confirm, prompt, pickFile, args })
//   await host.call({ v: 1, id, method: 'activities.list', args: [{ wbs: 'Envelope' }] })
//     -> { v: 1, id, ok: true, data }  |  { v: 1, id, ok: false, error: { code, message } }   code: schema ERROR_CODES
//
// record = the installed record of plugins/localRegistry.js ({ key, version, manifest }). The bridge (PLG-020) and Dev Tools (PLG-023) call
// `call` with the messages of the frame / worker; tests call it on a stub app. Reads see copies; every write goes through api.commit or
// api.setExt (one undo step, refused for a viewer), so an extension can never touch the plan any other way. engine.js is only read.
import { confirmDialog, promptFieldsDialog } from '../util/appDialog.ts';
import { makeApi } from '../workspace/api.js';
import { engineApi } from '../engine/engineApi.js';
import { scheduleApi, validateChangeSet } from '../agent/scheduleApi.ts';
import { createSession, memFs } from '../workspace/logic/cmdSession.js';
import { registry as cmdRegistry, effectOf } from '../workspace/logic/cmdRegistry.js';
import { normalizeProps, dayOf } from '../workspace/logic/projectProps.ts';
import { extOf as fieldsOf } from '../workspace/logic/userFields.js';
import { simulate } from '../analysis/risk/mc.js';
import { pct } from '../analysis/risk/sample.ts';
import { runHealth, dcmaHealthScore } from '../agent/dcma.js';
import { evaluateProjectValue, evaluateValueDistribution, computeActivityValueImpact, optimizeValue, computeSdpmLifecycleState } from '../analysis/value/valueFunction.ts';
import { matchQuery } from '../agent/agent.ts';
import { TOOL_TIER } from '../agent/tiers.ts';
import { REPORTS_MENU, actOf } from '../workspace/logic/reportsMenu.ts';
import { downloadFile } from '../util/download.ts';
import { finishDayOf, actFinishDay, actStartDay } from '../util/finishDay.js';
import { isoAddDays } from '../util/dates.ts';
import { registerRuntime, runtimeFeatures } from '../workspace/registry.js';
import { getLocale, tr } from '../i18n/index.ts';
import { METHODS } from './schema.ts';
import { EXT_FIELDS, extChange } from './extEdits.ts';

export interface HostOptions {
  confirm?: (text: string) => Promise<boolean>;
  prompt?: (opts: any) => Promise<any>;
  pickFile?: (accept: string) => Promise<{ name: string; data: Uint8Array } | null>;
  userGesture?: () => boolean;
  args?: Record<string, any>;
}

export interface HostInstance {
  call(msg: Record<string, any>): Promise<any>;
  methods: Record<string, (...args: any[]) => any>;
  key: string;
}

export class SolError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
const fail = (code: string, message: string): never => { throw new SolError(code, message); };
const need = (c: unknown, message: string) => { if (!c) fail('VALIDATION', message); };
const isStr = (s: unknown): s is string => typeof s === 'string' && s.length > 0;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const keyOk = (k: unknown) => need(isStr(k) && !BAD_KEYS.has(k), 'a key is a string, not __proto__, constructor or prototype');
const isoRe = /^\d{4}-\d{2}-\d{2}$/;
const MAX_VALUE = 64 * 1024; // PRD 6.5: 64 KB a stored key
const DEFAULT_START = '2024-07-15';
const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
const PATCH_KEYS = ['name', 'dur', 'cal', 'wbs', 'codes', 'req'];
const EDIT_FIELDS = ['duration', 'lag_after', 'lag_before', 'add_predecessor', 'constraint', 'resource'];
const json = (v: unknown) => { let s: string | undefined; try { s = JSON.stringify(v); } catch { s = undefined; } need(s !== undefined, 'the value must be JSON'); if (s!.length > MAX_VALUE) fail('QUOTA_EXCEEDED', 'a stored value is at most 64 KB'); return JSON.parse(s!); };
const isCrit = (c: any, id: string): boolean => !!(c && c.critical && (c.critical.has ? c.critical.has(id) : c.critical[id]));

export function createHost(app: any, record: any, opts: HostOptions = {}): HostInstance {
  const api = makeApi(app), key: string = record.manifest.key, scopes = new Set<string>(record.manifest.scopes || []);
  const P = (): any => { const p = app.project; if (!p || !Array.isArray(p.activities)) fail('NOT_FOUND', 'no project is open'); return p; };
  const start = (): string => (app.state && app.state.startDate) || P().startDate || DEFAULT_START;
  const act = (id: string) => P().activities.find((a: any) => a.id === id) || fail('NOT_FOUND', 'no activity ' + id);
  const calOf = (id?: string) => { const p = P(), c = p.calendars && p.calendars[id || p.defaultCal]; return c || fail('NOT_FOUND', 'no calendar ' + (id || p.defaultCal)); };
  const dayOfIso = (iso: string): number => { need(isoRe.test(String(iso)), 'a date is YYYY-MM-DD'); return dayOf(iso, start()) ?? 0; };
  const active = () => (app.projActive ? app.projActive() : null);
  const readOnly = () => { const a = active(); return !!(a && a.project && a.project.archived_at); };
  const writeGate = () => { if (api.role() === 'viewer') fail('VIEWER', 'a viewer cannot change the project'); if (readOnly()) fail('READ_ONLY_PROJECT', 'this project is archived and read-only'); };
  const written = (r: any) => { if (r && r.ok === false) fail(api.role() === 'viewer' ? 'VIEWER' : 'VALIDATION', r.error || 'the change was refused'); return r; };
  const user = () => (app.gtUser ? app.gtUser() : 'local');
  const org = () => (app.tenantKey ? app.tenantKey() : 'local');

  const actRow = (a: any) => ({ id: a.id, name: a.name || '', dur: a.dur || 0, wbs: a.wbs || '', cal: a.cal || P().defaultCal || '', codes: [...(a.codes || [])], req: { ...(a.req || {}) },
    preds: (a.preds || []).map((p: any) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })), milestone: !(a.dur > 0) });
  const links = () => P().activities.flatMap((a: any) => (a.preds || []).map((p: any) => ({ id: p.id + '->' + a.id, from: p.id, to: a.id, type: p.type || 'FS', lag: p.lag || 0 })));
  const resRow = (r: any) => ({ id: r.id, name: r.name || r.id, cap: r.cap || 0, rate: r.rate || 0, activities: P().activities.filter((a: any) => a.req && a.req[r.id]).map((a: any) => a.id) });
  const calRow = (c: any, withDays: boolean) => {
    const ex: number[] = c.exceptions || [];
    return { id: c.id, name: c.name || c.id, week: [...(c.week || [])], exceptions: withDays ? ex.map((d) => isoAddDays(start(), d)) : ex.length };
  };
  const codes = () => { const m = new Map<string, string[]>(); for (const a of P().activities) for (const c of a.codes || []) { if (!m.has(c)) m.set(c, []); m.get(c)!.push(a.id); } return m; };
  const cpmRows = (c: any) => {
    need(c && c.ok !== false, 'the CPM did not solve' + (c && c.error ? ': ' + c.error : ''));
    const s = start(), d = (n: number | null | undefined) => (n == null ? '' : isoAddDays(s, n));
    return { ok: true, finish: c.makespan, finishDate: d(finishDayOf(c.makespan)), unit: api.unit(), profile: app.calcProfile ? app.calcProfile() : 'day',
      activities: P().activities.map((a: any) => ({ id: a.id, es: c.ES[a.id], ef: c.EF[a.id], ls: c.LS[a.id], lf: c.LF[a.id], tf: c.TF[a.id], critical: isCrit(c, a.id),
        start: d(actStartDay(a, c.ES[a.id])), finish: d(actFinishDay(a, c.EF[a.id])) })) };
  };
  const viewCpm = () => api.cpm() || fail('NOT_FOUND', 'the CPM is not ready');
  const E = () => api.engine() || fail('INTERNAL', 'the engine is not loaded');
  const sched = () => (app.schedule ? app.schedule() : scheduleApi(app));

  // storage: one JSON object per tier and extension (device / user / org in localStorage through api.prefs, project in project.ext)
  const prefsOf = (tier: string) => api.prefs('x:' + key + (tier === 'user' ? ':u:' + user() : tier === 'org' ? ':o:' + org() : ''));
  const EXT = 'x:' + key;
  const store = (tier: string) => (tier === 'project'
    ? { all: () => ({ ...(api.ext(EXT) || {}) }), save: (o: Record<string, any>, label: string) => { writeGate(); written(api.setExt(EXT, o, record.manifest.name + ': ' + label)); } }
    : { all: () => ({ ...(prefsOf(tier).get('data', {}) || {}) }), save: (o: Record<string, any>) => prefsOf(tier).set('data', o) });
  const storage = (tier: string) => ({
    get: (k: string) => { keyOk(k); const o = store(tier).all(); return Object.hasOwn(o, k) ? o[k] : null; },
    set: (k: string, v: unknown) => { keyOk(k); const s = store(tier), o = s.all(); o[k] = json(v); s.save(o, 'set ' + k); return true; },
    remove: (k: string) => { keyOk(k); const s = store(tier), o = s.all(); if (!Object.hasOwn(o, k)) return false; delete o[k]; s.save(o, 'remove ' + k); return true; },
    keys: () => Object.keys(store(tier).all()).sort(),
  });
  // shortcut: a collection is one localStorage value on this device (64 KB with the value cap); move it to IndexedDB when an extension needs more
  const collection = (name: string) => {
    need(/^[a-z0-9_-]{1,40}$/.test(String(name)), 'a collection name is 1-40 of a-z 0-9 _ -');
    const pf = prefsOf('device'), K = 'col.' + name, load = () => pf.get(K, null) || { seq: 0, docs: {} as Record<string, any> }, save = (c: any) => { json(c); pf.set(K, c); };
    const wrap = <T extends (...args: any[]) => any>(fn: T) => async (...x: Parameters<T>) => fn(...x);
    return {
      insert: wrap((doc: any) => { need(doc && typeof doc === 'object' && !Array.isArray(doc), 'a record is an object'); const c = load(), id = 'd' + (++c.seq); c.docs[id] = { ...json(doc), id }; save(c); return { id }; }),
      get: wrap((id: string) => { const d = load().docs; return Object.hasOwn(d, id) ? d[id] : null; }),
      update: wrap((id: string, patch: any) => { need(patch && typeof patch === 'object', 'a patch is an object'); const c = load(); if (!Object.hasOwn(c.docs, id)) return false; c.docs[id] = { ...c.docs[id], ...json(patch), id }; save(c); return true; }),
      remove: wrap((id: string) => { const c = load(); if (!Object.hasOwn(c.docs, id)) return false; delete c.docs[id]; save(c); return true; }),
      find: wrap((where: Record<string, any> = {}) => Object.values<any>(load().docs).filter((d) => Object.entries(where || {}).every(([k, v]) => d[k] === v))),
    };
  };

  // changes.transaction: the tx edits a copy; the callback's end commits it once
  // every tx call goes through get(), which refuses once the callback has ended: a kept tx can never touch the committed (live) project
  const makeTx = (copy: any, isOpen: () => boolean) => {
    const byId = new Map<string, any>(copy.activities.map((a: any) => [a.id, a]));
    const get = (id: string) => { need(isOpen(), 'the transaction has ended'); return byId.get(id) || fail('NOT_FOUND', 'no activity ' + id); };
    return {
      fields: { set(id: string, code: string, value: unknown) {
        get(id); const f49 = fieldsOf(copy);
        need(f49.fields.some((f: any) => f.code === code), 'no user field ' + code + ' (define it in User fields first)');
        copy.ext = { ...(copy.ext || {}), F49: { ...f49, values: { ...f49.values, [id]: { ...(f49.values[id] || {}), [code]: json(value) } } } };
      } },
      activities: { update(id: string, patch: Record<string, any>) {
        const a = get(id);
        need(patch && typeof patch === 'object' && Object.keys(patch).every((k) => PATCH_KEYS.includes(k)), 'a patch changes only ' + PATCH_KEYS.join(', '));
        if ('dur' in patch) need(Number.isInteger(patch.dur) && patch.dur >= 0, 'dur is a whole number of working days, 0 or more');
        if ('name' in patch || 'wbs' in patch) need(['name', 'wbs'].every((k) => !(k in patch) || typeof patch[k] === 'string'), 'name and wbs are text');
        if ('cal' in patch) need(copy.calendars && copy.calendars[patch.cal], 'no calendar ' + patch.cal);
        if ('codes' in patch) need(Array.isArray(patch.codes) && patch.codes.every((c: unknown) => typeof c === 'string'), 'codes is a list of text');
        if ('req' in patch) need(patch.req && typeof patch.req === 'object' && Object.entries(patch.req).every(([r, u]) => (copy.resources || []).some((x: any) => x.id === r) && Number.isFinite(u) && (u as number) >= 0), 'req maps known resources to units, 0 or more');
        Object.assign(a, structuredClone(patch));
      } },
      links: {
        add({ from, to, type = 'FS', lag = 0 }: { from?: string; to?: string; type?: string; lag?: number } = {}) {
          get(from!); const a = get(to!);
          need(from !== to, 'a link joins two activities'); need(LINK_TYPES.includes(type), 'type is FS, SS, FF or SF'); need(Number.isInteger(lag), 'lag is a whole number of working days');
          if ((a.preds || []).some((p: any) => p.id === from)) fail('CONFLICT', 'the link ' + from + '->' + to + ' exists');
          a.preds = [...(a.preds || []), { id: from, type, lag }];
        },
        remove(id: string) {
          const [from, to] = String(id).split('->'), a = get(to);
          if (!(a.preds || []).some((p: any) => p.id === from)) fail('NOT_FOUND', 'no link ' + id);
          a.preds = a.preds.filter((p: any) => p.id !== from);
        },
      },
    };
  };

  const session = (dryRun: boolean) => createSession({ E: E(), project: P(), startDate: start(), fs: memFs(), user: 'x:' + key, role: api.role(), dryRun });
  const exitOf = (entries: any[]): number => (entries.some((e) => e.status === 'error' || e.status === 'refused') ? 2 : entries.some((e) => e.status !== 'ok') ? 1 : 0);
  const cmdDone = (sess: any, before: any, exit: number, log: any, dryRun: boolean, label: string) => {
    const write = !dryRun && scopes.has('schedule:write'), after = sess.project();
    let committed = false;
    if (write && exit < 2 && after && JSON.stringify(after.activities) !== JSON.stringify(before.activities)) { writeGate(); written(api.commit(after, record.manifest.name + ': ' + label)); committed = true; }
    return { exit, log, committed, dryRun: !write };
  };
  const openOwn = (id: string, props?: any, mode?: string) => {
    need(isStr(id), 'a window id');
    const fid = /^[FU]\d+$/.test(id) ? id : 'x:' + key + ':' + id;
    const r = api.open(fid, props && typeof props === 'object' ? json(props) : undefined, mode);
    if (!r || !r.ok) fail('NOT_FOUND', (r && r.error) || 'no window ' + id);
    return true;
  };
  const reportItems = (): Array<[any, string]> => REPORTS_MENU.flatMap((it: any) => (it.kind === 'submenu' ? it.children.map((c: any) => [c, it.id] as [any, string]) : [[it, ''] as [any, string]])).filter(([it]) => it.status === 'open');

  const runSolveAuto = (o: Record<string, any> = {}) => {
    const eng = (o && o.engine) || 'auto';
    need(['auto', 'rcpsp-dbga', 'rcpsp-rl', 'jsp-tabu', 'airl'].includes(eng), 'engine is auto, rcpsp-dbga, rcpsp-rl, jsp-tabu or airl');
    const p = sched().read();
    const r: any = engineApi.solveAuto(p, { engine: eng, schedules: o && o.schedules, seed: o && o.seed });
    need(r && r.ok !== false, (r && r.error) || 'auto solve failed');
    return {
      ok: true, engine: r.engine, reason: r.reason, verified: !!r.verified, zeroDemand: !!r.zeroDemand,
      finish: r.makespan, lowerBound: r.lowerBound, cpm: r.cpm, provenOptimal: !!r.provenOptimal,
      schedules: r.schedules, schedulesToBest: r.schedulesToBest, features: r.features,
      order: Array.isArray(r.order) ? [...r.order] : p.activities.map((a: any) => a.id),
      activities: p.activities.map((a: any) => ({ id: a.id, start: r.start[a.id], finish: r.finish[a.id] })),
    };
  };

  const IMPL: Record<string, (...args: any[]) => any> = {
    'context.get': () => { const p = app.project; return { app: 'solvarium', extension: { key, version: record.manifest.version }, project: p && scopes.has('project:read') ? { key: p.key || '', name: p.name || '' } : null,
      view: (app.state && app.state.tab) || '', selection: scopes.has('project:read') ? api.selection() : [], role: api.role(), profile: app.calcProfile ? app.calcProfile() : 'day', locale: getLocale(), unit: api.unit(), args: opts.args || {} }; },
    'project.current': () => { const p = P(), a = active(); return { key: p.key || '', name: p.name || '', startDate: start(), dataDate: (a && a.cutoff && a.cutoff.cutoff_date) || start(),
      activities: p.activities.length, resources: (p.resources || []).length, unit: api.unit(), version: (a && a.cutoff && a.cutoff.label) || null }; },
    'project.versions': () => { const a = active(); if (!a) return []; return [...a.project.cutoffs].sort((x: any, y: any) => String(x.cutoff_date).localeCompare(String(y.cutoff_date)))
      .map((c: any) => ({ id: String(c.id), label: c.label || '', cutoffDate: c.cutoff_date || '', current: c.id === a.cutoff.id })); },
    'project.properties': () => normalizeProps(api.ext('F23')),

    'activities.list': (q: Record<string, any> = {}) => {
      need(q && typeof q === 'object', 'a query is an object');
      const c = q.critical != null ? viewCpm() : null, text = q.text ? String(q.text).toLowerCase() : '', ids = q.ids ? new Set(q.ids) : null;
      return P().activities.filter((a: any) => (!ids || ids.has(a.id)) && (!q.wbs || a.wbs === q.wbs) && (!text || (a.id + ' ' + (a.name || '')).toLowerCase().includes(text)) && (c == null || isCrit(c, a.id) === !!q.critical)).map(actRow);
    },
    'activities.get': (id: string) => actRow(act(id)),
    'links.list': (q: Record<string, any> = {}) => links().filter((l: any) => !q || !q.activity || l.from === q.activity || l.to === q.activity),
    'links.get': (id: string) => links().find((l: any) => l.id === id) || fail('NOT_FOUND', 'no link ' + id),
    'resources.list': () => (P().resources || []).map(resRow),
    'resources.get': (id: string) => resRow((P().resources || []).find((r: any) => r.id === id) || fail('NOT_FOUND', 'no resource ' + id)),
    'calendars.list': () => Object.values(P().calendars || {}).map((c) => calRow(c, false)),
    'calendars.get': (id: string) => calRow(calOf(id), true),
    'codes.list': () => [...codes()].map(([code, activities]) => ({ code, activities })),
    'codes.get': (code: string) => { const ids = codes().get(code); return ids ? { code, activities: ids } : fail('NOT_FOUND', 'no code ' + code); },
    'fields.list': () => fieldsOf(P()).fields.map((f: any) => ({ code: f.code, name: f.name || f.code, type: f.type || 'text' })),
    'fields.get': (code: string) => { const e = fieldsOf(P()), f = e.fields.find((x: any) => x.code === code) || fail('NOT_FOUND', 'no user field ' + code);
      return { code: f.code, name: f.name || f.code, type: f.type || 'text', values: Object.fromEntries(Object.entries<any>(e.values).filter(([, v]) => v && v[code] != null).map(([id, v]) => [id, v[code]])) }; },

    'cpm.current': () => cpmRows(viewCpm()),
    'cpm.floats': (ids?: string[]) => { const c = viewCpm(), want = ids ? new Set(ids) : null; return P().activities.filter((a: any) => !want || want.has(a.id)).map((a: any) => ({ id: a.id, tf: c.TF[a.id], critical: isCrit(c, a.id) })); },
    'cpm.critical': () => { const c = viewCpm(); return P().activities.filter((a: any) => isCrit(c, a.id)).map((a: any) => a.id); },

    'changes.propose': (cs: any) => {
      const e = validateChangeSet(cs); need(!e, e || 'invalid change set');
      const id = 'x' + Date.now().toString(36), edits: any[] = json(cs.edits);
      let ext: any = null;
      if (edits.some((x) => x && EXT_FIELDS.includes(x.field))) { // PLG-002: new activities or progress, checked whole on a copy (plugins/extEdits.js)
        ext = extChange(P(), { ...cs, edits }, { dayOf: (iso) => dayOf(iso, start()), solve: (p) => E().solveCPM(p) });
        need(ext.ok, ext.error);
      } else for (const x of edits) { need(x && EDIT_FIELDS.includes(x.field), 'an edit field is one of ' + [...EDIT_FIELDS, ...EXT_FIELDS].join(', ')); act(x.activityId); }
      const prop = sched().propose({ id, status: 'pending', summary: cs.label, kind: 'extension', edits, chips: [], matches: [], editCount: ext ? ext.rows.length : edits.length, by: key,
        ...(ext ? { structural: ext.structural, rows: ext.rows } : {}) });
      if (app.agentReply) app.agentReply({ role: 'agent', text: record.manifest.name + ': ' + cs.label, proposal: prop, mode: 'extension:' + key });
      return { proposed: true, id, impact: (prop && prop.impact) || null };
    },
    'changes.transaction': async (label: string, fn: (tx: any) => Promise<void> | void) => {
      need(isStr(label), 'a transaction needs a label'); need(typeof fn === 'function', 'a transaction needs a callback');
      writeGate();
      const p = P(), copy = { ...p, activities: structuredClone(p.activities), ext: { ...(p.ext || {}) } };
      let open = true;
      try { await fn(makeTx(copy, () => open)); } finally { open = false; } // a throw here leaves the plan as it was
      const r = written(api.commit(copy, record.manifest.name + ': ' + label));
      return { ok: true, ...(r && r.error ? { error: r.error } : {}) };
    },

    'engine.recalc': () => cpmRows(sched().cpm(sched().read())),
    'engine.level': (o: Record<string, any> = {}) => {
      const rule = (o && o.rule) || 'LST'; need(['LST', 'LFT', 'SLK', 'ES', 'MTS'].includes(rule), 'rule is LST, LFT, SLK, ES or MTS');
      const S = sched(), p = S.read(), r = S.level(S.order(p, rule), p);
      need(r && r.ok !== false, 'levelling failed');
      return { ok: true, finish: r.makespan, rule, activities: p.activities.map((a: any) => ({ id: a.id, start: r.S[a.id], finish: r.F[a.id] })) };
    },
    'engine.solve': (o: Record<string, any> = {}) => runSolveAuto(o),
    'engine.solveAuto': (o: Record<string, any> = {}) => runSolveAuto(o),
    'engine.drag': (ids?: string[]) => { const t = sched().drag('cpm'), want = ids ? new Set(ids) : null; return ((t && t.rows) || []).filter((r: any) => !want || want.has(r.id)).map((r: any) => ({ id: r.id, name: r.name || '', drag: r.drag })); },
    'engine.risk': (o: Record<string, any> = {}) => {
      const n = Math.min(5000, Math.max(50, Math.round(+(o && o.iterations) || 500))), seed = Number.isInteger(o && o.seed) ? o.seed : 1;
      const p = sched().read(), c = E().solveCPM(p); need(c.ok, 'the CPM did not solve');
      // the same three-point rule as the script command PROJCALCRISKMC (workspace/logic/cmdSession.js), so both give the same numbers
      const inputs = Object.fromEntries(p.activities.filter((a: any) => a.dur > 0 && a.status !== 'Complete').map((a: any) => [a.id, { o: Math.max(1, Math.round(a.dur * 0.9)), ml: a.dur, p: Math.round(a.dur * 1.3) + (a.dur >= 2 ? 0 : 1), dist: 'tri' }]));
      const m = simulate(p, { iterations: n, seed, inputs }); need(m.ok, 'Monte Carlo failed: ' + (m.error || ''));
      const sorted = Array.from<number>(m.finish[0]).sort((x, y) => x - y), cal = calOf(), wd = (d: number) => E().wdBetween(cal, 0, Math.ceil(d));
      return { iterations: n, seed, p50: wd(pct(sorted, 0.5)), p80: wd(pct(sorted, 0.8)), p90: wd(pct(sorted, 0.9)), deterministic: c.makespanWd };
    },
    'engine.dcma': () => { const p = P(), rows = runHealth(p, viewCpm()); return { score: dcmaHealthScore(rows), checks: rows.map((r: any) => ({ id: r.id, name: r.title, pass: r.status === 'pass', value: r.metric ?? null, ids: [...(r.ids || [])] })) }; },
    'value.evaluate': (o: Record<string, any> = {}) => {
      const p = sched().read(), c = viewCpm(), f222 = (p.ext && p.ext.F222) || {};
      const spec = { ...f222, ...(o && o.projection ? { projection: o.projection } : {}), ...(o && o.valuePerDay != null ? { valuePerDay: +o.valuePerDay } : {}) };
      const dist = evaluateValueDistribution(p, c, spec, { iterations: (o && o.iterations) || 120, seed: (o && o.seed) ?? 20261218 });
      const ev = evaluateProjectValue(p, c, { ...spec, baselineFinishWd: dist.baselineWd, targetFinishWd: dist.targetWd });
      return { projection: ev.projection, finishWd: ev.finishWd, value: ev.value, projections: ev.projections, distribution: { expectedV: dist.expectedV, pTarget: dist.pTarget, bufferConsumedPct: dist.bufferConsumedPct, bufferZone: dist.bufferZone } };
    },
    'value.pdrag': (o: Record<string, any> = {}) => {
      const p = sched().read(), c = viewCpm(), f222 = (p.ext && p.ext.F222) || {};
      const spec = { ...f222, ...(o && o.valuePerDay != null ? { valuePerDay: +o.valuePerDay } : {}) };
      const imp = computeActivityValueImpact(p, c, spec), hpd = Number(p.hoursPerDay) || 8;
      const rows = imp.rows.filter((r: any) => !(o && o.criticalOnly) || r.isValueCritical).map((r: any) => ({ ...r, bufferHours: Math.round(r.bufferShareWd * hpd * 100) / 100 }));
      return { valuePerDay: imp.valuePerDay, totalPDragWd: imp.totalPDragWd, totalDeltaV: imp.totalDeltaV, rows };
    },
    'value.whatifRank': (o: Record<string, any> = {}) => {
      const p = sched().read(), c = viewCpm(), f222 = (p.ext && p.ext.F222) || {};
      const spec = { ...f222, ...(o && o.seed != null ? { seed: +o.seed } : {}) };
      const opt = optimizeValue(p, spec, { basePlan: c, schedules: (o && o.schedules) || 48 });
      return { dryRun: !(o && o.dryRun === false), proposeOnly: true, bestId: opt.best.id, branches: opt.branches.map((b: any, i: number) => ({ rank: i + 1, id: b.id, label: b.label, finishWd: b.finishWd, jointValue: b.eval.projections.joint.value, deltaV: b.diff.deltaV, bars: b.diff.bars, drivers: b.drivers })) };
    },
    'sdpm.feverStatus': (o: Record<string, any> = {}) => {
      const p = sched().read(), c = viewCpm(), f222 = (p.ext && p.ext.F222) || {};
      const spec = { ...f222, ...(o && o.targetConfidence != null ? { targetConfidence: +o.targetConfidence } : {}) };
      const life = computeSdpmLifecycleState(p, c, spec, { iterations: (o && o.iterations) || 120, seed: (o && o.seed) ?? 20261218 });
      return { feverZone: life.dist.bufferZone, scopePct: life.evalNow.scopePct, bufferConsumedPct: life.dist.bufferConsumedPct, finishSuccessProb: life.dist.pTarget, expectedValue: life.dist.expectedV, feverPoints: life.feverPoints, milestones: life.milestones };
    },

    'cmd.run': (name: string, args: any[] = [], o: Record<string, any> = {}) => {
      need(isStr(name), 'a command name'); need(Array.isArray(args), 'args is a list');
      const dry = !(o && o.dryRun === false), sess = session(dry), before = P(), e = sess.command(String(name).toUpperCase(), args.map(String));
      return cmdDone(sess, before, exitOf([e]), [e], dry, name);
    },
    'cmd.script': (text: string, o: Record<string, any> = {}) => {
      need(typeof text === 'string', 'a script is text');
      const dry = !(o && o.dryRun === false), sess = session(dry), before = P(), r = sess.run(text, { file: key });
      return cmdDone(sess, before, r.exit, r.log, dry, 'script');
    },
    'cmd.list': (prefix = '') => cmdRegistry().filter((e: any) => e.name.startsWith(String(prefix).toUpperCase()))
      .map((e: any) => ({ name: e.name, group: e.group, minRole: e.minRole, effect: e.effect || effectOf(e.name), status: e.status, signature: e.signature || '' })),

    'selection.get': () => api.selection(),
    'selection.set': (ids: string[]) => { need(Array.isArray(ids), 'ids is a list'); const have = new Set(P().activities.map((a: any) => a.id)), keep = ids.filter((i) => have.has(i)); api.select(keep); return keep; },

    'dates.addWorkdays': (date: string, n: number, cal?: string) => {
      need(Number.isInteger(n) && n >= 0, 'n is a whole number, 0 or more'); const d = dayOfIso(date); if (n === 0) return date;
      const c = calOf(cal), i = c.firstIdxAtOrAfter[Math.max(0, Math.min(d + 1, c.horizon + 1))] + n - 1;
      need(i < c.workList.length, 'the date is past the calendar horizon');
      return isoAddDays(start(), c.workList[i]);
    },
    'dates.workingTime': (from: string, to: string, cal?: string) => sched().wdBetween(calOf(cal), dayOfIso(from), dayOfIso(to)),
    'dates.format': (date: string, unit = 'date') => {
      const d = dayOfIso(date);
      if (unit === 'date') return date;
      if (unit === 'day') return String(d);
      need(unit === 'wd', 'unit is date, day or wd');
      return String(E().wdBetween(calOf(), 0, d));
    },

    'views.gantt.layouts': () => (app.gtLayouts ? app.gtLayouts() : []).map((l: any) => ({ id: l.id, name: l.name || l.id, scope: l.scope || 'builtin', builtin: !l.scope })),
    'views.gantt.apply': (id: string) => { if (!(app.gtLayouts ? app.gtLayouts() : []).some((l: any) => l.id === id)) fail('NOT_FOUND', 'no layout ' + id); app.gtApplyLayout(id); return true; },
    'views.filters.apply': (f: any) => {
      if (f == null) { api.select([]); return 0; }
      need(typeof f === 'object', 'a filter is an object or null');
      const ids = f.ids ? new Set(f.ids) : null, text = f.text ? String(f.text).toLowerCase() : '';
      const hit = P().activities.filter((a: any) => (!ids || ids.has(a.id)) && (!text || (a.id + ' ' + (a.name || '')).toLowerCase().includes(text))).map((a: any) => a.id);
      api.select(hit); return hit.length;
    },

    'reports.list': () => reportItems().map(([it, group]) => ({ id: it.id, name: tr(it.labelKey), group })),
    'reports.run': async (id: string) => {
      const hit = reportItems().find(([it]) => it.id === id) || fail('NOT_FOUND', 'no report ' + id);
      const { runAct } = await import('../workspace/shell/barActions.ts');
      runAct(app, actOf(hit[0])); return true;
    },
    'reports.addLayout': (def: any) => {
      need(def && isStr(def.id) && isStr(def.name) && Array.isArray(def.columns) && def.columns.every((c: unknown) => typeof c === 'string'), 'a layout is { id, name, columns: [text] }');
      writeGate();
      const cur = api.ext('PLG') || {}, row = { ...json(def), ext: key }, list = (cur.reportLayouts || []).filter((l: any) => !(l.id === def.id && l.ext === key));
      written(api.setExt('PLG', { ...cur, reportLayouts: [...list, row] }, record.manifest.name + ': report layout ' + def.name));
      return { id: def.id, name: def.name, group: 'extension' };
    },

    'files.download': (f: any) => {
      need(f && isStr(f.name) && !/[\\/:*?"<>|]/.test(f.name) && f.name.length <= 120, 'a file name without a path');
      need(typeof f.data === 'string' || f.data instanceof Uint8Array, 'data is text or bytes');
      need(!!(opts.userGesture && opts.userGesture()), 'a file is saved only right after a click in the extension window'); // the bridge (PLG-020) passes userGesture
      downloadFile(f.name, f.data, f.mime || 'application/octet-stream', { audit: { by: 'x:' + key } }); return true;
    },
    'files.pick': (o: Record<string, any> = {}) => (opts.pickFile || pickFile)(o && typeof o.accept === 'string' ? o.accept : ''),

    ...Object.fromEntries(['device', 'user', 'org', 'project'].flatMap((tier) => Object.entries(storage(tier)).map(([k, fn]) => ['storage.' + tier + '.' + k, fn]))),
    'storage.collection': collection,

    'ui.toast': (text: string) => { need(typeof text === 'string', 'a toast is text'); api.toast(record.manifest.name + ': ' + text.slice(0, 200)); return true; },
    'ui.confirm': async (text: string) => { need(typeof text === 'string', 'a question is text'); return !!(await (opts.confirm || ((t: string) => confirmDialog({ title: record.manifest.name, message: t, tone: 'primary', testid: 'plg-confirm' })))(opts.confirm ? record.manifest.name + ': ' + text : text)); },
    'ui.prompt': async (o: any) => {
      need(o && isStr(o.title) && Array.isArray(o.fields) && o.fields.length > 0 && o.fields.every((f: any) => f && isStr(f.key) && isStr(f.label)), 'a prompt is { title, fields: [{ key, label }] }');
      if (opts.prompt) return opts.prompt(o);
      return promptFieldsDialog({ title: o.title, fields: o.fields, testid: 'plg-prompt' });
    },
    'ui.openWindow': (id: string, props?: any) => openOwn(id, props),
    'ui.openPanel': (id: string, props?: any) => openOwn(id, props, 'dock-right'),
    'ui.navigate': (tab: string) => { need(/^[a-z][a-z0-9_-]{0,30}$/.test(String(tab)), 'a tab name'); api.goTab(tab); return true; },
    'ui.badge': (text: string | null) => {
      need(text == null || (typeof text === 'string' && text.length <= 8), 'a badge is at most 8 characters, or null');
      for (const d of runtimeFeatures()) if (d.ext && d.ext.key === key) registerRuntime({ ...d, badge: text || null });
      return true;
    },

    'agent.ask': async (text: string) => {
      need(isStr(text), 'a question is text');
      const q = matchQuery(P(), text);
      if (!q || !app.agentAnswerQuery) return { text: '' };
      const a = await app.agentAnswerQuery(q);
      return { text: (a && a.text) || '' };
    },
    'agent.tools': () => Object.entries(TOOL_TIER).map(([name, tier]) => ({ name, tier })),

    'community.compose': (post: any) => {
      need(post && isStr(post.channel) && isStr(post.title) && typeof post.body === 'string', 'a post is { channel, title, body }');
      if (!app.wsFeature || !app.wsFeature('F176')) fail('NOT_FOUND', 'the Community composer is not available');
      return openOwn('F176', { draft: { ...json(post), from: key } });
    },
  };

  async function call(msg: any) {
    const id = msg && msg.id, method = msg && msg.method, row = METHODS[method];
    const answer = (ok: boolean, x: any) => (ok ? { v: 1, id, ok: true, data: x } : { v: 1, id, ok: false, error: { code: x.code, message: x.message } });
    try {
      if (!msg || msg.v !== 1) fail('VALIDATION', 'a message is { v: 1, id, method, args }');
      if (!row || !IMPL[method]) fail('NOT_FOUND', 'no method ' + method);
      if (row.scope && !scopes.has(row.scope)) fail('SCOPE_DENIED', 'the manifest does not ask for ' + row.scope);
      const args = Array.isArray(msg.args) ? msg.args : [];
      return answer(true, await IMPL[method](...args));
    } catch (e: any) {
      return answer(false, e instanceof SolError ? e : { code: 'INTERNAL', message: (e && e.message) || String(e) });
    }
  }
  return { call, methods: IMPL, key };
}

/** The browser's file picker: one file as bytes, null on cancel. */
function pickFile(accept: string): Promise<{ name: string; data: Uint8Array } | null> {
  return new Promise((resolve) => {
    const el = document.createElement('input');
    el.type = 'file'; if (accept) el.accept = accept;
    el.addEventListener('change', async () => { const f = el.files && el.files[0]; resolve(f ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null); });
    el.addEventListener('cancel', () => resolve(null));
    el.click();
  });
}
