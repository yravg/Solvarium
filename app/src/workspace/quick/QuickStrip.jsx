// The quick strip under the header (U06): back / forward history (Alt+Left / Alt+Right), the breadcrumb Project > Version > WBS >
// Activity (the version and scenario carets open one schedule menu; WBS and activity open their siblings), the selection sum chip and the Gantt quick toggles (links, row density,
// float unit). One slim row, hidden in focus mode and when the user switches it off in the Quick access window.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { usePanels } from '../shell/adapter.js';
import { agentDockOn } from '../logic/panels.js';
import * as O from '../logic/appOps.js';
import { sumDuration } from '../logic/selectionOps.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { formatCombo } from '../logic/keys.js';
import { RIGHT_ACTIONS, crumbLabel, scheduleSwitcher } from '../logic/headerNav.js';

const MAX_ITEMS = 14;

export default function QuickStrip({ app, history, rev, tip }) {
  const q = getQuick(), P = usePanels();
  const p = app.project, st = app.state;
  const c = app._custom && app._custom.proj && st.datasetKey === 'custom' ? app._custom.proj : null;
  const a = app.projActive ? app.projActive() : null;
  const ids = O.selIds(app);
  const act = ids.length === 1 && p ? (app.actMap ? app.actMap().get(ids[0]) : p.activities.find(x => x.id === ids[0])) : null;
  const sum = ids.length && p ? (act ? { n: 1, wd: act.dur || 0 } : sumDuration(p, ids)) : null; // one row: no pass over the schedule
  const unit = app.unit ? app.unit() : 'wd';
  const gs = normalizeSettings(st.gantt || {});
  const linksOn = (st.gantt || {}).links == null ? (p ? p.activities.length <= 60 : true) : !!st.gantt.links;
  const menuAt = (e, title, items) => { const r = e.currentTarget.getBoundingClientRect(); q.menu({ x: r.left, y: r.bottom + 4, title, items }); };
  const item = (key, label, hint, onClick, on) => ({ type: 'item', key, label, hint, on, run: onClick });

  const projectMenu = (e) => {
    const rows = (st.projRows || []).slice(0, MAX_ITEMS);
    menuAt(e, tr('ws.q.bc_project'), [
      ...rows.map(r => item('p' + r.id, r.code + ' - ' + r.name, r.cutoffs ? tr('ws.q.bc_versions', { n: r.cutoffs.length }) : '', () => app.projGo(r), a && a.project.id === r.id)),
      item('all', tr('ws.q.bc_all_projects'), '', () => app.setState({ tab: 'projects' })),
    ]);
  };
  const scs = app.scenarios || [], sc = scs.find(x => x.id === app.activeScenarioId); // SCN-002: the scenario segment; UI-001: both carets open one menu
  const scheduleMenu = (e) => {
    const base = a && a.project.cutoffs.length ? a.project.cutoffs[0].id : null;
    const rows = scheduleSwitcher({ versions: a ? a.project.cutoffs : [], versionId: a ? a.cutoff.id : null, baselineId: base, scenarios: scs.slice(-MAX_ITEMS * 2).reverse(), scenarioId: sc ? sc.id : null });
    menuAt(e, tr('ws.q.bc_switch'), rows.map(r => {
      if (r.type === 'head') return { type: 'head', title: tr(r.id === 'versions' ? 'ws.q.bc_version' : 'ws.q.bc_scenario') };
      if (r.kind === 'version') return item(r.key, r.label, r.date + (r.baseline ? ' ' + tr('ws.q.bc_baseline') : ''), () => app.projGo(a.project, r.id), r.on);
      if (r.kind === 'base') return item(r.key, tr('ws.q.bc_schedule'), '', () => app.restoreBase && app.restoreBase(), false);
      return item(r.key, r.label, r.hint, () => app.restoreScenario(r.id), r.on);
    }));
  };
  const wbsMenu = (e) => menuAt(e, tr('ws.q.bc_wbs'), [...new Set(p.activities.map(x => x.wbs).filter(Boolean))].slice(0, MAX_ITEMS * 2).map(w => item('w' + w, w, tr('ws.q.bc_acts', { n: p.activities.filter(x => x.wbs === w).length }), () => { const list = p.activities.filter(x => x.wbs === w).map(x => x.id); app.showInGantt(list, w); }, act && act.wbs === w)));
  const actMenu = (e) => { if (!act) return; const sib = p.activities.filter(x => x.wbs === act.wbs); menuAt(e, tr('ws.q.bc_activities'), sib.slice(0, MAX_ITEMS * 2).map(x => item('a' + x.id, x.id + ' ' + x.name, x.dur + ' ' + unit, () => O.revealActivity(app, x.id), x.id === act.id))); };

  const seg = (id, label, onClick, strong) => (
    <button type="button" className={'seg' + (strong ? ' cur' : '')} data-testid={'wq-bc-' + id} aria-haspopup="menu" onClick={onClick}>{label}<i aria-hidden="true">&#9662;</i></button>
  );
  const acts = { // UI-001: the right actions of the global chrome (Share, Changes, Clone schedule, AI)
    share: () => app.wsOpen('F65'), changes: () => app.wsOpen('F84'),
    clone: () => { if (a && app.projSaveVersion) app.projSaveVersion(a.cutoff.id); },
    ai: () => app.agentDock(),
  };
  const go = (e) => { if (e) { app.setState({ ...(e.tab ? { tab: e.tab } : null), ...(e.kind === 'act' ? { selection: e.id } : null) }); if (e.kind === 'act') setTimeout(() => O.revealActivity(app, e.id, { tab: e.tab }), 0); } };
  const navList = (e) => menuAt(e, tr('ws.q.hist_title'), history.list().slice().reverse().map(h => item('h' + h.i, h.label, h.now ? tr('ws.q.hist_now') : '', () => go(history.go(h.i)), h.now)));

  return (
    <div className="wq-strip" data-testid="wq-strip" role="navigation" aria-label={tr('ws.q.strip_aria')}>
      <button type="button" className="nav" data-testid="wq-back" disabled={!history.canBack()} title={tr('ws.q.back') + ' (Alt+Left)'} aria-label={tr('ws.q.back')} onClick={() => go(history.back())}>&#8592;</button>
      <button type="button" className="nav" data-testid="wq-forward" disabled={!history.canForward()} title={tr('ws.q.forward') + ' (Alt+Right)'} aria-label={tr('ws.q.forward')} onClick={() => go(history.forward())}>&#8594;</button>
      <button type="button" className="nav hist" data-testid="wq-history" title={tr('ws.q.hist_title')} aria-label={tr('ws.q.hist_title')} aria-haspopup="menu" onClick={navList}>&#9662;</button>
      <nav className="crumbs" aria-label={tr('ws.q.bc_aria')} data-testid="wq-breadcrumb">
        {p ? seg('project', c ? c.code : (p.name || tr('ws.q.bc_project')), projectMenu, !a && !act) : null}
        {a ? <><span className="sep">&rsaquo;</span>{seg('version', crumbLabel(a.cutoff), scheduleMenu, !act)}</> : null}
        {scs.length ? <><span className="sep">&rsaquo;</span>{seg('scenario', sc ? crumbLabel(sc) : tr('ws.q.bc_scenario'), scheduleMenu, !!sc && !act)}</> : null}
        {act && act.wbs ? <><span className="sep">&rsaquo;</span>{seg('wbs', act.wbs, wbsMenu)}</> : null}
        {act ? <><span className="sep">&rsaquo;</span>{seg('act', act.id + ' ' + act.name, actMenu, true)}</> : null}
      </nav>
      <span className="sp" />
      {tip ? (
        <span className="hint" data-testid="wq-tip" role="note">{tr('ws.dc.tip_' + tip.id, { key: tip.key ? formatCombo(tip.key) : '' })}
          <button type="button" className="x" data-testid="wq-tip-x" aria-label={tr('ws.dc.tip_dismiss')} title={tr('ws.dc.tip_dismiss')} onClick={tip.dismiss}>&times;</button>
        </span>
      ) : null}
      {q.get().note ? (
        <span className="chip note" role="status" data-testid="wq-note">{q.get().note.label}
          <button type="button" data-testid="wq-note-undo" onClick={() => q.get().note.run()}>{tr('ws.ps.undo')}</button>
        </span>
      ) : null}
      <span className="acts" role="group" aria-label={tr('ws.ui6.actions')} data-testid="wq-actions">
        {RIGHT_ACTIONS.map(k => <button key={k} type="button" className="chip act" data-testid={'wq-act-' + k} title={tr('ws.ui6.act_' + k + '_t')} disabled={k === 'clone' && !a} aria-pressed={k === 'ai' ? (st.tab === 'gantt' ? agentDockOn(P.get('insp')) : !!(st.agent && st.agent.drawerOpen)) : undefined} onClick={() => acts[k]()}>{tr('ws.ui6.act_' + k)}</button>)}
      </span>
      {sum ?<button type="button" className="chip" data-testid="wq-sum" title={tr('ws.q.sum_title') + ' (Ctrl+Shift+C)'} onClick={() => getQuick().hooks.copyTotal && getQuick().hooks.copyTotal()}>&Sigma; {tr('ws.sum.chip', { n: sum.n, wd: sum.wd, unit })}</button> : null}
      {st.tab === 'gantt' ? (
        <span className="toggles" role="group" aria-label={tr('ws.q.toggles')}>
          <button type="button" className={'tg' + (linksOn ? ' on' : '')} aria-pressed={linksOn ? 'true' : 'false'} data-testid="wq-tg-links" title={tr('ws.q.tg_links_t')} onClick={() => app.setState(s => ({ gantt: { ...(s.gantt || {}), links: !linksOn } }))}>{tr('ws.q.tg_links')}</button>
          <button type="button" className={'tg' + (gs.rowsPerCell > 1 ? ' on' : '')} aria-pressed={gs.rowsPerCell > 1 ? 'true' : 'false'} data-testid="wq-tg-density" title={tr('ws.q.tg_density_t')} onClick={() => app.gtSet('rowsPerCell', gs.rowsPerCell > 1 ? 1 : 2)}>{tr('ws.q.tg_density')}</button>
          <button type="button" className={'tg' + (gs.floatUnit === 'd' ? ' on' : '')} aria-pressed={gs.floatUnit === 'd' ? 'true' : 'false'} data-testid="wq-tg-days" title={tr('ws.q.tg_days_t')} onClick={() => app.gtSet('floatUnit', gs.floatUnit === 'd' ? 'h' : 'd')}>{tr('ws.q.tg_days')}</button>
        </span>
      ) : null}
    </div>
  );
}
