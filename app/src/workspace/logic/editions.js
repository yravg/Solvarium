// W-58 editions (EDN-001/002/004/007): the 40-activity free cap, Free Viewer mode and the Pro / Standard / Lite feature flags. Pure: a Storage and
// projects in, plain values out, never throws. Opt-in: the default edition 'open' enforces nothing (decision D4: no feature is paid-only), so no
// existing behaviour changes until the owner picks an edition in F37.
//   open      default, no enforcement
//   free      activity cap (default 40, configurable 1..100000), every feature on
//   viewer    opens, filters, reports and prints; no edit and no save, except progress entry when enabled
//   pro / standard / lite   feature flags of the F37 matrix; Standard = the Spider "Plus" column (ASSUMED: the spec says "Desktop Plus minus nothing we cannot build")
// G-15: milestones count against the cap by default (gap G-15, "we count them"); the option `countMilestones` (F37) turns that off so only work activities count
// (ASSUMED recommendation: a milestone is a marker, not work). E-02: what an expired licence key does is the option `onExpiry` (F97): keep (today), readonly, grace, block (ASSUMED rules, see effectiveEdition).
// ASSUMED: progress entry is OFF by default ("when enabled"); progress fields are the ones below;
// a project over the cap opens read-only (no edit and no save) except edits that delete activities, until it is back under the cap (EDN-004 "delete to fit").
import { bestEffort } from '../../util/safe.js';
import { tr } from '../../i18n/index.js';
import { EDITION_MATRIX } from './plansView.js';
import { setEditionGate } from '../registry.js';

export const KEY = 'airl.edition.v1', LICENCE_KEY = 'airl.licence.v1'; // licenceStore.js keeps the key under LICENCE_KEY
export const EDITIONS = ['open', 'free', 'viewer', 'pro', 'standard', 'lite'];
export const EXPIRY = ['keep', 'readonly', 'grace', 'block'], GRACE_DAYS = 14;
export const DEFAULTS = Object.freeze({ edition: 'open', cap: 40, progressEntry: false, countMilestones: true, onExpiry: 'keep' });
export const CAP_LIMITS = [1, 100000];
/** what progress entry may change: per activity, and on the project (the data date) */
export const PROGRESS_FIELDS = ['status', 'actStart', 'actFinish', 'remain', 'pct'];
export const PROGRESS_PROJECT = ['dataDate'];
const MATRIX_COL = { pro: 0, standard: 1, lite: 3 };

export function clean(p) {
  const o = p && typeof p === 'object' ? p : {};
  const n = o.cap === '' || o.cap == null ? NaN : Number(o.cap);
  return {
    edition: EDITIONS.includes(o.edition) ? o.edition : DEFAULTS.edition,
    cap: Number.isFinite(n) ? Math.min(CAP_LIMITS[1], Math.max(CAP_LIMITS[0], Math.round(n))) : DEFAULTS.cap,
    progressEntry: typeof o.progressEntry === 'boolean' ? o.progressEntry : DEFAULTS.progressEntry,
    countMilestones: typeof o.countMilestones === 'boolean' ? o.countMilestones : DEFAULTS.countMilestones,
    onExpiry: EXPIRY.includes(o.onExpiry) ? o.onExpiry : DEFAULTS.onExpiry,
  };
}
let held = null; // E-01: the edition a blocked storage refused, kept for this session until a write to that storage works
export function readEdition(storage) {
  if (held && held.storage === storage) return held.rec;
  try { return clean(JSON.parse(storage.getItem(KEY) || 'null')); } catch { return clean(null); }
}
/** merge a patch into the stored edition; a refused write still returns the new values and keeps them for the session (editionHeld tells the user) */
export function writeEdition(storage, patch) {
  const next = clean({ ...readEdition(storage), ...patch });
  try { storage.setItem(KEY, JSON.stringify(next)); if (held && held.storage === storage) held = null; } catch (e) { held = { storage, rec: next }; bestEffort('edition setting: storage blocked, kept for this session')(e); }
  return next;
}
/** true while the edition of this storage is kept for the session only (the write was refused): F37 shows ws.ed.err_storage */
export const editionHeld = (storage) => !!held && held.storage === storage;
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };

const DAY = 86400000, PAID = ['pro', 'standard', 'lite'];
/** whole days a kept licence has been expired (0: none, perpetual or still valid); the day after its expiry day is day 1 */
export function daysExpired(lic, now = Date.now()) {
  const to = lic && lic.expires ? Date.parse(lic.expires) : NaN;
  return Number.isNaN(to) ? 0 : Math.max(0, Math.floor((now - (to + DAY)) / DAY) + 1);
}
/**
 * E-02: the edition as it applies today. Only a paid edition with an expired key lapses, and only when `onExpiry` says so (default 'keep' = unchanged).
 * ASSUMED rules (no Spider evidence): 'readonly' = Free Viewer behaviour at once; 'grace' = GRACE_DAYS more days of full editing, then 'readonly';
 * 'block' = 'readonly' and every paid window locked. The record gains `lapsed` ('readonly' | 'grace' | 'block') and, in grace, `lapsedLeft` (days of editing left).
 */
export function effectiveEdition(rec, lic, now = Date.now()) {
  const days = rec && PAID.includes(rec.edition) && EXPIRY.includes(rec.onExpiry) && rec.onExpiry !== 'keep' ? daysExpired(lic, now) : 0;
  if (!days) return rec;
  if (rec.onExpiry === 'grace' && days <= GRACE_DAYS) return { ...rec, lapsed: 'grace', lapsedLeft: GRACE_DAYS - days + 1 };
  return { ...rec, edition: 'viewer', progressEntry: false, lapsed: rec.onExpiry === 'block' ? 'block' : 'readonly' };
}
/** readEdition with the expiry rule applied: what every guard, lock and banner reads */
export function readEffective(storage, now = Date.now()) {
  const rec = readEdition(storage);
  if (rec.onExpiry === 'keep') return rec;
  let lic = null; try { lic = JSON.parse(storage.getItem(LICENCE_KEY) || 'null'); } catch { lic = null; }
  return effectiveEdition(rec, lic, now);
}

export const capOf = (rec) => (rec && rec.edition === 'free' ? rec.cap : null);
const acts = (p) => (p && Array.isArray(p.activities) ? p.activities : []);
export const isMilestone = (a) => !(a.dur > 0);
/** the activities the cap counts: all of them, or (countMilestones off) the work activities only */
export const countOf = (rec, p) => (rec && rec.countMilestones === false ? acts(p).filter(a => !isMilestone(a)).length : acts(p).length);
const count = (p) => (p && p.activities ? p.activities.length : 0);

/** a feature flag of the F37 matrix (optimisation, crews, risk, portfolio, web_api, exchange); true when the edition has none or the flag is unknown */
export function featureOn(rec, flag) {
  if (rec && rec.lapsed === 'block') return false; // E-02 'block': an expired key locks every paid window
  const col = MATRIX_COL[rec && rec.edition], row = EDITION_MATRIX.find(r => r.id === flag);
  return col == null || !row ? true : !!row.flags[col];
}

const PAID_ORDER = ['lite', 'standard', 'pro'];
/** E-01: the paid editions that include a flag, lowest first (['pro'] for optimisation) */
export const includedIn = (flag) => PAID_ORDER.filter(e => featureOn({ edition: e }, flag));
/** the flags an edition leaves locked, in matrix order (E-02 "These stay locked: ...") */
export const lockedFlags = (edition) => EDITION_MATRIX.map(r => r.id).filter(f => !featureOn({ edition }, f));

/**
 * W-58 window gating: which F37 matrix flag each window needs. ASSUMED mapping (the matrix names capabilities, not windows): crews = F51; risk = F43 analyse, F60 scenarios,
 * F63 targets / buffers / trends, F66 Monte Carlo, F98 the risk-results dialogs (set values, import / export scenarios, delete); portfolio = F75; web_api = F65 publish and the F67 hosted web viewer (I-06: the F67 window itself and its offline Web tab are open to every edition, only the hosted section locks) and F30 CLI / API console;
 * optimisation with financial and supply constraints = F64 funding and F68 material balance. 'exchange' is on in every column, so no window needs it. Windows not listed are never gated.
 */
export const FEATURE_FLAG = Object.freeze({ F51: 'crews', F43: 'risk', F60: 'risk', F63: 'risk', F66: 'risk', F98: 'risk', F75: 'portfolio', F65: 'web_api', F30: 'web_api', F64: 'optimisation', F68: 'optimisation', F187: 'bim' });
/** the "not in your edition" text for a window, or null when the edition has it (open / free / viewer have every flag) */
export function editionBlock(rec, featureId) { return flagRefusal(FEATURE_FLAG[featureId], rec); }
/**
 * I-09: the same refusal text for a part of a window that has its own matrix flag (the IFC 4D pane of F12 Export: binding and 3D view), or null when the edition has it.
 * ASSUMED: the `bim` row is Pro and Standard (Plus), like the web server, and not Lite; the Spider edition list names no BIM column.
 */
export function flagRefusal(flag, rec = readEdition(ls())) {
  return !flag || featureOn(rec, flag) ? null : tr('ws.ed.not_in', { f: tr('ws.ed.flag_' + flag), ed: tr('ws.ed.name_' + rec.edition) });
}
// registry.canOpen asks this for every menu / ribbon / launcher / palette entry and for the open itself; the edition is read per call, so a change in F37 applies at once
setEditionGate((f) => (FEATURE_FLAG[f.id] ? editionBlock(readEffective(ls()), f.id) : null)); // an unmapped window never reads the storage

/**
 * E-01: what a locked entry shows: null when the window is available, else { flag, tag, inc } (tag = the lowest edition that has it, the word on the button)
 * and `tip`, the sentence read on hover and focus. The entry stays focusable (aria-disabled, not removed) and Enter opens the locked screen.
 */
export function lockOf(featureId, name, rec = readEffective(ls())) {
  const flag = FEATURE_FLAG[featureId];
  if (!flag || featureOn(rec, flag)) return null;
  const inc = includedIn(flag), tag = tr('ws.ed.tag_' + (inc[0] || 'pro'));
  return { flag, tag, inc, tip: tr('ws.ed.lock_tip', { f: name, ed: tr('ws.ed.tag_' + rec.edition), inc: inc.map(e => tr('ws.ed.tag_' + e)).join(', ') }) };
}

/** F-03: a page that opens read-only instead of locking when its flag is off: null when the edition has the flag, else { flag, inc, edition } (inc = the editions that have it, lowest first) */
export function flagLock(flag, rec = readEffective(ls())) {
  return featureOn(rec, flag) ? null : { flag, inc: includedIn(flag), edition: rec.edition };
}

const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x));
const without = (o, keys) => { const c = { ...o }; for (const k of keys) delete c[k]; return c; };
const actRest = (a) => { const c = without(a, PROGRESS_FIELDS); if (c.p6 && typeof c.p6 === 'object') c.p6 = without(c.p6, ['phys']); return stable(c); };
/** true when `after` differs from `before` only in progress fields: same activities in the same order, nothing else changed */
export function progressOnly(before, after) {
  if (!before || !after || count(before) !== count(after)) return false;
  if (stable(without(before, ['activities', ...PROGRESS_PROJECT])) !== stable(without(after, ['activities', ...PROGRESS_PROJECT]))) return false;
  return before.activities.every((a, i) => a.id === after.activities[i].id && actRest(a) === actRest(after.activities[i]));
}

/** may `after` replace `before` in the open project? { ok: true } or { ok: false, code: 'cap' | 'viewer', cap?, count? } */
export function checkEdit(rec, before, after) {
  const e = rec && rec.edition;
  if (e === 'viewer') {
    if (before && after && stable(before) === stable(after)) return { ok: true };
    return rec.progressEntry && progressOnly(before, after) ? { ok: true } : { ok: false, code: 'viewer' };
  }
  const cap = capOf(rec), n = countOf(rec, after);
  if (cap != null && n > cap && n >= countOf(rec, before)) return { ok: false, code: 'cap', cap, count: n };
  return { ok: true };
}
/** may this project be saved (a version, a Save as)? The viewer saves only with progress entry on (its edits were checked at the commit); a project over the cap does not save */
export function checkSave(rec, project) {
  if (rec && rec.edition === 'viewer') return rec.progressEntry ? { ok: true } : { ok: false, code: 'viewer_save' };
  const cap = capOf(rec), n = countOf(rec, project);
  return cap != null && n > cap ? { ok: false, code: 'cap', cap, count: n } : { ok: true };
}

export const refusalText = (r) => (!r || r.ok ? '' : tr('ws.ed.err_' + r.code, { cap: r.cap, n: r.count }));
/** the hooks: the refusal text for an edit / a save under the installed edition, or null when allowed */
export function editRefusal(before, after, storage = ls()) {
  const r = checkEdit(readEffective(storage), before, after);
  return r.ok ? null : refusalText(r);
}
export function saveRefusal(project, storage = ls()) {
  const r = checkSave(readEffective(storage), project);
  return r.ok ? null : refusalText(r);
}
/** the read-only banner for the open project: null, or the text (EDN-004: an over-limit file opens read-only with a banner; EDN-007: Free Viewer) */
export function bannerText(rec, project) {
  if (rec && rec.lapsed) return tr('ws.ed.banner_lapsed_' + rec.lapsed, { n: rec.lapsedLeft });
  if (rec && rec.edition === 'viewer') return tr('ws.ed.banner_viewer', { p: rec.progressEntry ? tr('ws.ed.banner_viewer_p') : '' });
  const cap = capOf(rec), n = countOf(rec, project);
  return cap != null && n > cap ? tr('ws.ed.banner_cap', { cap, n }) + (rec.countMilestones === false ? tr('ws.ed.banner_cap_ms') : '') : null;
}
/** where the open project stands against the cap: cap null = no cap under this edition */
export function capState(rec, project) {
  const cap = capOf(rec), list = acts(project), n = countOf(rec, project);
  return { cap, count: n, over: cap != null && n > cap, atCap: cap != null && n === cap, mustDelete: cap == null ? 0 : Math.max(0, n - cap), milestones: list.filter(isMilestone).length };
}

/** ASSUMED (the mock marks it optional): a quiet hint from 90 % of the cap up to the cap itself; over the cap the read-only banner speaks instead */
export function capHint(state) {
  return state.cap != null && !state.over && state.count > 0 && state.count * 10 >= state.cap * 9 ? { n: state.count, cap: state.cap } : null;
}

/** the edit tools that stay visible but locked while the project is over the cap (they refuse with the cap text; Delete, print and reports stay on) */
export const LOCKED_TOOLS = ['add', 'edit', 'link', 'save'];
export const lockedTools = (state) => (state.over ? LOCKED_TOOLS : []);

/** E-03: the cap refusal an add / link / save tool carries while the open project is over the cap; '' otherwise (the viewer has its own banner; Delete, print and reports stay on) */
export function capLockReason(project, storage = ls()) {
  const rec = readEffective(storage), st = capState(rec, project);
  return st.over && !rec.lapsed && rec.edition !== 'viewer' ? refusalText({ ok: false, code: 'cap', cap: st.cap, count: st.count }) : '';
}
/** E-03: an edit refused exactly at the cap (adding the 41st) raises a dialog (app.state.capNote = the refusal text); over the cap the banner speaks instead */
export function noteCapRefusal(app, before, why, storage = ls()) {
  if (why && app && typeof app.setState === 'function' && capState(readEffective(storage), before).atCap) app.setState({ capNote: why });
}
