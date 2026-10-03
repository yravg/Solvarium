// The View menu (F02 SP-04-12) as a registry of sections, so other workspace clusters add their entries without editing W1 files:
//
//   import { registerViewSection } from '../logic/viewMenu.js';
//   registerViewSection({ id: 'w2-panels', order: 35, title: 'Panels', items: (ctx) => [
//     { key: 'nav', label: 'Navigator', hint: 'Alt+1', on: true, disabled: false, reason: '', onClick() { ... } },
//   ] });
//
// ctx = { app, t, views? } (app = the App instance with the ws* actions of state/wsWindows.js; views = [{ key, label }] main tabs).
// Built-in sections (order): windows 10, layouts 20, panels 30, views 40. Same id replaces; a section with no items is hidden;
// a section that throws is skipped (the menu always opens). Pure JS: node tests build the menu on a stub app.
import { visibleOrder } from './dock.js';

const sections = new Map();
export function registerViewSection(sec) { if (sec && sec.id && typeof sec.items === 'function') sections.set(sec.id, { order: 100, ...sec }); }
export function unregisterViewSection(id) { sections.delete(id); }
export const viewSections = () => [...sections.values()].sort((a, b) => a.order - b.order);

export function buildViewMenu(ctx) {
  const out = [];
  for (const s of viewSections()) {
    let items;
    try { items = s.items(ctx) || []; } catch { continue; }
    if (items.length) out.push({ id: s.id, title: typeof s.title === 'function' ? s.title(ctx) : s.title, items });
  }
  return out;
}

const BASE_VIEWS = [['projects', 'Projects'], ['dash', 'Dashboard'], ['gantt', 'Gantt'], ['data', 'Data'], ['agent', 'Agent'], ['models', 'Models']];
const wsOf = (app) => (app.state && app.state.ws) || { wins: {}, groups: [], panels: {} };

registerViewSection({ id: 'windows', order: 10, title: ({ t }) => t('ws.view.windows'), items: ({ app, t }) => {
  const ws = wsOf(app);
  const open = visibleOrder(ws).map(k => ({ key: 'open:' + k, label: app.wsFeatureName ? app.wsFeatureName(ws.wins[k].id) : ws.wins[k].id, hint: ws.wins[k].id, on: ws.focus === k, onClick: () => app.wsFocus(k) }));
  return [
    ...open,
    { key: 'pw', label: t('ws.view.project_window'), hint: 'F2', sep: open.length > 0, onClick: () => app.wsOpen('U01') },
    { key: 'wm', label: t('ws.view.windows_manager'), onClick: () => app.wsOpen('U02') },
  ];
} });

registerViewSection({ id: 'layouts', order: 20, title: ({ t }) => t('ws.view.layouts'), items: ({ app, t }) => [
  ...(app.wsLayouts ? app.wsLayouts() : []).map(l => ({ key: 'layout:' + l.name, label: l.name, onClick: () => app.wsRestoreLayout(l.name) })),
  { key: 'save', label: t('ws.view.save_layout'), sep: true, onClick: () => app.wsSaveLayoutPrompt() },
  { key: 'reset', label: t('ws.view.reset_layout'), onClick: () => app.wsResetLayout() },
] });

registerViewSection({ id: 'panels', order: 30, title: ({ t }) => t('ws.view.panels'), items: ({ app, t }) => {
  const on = wsOf(app).panels.status !== false;
  return [{ key: 'panel:status', label: t('ws.view.status_bar'), on, check: true, onClick: () => app.wsSetPanel('status', !on) }];
} });

registerViewSection({ id: 'views', order: 40, title: ({ t }) => t('ws.view.views'), items: ({ app, views }) => {
  const list = views && views.length ? views : BASE_VIEWS.map(([key, label]) => ({ key, label }));
  return list.map(v => ({ key: 'tab:' + v.key, label: v.label, on: app.state.tab === v.key, onClick: () => app.setState({ tab: v.key, menu: null }) }));
} });
