// The ribbon (Option A): the commands of the active header group in labelled clusters. Pure data; Ribbon.jsx draws it and runs `act` through
// barActions.runAct (or `onClick` when the item brings its own). Every screen of the group is a button in the first cluster, so no tab can be dropped.
//   item = { key, label, icon, tip, hint?, act?, onClick?, testid?, on?, disabled?, reason?, special?: 'undo' | 'redo' | 'save' | 'dock' }
import { GROUPS, GO_KEYS } from './headerNav.js';
import { canOpen, CATEGORIES } from '../registry.js';
import { CALC, buildMenuBar } from './menuBar.js';
import { AREAS } from '../../analysis/context.js';

// 16x16 stroke paths (same look as the canvas icons)
export const ICONS = {
  cpm: 'M2 8h3l2-5 3 10 2-5h2', level: 'M2 4h6M2 8h10M2 12h8', peaks: 'M2 13l3-6 3 3 3-8 3 11', costs: 'M8 2v12M11 5H7a2 2 0 000 4h2a2 2 0 010 4H5',
  opt: 'M3 13l4-4 2 2 4-7M10 4h3v3', reset: 'M3 8a5 5 0 105-5H5M5 1L3 3l2 2', gantt: 'M2 4h6M5 8h7M3 12h5', tl: 'M2 8h12M5 5v6M10 4v8', sim: 'M5 3l8 5-8 5z',
  res: 'M8 3a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM3 14c0-3 2-4 5-4s5 1 5 4', proj: 'M2 4h5l1 2h6v7H2z', dash: 'M2 2h5v5H2zM9 2h5v3H9zM9 7h5v7H9zM2 9h5v5H2z',
  data: 'M3 3h10v10H3zM3 7h10M7 3v10', drag: 'M3 12L12 3M8 3h4v4', valid: 'M3 8l3 3 7-7', cmp: 'M5 3v10M11 3v10M2 6h6M8 10h6', mc: 'M2 13c2 0 2-9 6-9s4 9 6 9',
  ag: 'M3 4h10v7H8l-3 3v-3H3z', mod: 'M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2', how: 'M8 14V8M8 5v-1M3 8a5 5 0 1010 0 5 5 0 10-10 0',
  rep: 'M4 2h6l3 3v9H4zM6 8h5M6 11h5', lay: 'M2 3h12v10H2zM6 3v10', und: 'M5 3L2 6l3 3M2 6h7a4 4 0 010 8H6', rdo: 'M11 3l3 3-3 3M14 6H7a4 4 0 000 8h3',
  save: 'M3 2h8l2 2v10H3zM5 2v4h5V2M5 14v-4h6v4', dock: 'M2 3h12v10H2zM9 3v10', all: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z', fx: 'M3 3h10v10H3zM6 6h4M6 10h4',
  m_project: 'M2 4h5l1 2h6v7H2z', m_gantt: 'M2 4h6M5 8h7M3 12h5', m_action: 'M3 13l1-3 7-7 2 2-7 7z', m_filter: 'M2 3h12l-4 5v5l-2-1V8z', m_calc: 'M3 2h10v12H3zM5 4h6M5 8h2M9 8h2M5 11h2M9 11h2',
  m_view: 'M1 8s3-5 7-5 7 5 7 5-3 5-7 5-7-5-7-5zM8 6a2 2 0 100 4 2 2 0 000-4', m_window: 'M2 3h12v10H2zM2 6h12', m_help: 'M6 6a2 2 0 114 0c0 1.5-2 1.5-2 3M8 12v.5',
};
const SCREEN_ICON = { projects: 'proj', dash: 'dash', data: 'data', gantt: 'gantt', sim: 'sim', timecost: 'costs', assurance: 'valid', forensics: 'cmp', drag: 'drag', valid: 'valid', risk: 'mc', agent: 'ag', models: 'mod', how: 'how', reports: 'rep' };

// which extra commands each group carries: [cluster id, [item specs]]  (calc:x = calculation command, f:ID = feature window, gv:v = Gantt view, reset)
const EXTRA = {
  plan: [['project', ['f:F05', 'm:project', 'm:action', 'm:filter']]],
  schedule: [['calc', [...CALC.map(([c]) => 'calc:' + c), 'm:calc']], ['optimize', ['reset']], ['gantt', ['gv:act', 'gv:tl', 'm:gantt']]],
  resources: [['views', ['gv:res']], ['calc', ['calc:level', 'calc:peaks', 'calc:costs']]],
  analyse: [['compare', ['f:F36', 'f:F62', 'f:F54']]],
  risk: [['run', ['f:F43', 'f:F66', 'f:F60', 'f:F63', 'f:F61']]],
  assist: [['help', ['m:help']]],
  report: [['output', ['f:F47', 'f:F55', 'f:F72', 'f:F53', 'f:F46']], ['layouts', ['f:U02', 'm:view', 'm:window']]],
};
// Every registry feature is one click from its group: the "Features" submenu lists the registry categories mapped here (all ten are covered, test:ws-w2).
export const CAT_GROUP = { exchange: 'plan', plan: 'schedule', resources: 'resources', cost: 'resources', control: 'analyse', risk: 'risk', automation: 'assist', workspace: 'assist', help: 'assist', compare: 'report' };
// short ribbon labels (the full registry name stays the tooltip) for the long feature names
const SHORT = new Set(['F05', 'F62', 'F54', 'F43', 'F66', 'F60', 'F63', 'F61', 'F47', 'U02']);
// The Fuse strip under the ribbon: buttons carry the tab names of Deltek Acumen Fuse (product names, not translated), each on the SchedMate screen that does that job: [Fuse tab, tab, sub?].
const FLOW = [['S1 // Projects', 'projects'], ['S2 // Diagnostics', 'assurance', 'ribbon'], ['S2 // Logic', 'assurance', 'cleanse'], ['S2 // Benchmarking', 'assurance', 'benchmark'], ['S3 // Risk', 'risk', 'inputs'],
  ['S4 // Acceleration', 'timecost', 'crash'], ['S5 // Dashboard', 'dash'], ['Forensics', 'forensics', 'compare'], ['Metrics', 'assurance', 'metrics'], ['Fields', 'data']];
const FEATURE_ICON = { U01: 'all', F05: 'proj', F36: 'cmp', F62: 'cmp', F54: 'cmp', F43: 'mc', F66: 'mc', F60: 'mc', F63: 'mc', F61: 'mc', U02: 'lay' };

export function fuseStrip(ctx, tabs) {
  const { t } = ctx;
  return FLOW.map(([fuse, tab, sub]) => sub
    ? { key: 'sub:' + tab + ':' + sub, label: fuse, tip: fuse + ' · ' + t('shell.area_' + tab) + ' / ' + t('shell.sub_' + tab + '_' + sub), act: { do: 'sub', tab, sub }, on: ctx.tab === tab && ((ctx.sub || {})[tab] || AREAS[tab].subs[0].key) === sub }
    : { key: 'tab:' + tab, label: fuse, tip: fuse + (tabs[tab] ? ' · ' + tabs[tab].label : ''), act: { do: 'tab', tab }, on: ctx.tab === tab });
}

export function ribbonModel(gid, ctx, tabs) {
  const { t } = ctx, g = GROUPS.find(x => x.id === gid) || GROUPS[0];
  const feature = (id) => {
    const f = ctx.features.get(id), name = ctx.nameOf(id);
    const base = { key: 'f:' + id, label: SHORT.has(id) ? t('ws.rb.s_' + id) : name, icon: FEATURE_ICON[id] || 'fx', tip: name, act: { do: 'open', id } };
    if (!f) return { ...base, disabled: true, reason: t('ws.shell.not_available') };
    const ok = canOpen(f, ctx.role);
    return ok.ok ? base : { ...base, disabled: true, reason: ok.reason };
  };
  let bar = null;
  const menuRows = (id) => (bar = bar || buildMenuBar(ctx)).find(x => x.id === id).items;
  const featureRows = () => {
    const out = [];
    for (const c of CATEGORIES.filter(x => CAT_GROUP[x.id] === gid)) {
      [...ctx.features.values()].filter(f => f.category === c.id).sort((a, b) => a.id.localeCompare(b.id)).forEach((f, i) => {
        const r = feature(f.id);
        out.push({ ...r, ...(f.hotkey ? { hint: f.hotkey } : {}), ...(i ? {} : { hd: c.name }) });
      });
    }
    return out;
  };
  const item = (spec) => {
    if (spec === 'feat') return { key: 'feat', label: t('ws.rb.features'), icon: 'feat', tip: t('ws.rb.features_tip'), rows: featureRows(), testid: 'rb-feat' };
    if (spec.startsWith('m:')) {
      const id = spec.slice(2), label = t('ws.bar.g_' + id);
      return { key: spec, label, icon: 'm_' + id, tip: label, rows: menuRows(id), testid: 'rb-m-' + id };
    }
    if (spec.startsWith('f:')) return feature(spec.slice(2));
    if (spec.startsWith('calc:')) {
      const c = spec.slice(5), hint = (CALC.find(x => x[0] === c) || [])[1], label = t('ws.bar.c_' + c);
      return { key: spec, label, icon: c, tip: label + ' (' + hint + ')', hint, act: { do: 'calc', cmd: c }, testid: 'bar-tb-calc-' + c };
    }
    if (spec.startsWith('gv:')) {
      const v = spec.slice(3), label = t('ws.bar.gantt_' + (v === 'tl' ? 'tl' : v === 'res' ? 'res' : 'act'));
      return { key: spec, label: v === 'tl' ? label : t('ws.rb.gv_' + v), icon: v === 'tl' ? 'tl' : v === 'res' ? 'res' : 'gantt', tip: label, act: { do: 'gantt-view', view: v }, testid: 'rb-gv-' + v };
    }
    return { key: 'reset', label: t('ws.rb.back_cpm'), icon: 'reset', tip: t('ws.rb.back_cpm_tip'), act: { do: 'reset' }, testid: 'rb-reset' };
  };
  const featItem = { key: 'feat', label: t('ws.rb.features'), tip: t('ws.rb.features_tip'), rows: featureRows(), testid: 'rb-feat' };
  const screens = g.tabs.filter(k => tabs[k]).map(k => ({
    key: 'tab:' + k, label: tabs[k].label, icon: SCREEN_ICON[k] || 'fx', tip: tabs[k].label + ' · ' + t('ws.hdr.h_' + k) + (GO_KEYS[k] ? ' (G ' + GO_KEYS[k] + ')' : ''),
    onClick: tabs[k].onClick, testid: k === 'projects' ? 'hdr-home' : 'hdr-item-' + k, on: ctx.tab === k,
  }));
  const clusters = [{ id: 'screens', label: t('ws.rb.c_screens'), items: screens }];
  // the sub-screens of the open analysis screen (the pill strip of the screen, one level up)
  const area = g.tabs.includes(ctx.tab) && tabs[ctx.tab] ? AREAS[ctx.tab] : null;
  if (area && area.subs.length > 1) {
    const cur = (ctx.sub || {})[ctx.tab] || area.subs[0].key;
    clusters.push({ id: 'subs', label: t('ws.rb.c_subs'), items: area.subs.map(x => ({ key: 'sub:' + ctx.tab + ':' + x.key, label: t('shell.sub_' + ctx.tab + '_' + x.key), icon: SCREEN_ICON[ctx.tab] || 'fx', tip: tabs[ctx.tab].label + ' · ' + t('shell.sub_' + ctx.tab + '_' + x.key), act: { do: 'sub', tab: ctx.tab, sub: x.key }, testid: 'rb-sub-' + x.key, on: x.key === cur })) });
  }
  for (const [id, specs] of EXTRA[gid] || []) clusters.push({ id, label: t('ws.rb.c_' + id), items: specs.map(item) });
  // the same on every group: Undo / Redo / Save / Dock (the toolbar of the old menu-bar row)
  clusters.push({ id: 'edit', label: t('ws.rb.c_edit'), items: [{ key: 'undo', special: 'undo' }, { key: 'redo', special: 'redo' }, { key: 'save', special: 'save' }, { key: 'dock', special: 'dock' }] });
  return Object.assign(clusters, { featItem }); // featItem: the Features submenu, drawn as the twelfth button of the Menus grid
}

// Icon toolbars (Primavera style): one bar per header group, plus Edit. `order` is the user's drag order; unknown ids are dropped and any group not listed goes at the end.
export function barOrder(order) {
  const ids = [...GROUPS.map(g => g.id), 'edit'];
  const keep = [];
  for (const id of Array.isArray(order) ? order : []) if (ids.includes(id) && !keep.includes(id)) keep.push(id);
  return [...keep, ...ids.filter(id => !keep.includes(id))];
}
// Move `id` to just before `target`, or just after it. Same id or an unknown id leaves the order as it is.
export function moveBar(order, id, target, after) {
  const list = barOrder(order);
  if (!list.includes(id) || !list.includes(target) || id === target) return list;
  const rest = list.filter(x => x !== id);
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, id);
  return rest;
}
// Where a toolbar lands when the pointer is let go outside the ribbon row. Left and right are the screen edges; below the row is the bottom edge.
export function dropEdge(pt, box, vw) {
  if (!pt || !box || !(vw > 0)) return null;
  const inside = pt.x >= box.left - 12 && pt.x <= box.right + 12 && pt.y >= box.top - 12 && pt.y <= box.bottom + 12;
  if (inside) return null;
  if (pt.x <= 64) return 'left';
  if (pt.x >= vw - 64) return 'right';
  if (pt.y > box.bottom + 20) return 'bottom';
  return null;
}
