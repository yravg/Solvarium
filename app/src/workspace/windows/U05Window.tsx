// U05 as a window: the same two panels as the dock, with the same switch.
import React, { useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import RawBottomBody from '../shell/BottomBody.jsx';
import RawClassicBody from '../shell/ClassicBody.jsx';
import PanelSwitch from '../shell/PanelSwitch.jsx';
import { useRuns } from '../shell/runs.ts';
import type { RunsAppLike } from '../shell/runs.ts';
import { usePanels, projectKey } from '../shell/adapter.js';
import { BOTTOM_TABS, projectPanel } from '../logic/panels.js';
import { tabKey } from '../p6bp/tabs.js';

type PanelBodyComp = (props: { app: RunsAppLike; tab: string; runs: unknown }) => ReactElement | null;
const BottomBody = RawBottomBody as unknown as PanelBodyComp;
const ClassicBody = RawClassicBody as unknown as PanelBodyComp;

interface BottomPanelState {
  panel: string;
  tab: string;
  hidden: string[];
  display: string[];
  p6: {
    tab: string;
    display: string[];
  };
  [key: string]: unknown;
}

export interface U05WindowProps {
  api: { app: RunsAppLike };
}

export default function U05Window({ api }: U05WindowProps) {
  const P = usePanels();
  const st = P.get('bottom') as BottomPanelState;
  const app = api.app;
  const runs = useRuns(app);
  const panel: 'classic' | 'p6' = st.panel === 'classic' ? 'classic' : 'p6';
  const [tab, setTab] = useState<string>(panel === 'classic' ? st.tab : st.p6.tab);
  const tabs: string[] = panel === 'classic'
    ? (BOTTOM_TABS as string[]).filter((t) => !st.hidden.includes(t))
    : st.p6.display.length ? st.p6.display : st.display;
  const cur = tabs.includes(tab) ? tab : tabs[0];
  const pick = (next: string) => {
    const key = projectKey(app);
    const mem = projectPanel({ ...st, panel: next }, key, key) as { panel: string; panelBy: unknown };
    P.patch('bottom', { panel: mem.panel, panelBy: mem.panelBy });
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = tabs.indexOf(cur);
    if (i < 0) return;
    e.preventDefault();
    setTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]);
  };
  const Body = panel === 'classic' ? ClassicBody : BottomBody;
  const label = (k: string) => tr(panel === 'classic' ? 'ws.bp.tab_' + k : tabKey(k));
  return (
    <div className="ws-bp-win" data-testid="bp-window" data-panel={panel}>
      <PanelSwitch panel={panel} onPick={pick} />
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} onKeyDown={onKey}>
        {tabs.map((k) => (
          <button type="button" key={k} role="tab" aria-selected={cur === k ? 'true' : 'false'} data-testid={'bpw-tab-' + k} onClick={() => setTab(k)}>
            {label(k)}
          </button>
        ))}
      </div>
      <div className="ws-bp-body"><Body app={app} tab={cur} runs={runs} /></div>
    </div>
  );
}
