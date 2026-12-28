// U04 as a window (torn off from the right panel): the inspector body with its own tab strip; it follows the selection like the panel.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import RawInspectorBody from '../shell/InspectorBody.jsx';
import { INSP_TABS } from '../logic/panels.js';

const InspectorBody = RawInspectorBody as unknown as (props: { app: unknown; v?: unknown; tab: string }) => ReactElement | null;

const KEY: Record<string, string> = {
  props: 'ws.insp.tab_props',
  why: 'ws.insp.tab_why',
  notes: 'ws.insp.tab_notes',
  agent: 'ws.insp.tab_agent',
  loading: 'ws.insp.tab_loading',
  tags: 'ws.insp.tab_tags',
  expect: 'ws.insp.tab_expect',
};

export interface U04WindowProps {
  api: {
    app: { renderVals: () => unknown; [key: string]: unknown };
  };
}

export default function U04Window({ api }: U04WindowProps) {
  const [tab, setTab] = useState<string>('props');
  return (
    <div className="ws-insp-win" data-testid="insp-window">
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>{(INSP_TABS as string[]).map((k) => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'inspw-tab-' + k} onClick={() => setTab(k)}>{tr(KEY[k])}</button>)}</div>
      <div className="ws-insp-body"><InspectorBody app={api.app} v={tab === 'agent' ? api.app.renderVals() : undefined} tab={tab} /></div>
    </div>
  );
}
