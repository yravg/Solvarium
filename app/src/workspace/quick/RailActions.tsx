// The schedule actions at the foot of the right rail: Undo and Save (SaveBar), Changes, Clone schedule.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { getQuick } from '../logic/quick.js';
import { RIGHT_ACTIONS } from '../logic/headerNav.js';
import { G } from '../shell/glyphs.jsx';
import SaveBar from './SaveBar.tsx';

const Glyph = G as (props: { n: string; s?: number; style?: React.CSSProperties; cls?: string }) => React.ReactElement | null;

export interface RailActionsProps {
  app: Record<string, any>;
}

export default function RailActions({ app }: RailActionsProps) {
  const a = app.projActive ? app.projActive() : null;
  const acts: Record<string, () => void> = {
    changes: () => app.wsOpen('F84'),
    clone: () => { if (a && app.projSaveVersion) app.projSaveVersion(a.cutoff.id); },
  };
  return (
    <div className="ws-rail-acts" role="group" aria-label={tr('ws.ui6.actions')} data-testid="wq-actions">
      <SaveBar app={app} q={getQuick()} a={a} />
      {RIGHT_ACTIONS.map((k: string) => <button key={k} type="button" className="btn ghost" data-testid={'wq-act-' + k} title={tr('ws.ui6.act_' + k + '_t')} aria-label={tr('ws.ui6.act_' + k)} disabled={k === 'clone' && !a} onClick={() => acts[k]()}><Glyph n={k === 'clone' ? 'doc' : 'history'} s={14} /></button>)}
    </div>
  );
}
