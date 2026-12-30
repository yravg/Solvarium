import { getPanels, toggleMaximise } from '../logic/panels.js';
import { toggleNav, toggleInspector, toggleBottom } from './keys.ts';
import type { PanelsStoreLike } from './keys.ts';
import { cycleTab } from '../logic/shell.js';
import { tr } from '../../i18n/index.ts';
import { openHelp } from '../../help/open.js';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { bus } from '../logic/viewBus.js';
import { ZOOMS } from '../../analysis/gantt/settings.js';
import { runAiAgentAction } from '../p6mode/actionsAiAgents.ts';

export interface BarAction {
  do: string;
  id?: string;
  fresh?: boolean;
  props?: Record<string, unknown>;
  tab?: string;
  land?: string;
  k?: string;
  sub?: string;
  view?: string;
  style?: string;
  to?: 'in' | 'out' | 'fit' | string;
  cmd?: string;
  what?: string;
  which?: string;
  menu?: string;
  label?: string;
  key?: string;
  sec?: 'nav' | 'insp' | 'bottom' | string;
  zone?: string;
}

export interface RibbonItemLike {
  onClick?: () => unknown;
  act: BarAction;
}

export interface BarTabEntry {
  key: string;
}

export interface RunActOptions {
  tabs?: BarTabEntry[];
}

export interface BarActionsAppLike {
  state?: {
    ready?: boolean;
    tab?: string;
    fuseMode?: boolean;
    modelOn?: boolean;
    sub?: Record<string, string>;
    an?: { risk?: { acumen?: Record<string, unknown>; [key: string]: unknown }; [key: string]: unknown };
    gantt?: { zoom?: string; links?: boolean | null; [key: string]: unknown };
    gtScrollDd?: number;
    gtOptsOpen?: boolean;
    exportOpen?: boolean;
    ws?: { focus?: string | null; panels?: { status?: boolean } };
    [key: string]: unknown;
  } | null;
  project?: unknown;
  reset?: () => unknown;
  setState?: (patch: Record<string, unknown> | ((s: NonNullable<BarActionsAppLike['state']>) => Record<string, unknown>)) => unknown;
  wsOpen?: (id: string, props?: Record<string, unknown>) => unknown;
  wsApi?: () => unknown;
  wsRole?: () => string;
  wsToast?: (msg: string) => unknown;
  wsBind?: (opts: { trigger: string; menu?: string; label?: string }) => unknown;
  wsCloseProject?: () => unknown;
  wsCloseAll?: () => unknown;
  wsArrange?: (kind: string) => unknown;
  wsFocus?: (key?: string) => unknown;
  wsSetPanel?: (panel: string, open: boolean) => unknown;
  wsGroupOfKey?: (key?: string | null) => { gid: string } | null;
  wsDrop?: (gid: string, opts: { kind: string }) => unknown;
  wsDock?: (gid: string, zone?: string) => unknown;
  gtSetZoom?: (zoom: string) => unknown;
  gtSet?: (key: string, value: unknown) => unknown;
  gtFillDown?: () => unknown;
  gtOpenPanel?: () => unknown;
  gtSetTab?: (tab: string) => unknown;
  undo?: () => unknown;
  redo?: () => unknown;
  projActive?: () => { cutoff: { id: string }; project: { code: string } } | null;
  projSaveVersion?: (cutoffId: string) => Promise<{ label: string } | null>;
  projUiSet?: (patch: Record<string, unknown>) => unknown;
}

export const itemClick = (it: RibbonItemLike, app: BarActionsAppLike, tabs?: BarTabEntry[]): (() => unknown) =>
  it.onClick || (() => (it.act.do === 'reset' ? app.state?.ready && app.reset?.() : runAct(app, it.act, { tabs })));

const hasWsApi = (a: BarActionsAppLike): a is BarActionsAppLike & { wsApi: () => unknown } => typeof a.wsApi === 'function';

export function runAct(app: BarActionsAppLike | null | undefined, act: BarAction, o: RunActOptions = {}): unknown {
  if (!app) return null;
  const st = app.state || {};
  switch (act.do) {
    case 'open': return act.id && app.wsOpen ? app.wsOpen(act.id, act.fresh ? { ...act.props, token: Date.now() } : act.props) : null;
    case 'ai-agent': return runAiAgentAction(act.id, app);
    case 'tab': return app.setState?.({ tab: act.tab, menu: null });
    case 'guided': return app.setState?.((s) => (s.fuseMode || !act.land ? { fuseMode: !s.fuseMode, menu: null }
      : { fuseMode: true, menu: null, tab: act.land, sub: { ...(s.sub || {}), [act.land]: 'fuse' } }));
    case 'generate': return app.setState?.((s) => ({ modelOn: !s.modelOn, menu: null }));
    case 'pane': { const P = getPanels() as PanelsStoreLike; P.patchView('insp', st.tab || '', { tab: act.k }); return P.patch('insp', { open: true, folded: false }); }
    case 'sub': return app.setState?.((s) => ({ tab: act.tab, menu: null, sub: { ...(s.sub || {}), [act.tab || '']: act.sub } }));
    case 'acumen': return app.setState?.((s) => {
      const an = s.an || {};
      const risk = an.risk || {};
      const ac = { ...(risk.acumen || {}), ...(act.view === 'run' ? { runReq: Date.now() } : { view: act.view }) };
      return { tab: 'risk', menu: null, sub: { ...(s.sub || {}), risk: 'acumen' }, an: { ...an, risk: { ...risk, acumen: ac } } };
    });
    case 'gantt-view': return app.setState?.((s) => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), view: act.view } }));
    case 'gantt-style': return app.setState?.((s) => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), style: act.style } }));
    case 'layout-open': {
      const click = (): boolean => {
        const b = document.querySelector<HTMLElement>('[data-testid="hdr-layout-open-dlg"]');
        if (b) { b.click(); return true; }
        return false;
      };
      if (!click()) {
        const open = document.querySelector<HTMLElement>('[data-testid="hdr-layouts-open"]');
        if (open) { open.click(); setTimeout(click, 0); }
      }
      return null;
    }
    case 'gantt-zoom': {
      const z = (st.gantt || {}).zoom || 'week';
      const stops: string[] = [...ZOOMS, 'whole'];
      const i = Math.max(0, stops.indexOf(z === 'fromDD' ? 'whole' : z));
      app.setState?.({ tab: 'gantt', menu: null });
      return app.gtSetZoom?.(act.to === 'fit' ? 'whole' : stops[Math.max(0, Math.min(stops.length - 1, i + (act.to === 'in' ? -1 : 1)))]);
    }
    case 'gantt-links': {
      const gt = st.gantt || {};
      const p = app.project as { activities?: unknown[] } | null | undefined;
      app.setState?.({ tab: 'gantt', menu: null });
      return app.gtSet?.('links', !(gt.links == null ? (p && Array.isArray(p.activities) ? p.activities.length <= 60 : false) : gt.links));
    }
    case 'gantt-dd': return app.setState?.((s) => ({ tab: 'gantt', menu: null, gtScrollDd: (s.gtScrollDd || 0) + 1 }));
    case 'calc': if (!hasWsApi(app) || (app.wsRole && app.wsRole() === 'viewer')) return null;
      return import('../windows/F10Window.tsx').then((m) => m.shellCalc(app.wsApi(), act.cmd, null, null));
    case 'gantt-opts': return app.setState?.((s) => ({ tab: 'gantt', menu: null, gtOptsOpen: !s.gtOptsOpen }));
    case 'gantt-columns': return app.setState?.({ tab: 'gantt', menu: null, gtColsOpen: true });
    case 'fill-down': return app.gtFillDown && app.gtFillDown();
    case 'collapse-to': return import('../p6mode/collapseTo.ts').then((m) => m.askCollapseTo(app));
    case 'group-dialog': return app.setState?.({ tab: 'gantt', menu: null, gtGroupDlg: true });
    case 'gantt-panel':
      app.setState?.({ tab: 'gantt', menu: null });
      return setTimeout(() => { if (app.gtOpenPanel) app.gtOpenPanel(); if (act.tab && app.gtSetTab) app.gtSetTab(act.tab); }, 0);
    case 'cmd':
      return import('../logic/commands.js').then((m) => {
        const list = m.buildCommands({ app, features: [], views: [], role: app.wsRole ? app.wsRole() : 'planner' }) as Array<{
          id: string; label: string; enabled?: (a: BarActionsAppLike) => string | null; run?: (a: BarActionsAppLike) => unknown;
        }>;
        const c = list.find((x) => x.id === act.id);
        const why = c && c.enabled ? c.enabled(app) : null;
        if (!c || !c.run) return null;
        if (why) { app.wsToast?.(tr('ws.rb.cmd_off', { name: c.label, why })); return null; }
        return c.run(app);
      });
    case 'export': return app.setState?.((s) => ({ exportOpen: !s.exportOpen }));
    case 'script': return app.wsOpen?.('F71', act.what === 'fav' ? { run: { fav: true }, nonce: Date.now() } : { blank: true, nonce: Date.now() });
    case 'risk-set': return import('../logic/riskResults.ts').then((m) => m.runSetToVersion(app.wsApi?.(), act.which));
    case 'binding': return app.wsBind?.({ trigger: 'menu', menu: act.menu, label: act.label });
    case 'undo': return app.undo && app.undo();
    case 'redo': return app.redo && app.redo();
    case 'save': {
      const a = app.projActive && app.projActive();
      if (!a) { app.wsToast?.(tr('ws.bar.save_none')); return null; }
      return app.projSaveVersion?.(a.cutoff.id).then((c) => {
        if (c) app.wsToast?.(tr('ws.bar.saved', { name: a.project.code + ' · ' + c.label }));
        return c;
      });
    }
    case 'home': return app.setState?.({ tab: 'projects', menu: null });
    case 'new-project': app.setState?.({ tab: 'projects', menu: null }); return app.projUiSet && app.projUiSet({ new: true });
    case 'close-project': return app.wsCloseProject?.();
    case 'next-view': case 'prev-view': {
      const tabs = (o.tabs || []).map((t) => t.key);
      return tabs.length && app.setState?.({ tab: cycleTab(tabs, st.tab || '', act.do === 'next-view' ? 1 : -1), menu: null });
    }
    case 'close-all': return app.wsCloseAll?.();
    case 'cascade': case 'tile': return app.wsArrange?.(act.do);
    case 'help': return openHelp('help');
    case 'glossary': return openGlossaryDrawer();
    case 'clear-filter': bus.set('filter', null); return bus.set('filterDef', null);
    case 'view-menu': return app.setState?.({ menu: 'ws-view' });
    case 'maximise-ui': {
      const P = getPanels() as PanelsStoreLike;
      return (toggleMaximise(P.all()) as Array<[string, Record<string, unknown>]>).forEach(([sec, p]) => P.patch(sec, p));
    }
    case 'focus': return app.wsFocus?.(act.key);
    case 'panel': {
      const P = getPanels() as PanelsStoreLike;
      return act.sec === 'nav' ? toggleNav(P) : act.sec === 'insp' ? toggleInspector(P) : toggleBottom(P);
    }
    case 'status-bar': return app.wsSetPanel?.('status', !((st.ws && st.ws.panels && st.ws.panels.status) !== false));
    case 'dock': {
      const g = app.wsGroupOfKey ? app.wsGroupOfKey(act.key || st.ws?.focus) : null;
      if (!g) return null;
      return act.zone === 'float' ? app.wsDrop?.(g.gid, { kind: 'float' }) : app.wsDock?.(g.gid, act.zone);
    }
    default: return null;
  }
}
