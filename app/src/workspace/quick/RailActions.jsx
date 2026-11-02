// The schedule actions at the foot of the right rail: Undo and Save (SaveBar), Changes, Clone schedule. Agent and Panes are rail buttons already, so they are not repeated here.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { RIGHT_ACTIONS } from '../logic/headerNav.js';
import { G } from '../shell/glyphs.jsx';
import SaveBar from './SaveBar.jsx';

export default function RailActions({ app }) {
  const a = app.projActive ? app.projActive() : null;
  const acts = {
    changes: () => app.wsOpen('F84'),
    clone: () => { if (a && app.projSaveVersion) app.projSaveVersion(a.cutoff.id); },
  };
  return (
    <div className="ws-rail-acts" role="group" aria-label={tr('ws.ui6.actions')} data-testid="wq-actions">
      <SaveBar app={app} q={getQuick()} a={a} />
      {RIGHT_ACTIONS.map(k => <button key={k} type="button" className="btn ghost" data-testid={'wq-act-' + k} title={tr('ws.ui6.act_' + k + '_t')} aria-label={tr('ws.ui6.act_' + k)} disabled={k === 'clone' && !a} onClick={() => acts[k]()}><G n={k === 'clone' ? 'doc' : 'history'} s={14} /></button>)}
    </div>
  );
}
