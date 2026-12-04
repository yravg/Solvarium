// CH01 Home side menu: chats (CHS-001..004). New chat (stays on Home), Search chats, the date groups with a pinned chat on top of its group,
// the open chat highlighted, a dot on a chat Skedy works in, and the row menu Rename / Pin or Unpin / Archive or Restore / Delete. Delete waits 8 s
// with Undo before the session leaves the store. The list is agent/sessions.js (app.sessions), the one store Assist uses too;
// the rules are chat/homeChat.js chatList. SideFold is the collapsed group of Places, Add-ins and Alerts (Decision 1).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { bestEffort } from '../../util/safe.js';
import { G, hueOf } from '../../workspace/shell/glyphs.jsx';
import * as H from '../../chat/homeChat.js';
import * as R from '../../chat/runs.js';

const UNDO_MS = 8000;
const GROUP = { today: 'ws.chat.g_today', yesterday: 'ws.chat.g_yesterday', week: 'ws.chat.g_week', older: 'ws.chat.g_older', archived: 'ws.chat.g_archived' };

export function SideFold({ id, user, label, defaultOpen = false, className = 'hc-fold', children }) {
  const key = 'solvarium.home.fold.v1:' + user + ':' + id;
  const [open, setOpen] = React.useState(() => {
    try {
      const v = localStorage.getItem(key);
      if (v === '1') return true;
      if (v === '0') return false;
      return defaultOpen;
    } catch {
      return defaultOpen;
    }
  });
  const flip = () => { setOpen(o => { try { localStorage.setItem(key, o ? '0' : '1'); } catch (e) { bestEffort('no storage: the group state lasts this visit only')(e); } return !o; }); };
  return <>
    <button type="button" className={className} aria-expanded={open} aria-controls={'hc-fold-' + id} data-testid={'home-side-fold-' + id} onClick={flip}><G n="chevd" s={12} />{label}</button>
    {open ? <div id={'hc-fold-' + id} style={{ display: 'contents' }}>{children}</div> : null}
  </>;
}

function Title({ text, query }) {
  return <span>{H.matchParts(text, query).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <React.Fragment key={i}>{p.text}</React.Fragment>))}</span>;
}

// props: app (sessions, agent state, agentSessionOpen), v (agBusy, onAgSessionNew), onOpen() shows the thread on Home, onNew() shows the hub
export default function ChatList({ app, v, onOpen, onNew, modelFilter = '' }) {
  const ag = app.state.agent || {};
  const user = app.wsUser ? app.wsUser() : 'local';
  const [query, setQuery] = React.useState('');
  const [menu, setMenu] = React.useState(null), [sure, setSure] = React.useState(false), [renaming, setRenaming] = React.useState(null);
  const [pending, setPending] = React.useState(null); // { id, title } waiting for its delete (Undo)
  const [olderMore, setOlderMore] = React.useState(false);
  const [rev, setRev] = React.useState(0);
  const timer = React.useRef(null), pend = React.useRef(null);
  const runs = React.useSyncExternalStore(R.subscribe, () => R.runningSessions().join('|'), () => '');
  const list = React.useMemo(() => {
    const all = app.sessions ? app.sessions.list() : [];
    return modelFilter ? all.filter(s => (s.model || s.provider || '') === modelFilter) : all;
  }, [app.sessions, ag.sessRev, ag.sessionId, (ag.msgs || []).length, rev, modelFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const L = H.chatList(list, { query, activeId: ag.sessionId, busy: !!v.agBusy, runningIds: runs ? runs.split('|') : [], hidden: pending ? [pending.id] : [] });
  const bump = () => { setRev(r => r + 1); app.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1 } })); };
  const commit = React.useCallback(() => { // the 8 s are over (or the side menu closes): the session leaves the store
    const p = pend.current; pend.current = null; clearTimeout(timer.current);
    if (!p || !app.sessions) return;
    app.sessions.remove(p.id);
    app.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, ...(s.agent.sessionId === p.id && !s.agent.busy ? { msgs: [], sessionId: null, preset: null } : {}) } }));
    setPending(null);
  }, [app]);
  React.useEffect(() => () => commit(), [commit]);
  const open = (r) => {
    setMenu(null);
    if (r.id === ag.sessionId) { onOpen(); return; }
    if (ag.busy) { if (app.toastUndo) app.toastUndo(tr('ws.chat.busy_switch')); return; } // switching mid-reply would drop the reply into the other chat
    app.agentSessionOpen(r.id); onOpen();
  };
  const del = (r) => {
    setMenu(null); setSure(false);
    if (ag.busy && r.id === ag.sessionId) { if (app.toastUndo) app.toastUndo(tr('ws.chat.busy_switch')); return; }
    if (pend.current) commit();
    pend.current = { id: r.id, title: r.title || tr('ws.chat.untitled') }; setPending(pend.current);
    timer.current = setTimeout(commit, UNDO_MS);
  };
  const undo = () => { clearTimeout(timer.current); pend.current = null; setPending(null); };
  const patch = (r, f) => { setMenu(null); if (app.sessions) app.sessions.patch(r.id, f); bump(); };
  const rename = (r, text) => { setRenaming(null); if (text != null && app.sessions) { app.sessions.rename(r.id, text); bump(); } };
  const rowKey = (r) => (e) => {
    if (e.key === 'F2') { e.preventDefault(); setRenaming(r.id); }
    else if (e.key === 'Delete') { e.preventDefault(); del(r); }
  };
  const row = (r) => (
    <div key={r.id} className={'hc-row' + (r.active ? ' on' : '')} data-testid={'home-chat-' + r.id}
      onContextMenu={e => { e.preventDefault(); setSure(false); setMenu(r.id); }}>
      {renaming === r.id ? (
        <input className="hc-ren" autoFocus defaultValue={r.title} aria-label={tr('ws.chat.rename_label')} data-testid="home-chat-rename"
          onKeyDown={e => { if (e.key === 'Enter') rename(r, e.currentTarget.value); else if (e.key === 'Escape') { e.stopPropagation(); rename(r, null); } }}
          onBlur={e => rename(r, e.currentTarget.value)} />
      ) : (
        <button type="button" className="home-sr" aria-current={r.active ? 'true' : undefined} title={r.title || tr('ws.chat.untitled')} onClick={() => open(r)} onKeyDown={rowKey(r)}>
          <span className="hc-top">
            {r.pinned ? <span className="hc-pin" role="img" aria-label={tr('ws.chat.pinned')}><G n="pin" s={12} /></span> : null}
            <span className="hc-ttl"><Title text={r.title || tr('ws.chat.untitled')} query={L.search ? query : ''} /></span>
            {r.running ? <b className="hc-run" role="img" aria-label={tr('ws.chat.running')} title={tr('ws.chat.running')} data-testid="home-chat-running" /> : null}
          </span>
          {r.snippet && r.snippet.toLowerCase() !== (r.title || '').toLowerCase() ? <span className="hc-snip" data-testid={'home-chat-snip-' + r.id}>{r.snippet}</span> : null}
        </button>)}
      {renaming === r.id ? null : (
        <button type="button" className="hc-mo" aria-haspopup="menu" aria-expanded={menu === r.id} aria-label={tr('ws.chat.row_menu', { title: r.title || tr('ws.chat.untitled') })}
          data-testid={'home-chat-more-' + r.id} onClick={() => { setSure(false); setMenu(menu === r.id ? null : r.id); }}><G n="more" s={14} /></button>)}
      {menu === r.id ? (
        <div className="hc-menu" role="menu" data-testid="home-chat-menu" onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); return; }
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault(); const b = [...e.currentTarget.querySelectorAll('button')], i = b.indexOf(document.activeElement);
          b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus();
        }}>
          <button type="button" role="menuitem" autoFocus data-testid="home-chat-m-rename" onClick={() => { setMenu(null); setRenaming(r.id); }}>{tr('ws.chat.m_rename')}<kbd>{tr('ws.chat.kbd_rename')}</kbd></button>
          <button type="button" role="menuitem" data-testid="home-chat-m-pin" onClick={() => patch(r, { pinned: !r.pinned })}>{tr(r.pinned ? 'ws.chat.m_unpin' : 'ws.chat.m_pin')}</button>
          {r.archived
            ? <button type="button" role="menuitem" data-testid="home-chat-m-restore" onClick={() => patch(r, { archived: false })}>{tr('ws.chat.m_restore')}</button>
            : <button type="button" role="menuitem" data-testid="home-chat-m-archive" onClick={() => patch(r, { archived: true })}>{tr('ws.chat.m_archive')}</button>}
          <hr />
          <button type="button" role="menuitem" className="bd" data-testid="home-chat-m-delete" onClick={() => (sure ? del(r) : setSure(true))}>{tr(sure ? 'ws.chat.m_delete_sure' : 'ws.chat.m_delete')}<kbd>{tr('ws.chat.kbd_delete')}</kbd></button>
        </div>) : null}
    </div>
  );
  const items = L.groups.flatMap(g => g.items);
  return <>
    <button type="button" className="home-new" data-testid="home-side-new-chat" onClick={() => { if (v.onAgSessionNew) v.onAgSessionNew(); onNew(); }}><G n="plus" s={15} style={{ color: hueOf('plus') }} />{tr('ws.home.side_new_chat')}</button>
    <label className="hc-find"><G n="search" s={14} />
      <input type="search" value={query} placeholder={tr('ws.chat.side_search')} aria-label={tr('ws.chat.side_search')} data-testid="home-chat-search"
        onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); } }} />
    </label>
    <div role="group" aria-label={tr('ws.chat.side_chats')} data-testid="home-chats" style={{ display: 'contents' }}>
      {L.search ? <>
        <div className="hc-gl" role="status">{items.length === 1 ? tr('ws.chat.g_result1', { q: query.trim() }) : tr('ws.chat.g_results', { n: items.length, q: query.trim() })}</div>
        {items.length ? items.map(row) : <div className="hc-none">{tr('ws.chat.none_match')}<button type="button" className="home-link" onClick={() => { setQuery(''); if (v.onAgSessionNew) v.onAgSessionNew(); onNew(); }}>{tr('ws.home.side_new_chat')}</button></div>}
      </> : L.groups.map(g => {
        const older = g.key === 'older' ? H.olderFold(g.items, {
          expanded: olderMore || g.items.slice(H.OLDER_PREVIEW).some(r => r.active),
        }) : null;
        const rows = older ? older.items : g.items;
        return (
          <SideFold key={g.key} id={g.key} user={user} label={tr(GROUP[g.key])} defaultOpen={g.key !== 'archived'} className="hc-gl">
            {rows.map(row)}
            {older && older.more ? (
              <button type="button" className="hc-more" data-testid="home-side-older-more"
                aria-label={tr('ws.chat.g_older_more')} onClick={() => setOlderMore(true)}>…</button>
            ) : null}
          </SideFold>
        );
      })}
    </div>
    {pending ? (
      <div className="hc-toast" role="status" data-testid="home-chat-undo-toast">
        <span>{tr('ws.chat.deleted', { title: pending.title })}</span>
        <button type="button" data-testid="home-chat-undo" onClick={undo}>{tr('ws.chat.undo')}</button><i aria-hidden="true" />
      </div>) : null}
  </>;
}
