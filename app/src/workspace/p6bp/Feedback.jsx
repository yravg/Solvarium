import React, { useId, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/p6bp5.js';
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { EXT, addFeedback, addNote, rowOf, setFeedbackNew } from './w5.js';

addStrings(strings);

const box = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', font: '12px var(--font-sans)', width: '100%' };

function Pane({ title, items, testid }) {
  return (
    <div data-testid={testid} style={{ flex: 1, minWidth: 0, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 6, padding: 6, background: 'var(--card)' }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      {(items || []).map((n) => <div key={n.id}>{n.text}</div>)}
    </div>
  );
}

export default function Feedback({ app }) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const row = act ? rowOf(bag, act.id) : {};
  const [note, setNote] = useState('');
  const [fb, setFb] = useState('');
  const save = (next, label) => { if (next) api.setExt(EXT, next, tr(label)); };
  const addN = () => { if (locked || !act) return; const next = addNote(bag, act.id, note); if (!next) return; save(next, 'ws.p6bp5.add'); setNote(''); };
  const addF = () => { if (locked || !act) return; const next = addFeedback(bag, act.id, fb); if (!next) return; save(next, 'ws.p6bp5.add'); setFb(''); };
  return (
    <div className="ws-bp-main" data-testid="p6bp-feedback" style={{ display: 'flex', gap: 12, padding: 8, minHeight: 0 }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <Pane title={tr('ws.p6bp5.notes_to')} items={row.notes} testid="p6bp-notes" />
        <label htmlFor={uid + 'note'}>{tr('ws.p6bp5.entry')}</label>
        <textarea id={uid + 'note'} value={note} disabled={locked} data-testid="p6bp-note-text" aria-label={tr('ws.p6bp5.notes_to')} style={box} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="btn sm" disabled={locked || !String(note).trim()} data-testid="p6bp-note-add" onClick={addN}>{tr('ws.p6bp5.add')}</button>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <Pane title={tr('ws.p6bp5.feedback_from')} items={row.feedback} testid="p6bp-fb" />
        <label><input type="checkbox" checked={!!row.feedbackNew} disabled={locked || !act} data-testid="p6bp-fb-new" aria-label={tr('ws.p6bp5.neu')} onChange={(e) => { if (act) save(setFeedbackNew(bag, act.id, e.target.checked), 'ws.p6bp5.neu'); }} /> {tr('ws.p6bp5.neu')}</label>
        <label htmlFor={uid + 'fb'}>{tr('ws.p6bp5.entry')}</label>
        <textarea id={uid + 'fb'} value={fb} disabled={locked} data-testid="p6bp-fb-text" aria-label={tr('ws.p6bp5.feedback_from')} style={box} onChange={(e) => setFb(e.target.value)} />
        <button type="button" className="btn sm" disabled={locked || !String(fb).trim()} data-testid="p6bp-fb-add" onClick={addF}>{tr('ws.p6bp5.add')}</button>
      </div>
    </div>
  );
}
