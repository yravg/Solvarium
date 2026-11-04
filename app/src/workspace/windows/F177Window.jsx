// F177 Community moderation (admins; the server checks again): reported posts first with who reported and why, then every post, each with
// Hide / Show again, Lock / Unlock, Move to a channel, Merge as duplicate of another post and Set status (client.moderate, PRD 7.4).
import React from 'react';
import { useT, useCommunity, errText, StatusChip, ModeBanner, useCmLook, lookProps } from './CommunityKit.jsx';
import { CHANNEL_IDS, STATUSES, ck } from '../../community/channels.js';
import { seedPosts } from '../../community/seed.js';

function Row({ p, posts, t, act, report }) {
  const [move, setMove] = React.useState(p.channel), [into, setInto] = React.useState('');
  const others = posts.filter(x => x.id !== p.id && !x.hidden);
  return (
    <li className="cm-modrow" data-testid={'cm-mod-' + p.id}>
      <div className="cm-row"><b className="cm-grow">{p.title}</b><span className="cm-chip type">{t('ch_' + ck(p.channel))}</span><StatusChip status={p.status} t={t} />
        {p.hidden ? <span className="cm-chip hidden">{t('hidden_chip')}</span> : null}{p.locked ? <span className="cm-chip">{t('locked')}</span> : null}</div>
      {report ? <p className="cm-muted">{t('reported_by', { by: report.by, reason: report.reason })}</p> : null}
      <div className="cm-row" role="group" aria-label={t('mod_actions', { title: p.title })}>
        <button type="button" className="cm-btn" onClick={() => act(p, p.hidden ? 'unhide' : 'hide')} data-testid={'cm-hide-' + p.id}>{p.hidden ? t('a_unhide') : t('a_hide')}</button>
        <button type="button" className="cm-btn" onClick={() => act(p, p.locked ? 'unlock' : 'lock')} data-testid={'cm-lock-' + p.id}>{p.locked ? t('a_unlock') : t('a_lock')}</button>
        <label className="cm-row"><span className="cm-vh">{t('move_to')}</span>
          <select value={move} onChange={e => setMove(e.target.value)} aria-label={t('move_to')}>{CHANNEL_IDS.filter(c => c !== 'all').map(c => <option key={c} value={c}>{t('ch_' + ck(c))}</option>)}</select></label>
        <button type="button" className="cm-btn" disabled={move === p.channel} onClick={() => act(p, 'move', { channel: move })}>{t('a_move')}</button>
        <label className="cm-row"><span className="cm-vh">{t('merge_into')}</span>
          <select value={into} onChange={e => setInto(e.target.value)} aria-label={t('merge_into')}><option value="">{t('merge_into')}</option>{others.map(x => <option key={x.id} value={x.id}>{x.title.slice(0, 60)}</option>)}</select></label>
        <button type="button" className="cm-btn" disabled={!into} onClick={() => act(p, 'merge', { into })}>{t('a_merge')}</button>
        <label className="cm-row"><span className="cm-vh">{t('a_status')}</span>
          <select value={p.status || ''} onChange={e => act(p, 'status', { status: e.target.value || null })} aria-label={t('a_status')}>
            <option value="">{t('st_none')}</option>{STATUSES.map(s => <option key={s} value={s}>{t('st_' + s)}</option>)}
          </select></label>
      </div>
    </li>
  );
}

// a hidden post leaves the server's list; the moderator keeps it on screen to Show it again
const keepHidden = (ps, prev) => { const m = new Map(ps.map(p => [p.id, p])); for (const p of prev || []) if (p.hidden && !m.has(p.id)) m.set(p.id, p); return [...m.values()]; };

export default function F177Window({ api }) {
  const [cmLook] = useCmLook();
  const t = useT(api);
  const { client, mode, rev } = useCommunity();
  const [posts, setPosts] = React.useState(null), [reports, setReports] = React.useState([]), [msg, setMsg] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    // moderators see hidden posts too: the server lists them for an admin; offline the seeded copy shows them
    (mode === 'server' ? client.list({}).then(d => d.posts) : Promise.resolve(seedPosts())).then(ps => { if (live) setPosts(prev => keepHidden(ps, prev)); }, e => { if (live) setMsg(errText(e, t)); });
    client.reports().then(r => { if (live) setReports(r); }, () => {});
    return () => { live = false; };
  }, [client, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (p, action, args) => client.moderate(p.id, action, args).then((r) => {
    setPosts(prev => (prev || []).map(x => (x.id === p.id && r && r.post ? r.post : x)));
    setMsg(t('mod_done', { action: t('a_' + action), title: p.title }));
  }, e => setMsg(t('mod_failed', { msg: errText(e, t) })));
  const byPost = new Map(reports.map(r => [r.postId, r]));
  const list = posts || [];
  const reported = list.filter(p => byPost.has(p.id)), rest = list.filter(p => !byPost.has(p.id));
  return (
    <div className="cm" {...lookProps(cmLook)} data-testid="cm-modwin">
      <div className="cm-mod">
        <div><h1>{t('mod_h')}</h1><p className="cm-muted">{t('mod_lead')}</p></div>
        <ModeBanner mode={mode} t={t} />
        {mode !== 'server' ? <p className="cm-muted">{t('mod_offline')}</p> : null}
        {msg ? <p className="cm-banner" role="status" data-testid="cm-mod-msg">{msg}</p> : null}
        <h2>{t('reports_h')}</h2>
        {reported.length ? <ul className="cm-list">{reported.map(p => <Row key={p.id} p={p} posts={list} t={t} act={act} report={byPost.get(p.id)} />)}</ul> : <p className="cm-muted">{t('mod_none')}</p>}
        <h2>{t('all_h')}</h2>
        <ul className="cm-list">{rest.map(p => <Row key={p.id} p={p} posts={list} t={t} act={act} />)}</ul>
      </div>
    </div>
  );
}
