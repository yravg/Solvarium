import React, { useEffect, useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { EXT, addPost, authorOf, rowOf } from './w5.js';
import { discussionList, relativeWhen } from './w13b.js';
import PaneSplit from './PaneSplit.tsx';

addStrings(strings);
addStrings(extra);

export interface DiscussionProps {
  app: Record<string, any>;
}

const box: CSSProperties = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)' };

export default function Discussion({ app }: DiscussionProps) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const who = authorOf(app.state);
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('newest');
  const [text, setText] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const posts: any[] = act ? discussionList(rowOf(bag, act.id).posts, show, who, sort) : [];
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
      <PaneSplit id="discussion" testId="p6bp-disc-split" left={(
      <div data-testid="p6bp-disc-list" style={{ overflow: 'auto', flex: 1 }}>
        {posts.map((p) => {
          const rel = relativeWhen(p.at, now);
          const iso = Number.isFinite(+p.at) ? new Date(+p.at).toISOString() : undefined;
          return (
            <article key={p.id} data-testid="p6bp-disc-post">
              <b style={{ color: 'var(--accent)' }}>{p.author}</b>
              <div>{p.text}</div>
              <time dateTime={iso}>{tr(rel.key, { n: rel.n })}</time>
            </article>
          );
        })}
      </div>
      )} right={(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <label htmlFor={uid + 'text'}>{tr('ws.p6bp5.entry')}</label>
      <textarea id={uid + 'text'} value={text} disabled={locked} data-testid="p6bp-disc-text" aria-label={tr('ws.p6bp5.entry')} style={{ ...box, minHeight: 48 }} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn sm" disabled={locked || !String(text).trim()} data-testid="p6bp-disc-post-btn" onClick={post}>{tr('ws.p6bp5.post')}</button>
      </div>
      )} />
    </div>
  );
}
