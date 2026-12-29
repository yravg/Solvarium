// F174 Community: the channel page (board Community). Channel sidebar in four groups with unread counts, the channel header with Follow and
// New post, search (Enter applies), status tabs with counts, the post rows (age, avatars, excerpt, replies, status, type, repro pack and board
// card chips, "Solvarium team replied") and the empty state. The channel, tab and search stay in the link (state/viewUrl.js cm=...).
import React from 'react';
import { useT, useCommunity, errText, Icon, Avatar, StatusChip, ModeBanner, useCmLook, lookProps, LookPicker } from './CommunityKit.tsx';
import { TI } from '../shell/treeIcons.jsx';
import { GROUPS, BELL, REPLY_ICON, PACK_ICON, TABS, ck, CHANNEL_TI, hueOf, THUMB_ICON, EYE_ICON } from '../../community/channels.js';
import { faceOf } from '../../community/reactions.js';
import { decodeState, encodeState, rowOf } from '../../community/model.js';
import { useWsStrings } from '../strings.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

export default function F174Window({ api, props }: WinWindowProps) {
  const [cmLook] = useCmLook();
  useWsStrings(); // as a page (Community tab) no window host has loaded the feature-window strings yet
  const t = useT(api);
  const { client, mode, me, rev } = useCommunity();
  const [st, setSt] = React.useState(() => decodeState((props && props.cm) || (api.app && api.app._viewCm) || ''));
  const [qDraft, setQDraft] = React.useState(st.q);
  const [data, setData] = React.useState<any>(null), [chans, setChans] = React.useState<any[]>([]), [err, setErr] = React.useState<any>(null);
  const [allPosts, setAllPosts] = React.useState<any[]>([]);
  const [chFilter, setChFilter] = React.useState('');
  const [collapsed, setCollapsed] = React.useState({});
  const tabRefs = React.useRef({});
  const navRefs = React.useRef({});

  // a link or Ask opened this window again with another state
  React.useEffect(() => { if (props && props.cm) { const s = decodeState(props.cm); setSt(s); setQDraft(s.q); } }, [props && props.cm]);
  // a link that names a post opens it beside the list
  React.useEffect(() => { if (st.post) api.open('F175', { id: st.post }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (api.app && api.app.viewCommunity) api.app.viewCommunity(encodeState(({ ...st, post: null } as any))); }, [st.ch, st.tab, st.q]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    let live = true;
    setErr(null);
    client.list(st).then((d: any) => { if (live) setData(d); }, (e: any) => { if (live) setErr(errText(e, t)); });
    client.channels().then((c: any) => { if (live) setChans(c); }, () => {});
    client.all().then((ps: any) => { if (live) setAllPosts(ps || []); }, () => {});
    return () => { live = false; };
  }, [client, st.ch, st.tab, st.q, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const chInfo = (id: any) => chans.find((c: any) => c.id === id) || {};
  const set = (patch: any) => setSt((s: any) => ({ ...s, ...patch }));
  const pick = (ch: any) => { set({ ch, tab: 'all' }); };
  const clear = () => { setQDraft(''); set({ q: '', tab: 'all' }); };
  const following = !!chInfo(st.ch).following;
  const follow = () => client.follow('channel:' + st.ch, !following).catch((e: any) => api.toast(errText(e, t)));
  const toggleGroup = (gid: any) => setCollapsed((prev: any) => ({ ...prev, [gid]: !prev[gid] }));

  const chPostCount = React.useCallback((id: any) => {
    if (id === 'all') return allPosts.length;
    return allPosts.filter((p: any) => p.channel === id).length;
  }, [allPosts]);

  const tabKey = (e: any, i?: any) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = TABS[(i + d + TABS.length) % TABS.length];
    set({ tab: next });
    const el = (tabRefs as any).current[next]; if (el) el.focus();
  };

  const counts = (data && data.counts) || {};
  const rows = data ? data.posts.map((p: any) => rowOf(p, { t: api.t })) : [];

  const filterMatches = (id: any) => {
    if (!chFilter) return true;
    const name = t('ch_' + ck(id)).toLowerCase();
    const desc = t('chd_' + ck(id)).toLowerCase();
    return name.includes(chFilter.toLowerCase()) || desc.includes(chFilter.toLowerCase());
  };

  return (
    <div className="cm" {...lookProps(cmLook)} data-testid="cm-page">
      <div className="cm-page">
        <nav className="cm-side" aria-label={t('channels_nav')} data-testid="cm-side">
          <div className="cm-side-filter">
            <span className="cm-side-filter-icon">
              <Icon d="M21 21l-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z" size={14} color="#94A3B8" />
            </span>
            <input
              type="text"
              className="cm-side-search"
              placeholder={t('search_channels')}
              value={chFilter}
              onChange={(e: any) => setChFilter(e.target.value)}
              aria-label={t('search_channels')}
            />
            {chFilter ? (
              <button type="button" className="cm-side-clear" onClick={() => setChFilter('')} aria-label={t('clear_filter')}>×</button>
            ) : null}
          </div>
          {GROUPS.map((g: any) => {
            const visibleItems = g.items.filter(filterMatches);
            if (!visibleItems.length) return null;
            const isCol = !!(collapsed as any)[g.id];
            return (
              <div key={g.id} className="cm-grp">
                <button
                  type="button"
                  className="cm-grp-head"
                  onClick={() => toggleGroup(g.id)}
                  aria-expanded={!isCol}
                  title={isCol ? t('grp_expand') : t('grp_collapse')}
                >
                  <span className="cm-grp-title">{t('grp_' + g.id)}</span>
                  {g.badge ? <span className="cm-badge">{t('badge_' + g.badge)}</span> : null}
                  <svg
                    className={"cm-grp-arrow" + (isCol ? " collapsed" : "")}
                    viewBox="0 0 24 24"
                    width="12"
                    height="12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {!isCol ? (
                  <ul>
                    {visibleItems.map((id: any) => {
                      const n = chInfo(id).unread || 0;
                      const count = chPostCount(id);
                      const isCurrent = st.ch === id;
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            className="cm-nav"
                            aria-current={isCurrent ? 'page' : undefined}
                            onClick={() => pick(id)}
                            data-testid={'cm-ch-' + id}
                            title={t('chd_' + ck(id))}
                            ref={(el: any) => { (navRefs as any).current[id] = el; }}
                          >
                            <span className="cm-nav-icon"><TI n={(CHANNEL_TI as any)[id]} s={18} /></span>
                            <span className="cm-navt">{t('ch_' + ck(id))}</span>
                            {n ? (
                              <span className="cm-unread" aria-label={t('unread', { n })}>{n}</span>
                            ) : count > 0 ? (
                              <span className="cm-count" aria-label={`${count} posts`}>{count}</span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </nav>
        <div className="cm-main">
          <header className="cm-head cm-hero" style={{ '--hue': hueOf(st.ch) }}>
            <span className="cm-tile">
              <TI n={(CHANNEL_TI as any)[st.ch as any]} s={30} />
            </span>
            <div className="cm-headt">
              <h1 data-testid="cm-title">{t('ch_' + ck(st.ch))}</h1>
              <p className="cm-muted">{t('chd_' + ck(st.ch))}</p>
              <span className="cm-stats" data-testid="cm-stats">
                <span><b>{counts.all ?? 0}</b> {t('hero_posts')}</span>
                <span><b>{(counts.under_review || 0) + (counts.planned || 0) + (counts.in_progress || 0)}</b> {t('hero_open')}</span>
                <span><b>{(counts.completed || 0) + (counts.ready_to_test || 0)}</b> {t('hero_done')}</span>
              </span>
            </div>
            <div className="cm-row">
              {me && me.admin ? <button type="button" className="cm-btn" onClick={() => api.open('F177')} data-testid="cm-mod">{t('moderation')}</button> : null}
              {st.ch !== 'all' ? (
                <button type="button" className="cm-btn" aria-pressed={following} aria-label={following ? t('unfollow_aria') : t('follow_aria')} onClick={follow} data-testid="cm-follow">
                  <Icon d={BELL} />{following ? t('following') : t('follow')}
                </button>
              ) : null}
              <LookPicker t={t} />
              <button type="button" className="cm-btn primary" onClick={() => api.open('F176', { channel: st.ch === 'all' ? null : st.ch })} data-testid="cm-new">{t('new_post')}</button>
            </div>
          </header>
          <ModeBanner mode={mode} t={t} />
          <div className="cm-search">
            <label className="cm-vh" htmlFor="cm-q">{t('search_label')}</label>
            <input id="cm-q" type="search" value={qDraft} placeholder={t('search_ph', { name: t('ch_' + ck(st.ch)) })} onChange={(e: any) => setQDraft(e.target.value)}
              onKeyDown={(e: any) => { if (e.key === 'Enter') set({ q: qDraft.trim() }); }} data-testid="cm-q" />
            <button type="button" className="cm-btn" onClick={clear} disabled={!st.q && !qDraft} data-testid="cm-clear">{t('clear')}</button>
          </div>
          {st.q ? <p className="cm-muted" role="status" data-testid="cm-matching">{t('matching', { q: st.q })}</p> : null}
          <div className="cm-tabs">
            <div role="tablist" aria-label={t('status_tabs')} className="cm-row" style={{ gap: 2 }}>
              {TABS.map((k: any, i?: any) => (
                <button key={k} type="button" role="tab" className={'cm-tab' + (k === 'all' ? '' : ' cm-st-' + k)} aria-selected={st.tab === k} tabIndex={st.tab === k ? 0 : -1} ref={(el: any) => { (tabRefs as any).current[k] = el; }}
                  onClick={() => set({ tab: k })} onKeyDown={(e: any) => tabKey(e, i)} data-testid={'cm-tab-' + k}>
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
              {rows.map((r: any) => {
                const postItem = data?.posts?.find((p: any) => p.id === r.id);
                const itemCh = postItem?.channel || st.ch;
                return (
                  <li key={r.id}>
                    <button type="button" className="cm-post" style={{ '--hue': hueOf(itemCh) }} onClick={() => api.open('F175', { id: r.id })} aria-label={t('open_post', { title: r.title })} data-testid={'cm-post-' + r.id}>
                      <span className="cm-post-t">
                        <span className="cm-post-icon" title={t('ch_' + ck(itemCh))}>
                          <TI n={(CHANNEL_TI as any)[itemCh]} s={16} />
                        </span>
                        <b>{r.title}</b>
                        <span className="cm-muted">{r.age}</span>
                        <span className="cm-avs">{r.avatars.map((a: any, i?: any) => <Avatar key={i} person={{ name: a.name, initials: a.ini }} size={24} />)}</span>
                      </span>
                      <span className="cm-ex">{r.excerpt}</span>
                      <span className="cm-meta">
                        <span className="cm-pill reply"><Icon d={REPLY_ICON} size={13} />{r.replies}</span>
                        {r.same ? <span className="cm-pill react" title={t('react_tip')}><Icon d={THUMB_ICON} size={13} />{r.same}</span> : null}
                        {Object.keys(r.emoji).map((k: any) => <span key={k} className="cm-pill emo" title={t('react_n', { name: t('emo_' + k), n: r.emoji[k] })}><span aria-hidden="true">{faceOf(k)}</span>{r.emoji[k]}</span>)}
                        {r.views ? <span className="cm-pill" title={t('views_tip')}><Icon d={EYE_ICON} size={13} />{r.views}</span> : null}
                        <span className="cm-chip chan" title={t('ch_' + ck(itemCh))}>{t('ch_' + ck(itemCh))}</span>
                        <StatusChip status={r.status} t={t} />
                        <span className="cm-chip type">{r.type}</span>
                        {r.repro ? <span className="cm-chip pack"><Icon d={PACK_ICON} size={12} />{t('pack_chip', { x: r.repro })}</span> : null}
                        {r.card ? <span className="cm-chip card" title={t('card_tip', { card: r.card })}>{r.card}</span> : null}
                        {r.locked ? <span className="cm-chip">{t('locked')}</span> : null}
                        {r.staff ? <span className="cm-chip staff">{t('staff_replied')}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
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
