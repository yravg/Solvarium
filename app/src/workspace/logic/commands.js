// The command registry (F28, SP-04-11): every command defined ONCE with id, label, menu, keys, a handler or a "not available"
// reason, and an enabled rule. The command palette, the hotkey sheet, the shortcut overlay, the key dispatcher and the View-menu
// mirror all read this list. Commands come from three places: the built-ins below (Spider's menus and hot keys, SP-17-01), the
// feature registry (workspace/features/*.js: one "open" command per screen, keyed by its hotkey) and the View menu sections
// (logic/viewMenu.js) plus the main tabs. Pure JS (the App instance is duck-typed): node tests build it on a stub app.
import { mspFinishDay } from '../../analysis/parity/mspProgress.ts';
import { tr, LOCALES } from '../../i18n/index.ts';
import { setLocale } from '../../i18n/index.ts';
import { normCombo } from './locale.ts';
import { openHelp } from '../../help/open.js';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { isoAddDays } from '../../util/dates.ts';
import { buildViewMenu } from './viewMenu.js';
import { canon, formatCombo, conflictsFor, effectiveKeys } from './keys.js';
import { getQuick } from './quick.js';
import * as O from './appOps.js';
import { GROUPS, CMD_LABELS } from './commandLabels.ts';
import { PRESETS } from './presets.js';
import { canOpen } from '../registry.js';
import { lockOf } from './editions.js';
import { getDocTabs, compareTarget, openBeside } from './docTabs.js';
import { compareTargetForProject } from './compareVersion.ts';
import { applyBuiltin } from './presetOps.js';
import { withAliases } from './paletteAliases.ts';
import { NA_TEXT, PLAT, ROW_REASON, kid } from './rowTexts.ts';
import { readRibbon, setRibbon } from './ribbonPref.js';
import { capLockReason } from './editions.js';
import { firstLookOn, setFirstLookOn } from '../../agent/firstLookOn.ts';
import { calcState } from './calcState.ts';

const label = (id, vals) => tr('ws.cmd.' + kid(id), vals);
const mk = (o) => ({ keys: [], status: 'built', ...o });

// Why a command cannot run now (null = it can): the palette greys the row and shows this text.
const needEdit = (app) => (O.canEditNow(app) ? null : tr('ws.cmd.reason_viewer'));
const needRoom = (app) => capLockReason(app.project) || null; // E-03: over the edition cap the tools that add or change stay listed and say why
const needProject = (app) => (app.project ? null : tr('ws.cmd.reason_noproject'));
const both = (...fs) => (app) => { for (const f of fs) { const r = f(app); if (r) return r; } return null; };
const needFavourite = (app) => (app.wsApi && app.wsApi().prefs('F71').get('fav', '') ? null : tr('ws.s5.n_fav_off')); // the favourite is a pref of F71 (logic/scriptRun.js scriptState); the role is checked by the run
const needSel = (app) => (O.selIds(app).length ? null : tr('ws.cmd.reason_nosel'));
const needGantt = (app) => (app.state.tab === 'gantt' ? null : tr('ws.cmd.reason_gantt'));
const needFloat = (app) => ((app.state.ws && app.state.ws.groups || []).some(g => g.mode === 'float' && !g.min) ? null : tr('ws.bar.no_windows'));

// the Gantt cell last clicked (state.gtFillCell) is the target of the cell commands, like the ribbon's Fill down
const needCell = (app) => (app.gtFillReady && app.gtFillReady() ? null : tr('ws.w60.reason_cell'));
const goTab = (app, tab) => app.setState({ tab, menu: null });
const SUB_SCREENS = [['risk', 'weather'], ['forensics', 'tia'], ['forensics', 'windows'], ['forensics', 'eot'], ['forensics', 'compare'], ['assurance', 'quality'], ['projects', 'portfolio']];
const na = (id, group, keys, reason) => mk({ id, group, keys, status: 'na', reason, run: null });

// ---------- Gantt edit API commands (state/ganttEdit.js): the key does what the cell / area menu does ----------
function newPhaseAt(app, below) {
  const id = O.selIds(app)[0];
  if (app._gtEd) app._gtEd.commitNewPhase(below ? { id, below } : id ? { id } : {});
}
function filterValue(app) {
  const c = app.state.gtFillCell;
  Promise.resolve(app._gtEd && app._gtEd.filterValue(c.id, c.col)).then(r => { if (r && r.label && app.wsToast) app.wsToast(r.label); });
}
function hideSelected(app) {
  const sel = new Set(O.selIds(app)), rest = O.allIds(app).filter(id => !sel.has(id));
  if (!rest.length) { app.toastUndo(tr('ws.w60.hide_all')); return; }
  app.showInGantt(rest, tr('ws.w60.hide_label', { n: sel.size }));
}

// ---------- WBS expand / collapse (the Gantt's expandLevel / collapsed settings) ----------
const gtLevel = (app, n) => { goTab(app, 'gantt'); app.setState(s => ({ gantt: { ...(s.gantt || {}), expandLevel: n, collapsed: {} } })); };
const gtInvert = (app) => app.gtCollapseCmd('invert'); // the F39 command: the selected phase only, every phase when none is selected

const SORT_CYCLE = ['sd', 'fd', 'tf', 'id'];
function cycleSort(app) {
  const g = app.state.gantt || {}, i = SORT_CYCLE.indexOf(g.sortKey);
  goTab(app, 'gantt');
  app.gtSet('sortKey', SORT_CYCLE[(i + 1) % SORT_CYCLE.length]);
}

function saveVersion(app) {
  const a = app.projActive && app.projActive();
  // WF-T04: a schedule that is not stored yet (a Home import, a file opened) is filed as a project, dated by its data date (state/projects.js)
  if (!a) { if (app.projSaveOpen) app.projSaveOpen(); else app.toastUndo(tr('ws.cmd.reason_nosaved')); return; }
  Promise.resolve(app.projSaveVersion(a.cutoff.id)).then(c => { if (c) app.toastUndo(tr('ws.op.saved', { v: c.label })); });
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function expandDurationUnit(unit, n) {
  const one = Number(n) === 1;
  if (unit === 'wd') return one ? 'working day' : 'working days';
  if (unit === 'd') return one ? 'calendar day' : 'calendar days';
  if (unit === 'h') return one ? 'hour' : 'hours';
  return unit || (one ? 'working day' : 'working days');
}
export function formatFinishDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  const mo = MONTHS[Number(m[2]) - 1];
  return mo ? `${Number(m[3])} ${mo} ${m[1]}` : '';
}
export function formatCpmToast({ span, unit, finishDate, warnings = 0 }) {
  const u = expandDurationUnit(unit, span);
  const w = Number(warnings) || 0;
  const wLabel = w === 1 ? '1 warning' : `${w} warnings`;
  if (finishDate) {
    return tr('ws.op.cpm_date', { date: finishDate, n: span, u, w: wLabel });
  }
  return tr('ws.op.cpm', { n: span, u, w: wLabel });
}
function cpm(app) {
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  app.setState(s => ({ display: 'cpm', anim: { ...s.anim, phase: 'idle', playing: false } }));
  const c = app.baseline;
  const span = c && app.span ? app.span(c) : '';
  const unit = app.unit ? app.unit() : 'wd';
  const longUnit = expandDurationUnit(unit, span);
  const baseIso = app.project && (app.project.startDate || app.project.dataDate);
  const calDays = c && c.makespan != null ? c.makespan : null;
  const finishIso = baseIso && calDays != null ? isoAddDays(baseIso, mspFinishDay(app.project, c)) : '';
  const finishDate = formatFinishDate(finishIso);
  const finish = finishDate ? `${finishDate} (${span} ${longUnit})` : (span !== '' ? `${span} ${longUnit}`.trim() : null);
  const warnings = (c && Array.isArray(c.warnings) ? c.warnings.length : 0);
  const ms = Math.max(0, Math.round((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0));
  calcState.calculated({ kind: 'cpm', ms, n: app.project && app.project.activities ? app.project.activities.length : null, finish });
  if (c) app.toastUndo(formatCpmToast({ span, unit, finishDate, warnings }));
  try {
    const api = app.wsApi && app.wsApi();
    if (api && api.prefs && api.prefs('F10').get('showReports', true) && app.wsOpen) app.wsOpen('F10');
  } catch { /* no workspace host */ }
}
function level(app) { if (app.spiderOn && app.spiderOn()) app.spiderLevelRun({}); else app.runLevel(true); }
function costs(app) { goTab(app, 'timecost'); }
function peaks(app) { goTab(app, 'gantt'); app.setState(s => ({ gantt: { ...(s.gantt || {}), view: 'res' } })); }
function editCell(app) {
  const ids = O.selIds(app);
  if (ids.length !== 1) return;
  goTab(app, 'data');
  let tries = 0;
  const go = () => { const el = typeof document !== 'undefined' && document.querySelector('[data-testid="dur-' + ids[0] + '"]'); if (el) { el.focus(); el.select && el.select(); } else if (++tries < 8) setTimeout(go, 60); };
  setTimeout(go, 30);
}
function copyTotal(app) {
  const ids = O.selIds(app);
  const s = sumText(app, ids);
  try { if (navigator.clipboard) navigator.clipboard.writeText(s.text).catch(() => {}); } catch { /* clipboard blocked */ }
  app.toastUndo(tr('ws.op.total_copied', { text: s.text }));
}
export function sumText(app, ids) {
  const p = app.project, s = ids.length ? ids : [];
  let n = 0, wd = 0; const set = new Set(s);
  for (const a of p.activities) if (set.has(a.id)) { n++; wd += a.dur || 0; }
  return { n, wd, text: tr('ws.sum.chip', { n, wd, unit: expandDurationUnit(app.unit ? app.unit() : 'wd', wd) }) };
}

// ---------- Spider 17.6, row by row ----------
// n: row number in the Spider table; keys: Spider's keys; cmds: the command ids that realise it; status built | alt (a browser-reserved
// key, the cmds carry the alternative) | na (reason). A test walks this table against the registry and the key map (KEY-001).
export const SPIDER_ROWS = [
  { n: 1, keys: ['F1'], cmds: ['help'], status: 'built' },
  { n: 2, keys: ['Ctrl+S'], cmds: ['save-version'], status: 'built' },
  { n: 3, keys: ['F3', 'Ctrl+N'], cmds: ['find-next', 'find-prev'], status: 'alt', alt: ['F3', 'Shift+F3'] },
  { n: 4, keys: ['Ctrl+O', 'F12'], cmds: ['open-storage'], status: 'built' },
  { n: 5, keys: ['F4'], cmds: ['import-text'], status: 'built' }, // A-04: the F13 'Import from text' tab
  { n: 6, keys: ['Ctrl+Shift+O', 'Ctrl+F12'], cmds: ['open-file'], status: 'built' },
  { n: 7, keys: ['F5'], cmds: ['maximise'], status: 'alt', alt: ['Alt+Shift+Enter'] },
  { n: 8, keys: ['Ctrl+P'], cmds: ['print-preview'], status: 'built' },
  { n: 9, keys: ['Shift+F5', 'Ctrl+F5'], cmds: ['windows-all'], status: 'built' },
  { n: 10, keys: ['Ctrl+Z', 'Alt+BkSp'], cmds: ['undo'], status: 'built' },
  { n: 11, keys: ['F6', 'Ctrl+F6'], cmds: ['next-view', 'prev-view'], status: 'built' },
  { n: 12, keys: ['Ctrl+A'], cmds: ['select-all'], status: 'built' },
  { n: 13, keys: ['F7', 'Ctrl+F'], cmds: ['find'], status: 'built' },
  { n: 14, keys: ['Ctrl+C', 'Ctrl+Ins'], cmds: ['copy'], status: 'built' },
  { n: 15, keys: ['F8'], cmds: ['costs'], status: 'built' },
  { n: 16, keys: ['Ctrl+V', 'Shift+Ins'], cmds: ['paste'], status: 'built' },
  { n: 17, keys: ['Ctrl+F8'], cmds: ['peaks'], status: 'built' },
  { n: 18, keys: ['Ctrl+D', 'Ctrl+Shift+Ins'], cmds: ['duplicate'], status: 'built' },
  { n: 19, keys: ['F9'], cmds: ['cpm'], status: 'built' },
  { n: 20, keys: ['Ctrl+X', 'Shift+Del'], cmds: ['cut'], status: 'built' },
  { n: 21, keys: ['Ctrl+F9'], cmds: ['level'], status: 'built' },
  { n: 22, keys: ['Ctrl+W'], cmds: ['autofit'], status: 'alt', alt: ['Alt+W'] },
  { n: 23, keys: ['F10'], cmds: ['script'], status: 'built' },
  { n: 24, keys: ['Ctrl+Shift+W'], cmds: ['autofit-all'], status: 'alt', alt: ['Alt+Shift+W'] },
  { n: 25, keys: ['Shift+F10'], cmds: ['context-menu'], status: 'built' },
  { n: 26, keys: ['Ctrl+M'], cmds: ['materials'], status: 'built' },
  { n: 27, keys: ['F11'], cmds: ['main-window'], status: 'built' },
  { n: 28, keys: ['Ctrl+Shift+C'], cmds: ['copy-total'], status: 'built' },
  { n: 29, keys: ['Ins'], cmds: ['insert-row'], status: 'built' },
  { n: 30, keys: ['Ctrl+Plus', 'Ctrl+Minus'], cmds: ['wbs-expand-all', 'wbs-collapse-all'], status: 'alt', alt: ['Alt+Plus', 'Alt+Minus'] },
  { n: 31, keys: ['Del'], cmds: ['delete-rows'], status: 'built' },
  { n: 32, keys: ['Ctrl+Shift+Plus'], cmds: ['wbs-next-level'], status: 'alt', alt: ['Ctrl+Alt+Plus'] },
  { n: 33, keys: ['Alt+Ins'], cmds: ['new-phase'], status: 'built' },
  { n: 34, keys: ['Ctrl+Star'], cmds: ['wbs-invert'], status: 'built' },
  { n: 35, keys: ['Ctrl+Alt+Ins'], cmds: ['new-phase-below'], status: 'built' },
  { n: 36, keys: ['Alt+1'], cmds: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => 'wbs-level-' + i), status: 'built', range: 9 },
  { n: 37, keys: ['Alt+R'], cmds: ['formulas'], status: 'built' },
  { n: 38, keys: ['Shift+Alt+1'], cmds: ['wbs-level-sel'], status: 'na', range: 9 },
  { n: 39, keys: ['Alt+F'], cmds: ['filter'], status: 'built' },
  { n: 40, keys: ['Alt+O'], cmds: ['sort'], status: 'built' },
  { n: 41, keys: ['Alt+V'], cmds: ['filter-value'], status: 'built' },
  { n: 42, keys: ['Alt+Shift+O'], cmds: ['sort-clear'], status: 'built' },
  { n: 43, keys: ['Alt+S'], cmds: ['filter-selection'], status: 'built' },
  { n: 44, keys: ['Alt+D'], cmds: ['distribute'], status: 'built' },
  { n: 45, keys: ['Alt+H'], cmds: ['hide-selected'], status: 'built' },
  { n: 46, keys: ['Alt+C'], cmds: ['filter-clear'], status: 'built' },
  { n: 47, keys: ['Alt+I'], cmds: ['filter-invert'], status: 'alt', alt: ['Ctrl+Alt+I'] },
  { n: 48, keys: ['Alt+X', 'Alt+F4'], cmds: ['exit'], status: 'na', via: 'close-project' }, // A-04: a user binding of Alt+X to Close project turns the row into an alternative
  { n: 49, keys: ['Alt+Shift+E', 'Alt+Shift+R'], cmds: ['lang-en', 'lang-ru'], status: 'built' },
  { n: 50, keys: ['Shift+wheel'], cmds: [], status: 'built', native: true },
  { n: 51, keys: ['Enter', 'F2'], cmds: ['edit-cell'], status: 'alt', alt: ['Enter'] },
  { n: 52, keys: ['Dbl-click column border'], cmds: [], status: 'na', native: true },
];

const naText = (id) => (NA_TEXT[id] ? tr('ws.na.' + kid(id)) : '');

// ---------- the built-in commands ----------
function builtins() {
  const wbsLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => mk({
    id: 'wbs-level-' + n, group: 'rows', keys: ['Alt+' + n], labelOf: () => label('wbs-level', { n }), spiderRow: 36,
    run: (app) => gtLevel(app, n),
  }));
  const wbsLevelsSel = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => mk({
    id: 'wbs-level-sel-' + n, group: 'rows', labelOf: () => label('wbs-level-sel', { n }), spiderRow: 38,
    run: (app) => { goTab(app, 'gantt'); app.gtCollapseCmd({ level: n, selected: true }); }, enabled: needProject, onlyTab: 'gantt', // the F39 command: level N for the selected phase only; the key works on the Gantt only (elsewhere Shift+Alt+1..7 still open the header groups)
  }));
  return [
    // File
    mk({ id: 'save-version', group: 'file', keys: ['Ctrl+S'], run: saveVersion, enabled: both(needRoom, needProject, needEdit) }),
    mk({ id: 'open-storage', group: 'file', keys: ['Ctrl+O', 'F12'], run: (app) => goTab(app, 'projects') }),
    mk({ id: 'open-file', group: 'file', keys: ['Ctrl+Shift+O', 'Ctrl+F12'], run: (app) => { if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click(); }, enabled: needEdit }),
    mk({ id: 'print-preview', group: 'file', keys: ['Ctrl+P'], run: (app) => app.wsOpen('F47', { tab: 'print' }) }), // GNT-007: the F47 print preview (page setup, layout, filter)
    mk({ id: 'import-text', group: 'file', keys: ['F4'], run: (app) => app.wsOpen('F16', { textOpen: true }), enabled: needProject }), // A-04 / I-03: F4 opens the one Import from text dialog (F16, column map + review); it opens for a viewer too, its Import is off
    na('exit', 'file', ['Alt+X', 'Alt+F4'], naText('exit')),
    mk({ id: 'close-project', group: 'file', run: (app) => app.wsCloseProject(), enabled: needProject }), // unbound by default; F28 offers Alt+X for it (A-04)
    mk({ id: 'lang-en', group: 'file', keys: ['Alt+Shift+E'], run: () => setLocale('en') }),
    mk({ id: 'lang-ru', group: 'file', keys: ['Alt+Shift+R'], run: () => setLocale('ru') }),
    mk({ id: 'lang-id', group: 'file', keys: ['Alt+Shift+I'], keywords: ['english', 'indonesia', 'bahasa', 'inggris', 'language'], run: () => setLocale('id') }),
    // Edit
    mk({ id: 'undo', group: 'edit', keys: ['Ctrl+Z', 'Alt+BkSp'], run: (app) => app.undo(), enabled: (app) => (app._undo ? null : tr('ws.cmd.reason_noundo')) }),
    mk({ id: 'select-all', group: 'edit', keys: ['Ctrl+A'], run: (app) => O.setSel(app, O.allIds(app)), enabled: needProject, plainOnly: true }),
    mk({ id: 'clear-selection', group: 'edit', run: (app) => O.setSel(app, []), enabled: needSel, keywords: ['deselect', 'select none', 'clear selection', 'hilangkan pilihan', 'bersihkan pilihan'] }),
    mk({ id: 'copy', group: 'edit', keys: ['Ctrl+C', 'Ctrl+Ins'], run: O.copyRows, enabled: needSel, plainOnly: true }),
    mk({ id: 'cut', group: 'edit', keys: ['Ctrl+X', 'Shift+Del'], run: O.cutRows, enabled: both(needEdit, needSel), plainOnly: true }),
    mk({ id: 'paste', group: 'edit', keys: ['Ctrl+V', 'Shift+Ins'], run: O.pasteRows, enabled: both(needRoom, needEdit, (app) => (O.clipboardCount() ? null : tr('ws.cmd.reason_clip'))), plainOnly: true }),
    mk({ id: 'duplicate', group: 'edit', keys: ['Ctrl+D', 'Ctrl+Shift+Ins'], run: O.duplicateRows, enabled: both(needRoom, needEdit, needSel), plainOnly: true }),
    mk({ id: 'insert-row', group: 'edit', keys: ['Ins'], run: O.insertRow, enabled: both(needRoom, needEdit, needProject), plainOnly: true }),
    mk({ id: 'delete-rows', group: 'edit', keys: ['Del'], run: O.deleteRows, enabled: both(needEdit, needSel), plainOnly: true }),
    mk({ id: 'find', group: 'edit', keys: ['F7', 'Ctrl+F'], run: () => getQuick().open('find'), enabled: needProject }),
    mk({ id: 'find-next', group: 'edit', keys: ['F3'], run: () => findStep(1), enabled: needProject }),
    mk({ id: 'find-prev', group: 'edit', keys: ['Shift+F3'], run: () => findStep(-1), enabled: needProject }),
    mk({ id: 'goto', group: 'edit', keys: ['Ctrl+G'], run: () => getQuick().open('goto'), enabled: needProject }),
    mk({ id: 'edit-cell', group: 'edit', keys: ['Enter'], run: editCell, enabled: both(needRoom, needEdit, (app) => (O.selIds(app).length === 1 ? null : tr('ws.cmd.reason_one'))), plainOnly: true }),
    mk({ id: 'copy-total', group: 'edit', keys: ['Ctrl+Shift+C'], run: copyTotal, enabled: needSel, plainOnly: true }),
    mk({ id: 'context-menu', group: 'edit', keys: ['Shift+F10'], run: (app) => { const fn = getQuick().hooks.rowMenuAt; if (fn) fn(app); }, enabled: needProject }),
    mk({ id: 'row-up', group: 'edit', keys: ['Ctrl+Shift+Up'], run: (app) => O.moveRowsBy(app, -1), enabled: both(needEdit, needSel), plainOnly: true }),
    mk({ id: 'row-down', group: 'edit', keys: ['Ctrl+Shift+Down'], run: (app) => O.moveRowsBy(app, 1), enabled: both(needEdit, needSel), plainOnly: true }),
    mk({ id: 'link-selected', group: 'edit', keys: ['Ctrl+L'], run: O.linkRows, enabled: both(needRoom, needEdit, (app) => (O.selIds(app).length >= 2 ? null : tr('ws.cmd.reason_two'))) }),
    mk({ id: 'unlink-selected', group: 'edit', keys: ['Ctrl+Shift+L'], run: O.unlinkRows, enabled: both(needRoom, needEdit, (app) => (O.selIds(app).length >= 2 ? null : tr('ws.cmd.reason_two'))) }),
    // Calculate
    mk({ id: 'cpm', group: 'calc', keys: ['F9'], run: cpm, enabled: needProject }),
    mk({ id: 'level', group: 'calc', keys: ['Ctrl+F9'], run: level, enabled: needProject }),
    mk({ id: 'costs', group: 'calc', keys: ['F8'], run: costs, enabled: needProject }),
    mk({ id: 'peaks', group: 'calc', keys: ['Ctrl+F8'], run: peaks, enabled: needProject }),
    mk({ id: 'optimize', group: 'calc', run: (app) => app.runOptimize(), enabled: both(needProject, needEdit) }),
    mk({ id: 'formulas', group: 'calc', keys: ['Alt+R'], run: (app) => app.wsOpen('F32') }),
    mk({ id: 'script', group: 'calc', keys: ['F10'], run: (app) => app.wsOpen('F71', { run: { fav: true }, nonce: Date.now() }), enabled: both(needProject, needFavourite) }), // S-05: F10 runs the starred script from anywhere (F71 runs it itself when it has focus, QuickCore); F30 is Alt+J
    mk({ id: 'materials', group: 'calc', keys: ['Ctrl+M'], owner: 'shell', run: null }), // Ctrl+M toggles the Gantt material rows (shell/keys.js)
    // Rows and filter
    mk({ id: 'autofit', group: 'rows', keys: ['Alt+W'], run: (app) => app._gtEd && app._gtEd.autofitCol(app.state.gtFillCell.col), enabled: needCell }), // Ctrl+W is the browser's
    mk({ id: 'autofit-all', group: 'rows', keys: ['Alt+Shift+W'], run: (app) => app.setState(s => ({ gantt: { ...(s.gantt || {}), colW: {} } })), enabled: both(needProject, needGantt) }), // Ctrl+Shift+W is the browser's
    mk({ id: 'new-phase', group: 'rows', keys: ['Alt+Ins'], run: (app) => newPhaseAt(app, false), enabled: both(needEdit, needGantt) }),
    mk({ id: 'new-phase-below', group: 'rows', keys: ['Ctrl+Alt+Ins'], run: (app) => newPhaseAt(app, true), enabled: both(needEdit, needGantt, needSel) }),
    na('wbs-level-sel', 'rows', ['Shift+Alt+1'], naText('wbs-level-sel')),
    ...wbsLevelsSel, // A-04: no default key; the Spider hotkey scheme binds Shift+Alt+1..9 (keys.js SPIDER_SCHEME_KEYS)
    ...wbsLevels,
    mk({ id: 'wbs-expand-all', group: 'rows', keys: ['Alt+Plus'], run: (app) => gtLevel(app, 12) }),
    mk({ id: 'wbs-collapse-all', group: 'rows', keys: ['Alt+Minus'], run: (app) => gtLevel(app, 1) }),
    mk({ id: 'wbs-next-level', group: 'rows', keys: ['Ctrl+Alt+Plus'], run: (app) => { const g = app.state.gantt || {}; gtLevel(app, Math.min(12, (g.expandLevel || 1) + 1)); } }),
    mk({ id: 'wbs-invert', group: 'rows', keys: ['Ctrl+Star'], run: gtInvert, enabled: needProject }),
    mk({ id: 'filter', group: 'rows', keys: ['Alt+F'], run: (app) => { goTab(app, 'gantt'); app.gtOpenPanel(); app.gtSetTab('rows'); } }),
    mk({ id: 'critical-path', group: 'rows', run: (app) => { goTab(app, 'gantt'); if (app.gtApplyLayout) app.gtApplyLayout('b:critical'); }, enabled: needProject }), // UX-15: the built-in Critical path layout
    mk({ id: 'filter-clear', group: 'rows', keys: ['Alt+C'], run: O.clearFilter }),
    mk({ id: 'driving-path', group: 'rows', run: O.showDrivingPath, enabled: (app) => (O.selIds(app).length === 1 ? null : tr('ws.lr.need_one')) }),
    mk({ id: 'filter-selection', group: 'rows', keys: ['Alt+S'], run: O.filterToSelection, enabled: needSel }),
    mk({ id: 'filter-invert', group: 'rows', keys: ['Ctrl+Alt+I'], run: (app) => { goTab(app, 'gantt'); app.gtSet('invertFilter', !(app.state.gantt || {}).invertFilter); }, enabled: needProject }), // Alt+I is the inspector (shell keys)
    mk({ id: 'filter-value', group: 'rows', keys: ['Alt+V'], run: filterValue, enabled: needCell }),
    mk({ id: 'hide-selected', group: 'rows', keys: ['Alt+H'], run: hideSelected, enabled: needSel }),
    mk({ id: 'distribute', group: 'rows', keys: ['Alt+D'], run: (app) => app.gtFillDown(), enabled: both(needEdit, needCell) }),
    mk({ id: 'sort', group: 'rows', keys: ['Alt+O'], run: cycleSort, enabled: needProject }),
    mk({ id: 'sort-clear', group: 'rows', keys: ['Alt+Shift+O'], run: (app) => app.gtSet('sortKey', null), enabled: needProject }),
    // FEAT-04: show / hide the dates of the imported P6 file (on by default)
    mk({ id: 'p6-dates', group: 'view', run: (app) => app.p6DatesToggle(), enabled: (app) => (app.p6DatesHas && app.p6DatesHas() ? null : tr('ws.p6d.reason_none')), keywords: ['p6 dates', 'p6 exact', 'primavera dates', 'tanggal p6', 'show p6', 'hide p6'] }),
    // Window and help
    mk({ id: 'palette', group: 'window', keys: ['Ctrl+K', 'Ctrl+Shift+P'], covers: 'F28', run: () => getQuick().toggle('palette') }),
    mk({ id: 'hotkeys', group: 'help', run: (app) => app.wsOpen('F28') }),
    mk({ id: 'shortcut-overlay', group: 'help', keys: ['?'], run: () => getQuick().toggle('overlay'), plainOnly: true }),
    mk({ id: 'focus-mode', group: 'window', keys: ['Ctrl+Alt+F'], run: () => getQuick().focus() }), // F11 is Spider's Main window
    mk({ id: 'fold-header', group: 'window', run: () => getQuick().chromeMin() }), // the title-row chevron; Focus also hides that row
    mk({ id: 'fold-ribbon', group: 'window', keys: ['Ctrl+F1'], run: () => setRibbon({ collapsed: !readRibbon().collapsed }) }), // the Fold button's key (tab row)
    mk({ id: 'back', group: 'window', keys: ['Alt+Left'], run: () => { const h = getQuick().hooks.navStep; if (h) h(-1); } }), // Alt+Left is read by the dispatcher itself (a window in focus keeps it for snapping); a remapped key comes here
    mk({ id: 'forward', group: 'window', keys: ['Alt+Right'], run: () => { const h = getQuick().hooks.navStep; if (h) h(1); } }),
    mk({ id: 'help', group: 'help', keys: ['F1'], run: () => { const h = getQuick().hooks.helpAt; if (h) h(); else openHelp('help'); } }),
    mk({ id: 'whats-new', group: 'help', run: () => openHelp('notes') }),
    mk({ id: 'first-look-toggle', group: 'view', run: (app) => setFirstLookOn(app, !firstLookOn()), keywords: ['skedy', 'first look', 'insights', 'suggestions', 'pandangan pertama'] }), // Skedy's first look on open (agent/firstLook.js), the shared on / off setting
    mk({ id: 'updates-tour', group: 'help', run: (app) => app.wsOpen('F102'), keywords: ['updates', 'tour', 'walk through', 'coming soon', 'release'] }),
    mk({ id: 'how-to-center', group: 'help', run: (app) => app.wsOpen('F220'), keywords: ['how-to', 'guide', 'user guide', 'planner', 'glossary', 'help', 'p6', 'spider', 'ms project'] }),
    mk({ id: 'practice-lessons', group: 'help', run: (app) => app.wsOpen('F221'), keywords: ['learn', 'practice', 'lessons', 'sandbox', 'hands-on', 'training', 'tutorial', 'f221'] }),
    mk({ id: 'planner-glossary', group: 'help', run: () => openGlossaryDrawer(), keywords: ['glossary', 'p6', 'primavera', 'ms project', 'msp', 'spider', 'terms', 'dictionary', 'translate', 'f-number', 'slack', 'float'] }),
    mk({ id: 'data-transfer', group: 'data', run: (app) => app.wsOpen('F103'), keywords: ['transfer', 'linking fields', 'document', 'reference book'] }),
    mk({ id: 'split-compare', group: 'window', run: (app) => { const a = app.projActive && app.projActive(), dt = getDocTabs(app.wsUser ? app.wsUser() : 'local'), t = a && (compareTarget(dt, a.cutoff.id) || compareTargetForProject(a.project, a.cutoff.id, dt.baselineOf(a.project.id, a.cutoff.id))); if (t != null) openBeside(app, '$cur', t); }, enabled: (app) => { const a = app.projActive && app.projActive(), dt = getDocTabs(app.wsUser ? app.wsUser() : 'local'); return a && (compareTarget(dt, a.cutoff.id) != null || compareTargetForProject(a.project, a.cutoff.id, dt.baselineOf(a.project.id, a.cutoff.id)) != null) ? null : tr('ws.dt.m_need2'); } }),
    mk({ id: 'close-all-windows', group: 'window', run: (app) => app.wsCloseAll(), enabled: (app) => (Object.keys((app.state.ws && app.state.ws.wins) || {}).length ? null : tr('ws.bar.no_windows')) }), // UX-13
    mk({ id: 'window-cascade', group: 'window', run: (app) => app.wsArrange('cascade'), enabled: needFloat }), // APP-004
    mk({ id: 'window-tile', group: 'window', run: (app) => app.wsArrange('tile'), enabled: needFloat }),
    mk({ id: 'main-window', group: 'window', keys: ['F11'], owner: 'shell', run: (app) => goTab(app, 'projects') }), // Spider: F11 returns to the main window (the tree of projects)
    mk({ id: 'windows-all', group: 'window', keys: ['Shift+F5', 'Ctrl+F5'], run: (app) => app.wsOpen('U02') }),
    mk({ id: 'project-window', group: 'window', keys: ['F2', 'Ctrl+Alt+U'], covers: 'U01', owner: 'shell', run: (app) => app.wsOpen('U01') }),
    mk({ id: 'next-view', group: 'window', keys: ['F6'], owner: 'shell', run: null }),
    mk({ id: 'prev-view', group: 'window', keys: ['Ctrl+F6', 'Shift+F6'], owner: 'shell', run: null }),
    mk({ id: 'maximise', group: 'window', keys: ['Alt+Shift+Enter'], owner: 'shell', run: null }),
  ];
}

// "Find next / previous": the Find bar (QuickAccess) owns the match list and registers hooks.findStep.
function findStep(dir) { const h = getQuick().hooks; if (h.findStep) h.findStep(dir); else getQuick().open('find'); }

// Spider rows whose keys the dispatcher must never take while a modal text field is focused are flagged `plainOnly` above: they act
// on rows, so typing in an input keeps them (Ctrl+A in a text box selects the text).

// Default keys of a built-in command (the tips name them without building the whole registry).
let bk = null;
export const builtinKeys = (id) => { bk = bk || new Map(builtins().map(c => [c.id, c.keys])); return bk.get(id) || []; };

export function buildCommands(ctx) {
  const { app, features = [], views = null, role = 'planner', projects = [] } = ctx;
  const out = [];
  for (const c of builtins()) {
    // T-17-14 (UX-19): a built-in is found by its English and its Indonesian label whatever the UI language
    out.push({ ...c, label: c.labelOf ? c.labelOf() : label(c.id), groupLabel: tr('ws.grp.' + c.group), kind: 'cmd', reason: c.status === 'na' ? naText(c.id) : '', keywords: [...(c.keywords || []), ...(CMD_LABELS[c.id] || [])] });
  }
  // every feature screen: open it (its hotkey is the key); minRole / gated state decide enabled
  const rank = { viewer: 0, planner: 1, admin: 2 };
  const covered = new Set(out.map(c => c.covers).filter(Boolean)); // a built-in already carries these screens' keys (F2, Ctrl+K)
  // a screen whose hotkey is Spider's own key of a built-in command (F9 calculate, Ctrl+F9 level, Ctrl+O ...): the command keeps the key (Spider semantics),
  // the screen is opened from the palette; it carries no second binding, so the sheet has no duplicate and a key never does two things
  const taken = new Set(out.flatMap(c => c.keys || []).map(canon));
  for (const f of features) {
    let why = null, lock = null;
    if (f.state === 'gated') why = (f.gate && f.gate.reason) || tr('ws.cmd.reason_gated');
    else if ((rank[role] || 0) < (rank[f.minRole] || 0)) why = tr('ws.cmd.reason_role', { role: f.minRole });
    else { const g = canOpen(f, role); if (!g.ok) { if (g.edition) lock = lockOf(f.id, f.name); if (!lock) why = g.reason; } } // W-58: the edition gate; E-01: a locked row stays enabled and opens the locked screen
    out.push(mk({
      ...(lock ? { lock } : {}), id: 'open:' + f.id, kind: 'feature', featureId: f.id, label: f.name, group: 'screens', groupLabel: tr('ws.grp.screens'), keys: f.hotkey && !covered.has(f.id) && !taken.has(canon(f.hotkey)) ? [canon(f.hotkey)] : [], sharedKey: f.hotkey && !covered.has(f.id) && taken.has(canon(f.hotkey)) ? canon(f.hotkey) : '',
      keywords: [f.id, ...(f.keywords || [])], run: (a) => a.wsOpen(f.id), enabled: () => why, owner: f.id === 'U01' ? 'shell' : f.id === 'F28' ? 'quick' : null,
    }));
  }
  // main tabs ("Go to view")
  const tabs = views || [];
  for (const t of tabs) out.push(mk({ id: 'tab:' + t.key, kind: 'tab', label: t.label, group: 'tabs', groupLabel: tr('ws.grp.tabs'), keys: [], run: (a) => goTab(a, t.key) }));
  // AUD2-D5 / D6: screens inside an analysis area, reached by name and by the planner words of paletteAliases.js
  for (const [tab, sub] of SUB_SCREENS) if (tabs.some(t => t.key === tab)) out.push(mk({ id: 'sub:' + tab + '.' + sub, kind: 'tab', label: tr('shell.area_' + tab) + ' › ' + tr('shell.sub_' + tab + '_' + sub), group: 'tabs', groupLabel: tr('ws.grp.tabs'), keys: [], run: (a) => a.setState(s => ({ tab, menu: null, sub: { ...s.sub, [tab]: sub } })) }));
  // workspace presets (U09): one command per preset
  for (const p of PRESETS) out.push(mk({ id: 'preset:' + p.id, kind: 'preset', label: tr('ws.ps.cmd', { name: tr('ws.ps.p_' + p.id) }), group: 'window', groupLabel: tr('ws.grp.window'), keys: [], keywords: ['preset', 'workspace', 'role'], run: (a) => applyBuiltin(a, p.id) }));
  // saved projects ("Open from storage"): the palette reaches them by code or name
  for (const r of projects.slice(0, 40)) out.push(mk({ id: 'proj:' + r.id, kind: 'project', label: tr('ws.pal.open_project', { code: r.code, name: r.name }), group: 'file', groupLabel: tr('ws.grp.file'), keys: [], keywords: [r.code, r.name], run: (a) => a.projRequestOpen(r) }));
  // View menu items (windows, layouts, panels): mirrored, except the tab list which is the block above
  try {
    for (const sec of buildViewMenu({ app, t: tr, views: tabs })) {
      if (sec.id === 'views') continue;
      for (const it of sec.items) out.push(mk({ id: 'view:' + it.key, kind: 'view', label: it.label, group: 'view', groupLabel: tr('ws.grp.view') + ' › ' + sec.title, keys: [], run: () => it.onClick && it.onClick(), enabled: () => (it.disabled ? (it.reason || tr('ws.cmd.reason_na')) : null) }));
    }
  } catch { /* the View menu never blocks the palette */ }
  return withAliases(out);
}

// Enabled state of one command now: { ok, reason }.
export { stateOf } from './tips.js'; // lives with the tip logic so the eager tooltip code does not pull this registry in

// ---------- palette search ----------
// Ranked: label prefix > word prefix > contains > group / keyword / key match. Empty query -> [] (the palette shows recents then groups).
export function searchCommands(cmds, query, platform = 'win') {
  const toks = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const out = [];
  for (const c of cmds) {
    const name = String(c.label || '').toLowerCase();
    const fid = c.featureId ? String(c.featureId).toLowerCase() : '';
    const kws = (c.keywords || []).map(k => String(k).toLowerCase());
    const words = name.split(/[^a-z0-9]+/).filter(Boolean);
    const hay = [c.groupLabel, ...(c.keywords || []), ...(c.keys || []).map(k => formatCombo(k, platform))].join(' ').toLowerCase();
    let score = 0, ok = true;
    for (const t of toks) {
      const normFid = /^f(\d)$/.test(t) ? 'f0' + t[1] : t;
      if (fid && (fid === t || fid === normFid)) score += 110;
      else if (name === t) score += 100;
      else if (name.startsWith(t)) score += 60;
      else if (kws.includes(t)) score += 55;
      else if (words.some(w => w.startsWith(t))) score += 45;
      else if (name.includes(t)) score += 30;
      else if (c.aliases && c.aliases.some(a => a.includes(t))) score += 40; // planner vocabulary (paletteAliases.js)
      else if (hay.includes(t)) score += 12;
      else { ok = false; break; }
    }
    if (ok) out.push({ cmd: c, score });
  }
  return out.sort((a, b) => b.score - a.score || a.cmd.label.length - b.cmd.label.length || a.cmd.label.localeCompare(b.cmd.label));
}

// Prefixes: '>' commands only, ':' windows (feature screens) only, '@' activities of the open project. No prefix -> searchCommands, unchanged.
const PREFIX_KIND = { '>': 'cmd', ':': 'feature' };
export const paletteMode = (query) => { const s = String(query || '').trimStart(), c = s[0]; return PREFIX_KIND[c] || c === '@' ? { prefix: c, q: s.slice(1).trim() } : { prefix: '', q: String(query || '') }; };
function activityPaletteRows(project, rawQ, limit, head) {
  const q = String(rawQ || '').trim().toLowerCase(), acts = (project && project.activities) || [];
  const hit = (a) => !q || (a.id + ' ' + a.name + ' ' + (a.wbs || '')).toLowerCase().includes(q);
  const rank = (a) => {
    const id = String(a.id).toLowerCase(), nm = String(a.name || '').toLowerCase();
    return id === q ? 0 : id.startsWith(q) ? 1 : id.includes(q) ? 2 : nm.startsWith(q) ? 3 : 4;
  };
  return acts.filter(hit).sort((a, b) => rank(a) - rank(b)).slice(0, limit).map(a => ({
    ...(head ? { head } : {}),
    cmd: mk({ id: 'act:' + a.id, kind: 'activity', label: a.id + '  ' + a.name, group: 'rows', groupLabel: tr('ws.pal.p_activity') + (a.wbs ? ' › ' + a.wbs : ''), run: (app) => O.revealActivity(app, a.id, { tab: 'gantt' }) }),
  }));
}
export function searchPalette(cmds, query, platform = 'win', project = null, limit = 60) {
  const m = paletteMode(query);
  if (m.prefix === '@') return activityPaletteRows(project, m.q, limit);
  if (!m.prefix) {
    const cmdHits = searchCommands(cmds, query, platform).slice(0, limit).map(r => ({ cmd: r.cmd }));
    const q = String(query || '').trim();
    if (!q || !project || !Array.isArray(project.activities) || !project.activities.length) return cmdHits;
    const actBudget = cmdHits.length ? Math.min(20, Math.max(0, limit - cmdHits.length)) : limit;
    const actHits = actBudget ? activityPaletteRows(project, q, actBudget, tr('ws.pal.p_activity')) : [];
    return actHits.length ? [...cmdHits, ...actHits] : cmdHits;
  }
  const pool = cmds.filter(c => c.kind === PREFIX_KIND[m.prefix]);
  return (m.q ? searchCommands(pool, m.q, platform) : pool.map(cmd => ({ cmd }))).slice(0, limit).map(r => ({ cmd: r.cmd }));
}

// ---------- coverage (SP-04-11): how many commands have a handler, how many are "not available" with a reason ----------
export function coverage(cmds) {
  const real = cmds.filter(c => c.kind === 'cmd');
  const handled = real.filter(c => c.run || c.owner), unavailable = real.filter(c => !(c.run || c.owner));
  return { total: cmds.length, builtins: real.length, handled: handled.length, unavailable: unavailable.length, missingReason: unavailable.filter(c => !c.reason).map(c => c.id), reasons: unavailable.map(c => ({ id: c.id, reason: c.reason })) };
}

// ---------- the hotkey sheet: Spider's 52 rows in 17.6 order with the live status ----------
const SEL_CMDS = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'wbs-level-sel-' + n);
export function sheetRows(cmds, keymap, platform = 'win') {
  const byId = new Map(cmds.map(c => [c.id, c]));
  const fmt = (list) => list.map(k => formatCombo(k, platform)).join(' / ');
  const spider = !!(keymap && keymap.scheme && keymap.scheme() === 'spider');
  return SPIDER_ROWS.map(r0 => {
    const r = spider && r0.n === 38 ? { ...r0, status: 'built', cmds: SEL_CMDS } : r0; // A-04: the Spider scheme gives row 38 its nine commands and keys
    const cs = r.cmds.map(id => byId.get(id)).filter(Boolean);
    const bound = cs.flatMap(c => effectiveKeys(c, keymap));
    const reason = ROW_REASON[r.n] ? tr('ws.rowr.' + r.n) : r.status === 'na' ? naText(r.cmds[0]) : '';
    const viaKey = r.via && effectiveKeys({ id: r.via }, keymap).find(k => canon(r.keys[0]) === k); // a user binding of the row's own key to another command
    if (viaKey) return { n: r.n, keys: fmt(r.keys), action: tr('ws.row.' + r.n), status: 'alt', cmds: r.cmds, ours: '', alt: fmt([viaKey]), reason: tr('ws.uia.a4_alt_x') };
    return { n: r.n, keys: fmt(r.keys), action: tr('ws.row.' + r.n), status: r.status, cmds: r.cmds, ours: fmt(bound.filter((k, i) => bound.indexOf(k) === i)), alt: r.alt ? fmt(r.alt) : '', reason };
  });
}

// ---------- A-04: the owner option "bind Alt+X to Close project" (off until chosen; a user binding in the keymap, so Reset and the JSON export carry it) ----------
export const CLOSE_KEY = 'Alt+X';
/** { on } when the user bound Alt+X to Close project, else { on: false, conflict }: conflict is null when the key is free, or { kind: 'lang' | 'shell' | 'browser' | 'cmd', label } naming what holds it (f50 = the F50 language keys { code: combo }). */
export function closeBinding(cmds, keymap, f50 = {}) {
  if (effectiveKeys({ id: 'close-project' }, keymap).includes(canon(CLOSE_KEY))) return { on: true, conflict: null };
  const code = Object.keys(f50 || {}).find(c => normCombo(f50[c]) === CLOSE_KEY), loc = LOCALES.find(l => l.code === code);
  if (loc) return { on: false, conflict: { kind: 'lang', label: loc.name } };
  const cf = conflictsFor(CLOSE_KEY, 'close-project', cmds, keymap);
  const conflict = cf.shell ? { kind: 'shell', label: cf.shell.label } : cf.browser ? { kind: 'browser', label: CLOSE_KEY } : cf.commands[0] ? { kind: 'cmd', label: cf.commands[0].label } : null;
  return { on: false, conflict };
}

// ---------- the shortcut overlay (U12): every bound key grouped by area ----------
export const AREAS = ['navigate', 'edit', 'calculate', 'windows'];
const AREA_OF = { file: 'navigate', tabs: 'navigate', help: 'navigate', edit: 'edit', rows: 'edit', calc: 'calculate', window: 'windows', view: 'windows', screens: 'windows' };
export function overlayColumns(cmds, keymap, platform = 'win') {
  const cols = Object.fromEntries(AREAS.map(a => [a, []]));
  for (const c of cmds) {
    const keys = effectiveKeys(c, keymap);
    if (!keys.length || (c.status === 'na' && !c.run)) continue;
    cols[AREA_OF[c.group] || 'navigate'].push({ id: c.id, label: c.label, keys: keys.map(k => formatCombo(k, platform)), spiderRow: c.spiderRow || 0 });
  }
  // the nine Alt+N level commands read as one row
  for (const a of AREAS) {
    const lv = cols[a].filter(r => /^wbs-level-\d$/.test(r.id));
    if (lv.length > 1) cols[a] = [...cols[a].filter(r => !/^wbs-level-\d$/.test(r.id)), { id: 'wbs-level', label: label('wbs-level', { n: 'N' }), keys: ['Alt+1 ... Alt+9'] }];
  }
  return cols;
}

// ---------- per-platform conflicts (the table on the F28 sheet) ----------
// key: Spider key; mac: what the Mac shows; browser: what the browser does with it; ours: how this app answers.
export const platformConflicts = () => Object.entries(PLAT).map(([key, v]) => ({ key, browser: v[0], ours: tr('ws.plat.' + kid(key)), status: v[3] }));
export { GROUPS };
