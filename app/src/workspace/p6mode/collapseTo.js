// View > Collapse To... (P6 TfrmCollapseTo), the menu row and the P6 Display toolbar button alike: ask the level of the open structure
// (default: the level shown now, else the deepest), OK collapses the Gantt to it through the Alt+N command, Cancel changes nothing.
// The dialog is p6mode/CollapseToDialog.jsx; a test binds its own asker (bindAskLevel) instead.
import { runAct } from '../shell/barActions.js';
import { lensModel } from '../../analysis/gantt/viewLens.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';

let asker = null;
export const bindAskLevel = (fn) => { asker = typeof fn === 'function' ? fn : null; };

/** The levels of the structure the Gantt shows (its group keys) and the default pick. { levels: [1..n], def } */
export function levelsOf(app) {
  const gs = normalizeSettings((app && app.state && app.state.gantt) || {});
  const m = lensModel({ keys: (app && app._gtKeys) || [], expandLevel: gs.expandLevel, collapsed: gs.collapsed });
  const def = m.levels.includes(m.level) ? m.level : m.levels[m.levels.length - 1];
  return { levels: m.levels, def: def == null ? null : def };
}

export const collapseTo = (app, n) => runAct(app, { do: 'cmd', id: 'wbs-level-' + n });

/** Ask, then collapse. The Gantt comes to the front first (its rows hold the structure); no structure = nothing to ask. */
export function askCollapseTo(app, tries = 8) {
  if (!app || !app.project) return null;
  const { levels, def } = levelsOf(app);
  if (!levels.length) {
    if (tries <= 0) return null;
    if (app.state && app.state.tab !== 'gantt') app.setState({ tab: 'gantt', menu: null });
    return setTimeout(() => askCollapseTo(app, tries - 1), 60);
  }
  const then = (n) => { if (levels.includes(n)) collapseTo(app, n); };
  if (asker) return asker({ levels, def }, then);
  return import('./CollapseToDialog.jsx').then(m => m.showCollapseTo({ levels, def }, then));
}
