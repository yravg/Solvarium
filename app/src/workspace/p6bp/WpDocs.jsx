import React, { useId, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/p6bp5.js';
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { DOC_COLS, EXT, addDoc, patchDoc, removeDoc, rowOf } from './w5.js';
import Confirm from './Confirm.jsx';

addStrings(strings);

const box = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', font: '12px var(--font-sans)' };

const blank = { title: '', status: '', wp: false, url: '' };

export default function WpDocs({ app }) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const docs = act ? (rowOf(bag, act.id).docs || []) : [];
  const [pick, setPick] = useState('');
  const [draft, setDraft] = useState(blank);
  const [err, setErr] = useState('');
  const [details, setDetails] = useState(false);
  const [ask, setAsk] = useState(false);
  const cur = docs.find((d) => d.id === pick) || null;
  const save = (res) => {
    if (!res) return;
    if (res.error) { setErr(res.error); return; }
    setErr('');
    api.setExt(EXT, res.bag, tr('ws.p6bp5.assign'));
  };
  const assign = () => {
    if (locked || !act) return;
    const res = addDoc(bag, act.id, draft);
    if (res.error) { setErr(res.error); return; }
    setErr('');
    setDraft(blank);
    api.setExt(EXT, res.bag, tr('ws.p6bp5.assign'));
  };
  return (
    <div className="ws-bp-main" data-testid="p6bp-wpdocs" style={{ padding: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, alignItems: 'end' }}>
        <label>{tr('ws.p6bp5.col_title')}<br /><input id={uid + 'title'} value={draft.title} disabled={locked} data-testid="p6bp-doc-title" aria-label={tr('ws.p6bp5.col_title')} style={box} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label>{tr('ws.p6bp5.col_dstat')}<br /><input value={draft.status} disabled={locked} data-testid="p6bp-doc-status" aria-label={tr('ws.p6bp5.col_dstat')} style={box} onChange={(e) => setDraft({ ...draft, status: e.target.value })} /></label>
        <label><input type="checkbox" checked={!!draft.wp} disabled={locked} data-testid="p6bp-doc-wp" aria-label={tr('ws.p6bp5.col_wp')} onChange={(e) => setDraft({ ...draft, wp: e.target.checked })} /> {tr('ws.p6bp5.col_wp')}</label>
        <label>{tr('ws.p6bp5.link')}<br /><input value={draft.url} disabled={locked} data-testid="p6bp-doc-url" aria-label={tr('ws.p6bp5.link')} style={box} onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></label>
        <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-doc-assign" onClick={assign}>{tr('ws.p6bp5.assign')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-doc-remove" onClick={() => setAsk('wpdocs.remove')}>{tr('ws.p6bp5.remove')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-doc-details-btn" onClick={() => setDetails(true)}>{tr('ws.p6bp5.details')}</button>
      </div>
      {err ? <p role="alert" data-testid="p6bp-doc-err">{tr(err)}</p> : null}
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes && act) { const next = removeDoc(bag, act.id, pick); if (next) api.setExt(EXT, next, tr('ws.p6bp5.remove')); setPick(''); setDetails(false); } }} /> : null}
      <table>
        <thead><tr>{DOC_COLS.map((c) => <th key={c.field} scope="col">{tr(c.key)}</th>)}</tr></thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id} data-testid={'p6bp-doc-' + d.id} aria-selected={pick === d.id ? 'true' : 'false'} style={pick === d.id ? { background: 'var(--accent-soft)' } : undefined} onClick={() => { setPick(d.id); setDetails(false); }}>
              <td>{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> : d.title}</td>
              <td>{d.status}</td>
              <td>{d.wp ? tr('ws.p6bp5.yes') : tr('ws.p6bp5.no')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cur && details ? (
        <fieldset data-testid="p6bp-doc-details" style={{ marginTop: 8, border: '1px solid var(--line)' }}>
          <legend>{tr('ws.p6bp5.details')}</legend>
          <label>{tr('ws.p6bp5.col_title')}<input defaultValue={cur.title} key={cur.id + cur.title} disabled={locked} aria-label={tr('ws.p6bp5.col_title')} style={box} onBlur={(e) => act && save(patchDoc(bag, act.id, cur.id, { title: e.target.value }))} /></label>
          <label>{tr('ws.p6bp5.col_dstat')}<input defaultValue={cur.status} key={cur.id + 's' + cur.status} disabled={locked} aria-label={tr('ws.p6bp5.col_dstat')} style={box} onBlur={(e) => act && save(patchDoc(bag, act.id, cur.id, { status: e.target.value }))} /></label>
          <label><input type="checkbox" checked={!!cur.wp} disabled={locked} aria-label={tr('ws.p6bp5.col_wp')} onChange={(e) => act && save(patchDoc(bag, act.id, cur.id, { wp: e.target.checked }))} /> {tr('ws.p6bp5.col_wp')}</label>
          <label>{tr('ws.p6bp5.link')}<input defaultValue={cur.url} key={cur.id + 'u' + cur.url} disabled={locked} aria-label={tr('ws.p6bp5.link')} style={box} onBlur={(e) => act && save(patchDoc(bag, act.id, cur.id, { url: e.target.value }))} /></label>
        </fieldset>
      ) : null}
    </div>
  );
}
