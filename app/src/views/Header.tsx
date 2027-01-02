import { BrandLogo } from './BrandMark.tsx';
import ParityBadge from '../projects/ParityBadge.tsx';
import React, { useState, useEffect } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ContextMenu from '../workspace/quick/LazyContextMenu.tsx';
import { LangSettings } from './LangPick.tsx';
import { SheetAskSetting, LearnedExport } from './SheetPick.tsx';
import AccountSettings from './AccountSettings.tsx';
import AccountMenu from './AccountMenu.tsx';
import ProjectSwitcher, { ProjectHeaderActions as RawProjectHeaderActions } from './ProjectSwitcher.jsx';
import RawHelpDot from '../help/HelpDot.tsx';
import { openHelp } from '../help/open.js';
import { openGlossaryDrawer } from '../help/plannerGlossaryCore.js';
import { openGuideForScreen } from '../help/plannerGuidesMap.ts';
import { screenFidFor } from '../workspace/logic/tabFNumbers.ts';
import { reopenPlannerWelcome, setChecklistOpen, startGuidedTour } from '../onboarding/plannerOnboarding.ts';
import { tr, addStrings, useLocale } from '../i18n/index.js';
import { useWsStrings } from '../workspace/strings.js';
import deckStrings from '../i18n/ws/deck.json' with { type: 'json' };
import './header-deck.css';
import { readWsDeckCollapsed, writeWsDeckCollapsed, wsDeckToggleProps, deckApplies, modelChipNarrow, readHdrRightCollapsed, writeHdrRightCollapsed, hdrRightToggleProps } from '../workspace/logic/wsDeck.ts';
import { formatModelChipLabel } from '../workspace/logic/headerChip.js';
import { dismissOn } from '../util/dismiss.ts';
import { bestEffort } from '../util/safe.ts';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { modelLabel } from '../agent/models.js';
import { ProfileChip as RawProfileChip, ProfileChoice, SpiderLevelMenu as RawSpiderLevelMenu, VarLoadChip } from './SpiderBits.tsx';
import { ruleMenuItems } from '../plugins/engineList.js';
import { HeaderButtons, ChromeToggles } from '../workspace/ShellChrome.jsx';
import { LayoutMenu as RawLayoutMenu, P6ChromeSwitch, SearchButton } from '../workspace/shell/HeaderNav.jsx';
import { useNavMode } from '../workspace/logic/navMode.ts';
import { Ribbon, GroupTabs, RibbonFold, RibbonMenus, DisplayMenu, FileTab, ribbonBars } from '../workspace/shell/Ribbon.jsx';
import { useBar } from '../workspace/shell/ShellBar.tsx';
import QuickPins from '../workspace/shell/QuickPins.tsx';
import ModeSwitch from '../workspace/shell/ModeSwitch.jsx';
import SimpleSwitch from '../workspace/shell/SimpleSwitch.tsx';
import { WhatsNewHeaderButton } from './WhatsNewHeaderButton.tsx';
import { useRibbonPref, setPeek } from '../workspace/logic/ribbonPref.js';
import { getUiMode, subscribeUiMode } from '../workspace/logic/uiMode.ts';
import { formFactor } from '../workspace/phone/phone-shell.ts';
import OptionENavBar from '../workspace/nav/OptionENavBar.tsx';
import { FavTabStar } from '../workspace/shell/Favs.jsx';
import { ToastStack } from '../workspace/shell/ActivityCentre.jsx';
import { usePanels } from '../workspace/shell/adapter.js';
import { MODES, currentMode, registerMenuBar } from '../workspace/logic/modes.js';
import UndoMenu from './UndoMenu.tsx';
import RawBackNav from '../workspace/quick/BackNav.tsx';

type LooseComp = (props: Record<string, any>) => React.ReactElement | null;
const G = RawG as LooseComp;
const HelpDot = RawHelpDot as LooseComp;
const ProjectHeaderActions = RawProjectHeaderActions as LooseComp;
const ProfileChip = RawProfileChip as LooseComp;
const SpiderLevelMenu = RawSpiderLevelMenu as LooseComp;
const LayoutMenu = RawLayoutMenu as LooseComp;
const BackNav = RawBackNav as LooseComp;
import SaveSettings from './SaveSettings.tsx';
import { openSettings } from './settings/open.ts';
import ViewerBanner, { EditionBanner, useViewOnly, viewOnlyTitle } from '../workspace/shell/ViewerBanner.jsx';
import LoginGate from '../workspace/shell/LoginGate.jsx';
import WinControls from '../workspace/shell/WinControls.tsx';
import TrialExpired from './TrialBits.tsx';
import { isFocusTab } from '../workspace/logic/focusTabs.js';
import { useMemberHidden, activeProjectId, isPartHidden, isTabHidden } from '../workspace/logic/memberHidden.ts';

export interface HeaderProps {
  v: any;
  pv: any;
  app: any;
}

const P6Bar = React.lazy(() => import('../workspace/p6mode/Bar.tsx'));
registerMenuBar('p6', P6Bar);
const ResumeAsk = React.lazy(() => import('./ResumeAsk.tsx'));
const ResumeAskIfAny = ({ app }: { app: any }) => (app && app.state && app.state.resumeAsk ? <React.Suspense fallback={null}><ResumeAsk app={app} /></React.Suspense> : null);

addStrings(deckStrings);

// Rule option vocabulary: the SCHEDOPTIONS codes themselves, as the F19 rule radios show them (the codes are locked command words, never translated).
const RULES: ReadonlyArray<string> = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
// Chip option words route through the reviewed tables like every other seat (T-17-05); an unknown key falls back to the view-model label.
const OBJ_WORD: Record<string, string> = { time: 'ws.opts.o_time', cost: 'ws.opts.o_cost' };
const EFF_WORD: Record<string, string> = { quick: 'ws.opts.ef_quick', standard: 'ws.opts.ef_standard', deep: 'ws.opts.ef_deep' };

function modelFace(model: string, full: string, narrow?: boolean, short?: boolean): string {
  const face = (model || full).replace(/^Claude\s+/, '').replace(/^[^/\s]+\//, '').replace(/\s*\(.*\)$/, '');
  if (!narrow) return short ? face : (model || full);
  return formatModelChipLabel((model || face) + ' · ') || face;
}
function useHeaderWidth(): number {
  const [w, setW] = useState<number>(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  useEffect(() => {
    const f = () => setW(window.innerWidth);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return w;
}
function WsDeckToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  useLocale();
  const p = wsDeckToggleProps(collapsed);
  return (
    <button type="button" className={'ws-deck-toggle' + (collapsed ? ' is-collapsed' : '')} data-testid="ws-deck-toggle"
      aria-expanded={p.ariaExpanded ? 'true' : 'false'} aria-label={tr(p.labelKey)} title={tr(p.titleKey)} onClick={onToggle}>
      <G n={collapsed ? 'chevl' : 'chevr'} s={12} />
    </button>
  );
}
function HdrRightToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  useLocale();
  const p = hdrRightToggleProps(collapsed);
  return (
    <button type="button" className={'btn icon hdr-right-toggle' + (collapsed ? ' is-collapsed on' : '')} data-testid="hdr-right-toggle" aria-controls="hdr-right-extras"
      aria-expanded={p.ariaExpanded ? 'true' : 'false'} aria-label={tr(p.labelKey)} title={tr(p.titleKey)} onClick={onToggle}>
      <G n={collapsed ? 'chevl' : 'chevr'} s={12} />
    </button>
  );
}
function ModelReadout({ c, onSetup, short, narrow }: { c: any; onSetup: () => void; short?: boolean; narrow?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = React.useRef<HTMLDivElement | null>(null), btn = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => open ? dismissOn(document, (t) => !!(root.current && root.current.contains(t as Node)), (why) => { setOpen(false); if (why === 'esc' && btn.current) btn.current.focus(); }) : undefined, [open]);
  if (!c) return null;
  const cur = c.options.find((o: any) => o.id === c.value) || c.options[0];
  const pick: CSSProperties = { width: '100%', marginTop: 2 }, fld: CSSProperties = { display: 'block', fontSize: 11, marginBottom: 8 };
  const on = c.options.filter((o: any) => o.ok && o.id !== 'rules'), model = c.value !== 'rules' && c.model ? modelLabel(c.model) : '';
  const full = cur.label.replace(/ — .*/, '') + (model ? ' · ' + model : '');
  const conn = c.value === 'rules' ? '' : ' · ' + tr(cur.ok ? 'ws.a11y.connected' : 'ws.a11y.not_connected');
  const shown = modelFace(model, full, narrow, short);
  return (
    <div ref={root} className="hdr-model-wrap" style={{ position: 'relative' }}>
      <button ref={btn} type="button" className={(short ? 'btn hdr-model' : 'btn ghost') + (narrow ? ' is-narrow' : '')} data-testid="model-readout" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} aria-label={full + conn} title={full + conn} onClick={() => setOpen((o) => !o)}
        style={short || narrow ? undefined : { maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5, padding: '5px 8px' }}>
        {(on.length ? on : [null]).map((o: any, i: number) => short
          ? <span key={i} className="hdr-dot" data-on={o ? '1' : '0'} aria-hidden="true" title={o ? o.label : undefined}>&bull;</span>
          : <span key={i} data-on={o ? '1' : '0'} aria-hidden="true" title={o ? o.label : undefined} style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', marginRight: 4, background: o ? '#3FB27F' : 'transparent', boxShadow: o ? undefined : 'inset 0 0 0 1.5px #7D8F86' }} />)}
        {short ? <> <span className="hdr-model-t">{shown}</span></> : shown}</button>
      {open ? (
        <div className="export-menu" role="dialog" aria-label={tr('modelsetuptab.readout_title')} data-testid="model-readout-panel" style={{ width: 280 }}>
          <div className="menu-hd">{tr('modelsetuptab.readout_title')}</div>
          <div style={{ padding: '2px 10px 4px' }}>
            <label style={fld}>{tr('modelsetuptab.provider')}
              <select value={c.value} onChange={(e) => c.onProvider(e.target.value)} className="grant-add" style={pick} data-testid="model-readout-provider">
                {c.options.map((o: any) => <option key={o.id} value={o.id} disabled={!o.ok}>{o.label}</option>)}
              </select>
            </label>
            {c.value !== 'rules' ? (
              <label style={fld}>{tr('modelsetuptab.model')}
                <select value={c.model} onChange={(e) => c.onModel(e.target.value)} className="grant-add" style={pick} data-testid="model-readout-model">
                  {c.models.map((m: string) => <option key={m} value={m}>{modelLabel(m)}</option>)}
                </select>
              </label>
            ) : null}
            {c.options.filter((o: any) => o.canLogin).map((o: any) => (
              <div key={'login-' + o.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 11 }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.label}{o.email ? ' · ' + o.email : ''}</span>
                {!(o.signedIn ?? o.ok) || !o.email ? (
                  <button type="button" className="btn ghost" style={{ fontSize: 11, padding: '2px 6px' }} data-testid={'model-login-' + o.id}
                    aria-label={tr('ws.set.login_aria_connect', { name: o.label.replace(/ — .*/, '') })} onClick={() => o.onLogin && o.onLogin()}>{tr('ws.set.login_connect')}</button>
                ) : (
                  <button type="button" className="btn ghost" style={{ fontSize: 11, padding: '2px 6px' }} data-testid={'model-logout-' + o.id}
                    aria-label={tr('ws.set.login_aria_disconnect', { name: o.label.replace(/ — .*/, '') })} onClick={() => o.onLogout && o.onLogout()}>{tr('ws.set.login_disconnect')}</button>
                )}
              </div>
            ))}
            <div style={{ fontSize: 10.5, opacity: 0.7, lineHeight: 1.4 }}>{tr('modelsetuptab.readout_hint')}</div>
          </div>
          <button type="button" className="export-item" data-testid="model-readout-setup" onClick={() => { setOpen(false); onSetup(); }}>{tr('modelsetuptab.open_setup')}</button>
        </div>
      ) : null}
    </div>
  );
}

function ScreenFidBadge({ app }: { app: any }) {
  const tab = app && app.state ? app.state.tab : 'gantt';
  const ws = app && app.state ? app.state.ws : null;
  const focusWin = ws && ws.focus && ws.wins && ws.wins[ws.focus] ? ws.wins[ws.focus] : null;
  const fid = screenFidFor({ tab, focusWinId: focusWin && focusWin.id });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const base = focusWin && app && app.wsFeatureName ? app.wsFeatureName(focusWin.id) : (tab || 'Solvarium');
    document.title = `Solvarium · ${base} (${fid})`;
  }, [tab, fid]);
  return (
    <button
      type="button"
      className="btn ghost"
      data-testid="hdr-screen-fid"
      title={`Screen ${fid} — click to open the How-to guide for ${fid}`}
      aria-label={`Screen ${fid} guide`}
      onClick={() => openGuideForScreen(app, fid)}
      style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)', paddingInline: 6 }}
    >
      {fid}
    </button>
  );
}

function HelpMenu({ app, compact }: { app: any; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = React.useRef<HTMLDivElement | null>(null), btn = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => open ? dismissOn(document, (t) => !!(root.current && root.current.contains(t as Node)), (why) => { setOpen(false); if (why === 'esc' && btn.current) btn.current.focus(); }) : undefined, [open]);
  const pick = (fn?: () => void) => () => { setOpen(false); if (fn) fn(); };
  const tourId = app?.state?.tab === 'gantt' ? 'gantt' : app?.state?.tab === 'data' ? 'activities' : 'home';
  const isDemo = typeof window !== 'undefined' && (!!(window as any).__SOLV_DEMO__ || (window.location && /^\/demo(\/|$)/.test(window.location.pathname)));
  return (
    <div ref={root} className="hdr-help-cluster" data-testid="hdr-help-cluster">
      {isDemo && app && app.wsOpen ? (
        <>
          <button type="button" onClick={() => app.wsOpen('F220')} className={compact ? 'btn hdr-help-btn' : 'btn ghost hdr-help-btn'} data-testid="hdr-demo-howto" title={tr('ws.ph.gloss_open_f220')} aria-label={tr('ws.ph.gloss_open_f220')}>
            <span className="hdr-lbl">{tr('ws.ui.hdr_guides')}</span>
          </button>
          <button type="button" onClick={() => app.wsOpen('F221')} className={compact ? 'btn hdr-help-btn' : 'btn ghost hdr-help-btn'} data-testid="hdr-demo-lessons" title={tr('learn.btn_practice_lessons') + ' (F221)'} aria-label={tr('learn.btn_practice_lessons')}>
            <span className="hdr-lbl">{tr('ws.ui.hdr_lessons')}</span>
          </button>
        </>
      ) : null}
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} className={compact ? 'btn icon hdr-help-btn icon-only' : 'btn icon ghost hdr-help-btn icon-only'} data-testid="help-link" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} title={tr('help.help_link_title')} aria-label={tr('help.help')}>
        <G n="help" s={14} />
      </button>
      {open ? (
        <div className="export-menu" role="menu" aria-label={tr('help.help')} data-testid="hdr-help-menu" style={{ width: 248 }}>
          <div className="menu-hd">{tr('help.help')}</div>
          {app && app.wsOpen ? <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-f220" onClick={pick(() => app.wsOpen('F220'))}>How-to Center (F220)</button> : null}
          {app && app.wsOpen ? <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-f221" onClick={pick(() => app.wsOpen('F221'))}>{tr('learn.btn_practice_lessons')} (F221)</button> : null}
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-glossary" onClick={pick(() => openGlossaryDrawer())}>P6 / MS Project / Spider Glossary</button>
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-checklist" onClick={pick(() => setChecklistOpen(true))}>Start here checklist</button>
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-tour" onClick={pick(() => startGuidedTour(tourId))}>Start guided tour</button>
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-welcome" onClick={pick(() => reopenPlannerWelcome())}>Welcome &amp; background picker</button>
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-help-centre" onClick={pick(() => openHelp('help'))}>Help centre &amp; release notes</button>
          <a role="menuitem" className="export-item" data-testid="hdr-help-docs" href="/docs/" target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>Full documentation (/docs)</a>
        </div>
      ) : null}
    </div>
  );
}

function SettingsMenu({ app, hideAi }: { app: any; hideAi?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = React.useRef<HTMLDivElement | null>(null), btn = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => open ? dismissOn(document, (t) => !!(root.current && root.current.contains(t as Node)), (why) => { setOpen(false); if (why === 'esc' && btn.current) btn.current.focus(); }) : undefined, [open]);
  return (
    <div ref={root} style={{ position: 'relative' }}>
      <button type="button" ref={btn} className="btn icon" data-testid="settings-toggle" title={tr('shell.settings')} aria-label={tr('shell.settings')} aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen((o) => !o)}><G n="gear" s={14} /></button>
      {open ? <div className="export-menu" data-testid="settings-panel" style={{ width: 268, maxHeight: 'calc(100vh - 70px)', overflowY: 'auto' }}><div className="menu-hd">{tr('shell.settings')}</div><button type="button" className="export-item" data-testid="settings-open-page" onClick={() => { setOpen(false); openSettings(app, 'general'); }}>{tr('ws.set.all')}</button><SaveSettings app={app} /><LangSettings /><SheetAskSetting /><LearnedExport /><AccountSettings />{hideAi ? null : <button type="button" className="export-item" data-testid="settings-aicap" onClick={() => { setOpen(false); openSettings(app, 'agents'); }}>{tr('ws.aic.nav')}</button>}{hideAi ? null : <button type="button" className="export-item" data-testid="settings-agent-access" title={tr('ws.hdr.agent_access_tip')} onClick={() => { setOpen(false); app.wsOpen('F173'); }}>{tr('ws.hdr.agent_access')}</button>}<button type="button" className="export-item" data-testid="settings-team" title={tr('team.open_tip')} onClick={() => { setOpen(false); window.location.hash = '#tab=team'; }}>{tr('team.open')}</button><button type="button" className="export-item" data-testid="settings-help" onClick={() => { setOpen(false); openHelp('help'); }}>{tr('ws.hdr.help_in_menu')}</button></div> : null}
    </div>
  );
}

function SearchSettings({ v, lead }: { v: any; lead?: ReactNode }) {
  const sp = v.spider;
  return (
    <div className="pop">
      {lead}
      {sp && sp.canSwitch ? (
        <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--ink-line)' }} data-testid="settings-calc-profile">
          <div className="hd" style={{ marginBottom: 6 }}>{tr('spider.profile_hd')}</div>
          <ProfileChoice s={sp} testid="settings-profile" />
          <div className="note" style={{ marginTop: 6 }}>{tr('spider.profile_note')}</div>
        </div>
      ) : sp && sp.profileLabel ? (
        <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--ink-line)' }} data-testid="settings-calc-profile">
          <div className="hd" style={{ marginBottom: 6 }}>{tr('spider.profile_hd')}</div>
          <div className="note">{sp.profileLabel}</div>
        </div>
      ) : null}
      <div className="hd" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{tr('ws.a11y.search_settings')} <HelpDot to="airl-search#search" /></div>
      <div className="note" style={{ marginBottom: 10 }}>{tr('ws.kpi.search_hd')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row">
          <span className="lbl">{tr('ws.opts.objective')}</span>
          <div className="seg">{v.objChips.map((c: any) => <button key={c.key} onClick={c.onClick} disabled={c.disabled} title={c.disabled ? tr('ws.opts.time_only_note') : undefined} aria-label={(OBJ_WORD[c.key] ? tr(OBJ_WORD[c.key]) : c.label)} className={'pill' + (c.on ? ' on' : '')} style={c.disabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}>{OBJ_WORD[c.key] ? tr(OBJ_WORD[c.key]) : c.label}</button>)}</div>
        </div>
        <div className="row">
          <span className="lbl">{tr('ws.opts.effort')}</span>
          <div className="seg">{v.twEffortChips.map((c: any) => <button key={c.key} onClick={c.onClick} aria-label={EFF_WORD[c.key] ? tr(EFF_WORD[c.key]) : c.label} className={'pill' + (c.on ? ' on' : '')}>{EFF_WORD[c.key] ? tr(EFF_WORD[c.key]) : c.label}</button>)}</div>
        </div>
        <label className="row"><span className="lbl">{tr('ws.opts.rule')}</span>
          <select value={v.twRule} onChange={v.onTwRule}>{RULES.map((k) => <option key={k} value={k}>{k}</option>)}</select>
        </label>
        <label className="row"><span className="lbl">{tr('ws.opts.iters')}</span><input key={'ti' + v.twIters} defaultValue={v.twIters} onBlur={v.onTwIters} placeholder={tr('ws.opts.auto')} /></label>
        <label className="row"><span className="lbl">{tr('ws.opts.samples')}</span><input key={'ts' + v.twSamples} defaultValue={v.twSamples} onBlur={v.onTwSamples} placeholder={tr('ws.opts.auto')} /></label>
        <label className="row"><span className="lbl">{tr('ws.opts.seed')}</span><input key={'tz' + v.twSeed} defaultValue={v.twSeed} onBlur={v.onTwSeed} /></label>
        <div className="row"><span className="lbl">{tr('ws.opts.links')}</span><button onClick={v.onTwLinks} className={'pill' + (v.twLinks ? ' on' : '')} aria-label={tr(v.twLinks ? 'ws.c4.on' : 'ws.c4.off')}>{tr(v.twLinks ? 'ws.c4.on' : 'ws.c4.off')}</button></div>
      </div>
      <div className="note">{tr('ws.opts.auto_note')}</div>
    </div>
  );
}

function Menu({ items, testid, left }: { items: any[]; testid: string; left?: boolean }) {
  return (
    <div className={'export-menu' + (left ? ' left' : '')} role="menu" aria-label={testid} data-testid={testid}>
      {items.map((it) => <button key={it.key} role="menuitem" onClick={it.onClick} disabled={it.disabled} className={'export-item' + (it.on ? ' on' : '')} data-testid={testid + '-' + it.key}>{it.label}</button>)}
    </div>
  );
}

function ParityChip({ v }: { v: any }) {
  if (!(v.parityBadge && v.parityBadge.applicable)) return null;
  return (
    <div style={{ position: 'relative' }}>
      <ParityBadge parity={v.parityBadge.parity} applicable={v.parityBadge.applicable} label={v.parityBadge.headLabel} onClick={v.parityBadge.why ? v.parityBadge.onWhy : v.parityBadge.onClick} testid="header-parity" />
      {v.parityBadge.why && v.parityBadge.whyOpen ? (
        <div className="export-menu left" data-testid="parity-why" style={{ width: 360 }}>
          <div className="menu-hd">{tr('nav.parity_why_title')}</div>
          {v.parityBadge.why.lines.map((l: string, i: number) => <div key={i} style={{ fontSize: 11.5, padding: '4px 10px' }}>{l}</div>)}
          {v.parityBadge.why.acts.length ? <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-muted)', padding: '4px 10px', maxHeight: 180, overflow: 'auto' }} data-testid="parity-why-acts">
            {v.parityBadge.why.acts.slice(0, 30).map((a: any) => <div key={a.code}>{a.code} · {a.name}</div>)}
            {v.parityBadge.why.acts.length > 30 ? <div>{tr('nav.parity_why_more', { n: v.parityBadge.why.acts.length - 30 })}</div> : null}
          </div> : null}
          <button type="button" className="export-item" onClick={v.parityBadge.onClick} data-testid="parity-why-open">{tr('nav.parity_why_open')}</button>
        </div>
      ) : null}
    </div>
  );
}

export default function Header({ v, pv, app }: HeaderProps) {
  useWsStrings(); // the search-settings flyout reads feature-window strings (ws.opts.*, a lazy chunk): load them here instead of waiting for a window to open
  const openTree = () => { if (app && app.wsOpen) app.wsOpen('U13'); };
  const grouped = usePanels().get('header').nav === 'groups';
  const width = useHeaderWidth();
  const narrow = modelChipNarrow(width);
  const ro = useViewOnly();
  const hid = useMemberHidden(), pid: any = activeProjectId(app);
  const hideAi = isPartHidden('ai', pid, hid), hideExport = isPartHidden('export', pid, hid);
  const mainTabs: any[] = hid.length ? v.mainTabs.filter((t: any) => !isTabHidden(t.key, pid, hid)) : v.mainTabs;
  const labTabs: any[] = hid.length ? v.labTabs.filter((t: any) => !isTabHidden(t.key, pid, hid)) : v.labTabs;
  const tabMap = Object.fromEntries([...mainTabs, ...labTabs].map((t: any) => [t.key, t]));
  if (grouped) return <GroupedHeader v={v} pv={pv} app={app} ro={ro} tabMap={tabMap} width={width} narrow={narrow} hideAi={hideAi} hideExport={hideExport} />;
  return (
    <div className="gtop" data-nav="tabs">
      {v.anyMenuOpen ? <div className="menu-backdrop" onClick={v.onMenusClose} /> : null}
      <ToastStack app={app} v={v} />
      <div className="gt-island">
        <div className="gt-row">
          <BrandLogo id="sv-g-hdr" onOpen={openTree} />
          <div className="vrule" />
          <ProjectSwitcher v={v} pv={pv} app={app} pillLabel={v.switchLabel} />
          <ProjectHeaderActions pv={pv} hideExport={hideExport} />
          <ModeSwitch app={app} tabs={tabMap} /><SimpleSwitch app={app} />
          <P6ChromeSwitch app={app} />
          {app && app.wsOpen ? <LayoutMenu app={app} iconOnly kpiVisible={v.kpiVisible} /> : null}
          {app && app.wsOpen ? <SearchButton app={app} /> : null}
          <ParityChip v={v} />
          {v.spider ? <ProfileChip s={v.spider} open={v.calcOpen} onToggle={v.onCalcToggle} /> : null}
          {v.spider ? <VarLoadChip s={v.spider} onOpen={v.spider.level && v.spider.level.available ? v.spider.level.onToggle : () => v.onLevel()} /> : null}
          {v.unitsSwitch ? <div className="seg" role="radiogroup" aria-label={tr('ws.hdr.units')} title={tr('nav.units_switch_title')} data-testid="units-switch">{v.unitsSwitch.map((u: any) => <button key={u.key} type="button" role="radio" aria-checked={u.on ? 'true' : 'false'} onClick={u.onClick} className={'pill' + (u.on ? ' on' : '')} data-testid={'units-' + u.key}>{u.label}</button>)}</div> : null}
          <input type="file" accept=".slv,.SLV,.yrm,.YRM,.sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.sprj,.xlsx,.xlsm,.csv" ref={v.smFileRef} onChange={v.onImportFile} style={{ display: 'none' }} data-testid="import-input" />
          {v.importError ? <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--bad-ink)', maxWidth: 230, lineHeight: 1.35 }}>{v.importError}</div> : null}
          <div className="spacer" />
          {v.playChip ? <button type="button" onClick={v.playChip.onClick} className="pill on" data-testid="header-playback" title="Time–Cost playback day · open Time–Cost">{v.playChip.label}</button> : null}
          {v.viewChips ? <div className="seg" title="Show / export the CPM (unleveled) or the AIRL leveled schedule" data-testid="view-chips">{v.viewChips.map((c: any) => <button key={c.key} onClick={c.onClick} className={'pill' + (c.on ? ' on' : '')}>{c.label}</button>)}</div> : null}
          {app && app.wsOpen ? <BackNav app={app} tid="wq-nav" /> : null}
          {app ? <UndoMenu app={app} /> : null}
          <div className="split" style={{ position: 'relative' }}>
            <button onClick={v.onLevel} className="btn" data-testid="level-airl" disabled={ro} title={viewOnlyTitle(ro, 'level') || tr('ws.kpi.level_tip')}>Level · SolvaLevel (AIRL)</button>
            {v.spider && v.spider.level && v.spider.level.available ? <button onClick={v.spider.level.onToggle} className="btn caret" data-testid="level-caret" title={tr('spider.level_caret_title')} aria-label={tr('ws.a11y.level_menu')} style={{ borderLeft: '1px solid var(--ink-line-2)' }}><G n="chevd" s={12} /></button> : null}
            {v.spider && v.spider.level && v.spider.level.available && v.spider.level.open ? <SpiderLevelMenu lv={v.spider.level} /> : null}
          </div>
          <div className="split" style={{ position: 'relative' }}>
            {v.optimizeShown === false ? null : <button onClick={v.onOptimize} className="btn primary" data-testid="optimize" disabled={ro} aria-label={String(v.optimizeLabel).replace(/\s*▸\s*$/, '') + ' ' + tr('ws.a11y.q_top')} title={viewOnlyTitle(ro, 'optimize') || tr('ws.kpi.optimize_tip')}>{v.optimizeLabel}</button>}
            <button onClick={v.onTwToggle} title={tr('ws.a11y.search_settings_tip')} aria-label={tr('ws.a11y.search_settings') + ' ' + tr('ws.a11y.q_top')} aria-expanded={v.twOpen ? 'true' : 'false'} data-testid="search-settings" className={'btn icon' + (v.twOpen ? ' on' : '')}><G n="sliders" s={14} /></button>
            {v.twOpen ? <SearchSettings v={v} /> : null}
          </div>
          <div className="vrule" />
          {hideExport ? null : <button type="button" onClick={v.onShare} className="btn" data-testid="share-toggle" title={tr('shell.share_tip')} aria-label={tr('shell.share_tip')}><G n="share" s={14} /><span className="hdr-lbl">{tr('shell.share')}</span></button>}
          {hideExport ? null : <div style={{ position: 'relative' }}>
            <button onClick={v.onExportToggle} title={viewOnlyTitle(ro, 'export') || tr('ws.a11y.export_tip')} disabled={ro} data-testid="export-toggle" className={'btn' + (v.exportOpen ? ' on' : '')} aria-label={tr('ws.a11y.export') + ' ' + tr('ws.a11y.q_top')}><G n="dl" s={14} /> Export</button>
            {v.exportOpen ? (
              <div className="export-menu" data-testid="export-menu">
                <div className="menu-hd">Export schedule</div>
                {(v.exportItems || []).map((it: any) => <button key={it.key} onClick={it.onClick} className="export-item" data-testid={'export-' + it.key}>{it.label}</button>)}
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 }}>Uses the schedule on screen: AIRL leveled or CPM (toggle next to Level). Day 0 = the start date in the KPI strip.</div>
              </div>
            ) : null}
          </div>}
          <div style={{ position: 'relative' }}>
            <button onClick={v.onMoreToggle} title={tr('ws.a11y.more')} aria-label={tr('ws.a11y.more')} aria-expanded={v.moreOpen ? 'true' : 'false'} data-testid="more-toggle" className={'btn ghost' + (v.moreOpen ? ' on' : '')}><G n="more" s={14} /></button>
            {v.moreOpen ? <Menu items={v.moreItems} testid="more" /> : null}
          </div>
          <WhatsNewHeaderButton app={app} />
          <ScreenFidBadge app={app} />
          <HelpMenu app={app} />
          {hideAi ? null : <ModelReadout c={v.agChat} onSetup={v.onAgOpenModels} narrow={narrow} />}
          <SettingsMenu app={app} hideAi={hideAi} />
          <AccountMenu app={app} />
        </div>
        <div className="gt-rule" />
        <div className="gt-tabs" data-nav="tabs">
          {<>
          {mainTabs.map((t: any, i: number) => <React.Fragment key={t.key}><button onClick={t.onClick} className="tab" aria-selected={t.on ? 'true' : 'false'}>{t.label}</button>{i === 0 ? <HeaderButtons app={app} v={v} /> : null}</React.Fragment>)}
          {labTabs.length ? <div style={{ position: 'relative' }}>
            <button onClick={v.onLabToggle} className="tab" aria-selected={v.labOn ? 'true' : 'false'} data-testid="lab-toggle" title="Levelling, How it works, Drag Lab, Validation">{v.labLabel} ▾</button>
            {v.labOpen ? <Menu items={labTabs} testid="lab" left /> : null}
          </div> : null}</>}
          <div className="spacer" />
          {v.classText ? <span className="tag" title="Detected problem class">{v.classText}</span> : null}
          {pv && pv.activeCutoff ? null : <span className="gt-status">{v.engineStatus}</span>}
        </div>
      </div>
      <ViewerBanner />
      <EditionBanner app={app} />
      <LoginGate app={app} />
      <TrialExpired />
      <ResumeAskIfAny app={app} />
    </div>
  );
}

const projPill = (label: string, app: any): string => {
  const act = app && app.projActive && app.projActive(), ver = act ? (act.cutoff.label || '') : tr('ws.q.bc_unsaved');
  const name = String(label || '').replace(/^[▤⬆]\s*/, '');
  return ver && !name.includes(ver) ? name + ' · ' + ver : name;
};

interface GroupedHeaderProps {
  v: any;
  pv: any;
  app: any;
  ro: boolean;
  tabMap: Record<string, any>;
  width: number;
  narrow: boolean;
  hideAi: boolean;
  hideExport: boolean;
}

function GroupedHeader({ v, pv, app, ro, tabMap, width, narrow, hideAi, hideExport }: GroupedHeaderProps) {
  useWsStrings(); // same lazy ws.opts.* chunk as the flat header: the flyout must not announce raw keys before it arrives
  const P = usePanels();
  const curMode: any = MODES.find((mod: any) => mod.id === currentMode());
  const BarComp: any = curMode && (curMode.menuBar === 'p6' ? P6Bar : (typeof curMode.menuBar === 'function' || (curMode.menuBar && typeof curMode.menuBar === 'object') ? curMode.menuBar : null));
  const rp = useRibbonPref();
  const homePage = !!(app && app.state && app.state.tab === 'home');
  const m = useBar(app, v), navMode = useNavMode(), tree = navMode === 'tree';
  const [deckCollapsed, setDeckCollapsed] = React.useState<boolean>(() => readWsDeckCollapsed(typeof localStorage !== 'undefined' ? localStorage : null));
  const toggleDeck = () => setDeckCollapsed((cur) => {
    const next = !cur;
    writeWsDeckCollapsed(typeof localStorage !== 'undefined' ? localStorage : null, next);
    return next;
  });
  const [rightCollapsed, setRightCollapsed] = React.useState<boolean>(() => readHdrRightCollapsed(typeof localStorage !== 'undefined' ? localStorage : null));
  const toggleRight = () => setRightCollapsed((cur) => {
    const next = !cur;
    writeHdrRightCollapsed(typeof localStorage !== 'undefined' ? localStorage : null, next);
    return next;
  });
  const deckOn = deckApplies(width);
  const compactDeck = React.useSyncExternalStore(subscribeUiMode, getUiMode, () => 'old') === 'new';
  const [splitSdpm, setSplitSdpm] = useState(() => {
    try {
      return globalThis.localStorage?.getItem('solv.sdpmToolbar.v1') === 'split';
    } catch (error) {
      bestEffort('read SDPM toolbar preference')(error);
      return false;
    }
  });
  const desktop = formFactor(width) === 'desktop';
  const sdpmChoice = compactDeck && desktop && curMode?.id === 'spider';
  const combined = compactDeck && desktop && (curMode?.id === 'solvarium' || (sdpmChoice && splitSdpm));
  const switchSdpm = () => {
    const next = !splitSdpm;
    try {
      globalThis.localStorage?.setItem('solv.sdpmToolbar.v1', next ? 'split' : 'existing');
    } catch (error) {
      bestEffort('save SDPM toolbar preference')(error);
    }
    setSplitSdpm(next);
  };
  const sdpmToggle = sdpmChoice ? <button type="button" className="oe-mbar-find" data-testid="sdpm-toolbar-toggle" onClick={switchSdpm}>{splitSdpm ? 'Use existing SDPM toolbar' : 'Use split menus'}</button> : null;
  const deck = <>
    {deckOn ? <WsDeckToggle collapsed={deckCollapsed} onToggle={toggleDeck} /> : null}
    {app && app.wsOpen ? <FavTabStar app={app} /> : null}
    <RibbonMenus app={app} m={m} tabs={tabMap} />
    <DisplayMenu app={app} tabs={tabMap} tree={tree} compact={compactDeck} />
  </>;
  React.useEffect(() => { if (!tree && app && app.wsClose) app.wsClose('U13'); }, [tree]);
  const wsKey = app && app.wsProjectKey ? app.wsProjectKey() : '';
  React.useEffect(() => { if (!tree || !app || !app.wsOpen) return undefined; const open = () => app.wsOpen('U13'), t = setTimeout(open, 0); window.addEventListener('schedmate:navmode', open); return () => { clearTimeout(t); window.removeEventListener('schedmate:navmode', open); }; }, [tree, wsKey]);
  const nk = (v.kpis || []).find((k: any) => k.action), nl = nk ? nk.action.label : '';
  const nextLevel = nl === 'Level now', nextOpt = nl === 'Optimize', nextAsk = !!nk && !nextLevel && !nextOpt;
  const lv = v.spider && v.spider.level && v.spider.level.available ? v.spider.level : null;
  const [hm, setHm] = useState<any>(null);
  const hmOpen = (kind: string, items: any[]) => (e: MouseEvent<HTMLButtonElement>) => { if (hm && hm.kind === kind) { setHm(null); return; } const r = e.currentTarget.getBoundingClientRect(); setHm({ kind, x: r.left, y: r.bottom + 4, label: items[0].title, testid: 'hdr-menu-' + kind, width: 290, anchor: e.currentTarget, items }); };
  const levelNow = tr('ws.rb.level_now').replace(/\s*▸$/, ''), optLabel = String(v.optimizeLabel).replace(/\s*▸$/, '');
  // UX-017: the variable-load warning chip is a real control - clicking it opens the same levelling controls as the primary Level button
  const levelMenuItems = () => [{ type: 'head', title: tr('ws.hdr.menu_level') }, { type: 'item', key: 'level', testid: 'hdr-menu-level-now', label: levelNow, hint: 'Ctrl+F9', run: v.onLevel }, { type: 'item', key: 'reset', testid: 'hdr-menu-level-reset', label: tr('ws.rb.back_cpm'), run: v.onReset }, ...ruleMenuItems(app, tr)];
  const openLevelControls = (e: MouseEvent<HTMLButtonElement>) => { if (lv) { lv.onToggle(); return; } hmOpen('level', levelMenuItems())(e); };
  const extra = [
    <ParityChip key="parity" v={v} />,
    v.spider ? <VarLoadChip key="varload" s={v.spider} onOpen={openLevelControls} /> : null,
    v.playChip ? <button key="play" type="button" onClick={v.playChip.onClick} className="pill on" data-testid="header-playback" title="Time–Cost playback day · open Time–Cost">{v.playChip.label}</button> : null,
    v.viewChips ? <div key="view" className="seg" title="Show / export the CPM (unleveled) or the AIRL leveled schedule" data-testid="view-chips">{v.viewChips.map((c: any) => <button key={c.key} onClick={c.onClick} className={'pill' + (c.on ? ' on' : '')}>{c.label}</button>)}</div> : null,
    v.domainBadge ? <span key="domain" className="tag" title={v.domainBadge.sub} style={{ background: v.domainBadge.bg, color: v.domainBadge.color, borderColor: 'transparent' }}>{v.domainBadge.icon} {v.domainBadge.label}</span> : null,
    v.importError ? <div key="imperr" style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--bad-ink)', maxWidth: 230, lineHeight: 1.35 }}>{v.importError}</div> : null,
  ].filter(Boolean);
  const openTree = () => { if (app && app.wsOpen) app.wsOpen('U13'); };
  const showRibbon = !tree && !homePage && !isFocusTab(app && app.state && app.state.tab);
  return (
    <div className="gtop" data-nav="groups" onClickCapture={(e: any) => {
      if (pv && (e.ctrlKey || e.metaKey) && (e.target as Element | null)?.closest('[data-testid="switcher"],[data-testid="hdr-home"]')) { e.preventDefault(); e.stopPropagation(); pv.setNav(true); }
    }}>
      {v.anyMenuOpen ? <div className="menu-backdrop" onClick={v.onMenusClose} /> : null}
      <ToastStack app={app} v={v} />
      <div className="gt-island">
        <div className="gt-row" data-tauri-drag-region data-hdr-right-collapsed={rightCollapsed ? '1' : undefined}>
          <BrandLogo id="sv-g-hdr" onOpen={openTree} />
          <ProjectSwitcher v={v} pv={pv} app={app} pillLabel={projPill(v.switchLabel, app)} />
          <ProjectHeaderActions pv={pv} hideExport={hideExport} />
          <ModeSwitch app={app} tabs={tabMap} /><SimpleSwitch app={app} />
          {app && app.wsOpen ? <BackNav app={app} tid="wq-nav" /> : null}
          {app && app.wsOpen ? <QuickPins app={app} v={v} tabs={tabMap} layoutKey={`${rightCollapsed ? 1 : 0}:${curMode ? curMode.id : ''}:${P.get('header').p6Chrome || ''}`} /> : null}
          <div className="spacer" />
          <P6ChromeSwitch app={app} />
          {app && app.wsOpen ? <LayoutMenu app={app} iconOnly kpiVisible={v.kpiVisible} getBars={m ? () => ribbonBars(app, m, tabMap, rp).bars : null} /> : null}
          {app && app.wsOpen ? <SearchButton app={app} /> : null}
          <input type="file" accept=".slv,.SLV,.yrm,.YRM,.sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.sprj,.xlsx,.xlsm,.csv" ref={v.smFileRef} onChange={v.onImportFile} style={{ display: 'none' }} data-testid="import-input" />
          <div style={{ position: 'relative' }}>
            <button type="button" onClick={openLevelControls} className={'btn primary' + (nextLevel ? ' next' : '')} data-testid="level-airl" disabled={ro} aria-haspopup="menu" aria-expanded={(lv ? lv.open : hm && hm.kind === 'level') ? 'true' : 'false'} title={viewOnlyTitle(ro, 'level') || (nextLevel ? levelNow + ': ' + tr('ws.rb.next_step') + ' · ' : '') + tr('ws.kpi.level_tip')}>{levelNow}<span className="caret-ic" data-testid="level-caret" title={lv ? tr('spider.level_caret_title') : tr('ws.a11y.level_menu')}><G n="chevd" s={12} /></span></button>
            {lv && lv.open ? <SpiderLevelMenu lv={lv} lead={{ label: levelNow, run: v.onLevel, disabled: ro }} /> : null}
            {hm ? createPortal(<ContextMenu menu={hm} onClose={() => setHm(null)} />, document.body) : null}
          </div>
          <HdrRightToggle collapsed={rightCollapsed} onToggle={toggleRight} />
          <div className="hdr-right-extras" id="hdr-right-extras" data-testid="hdr-right-extras">
            <div style={{ position: 'relative', display: 'flex', gap: 6, alignItems: 'center' }}>
              {v.optimizeShown === false ? null : <button type="button" onClick={hmOpen('optimize', [{ type: 'head', title: optLabel }, { type: 'item', key: 'opt', testid: 'hdr-menu-optimize-run', label: tr('ws.a11y.opt_run'), hint: tr('ws.kpi.optimize_tip'), disabled: ro, run: v.onOptimize }, { type: 'item', key: 'set', testid: 'hdr-menu-search-settings', label: tr('ws.a11y.search_settings'), run: v.onTwToggle }])} className={'btn' + (nextOpt ? ' next' : '')} data-testid="optimize" disabled={ro} aria-label={optLabel + ' ' + tr('ws.a11y.q_top')} aria-haspopup="menu" aria-expanded={hm && hm.kind === 'optimize' ? 'true' : 'false'} title={viewOnlyTitle(ro, 'optimize') || (nextOpt ? v.optimizeLabel + ': ' + tr('ws.rb.next_step') + ' · ' : '') + tr('ws.kpi.optimize_tip')}>{optLabel}<span className="caret-ic" data-testid="optimize-caret"><G n="chevd" s={12} /></span></button>}
              <button onClick={v.onTwToggle} title={(nextAsk ? nk.action.label + ' · ' : '') + tr('ws.a11y.search_settings_tip')} aria-label={tr('ws.a11y.search_settings') + ' ' + tr('ws.a11y.q_top')} aria-expanded={v.twOpen ? 'true' : 'false'} data-testid="search-settings" className={'btn icon' + (v.twOpen ? ' on' : '') + (nextAsk ? ' next-narrow' : '')}><G n="sliders" s={14} /></button>
              {v.twOpen ? <SearchSettings v={v} lead={nextAsk ? <button type="button" className="btn next hdr-narrow" data-testid="kpi-action-menu" style={{ width: '100%', marginBottom: 10 }} onClick={() => { v.onTwToggle(); nk.action.onClick(); }}>{nk.action.label} ▸</button> : null} /> : null}
            </div>
            {nextAsk ? <button type="button" className="btn next hdr-wide" data-testid="kpi-action" onClick={nk.action.onClick} title={tr('ws.rb.next_step')}>{nk.action.label} ▸</button> : null}
            <span className="hdr-sep" aria-hidden="true" />
            {hideExport ? null : <button type="button" onClick={v.onShare} className="btn" data-testid="share-toggle" title={tr('shell.share_tip')} aria-label={tr('shell.share_tip')}><G n="share" s={14} /><span className="hdr-lbl">{tr('shell.share')}</span></button>}
            {hideExport ? null : <div style={{ position: 'relative' }}>
              <button onClick={v.onExportToggle} title={viewOnlyTitle(ro, 'export') || tr('ws.a11y.export_tip')} disabled={ro} data-testid="export-toggle" className={'btn icon' + (v.exportOpen ? ' on' : '')} aria-label={tr('ws.a11y.export') + ' ' + tr('ws.a11y.q_top')} aria-expanded={v.exportOpen ? 'true' : 'false'}><G n="dl" s={14} /></button>
              {v.exportOpen ? (
                <div className="export-menu" data-testid="export-menu">
                  <div className="menu-hd">Export schedule</div>
                  {(v.exportItems || []).map((it: any) => <button key={it.key} onClick={it.onClick} className="export-item" data-testid={'export-' + it.key}>{it.label}</button>)}
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 }}>Uses the schedule on screen: AIRL leveled or CPM (toggle in the ribbon). Day 0 = the start date on the tab row.</div>
                </div>
              ) : null}
            </div>}
            <div style={{ position: 'relative' }}>
              <button onClick={v.onMoreToggle} title={tr('ws.a11y.more')} data-testid="more-toggle" className={'btn icon' + (v.moreOpen ? ' on' : '')} aria-label={tr('ws.a11y.more')} aria-expanded={v.moreOpen ? 'true' : 'false'}><G n="more" s={14} /></button>
              {v.moreOpen ? <Menu items={v.moreItems} testid="more" /> : null}
            </div>
            <span className="hdr-sep" aria-hidden="true" />
            {hideAi ? null : <ModelReadout c={v.agChat} onSetup={v.onAgOpenModels} short narrow={narrow} />}
            <SettingsMenu app={app} hideAi={hideAi} />
            <span className="hdr-sep" aria-hidden="true" />
            <WhatsNewHeaderButton app={app} compact />
            <ScreenFidBadge app={app} />
            <HelpMenu app={app} compact />
          </div>
          <AccountMenu app={app} />
          <ChromeToggles where="row" />
          <WinControls />
        </div>
        {combined ? (
          <OptionENavBar app={app} v={v} splitMenus combinedRibbon
            onSelectMenu={!tree && rp.collapsed ? () => setPeek(true) : undefined}
            ribbon={!tree ? (menu, run) => <Ribbon app={app} v={v} tabs={tabMap} m={m} extra={extra.length ? extra : null} splitMenu={menu} runSplitCommand={run} /> : undefined}
            utilities={<div className="gt-tabs ws-compact-deck oe-utilities" data-testid="workspace-controls" data-ws-deck-collapsed={deckCollapsed ? '1' : undefined}>
              {deck}{tree ? null : <RibbonFold />}<ChromeToggles where="tabs" />{sdpmToggle}
            </div>}
          />
        ) : BarComp ? (
          <div className="gt-barwrap">
            <React.Suspense fallback={null}><BarComp app={app} v={v} tabs={tabMap} m={m} /></React.Suspense>
            {compactDeck && deckOn ? <div className="gt-tabs ws-compact-deck ws-menubar-deck" data-testid="workspace-controls" data-ws-deck-collapsed={deckCollapsed ? '1' : undefined}>{deck}{sdpmToggle}</div> : sdpmToggle}
            <ChromeToggles where="tabs" />
          </div>
        ) : compactDeck ? (
          <OptionENavBar app={app} v={v} splitMenus={curMode?.id === 'solvarium' && formFactor(width) === 'desktop'} />
        ) : (
          <div className="gt-tabs" data-nav="groups" data-ws-deck-collapsed={deckOn && deckCollapsed ? '1' : undefined}>
          <HeaderButtons app={app} v={v} />
          {tree ? null : <FileTab app={app} m={m} tabs={tabMap} />}
          {tree ? null : <GroupTabs app={app} v={v} tabs={tabMap} />}
          <div className="spacer" />
          {deck}
          {tree ? null : <RibbonFold />}
          <ChromeToggles where="tabs" />
        </div>
        )}
        {!combined && showRibbon && (BarComp || !compactDeck) ? <div className="rb-row"><div className="rb-main"><Ribbon app={app} v={v} tabs={tabMap} m={m} extra={extra.length ? extra : null} /></div></div> : null}
      </div>
      <ViewerBanner />
      <EditionBanner app={app} />
      <LoginGate app={app} />
      <TrialExpired />
      <ResumeAskIfAny app={app} />
    </div>
  );
}
