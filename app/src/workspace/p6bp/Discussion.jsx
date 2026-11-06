import React, { useId, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/p6bp5.js';
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { EXT, addPost, authorOf, rowOf, visiblePosts } from './w5.js';

addStrings(strings);

const box = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', font: '12px var(--font-sans)' };

function when(at) {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16).replace('T', ' ');
}

export default function Discussion({ app }) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const who = authorOf(app.state);
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('newest');
  const [text, setText] = useState('');
  const posts = act ? visiblePosts(rowOf(bag, act.id).posts, show, who, sort) : [];
  const post = () => {
    if (locked || !act) return;
    const next = addPost(bag, act.id, text, who);
    if (!next) return;
    api.setExt(EXT, next, tr('ws.p6bp5.post'));
    setText('');
  };
  return (
    <div className="ws-bp-main" data-testid="p6bp-discussion" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 8, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label htmlFor={uid + 'show'}>{tr('ws.p6bp5.show')} </label>
        <select id={uid + 'show'} value={show} disabled={locked} data-testid="p6bp-disc-show" aria-label={tr('ws.p6bp5.show')} style={box} onChange={(e) => setShow(e.target.value)}>
          <option value="all">{tr('ws.p6bp5.all')}</option>
          <option value="sent">{tr('ws.p6bp5.sent')}</option>
          <option value="received">{tr('ws.p6bp5.received')}</option>
        </select>
        <label htmlFor={uid + 'sort'}>{tr('ws.p6bp5.sort')} </label>
        <select id={uid + 'sort'} value={sort} disabled={locked} data-testid="p6bp-disc-sort" aria-label={tr('ws.p6bp5.sort')} style={box} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">{tr('ws.p6bp5.newest')}</option>
          <option value="oldest">{tr('ws.p6bp5.oldest')}</option>
        </select>
      </div>
      <div data-testid="p6bp-disc-list" style={{ overflow: 'auto', flex: 1 }}>
        {posts.map((p) => (
          <article key={p.id} data-testid="p6bp-disc-post">
            <b>{p.author}</b> <time dateTime={when(p.at)}>{when(p.at)}</time>
            <div>{p.text}</div>
          </article>
        ))}
      </div>
      <label htmlFor={uid + 'text'}>{tr('ws.p6bp5.entry')}</label>
      <textarea id={uid + 'text'} value={text} disabled={locked} data-testid="p6bp-disc-text" aria-label={tr('ws.p6bp5.entry')} style={{ ...box, minHeight: 48 }} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn sm" disabled={locked || !String(text).trim()} data-testid="p6bp-disc-post-btn" onClick={post}>{tr('ws.p6bp5.post')}</button>
    </div>
  );
}
