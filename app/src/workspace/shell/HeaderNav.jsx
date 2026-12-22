// Header pieces of U10: the layout options popover
// (navigation, density, KPI strip, the "where did every tab go" table) and the search button. The grouped ribbon (Ribbon.jsx) is the default navigation (owner choice, Option A);
// the flat tab row stays available; Header.jsx chooses between them from the header option 'nav'.
import React from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import hx from '../../i18n/ws/headerx.json' with { type: 'json' };
import { G } from './glyphs.jsx';
import { engineView, engineCopy } from '../logic/headerChip.js';
import { usePanels } from './adapter.js';
import * as HN from '../logic/headerNav.js';
import { getQuick } from '../logic/quick.js';
import { useFuse, setFuse } from '../logic/fusePref.js';
import { RIBBON_PRESETS, activeRibbonPreset, applyRibbonPreset } from '../logic/ribbonPresets.js';
import { tabLabelKey } from '../../ids.js';
import { useRibbonPref, setRibbon } from '../logic/ribbonPref.js';
import { maintainOn } from '../logic/ribbon.js';
import ToolbarList from './ToolbarList.jsx';
import UiModeToggle from './UiModeToggle.jsx';
import { useUiMode } from './useUiMode.js';

addStrings(hx);

export const tabName = (k) => tr(tabLabelKey(k));

const Seg = ({ value, options, onPick, testid }) => (
  <div className="seg" role="radiogroup">{options.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={value === k ? 'true' : 'false'} className={'pill' + (value === k ? ' on' : '')} data-testid={testid + '-' + k} onClick={() => onPick(k)}>{l}</button>)}</div>
);

// The layout popover: presets, Maintain, navigation style, density, KPI strip, units, the Toolbars checklist and the table of where every tab went.
// getBars (grouped header only) = the toolbars the ribbon shows now; without it the popover has no Units / Toolbars sections.
export function LayoutMenu({ app, iconOnly, getBars, kpiVisible }) {
  const P = usePanels(), h = P.get('header'), open = app.state.menu === 'layout', fuse = useFuse(), rp = useRibbonPref();
  const units = open && app.unitsSwitchVals ? app.unitsSwitchVals(true) : null;
  const unitsOff = !!(units && units.every(u => u.off));
  const set = (p) => P.patch('header', p);
  const curPreset = activeRibbonPreset(h, fuse, rp);
  const rows = HN.mappingTable().rows;
  const wrapRef = React.useRef(null), popRef = React.useRef(null), [flip, setFlip] = React.useState(false);
  React.useEffect(() => {
    if (!open) return undefined;
    const close = () => app.setState(s => (s.menu === 'layout' ? { menu: null } : null));
    const onOut = (e) => { if (!wrapRef.current || !wrapRef.current.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', onOut, true);
    document.addEventListener('click', onOut, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOut, true);
      document.removeEventListener('click', onOut, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, app]);
  React.useLayoutEffect(() => {
    if (!open) { setFlip(false); return; }
    const el = popRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!flip && r.left < 8) setFlip(true);
    else if (flip && r.right > window.innerWidth - 8) setFlip(false);
  });
  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button type="button" className={'ws-hbtn hdr-layout' + (open ? ' open' : '')} data-testid="hdr-layout" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} title={tr('ws.hdr.layout')} aria-label={tr('ws.hdr.layout')}
        onClick={() => app.setState(s => ({ menu: s.menu === 'layout' ? null : 'layout', exportOpen: false, twOpen: false }))}><G n={iconOnly ? 'sliders' : 'dens'} s={14} />{iconOnly ? null : tr('ws.hdr.layout')}</button>
      {open ? (
        <div ref={popRef} style={flip ? { left: 0, right: 'auto' } : undefined} className="export-menu hdr-layout-pop" role="dialog" aria-label={tr('ws.hdr.layout')} data-testid="hdr-layout-pop">
          <div className="menu-hd">{tr('ws.hdr.presets')}</div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{RIBBON_PRESETS.map(pr => <button type="button" key={pr.id} className={'pill' + (curPreset === pr.id ? ' on' : '')} aria-pressed={curPreset === pr.id ? 'true' : 'false'} data-testid={'hdr-preset-' + pr.id} title={tr(pr.tipKey || 'ws.hdr.presets_tip')} onClick={() => applyRibbonPreset(pr.id)}>{tr(pr.labelKey)}</button>)}</div>
          {getBars ? <label className="row" title={tr('ws.hdr.maintain_tip')} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" data-testid="hdr-maintain" checked={maintainOn(rp)} onChange={e => setRibbon({ maintain: e.target.checked })} />{tr('ws.hdr.maintain')}</label> : null}
          <div className="menu-hd">{tr('ws.hdr.nav')}</div>
          <div className="row"><Seg testid="hdr-nav" value={h.nav} options={[['tabs', tr('ws.hdr.nav_tabs')], ['groups', tr('ws.hdr.nav_groups')]]} onPick={(k) => set({ nav: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.density')}</div>
          <div className="row"><Seg testid="hdr-density" value={h.density} options={[['comfortable', tr('ws.hdr.comfortable')], ['compact', tr('ws.hdr.compact_short')]]} onPick={(k) => set({ density: k })} /></div>
          <div className="menu-hd">{tr('ws.hdr.kpi_strip')}</div>
          <div className="row"><Seg testid="hdr-kpi" value={h.kpi} options={[['open', tr('ws.hdr.kpi_open')], ['line', tr('ws.hdr.kpi_line')]]} onPick={(k) => set({ kpi: k })} /></div>
          {kpiVisible === false ? <div className="note hdr-inline-note" data-testid="hdr-kpi-note">{tr('ws.hdr.kpi_screen_note')}</div> : null}
          <label className="row" title={tr('ws.hdr.focus_tip')} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" data-testid="hdr-focus-mode" checked={!!h.focus} onChange={e => set({ focus: e.target.checked })} />{tr('ws.hdr.focus')}</label>
          <label className="row" title={tr('ws.rvux.fuse_strip_tip')} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" data-testid="hdr-fuse" checked={fuse} onChange={e => setFuse(e.target.checked)} />{tr('ws.rvux.fuse_strip')}</label>
          {units ? (
            <>
              <div className="menu-hd">{tr('ws.hdr.units')}</div>
              {unitsOff ? <div className="note hdr-inline-note" data-testid="units-off-note">{tr('ws.hdr.units_off')}</div> : null}
              <div className="row">
                <div className={'seg' + (unitsOff ? ' is-disabled' : '')} role="radiogroup" aria-label={tr('ws.hdr.units')} aria-disabled={unitsOff ? 'true' : undefined} title={tr('nav.units_switch_title')} data-testid="units-switch">
                  {units.map(u => <button key={u.key} type="button" role="radio" aria-checked={!u.off && u.on ? 'true' : 'false'} aria-disabled={u.off ? 'true' : undefined} onClick={u.onClick} disabled={u.off} title={u.off ? tr('ws.hdr.units_off') : undefined} className={'pill' + (!u.off && u.on ? ' on' : '')} data-testid={'units-' + u.key}>{u.label}</button>)}
                </div>
              </div>
            </>
          ) : null}
          {open && getBars ? <div className="hdr-tb-list"><ToolbarList bars={getBars()} rp={rp} withStyle withMaintain={false} /></div> : null}
          {open && !getBars ? <div className="note hdr-inline-note" data-testid="hdr-tabs-ribbon-note">{tr('ws.hdr.tabs_ribbon_note')}</div> : null}
          <details className="map" data-testid="hdr-mapping-d">
            <summary>{tr('ws.hdr.mapping')}</summary>
            <table data-testid="hdr-mapping"><thead><tr><th>{tr('ws.hdr.today')}</th><th>{tr('ws.hdr.new_place')}</th></tr></thead>
              <tbody>{rows.map(r => { const dest = r.direct ? tr('ws.hdr.g_' + r.group) : tr('ws.hdr.g_' + r.group) + ' › ' + tabName(r.tab); return <tr key={r.tab} data-testid={'hdr-map-' + r.tab}><td>{tabName(r.tab)}</td><td><button type="button" className="hdr-map-go" data-testid={'hdr-map-go-' + r.tab} onClick={() => app.setState({ tab: r.tab, menu: null })}>{dest}</button></td></tr>; })}</tbody></table>
          </details>
          <div className="note">{tr('ws.hdr.layout_note')}</div>
        </div>
      ) : null}
    </div>
  );
}

export function EngineChip({ app, v, variant }) { // The active AI engine, the same reading the status bar uses. Click opens Models.
  const view = engineView(v && v.agChat);
  const copy = engineCopy(view);
  const full = copy.literal ? (copy.label || tr('ws.hdrx.engine_none')) : tr(copy.labelKey);
  const short = copy.literal ? (copy.short || tr('ws.hdrx.engine_none')) : tr(copy.shortKey);
  const status = variant === 'status';
  const open = () => {
    if (v && typeof v.onAgOpenModels === 'function') v.onAgOpenModels();
    else if (app && app.setState) app.setState({ tab: 'models', menu: null });
  };
  return (
    <button type="button" className={status ? 'it' : 'ws-hbtn'} data-testid={status ? 'ws-sb-ai' : 'hdr-engine'} data-kind={view.kind} data-ready={view.ready ? '1' : '0'}
      title={full} aria-label={full} onClick={open}
      style={status ? undefined : { maxWidth: 112, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{status ? full : short}</button>
  );
}

export function P6ChromeSwitch({ app }) {
  const P = usePanels(), hdrP = P.get('header') || {};
  const p6On = hdrP.mode === 'p6' && !(app && app.state && app.state.simple && app.state.simple.on);
  // Hooks first, always: useUiMode must run before any conditional early return below.
  const newUi = useUiMode() === 'new';
  if (!p6On) return null;
  const chromeClassic = (hdrP.p6Chrome || hdrP.p6Skin || 'classic') !== 'modern';
  // New UI only, so the Old UI pixels stay untouched: the caption plus the adjacent Old UI / New UI switch
  // make "what does each pair change" unambiguous, while Old UI keeps its bare segment and the Settings route.
  if (!newUi) return (
    <span className="p6c-chrome-seg" role="group" aria-label={tr('ws.p6c.sec_chrome')} data-testid="rb-p6-chrome-switch" data-feature="P6R-07">
      <button type="button" className={'gtab' + (chromeClassic ? ' on' : '')} data-testid="rb-p6-chrome-classic" aria-pressed={chromeClassic ? 'true' : 'false'} title={tr('ws.p6c.chrome_classic')} onClick={() => P.patch('header', { p6Chrome: 'classic' })}>{tr('ws.p6c.classic')}</button>
      <button type="button" className={'gtab' + (!chromeClassic ? ' on' : '')} data-testid="rb-p6-chrome-modern" aria-pressed={!chromeClassic ? 'true' : 'false'} title={tr('ws.p6c.chrome_modern')} onClick={() => P.patch('header', { p6Chrome: 'modern' })}>{tr('ws.p6c.modern_short')}</button>
    </span>
  );
  return (
    <span className="p6c-style-pair">
      <span className="p6c-chrome-seg" role="group" aria-label={tr('ws.p6c.sec_chrome')} data-testid="rb-p6-chrome-switch" data-feature="P6R-07">
        <span className="p6c-seg-cap" aria-hidden="true">{tr('ws.p6c.seg_cap')}</span>
        <button type="button" className={'gtab' + (chromeClassic ? ' on' : '')} data-testid="rb-p6-chrome-classic" aria-pressed={chromeClassic ? 'true' : 'false'} title={tr('ws.p6c.chrome_classic')} onClick={() => P.patch('header', { p6Chrome: 'classic' })}>{tr('ws.p6c.classic')}</button>
        <button type="button" className={'gtab' + (!chromeClassic ? ' on' : '')} data-testid="rb-p6-chrome-modern" aria-pressed={!chromeClassic ? 'true' : 'false'} title={tr('ws.p6c.chrome_modern')} onClick={() => P.patch('header', { p6Chrome: 'modern' })}>{tr('ws.p6c.modern_short')}</button>
      </span>
      <UiModeToggle app={app} />
    </span>
  );
}

export function SearchButton({ app }) {
  const pal = app.wsFeature ? app.wsFeature('F28') : null, hint = pal && pal.hotkey ? pal.hotkey : 'F2';
  return (
    <button type="button" className="hdr-search" data-testid="hdr-search" title={tr('ws.hdr.search_title')} aria-label={tr('ws.hdr.search')} onClick={() => (pal ? getQuick().open('palette') : app.wsOpen('U01'))}>
      <G n="search" s={14} /><span className="t">{tr('ws.hdr.search')}</span><kbd>{hint}</kbd>
    </button>
  );
}
