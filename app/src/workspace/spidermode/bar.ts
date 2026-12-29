// Spider Mode menu bar model (PRD SM-002..004, SM-006; decisions S2, S3, S5). Pure: no React, no DOM, no storage.
import { WINDOWS, MIDDLE } from './menu.ts';
import { layoutMenu } from './layout.ts';
import { altHint, SHADOWED } from './keys.js';

export interface SpiderWindowQuery {
  tab?: string | null;
  ganttView?: string | null;
  focusFeature?: string | null;
}

export interface SpiderMenuItem {
  key: string;
  label: string;
  hint?: string;
  note?: string;
  on?: boolean;
  sep?: boolean;
  disabled?: boolean;
  locked?: boolean;
  reason?: string;
  act?: Record<string, any> | null;
  sub?: SpiderMenuItem[];
  [key: string]: any;
}

export interface SpiderMenuGroup {
  id: string;
  label: string;
  items: SpiderMenuItem[];
}

export interface SpiderBarCtx {
  t: (k: string, v?: Record<string, any>) => string;
  features: Map<string, any>;
  tab?: string;
  windows?: Array<{ key: string; id: string; name?: string; on?: boolean }>;
}

export interface SpiderCoverage {
  runs: number;
  opens: number;
  grey: number;
  total: number;
  bare: string[];
}

const DEFAULT_WINDOW = 'gantt-act';
const windowById = (id: string) => WINDOWS.find((w: any) => w.id === id) || WINDOWS.find((w: any) => w.id === DEFAULT_WINDOW)!;

const FOCUS: Record<string, string> = { F09: 'table', F34: 'perfinput', F55: 'wbs', F72: 'timeloc', F75: 'projects-gantt' };
const TAB: Record<string, string> = { home: 'main', projects: 'main', dash: 'dashboard', data: 'table' };
const GANTT: Record<string, string> = { act: 'gantt-act', tl: 'gantt-act', res: 'gantt-res', mat: 'gantt-mat' };

export function windowOf({ tab, ganttView, focusFeature }: SpiderWindowQuery = {}): string {
  if (focusFeature && FOCUS[focusFeature]) return FOCUS[focusFeature];
  if (tab === 'gantt') return (ganttView && GANTT[ganttView]) || DEFAULT_WINDOW;
  return (tab && TAB[tab]) || DEFAULT_WINDOW;
}

function middleMenu(w: any, ctx: SpiderBarCtx): SpiderMenuGroup | null {
  const mid = w.middle && (MIDDLE as Record<string, any>)[w.middle];
  if (!mid) return null;
  const items: SpiderMenuItem[] = mid.items.filter((i: any) => !i.wins || i.wins.includes(w.id)).map((i: any) => {
    const key = 'sp:' + w.middle + ':' + i.key;
    const act = !i.act ? null : i.act.do === 'win' ? (w.feature ? { do: 'open', id: w.feature } : null) : i.act;
    if (!act) return { key, label: i.cap, disabled: true, reason: ctx.t('ws.spmode.not_yet') };
    if (act.do === 'open' && !ctx.features.get(act.id)) return { key, label: i.cap, disabled: true, reason: ctx.t('ws.shell.not_available') };
    return { key, label: i.cap, act };
  });
  return { id: w.middle, label: mid.cap, items };
}

function windowMenu(g: SpiderMenuGroup, w: any, ctx: SpiderBarCtx): SpiderMenuGroup {
  const wins = ctx.windows || [], viewOn = !wins.some(x => x.on);
  const view: SpiderMenuItem = { key: 'sp:view', label: w.cap, on: viewOn, act: { do: 'tab', tab: ctx.tab || 'gantt' } };
  return { ...g, items: [view, ...g.items.map((it, i) => (i === 0 && !wins.length ? { ...it, sep: true } : it))] };
}

const ganttMenu = (g: SpiderMenuGroup, ctx: SpiderBarCtx): SpiderMenuGroup => ({ ...g, items: [...g.items, layoutMenu(ctx.t)] });

export function composeBar(groups: SpiderMenuGroup[], winId: string, ctx?: SpiderBarCtx): SpiderMenuGroup[] {
  const w = windowById(winId), by = new Map((Array.isArray(groups) ? groups : []).map(g => [g.id, g]));
  const pick = (id: string): SpiderMenuGroup | undefined => {
    const g = by.get(id);
    if (!ctx || !g) return g;
    if (id === 'window') return windowMenu(g, w, ctx);
    if (id === 'gantt') return ganttMenu(g, ctx);
    return g;
  };
  const menus = w.menus.map((id: string) => pick(id) || (ctx ? middleMenu(w, ctx) : null)).filter((x: SpiderMenuGroup | null | undefined): x is SpiderMenuGroup => Boolean(x));
  return ctx ? menus.map((g: SpiderMenuGroup) => ({ ...g, items: hints(g.items) })) : menus;
}

const hints = (items: SpiderMenuItem[]): SpiderMenuItem[] => items.map(it => ({ ...it, ...(it.hint ? { hint: altHint(it.hint) } : {}), ...(it.sub ? { sub: hints(it.sub) } : {}) }));

export function coverage(menus: SpiderMenuGroup[]): SpiderCoverage {
  const out: SpiderCoverage = { runs: 0, opens: 0, grey: 0, total: 0, bare: [] };
  const walk = (items: SpiderMenuItem[]) => {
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

export function solvariumItems(t: (k: string, v?: Record<string, any>) => string): SpiderMenuItem[] {
  return [{ key: 'sp-mode', label: t('ws.spmode.m_mode'), note: t('ws.spmode.back_mode'), act: { do: 'sp-mode' } },
    ...SHADOWED.map((s: any, i: number) => ({ key: s.key, label: t(s.label), hint: s.hint, act: s.act, ...(i ? {} : { sep: true }) }))];
}
