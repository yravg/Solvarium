// Open Layout dialog (P6BP-230): the groups of the one list, what Delete may touch, Open vs Apply, arrow keys. Pure: no React.
// P6BP-232..238: copying Spider layouts from another project, the layout recommendation, the Project group option,
// exporting the selected row and the signed-in user's name.
import { P6_GLOBAL } from './p6Layouts.generated.js';
import { layoutOpenDecision, layoutPatch } from '../logic/layoutPresets.js';
import { modesOf, modeSettings } from '../../dashboard/panes.js';
import { parsePlf, findNode, getPair, setPair, writePlfBytes } from '../../io/plf.js';
import { plfFromLayout } from '../../io/plfLayout.js';
import { bestEffort } from '../../util/safe.js';

/** Grouped by the app a layout comes from (owner, 2026-11-07): Solvarium (the presets, `presets` = [{ id, name }]), Spider Project
 *  (the project's Spider Modes, `spider` = [{ code, name }], ids 'm:<code>'; shown empty), Primavera P6 (the 31 Global layouts),
 *  User (the saved templates), Project (only when there are any and the per-user option allows it). */
export function layoutGroups({ presets = [], spider = [], custom = [], project = [], showProject = true } = {}) {
  const items = (list) => list.map(t => ({ id: t.id, name: t.name }));
  return [
    { id: 'solv', items: items(presets) },
    { id: 'spider', items: spider.map(m => ({ id: 'm:' + m.code, name: m.name })) },
    { id: 'p6', items: items(P6_GLOBAL) },
    { id: 'user', items: items(custom) },
    ...(showProject && project.length ? [{ id: 'project', items: items(project) }] : []),
  ];
}

/** Shipped layouts (Solvarium, Spider Modes of the file, Primavera P6) are read-only; User and Project layouts can be deleted. */
export const canDelete = (group) => group === 'user' || group === 'project';

/** What a button does: Open applies and closes, Apply applies and stays, Cancel closes. With unsaved changes the P6BP-305 prompt runs first; its Cancel keeps the layout and the dialog. */
export function openStep(action, dirty, answer) {
  if (action === 'cancel') return { prompt: false, apply: false, save: false, close: true };
  const d = layoutOpenDecision(dirty, answer);
  if (d === 'prompt') return { prompt: true, apply: false, save: false, close: false };
  if (d === 'keep') return { prompt: false, apply: false, save: false, close: false };
  return { prompt: false, apply: true, save: d === 'save', close: action === 'open' };
}

/** The rows a keyboard reaches: every item of an open group, in list order. */
export const visibleIds = (groups, shut = {}) => groups.flatMap(g => (shut[g.id] ? [] : g.items.map(i => i.id)));

/** Arrow / Home / End from `cur` over `ids`; the same id for any other key. */
export function moveSel(ids, cur, key) {
  if (!ids.length) return cur;
  const i = ids.indexOf(cur);
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids[ids.length - 1];
  if (key === 'ArrowDown') return ids[i < 0 ? 0 : Math.min(ids.length - 1, i + 1)];
  if (key === 'ArrowUp') return ids[i < 0 ? 0 : Math.max(0, i - 1)];
  return cur;
}

/** The group an id sits in, or ''. */
export const groupOf = (groups, id) => (groups.find(g => g.items.some(i => i.id === id)) || {}).id || '';

// ---------- P6BP-232: Spider layouts from another project ----------
const MAX_MODES = 200, MAX_CODE = 64, MAX_NAME = 120;
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clone = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return null; } };

/** The project's Spider layouts as copyable rows: [{ code, name, mode }] (mode = the whole raw Mode, untrusted).
 *  modesOf() normalises the Gantt / panes for drawing; a copy must keep the Mode as imported, so it reads ext.SPMODES itself. */
export function spiderModesOf(project) {
  const ext = project && project.ext && project.ext.SPMODES;
  const rows = ext && Array.isArray(ext.modes) ? ext.modes : [];
  return rows.filter(m => m && typeof m === 'object' && typeof m.code === 'string' && m.code.trim()).slice(0, MAX_MODES)
    .map(m => ({ code: m.code.slice(0, MAX_CODE), name: str(m.name || m.code).slice(0, MAX_NAME), mode: m }));
}

/** Copy Mode rows ({ mode } or a raw Mode) into the project's layout table (ext.SPMODES).
 *  -> { value, prev, copied } where value is the new ext.SPMODES (report kept), prev what undo puts back (null when the
 *  project had none) and copied = [{ code, name }]. A code that already exists gets a -2, -3 suffix; code and name stay. */
export function copySpiderModes(project, rows) {
  const prev = project && project.ext && project.ext.SPMODES;
  const base = prev && typeof prev === 'object' ? clone(prev) : null;
  const modes = base && Array.isArray(base.modes) ? base.modes.filter(m => m && typeof m === 'object' && typeof m.code === 'string') : [];
  const used = new Set(modes.map(m => m.code));
  const copied = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const src = row && typeof row === 'object' && row.mode && typeof row.mode === 'object' ? row.mode : row;
    if (!src || typeof src !== 'object' || typeof src.code !== 'string' || !src.code.trim()) continue;
    if (modes.length >= MAX_MODES) break;
    const copy = clone(src);
    if (!copy) continue;
    let code = src.code.slice(0, MAX_CODE);
    if (used.has(code)) { let i = 2; while (used.has(code + '-' + i)) i++; code = code + '-' + i; }
    used.add(code);
    copy.code = code;
    modes.push(copy);
    copied.push({ code, name: str(copy.name || code).slice(0, MAX_NAME) });
  }
  const value = { ...(base && typeof base === 'object' ? base : {}), modes };
  return { value, prev: prev ? clone(prev) : null, copied };
}

// ---------- P6BP-233: layout recommendation ----------
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const anyAct = (project, test) => (Array.isArray(project && project.activities) ? project.activities : []).some(a => a && test(a));
/** the source kind a project row records: its industry reads "<kind> import" (state/projects.js projCreateImported), a test may pass the kind itself */
export function sourceKindOf(row) {
  const m = /^(XER|P6XML|MSPXML|SPJ|XLSX|SM)\b/i.exec(str(row && (row.industry ?? row.source ?? row.importKind)).trim());
  return m ? m[1].toUpperCase() : '';
}
/** the import kind of the open project: the store row's industry, else the session's customKind */
export function importSourceOf(app) {
  try {
    const a = app && app.projActive && app.projActive();
    const kind = sourceKindOf(a && a.project);
    if (kind) return kind;
  } catch (e) { bestEffort('the store may not answer yet')(e); }
  return sourceKindOf({ industry: app && app.state && app.state.customKind });
}
const resourceAssigned = (p) => anyAct(p, a => a.req && typeof a.req === 'object' && Object.keys(a.req).length > 0);
const hasCosts = (p) => !!(p && (p.actualCostSource || num(p.actualCost && p.actualCost.total) > 0))
  || (Array.isArray(p && p.expenses) && p.expenses.length > 0)
  || anyAct(p, a => num(a.budgCost) > 0 || num(a.actCost) > 0 || num(a.cost) > 0 || num(a.budget) > 0);
const hasProgress = (p) => !!(p && (p.baselineSource || p.baseline))
  || anyAct(p, a => a.actStart != null || a.actFinish != null || a.status === 'Active' || a.status === 'Complete' || num(a.schedPct) > 0 || num(a.pct) > 0);
const p6Rec = (name, reason) => {
  const e = P6_GLOBAL.find(x => x.name === name) || P6_GLOBAL.find(x => x.name === 'Classic Schedule Layout');
  return { group: 'p6', id: e.id, name: e.name, reason };
};

/** Which group + layout fits the open project (P6BP-233): Spider Project when the file carries Modes,
 *  a P6 layout picked from the data of an XER / P6 XML import, else the Planner preset.
 *  -> { group, id, name, reason, n? } (reason is a ws.p6bp232.r_* key). Pure. */
export function recommendLayout(project, source = '') {
  const modes = modesOf(project);
  if (modes.length) return { group: 'spider', id: 'm:' + modes[0].code, name: modes[0].name, reason: 'ws.p6bp232.r_spider', n: modes.length };
  const kind = sourceKindOf({ industry: source }) || sourceKindOf(project);
  if (kind === 'XER' || kind === 'P6XML') {
    if (resourceAssigned(project)) return p6Rec('Resource Units Spreadsheet', 'ws.p6bp232.r_resource');
    if (hasCosts(project)) return p6Rec('Costs - Budgeted', 'ws.p6bp232.r_cost');
    if (hasProgress(project)) return p6Rec('Earned Value Analysis', 'ws.p6bp232.r_progress');
    return p6Rec('Classic Schedule Layout', 'ws.p6bp232.r_classic');
  }
  return { group: 'solv', id: 'planner', name: 'Planner', reason: 'ws.p6bp232.r_preset' };
}

/** The key a dismissed recommendation is remembered under: the open store project, else the project's name. */
export function projectKeyOf(project, activeId) {
  if (activeId != null && activeId !== '') return 'p' + activeId;
  return str(project && (project.name || project.key)).trim();
}
export const REC_OFF_KEY = 'airl.ws.layoutRecOff.v1';
/** the projects whose recommendation was dismissed: { <projectKey>: 1 } */
export function readRecOff(storage) {
  try {
    const v = JSON.parse((storage && storage.getItem(REC_OFF_KEY)) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
export function writeRecOff(storage, key) {
  try {
    if (!storage || !key) return;
    const all = readRecOff(storage);
    all[key] = 1;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 80))) delete all[k];
    storage.setItem(REC_OFF_KEY, JSON.stringify(all));
  } catch (e) { bestEffort('private mode: the card comes back next time')(e); }
}
export const recDismissed = (storage, key) => !!(key && readRecOff(storage)[key]);

// ---------- P6BP-234: the Project group option ----------
export const SHOW_PROJECT_KEY = 'airl.ws.layoutShowProject';
export function readShowProject(storage) {
  try { const v = storage && storage.getItem(SHOW_PROJECT_KEY); return v == null ? true : v !== '0'; } catch { return true; }
}
export function writeShowProject(storage, on) {
  try { if (storage) storage.setItem(SHOW_PROJECT_KEY, on ? '1' : '0'); } catch (e) { bestEffort('private mode')(e); }
}

// ---------- P6BP-236: export the selected row ----------
/** The .plf inputs of a selected row: a P6 row from its generated settings, a User row from its stored snapshot
 *  (`held` = the imported .plf a User row came from), a Spider row from its Mode. -> { layout, state } or null. */
export function exportRow(id, { project, custom = [], held = null } = {}) {
  const p6 = P6_GLOBAL.find(e => e.id === id);
  if (p6) return { layout: { name: p6.name }, state: { name: p6.name, gantt: p6.gantt, bottom: p6.bottom } };
  const tmpl = custom.find(t => t && t.id === id);
  if (tmpl) {
    const name = str(tmpl.name || 'Layout').slice(0, 40), patch = layoutPatch(id, custom);
    if (held) return { layout: held, state: { name, gantt: {}, bottom: patch && patch.bottom, details: held.details } };
    return { layout: { name }, state: { name, gantt: {}, bottom: patch && patch.bottom } };
  }
  const code = /^m:/.test(String(id)) ? String(id).slice(2) : '';
  const mode = code ? modesOf(project).find(m => m.code === code) : null;
  if (mode) return { layout: { name: mode.name }, state: { name: mode.name, gantt: modeSettings(mode), bottom: { open: false } } };
  return null;
}
/** The download name of a row: its name with the characters a file system refuses removed. */
export function plfFileName(name) {
  const safe = str(name).replace(/[<>:"/\\|?*]/g, '').replace(/[\u0000-\u001f]/g, '').trim() || 'layout';
  return /\.plf$/i.test(safe) ? safe : safe + '.plf';
}

// ---------- P6BP-238: the signed-in user in the User group ----------
/** The signed-in user's name from /api/auth/me, or '' (the caller shows "You"). */
export const accountName = (acct) => str(acct && acct.user && (acct.user.name || acct.user.email)).trim().slice(0, 80);
/** The User group's name: the account name, else the local label. */
export const userLabel = (name, you = 'You') => str(name).trim() || you;

/** The bytes of a selected row (P6BP-236): plfFromLayout, and the WBS grouping the no-source writer leaves out put back
 *  into GroupBys (join_path PROJWBS) so the row imports with the same grouping. */
export function rowPlf(row) {
  const fallback = () => plfFromLayout(row.layout, row.state);
  const doc = parsePlf(fallback());
  if (!doc || doc.error || doc.kind !== 'paren') return doc && !doc.error ? writePlfBytes(doc) : fallback();
  if (row.state && row.state.gantt && row.state.gantt.structure === 'wbs') {
    const item = findNode(doc.root, 'TaskView/GroupSortBy/GroupBys/Item1');
    if (item && getPair(item, 'join_path') === undefined) setPair(item, 'join_path', 'PROJWBS');
  }
  return writePlfBytes(doc);
}
