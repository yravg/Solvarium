import React, { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.ts';
import { EXT, addFeedback, addNote, authorOf, rowOf, setFeedbackNew } from './w5.ts';
import { feedbackLine, newFeedbackEnabled, noteHeading, stampLast } from './w13b.ts';
import PaneSplit from './PaneSplit.tsx';

addStrings(strings);
addStrings(extra);

export interface FeedbackProps {
  app: Record<string, any>;
}

const box: CSSProperties = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)', width: '100%' };
const pane: CSSProperties = { flex: 1, minWidth: 0, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 6, padding: 6, background: 'var(--card)', fontFamily: 'serif' };

export default function Feedback({ app }: FeedbackProps) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const who = authorOf(app.state);
  const row: Record<string, any> = act ? rowOf(bag, act.id) : {};
  const [note, setNote] = useState('');
  const [fb, setFb] = useState('');
  const save = (next: any, label: string) => { if (next) api.setExt(EXT, next, tr(label)); };
  const addN = () => {
    if (locked || !act) return;
    const next = stampLast(addNote(bag, act.id, note), act.id, 'notes', who);
    if (!next) return;
    save(next, 'ws.p6bp5.add');
    setNote('');
  };
  const addF = () => {
    if (locked || !act) return;
    const next = stampLast(addFeedback(bag, act.id, fb), act.id, 'feedback', who);
    if (!next) return;
    save(next, 'ws.p6bp5.add');
    setFb('');
  };
  return (
    <PaneSplit id="feedback" testId="p6bp-fb-split" rootTestId="p6bp-feedback" className="ws-bp-main" style={{ gap: 12, padding: 8 }} left={(
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <div data-testid="p6bp-notes" style={pane}>
          <div style={{ fontWeight: 600, marginBottom: 4, fontFamily: 'var(--font-sans)' }}>{tr('ws.p6bp5.notes_to')}</div>
          {(row.notes || []).map((n: any) => (
            <div key={n.id}>
              <div>{noteHeading(n.at, n.author || who)}</div>
              <div>{n.text}</div>
            </div>
          ))}
        </div>
        <label htmlFor={uid + 'note'}>{tr('ws.p6bp5.entry')}</label>
        <textarea id={uid + 'note'} value={note} disabled={locked} data-testid="p6bp-note-text" aria-label={tr('ws.p6bp5.notes_to')} style={box} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="btn sm" disabled={locked || !String(note).trim()} data-testid="p6bp-note-add" onClick={addN}>{tr('ws.p6bp5.add')}</button>
      </div>
    )} right={(
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <div data-testid="p6bp-fb" style={pane}>
          <div style={{ fontWeight: 600, marginBottom: 4, fontFamily: 'var(--font-sans)' }}>{tr('ws.p6bp5.feedback_from')}</div>
          {(row.feedback || []).map((n: any) => <div key={n.id}>{feedbackLine(n.author || who, n.at, n.text)}</div>)}
        </div>
        <label><input type="checkbox" checked={!!row.feedbackNew} disabled={locked || !act || !newFeedbackEnabled(row)} data-testid="p6bp-fb-new" aria-label={tr('ws.p6bp5.neu')} onChange={(e) => { if (act) save(setFeedbackNew(bag, act.id, e.target.checked), 'ws.p6bp5.neu'); }} /> {tr('ws.p6bp5.neu')}</label>
        <label htmlFor={uid + 'fb'}>{tr('ws.p6bp5.entry')}</label>
        <textarea id={uid + 'fb'} value={fb} disabled={locked} data-testid="p6bp-fb-text" aria-label={tr('ws.p6bp5.feedback_from')} style={box} onChange={(e) => setFb(e.target.value)} />
        <button type="button" className="btn sm" disabled={locked || !String(fb).trim()} data-testid="p6bp-fb-add" onClick={addF}>{tr('ws.p6bp5.add')}</button>
      </div>
    )} />
  );
}
