import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'; // F203 Web preview (HOD-024 / 025, board HM22): http(s) only (normalizeBrowserUrl), a sandboxed frame, viewport and zoom
import type { CSSProperties, FormEvent, ReactElement } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import home from '../../i18n/ws/home.json' with { type: 'json' };
import { G as RawG } from '../shell/glyphs.jsx';
import { normalizeBrowserUrl } from '../logic/homeWorkTabs.js';

const G = RawG as unknown as (p: { n: string; s?: number; style?: unknown; cls?: string }) => ReactElement | null;

const GanttTab = lazy(() => import('../../views/GanttTab.jsx'));
const DataTab = lazy(() => import('../../views/DataTab.jsx'));
const DashboardTab = lazy(() => import('../../views/DashboardTab.jsx'));
const SimulateTab = lazy(() => import('../../views/SimulateTab.jsx'));

addStrings(home);
const VIEWS: readonly [string, number][] = [['full', 0], ['1280', 1280], ['820', 820], ['390', 390]];
const ZOOMS: readonly number[] = [50, 75, 100, 125];
type AppViewKind = 'gantt' | 'data' | 'dash' | 'sim' | 'web';
const APP_VIEWS: readonly [AppViewKind, string][] = [
  ['gantt', 'ws.home.od.view_gantt'],
  ['data', 'ws.home.od.view_data'],
  ['dash', 'ws.home.od.view_dash'],
  ['sim', 'ws.home.od.view_sim'],
  ['web', 'ws.home.od.view_web'],
];
const LIVE_VIEWS: readonly string[] = ['gantt', 'data', 'dash', 'sim'];

export interface F203App {
  _wsLastV?: Record<string, unknown> & { dash?: unknown; statusText?: string; statusBg?: string; statusColor?: string };
  state?: { selection?: string | string[] | null; f203View?: string | null; [k: string]: unknown };
  setState?: (upd: Record<string, unknown> | ((s: Record<string, unknown>) => Record<string, unknown> | null)) => void;
  analysisCtx?: (v: unknown) => unknown;
  dashVals?: (state: unknown, displayData: unknown, statusText?: string, statusBg?: string, statusColor?: string) => unknown;
  displayData?: () => unknown;
}

export interface F203WindowProps {
  api?: { app?: F203App };
  props?: { view?: string; url?: string };
}

export default function F203Window({ api, props }: F203WindowProps) {
  const initView: AppViewKind = props && props.view && LIVE_VIEWS.includes(props.view) ? (props.view as AppViewKind) : 'web';
  const [appView, setAppView] = useState<AppViewKind>(initView);
  const [typed, setTyped] = useState<string>((props && props.url) || '');
  const [url, setUrl] = useState<string>(() => normalizeBrowserUrl((props && props.url) || ''));
  const [view, setView] = useState<string>('full');
  const [zoom, setZoom] = useState<number>(100);
  const [n, setN] = useState<number>(0);
  const [bad, setBad] = useState<boolean>(false);
  useEffect(() => {
    if (props && props.view && LIVE_VIEWS.includes(props.view)) setAppView(props.view as AppViewKind);
    else if (props && props.url) { const u = normalizeBrowserUrl(props.url); if (u) { setAppView('web'); setUrl(u); setTyped(u); } }
  }, [props && props.view, props && props.url]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (e?: FormEvent) => { if (e) e.preventDefault(); const u = normalizeBrowserUrl(typed); setBad(!u); if (u) { setAppView('web'); setUrl(u); setTyped(u); setN(x => x + 1); } };
  const w = (VIEWS.find(v => v[0] === view) || VIEWS[0])[1], z = zoom / 100;
  const stageStyle: CSSProperties = { width: w ? w + 'px' : (100 / z) + '%', height: (100 / z) + '%', transform: 'scale(' + z + ')', transformOrigin: '0 0' };
  const app = api && api.app, v = app && app._wsLastV, liveRef = useRef<HTMLDivElement | null>(null);
  const selId = app && app.state ? (Array.isArray(app.state.selection) ? app.state.selection[0] : app.state.selection) : null;
  useEffect(() => {
    if (!app || !app.setState) return undefined;
    const next = appView === 'web' ? null : appView;
    app.setState(s => (s.f203View === next ? null : { f203View: next }));
    return () => { app.setState && app.setState(s => (s.f203View ? { f203View: null } : null)); };
  }, [app, appView]);
  useEffect(() => {
    if (appView !== 'gantt' || !selId || !liveRef.current) return undefined;
    const t = setTimeout(() => {
      const row = liveRef.current && (liveRef.current.querySelector('[data-testid="gt-row-' + selId + '"]') || liveRef.current.querySelector('[aria-selected="true"]'));
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
    return () => clearTimeout(t);
  }, [appView, selId]);
  const liveBody = () => {
    if (!app || !v) return null;
    if (appView === 'gantt') return <GanttTab v={v} ctx={app.analysisCtx ? app.analysisCtx(v) : null} app={app as never} />;
    if (appView === 'data') return <DataTab v={v} ctx={app.analysisCtx ? app.analysisCtx(v) : null} app={app} />;
    if (appView === 'dash') {
      const dash = v.dash || (app.dashVals && app.displayData ? app.dashVals(app.state, app.displayData(), v.statusText, v.statusBg, v.statusColor) : null);
      return dash ? <DashboardTab v={{ ...v, dash }} /> : null;
    }
    if (appView === 'sim') return <SimulateTab v={v} />;
    return null;
  };
  return (
    <div className="f203" data-testid="f203">
      {appView === 'web' ? (
        <form className="f203-bar" onSubmit={go}>
          <button type="button" className="ws-tbtn" disabled={!url} title={tr('ws.home.od.web_reload')} aria-label={tr('ws.home.od.web_reload')} data-testid="f203-reload" onClick={() => setN(x => x + 1)}><G n="restore" s={13} /></button>
          <input value={typed} onChange={e => { setTyped(e.target.value); setBad(false); }} placeholder={tr('ws.home.od.web_url')} aria-label={tr('ws.home.od.web_url')} aria-invalid={bad || undefined} data-testid="f203-url" spellCheck={false} />
          <button type="submit" className="home-strip-btn pri" data-testid="f203-go">{tr('ws.home.od.web_go')}</button>
          <button type="button" className="home-strip-btn" disabled={!url} data-testid="f203-out" title={tr('ws.home.od.web_out_tip')} onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>{tr('ws.home.od.web_out')}</button>
        </form>
      ) : null}
      <div className="f203-sub">
        <span className="home-seg f203-views" role="group" aria-label={tr('ws.home.od.plus_views')}>
          {APP_VIEWS.map(([k, lbl]) => <button key={k} type="button" aria-pressed={appView === k} data-testid={'f203-app-' + k} onClick={() => setAppView(k)}>{tr(lbl)}</button>)}
        </span>
        <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_view')}>{VIEWS.map(([k]) => <button key={k} type="button" aria-pressed={view === k} data-testid={'f203-view-' + k} onClick={() => setView(k)}>{k === 'full' ? tr('ws.home.od.web_full') : k}</button>)}</span>
        <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_zoom')}>{ZOOMS.map(k => <button key={k} type="button" aria-pressed={zoom === k} data-testid={'f203-zoom-' + k} onClick={() => setZoom(k)}>{k}%</button>)}</span>
        {appView !== 'web' && app && app.setState ? (
          <button type="button" className="home-strip-btn" data-testid="f203-fulltab" onClick={() => app.setState && app.setState({ tab: appView, menu: null })}>{tr('ws.home.od.view_fulltab')}</button>
        ) : null}
      </div>
      {bad ? <p className="hc-desk-err" role="alert" data-testid="f203-bad">{tr('ws.home.od.web_bad')}</p> : null}
      <div className="f203-stage">
        {appView !== 'web' ? (
          <div ref={liveRef} key={appView + ':' + n} className="f203-live" data-testid={'f203-live-' + appView} style={w || zoom !== 100 ? stageStyle : undefined}>
            <Suspense fallback={null}>{liveBody()}</Suspense>
          </div>
        ) : url ? <iframe key={n} src={url} title={tr('ws.home.od.web_title', { url })} data-testid="f203-frame" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerPolicy="no-referrer"
          style={stageStyle} />
          : <p className="f202-em" data-testid="f203-empty">{tr('ws.home.od.web_empty')}</p>}
      </div>
    </div>
  );
}
