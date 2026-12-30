// PLG-010: data-pack installers (PRD 6.2). Every asset kind of a manifest (`assets: { kind: [file] }`, manifest.js ASSET_KINDS) writes into a
// store Solvarium already has, each item tagged with the extension key (`ext`), and the install leaves a receipt (which ids it added, and the
// exact value each store slot had before). Uninstall removes exactly those ids; a slot that then equals its value from before the install gets
// that value back byte for byte (or is deleted when the install created it). Pure: no DOM; the storage and the project are handed in.
//
//   readAssets(record)                         -> { items: { kind: [item] }, errors: [text] }   every file parsed and checked, nothing written
//   assetCounts(record)                        -> { kind: n }  (the "Adds" line of the install dialog)
//   installLocal(storage, record, ctx)         -> { added: { kind: [id] }, skipped: [text] }   browser stores; ctx = { user, project, now }
//   uninstallLocal(storage, key)               -> boolean  (false: nothing of this extension was there)
//   installProject(project, record, ctx)       -> { project, added, skipped } | null (no project kind, or already in this project)   ctx = { E, startDate, now }
//   uninstallProject(project, key)             -> { project, kept: [text] } | null  (null: this project holds nothing of the extension)
//   hasProjectAssets(record) / projectReceipt(project, key)
//
// Stores (the existing ones; a kind with no screen yet keeps its rows on project.ext.PLG until one reads them):
//   templates  airl.templates.v1 (workspace/logic/templateLib.js own templates)       layouts  schedmate.gantt.layouts.v1 (analysis/gantt/layouts.js)
//   checks     schedmate.schemes (analysis/quality/schemeStore.js sets; `attach: true` attaches it to the open project)
//   wiki       airl.wiki.v1 pages (workspace/logic/wiki.js)                           calendars  project.calendars (engine calendars, makeCalendar)
//   fields     project.ext.F49.fields (user fields)   codes  project.ext.F49.fields as enum fields (a code structure = a user field with values)
//   wbs        project.ext.F21.empty (WBS paths)      reports  project.ext.PLG.reportLayouts   scripts  project.ext.F71.scripts (F71 project scripts)
//   jobs, risks, rates, workbooks, tour  project.ext.PLG.<kind>
//   dashboards solvarium.dash.templates.v1 (dashboard/addins.js gallery; DSH-040): template files, each through importTemplateFile; the badge
//              is By your company for the organisation's own store install (record.origin.company), else By Community
import { readTemplate } from '../workspace/logic/templateLib.ts';
import { importTemplateFile } from '../dashboard/templates.ts';
import { TEMPLATES_KEY as DASH_KEY, MAX_GALLERY, sourceOf } from '../dashboard/addins.ts';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { importScheme } from '../analysis/quality/metrics.ts';
import { checkField, TYPES } from '../workspace/logic/userFields.js';
import { newWiki } from '../workspace/logic/wiki.ts';
import { ASSET_KINDS } from './manifest.ts';
import { STORAGE_KEYS } from '../ids.ts';

export interface ReadAssetsResult {
  items: Record<string, any[]>;
  errors: string[];
}

export interface InstallLocalResult {
  added: Record<string, string[]>;
  skipped: string[];
}

export interface InstallProjectResult {
  project: Record<string, any>;
  added: Record<string, string[]>;
  skipped: string[];
}

const dec = (b: Uint8Array | string): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const txt = (v: unknown, n = 200): string => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isoRe = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const DAY = 86400000;
const dayIdx = (iso: string, start: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / DAY);
export const receiptKey = (key: string): string => 'airl.x.' + key + '.assets';
export const extReceipt = (key: string): string => 'x:' + key + ':assets';

// ---------------------------------------------------------------- one item per kind: check it, give its id, build what the store keeps
const need = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const plainId = (v: unknown, what: string): string => { need(typeof v === 'string' && ID_RE.test(v), what + ': id is 1-40 letters, digits, _ . -'); return v as string; };
const MAKE: Record<string, (raw: any, key: string) => any> = {
  templates: (raw) => { const r = readTemplate(JSON.stringify(raw)); need(!r.error, r.error || 'invalid template'); return r.template; },
  layouts: (raw, key) => { need(isObj(raw) && txt(raw.name) && isObj(raw.settings), 'a layout is { id, name, settings }'); return { id: 'x:' + key + ':' + plainId(raw.id, 'layout'), name: txt(raw.name, 80), settings: normalizeSettings(raw.settings) }; },
  checks: (raw, key) => { need(isObj(raw) && txt(raw.name), 'a check set is a scheme file with a name'); const s = importScheme(JSON.stringify(raw)); return { id: 'x:' + key + ':' + plainId(raw.id, 'check set'), name: txt(raw.name, 80), ...s, ...(raw.attach ? { attach: true } : {}) }; },
  wiki: (raw, key) => { need(isObj(raw) && txt(raw.title) && typeof raw.body === 'string', 'a wiki page is { id, title, body }'); return { id: 'x:' + key + ':' + plainId(raw.id, 'wiki page'), space: raw.space === 'personal' ? 'personal' : 'workspace', title: txt(raw.title, 120), kind: raw.kind === 'instructions' ? 'instructions' : 'page', body: raw.body.slice(0, 20000) }; },
  calendars: (raw) => {
    need(isObj(raw) && txt(raw.name), 'a calendar is { id, name, week, holidays }');
    need(Array.isArray(raw.week) && raw.week.length === 7 && raw.week.every((d: unknown) => d === 0 || d === 1), 'week is seven 0 / 1 values, Monday first');
    for (const k of ['holidays', 'workdays']) need(raw[k] == null || (Array.isArray(raw[k]) && raw[k].every((d: string) => isoRe.test(d))), k + ' is a list of YYYY-MM-DD dates');
    const ro = raw.rotation;
    need(ro == null || (isObj(ro) && Number.isInteger(ro.on) && ro.on > 0 && Number.isInteger(ro.off) && ro.off > 0 && isoRe.test(ro.from || '')), 'rotation is { on, off, from: YYYY-MM-DD }');
    return { id: plainId(raw.id, 'calendar'), name: txt(raw.name, 80), week: raw.week.slice(), holidays: raw.holidays || [], workdays: raw.workdays || [], ...(ro ? { rotation: { on: ro.on, off: ro.off, from: ro.from } } : {}) };
  },
  fields: (raw) => {
    need(isObj(raw) && TYPES.includes(raw.type), 'a field is { code, name, type } with a type of ' + TYPES.join(', '));
    const f = { code: raw.code, name: txt(raw.name, 80) || raw.code, type: raw.type, ...(Array.isArray(raw.options) ? { options: raw.options.slice(0, 200).map((o: any) => ({ value: txt(String(o.value ?? ''), 80), label: txt(String(o.label ?? o.value ?? ''), 80), ...(o.color ? { color: txt(o.color, 9) } : {}) })) } : {}), ...(raw.sumToPhase ? { sumToPhase: raw.sumToPhase } : {}) };
    const e = checkField(f, []); need(!e.length, e.map((x: any) => x.msg).join('; ')); return f;
  },
  codes: (raw, key) => {
    need(isObj(raw) && Array.isArray(raw.values) && raw.values.length, 'a code structure is { code, name, values: [{ value, label }] }');
    return MAKE.fields({ code: raw.code, name: raw.name, type: 'enum', options: raw.values }, key);
  },
  wbs: (raw) => { need(typeof raw === 'string' && raw.trim() && raw.length <= 200, 'a WBS entry is a path like "Phase / Sub-phase"'); return raw.split('/').map((s: string) => s.trim()).filter(Boolean).join(' / '); },
  reports: (raw) => { need(isObj(raw) && txt(raw.name) && Array.isArray(raw.columns) && raw.columns.every((c: unknown) => typeof c === 'string'), 'a report layout is { id, name, columns }'); return { id: plainId(raw.id, 'report layout'), name: txt(raw.name, 80), columns: raw.columns.slice(0, 60) }; },
  dashboards: (raw, key) => { need(isObj(raw), 'a dashboard template is a template file'); const r: any = importTemplateFile(JSON.stringify(raw)); need(r.ok, r.error || 'invalid dashboard template'); return { ...r.value, id: 'x:' + key + ':' + plainId(raw.id, 'dashboard template') }; },
  scripts: (raw) => { need(isObj(raw) && txt(raw.name) && typeof raw.text === 'string' && raw.text.length <= 200000, 'a script is { id, name, text }'); return { id: 'x:' + plainId(raw.id, 'script'), name: txt(raw.name, 80), text: raw.text, owner: 'extension' }; },
};
const generic = (raw: any) => { need(isObj(raw), 'an entry is a JSON object with an id'); plainId(raw.id, 'entry'); return JSON.parse(JSON.stringify(raw)); };
const make = (kind: string, raw: any, key: string) => (MAKE[kind] || generic)(raw, key);
const idOf = (kind: string, it: any): string => (kind === 'templates' ? it.name : kind === 'fields' || kind === 'codes' ? it.code : kind === 'wbs' ? it : it.id);

/** every asset file of the record, parsed: a file holds one item or a list of them (a .spd file is one script named after the file) */
export function readAssets(record: any): ReadAssetsResult {
  const m = (record && record.manifest) || {}, files = (record && record.files) || {}, key = m.key, items: Record<string, any[]> = {}, errors: string[] = [];
  for (const kind of ASSET_KINDS) {
    for (const path of (m.assets && m.assets[kind]) || []) {
      const b = files[path];
      if (!b) { errors.push(path + ': not in the package'); continue; }
      let raw: any;
      if (kind === 'scripts' && /\.spd$/i.test(path)) { const base = path.split('/').pop()!.replace(/\.spd$/i, ''); raw = { id: base.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 40), name: base, text: dec(b) }; }
      else { try { raw = JSON.parse(dec(b)); } catch { errors.push(path + ': not valid JSON'); continue; } }
      const list = Array.isArray(raw) ? raw : (kind === 'wbs' && isObj(raw) && Array.isArray(raw.paths) ? raw.paths : [raw]);
      list.forEach((r: any, i: number) => { try { (items[kind] = items[kind] || []).push(make(kind, r, key)); } catch (e: any) { errors.push(path + (list.length > 1 ? '[' + i + ']' : '') + ': ' + e.message); } });
    }
  }
  for (const [kind, list] of Object.entries(items)) { const seen = new Set<string>(); for (const it of list) { const id = idOf(kind, it); if (seen.has(id)) errors.push(kind + ': "' + id + '" is listed twice'); seen.add(id); } }
  return { items, errors };
}
export const assetCounts = (record: any): Record<string, number> => Object.fromEntries(Object.entries(readAssets(record).items).map(([k, l]) => [k, l.length]));

// ---------------------------------------------------------------- browser stores
const LOCAL: Record<string, { key: string; empty: (now: number) => any; get: (s: any) => any[]; put: (s: any, l: any[]) => any; cap?: number }> = {
  templates: { key: 'airl.templates.v1', empty: () => [], get: (s) => s, put: (_s, l) => l, cap: 20 },
  layouts: { key: 'schedmate.gantt.layouts.v1', empty: () => [], get: (s) => s, put: (_s, l) => l },
  checks: { key: 'schedmate.schemes', empty: () => ({ format: 'schedmate.schemes', version: 1, sets: [], attach: {} }), get: (s) => s.sets || [], put: (s, l) => ({ ...s, sets: l }) },
  wiki: { key: STORAGE_KEYS.wiki, empty: (now) => newWiki(new Date(now).toISOString()), get: (s) => s.pages || [], put: (s, l) => ({ ...s, pages: l }) },
  dashboards: { key: DASH_KEY, empty: () => [], get: (s) => (Array.isArray(s) ? s : []), put: (_s, l) => l, cap: MAX_GALLERY },
};
export const LOCAL_KINDS: string[] = Object.keys(LOCAL);
export const PROJECT_KINDS: string[] = ASSET_KINDS.filter((k: string) => !LOCAL[k]);
const readRaw = (st: Pick<Storage, 'getItem'>, k: string): string | null => { try { return st.getItem(k); } catch { return null; } };
const parse = (raw: string | null, fb: any): any => { if (raw == null) return fb; try { return JSON.parse(raw); } catch { return fb; } };

export function installLocal(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, record: any, ctx: { user?: string; project?: string; now?: number } = {}): InstallLocalResult {
  const key = record.manifest.key, { items } = readAssets(record), added: Record<string, string[]> = {}, skipped: string[] = [], now = ctx.now || Date.now();
  const kinds = LOCAL_KINDS.filter((k) => (items[k] || []).length);
  if (!kinds.length) return { added, skipped };
  const rkey = receiptKey(key), receipt = parse(readRaw(storage, rkey), null) || { v: 1, added: {}, before: {}, created: {}, attach: {} };
  for (const kind of kinds) {
    const S = LOCAL[kind], raw = readRaw(storage, S.key);
    let store = parse(raw, null);
    if (store == null) store = S.empty(now);
    if (!Object.hasOwn(receipt.before, S.key)) { receipt.before[S.key] = raw; if (raw == null) receipt.created[S.key] = JSON.stringify(store); } // the first value, kept across updates
    const list = [...S.get(store)], have = new Set(list.map((x) => idOf(kind, x)));
    for (const it of items[kind]) {
      const id = idOf(kind, it);
      if (have.has(id)) { skipped.push(kind + ' "' + id + '" is already there: kept yours'); continue; }
      if (S.cap && list.length >= S.cap) { skipped.push(kind + ' "' + id + '": the store holds ' + S.cap + ' at most'); continue; }
      let row: any;
      if (kind === 'layouts') row = { id, name: it.name, owner: ctx.user || 'local', scope: 'user', project: '', settings: it.settings, savedAt: now, ext: key };
      else if (kind === 'checks') {
        const { attach, ...set } = it; row = { ...set, updated: now, ext: key };
        if (attach && ctx.project) { const at = store.attach || {}; if (!Object.hasOwn(receipt.attach, ctx.project)) receipt.attach[ctx.project] = at[ctx.project] ?? null; store = { ...store, attach: { ...at, [ctx.project]: id } }; }
      } else if (kind === 'wiki') row = { ...it, parent: null, rev: 1, by: record.manifest.name, at: new Date(now).toISOString(), history: [], skill: null, ext: key };
      else if (kind === 'dashboards') row = { ...it, source: sourceOf(record), ext: key };
      else row = { ...it, ext: key };
      list.push(row); have.add(id); (added[kind] = added[kind] || []).push(id);
    }
    if (!(added[kind] || []).length) continue;
    storage.setItem(S.key, JSON.stringify(S.put(store, list)));
    receipt.added[kind] = [...new Set([...(receipt.added[kind] || []), ...added[kind]])];
  }
  if (Object.keys(receipt.added).length) storage.setItem(rkey, JSON.stringify(receipt));
  return { added, skipped };
}

export function uninstallLocal(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, key: string): boolean {
  const rkey = receiptKey(key), receipt = parse(readRaw(storage, rkey), null);
  if (!receipt) return false;
  for (const kind of LOCAL_KINDS) {
    const ids = new Set<string>((receipt.added || {})[kind] || []);
    if (!ids.size) continue;
    const S = LOCAL[kind], store = parse(readRaw(storage, S.key), null);
    if (store == null) continue;
    let next = S.put(store, S.get(store).filter((x) => !(ids.has(idOf(kind, x)) && x.ext === key)));
    if (kind === 'checks' && next.attach) {
      const at: Record<string, any> = Object.fromEntries(Object.entries<any>(next.attach).filter(([, v]) => !ids.has(v)));
      for (const [pk, was] of Object.entries(receipt.attach || {})) if (was != null && !Object.hasOwn(at, pk)) at[pk] = was; // the set attached before ours
      next = { ...next, attach: at };
    }
    const before = receipt.before[S.key], now = JSON.stringify(next);
    if (before == null && now === (receipt.created || {})[S.key]) storage.removeItem(S.key);
    else if (before != null && now === JSON.stringify(parse(before, undefined))) storage.setItem(S.key, before); // the exact bytes it had
    else storage.setItem(S.key, now);
  }
  storage.removeItem(rkey);
  return true;
}

// ---------------------------------------------------------------- project stores (one api.commit by the caller = one undo step)
const EXT_SLOT: Record<string, string> = { fields: 'F49', codes: 'F49', wbs: 'F21', reports: 'PLG', scripts: 'F71', jobs: 'PLG', risks: 'PLG', rates: 'PLG', workbooks: 'PLG', tour: 'PLG' };
const LIST_OF: Record<string, string> = { fields: 'fields', codes: 'fields', wbs: 'empty', reports: 'reportLayouts', scripts: 'scripts' };
const listKey = (kind: string): string => LIST_OF[kind] || kind;
export const hasProjectAssets = (record: any): boolean => PROJECT_KINDS.some((k) => ((record.manifest.assets || {})[k] || []).length);
export const projectReceipt = (project: any, key: string): any => (project && project.ext && project.ext[extReceipt(key)]) || null;

function buildCalendar(E: any, project: any, c: any, startDate: string) {
  const base: any = (project.calendars || {})[project.defaultCal] || Object.values(project.calendars || {})[0] || { day0: 0, horizon: project.horizon || 400 };
  const H = base.horizon || project.horizon || 400, inH = (d: number) => d >= 0 && d <= H + 1;
  const non = new Set<number>(c.holidays.map((d: string) => dayIdx(d, startDate)).filter(inH)), work = c.workdays.map((d: string) => dayIdx(d, startDate)).filter(inH);
  if (c.rotation) { const r = c.rotation, f = dayIdx(r.from, startDate), n = r.on + r.off; for (let t = 0; t <= H + 1; t++) { const k = (((t - f) % n) + n) % n; if (k >= r.on) non.add(t); } }
  return E.makeCalendar(c.id, c.name, c.week, base.day0 || 0, H, { nonWorkDays: [...non], workDays: work.filter((t: number) => !non.has(t)) });
}

export function installProject(project: any, record: any, ctx: { E?: any; startDate?: string; now?: number } = {}): InstallProjectResult | null {
  const key = record.manifest.key, { items } = readAssets(record);
  const kinds = PROJECT_KINDS.filter((k) => (items[k] || []).length);
  if (!kinds.length || !project || projectReceipt(project, key)) return null;
  const startDate = ctx.startDate || project.startDate || '2024-07-15', added: Record<string, string[]> = {}, skipped: string[] = [];
  const receipt: Record<string, any> = { v: 1, version: record.manifest.version, added: {}, before: { ext: project.ext ? true : null } };
  const ext: Record<string, any> = { ...(project.ext || {}) };
  let calendars = project.calendars;
  for (const kind of kinds) {
    if (kind === 'calendars') {
      need(ctx.E && ctx.E.makeCalendar, 'the engine is needed to build calendars');
      calendars = { ...calendars };
      for (const c of items.calendars) {
        if (Object.hasOwn(calendars, c.id)) { skipped.push('calendar "' + c.id + '" is already in the project: kept yours'); continue; }
        calendars[c.id] = buildCalendar(ctx.E, project, c, startDate); (added.calendars = added.calendars || []).push(c.id);
      }
      continue;
    }
    const slot = EXT_SLOT[kind], lk = listKey(kind);
    if (!Object.hasOwn(receipt.before, slot)) receipt.before[slot] = Object.hasOwn(ext, slot) ? JSON.stringify(ext[slot]) : null;
    const cur = isObj(ext[slot]) ? ext[slot] : slot === 'F49' ? { fields: [], values: {}, renames: {} } : {};
    const list = [...(cur[lk] || [])], have = new Set(list.map((x) => idOf(kind, x)));
    for (const it of items[kind]) {
      const id = idOf(kind, it);
      if (have.has(id)) { skipped.push(kind + ' "' + id + '" is already in the project: kept yours'); continue; }
      list.push(kind === 'wbs' ? it : { ...it, ext: key }); have.add(id); (added[kind] = added[kind] || []).push(id);
    }
    if ((added[kind] || []).length) ext[slot] = { ...cur, [lk]: list };
  }
  if (!Object.keys(added).length) return { project, added, skipped };
  receipt.added = added;
  ext[extReceipt(key)] = receipt;
  return { project: { ...project, ...(calendars !== project.calendars ? { calendars } : {}), ext }, added, skipped };
}

export function uninstallProject(project: any, key: string): { project: Record<string, any>; kept: string[] } | null {
  const receipt = projectReceipt(project, key);
  if (!receipt) return null;
  const ext: Record<string, any> = { ...project.ext }, kept: string[] = [];
  delete ext[extReceipt(key)];
  let calendars = project.calendars;
  const add = receipt.added || {};
  if ((add.calendars || []).length) {
    calendars = { ...calendars };
    for (const id of add.calendars) {
      const users = project.activities.filter((a: any) => a.cal === id).length + (project.defaultCal === id ? 1 : 0);
      if (users) kept.push('calendar "' + id + '" is used by ' + users + ' activit' + (users === 1 ? 'y' : 'ies') + ': kept');
      else delete calendars[id];
    }
  }
  const slots = new Set<string>();
  for (const kind of PROJECT_KINDS) {
    const ids = new Set<string>(add[kind] || []); if (!ids.size || kind === 'calendars') continue;
    const slot = EXT_SLOT[kind], lk = listKey(kind), cur = ext[slot];
    if (!isObj(cur)) continue;
    ext[slot] = { ...cur, [lk]: (cur[lk] || []).filter((x: any) => !(ids.has(idOf(kind, x)) && (kind === 'wbs' || x.ext === key))) };
    slots.add(slot);
  }
  for (const slot of slots) {
    const before = receipt.before[slot], was = before == null ? {} : JSON.parse(before), cur = { ...ext[slot] };
    for (const k of Object.keys(cur)) if (Array.isArray(cur[k]) && !cur[k].length && !Object.hasOwn(was, k)) delete cur[k]; // a list the install created
    ext[slot] = cur;
    if (before == null) {
      if (!Object.keys(cur).length || (slot === 'F49' && JSON.stringify(cur) === JSON.stringify({ values: {}, renames: {} }))) delete ext[slot];
    } else if (JSON.stringify(cur) === before) ext[slot] = was;
  }
  const out: Record<string, any> = { ...project, calendars };
  if (receipt.before.ext == null && !Object.keys(ext).length) delete out.ext; else out.ext = ext;
  return { project: out, kept };
}
