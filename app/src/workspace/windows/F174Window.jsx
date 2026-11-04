// F174 Community: the channel page (board Community). Channel sidebar in four groups with unread counts, the channel header with Follow and
// New post, search (Enter applies), status tabs with counts, the post rows (age, avatars, excerpt, replies, status, type, repro pack and board
// card chips, "Solvarium team replied") and the empty state. The channel, tab and search stay in the link (state/viewUrl.js cm=...).
import React from 'react';
import { useT, useCommunity, errText, Icon, Avatar, StatusChip, ModeBanner } from './CommunityKit.jsx';
import { GROUPS, ICON, BELL, REPLY_ICON, PACK_ICON, TABS, ck } from '../../community/channels.js';
import { decodeState, encodeState, rowOf } from '../../community/model.js';
import { useWsStrings } from '../strings.js';

export default function F174Window({ api, props }) {
  useWsStrings(); // as a page (Community tab) no window host has loaded the feature-window strings yet
  const t = useT(api);
  const { client, mode, me, rev } = useCommunity();
  const [st, setSt] = React.useState(() => decodeState((props && props.cm) || (api.app && api.app._viewCm) || ''));
  const [qDraft, setQDraft] = React.useState(st.q);
  const [data, setData] = React.useState(null), [chans, setChans] = React.useState([]), [err, setErr] = React.useState(null);
  const tabRefs = React.useRef({});

  // a link or Ask opened this window again with another state
  React.useEffect(() => { if (props && props.cm) { const s = decodeState(props.cm); setSt(s); setQDraft(s.q); } }, [props && props.cm]);
  // a link that names a post opens it beside the list
  React.useEffect(() => { if (st.post) api.open('F175', { id: st.post }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (api.app && api.app.viewCommunity) api.app.viewCommunity(encodeState({ ...st, post: null })); }, [st.ch, st.tab, st.q]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    let live = true;
    setErr(null);
    client.list(st).then(d => { if (live) setData(d); }, e => { if (live) setErr(errText(e, t)); });
    client.channels().then(c => { if (live) setChans(c); }, () => {});
    return () => { live = false; };
  }, [client, st.ch, st.tab, st.q, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const chInfo = (id) => chans.find(c => c.id === id) || {};
  const set = (patch) => setSt(s => ({ ...s, ...patch }));
  const pick = (ch) => { set({ ch, tab: 'all' }); };
  const clear = () => { setQDraft(''); set({ q: '', tab: 'all' }); };
  const following = !!chInfo(st.ch).following;
  const follow = () => client.follow('channel:' + st.ch, !following).catch(e => api.toast(errText(e, t)));
  const tabKey = (e, i) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = TABS[(i + d + TABS.length) % TABS.length];
    set({ tab: next });
    const el = tabRefs.current[next]; if (el) el.focus();
  };
  const counts = (data && data.counts) || {};
  const rows = data ? data.posts.map(p => rowOf(p, { t: api.t })) : [];

  return (
    <div className="cm" data-testid="cm-page">
      <div className="cm-page">
        <nav className="cm-side" aria-label={t('channels_nav')} data-testid="cm-side">
          {GROUPS.map(g => (
            <div key={g.id}>
              <h3>{t('grp_' + g.id)}{g.badge ? <span className="cm-badge">{t('badge_' + g.badge)}</span> : null}</h3>
              <ul>
                {g.items.map(id => {
                  const n = chInfo(id).unread || 0;
                  return (
                    <li key={id}>
                      <button type="button" className="cm-nav" aria-current={st.ch === id ? 'page' : undefined} onClick={() => pick(id)} data-testid={'cm-ch-' + id}>
                        <Icon d={ICON[id]} />
                        <span className="cm-navt">{t('ch_' + ck(id))}</span>
                        {n ? <span className="cm-unread" aria-label={t('unread', { n })}>{n}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="cm-main">
          <header className="cm-head">
            <span className="cm-tile"><Icon d={ICON[st.ch]} size={22} /></span>
            <div className="cm-headt">
              <h1 data-testid="cm-title">{t('ch_' + ck(st.ch))}</h1>
              <p className="cm-muted">{t('chd_' + ck(st.ch))}</p>
            </div>
            <div className="cm-row">
              {me && me.admin ? <button type="button" className="cm-btn" onClick={() => api.open('F177')} data-testid="cm-mod">{t('moderation')}</button> : null}
              {st.ch !== 'all' ? (
                <button type="button" className="cm-btn" aria-pressed={following} aria-label={following ? t('unfollow_aria') : t('follow_aria')} onClick={follow} data-testid="cm-follow">
                  <Icon d={BELL} />{following ? t('following') : t('follow')}
                </button>
              ) : null}
              <button type="button" className="cm-btn primary" onClick={() => api.open('F176', { channel: st.ch === 'all' ? null : st.ch })} data-testid="cm-new">{t('new_post')}</button>
            </div>
          </header>
          <ModeBanner mode={mode} t={t} />
          <div className="cm-search">
            <label className="cm-vh" htmlFor="cm-q">{t('search_label')}</label>
            <input id="cm-q" type="search" value={qDraft} placeholder={t('search_ph', { name: t('ch_' + ck(st.ch)) })} onChange={e => setQDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') set({ q: qDraft.trim() }); }} data-testid="cm-q" />
            <button type="button" className="cm-btn" onClick={clear} disabled={!st.q && !qDraft} data-testid="cm-clear">{t('clear')}</button>
          </div>
          {st.q ? <p className="cm-muted" role="status" data-testid="cm-matching">{t('matching', { q: st.q })}</p> : null}
          <div className="cm-tabs">
            <div role="tablist" aria-label={t('status_tabs')} className="cm-row" style={{ gap: 2 }}>
              {TABS.map((k, i) => (
                <button key={k} type="button" role="tab" className="cm-tab" aria-selected={st.tab === k} tabIndex={st.tab === k ? 0 : -1} ref={el => { tabRefs.current[k] = el; }}
                  onClick={() => set({ tab: k })} onKeyDown={e => tabKey(e, i)} data-testid={'cm-tab-' + k}>
                  {k === 'all' ? t('tab_all') : t('st_' + k)}<small>{counts[k] ?? 0}</small>
                </button>
              ))}
            </div>
            <span className="cm-sort">{t('sort')}</span>
          </div>
          {err ? <p className="cm-err" role="alert">{t('load_failed', { msg: err })}</p> : null}
          {!data && !err ? <p className="cm-muted" role="status">{t('loading')}</p> : null}
          {data && rows.length ? (
            <ul className="cm-list" data-testid="cm-list">
              {rows.map(r => (
                <li key={r.id}>
                  <button type="button" className="cm-post" onClick={() => api.open('F175', { id: r.id })} aria-label={t('open_post', { title: r.title })} data-testid={'cm-post-' + r.id}>
                    <span className="cm-post-t"><b>{r.title}</b><span className="cm-muted">{r.age}</span><span className="cm-avs">{r.avatars.map((a, i) => <Avatar key={i} person={{ name: a.name, initials: a.ini }} size={24} />)}</span></span>
                    <span className="cm-ex">{r.excerpt}</span>
                    <span className="cm-meta">
                      <span className="cm-row" style={{ gap: 4 }}><Icon d={REPLY_ICON} size={14} />{r.replies}</span>
                      <StatusChip status={r.status} t={t} />
                      <span className="cm-chip type">{r.type}</span>
                      {r.repro ? <span className="cm-chip pack"><Icon d={PACK_ICON} size={12} />{t('pack_chip', { x: r.repro })}</span> : null}
                      {r.card ? <span className="cm-chip card" title={t('card_tip', { card: r.card })}>{r.card}</span> : null}
                      {r.locked ? <span className="cm-chip">{t('locked')}</span> : null}
                      {r.staff ? <span className="cm-chip staff">{t('staff_replied')}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {data && !rows.length ? (
            <div className="cm-empty" data-testid="cm-empty">
              <p>{st.q || st.tab !== 'all' ? t('empty') : t('empty_ch')}</p>
              {st.q || st.tab !== 'all' ? <button type="button" className="cm-btn" onClick={clear} data-testid="cm-clear-filters">{t('clear_filters')}</button> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
