// Dumps what the live app really has (screens, sub-screens, ribbon commands, classic menus, the 87 registry features, panel tabs) from the source,
// so the mock is checked against code and not against memory. Run: node docs/prds/ui-v3/inventory.mjs (writes inventory.json next to it)
import { loadFeatures } from '../../../app/scripts/lib-workspace.mjs';
import en from '../../../app/src/i18n/en.js';
import * as HN from '../../../app/src/workspace/logic/headerNav.js';
import { ribbonModel, fuseStrip, CAT_GROUP } from '../../../app/src/workspace/logic/ribbon.js';
import { buildMenuBar } from '../../../app/src/workspace/logic/menuBar.js';
import { CATEGORIES } from '../../../app/src/workspace/registry.js';
import { AREAS } from '../../../app/src/analysis/context.js';
import { DEFAULT_SETTINGS } from '../../../app/src/analysis/gantt/settings.js';
import { BOTTOM_TABS, INSP_TABS } from '../../../app/src/workspace/logic/panels.js';

const t = (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] != null ? v[n] : m));
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const nameOf = (id) => (features.get(id) ? features.get(id).name : id);
const label = (k) => en['ws.tab.' + k] || (AREAS[k] ? AREAS[k].label : k);
const tabs = Object.fromEntries([...HN.MAIN_TABS, ...HN.LAB_TABS].map(k => [k, { label: label(k) }]));
const ctxOf = (tab) => ({ t, features, nameOf, role: 'admin', tab, canUndo: true, canRedo: true, windows: [], panels: {} });

const screens = HN.GROUPS.flatMap(g => g.tabs.map(k => ({ tab: k, label: label(k), group: g.id, go: HN.GO_KEYS[k] || null, subs: AREAS[k] ? AREAS[k].subs.map(s => ({ key: s.key, label: s.label })) : [] })));
const ribbon = HN.GROUPS.map(g => {
  const m = ribbonModel(g.id, ctxOf(g.tabs[0]), tabs);
  return { group: g.id, clusters: m.filter(c => c.id !== 'edit').map(c => ({ id: c.id, label: c.label, items: c.items.map(i => ({ key: i.key, label: i.label, tip: i.tip || '', hint: i.hint || '', rows: (i.rows || []).length })) })), features: m.featItem.rows.filter(r => r.key).map(r => r.key) };
});
const menus = buildMenuBar(ctxOf('gantt')).map(g => ({ id: g.id, label: g.label || t('ws.bar.g_' + g.id), items: g.items.filter(i => i && i.key).map(i => ({ key: i.key, label: i.label || i.key })) }));
const out = {
  counts: { screens: screens.length, subScreens: screens.reduce((n, s) => n + s.subs.length, 0), features: feats.length, menus: menus.length, menuItems: menus.reduce((n, g) => n + g.items.length, 0), bottomTabs: BOTTOM_TABS.length, inspectorPanes: INSP_TABS.length },
  groups: HN.GROUPS.map(g => g.id), screens, ribbon, menus, fuse: fuseStrip({ ...ctxOf('gantt'), sub: {} }, tabs).map(f => f.label), fuseActs: fuseStrip({ ...ctxOf('gantt'), sub: {} }, tabs).map(f => ({ label: f.label, ...f.act })),
  hints: Object.fromEntries(screens.map(s => [s.tab, en['ws.hdr.h_' + s.tab] || ''])), rightActions: HN.RIGHT_ACTIONS,
  gantt: Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, typeof v === 'object' ? 'json' : typeof v, typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : v]),
  features: feats.map(f => ({ id: f.id, name: f.name, category: f.category, group: CAT_GROUP[f.category], hotkey: f.hotkey || null, role: f.role || null, state: f.state || 'available' })),
  categories: CATEGORIES.map(c => ({ id: c.id, name: c.name, group: CAT_GROUP[c.id] })), bottomTabs: BOTTOM_TABS, inspectorPanes: INSP_TABS,
};
const { writeFileSync } = await import('node:fs');
writeFileSync(new URL('./inventory.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.counts));
