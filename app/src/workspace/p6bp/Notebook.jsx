import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { selectedIds } from '../shell/adapter.js';
import { addTopic, deleteTopic, notebookOf, p6bpExt, pickedActivity, safeMemo, setTopicText, withMemos } from './w4.js';
import Confirm from './Confirm.jsx';

function copyText(text) {
  const clip = typeof navigator !== 'undefined' && navigator.clipboard;
  if (clip && clip.writeText) return clip.writeText(text);
  return Promise.resolve();
}

export default function Notebook({ app }) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const [topic, setTopic] = useState('');
  const [ask, setAsk] = useState(false);
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const api = app.wsApi(), ro = api.role() === 'viewer', ext = p6bpExt(app.project);
  const rows = notebookOf(app.project, a.id);
  const cur = rows.find(r => r.id === sel) || null;
  const known = [...new Set([...(ext.topics || []), ...rows.map(r => r.topic)].filter(Boolean))];
  const save = (next) => api.setExt('P6BP', withMemos(ext, a.id, next), 'Notebook');
  const text = cur ? safeMemo(cur.text) : '';
  return (
    <div className="p6bp4" data-testid="p6bp4-notebook">
      <div className="p6bp4-split">
        <div className="p6bp4-side">
          <h3>{tr('ws.p6bp4.topic')}</h3>
          <ul className="p6bp4-list" data-testid="p6bp4-topics">
            {rows.map(r => (
              <li key={r.id}><button type="button" aria-selected={r.id === sel ? 'true' : 'false'} data-testid={'p6bp4-topic-' + r.id} onClick={() => { setSel(r.id); setEdit(false); setDraft(r.text); }}>{r.topic}</button></li>
            ))}
          </ul>
          <label>{tr('ws.p6bp4.new_topic')}<input aria-label={tr('ws.p6bp4.new_topic')} data-testid="p6bp4-topic-name" value={topic} disabled={ro} list="p6bp4-topic-list" onChange={e => setTopic(e.target.value)} /></label>
          <datalist id="p6bp4-topic-list">{known.map(t => <option key={t} value={t} />)}</datalist>
          <div className="p6bp-actions">
            <button type="button" disabled={ro || !topic.trim()} data-testid="p6bp4-topic-add" onClick={() => { const id = 'n' + rows.length + '-' + topic.trim(); const next = addTopic(rows, topic, id); if (next !== rows) { save(next); setSel(id); setTopic(''); } }}>{tr('ws.p6bp4.add')}</button>
            <button type="button" disabled={ro || !cur} data-testid="p6bp4-topic-del" onClick={() => setAsk('notebook.delete')}>{tr('ws.p6bp4.delete')}</button>
          </div>
        </div>
        <div className="p6bp4-main">
          <h3>{tr('ws.p6bp4.detail')}</h3>
          {cur ? (edit ? <textarea aria-label={tr('ws.p6bp4.detail')} data-testid="p6bp4-note-edit" value={draft} disabled={ro} onChange={e => setDraft(e.target.value)} /> : <div className="p6bp4-text" data-testid="p6bp4-note-text">{text}</div>) : <div className="p6bp4-note" data-testid="p6bp4-note-empty">{tr('ws.p6bp4.no_topic')}</div>}
          <div className="p6bp-actions">
            <button type="button" disabled={ro || !cur} data-testid="p6bp4-note-mod" onClick={() => { if (!cur) return; if (edit) { save(setTopicText(rows, sel, draft)); setEdit(false); } else { setDraft(cur.text); setEdit(true); } }}>{edit ? tr('ws.p6bp4.save') : tr('ws.p6bp4.modify')}</button>
            <button type="button" data-testid="p6bp4-note-print" onClick={() => { if (typeof window !== 'undefined' && window.print) window.print(); }}>{tr('ws.p6bp4.print')}</button>
            <button type="button" disabled={!cur} data-testid="p6bp4-note-copy" onClick={() => copyText(text)}>{tr('ws.p6bp4.copy')}</button>
          </div>
        </div>
      </div>
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes) { save(deleteTopic(rows, sel)); setSel(null); setEdit(false); } }} /> : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
