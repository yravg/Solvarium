// Spider Mode menu bar model (PRD SM-002..004, SM-006; decisions S2, S3, S5). Pure: no React, no DOM, no storage.
//
//   windowOf({ tab, ganttView, focusFeature })  the Spider window of the active Solvarium view (S3): a focused feature window first, then the
//                                                main screen; anything Spider has no window for draws the Activity Gantt bar
//   composeBar(groups, winId, ctx)              groups = logic/menuBar.js buildMenuBar(ctx) ([{ id, label, items }], Spider's Activity Gantt
//                                                menus, already wired) -> the menus of window winId in its order, its middle menu from menu.js,
//                                                the Gantt menu with Spider's Layout submenu (SM-010) and the Window menu headed by the
//                                                active view with the check on the active one (SM-006)
//   coverage(menus)                              { runs, opens, grey, total } over every item and sub-item (SM-004: nothing else)
//   solvariumItems(t)                            the "Solvarium" menu at the end of the bar (S2, S6)
//   ctx: { t, features: Map(id -> descriptor), tab, windows: [{ key, id, name, on }] } (the shell bar context, ShellBar.jsx ctxOf)
import { WINDOWS, MIDDLE } from './menu.js';
import { layoutMenu } from './layout.js';
import { altHint, SHADOWED } from './keys.js';

const DEFAULT_WINDOW = 'gantt-act';
const windowById = (id) => WINDOWS.find(w => w.id === id) || WINDOWS.find(w => w.id === DEFAULT_WINDOW);

// Feature windows that are a Spider window of their own. F55 draws WBS / OBS / PBS / network alike: it takes the WBS chart bar (the same
// Diagram menu). F49 (2D Modeling is one of its pages) and F67 stay out: most of what they show is not that Spider window.
const FOCUS = { F09: 'table', F34: 'perfinput', F55: 'wbs', F72: 'timeloc', F75: 'projects-gantt' };
const TAB = { home: 'main', projects: 'main', dash: 'dashboard', data: 'table' };
const GANTT = { act: 'gantt-act', tl: 'gantt-act', res: 'gantt-res', mat: 'gantt-mat' };

export function windowOf({ tab, ganttView, focusFeature } = {}) {
  if (FOCUS[focusFeature]) return FOCUS[focusFeature];
  if (tab === 'gantt') return GANTT[ganttView] || DEFAULT_WINDOW;
  return TAB[tab] || DEFAULT_WINDOW;
}

function middleMenu(w, ctx) {
  const mid = w.middle && MIDDLE[w.middle];
  if (!mid) return null;
  const items = mid.items.filter(i => !i.wins || i.wins.includes(w.id)).map(i => {
    const key = 'sp:' + w.middle + ':' + i.key;
    const act = !i.act ? null : i.act.do === 'win' ? (w.feature ? { do: 'open', id: w.feature } : null) : i.act;
    if (!act) return { key, label: i.cap, disabled: true, reason: ctx.t('ws.spmode.not_yet') }; // S5: greyed only when Solvarium has no equivalent
    if (act.do === 'open' && !ctx.features.get(act.id)) return { key, label: i.cap, disabled: true, reason: ctx.t('ws.shell.not_available') };
    return { key, label: i.cap, act };
  });
  return { id: w.middle, label: mid.cap, items };
}

function windowMenu(g, w, ctx) {
  const wins = ctx.windows || [], viewOn = !wins.some(x => x.on);
  const view = { key: 'sp:view', label: w.cap, on: viewOn, act: { do: 'tab', tab: ctx.tab || 'gantt' } };
  return { ...g, items: [view, ...g.items.map((it, i) => (i === 0 && !wins.length ? { ...it, sep: true } : it))] };
}

// The Gantt menu of a Gantt window ends with Spider's Layout submenu (SM-010).
const ganttMenu = (g, ctx) => ({ ...g, items: [...g.items, layoutMenu(ctx.t)] });

export function composeBar(groups, winId, ctx) {
  const w = windowById(winId), by = new Map((Array.isArray(groups) ? groups : []).map(g => [g.id, g]));
  const pick = (id) => (!ctx || !by.has(id) ? by.get(id) : id === 'window' ? windowMenu(by.get(id), w, ctx) : id === 'gantt' ? ganttMenu(by.get(id), ctx) : by.get(id));
  const menus = w.menus.map(id => pick(id) || (ctx ? middleMenu(w, ctx) : null)).filter(Boolean);
  return ctx ? menus.map(g => ({ ...g, items: hints(g.items) })) : menus;
}
// S6: a browser-reserved Spider key shows the alternate Solvarium gives its command
const hints = (items) => items.map(it => ({ ...it, ...(it.hint ? { hint: altHint(it.hint) } : {}), ...(it.sub ? { sub: hints(it.sub) } : {}) }));

export function coverage(menus) {
  const out = { runs: 0, opens: 0, grey: 0, total: 0, bare: [] };
  const walk = (items) => {
    for (const it of items) {
      if (it.sub) { walk(it.sub); continue; }
      out.total++;
      if (it.disabled || it.locked) { if (it.reason) out.grey++; else out.bare.push(it.key); }
      else if (it.act && (it.act.do === 'open' || it.act.do === 'tab' || it.act.do === 'sub')) out.opens++;
      else if (it.act) out.runs++;
      else out.bare.push(it.key);
    }
  };
  for (const m of menus) walk(m.items);
  return out;
}

// then the Solvarium commands a Spider key shadows, each with the key it keeps in Solvarium mode (S6)
export function solvariumItems(t) {
  return [{ key: 'sp-mode', label: t('ws.spmode.m_mode'), note: t('ws.spmode.back_mode'), act: { do: 'sp-mode' } },
    ...SHADOWED.map((s, i) => ({ key: s.key, label: t(s.label), hint: s.hint, act: s.act, ...(i ? {} : { sep: true }) }))];
}
