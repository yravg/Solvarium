// What a menu-bar / toolbar entry does (logic/menuBar.js `act`). The only place that touches the App; every action goes through the
// app's existing methods (wsOpen, undo, projSaveVersion, the F10 calculation path), never a second implementation.
import { getPanels, toggleMaximise } from '../logic/panels.js';
import { toggleNav, toggleInspector, toggleBottom } from './keys.js';
import { cycleTab } from '../logic/shell.js';
import { tr } from '../../i18n/index.js';
import { openHelp } from '../../help/open.js';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { bus } from '../logic/viewBus.js';
import { ZOOMS } from '../../analysis/gantt/settings.js';
import { runAiAgentAction } from '../p6mode/actionsAiAgents.js';

// What a ribbon item does when clicked (ribbon button and header pin alike): its own handler, else Back to CPM, else its act.
export const itemClick = (it, app, tabs) => it.onClick || (() => (it.act.do === 'reset' ? (app.state.ready && app.reset()) : runAct(app, it.act, { tabs })));

export function runAct(app, act, o = {}) {
  const st = app.state;
  switch (act.do) {
    case 'open': return app.wsOpen(act.id, act.fresh ? { ...act.props, token: Date.now() } : act.props); // fresh: a deep link re-selects its tab / row on every click (Model views)
    case 'ai-agent': return runAiAgentAction(act.id, app);
    case 'tab': return app.setState({ tab: act.tab, menu: null });
    case 'guided': return app.setState(s => (s.fuseMode || !act.land ? { fuseMode: !s.fuseMode, menu: null } // Analyse > Guided review (NAV-004): the stepper on or off, the screen stays
      : { fuseMode: true, menu: null, tab: act.land, sub: { ...s.sub, [act.land]: 'fuse' } })); // from Drag, Validation or PlanLab parity: Diagnose, still in Analyse
    case 'generate': return app.setState(s => ({ modelOn: !s.modelOn, menu: null })); // Schedule > Generate (NAV-005): the Model steps on or off
    case 'pane': { const P = getPanels(); P.patchView('insp', st.tab, { tab: act.k }); return P.patch('insp', { open: true, folded: false }); }
    case 'sub': return app.setState(s => ({ tab: act.tab, menu: null, sub: { ...s.sub, [act.tab]: act.sub } }));
    case 'acumen': return app.setState(s => { // Risk > Acumen Risk on one view (AcumenRun.jsx reads view / runReq from the session bag)
      const risk = s.an.risk || {}, ac = { ...(risk.acumen || {}), ...(act.view === 'run' ? { runReq: Date.now() } : { view: act.view }) };
      return { tab: 'risk', menu: null, sub: { ...s.sub, risk: 'acumen' }, an: { ...s.an, risk: { ...risk, acumen: ac } } };
    });
    case 'gantt-view': return app.setState(s => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), view: act.view } }));
    case 'gantt-style': return app.setState(s => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), style: act.style } })); // the PlanLab timeline style of the Gantt (gtTlStyleChips)
    case 'layout-open': { // the layout menu's Open Layout... command (P6BP-230); the menu owns the dialog, so open it the way the header menu does
      const click = () => { const b = document.querySelector('[data-testid="hdr-layout-open-dlg"]'); if (b) { b.click(); return true; } return false; };
      if (!click()) {
        const open = document.querySelector('[data-testid="hdr-layouts-open"]');
        if (open) { open.click(); setTimeout(click, 0); }
      }
      return null;
    }
    case 'gantt-zoom': { // Zoom In / Out one stop of the Gantt's own timescale, Best Fit = the whole project
      const z = (app.state.gantt || {}).zoom || 'week', stops = [...ZOOMS, 'whole'], i = Math.max(0, stops.indexOf(z === 'fromDD' ? 'whole' : z));
      app.setState({ tab: 'gantt', menu: null });
      return app.gtSetZoom(act.to === 'fit' ? 'whole' : stops[Math.max(0, Math.min(stops.length - 1, i + (act.to === 'in' ? -1 : 1)))]);
    }
    case 'gantt-links': { // the Relationship Lines switch of the Gantt options (no saved choice = on up to 60 activities)
      const gt = app.state.gantt || {}, p = app.project;
      app.setState({ tab: 'gantt', menu: null });
      return app.gtSet('links', !(gt.links == null ? (p ? p.activities.length <= 60 : false) : gt.links));
    }
    case 'gantt-dd': return app.setState(s => ({ tab: 'gantt', menu: null, gtScrollDd: (s.gtScrollDd || 0) + 1 }));
    case 'calc': if (app.wsRole && app.wsRole() === 'viewer') return null; // a viewer cannot edit: every entry is greyed, a hotkey does nothing
      return import('../windows/F10Window.jsx').then(m => m.shellCalc(app.wsApi(), act.cmd, null, null));
    case 'gantt-opts': return app.setState(s => ({ tab: 'gantt', menu: null, gtOptsOpen: !s.gtOptsOpen }));
    case 'gantt-columns': return app.setState({ tab: 'gantt', menu: null, gtColsOpen: true }); // GanttTab opens the chooser (Spider columns in the options popover, else the Table window)
    case 'fill-down': return app.gtFillDown && app.gtFillDown();
    case 'collapse-to': return import('../p6mode/collapseTo.js').then(m => m.askCollapseTo(app)); // P6 Collapse To...: asks the level, menu and toolbar alike
    case 'group-dialog': return app.setState({ tab: 'gantt', menu: null, gtGroupDlg: true }); // P6 Group and Sort dialog (views/GroupSortDialog.jsx)
    case 'gantt-panel': // the Gantt settings panel, on one of its tabs when given
      app.setState({ tab: 'gantt', menu: null });
      return setTimeout(() => { if (app.gtOpenPanel) app.gtOpenPanel(); if (act.tab && app.gtSetTab) app.gtSetTab(act.tab); }, 0);
    case 'cmd': // a command of the registry: the same run and enabled check as the palette; a refused one says why
      return import('../logic/commands.js').then(m => {
        const c = m.buildCommands({ app, features: [], views: [], role: app.wsRole ? app.wsRole() : 'planner' }).find(x => x.id === act.id);
        const why = c && c.enabled ? c.enabled(app) : null;
        if (!c || !c.run) return null;
        if (why) { app.wsToast(tr('ws.rb.cmd_off', { name: c.label, why })); return null; }
        return c.run(app);
      });
    case 'export': return app.setState(st => ({ exportOpen: !st.exportOpen })); // the header's Export menu
    case 'script': return app.wsOpen('F71', act.what === 'fav' ? { run: { fav: true }, nonce: Date.now() } : { blank: true, nonce: Date.now() }); // Action > Script (S-05): the favourite runs in F71, New script opens it on an empty script
    case 'risk-set': return import('../logic/riskResults.js').then(m => m.runSetToVersion(app.wsApi(), act.which)); // Risk > Three scenarios > Set project to optimistic / pessimistic (S-04)
    case 'binding': return app.wsBind({ trigger: 'menu', menu: act.menu, label: act.label }); // a menu item bound to a script (S-03)
    case 'undo': return app.undo && app.undo();
    case 'redo': return app.redo && app.redo();
    case 'save': {
      const a = app.projActive && app.projActive();
      if (!a) { app.wsToast(tr('ws.bar.save_none')); return null; }
      return app.projSaveVersion(a.cutoff.id).then(c => { if (c) app.wsToast(tr('ws.bar.saved', { name: a.project.code + ' · ' + c.label })); return c; });
    }
    case 'home': return app.setState({ tab: 'projects', menu: null });
    case 'new-project': app.setState({ tab: 'projects', menu: null }); return app.projUiSet && app.projUiSet({ new: true });
    case 'close-project': return app.wsCloseProject();
    case 'next-view': case 'prev-view': {
      const tabs = (o.tabs || []).map(t => t.key);
      return tabs.length && app.setState({ tab: cycleTab(tabs, st.tab, act.do === 'next-view' ? 1 : -1), menu: null });
    }
    case 'close-all': return app.wsCloseAll();
    case 'cascade': case 'tile': return app.wsArrange(act.do);
    case 'help': return openHelp('help');
    case 'glossary': return openGlossaryDrawer();
    case 'clear-filter': bus.set('filter', null); return bus.set('filterDef', null);
    case 'view-menu': return app.setState({ menu: 'ws-view' });
    case 'maximise-ui': { const P = getPanels(); return toggleMaximise(P.all()).forEach(([sec, p]) => P.patch(sec, p)); }
    case 'focus': return app.wsFocus(act.key);
    case 'panel': { const P = getPanels(); return act.sec === 'nav' ? toggleNav(P) : act.sec === 'insp' ? toggleInspector(P) : toggleBottom(P); }
    case 'status-bar': return app.wsSetPanel('status', !((st.ws && st.ws.panels && st.ws.panels.status) !== false));
    case 'dock': {
      const g = app.wsGroupOfKey ? app.wsGroupOfKey(act.key || st.ws.focus) : null;
      if (!g) return null;
      return act.zone === 'float' ? app.wsDrop(g.gid, { kind: 'float' }) : app.wsDock(g.gid, act.zone);
    }
    default: return null;
  }
}
