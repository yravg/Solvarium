import React, { useEffect, useRef, useState } from 'react'; // Simple mode (owner, 2026-12-12): quiet top bar, chat on the left, browser-style tabs on the right, references panel; Full stays App.jsx's own render
import { tr } from '../../i18n/index.js';
import { G } from '../../workspace/shell/glyphs.jsx';
import SimpleSwitch from '../../workspace/shell/SimpleSwitch.jsx';
import * as SM from '../../workspace/logic/simpleMode.js';
import { OPEN_EVENT } from '../../workspace/open.js';
import { DashboardTab, DataTab, ValidationTab } from '../tabs.lazy.js';
import AnalysisShell from '../analysis/Shell.jsx';
import SimpleChat, { SimpleRefs } from './SimpleChat.jsx';
import SimpleCompare from './SimpleCompare.jsx';
import './simple.css';

const GanttTab = React.lazy(() => import('../GanttTab.jsx'));
const Pipeline = React.lazy(() => import('../../workspace/windows/F207Window.jsx'));

function Body({ app, v, tab }) {
  if (!tab) return null;
  const k = tab.kind;
  if (k === 'compare') return <SimpleCompare app={app} />;
  if (k === 'pipeline') return <Pipeline api={app.wsApi()} />;
  if (k === 'gantt' || k === 'res' || k === 'timeline') return v.ganttVisible ? <GanttTab v={v} ctx={app.analysisCtx(v)} app={app} /> : null;
  if (k === 'reports') return <AnalysisShell ctx={app.analysisCtx(v)} />;
  if (k === 'dash') return v.dashVisible ? <DashboardTab v={v} /> : null;
  if (k === 'data') return v.dataVisible ? <DataTab v={v} ctx={app.analysisCtx(v)} app={app} /> : null;
  if (k === 'checks') return v.validVisible ? <ValidationTab v={v} ctx={app.analysisCtx(v)} /> : null;
  return null;
}

function NewTab({ app }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sm-new">
      <button type="button" className="sm-tab-add" aria-label={tr('ws.simple.new_tab')} title={tr('ws.simple.new_tab')} aria-haspopup="menu" aria-expanded={open} data-testid="simple-tab-new" onClick={() => setOpen(o => !o)}>+</button>
      {open ? (
        <div className="sm-menu" role="menu" data-testid="simple-tab-menu">
          {SM.OPENABLE.map(k => <button type="button" role="menuitem" key={k} data-testid={'simple-open-' + k} onClick={() => { setOpen(false); app.simpleOpen(k); }}><G n={SM.KINDS[k].icon} s={14} />{tr(SM.KINDS[k].label)}</button>)}
        </div>
      ) : null}
    </div>
  );
}

export default function SimpleShell({ app, v }) {
  const s = app.state.simple, tab = SM.activeTab(s), held = tab && SM.heldByAgent(s, tab.id);
  const wsTick = (ws) => ((ws && ws.seq) || 0) + ((ws && ws.z) || 0); // a window opened (seq) or an open one brought forward (z): show it in Full
  const seq = useRef(wsTick(app.state.ws));
  useEffect(() => { app.simpleSync(); }, [s.active]);
  useEffect(() => { const onOpen = (e) => { const d = e.detail || {}; if (d.id && app.wsOpen) { app.simpleSet(false); app.wsOpen(d.id, d.props); } }; window.addEventListener(OPEN_EVENT, onOpen); return () => window.removeEventListener(OPEN_EVENT, onOpen); }, []); // WindowHost owns this event in Full; Simple has no window layer, so a request opens the screen in Full
  useEffect(() => { const n = wsTick(app.state.ws); if (n > seq.current) app.simpleSet(false); seq.current = n; }, [wsTick(app.state.ws)]);
  const undoOn = s.undo && !!app._undo && tab && tab.kind === 'gantt';
  return (
    <div className="app-root sm-root" data-testid="simple-root">
      <header className="sm-top" data-testid="simple-top">
        <span className="sm-brand" data-testid="simple-project">{v.switchLabel}</span>
        <SimpleSwitch app={app} />
        <span className="sm-spacer" />
        <button type="button" className="sm-btn" data-testid="simple-sample-open" title={tr('ws.simple.sample_tip')} onClick={() => app.simpleSampleOpen()}>{tr('ws.simple.sample')}</button>
      </header>
      <div className="sm-body">
        <SimpleChat app={app} v={v} />
        <main className="sm-work" data-testid="simple-work">
          <div className="sm-strip" role="tablist" aria-label={tr('ws.simple.tabs')} data-testid="simple-tabs">
            {s.tabs.map(t => {
              const label = tr(SM.KINDS[t.kind].label), on = t.id === s.active;
              return (
                <div key={t.id} className={'sm-tab' + (on ? ' on' : '') + (t.kind === 'compare' ? ' proposal' : '')} data-testid={'simple-tab-' + t.id}>
                  <button type="button" role="tab" aria-selected={on} className="sm-tab-btn" data-testid={'simple-tab-btn-' + t.id} onClick={() => app.simpleActivate(t.id)}><G n={SM.KINDS[t.kind].icon} s={14} /><span>{label}</span></button>
                  <button type="button" className="sm-tab-x" aria-label={tr('ws.simple.close_tab', { name: label })} data-testid={'simple-tab-close-' + t.id} onClick={() => app.simpleClose(t.id)}>×</button>
                </div>
              );
            })}
            <NewTab app={app} />
          </div>
          {tab ? (
            <div className="sm-toolbar" data-testid="simple-toolbar">
              {held ? <span className="sm-hold agent" data-testid="simple-hold-agent">{tr('ws.simple.agent_acting')}</span> : s.hold[tab.id] === 'user' ? <span className="sm-hold" data-testid="simple-hold-user">{tr('ws.simple.user_acting')}</span> : null}
              {held ? <button type="button" className="sm-btn" data-testid="simple-take-over" onClick={() => app.simpleTakeOver(tab.id)}>{tr('ws.simple.take_over')}</button> : null}
              {s.hold[tab.id] === 'user' ? <button type="button" className="sm-btn" data-testid="simple-hand-back" onClick={() => app.simpleHandBack(tab.id)}>{tr('ws.simple.hand_back')}</button> : null}
              <span className="sm-spacer" />
              {undoOn ? <button type="button" className="sm-btn" data-testid="simple-undo" onClick={() => app.simpleUndo()}>{tr('ws.simple.undo', { label: app._undo.label || '' })}</button> : null}
              <button type="button" className="sm-btn" title={tr('ws.simple.open_full_tip')} data-testid="simple-open-full" onClick={() => app.simpleOpenFull(tab.id)}>{tr('ws.simple.open_full')}</button>
            </div>
          ) : null}
          <div className="sm-view" role="tabpanel" data-testid="simple-view" data-kind={tab ? tab.kind : ''}>
            {tab ? <React.Suspense fallback={null}><Body app={app} v={v} tab={tab} /></React.Suspense>
              : <div className="sm-empty" data-testid="simple-empty"><p>{tr('ws.simple.no_tabs')}</p><div className="sm-row">{SM.OPENABLE.map(k => <button type="button" key={k} className="sm-btn" data-testid={'simple-empty-open-' + k} onClick={() => app.simpleOpen(k)}>{tr(SM.KINDS[k].label)}</button>)}</div></div>}
          </div>
        </main>
        <SimpleRefs app={app} v={v} />
      </div>
    </div>
  );
}
