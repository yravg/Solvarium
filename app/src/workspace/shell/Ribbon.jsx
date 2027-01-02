// Option A top panel pieces: the KPI chips of the dark row, the group tabs, the right side of the tab row (start date, status, stages, calc stamp,
// layout) and the 76 px ribbon of the active group. Data from logic/ribbon.js; actions run through barActions.runAct, so nothing is re-implemented.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr, trSoft } from '../../i18n/index.ts';
import * as HN from '../logic/headerNav.js';
import { styleBars, styleOf, tbOn, dedupeRibbonBars } from '../logic/styleBars.ts';
import { currentMode } from '../logic/modes.js';
import { p6IconOf } from '../logic/p6Icons.ts';
import { ribbonModel, fuseStrip, assureFlow, guidedActive, generateActive, fuseFlowTab, barOrder, moveBar, dropEdge, ribbonGroup, tbId, maintainOn, toolbarBars, CONTEXT_GROUP, hasSelection, areaSubs } from '../logic/ribbon.ts';
import { ANALYSIS_TABS } from '../../analysis/context.ts';
import KeyTips from './KeyTips.tsx';
import { G, hueOf } from './glyphs.jsx';
import { dockItems } from '../logic/menuBar.ts';
import { runAct, itemClick } from './barActions.ts';
import { usePinMenu } from './QuickPins.tsx';
import { useBar, Pop } from './ShellBar.tsx';
import { LayoutChip } from '../ShellChrome.jsx';
import NavSeg from './NavSeg.tsx';
import LayoutPresets from './LayoutPresets.tsx';
import ToolbarList from './ToolbarList.tsx';
import UndoMenu from '../../views/UndoMenu.tsx';
import BackNav from '../quick/BackNav.tsx';
import { StartDate } from '../../views/KpiStrip.tsx';
import { useFuse, fuseOn } from '../logic/fusePref.ts';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { openGuideById } from '../../help/plannerGuidesMap.ts';
import TermPopover from '../../help/TermPopover.tsx';
import { useRibbonPref, setRibbon, setPeek } from '../logic/ribbonPref.js';
import { useUiMode } from './useUiMode.js';
import { getPanels } from '../logic/panels.js';
import { usePanels } from './adapter.js';
import { focusedGroups } from '../logic/focusMode.ts';
import { menusDropdown } from '../logic/ribbonMenus.ts';
import { reportsGroup } from '../logic/reportsMenu.ts';
import ContextMenu from '../quick/LazyContextMenu.tsx';
import { getQuick } from '../logic/quick.js';
import { ProfileChip } from '../../views/SpiderBits.tsx';
import { runtimeFeatures } from '../registry.js';
import { placedAt, placementLabel } from '../../plugins/commands.ts';
import { getMemberHidden, useMemberHidden, activeProjectId, isGroupHidden, isTabHidden, isFeatureHidden } from '../logic/memberHidden.ts';

// The open group, the ribbon context and the toolbars the ribbon shows. Maintain (All toolbars) = the 20 P6-style toolbars first, then the Solvarium ones of every group.
const SPLIT_RIBBONS = {
  file: ['plan', ['file']],
  edit: ['schedule', ['edit']],
  view: ['schedule', ['layout', 'display']],
  project: ['plan', ['screens', 'project']],
  schedule: ['schedule'],
  resources: ['resources'],
  analysis: ['analyse'],
  reports: ['report'],
  tools: ['assist'],
  help: ['learn'],
};

function resourceRibbon(menu, run) {
  const groups = [
    { id: 'dictionary', label: tr('ws.hdr.g_resources'), items: [] },
    { id: 'availability', label: tr('ws.rb.c_resource_avail'), items: [] },
    { id: 'cost', label: tr('ws.rb.c_materials_cost'), items: [] },
  ];
  let index = 0;
  for (const item of menu.items) {
    if (item.sub) continue;
    if (item.sep) index++;
    groups[index].items.push({
      ...item,
      onClick: () => run(item.act),
      tip: [item.label, item.hint].filter(Boolean).join(' · '),
      testid: 'rb-resource-' + item.fid,
    });
  }
  return groups.filter(group => group.items.length).map(c => ({ id: 'resources.' + c.id, gid: 'resources', c }));
}

export function ribbonBars(app, m, tabs, rp, splitMenu = null, runSplitCommand = undefined) {
  const [gid, clusters] = splitMenu ? SPLIT_RIBBONS[splitMenu.id] : [ribbonGroup(app)];
  const base = m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner' };
  const fuseOk = fuseOn(), ctx = { ...base, tab: app.state.tab, sub: app.state.sub, acrView: (((app.state.an || {}).risk || {}).acumen || {}).view || 'exposure', fuseOk, guided: fuseOk && (!splitMenu || splitMenu.id === 'analysis') && guidedActive(app.state), modelOn: !!app.state.modelOn };
  // PLG-011: the commands of installed extensions placed on this ribbon group; the Add-ins tab lists all of them
  const xs = gid === 'addins' ? runtimeFeatures().filter(f => f.ext && (f.ext.command || f.ext.window) && (f.placements || []).some(p => p.at === 'ribbon.group')) : placedAt(runtimeFeatures(), 'ribbon.group', { gid });
  const xbar = xs.length ? [{ id: 'x:' + gid, gid, c: { id: 'ext', label: tr('ws.rb.c_ext'), items: xs.map(f => ({ key: 'f:' + f.id, label: placementLabel(f, 'ribbon.group'), icon: 'fx', tip: f.name, act: { do: 'open', id: f.id }, testid: 'rb-x-' + f.id })) } }] : [];
  const mt = !splitMenu && maintainOn(rp);
  const own = gid === 'resources' && splitMenu ? resourceRibbon(splitMenu, runSplitCommand)
    : toolbarBars(gid, ctx, tabs, mt).filter(bar => !clusters || clusters.includes(bar.c.id));
  const st = clusters || gid === 'resources' ? [] : styleBars(gid, ctx, tabs, mt);
  const hid = getMemberHidden(), pid = activeProjectId(app);
  const keepIt = (it) => !hid.length || !((it.act && it.act.do === 'open' && isFeatureHidden(it.act.id, pid, hid)) || (it.act && it.act.tab && isTabHidden(it.act.tab, pid, hid)));
  const bars = dedupeRibbonBars(own, st, xbar, rp, currentMode(), mt)
    .map(b => (hid.length ? { ...b, style: styleOf(b), c: { ...b.c, items: (b.c.items || []).filter(keepIt) } } : { ...b, style: styleOf(b) }))
    .filter(b => !hid.length || b.c.items.length > 0);
  return { gid, ctx, bars };
}

const IC = {
  cpm: 'cpm', level: 'level', peaks: 'peaks', costs: 'dollar', opt: 'spark', reset: 'history', gantt: 'gantt', tl: 'clock', sim: 'play',
  res: 'users', proj: 'folder', dash: 'bars', data: 'doc', drag: 'trend', valid: 'check', cmp: 'sort', mc: 'shield', ag: 'spark', mod: 'sliders',
  how: 'help', rep: 'doc', lay: 'views', und: 'undo', rdo: 'redo', save: 'save', dock: 'panes', all: 'layers', fx: 'clip', m_project: 'tag',
  m_gantt: 'gantt', m_action: 'flag', m_filter: 'filter', m_risk: 'shield', m_calc: 'calc', m_view: 'eye', m_window: 'p6:g-restore', m_help: 'info', feat: 'layers',
};
const Ico = ({ n, s = 18 }) => <G n={IC[n] || n} s={s} />;
const iconOf = (it) => p6IconOf(it) || it.icon; // a command looks the same on every toolbar

// UX-09: short chip labels (DUR, COST, OVERLOAD, Δ CPM, FINISH); the full label stays in the tooltip and the accessible name
// A crash scenario's finish is a sixth readout: it moves into the FINISH tooltip, so the status bar keeps five cells.
export const kpiFive = (v) => {
  const crash = v.kpis.find(k => k.key === 'crash');
  if (!crash) return v;
  return { ...v, kpis: v.kpis.filter(k => k !== crash).map(k => (k.key === 'finish' ? { ...k, sub: k.sub + ' · ' + crash.label + ' ' + crash.value } : k)) };
};
const KSHORT = { dur: 'ws.rvux.kpi_dur', cost: 'ws.rvux.kpi_cost', over: 'ws.rvux.kpi_over', cpm: 'ws.rvux.kpi_cpm', finish: 'ws.rvux.kpi_finish', crash: 'ws.rvux.kpi_crash' };
// Five KPI chips (same data, test ids and click targets as the old KPI tiles); the next-step cue marks the chip whose action is suggested.
const zero = (x) => !/[1-9]/.test(String(x)); // '+0', '−0', '$0.00'
export function KpiChips({ v, compact }) {
  return (
    <div className={'kpis kpis-chips' + (compact ? ' is-line' : '')} data-testid="kpi-chips" data-kpi-mode={compact ? 'line' : 'open'}>
      {v.kpis.filter(k => k.key !== 'cpm' || !zero(k.value)).map(k => { // Δ CPM only when it is not zero; its value stays in the DUR tooltip
        const delta = v.kpis.find(x => x.key === 'cpm'), tip = k.key === 'dur' && delta && zero(delta.value) ? ' · ' + delta.label + ' ' + delta.value : '';
        return (
          <button type="button" key={k.key} className={'kc' + (k.action ? ' next' : '') + (k.key === 'over' && +k.value > 0 ? ' warn' : '')} data-testid={'kpi-' + k.key} aria-label={k.label + ': ' + k.value + (k.unit || '')} title={k.label + ' · ' + k.sub + tip + (k.tip ? ' · ' + k.tip : '') + (k.p6 ? ' · ' + k.p6.text : '') + (k.action ? ' · ' + tr('ws.rb.next_step') + ': ' + k.action.label : '')} onClick={k.onClick}>
            <span className="k">{KSHORT[k.key] ? tr(KSHORT[k.key]) : k.label}</span>
            <span className="vv"><span className="v">{k.key === 'cost' && zero(k.value) ? '—' : k.value}{k.unit && !(k.key === 'cost' && zero(k.value)) ? ' ' + k.unit : ''}</span>
              {k.p6 ? <span className="v p6" data-testid={'kpi-' + k.key + '-p6'} data-differs={k.p6.differs ? '1' : '0'} title={k.p6.text} style={{ color: k.p6.differs ? 'var(--ink-warn)' : undefined }}>{k.p6.differs ? k.p6.short : tr('ws.rb.p6_same')}</span> : null}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GroupTabs({ app, v, tabs }) {
  const [width, setWidth] = React.useState(() => (typeof window === 'undefined' ? 1340 : window.innerWidth));
  React.useEffect(() => { const f = () => setWidth(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const focusOn = !!usePanels().get('header').focus;
  const hid = useMemberHidden(), pid = activeProjectId(app);
  const rawVis = HN.visibleGroups(width, focusedGroups(focusOn)), shown = hid.length ? rawVis.shown.filter(g => !isGroupHidden(g, pid, hid)) : rawVis.shown, more = hid.length ? rawVis.more.filter(g => !isGroupHidden(g, pid, hid)) : rawVis.more, cur = ribbonGroup(app), open = app.state.menu;
  const rp = useRibbonPref();
  const newUi = useUiMode() === 'new';
  const groupLabel = (gid) => (newUi && (gid === 'plan' || gid === 'schedule' || gid === 'analyse' || gid === 'assist') ? tr('ws.cs.rb_' + gid) : tr('ws.hdr.g_' + gid));
  // UX-012: the group strip and the dock tab strip share words ("Report", "Resources") - measured live en+id: the bare
  // text-derived name collided x2 across hdr-group-* vs bp-tab-*. Each group tab now announces its word plus the region
  // qualifier from the shipped table ("Report (top bar)" / "Laporan (bilah atas)"); the visible label stays plain and
  // the dock seat keeps the plain base word.
  const grpTabName = (gid) => groupLabel(gid) + ' ' + tr('ws.a11y.q_top');
  // Guided review ends when the open screen is not one the Fuse strip leads to (palette, Project Window, a link ...)
  React.useEffect(() => { if (app.state.fuseMode && !fuseFlowTab(app.state.tab)) app.setState({ fuseMode: false }); }, [app.state.fuseMode, app.state.tab]);
  const pick = (gid) => {
    if (rp.collapsed) setPeek(true);
    const next = HN.groupPick(gid, app.state.tab, getPanels().get('header').last || {});
    // Guided review belongs to Analyse and Generate to Schedule: picking another group turns them off (NAV-004 / NAV-005)
    app.setState(s => ({ ribbonGrp: { g: next.g, tab: next.tab }, fuseMode: gid === 'analyse' && !!s.fuseMode, modelOn: gid === 'schedule' && !!s.modelOn, menu: null, exportOpen: false, twOpen: false }));
    if (next.tab !== app.state.tab && tabs[next.tab]) { app._navPass = Date.now(); tabs[next.tab].onClick(); } // the screen this lands on is passed through (history.js pass)
    // Maintain: scroll the group's toolbar into view on the sideways ribbon row
    if (maintainOn(rp)) setTimeout(() => {
      const el = document.querySelector('.ribbon .tbx[data-gid="' + next.g + '"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }, 60);
  };
  const key = (e) => {
    const row = [...e.currentTarget.closest('.hdr-groups').querySelectorAll('button.grp')], i = row.indexOf(e.currentTarget);
    if (e.key === 'ArrowRight') { e.preventDefault(); row[(i + 1) % row.length].focus(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); row[(i - 1 + row.length) % row.length].focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); pick(e.currentTarget.dataset.gid); setTimeout(() => { const f = document.querySelector('.ribbon .rb-cmd'); if (f) f.focus(); }, 30); }
  };
  return (
    <div className="hdr-groups" role="tablist" aria-label={tr('ws.hdr.groups')}>
      {shown.map(gid => (
        <button type="button" key={gid} data-gid={gid} role="tab" className="gtab grp" aria-selected={cur === gid ? 'true' : 'false'} data-testid={'hdr-group-' + gid} aria-label={grpTabName(gid)} onClick={() => pick(gid)} onKeyDown={key}>{groupLabel(gid)}</button>
      ))}
      {hasSelection(app.state) && app.project ? <button type="button" data-gid={CONTEXT_GROUP} role="tab" className="gtab grp ctx" aria-selected={cur === CONTEXT_GROUP ? 'true' : 'false'} data-testid={'hdr-group-' + CONTEXT_GROUP} aria-label={tr('ws.hdr.g_' + CONTEXT_GROUP) + ' ' + tr('ws.a11y.q_top')} onClick={() => pick(CONTEXT_GROUP)} onKeyDown={key}>{tr('ws.hdr.g_' + CONTEXT_GROUP)}</button> : null}
      {more.length ? (
        <div className="hdr-grp" style={{ position: 'relative' }}>
          <button type="button" className="gtab grp" data-gid={more[0]} aria-haspopup="menu" aria-expanded={open === 'grp-more' ? 'true' : 'false'} aria-selected={more.includes(cur) ? 'true' : 'false'} data-testid="hdr-more" onClick={() => app.setState(s => ({ menu: s.menu === 'grp-more' ? null : 'grp-more' }))} onKeyDown={key}>{tr('ws.hdr.more')} {'▾'}</button>
          {open === 'grp-more' ? (
            <div className="export-menu left hdr-menu" role="menu" data-testid="hdr-menu-grp-more">
              {more.map(gid => (
                <React.Fragment key={gid}>
                  <div className="menu-hd">{tr('ws.hdr.g_' + gid)}</div>
                  {HN.GROUPS.find(x => x.id === gid).tabs.map(k => tabs[k] && !isTabHidden(k, pid, hid) ? <button type="button" role="menuitem" key={k} className={'export-item grp-item' + (tabs[k].on ? ' on' : '')} data-testid={'hdr-item-' + k} onClick={tabs[k].onClick}><b>{tabs[k].label}</b><small>{trSoft('ws.hdr.h_' + k)}</small></button> : null)}
                </React.Fragment>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Controls: the shortcut overlay (every bound control and key of the app, by area, searchable) -- the closest live thing to the mock's control sheet.
export function RibbonControls() {
  return <button type="button" className="ws-hbtn rb-controls" data-testid="rb-controls" title={tr('ws.rb.controls_tip')} aria-label={tr('ws.rb.controls_tip')} onClick={() => getQuick().toggle('overlay')}><G n="clip" s={14} /></button>;
}

// Toolbar style: one icon button that opens a Ribbon | Icons dropdown, inline in the tab row; the fold button stays in the tab row.
export function RibbonStyle() {
  const rp = useRibbonPref();
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef(null);
  const items = React.useMemo(() => [
    { key: 'ribbon', label: tr('ws.rb.style_ribbon'), on: !rp.icons },
    { key: 'icons', label: tr('ws.rb.style_icons'), on: rp.icons },
  ], [rp.icons]);
  const pick = (k) => setRibbon(k === 'icons' ? { icons: true, collapsed: false, maintain: true } : { icons: false, maintain: false }); // All toolbars = the 20 P6-style toolbars, then every group's own
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('[data-testid="rb-style"], [data-testid="rb-style-menu"]')) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <>
      <button type="button" ref={btn} className={'ws-hbtn rb-style' + (open ? ' open' : '')} data-testid="rb-style" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} title={tr('ws.rb.mode')} aria-label={tr('ws.rb.mode')} onClick={() => setOpen(!open)}>
        <G n={rp.icons ? 'menu' : 'bars'} s={14} /> <G n="chevd" s={10} />
      </button>
      {open ? <Pop anchor={btn} items={items} onPick={(it) => { pick(it.key); setOpen(false); }} onClose={() => setOpen(false)} testid="rb-style-menu" width={210} /> : null}
    </>
  );
}
export function RibbonFold() {
  const rp = useRibbonPref();
  return <button type="button" className="gtab rb-collapse" data-testid="rb-collapse" aria-pressed={rp.collapsed ? 'true' : 'false'} title={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} aria-label={rp.collapsed ? tr('ws.rb.expand') : tr('ws.rb.collapse')} onClick={() => setRibbon({ collapsed: !rp.collapsed })}><G n={rp.collapsed ? 'chevd' : 'chevu'} s={14} /></button>;
}

// The seldom-changed, per-browser settings of the tab row, inline: navigation (icons), toolbar style, the working layouts pill with the window
// layout chip on its right, the sliders button that opens the Layout popover directly, and Controls.
export function DisplayMenu({ app, tabs, tree, compact }) {
  return (
    <div className="hdr-display">
      <NavSeg />
      {tree ? null : <RibbonStyle />}
      {app && app.wsOpen ? <><LayoutPresets app={app} tabs={tabs} compact={compact} /><LayoutChip app={app} compact={compact} /></> : null}
      <RibbonControls />
    </div>
  );
}

// Right side of the tab row: project start (the KPI date picker), one status chip (status + stages) and the calculation stamp (short label, full text in the title).
export function MetaBar({ app, v }) {
  return (
    <div className="hdr-meta">
      <StartDate v={v} />
      <span className="st tchip" data-testid="hdr-status">
        <TermPopover term={/BASELINE/i.test(String(v.statusText || '')) ? 'baseline' : 'cpm'} app={app} testid="hdr-status-stage">
          <button type="button" onClick={() => openGuideById(app, /BASELINE/i.test(String(v.statusText || '')) ? 'baselines-and-compare' : 'schedule-f9-critical-path')} style={{ border: 0, background: 'none', padding: 0, color: 'inherit', fontFamily: 'inherit', fontSize: 'inherit', cursor: 'pointer' }}>{v.statusText}</button>
        </TermPopover>
        {v.stages.length > 1 ? (
          <span className="stages" data-testid="stages">
            {v.stages.slice(1).map(g => (
              <React.Fragment key={g.key}>
                <span className="arr">{'·'}</span>
                <TermPopover term={g.key === 's1' ? 'leveling' : g.key === 's2' ? 'optimized' : 'cpm'} app={app} testid={'hdr-stage-' + g.key}>
                  <button type="button" className={g.on ? 'on' : g.done ? 'done' : ''} onClick={() => openGlossaryDrawer({ query: g.key === 's0' ? 'Critical Path' : 'Leveling' })} style={{ border: 0, background: 'none', padding: 0, color: 'inherit', fontFamily: 'inherit', fontSize: 'inherit', cursor: 'pointer' }}>{g.label}</button>
                </TermPopover>
              </React.Fragment>
            ))}
          </span>
        ) : null}
        <TermPopover term="cpm" app={app} testid="hdr-status-help">
          <button type="button" data-testid="hdr-status-help" aria-label="Explain schedule stages (Guide 14 & 15)" onClick={() => openGuideById(app, 'schedule-f9-critical-path')} style={{ border: 0, background: 'none', padding: '0 0 0 4px', color: 'inherit', opacity: 0.8, fontFamily: 'inherit', fontSize: 'inherit', cursor: 'pointer' }}>?</button>
        </TermPopover>
      </span>
      {v.replaying && !v.simVisible ? <button type="button" className="st tchip" data-testid="hdr-skip-replay" onClick={v.onSkipPhase}>{tr('shell.level_skip')}</button> : null}
      {v.spider ? <ProfileChip s={v.spider} open={v.calcOpen} onToggle={v.onCalcToggle} full />
        : v.calcStamp ? <button type="button" className="stamp tchip" data-testid="calc-stamp" title={v.calcStamp + (v.calcHelp ? '\n' + v.calcHelp : '')} aria-label={String(v.calcStamp) + ' ' + String(tr('ws.gt.q_rib'))} aria-expanded={v.twOpen ? 'true' : 'false'} onClick={v.onTwToggle}>{v.calcStamp}</button> : null}
    </div>
  );
}

// the mock's short(): a visible label of up to 10 characters stays, a longer one keeps its first word (title and aria-label keep the full name)
const SHORT = { 'Schedule (CPM)': 'CPM', 'Calculation options': 'Options', 'Bar styles': 'Bars', 'Network logic': 'Logic', 'Monte Carlo': 'Simulate', 'Add activity': 'Add', 'Open project': 'Open', 'Critical path': 'Critical', 'Back to CPM': 'Back', 'Group and sort': 'Group', 'Link activities': 'Link', 'Unlink activities': 'Unlink', 'Level resources': 'Level', 'DCMA 14-point': 'DCMA', 'DCMA check': 'DCMA', 'Calculation log': 'Log', 'Activity codes': 'Codes' };
const short = (l) => (typeof l !== 'string' ? l : SHORT[l] || (l.length <= 10 ? l : l.split(/[ ,·]/)[0]));

function Cmd({ it, app, tabs, dis, m, iconOnly }) {
  if (it.rows) {
    const k = 'rb:' + it.key, open = m.open === k;
    return (
      <React.Fragment>
        <button type="button" ref={el => { m.refs.current[k] = el; }} className={'cmd rb-cmd rb-sub' + (open ? ' on' : '')} style={{ '--ic': hueOf(it.key) }} data-testid={it.testid} title={it.tip} aria-label={it.label} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => m.toggle(k)}>
          <Ico n={iconOf(it)} /><span>{short(it.label)}</span>{iconOnly ? <i className="rb-drop-caret" aria-hidden="true"><G n="chevd" s={9} /></i> : null}
        </button>
        {open ? <Pop anchor={{ current: m.refs.current[k] }} items={it.rows} onPick={m.pick} onClose={m.close} testid={'rb-menu-' + it.key} width={250} /> : null}
      </React.Fragment>
    );
  }
  const click = itemClick(it, app, tabs);
  return (
    <button type="button" className={'cmd rb-cmd' + (it.on ? ' on' : '') + (it.locked ? ' locked' : '')} style={{ '--ic': hueOf(it.key) }} data-testid={it.testid} data-pin={it.key.startsWith('sub:') ? undefined : it.twin || it.key} aria-pressed={it.pressed ? (it.on ? 'true' : 'false') : undefined} aria-selected={it.on && !it.pressed ? 'true' : undefined} aria-current={it.on && !it.pressed ? 'page' : undefined} aria-disabled={it.locked ? 'true' : undefined} data-tip={it.locked ? it.reason : undefined} disabled={it.disabled || dis} title={it.disabled || it.locked ? it.reason : it.tip} aria-label={it.locked ? it.label + ' (' + (it.locked === true ? it.reason : it.locked) + ')' : it.label} onClick={click}>
      <Ico n={iconOf(it)} /><span>{short(it.label)}</span>{it.locked ? <i className="rb-lock" data-testid="rb-lock"><G n="lock" s={9} />{it.locked === true ? null : it.locked}</i> : null}{it.hint ? <kbd>{it.hint}</kbd> : null}
    </button>
  );
}

// T-02-08 (UX-12): the 11 classic menus (and the group's Features submenu) behind ONE '☰ Menus' button. The dropdown is the shared
// keyboard menu (quick/ContextMenu.jsx): Enter / Space / Down open it, arrows walk the menus and their submenus, Esc closes and gives
// focus back to the button. Entries keep their bar-* test ids and run through the same pick -> runAct path.
const allMenus = (m, feat, calculated) => menusDropdown(m.bar, feat(), m.pick, reportsGroup({ t: tr, features: (m.ctx && m.ctx.features) || new Map(), role: (m.ctx && m.ctx.role) || 'planner', calculated: calculated(), pick: (act) => m.pick({ act }) }));
function MenusButton({ m, feat, calculated }) {
  const btn = React.useRef(null), open = m.open === 'rb:menus';
  const menu = React.useMemo(() => {
    if (!open || !btn.current) return null;
    const r = btn.current.getBoundingClientRect();
    return { x: Math.max(8, r.right - 250), y: r.bottom + 2, items: allMenus(m, feat, calculated), label: tr('ws.rb.menus_aria'), title: tr('ws.rb.menus_hd'), testid: 'rb-menus-menu', anchor: btn.current };
  }, [open]); // built when it opens: a re-render of the ribbon never moves focus out of the open menu
  const key = (e) => { if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !open) { e.preventDefault(); m.toggle('rb:menus'); } };
  return (
    <>
      <button type="button" ref={btn} className={'rb-menus-btn' + (open ? ' open' : '')} data-testid="rb-menus-btn" title={tr('ws.rb.menus_tip')} aria-label={tr('ws.rb.menus_aria')} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => m.toggle('rb:menus')} onKeyDown={key}>
        <G n="menu" s={14} /> {tr('ws.rb.c_menus')} <G n="chevd" s={10} />
      </button>
      {menu ? createPortal(<ContextMenu menu={menu} onClose={m.close} />, document.body) : null}
    </>
  );
}

// The Menus button at the right of the tab row (it stays when the ribbon is folded); › hides it, ‹ brings it back.
export function RibbonMenus({ app, m, tabs }) {
  const rp = useRibbonPref();
  if (!m.ready) return null;
  if (rp.menusHidden) return <button type="button" className="gtab rb-menus-show" data-testid="rb-menus-show" title={tr('ws.rb.menus_show')} aria-label={tr('ws.rb.menus_show')} onClick={() => setRibbon({ menusHidden: false })}>{'‹'} {tr('ws.rb.c_menus')}</button>;
  return (
    <>
      <MenusButton m={m} calculated={() => { const c = app.cpmForView ? app.cpmForView() : app.baseline; return !!(c && c.S); }} feat={() => ribbonModel(ribbonGroup(app), { ...m.ctx, tab: app.state.tab, sub: app.state.sub }, tabs).featItem} />
      <button type="button" className="gtab rb-menus-hide" data-testid="rb-menus-hide" title={tr('ws.rb.menus_hide')} aria-label={tr('ws.rb.menus_hide')} onClick={() => setRibbon({ menusHidden: true })}>{'›'}</button>
    </>
  );
}

// Every cluster of the open group is its own toolbar: a grip (drag to reorder, drop on a screen edge to dock), the buttons and a caret that adds or
// removes buttons. Ribbon mode labels the buttons and names the toolbar under them; Icons mode is 26 px icons. A toolbar id is group.cluster
// ('schedule.calc'); Edit is one toolbar for every group. Saved per browser (ribbonPref): order, hidden toolbars, hidden buttons, docked edges.
// `extra` = the conditional project chips (parity, playback, version ...); the Toolbars checklist is in the Layout popover and on right-click of the ribbon.
const barLabel = (it) => it.label || (it.special ? tr('ws.bar.' + it.key) : it.key);
const flip = (list, k) => (list.includes(k) ? list.filter(x => x !== k) : [...list, k]);

function Bars({ app, tabs, m, ctx, rp, iconOnly, special, gid, bars, extra }) {
  const [menu, setMenu] = React.useState(null);
  const [hosts, setHosts] = React.useState(null);
  const [ctxMenu, setCtxMenu] = React.useState(null); // Icons mode: the project chips beyond the calculation profile sit behind one button
  React.useLayoutEffect(() => {
    const q = (edge) => document.querySelector('[data-edge="' + edge + '"]');
    const next = { left: q('left'), right: q('right'), bottom: q('bottom') };
    if (next.left && next.right && next.bottom) setHosts(next);
  }, []);
  const maintain = maintainOn(rp), edges = rp.edges || {}, ids = bars.map(b => b.id);
  const order = barOrder(rp.order, ids), shown = order.filter(id => !rp.hidden.includes(id) && !edges[id]);
  // One row of toolbars; when the group is wider than the window the ribbon scrolls sideways (no More dump)
  const byId = new Map([...(Object.keys(edges).length ? HN.BAR_GROUPS.flatMap(g => ribbonModel(g.id, ctx, tabs).map(c => ({ id: tbId(g.id, c), gid: g.id, c }))) : []), ...bars].map(b => [b.id, b]));
  const drag = (id) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const box = document.querySelector('.ribbon'), me = e.currentTarget.closest('.tbx');
    if (!box || !me) return;
    // The toolbar itself travels with the pointer as a floating clone; the row keeps a dimmed
    // placeholder plus the drop-before/after indicator. The clone appears past a 4px threshold so plain clicks stay clean.
    let ghost = null, offX = 0, offY = 0;
    const startX = e.clientX, startY = e.clientY;
    let tgt = null, after = false;
    const clear = () => box.querySelectorAll('.tbx').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const dropGhost = () => { if (ghost) { ghost.remove(); ghost = null; } };
    const mv = (ev) => {
      if (!ghost) {
        if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 4) return;
        const r = me.getBoundingClientRect();
        ghost = me.cloneNode(true);
        ghost.className = 'rb-drag-ghost';
        ghost.removeAttribute('data-tb');
        Object.assign(ghost.style, { position: 'fixed', left: '0px', top: '0px', width: r.width + 'px', margin: '0', zIndex: '60', pointerEvents: 'none' });
        document.body.appendChild(ghost);
        offX = startX - r.left; offY = startY - r.top;
        me.classList.add('dragging');
      }
      ghost.style.transform = 'translate(' + (ev.clientX - offX) + 'px,' + (ev.clientY - offY) + 'px) rotate(.5deg)';
      let best = null, bd = 1e12;
      box.querySelectorAll('.tbx').forEach(x => {
        if (x.dataset.tb === id) return;
        const r = x.getBoundingClientRect(), dx = ev.clientX < r.left ? r.left - ev.clientX : ev.clientX > r.right ? ev.clientX - r.right : 0, dy = ev.clientY < r.top ? r.top - ev.clientY : ev.clientY > r.bottom ? ev.clientY - r.bottom : 0, d = dx * dx + dy * dy * 4;
        if (d < bd) { bd = d; best = x; }
      });
      clear();
      if (!best) { tgt = null; return; }
      tgt = best.dataset.tb; const r = best.getBoundingClientRect(); after = ev.clientX > r.left + r.width / 2; best.classList.add(after ? 'drop-after' : 'drop-before');
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      dropGhost(); clear(); if (me) me.classList.remove('dragging');
      const edge = dropEdge({ x: ev.clientX, y: ev.clientY }, box.getBoundingClientRect(), window.innerWidth);
      const next = { ...edges };
      if (edge) { next[id] = edge; setRibbon({ edges: next }); return; }
      if (next[id]) delete next[id];
      if (tgt) { const o = moveBar(rp.order, id, tgt, after, ids); setRibbon({ order: [...o, ...rp.order.filter(x => !o.includes(x))], edges: next }); }
      else if (edges[id]) setRibbon({ edges: next });
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  React.useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('.rb-tb-pop, .rb-ov-pop, .tbd, .pop, [role=menu]')) setMenu(null); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menu]);
  React.useEffect(() => {
    if (!ctxMenu) return undefined;
    const away = (e) => { if (!e.target.closest || !e.target.closest('.rb-ctx-pop, .rb-more, .export-menu, .pop')) setCtxMenu(null); };
    const esc = (e) => { if (e.key === 'Escape') setCtxMenu(null); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [ctxMenu]);
  const chips = extra || [], inline = iconOnly ? chips.filter(e => e.key === 'profile' || e.key === 'ver') : chips, more = iconOnly ? chips.filter(e => e.key !== 'profile' && e.key !== 'ver') : [];
  const seen = new Set();
  const openAt = (key) => (e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu && menu.id === key ? null : { id: key, x: r.left, y: r.bottom + 4 }); };
  const bar = (b, edge) => {
    const items = b.c.items.filter(it => tbOn(rp, b.id, it) && (edge || it.special || (!seen.has(it.key) && seen.add(it.key))));
    // UX-012: the generic "Add or remove buttons" name alone is shared by every toolbar chevron on the
    // screen - each one announces the cluster it opens so no two controls carry the same accessible name.
    const tbMenuName = tr('ws.rb.buttons') + ': ' + b.c.label;
    return (
      <React.Fragment key={b.id}>
      <div className={'tbx' + (b.c.id === 'subs' ? ' rb-cl-subs' : '') + (maintain && b.gid === gid ? ' grp-cur' : '')} data-style={b.style} data-tb={b.id} data-gid={b.gid} data-testid={(edge ? 'rb-edge-tb-' : 'rb-tb-') + b.id.replace('.', '-')}>
        <span className="grip" title={tr('ws.rb.drag', { name: b.c.label })} onPointerDown={drag(b.id)} >{iconOnly || edge ? null : b.c.label}</span>
        <div className="tb-col">
          <div className="rb-items">{items.map(it => (it.special ? special(it) : <Cmd key={it.key} it={it} app={app} tabs={m.tabs} m={m} iconOnly={iconOnly} />))}</div>
        </div>
        {edge ? null : <button type="button" className={'tbd' + (menu && menu.id === b.id ? ' on' : '')} data-testid={'rb-tb-menu-' + b.id.replace('.', '-')} title={tbMenuName} aria-label={tbMenuName} aria-haspopup="menu" aria-expanded={menu && menu.id === b.id ? 'true' : 'false'} onClick={openAt(b.id)}><G n="chevd" s={10} /></button>}
      </div>
      </React.Fragment>
    );
  };
  const cur = menu ? byId.get(menu.id) : null;
  return (
    <>
      {shown.map(id => bar(byId.get(id), false))}
      <div className="rb-sp" />
      {chips.length ? (
        <div className="rb-ctx" data-testid="rb-cl-context">
          {inline}
          {more.length ? <button type="button" className={'tbd all rb-more' + (ctxMenu ? ' on' : '')} data-testid="rb-ctx-more" title={tr('ws.rb.chips_tip')} aria-label={tr('ws.rb.chips_tip')} aria-haspopup="dialog" aria-expanded={ctxMenu ? 'true' : 'false'} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setCtxMenu(ctxMenu ? null : { right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 4 }); }}>{tr('ws.rb.chips')} <G n="chevd" s={10} /></button> : null}
        </div>
      ) : null}
      {ctxMenu ? createPortal(<div className="rb-ctx-pop" role="dialog" data-testid="rb-ctx-pop" aria-label={tr('ws.rb.chips_tip')} style={{ position: 'fixed', right: ctxMenu.right, top: ctxMenu.top, zIndex: 95 }}>{more}</div>, document.body) : null}
      {cur ? createPortal(
        <div className="export-menu rb-tb-pop" role="menu" data-testid="rb-tb-pop" style={{ position: 'fixed', left: Math.max(8, Math.min(menu.x, window.innerWidth - 330)), top: menu.y, zIndex: 95, maxHeight: 380, overflow: 'auto' }}>
          <>
              <div className="menu-hd">{tr('ws.rb.tb_buttons')}</div>
              {cur.c.items.map(it => { const k = cur.id + '|' + it.key, on = tbOn(rp, cur.id, it); return (
                <button type="button" role="menuitemcheckbox" aria-checked={on ? 'true' : 'false'} key={it.key} className="export-item rb-tb-row" data-testid={'rb-tb-item-' + k.replace(/[^a-z0-9]+/gi, '-')} onClick={() => setRibbon({ off: flip(rp.off, k) })}>
                  <span className="ck">{on ? '✓' : ''}</span>{it.icon ? <Ico n={iconOf(it)} s={14} /> : <span className="ic0" />}<span>{barLabel(it)}</span>{it.hint ? <kbd className="rt">{it.hint}</kbd> : null}
                </button>
              ); })}
              <div className="msep" />
              <button type="button" role="menuitem" className="export-item rb-tb-row" data-testid="rb-tb-reset" onClick={() => { setRibbon({ off: rp.off.filter(x => !x.startsWith(cur.id + '|')) }); setMenu(null); }}><span className="ck" /><span>{tr('ws.rb.tb_reset')}</span></button>
          </>
        </div>, document.body) : null}
      {hosts ? ['left', 'right', 'bottom'].map(edge => {
        const list = order.concat([...byId.keys()].filter(id => !order.includes(id))).filter(id => edges[id] === edge && byId.has(id) && !rp.hidden.includes(id));
        return list.length ? <React.Fragment key={edge}>{createPortal(list.map(id => bar(byId.get(id), true)), hosts[edge])}</React.Fragment> : null;
      }) : null}
    </>
  );
}

// The Toolbars checklist opened where you right-click the ribbon (the same list as in the Layout popover)
function ToolbarsPop({ at, bars, rp, onClose }) {
  React.useEffect(() => {
    const away = (e) => { if (!e.target.closest || !e.target.closest('.rb-tb-ctx')) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, []);
  return createPortal(
    <div className="export-menu rb-tb-pop rb-tb-ctx" role="menu" data-testid="rb-tb-pop" style={{ position: 'fixed', left: Math.max(8, Math.min(at.x, window.innerWidth - 330)), top: at.y, zIndex: 95, maxHeight: 380, overflow: 'auto' }}>
      <ToolbarList bars={bars} rp={rp} withStyle onDone={onClose} />
    </div>, document.body);
}

// The workflow strip template (Guided review, Generate): numbered steps with a caption, then groups of view buttons, each with a caption. One DOM for every workflow tab.
function Flow({ tid, cls = '', aria, steps, cur, cap, groups, label, sTid, onStep, vBtn }) {
  return (
    <div className={'assure' + cls} data-testid={tid} role="navigation" aria-label={aria} title={aria}>
      <div className="as-grp">
        <div className="as-steps">
          {steps.map((s, i) => <button type="button" key={s.id} className={'as-step' + (i === cur ? ' on' : i < cur ? ' done' : '')} aria-current={i === cur ? 'step' : undefined} title={s.tip} data-testid={sTid(s)} onClick={() => onStep(s, i)}><i>{s.n}</i><span>{label(s)}</span></button>)}
        </div>
        <span className="as-cap">{cap}</span>
      </div>
      {groups.map(g => <div className="as-grp" key={g.cap}><div className="as-vs">{g.items.map(vBtn)}</div><span className="as-cap">{g.cap}</span></div>)}
    </div>
  );
}

// Guided review (NAV-004): the four Analyse steps in the ribbon (the old S1 // .. S5 // names stay in the tooltips and in search). Diagnose shows its
// views beside the steps; the tools open on Plan and Schedule screens and say so in their tooltip.
function AssureFlow({ app, m, tabs, ctx }) {
  const { steps, tools } = assureFlow(fuseStrip({ ...ctx, tab: app.state.tab, sub: app.state.sub }, tabs), tr);
  const go = (it) => runAct(app, it.act, { tabs: m.tabs });
  const btn = (it) => <button type="button" key={it.key} className={'as-v' + (it.on ? ' on' : '')} aria-current={it.on ? 'page' : undefined} title={it.tip} data-testid={'fuse-' + it.key} onClick={() => go(it)}>{it.label.replace(/^S\d \/\/ /, '')}</button>;
  return <Flow tid="fuse-strip" aria={tr('ws.rb.flow_tip')} steps={steps.map(s => ({ ...s, tip: s.views.map(x => x.tip).join('\n') }))} cur={steps.findIndex(s => s.on)} cap={tr('ws.as.flow')}
    label={s => tr('ws.as.s_' + s.id)} sTid={s => 'fuse-' + s.views[0].key} onStep={s => go(s.views[0])} vBtn={btn}
    groups={[{ cap: tr('ws.as.diagnose'), items: steps[0].views.slice(1) }, { cap: tr('ws.as.tools'), items: tools }]} />;
}

// Model: ALICE and Intelligent Scheduling in seven steps (boards IS21-IS28). A step opens its first built view; the step's views sit beside the strip and again as sub-tabs under the ribbon.
const modelFlow = (app, ctx, tabs) => ribbonModel('model', { ...ctx, tab: app.state.tab, sub: app.state.sub }, tabs).flow;
const modelCur = (app, steps) => Math.max(0, Math.min(app.state.modelStep || 0, steps.length - 1));
const modelOpen = (app, m, it) => { app.setState({ modelView: it.key }); runAct(app, it.act, { tabs: m.tabs }); };
const modelOn = (app, s) => app.state.modelView && s.views.some(v => v.key === app.state.modelView) ? app.state.modelView : (s.views.find(v => !v.disabled) || {}).key;
function ModelFlow({ app, m, tabs, ctx }) {
  const { steps, tools } = modelFlow(app, ctx, tabs), cur = modelCur(app, steps), on = modelOn(app, steps[cur]);
  const btn = (it) => <button type="button" key={it.key} className={'as-v' + (it.key === on ? ' on' : '')} aria-current={it.key === on ? 'page' : undefined} disabled={it.disabled} title={it.reason || it.tip} data-testid={it.testid} onClick={() => modelOpen(app, m, it)}><G n={it.icon} s={14} /><span>{it.label}</span>{it.hint ? <kbd>{it.hint}</kbd> : null}</button>;
  const step = (s, i) => {
    const rulebookViewer = s.id === 'fourd' && app.project?.ext?.F187?.rulebookModel
      ? s.views.find(view => view.key === 'model:bim4d' && !view.disabled) : null;
    const v = rulebookViewer || s.views.find(view => !view.disabled);
    app.setState({ modelStep: i, modelView: v ? v.key : null });
    if (v) runAct(app, v.act, { tabs: m.tabs });
  };
  return <Flow tid="model-strip" cls=" model" aria={tr('ws.model.tip')} steps={steps.map(s => ({ ...s, tip: tr(s.id === 'compare' ? 'ws.model.t_compare' : 'ws.model.s_' + s.id) }))} cur={cur} cap={tr('ws.model.cap')}
    label={s => tr('ws.model.s_' + s.id)} sTid={s => 'model-s-' + s.id} onStep={step} vBtn={btn}
    groups={[{ cap: tr('ws.model.views', { step: tr('ws.model.s_' + steps[cur].id) }), items: steps[cur].views }, { cap: tr('ws.as.tools'), items: tools }]} />;
}
// the sub-tab strip under the ribbon (the .an-strip look of Assure's screens): one pill per view of the open step
function ModelSubs({ app, m, tabs, ctx }) {
  const { steps } = modelFlow(app, ctx, tabs), s = steps[modelCur(app, steps)], on = modelOn(app, s);
  return (
    <div className="an-strip model-subs" data-testid="model-subs" role="navigation" aria-label={tr('ws.model.views', { step: tr('ws.model.s_' + s.id) })}>
      <div className="seg">
        {s.views.map(it => <button type="button" key={it.key} className={'pill' + (it.key === on ? ' on' : '')} aria-current={it.key === on ? 'page' : undefined} disabled={it.disabled} title={it.reason || it.tip} data-testid={'model-sub-' + it.key.slice(6)} onClick={() => modelOpen(app, m, it)}><G n={it.icon} s={14} />{it.label}{it.hint ? <kbd>{it.hint}</kbd> : null}</button>)}
      </div>
    </div>
  );
}

// the same row for an analysis screen (owner, 2026-11-14): its sub-tabs sit under the ribbon as the Model views do; the screen's strip keeps caption and tags
function AreaSubs({ app, tabs, ctx }) {
  const tab = app.state.tab, items = areaSubs({ ...ctx, tab, sub: app.state.sub }, tabs, tr);
  if (!items) return null;
  return (
    <div className="an-strip model-subs" data-testid="area-subs" role="navigation" aria-label={tr('shell.area_' + tab)}>
      <div className="seg">
        {items.map(it => <button type="button" key={it.key} className={'pill' + (it.on ? ' on' : '')} aria-current={it.on ? 'page' : undefined} title={it.tip} data-testid={'sub-' + it.act.sub} onClick={() => runAct(app, it.act, { tabs })}><G n={it.icon} s={14} />{it.label}</button>)}
      </div>
    </div>
  );
}

// File: the first tab. Opens over the app and lists every classic menu on one page: left the menu, right its commands. Same `act`s as the Menus button.
export function FileTab({ app, m, tabs }) {
  const open = m.open === 'rb:file', btn = React.useRef(null), panel = React.useRef(null), [sec, setSec] = React.useState(0);
  const close = () => { m.close(); if (btn.current) btn.current.focus(); };
  React.useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', esc, true);
    if (panel.current) panel.current.focus();
    return () => document.removeEventListener('keydown', esc, true);
  }, [open]);
  if (!m.ready) return null;
  const feat = () => ribbonModel(ribbonGroup(app), { ...m.ctx, tab: app.state.tab, sub: app.state.sub }, tabs).featItem;
  const groups = open ? allMenus(m, feat, () => { const c = app.cpmForView ? app.cpmForView() : app.baseline; return !!(c && c.S); }) : [];
  if (open) {
    const proj = groups.find(g => g.key === 'bar:project');
    if (proj) {
      const at = proj.sub.findIndex(it => it.key === 'f:F12');
      const fire = (detail) => () => window.dispatchEvent(new CustomEvent('ws-plf', { detail }));
      proj.sub.splice(at < 0 ? proj.sub.length : at + 1, 0,
        { type: 'head', title: tr('ws.p6bp11.plf_hd') },
        { type: 'item', key: 'plf-import', label: tr('ws.p6bp10.import'), testid: 'plf-import', run: fire('import') },
        { type: 'item', key: 'plf-export', label: tr('ws.p6bp11.export'), testid: 'plf-export', run: fire('export') });
    }
  }
  const g = groups[sec] || groups[0];
  const row = (it, i) => {
    if (it.type === 'head') return <div className="fb-hd" key={'h' + i}>{it.title}</div>;
    const run = it.sub ? null : () => { if (it.locked || it.disabled) return; close(); it.run(); };
    return (
      <React.Fragment key={it.key}>
        {it.sep ? <div className="fb-sep" /> : null}
        {it.sub ? <div className="fb-hd">{it.label}</div> : <button type="button" className="fb-it" disabled={it.disabled} aria-disabled={it.locked ? 'true' : undefined} title={it.reason || undefined} data-testid={'file-' + it.testid} onClick={run}><span>{it.label}</span>{it.hint ? <kbd>{it.hint}</kbd> : null}</button>}
        {it.sub ? it.sub.map(row) : null}
      </React.Fragment>
    );
  };
  return (
    <>
      <button type="button" ref={btn} className="gtab grp rb-file" data-testid="rb-file" title={tr('ws.rb.c_file') + ' ' + tr('ws.gt.q_rib')} aria-label={tr('ws.rb.c_file') + ' ' + tr('ws.gt.q_rib')} aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} onClick={() => m.toggle('rb:file')}>{tr('ws.rb.c_file')}</button>
      {open ? createPortal(
        <div className="fb" role="dialog" aria-modal="true" aria-label={tr('ws.rb.c_file')} data-testid="file-page" ref={panel} tabIndex={-1}>
          <nav className="fb-nav">
            <button type="button" className="fb-back" data-testid="file-back" onClick={close}><G n="arrowl" s={14} /> {tr('ws.as.back')}</button>
            {groups.map((x, i) => <button type="button" key={x.key} className={'fb-n' + (x === g ? ' on' : '')} aria-current={x === g ? 'true' : undefined} data-testid={'file-n-' + x.key.replace(':', '-')} onClick={() => setSec(i)}>{x.label}</button>)}
          </nav>
          <div className="fb-main"><h2>{g ? g.label : ''}</h2><div className="fb-list">{g ? g.sub.map(row) : null}</div></div>
        </div>, document.body) : null}
    </>
  );
}

export function Ribbon({ app, v, tabs, extra, m,
  splitMenu = /** @type {import('../nav/optionETypes.ts').OptionEMenuGroup | null} */ (null),
  runSplitCommand = /** @type {((act: import('../nav/optionETypes.ts').OptionEAction) => void) | undefined} */ (undefined),
}) {
  const ready = m.ready, fuseOk = useFuse(), guided = fuseOk && guidedActive(app.state), rp = useRibbonPref();
  const hdrP = usePanels().get('header') || {};
  const p6Mode = hdrP.mode === 'p6' && !(app && app.state && app.state.simple && app.state.simple.on);
  const iconOnly = !!(rp.icons || p6Mode);
  const [pinCm, pinMenu] = usePinMenu();
  const [tbAt, setTbAt] = React.useState(null);
  const ribbonRef = React.useRef(null);
  const [scrollNav, setScrollNav] = React.useState({ left: false, right: false });
  const { gid, ctx, bars } = ribbonBars(app, m, tabs, rp, splitMenu, runSplitCommand);
  const slim = rp.collapsed && !rp.peek;
  React.useEffect(() => {
    const el = ribbonRef.current;
    if (!el || slim || iconOnly) { setScrollNav({ left: false, right: false }); return undefined; }
    const sync = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setScrollNav(s => (s.left === left && s.right === right ? s : { left, right }));
    };
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    const afterSwitch = () => {
      if (splitMenu) el.scrollLeft = 0;
      sync();
    };
    const canSchedule = typeof requestAnimationFrame !== 'undefined';
    if (!splitMenu || !canSchedule) afterSwitch();
    const raf = canSchedule ? requestAnimationFrame(afterSwitch) : 0;
    el.addEventListener('scroll', sync, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    if (ro) ro.observe(el);
    return () => {
      if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
      el.removeEventListener('scroll', sync);
      el.removeEventListener('wheel', onWheel);
      if (ro) ro.disconnect();
    };
  }, [gid, splitMenu?.id, iconOnly, slim, bars.length, hdrP.mode]);
  const scrollRibbon = (dir) => {
    const el = ribbonRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.4));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };
  React.useEffect(() => {
    if (!rp.peek) return undefined;
    const away = (e) => { if (!e.target.closest?.('.ribbon, .hdr-groups, .oe-combined .oe-menu-pair [data-menu-id], .pop, [role=menu]')) setPeek(false); };
    const esc = (e) => { if (e.key === 'Escape') setPeek(false); };
    const host = ribbonRef.current;
    const dismissOnCommand = (e) => {
      const cmd = e.target.closest?.('.rb-items button.cmd:not(.rb-sub)');
      if (cmd && host.contains(cmd)) setTimeout(() => setPeek(false), 0);
    };
    host?.addEventListener('click', dismissOnCommand);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => {
      host?.removeEventListener('click', dismissOnCommand);
      document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc);
    };
  }, [rp.peek]);
  const tbOf = (k) => m.tb.find(b => b.key === k) || {};
  const rd = ready && ctx.canRedo, save = tbOf('save'), dock = tbOf('dock');
  const special = (it) => {
    if (it.special === 'undo') return app ? <React.Fragment key="undo"><BackNav app={app} tid="rb-nav" ribbon fallback /><UndoMenu app={app} ribbon /></React.Fragment> : null;
    if (it.special === 'redo') return <button key="redo" type="button" className="cmd rb-cmd" data-testid="rb-redo" disabled={!rd} aria-label={tr('ws.bar.redo')} title={tr('ws.bar.redo') + ' (Ctrl+Y)'} onClick={() => runAct(app, { do: 'redo' })}><G n="redo" s={18} /><span>{tr('ws.bar.redo')}</span></button>;
    if (it.special === 'save') return <button key="save" type="button" className="cmd rb-cmd" data-testid="bar-tb-save" disabled={!ready || save.disabled} aria-disabled={save.locked ? 'true' : undefined} title={save.disabled || save.locked ? save.reason : tr('ws.bar.save')} onClick={() => { if (!save.locked) runAct(app, { do: 'save' }); }}><Ico n={p6IconOf({ key: 'act:save' })} /><span>{tr('ws.bar.save')}</span></button>;
    return (
      <React.Fragment key="dock">
        <button type="button" ref={el => { m.refs.current.dock = el; }} className={'cmd rb-cmd rb-sub' + (m.open === 'bar:dock' ? ' on' : '')} data-testid="bar-tb-dock" disabled={!ready || dock.disabled} title={dock.disabled ? dock.reason : tr('ws.bar.dock')} aria-label={tr('ws.bar.dock')} aria-haspopup="menu" onClick={() => m.toggle('bar:dock')}><Ico n="p6:tabs-v" /><span>{tr('ws.bar.dock')} {'▾'}</span>{iconOnly ? <i className="rb-drop-caret" aria-hidden="true"><G n="chevd" s={9} /></i> : null}</button>
        {ready && m.open === 'bar:dock' ? <Pop anchor={{ current: m.refs.current.dock }} items={dockItems(ctx)} onPick={m.pick} onClose={m.close} testid="bar-menu-dock" width={170} /> : null}
      </React.Fragment>
    );
  };
  const model = ready && (!splitMenu || splitMenu.id === 'schedule') && generateActive(app.state); // Schedule > Generate: the Model steps and their views (NAV-005)
  // where AnalysisShell draws the screen (App.jsx): an analysis tab, or Projects once its store is up
  const area = ready && !model && (ANALYSIS_TABS.includes(app.state.tab) || (app.state.tab === 'projects' && !!app.projApi));
  const showGuided = guided && (!splitMenu || splitMenu.id === 'analysis');
  const flow = showGuided || model ? <>{showGuided ? <AssureFlow app={app} m={m} tabs={tabs} ctx={ctx} /> : null}{model ? <ModelFlow app={app} m={m} tabs={tabs} ctx={ctx} /> : null}</> : null;
  return (
    <>
    {pinMenu}
    <KeyTips />
    {slim ? flow : (
    <div className="rb-scroll-wrap">
      {scrollNav.left ? <button type="button" className="rb-scroll-btn left" data-testid="rb-scroll-left" aria-label={tr('ws.rb.scroll_left')} title={tr('ws.rb.scroll_left')} onClick={() => scrollRibbon(-1)}><G n="chevl" s={14} /></button> : null}
      <div ref={ribbonRef} className={'ribbon' + (iconOnly ? ' icons' : '') + (p6Mode ? ' p6-icon-strip' : '')} data-testid="ribbon" data-mode={iconOnly ? 'icons' : 'ribbon'} data-group={gid} role="toolbar" aria-label={tr('ws.rb.aria', { group: tr('ws.hdr.g_' + gid) })} onContextMenu={(e) => { if (e.target.closest && e.target.closest('[data-pin]')) pinCm(e); else { e.preventDefault(); setTbAt({ x: e.clientX, y: e.clientY }); } }}>
        {flow}
        <Bars app={app} tabs={tabs} m={m} ctx={ctx} rp={rp} iconOnly={iconOnly} special={special} gid={gid} bars={bars} extra={extra} />
      </div>
      {scrollNav.right ? <button type="button" className="rb-scroll-btn right" data-testid="rb-scroll-right" aria-label={tr('ws.rb.scroll_right')} title={tr('ws.rb.scroll_right')} onClick={() => scrollRibbon(1)}><G n="chevr" s={14} /></button> : null}
    </div>
    )}
    {model ? <ModelSubs app={app} m={m} tabs={tabs} ctx={ctx} /> : null}
    {area ? <AreaSubs app={app} tabs={tabs} ctx={ctx} /> : null}
    {tbAt ? <ToolbarsPop at={tbAt} bars={bars} rp={rp} onClose={() => setTbAt(null)} /> : null}
    </>
  );
}
