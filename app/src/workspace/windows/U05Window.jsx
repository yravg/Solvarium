// U05 as a window: the same two panels as the dock, with the same switch.
import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import BottomBody from '../shell/BottomBody.jsx';
import ClassicBody from '../shell/ClassicBody.jsx';
import PanelSwitch from '../shell/PanelSwitch.jsx';
import { useRuns } from '../shell/runs.js';
import { usePanels, projectKey } from '../shell/adapter.js';
import { BOTTOM_TABS, projectPanel } from '../logic/panels.js';
import { tabKey } from '../p6bp/tabs.js';

export default function U05Window({ api }) {
  const P = usePanels(), st = P.get('bottom'), app = api.app, runs = useRuns(app);
  const panel = st.panel === 'classic' ? 'classic' : 'p6';
  const [tab, setTab] = useState(panel === 'classic' ? st.tab : st.p6.tab);
  const tabs = panel === 'classic' ? BOTTOM_TABS.filter(t => !st.hidden.includes(t)) : (st.p6.display.length ? st.p6.display : st.display);
  const cur = tabs.includes(tab) ? tab : tabs[0];
  const pick = (next) => {
    const key = projectKey(app);
    const mem = projectPanel({ ...st, panel: next }, key, key);
    P.patch('bottom', { panel: mem.panel, panelBy: mem.panelBy });
  };
  const onKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = tabs.indexOf(cur);
    if (i < 0) return;
    e.preventDefault();
    setTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]);
  };
  const Body = panel === 'classic' ? ClassicBody : BottomBody;
  const label = (k) => tr(panel === 'classic' ? 'ws.bp.tab_' + k : tabKey(k));
  return (
    <div className="ws-bp-win" data-testid="bp-window" data-panel={panel}>
      <PanelSwitch panel={panel} onPick={pick} />
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} onKeyDown={onKey}>{tabs.map(k => <button type="button" key={k} role="tab" aria-selected={cur === k ? 'true' : 'false'} data-testid={'bpw-tab-' + k} onClick={() => setTab(k)}>{label(k)}</button>)}</div>
      <div className="ws-bp-body"><Body app={app} tab={cur} runs={runs} /></div>
    </div>
  );
}
