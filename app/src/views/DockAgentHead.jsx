// Header buttons of the dock's Agent pane (workspace/shell/InspectorPanel.jsx): chat History (opens the sessions list in the pane body, DockAgent.jsx) and
// the Suggestions / sync toggle (agent/insights.js: the first look at a project with no agent history). They share state with the body through the view
// bus: 'agentDockHist' (the list is open) and 'agentInsights' ({ busy, err } of the last run).
import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { bus, useBus } from '../workspace/components/useBus.js';
import { hasAgentHistory, readInsightsOn, writeInsightsOn, runInsights } from '../agent/insights.js';

const store = () => { try { return localStorage; } catch { return null; } }; // blocked storage: the choice just is not remembered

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
  const [on, setOn] = useState(() => readInsightsOn(store()));
  const tag = app.agentProjectTag(), key = tag.project + '|' + tag.version, ready = !!app.project && !!app.state.ready;
  useEffect(() => { if (on && ready) runDockInsights(app, true); }, [on, key, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = () => {
    const next = !on; setOn(next); writeInsightsOn(store(), next);
    if (next && ready && app.sessions && hasAgentHistory(app.sessions.list(), tag)) runDockInsights(app, false); // the effect skips a project with history, so this click runs the insights itself
  };
  const busy = !!(ins && ins.busy);
  return (
    <>
      <button type="button" className={'ib' + (hist ? ' on' : '')} aria-pressed={hist ? 'true' : 'false'} title={tr('ws.dk.ag_hist_tip')} aria-label={tr('ws.dk.ag_hist')} data-testid="agent-dock-history" onClick={() => setHist(!hist)}><G n="history" s={14} /></button>
      <button type="button" className={'ib' + (on ? ' on' : '') + (busy ? ' busy' : '')} aria-pressed={on ? 'true' : 'false'} aria-busy={busy ? 'true' : 'false'} title={on ? tr('ws.dk.ag_sync_on') : tr('ws.dk.ag_sync_off')} aria-label={tr('ws.dk.ag_sync')} data-testid="agent-dock-insights" onClick={flip}><G n="sparksync" s={14} /></button>
    </>
  );
}
