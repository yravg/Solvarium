// U05 as a window: the bottom panel body with its own tab strip (the docked dock in the layout shows the same component).
import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import BottomBody from '../shell/BottomBody.jsx';
import { useRuns } from '../shell/runs.js';
import { BOTTOM_TABS } from '../logic/panels.js';

export default function U05Window({ api }) {
  const [tab, setTab] = useState('report'), app = api.app, runs = useRuns(app);
  return (
    <div className="ws-bp-win" data-testid="bp-window">
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>{BOTTOM_TABS.map(k => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'bpw-tab-' + k} onClick={() => setTab(k)}>{tr('ws.bp.tab_' + k)}</button>)}</div>
      <div className="ws-bp-body"><BottomBody app={app} tab={tab} runs={runs} /></div>
    </div>
  );
}
