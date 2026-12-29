// F40 Workplace settings and colours: the pure logic behind the window. No React, no DOM, no state.
//
//   OPTIONS / normOption(key, v) / readOptions(get)      the workplace options, clamped (decimals 0-4, backups 1-50, page format none / A3 / A1 ...)
//   changedKeys(values)                                  the options that differ from their default (the Reset-per-option marks)
//   COLOR_KEYS / SPIDER_CLASSIC / colorLayers(user, ext) every colour with its source: default < user pref < project override
//   projectColorPatch(ext, k, hex)                       the ext patch of a per-project override (palette keys -> ext.F07.palette, lines -> ext.F40.lines)
//   EVA_LEGEND                                           the EVA / trend legend: which series exist in the app, which colour is stored only
//   workplaceCss(options)                                the CSS of the font and tabular-digits options
//   DENSITIES / densityPx(mode, n)                       row heights of the Gantt table (20 px default, 24 px comfortable, 'auto' = the old size by activity count)
//   thumbRows(project, o)                                -> the live Gantt thumbnail: bars on the engine's CPM, critical = total float 0, resource strip
//   storages(rows)                                       the working / baseline / portfolio view of the Projects store
// The user values live in api.prefs('F40') (airl.ws.F40.<key>); the eager readers are util/userPrefs.js.
import { solveCPM } from '../../engine/engine.js';
import { PALETTE_DEFAULT, LINE_DEFAULT, PALETTE_KEYS } from './ganttPanes.js';
import { parseMacroTable } from './cmdScript.ts';
import { rowHeightFor } from '../../analysis/gantt/colors.ts';

const HEX = /^#[0-9a-fA-F]{6}$/;
export const FONTS = ['system', 'serif', 'mono', 'humanist'];
export const FONT_STACK = {
  system: '', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  humanist: 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif',
};
export const PAGE_SIZES = ['none', 'A3', 'A1'];
export const DENSITIES = ['auto', '20', '24'];

/** every option: its default and how to clamp a typed or stored value */
export const OPTIONS = {
  decimals: { def: 2, norm: (v?: any) => Math.max(0, Math.min(4, Math.round(+v))) },
  backups: { def: 10, norm: (v?: any) => Math.max(1, Math.min(50, Math.round(+v))) },
  highlightOver: { def: true, norm: (v?: any) => !!v },
  calcReport: { def: false, norm: (v?: any) => !!v },
  font: { def: 'system', norm: (v?: any) => (FONTS.includes(v) ? v : 'system') },
  pageSize: { def: 'none', norm: (v?: any) => (PAGE_SIZES.includes(v) ? v : 'none') },
  density: { def: 'auto', norm: (v?: any) => (DENSITIES.includes(String(v)) ? String(v) : 'auto') },
  tabularNums: { def: false, norm: (v?: any) => !!v },
  // the macros every script of this user starts with (a macro file: NAME = value per line); read by the script editor (F71)
  scriptMacros: { def: '', norm: (v?: any) => String(v == null ? '' : v).trim().slice(0, 4000) },
};
export const OPTION_KEYS = Object.keys(OPTIONS);

// ---------------------------------------------------------------- feature flags (stored as one object, airl.ws.F40.flags)
export const FLAGS = { spiderTsv: true, timeLocation: true, materials: false, changeHighlight: true };
export const FLAG_KEYS = Object.keys(FLAGS);
export const normFlags = (o?: any) => Object.fromEntries(FLAG_KEYS.map((k?: any) => [k, o && typeof o === 'object' && k in o ? !!o[k] : (FLAGS as Record<string, any>)[k]]));
export const readFlags = (get?: any) => normFlags(get('flags', undefined));
export const changedFlags = (f?: any) => FLAG_KEYS.filter((k?: any) => !!f[k] !== (FLAGS as Record<string, any>)[k]);
/** the macros text of the option checked line by line: { rows, errors } as the script editor's macro table */
export const macroCheck = (text?: any) => parseMacroTable(text, { source: 'option' });

/** One option, clamped; anything that is not a number (or not in the list) falls back to the default. */
export function normOption(key?: any, v?: any) {
  const o = (OPTIONS as Record<string, any>)[key];
  if (!o) return undefined;
  if (typeof o.def === 'number' && !Number.isFinite(+v)) return o.def;
  if (typeof o.def === 'number' && (v === '' || v == null)) return o.def;
  return o.norm(v);
}
/** All options from a getter get(key, def) (api.prefs('F40').get), every one clamped. */
export function readOptions(get?: any) {
  const out: Record<string, any> = {};
  for (const k of OPTION_KEYS) out[k] = normOption(k, get(k, (OPTIONS as Record<string, any>)[k].def));
  return out;
}
/** keys whose value is not the default */
export const changedKeys = (values?: any) => OPTION_KEYS.filter((k?: any) => values[k] !== (OPTIONS as Record<string, any>)[k].def);

// ---------------------------------------------------------------- colours
// the six colours of the brief + the two Spider lines; 'resource' is the resource strip, 'group' the phase bar, 'root' the project bar
export const COLOR_KEYS = ['normal', 'critical', 'resource', 'group', 'root', 'dataDate', 'rootRow', 'phaseText'];
const LINE_KEYS = ['dataDate', 'rootRow', 'phaseText'];
export const COLOR_DEFAULT = Object.freeze({ ...PALETTE_DEFAULT, ...LINE_DEFAULT, phaseText: '#171717' });
/** Spider classic: normal #7D7D7D, critical #E00000, phase #1DB31D, project #1A1AA0, root row #F1E7C9, data date dashed #333; resources LAB brown, EVA / trend legend of the Spider screens */
export const SPIDER_CLASSIC = Object.freeze({
  palette: Object.freeze({ normal: '#7D7D7D', critical: '#E00000', group: '#1DB31D', root: '#1A1AA0', resource: '#8B5A2B' }),
  lines: Object.freeze({ rootRow: '#F1E7C9', dataDate: '#333333', dash: true, phaseText: '#1A1AA0' }),
  eva: Object.freeze({ acwp: '#1A56C8', ev: '#E00000', pv: '#1DB31D', dur: '#1A56C8', exp: '#D1109E' }),
});

const pickHex = (src?: any, keys?: any, into?: any) => { if (src && typeof src === 'object') for (const k of keys) if (HEX.test(src[k])) into[k] = src[k].toUpperCase(); };
/**
 * Every colour with where it comes from. user = { palette, lines } (the F40 prefs), ext = project.ext.
 * Precedence: default < user < project (ext.F07.palette for the bar colours, ext.F40.lines for the two lines).
 * -> { value: {key: hex}, source: {key: 'default' | 'user' | 'project'}, dash, dashSource }
 */
export function colorLayers(user?: any, ext?: any) {
  const value = { ...COLOR_DEFAULT }, source: Record<string, any> = {};
  for (const k of COLOR_KEYS) source[k] = 'default';
  const layer = (palette?: any, lines?: any, tag?: any) => {
    const a: Record<string, any> = {}, b: Record<string, any> = {};
    pickHex(palette, PALETTE_KEYS.filter((k?: any) => COLOR_KEYS.includes(k)), a);
    pickHex(lines, LINE_KEYS, b);
    for (const [k, h] of Object.entries({ ...a, ...b })) { (value as Record<string, any>)[k] = h; source[k] = tag; }
    if (lines && typeof lines.dash === 'boolean') { dash = lines.dash; dashSource = tag; }
  };
  let dash = LINE_DEFAULT.dash, dashSource = 'default';
  layer(user && user.palette, user && user.lines, 'user');
  layer(ext && ext.F07 && ext.F07.palette, ext && ext.F40 && ext.F40.lines, 'project');
  return { value, source, dash, dashSource };
}

export const PRESETS = ['schedmate', 'spider', 'custom'];
/** which preset the user's colours are: nothing set = SchedMate, exactly the Spider classic values = spider, anything else = custom */
export function presetOf(user?: any) {
  const p = (user && user.palette) || {}, l = (user && user.lines) || {};
  if (!Object.keys(p).length && !Object.keys(l).length) return 'schedmate';
  const same = (a?: any, b?: any) => Object.keys(b).length === Object.keys(a).length && Object.keys(b).every((k?: any) => String(a[k]).toUpperCase() === String(b[k]).toUpperCase());
  return same(p, SPIDER_CLASSIC.palette) && same(l, SPIDER_CLASSIC.lines) ? 'spider' : 'custom';
}
/** the ext patch that stores one per-project colour; null for a value that is not #rrggbb */
export function projectColorPatch(ext?: any, key?: any, hex?: any) {
  if (!HEX.test(hex)) return null;
  const up = hex.toUpperCase();
  if (LINE_KEYS.includes(key)) return { ...(ext || {}), F40: { ...((ext && ext.F40) || {}), lines: { ...(((ext && ext.F40) || {}).lines || {}), [key]: up } } };
  if (!PALETTE_KEYS.includes(key)) return null;
  return { ...(ext || {}), F07: { ...((ext && ext.F07) || {}), palette: { ...(((ext && ext.F07) || {}).palette || {}), [key]: up } } };
}
/** the ext with the per-project override of one colour removed (back to the user / default value) */
export function projectColorClear(ext?: any, key?: any) {
  const e = { ...(ext || {}) };
  if (LINE_KEYS.includes(key)) {
    if (e.F40 && e.F40.lines) { const l = { ...e.F40.lines }; delete l[key]; e.F40 = { ...e.F40, lines: l }; }
  } else if (e.F07 && e.F07.palette) { const p = { ...e.F07.palette }; delete p[key]; e.F07 = { ...e.F07, palette: p }; }
  return e;
}

/** The EVA / SP-trend legend. `wired` = the Gantt draws that series with the stored colour; Expenses has no series in this app, the colour is stored for it. ACWP is drawn from the F34 archive (actual cost of the applied periods). */
export const EVA_LEGEND = [
  { key: 'acwp', series: 'ACWP', def: '#1A56C8', wired: true },
  { key: 'ev', series: 'BCWP', def: '#2F6B4F', wired: true },
  { key: 'pv', series: 'BCWS', def: '#A3A3A3', wired: true },
  { key: 'dur', series: 'Duration', def: '#B4451F', wired: true },
  { key: 'exp', series: 'Expenses', def: '#D1109E', wired: false },
];

/** The CSS of the font and tabular-digits options; '' when both are at their default (nothing is injected then). */
export function workplaceCss(o?: any) {
  const out: any[] = [];
  if ((FONT_STACK as Record<string, any>)[o.font]) out.push('html body, html button, html input, html select, html textarea { font-family: ' + (FONT_STACK as Record<string, any>)[o.font] + ' !important; }');
  if (o.tabularNums) out.push('html body { font-variant-numeric: tabular-nums; }');
  return out.join('\n');
}

// ---------------------------------------------------------------- density
/** Gantt table row height: 'auto' keeps the size by activity count (26 / 22 / 19), '20' and '24' are the explicit modes */
export const densityPx = (mode?: any, nAct?: any) => (mode === '20' ? 20 : mode === '24' ? 24 : nAct <= 45 ? 26 : nAct <= 80 ? 22 : 19);
/** with Rows per cell (the Gantt setting rowsPerCell, 1 to 3) the row grows by 70 % of the base for every extra line */
export const rowHeightPx = (mode?: any, nAct?: any, rows?: any) => rowHeightFor(densityPx(mode, nAct), rows);

// ---------------------------------------------------------------- thumbnail
/**
 * The live Gantt thumbnail on the open project: the first `n` activities with their early dates from the engine's CPM, critical = total float 0
 * (the flag the Gantt itself draws), the resource strip colour of each one. -> { rows:[{id,name,wbs,S,F,critical,res,milestone}], span, ok }
 */
export function thumbRows(project?: any, o: any = {}) {
  const n = o.n || 14;
  const c = solveCPM(project);
  if (!c || !c.ok) return { rows: [], span: 0, ok: false };
  const rows: any[] = [];
  for (const a of project.activities) {
    if (rows.length >= n) break;
    rows.push({ id: a.id, name: a.name, S: c.S[a.id], F: c.F[a.id], critical: c.critical.has(a.id), wbs: a.wbs || '', res: Object.keys(a.req || {}), milestone: a.dur === 0 });
  }
  return { rows, span: Math.max(1, c.makespan), ok: true };
}

// ---------------------------------------------------------------- storages
/**
 * Working / baseline / portfolio over the Projects store rows (app.state.projRows).
 *   working   = the latest version of every non-archived project of yours (kind 'my')
 *   baseline  = the first version kept as the reference, for each of your projects with two or more versions
 *   portfolio = every non-archived project the portfolio screens roll up (yours and the demo catalog)
 * -> [{ key, count, items:[{ project, label }] }]
 */
export function storages(rows?: any) {
  const live = (rows || []).filter((r?: any) => !r.archived_at);
  const mine = live.filter((r?: any) => r.kind === 'my');
  const byVer = (r?: any) => [...(r.cutoffs || [])].sort((a?: any, b?: any) => a.ver - b.ver);
  const working = mine.filter((r?: any) => (r.cutoffs || []).length).map((r?: any) => { const v = byVer(r); return { project: r.name, label: v[v.length - 1].label || 'Update ' + v[v.length - 1].ver }; });
  const baseline = mine.filter((r?: any) => (r.cutoffs || []).length > 1).map((r?: any) => { const v = byVer(r)[0]; return { project: r.name, label: v.label || 'Update ' + v.ver }; });
  const portfolio = live.map((r?: any) => ({ project: r.name, label: r.kind === 'demo' ? 'demo' : 'my' }));
  return [{ key: 'working', count: working.length, items: working }, { key: 'baseline', count: baseline.length, items: baseline }, { key: 'portfolio', count: portfolio.length, items: portfolio }];
}
