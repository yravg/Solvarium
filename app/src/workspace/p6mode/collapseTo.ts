// View > Collapse To... (P6 TfrmCollapseTo), the menu row and the P6 Display toolbar button alike.
import { runAct } from '../shell/barActions.ts';
import { lensModel } from '../../analysis/gantt/viewLens.ts';
import { normalizeSettings } from '../../analysis/gantt/settings.js';

export interface CollapseToSpec {
  levels: number[];
  def: number | null;
}

export type CollapseToAsker = (spec: CollapseToSpec, then: (level: number) => void) => unknown;

export interface CollapseToApp {
  project?: unknown;
  state?: { tab?: string; gantt?: Record<string, unknown> };
  _gtKeys?: string[];
  setState?: (patch: Record<string, unknown>) => void;
}

let asker: CollapseToAsker | null = null;
export const bindAskLevel = (fn: CollapseToAsker | null): void => {
  asker = typeof fn === 'function' ? fn : null;
};

export function levelsOf(app: any): CollapseToSpec {
  const gs = normalizeSettings((app && app.state && app.state.gantt) || {});
  const m = lensModel({ keys: (app && app._gtKeys) || [], expandLevel: gs.expandLevel, collapsed: gs.collapsed });
  const def = typeof m.level === 'number' && m.levels.includes(m.level) ? m.level : m.levels[m.levels.length - 1];
  return { levels: m.levels, def: def == null ? null : def };
}

export const collapseTo = (app: any, n: number): unknown => runAct(app, { do: 'cmd', id: 'wbs-level-' + n });

export function askCollapseTo(app: any, tries = 8): unknown {
  if (!app || !app.project) return null;
  const { levels, def } = levelsOf(app);
  if (!levels.length) {
    if (tries <= 0) return null;
    if (app.state && app.state.tab !== 'gantt' && app.setState) app.setState({ tab: 'gantt', menu: null });
    return setTimeout(() => askCollapseTo(app, tries - 1), 60);
  }
  const then = (n: number): void => { if (levels.includes(n)) collapseTo(app, n); };
  if (asker) return asker({ levels, def }, then);
  return import('./CollapseToDialog.tsx').then((m) => m.showCollapseTo({ levels, def }, then));
}
