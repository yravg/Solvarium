import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { panelLocked } from './generalStatus.ts';
import { CM_COLS, TASK_COLS } from './w5.ts';

addStrings(strings);

export interface HiddenProps {
  app?: Record<string, any> | null;
  kind: 'cmdocs' | 'tasks' | string;
}

export default function Hidden({ app, kind }: HiddenProps) {
  const locked = app ? panelLocked(app.project, selectedIds(app), app.wsApi().role()) : false;
  const cols: string[][] = kind === 'cmdocs' ? CM_COLS : TASK_COLS;
  const [msg, setMsg] = useState('');
  return (
    <div className="ws-bp-main" data-testid={kind === 'cmdocs' ? 'p6bp-cmdocs' : 'p6bp-tasks'} style={{ padding: 8 }}>
      <p data-testid="p6bp-not-connected">{tr('ws.p6bp5.not_connected')}</p>
      <div style={{ overflow: 'auto' }}>
        <table>
          <thead><tr>{cols.map(([field, key]) => <th key={field} scope="col">{tr(key)}</th>)}</tr></thead>
          <tbody />
        </table>
      </div>
      {kind === 'cmdocs' ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="btn sm" disabled data-testid="p6bp-cm-view">{tr('ws.p6bp5.view')}</button>
          <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-cm-refresh" onClick={() => setMsg(tr('ws.p6bp5.not_connected'))}>{tr('ws.p6bp5.refresh')}</button>
          {msg ? <span role="status" data-testid="p6bp-cm-msg">{msg}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
