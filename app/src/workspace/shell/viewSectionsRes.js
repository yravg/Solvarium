// The View menu groups of the resource, cost and material windows (c05 / c06: F11 F14 F17 F51 F57 | F32 F58 F59 F64 F68 F73): registered sections, no edit of
// the W1 menu. Each entry opens its window; Expand materials is the Gantt's own switch (gantt.showMaterials, Ctrl+M).
import { registerViewSection } from '../logic/viewMenu.js';

const HOTKEYS = { F14: 'Ctrl+F8' };
const fb = (t, key, en) => { const s = t(key); return s === key ? en : s; }; // the c05 / c06 strings load with the first window: fall back to English before that
const open = (app, id) => (typeof app.wsOpen === 'function' ? app.wsOpen(id) : undefined);
const entries = (ids) => ({ app }) => ids.map(([id, label]) => ({ key: 'ws-open:' + id, label: app.wsFeatureName ? app.wsFeatureName(id) : label, hint: HOTKEYS[id], onClick: () => open(app, id) }));

export const RES_IDS = [['F17', 'Resource master'], ['F11', 'Assignments'], ['F14', 'Resource loading'], ['F51', 'Crews, skills and teams'], ['F57', 'Resource periods']];
export const COST_IDS = [['F32', 'Cost components'], ['F58', 'Cost centres'], ['F59', 'Materials'], ['F68', 'Material balance'], ['F64', 'Funding and currencies'], ['F73', 'Investment analysis']];

registerViewSection({ id: 'c05-resources', order: 52, title: ({ t }) => fb(t, 'ws.view.resources', 'Resources'), items: entries(RES_IDS) });
registerViewSection({ id: 'c06-cost', order: 54, title: ({ t }) => fb(t, 'ws.view.cost', 'Cost and materials'), items: (ctx) => {
  const { app, t } = ctx, on = !!((app.state && app.state.gantt) || {}).showMaterials;
  return [...entries(COST_IDS)(ctx), { key: 'ws-materials-rows', label: fb(t, 'ws.mat.expand', 'Expand materials'), hint: 'Ctrl+M', on, check: true, sep: true, onClick: () => (app.gtSet ? app.gtSet('showMaterials', !on) : undefined) }];
} });
