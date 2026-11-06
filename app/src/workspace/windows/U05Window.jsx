// U05 as a window: the bottom panel body with its own tab strip (the docked dock in the layout shows the same component).
import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import BottomBody from '../shell/BottomBody.jsx';
import { useRuns } from '../shell/runs.js';
import { usePanels } from '../shell/adapter.js';
import { dockStrip, tabKey } from '../p6bp/tabs.js';

export default function U05Window({ api }) {
  const [tab, setTab] = useState('report'), app = api.app, runs = useRuns(app);
  const tabs = dockStrip(usePanels().get('bottom').display);
  const onKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = tabs.indexOf(tab);
    if (i < 0) return;
    e.preventDefault();
    setTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]);
  };
  return (
    <div className="ws-bp-win" data-testid="bp-window">
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} onKeyDown={onKey}>{tabs.map(k => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'bpw-tab-' + k} onClick={() => setTab(k)}>{tr(tabKey(k))}</button>)}</div>
      <div className="ws-bp-body"><BottomBody app={app} tab={tab} runs={runs} /></div>
    </div>
  );
}
