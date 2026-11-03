// Header buttons of the dock's Agent pane (workspace/shell/InspectorPanel.jsx): chat History (opens the sessions list in the pane body, DockAgent.jsx) and
// the "First look on open" toggle (agent/firstLookOn.js: the one setting Home and Assist share; agent/firstLook.js runs it when a schedule opens). They
// share state with the body through the view bus: 'agentDockHist' (the list is open) and 'agentInsights' ({ busy, err } of the last by-hand run).
import React from 'react';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { bus, useBus } from '../workspace/components/useBus.js';
import { hasAgentHistory, runInsights } from '../agent/insights.js';
import { setFirstLookOn } from '../agent/firstLookOn.js';
import { useFirstLookOn } from './HomeFirstLook.jsx';

let flying = false; // one run at a time, also when React runs an effect twice
export async function runDockInsights(app, auto) {
  if (flying) return;
  flying = true; bus.set('agentInsights', { busy: true, err: '' });
  let err = '';
  try { const r = await runInsights(app, { auto }); if (!auto && r.skipped === 'busy') err = tr('ws.dk.ag_wait'); } catch (e) { err = (e && e.message) || String(e); }
  flying = false; bus.set('agentInsights', { busy: false, err });
}

export default function DockAgentHead({ app }) {
  const [hist, setHist] = useBus('agentDockHist', false), [ins] = useBus('agentInsights', null);
  const on = useFirstLookOn();
  const flip = () => {
    const next = !on; setFirstLookOn(app, next);
    if (next && app.project && app.state.ready && app.sessions && hasAgentHistory(app.sessions.list(), app.agentProjectTag())) runDockInsights(app, false); // the first look skips a version with history in Assist, so this click posts the insights itself
  };
  const busy = !!(ins && ins.busy);
  return (
    <>
      <button type="button" className={'ib' + (hist ? ' on' : '')} aria-pressed={hist ? 'true' : 'false'} title={tr('ws.dk.ag_hist_tip')} aria-label={tr('ws.dk.ag_hist')} data-testid="agent-dock-history" onClick={() => setHist(!hist)}><G n="history" s={14} /></button>
      <button type="button" className={'ib' + (on ? ' on' : '') + (busy ? ' busy' : '')} aria-pressed={on ? 'true' : 'false'} aria-busy={busy ? 'true' : 'false'} title={tr('ws.fl.tip')} aria-label={tr('ws.fl.toggle')} data-testid="agent-dock-insights" onClick={flip}><G n="sparksync" s={14} /></button>
    </>
  );
}
