// Favourites of the left panel (owner design, canvas 2026-11-01): coloured icons under the Navigator tab, a name card on hover, a click expands the feature in the left
// panel (the left dock), the star under Navigator opens the templates, the names list is optional. Logic: logic/favs.js. The window always stays: Ctrl+click opens it floating.
import React from 'react';
import { createPortal } from 'react-dom';
import css from './favs.css?inline';
import { injectCss } from '../windows/injectCss.ts';
import { tr, trSoft } from '../../i18n/index.ts';
import { G } from './glyphs.jsx';
import { TI, ICON_NAMES } from './treeIcons.tsx';
import * as F from '../logic/favs.ts';
import { formatToolbarTip, p6EquivalentFor } from '../../onboarding/p6Tooltips.ts';
import { getPanels } from '../logic/panels.js';
import { TABS } from '../../state/viewUrl.ts';

injectCss('w2favs', css);
const STAR = 'M8 1.500l2 4.300 4.700.6-3.500 3.200.9 4.700L8 12l-4.100 2.300.9-4.700L1.300 6.400 6 5.800z';
const Star = ({ on, s = 14 }) => <svg width={s} height={s} viewBox="0 0 16 16" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><path d={STAR} /></svg>;
const slug = (k) => k.replace(/[^a-z0-9]+/gi, '-');
const tabKeysOf = () => TABS;

function itemName(app, k) {
  const r = F.resolveItem(k);
  if (!r) return k;
  if (r.lk) { const key = 'ws.tree.l_' + r.lk, v = tr(key); if (v !== key) return v; }
  if (r.type === 'tab') { return trSoft('ws.tree.l_' + r.key, 'ws.hdr.h_' + r.key).split(' (')[0]; }
  return app.wsFeatureName(r.id);
}
const canUse = (app, r) => !!r && (r.type === 'tab' || !!(app.wsFeature && app.wsFeature(r.id)));
function FavIcon({ r, s }) {
  return <TI n={r.icon && ICON_NAMES.includes(r.icon) ? r.icon : 'table'} s={s} />;
}
// the left dock holds the window of this launcher: { key, active }
function dockedKey(app, r) {
  const ws = app.state.ws || { wins: {}, groups: [] }, g = (ws.groups || []).find(x => x.mode === 'dock' && x.zone === 'left');
  if (!g) return null;
  const key = g.keys.find(k => ws.wins[k] && ws.wins[k].id === r.id);
  return key ? { key, active: g.active === key } : null;
}
const leftDockKeys = (app) => { const ws = app.state.ws || { groups: [] }, g = (ws.groups || []).find(x => x.mode === 'dock' && x.zone === 'left'); return g ? g.keys : []; };
let navAside = false; // the Navigator was open when a favourite took the left panel
export function runItem(app, k, e) {
  const r = F.resolveItem(k);
  if (!canUse(app, r)) return;
  if (r.type === 'tab') { app.setState({ tab: r.key, menu: null }); return; }
  if (e && (e.ctrlKey || e.metaKey)) { app.wsOpen(r.id, r.props); return; }
  const d = dockedKey(app, r), P = getPanels();
  if (d && d.active) {
    app.wsClose(d.key);
    if (navAside && !leftDockKeys(app).filter(k => k !== d.key).length) { navAside = false; P.patch('nav', { open: true }); }
    return;
  }
  if (P.get('nav').open) { navAside = true; P.patch('nav', { open: false }); } // one left panel: the Navigator steps aside so the main page keeps its room
  app.wsOpen(r.id, r.props, 'dock-left');
}

// The icon column under the Navigator tab, with the hover card.
export function FavIcons({ app }) {
  const s = F.useFavs(), keys = tabKeysOf(app), items = F.itemsOf(s, F.validLeft(s), keys).filter(k => canUse(app, F.resolveItem(k)));
  const [card, setCard] = React.useState(null), [pick, setPick] = React.useState(false), star = React.useRef(null);
  const show = (e, k) => { const r = e.currentTarget.getBoundingClientRect(); setCard({ k, x: r.right + 6, y: r.top + r.height / 2 }); };
  const hide = () => setCard(null);
  return (
    <>
      <button type="button" ref={star} className="ws-favtpl" data-testid="ws-fav-tpl" aria-haspopup="menu" aria-expanded={pick ? 'true' : 'false'} aria-label={tr('ws.fav.tpl_btn', { name: tplName(s, F.validLeft(s)) })} title={tr('ws.fav.tpl_btn', { name: tplName(s, F.validLeft(s)) })} onClick={() => setPick(p => !p)}><Star on /></button>
      <span className="sep" />
      <div className="ws-favs" data-testid="ws-favs" role="list" aria-label={tr('ws.fav.title')} onScroll={hide}>
        {items.map(k => {
          // the rail seat owns the qualifier: the tile announces its word plus "(favorites)" so it never shares a name with the toolbar or inspector control of the same word
          const r = F.resolveItem(k), name = itemName(app, k) + ' ' + tr('ws.fav.q_favorites'), tip = formatToolbarTip(k, name), on = r.type === 'tab' ? app.state.tab === r.key : !!dockedKey(app, r);
          return (
            <div role="listitem" key={k}>
              <button type="button" className={'ws-fav' + (on ? ' on' : '')} data-testid={'ws-fav-' + slug(k)} title={tip} aria-label={tip} aria-pressed={on ? 'true' : 'false'} onClick={(e) => { hide(); runItem(app, k, e); }}
                onPointerEnter={(e) => show(e, k)} onPointerLeave={hide} onFocus={(e) => show(e, k)} onBlur={hide}><FavIcon r={r} s={18} /></button>
            </div>
          );
        })}
      </div>
      {card ? createPortal(<div className="ws-favcard" role="tooltip" data-testid="ws-fav-card" style={{ left: card.x, top: card.y }}><b>{itemName(app, card.k)}</b><span>{p6EquivalentFor(card.k) || tr(F.resolveItem(card.k).type === 'tab' ? 'ws.fav.card_tab' : 'ws.fav.card_win')}</span></div>, document.body) : null}
      {pick ? <FavPicker app={app} anchor={star.current} onClose={() => setPick(false)} /> : null}
    </>
  );
}

const tplName = (s, id) => { const m = s.mine.find(t => t.id === id); if (m) return m.name; const e = s.edits[id]; return (e && e.name) || tr('ws.fav.t_' + id); };
const pickTpl = (id, app) => { const prev = F.readFavs().left; F.patchFavs({ left: id }); notify({ kind: 'done', id, prev }); };

// Template picker: searchable, by use, Customise and the names list at its foot.
function FavPicker({ app, anchor, onClose }) {
  const s = F.useFavs(), [q, setQ] = React.useState(''), box = React.useRef(null), keys = tabKeysOf(app), cur = F.validLeft(s);
  React.useEffect(() => {
    const out = (e) => { if (box.current && !box.current.contains(e.target) && !(anchor && anchor.contains(e.target))) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', out); window.addEventListener('keydown', esc, true);
    if (box.current) { const i = box.current.querySelector('input'); if (i) i.focus(); }
    return () => { window.removeEventListener('pointerdown', out); window.removeEventListener('keydown', esc, true); };
  }, []);
  const r = anchor ? anchor.getBoundingClientRect() : { right: 40, top: 200 }, match = (n, u) => !q.trim() || (n + ' ' + u).toLowerCase().includes(q.trim().toLowerCase());
  const uses = [...new Set(F.LEFT_TEMPLATES.map(t => t.use))];
  const row = (id) => (
    <button type="button" key={id} role="menuitem" className="ws-favtp" aria-current={id === cur ? 'true' : undefined} data-testid={'ws-fav-pick-' + id} onClick={() => { pickTpl(id, app); onClose(); }}>
      <span className="n">{tplName(s, id)}</span>{id === 'spider' ? <span className="d">{tr('ws.fav.default')}</span> : null}<span className="c">{F.itemsOf(s, id, keys).length}</span>
    </button>
  );
  const mine = s.mine.filter(t => match(t.name, tr('ws.fav.u_mine')));
  return createPortal(
    <div className="ws-favpick" ref={box} role="menu" aria-label={tr('ws.fav.templates')} data-testid="ws-fav-picker" style={{ left: r.right + 6, top: Math.max(8, Math.min(r.top, window.innerHeight - 568)) }}>
      <div className="hd"><b>{tr('ws.fav.templates')}</b><span>{F.LEFT_TEMPLATES.length + s.mine.length}</span></div>
      <div className="sr"><input aria-label={tr('ws.fav.search')} placeholder={tr('ws.fav.search')} data-testid="ws-fav-search" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="ls">
        {mine.length ? <div className="gp"><div className="u">{tr('ws.fav.u_mine')}</div>{mine.map(t => row(t.id))}</div> : null}
        {uses.map(u => { const ts = F.LEFT_TEMPLATES.filter(t => t.use === u && match(tplName(s, t.id), tr('ws.fav.u_' + u))); return ts.length ? <div className="gp" key={u}><div className="u">{tr('ws.fav.u_' + u)}</div>{ts.map(t => row(t.id))}</div> : null; })}
      </div>
      <button type="button" className="lk" data-testid="ws-fav-customise" onClick={() => { F.patchFavs({ names: true }); app._wsFavEdit = true; onClose(); }}>{tr('ws.fav.customise', { name: tplName(s, cur) })}</button>
      <button type="button" className="lk" data-testid="ws-fav-names" onClick={() => { F.patchFavs(st => ({ names: !st.names })); onClose(); }}>{tr(s.names ? 'ws.fav.names_hide' : 'ws.fav.names_show')}</button>
    </div>,
    document.body,
  );
}

// The optional big list, with Customise.
export function FavPane({ app }) {
  const s = F.useFavs(), keys = tabKeysOf(app), [edit, setEdit] = React.useState(false), cur = F.validLeft(s);
  React.useEffect(() => { if (app._wsFavEdit) { app._wsFavEdit = false; setEdit(true); } });
  if (!s.names) return null;
  const items = F.itemsOf(s, cur, keys), name = tplName(s, cur), put = (fn) => F.patchFavs(st => fn(st));
  return (
    <aside className="ws-favpane" data-testid="ws-fav-pane" aria-label={tr('ws.fav.title')}>
      <div className="ph">
        {edit ? <input data-testid="ws-fav-name" aria-label={tr('ws.fav.name')} value={name} onChange={e => put(st => F.renameTpl(st, e.target.value))} /> : <b>{name}</b>}
        {edit ? <button type="button" className="ib" data-testid="ws-fav-done" aria-label={tr('ws.fav.done')} title={tr('ws.fav.done')} onClick={() => setEdit(false)}><G n="check" s={14} /></button> : <button type="button" className="ib" data-testid="ws-fav-edit" aria-label={tr('ws.fav.edit')} title={tr('ws.fav.edit')} onClick={() => setEdit(true)}><G n="sliders" s={14} /></button>}
        <button type="button" className="ib" data-testid="ws-fav-pane-close" aria-label={tr('ws.fav.icons_only')} title={tr('ws.fav.icons_only')} onClick={() => { setEdit(false); F.patchFavs({ names: false }); }}><G n="chevl" s={14} /></button>
      </div>
      <div className="pl">
        {items.filter(k => canUse(app, F.resolveItem(k))).map(k => {
          const r = F.resolveItem(k), n = itemName(app, k);
          return (
            <div className="li" key={k}>
              <button type="button" className="go" data-testid={'ws-favrow-' + slug(k)} onClick={(e) => runItem(app, k, e)}><FavIcon r={r} s={20} /><span>{n}</span></button>
              {edit ? <><button type="button" className="mv" aria-label={tr('ws.fav.up', { name: n })} title={tr('ws.fav.up', { name: n })} onClick={() => put(st => F.moveItem(st, k, -1, keys))}><G n="chevu" s={12} /></button><button type="button" className="mv" aria-label={tr('ws.fav.down', { name: n })} title={tr('ws.fav.down', { name: n })} onClick={() => put(st => F.moveItem(st, k, 1, keys))}><G n="chevd" s={12} /></button></> : null}
              <button type="button" className="mv rm" data-testid={'ws-favrm-' + slug(k)} aria-label={tr('ws.fav.remove', { name: n })} title={tr('ws.fav.remove', { name: n })} onClick={() => put(st => F.toggleItem(st, k, keys))}><Star on s={12} /></button>
            </div>
          );
        })}
      </div>
      {edit ? (
        <div className="pf">
          <button type="button" className="btn sm" data-testid="ws-fav-reset" onClick={() => put(F.resetTpl)}>{tr('ws.fav.reset')}</button>
          <button type="button" className="btn sm" data-testid="ws-fav-saveas" onClick={() => put(st => F.saveAsNew(st, tr('ws.fav.copy_of', { name }), keys))}>{tr('ws.fav.save_as')}</button>
          {s.mine.some(t => t.id === cur) ? <button type="button" className="btn sm" data-testid="ws-fav-delete" onClick={() => put(st => F.deleteMine(st, cur))}>{tr('ws.fav.delete')}</button> : null}
          <p>{tr('ws.fav.edit_hint')}</p>
        </div>
      ) : null}
    </aside>
  );
}

// The star: feature lists, window title bars, the tab row. item: an item key of logic/favs.js.
export function FavStar({ app, item, name, className = 'ws-favstar', testid }) {
  const s = F.useFavs(), keys = tabKeysOf(app), on = F.has(s, item, keys), tip = tr(on ? 'ws.fav.star_off' : 'ws.fav.star_on', { name });
  return <button type="button" className={className + (on ? ' on' : '')} data-testid={testid} aria-pressed={on ? 'true' : 'false'} aria-label={tip} title={tip} onClick={(e) => { e.stopPropagation(); F.patchFavs(st => F.toggleItem(st, item, keys)); }}><Star on={on} s={13} /></button>;
}
export function FavTabStar({ app }) {
  const tab = app.state.tab;
  return tab ? <FavStar app={app} item={'tab:' + tab} name={itemName(app, 'tab:' + tab)} testid="ws-fav-star-tab" className="ws-favstar tabrow" /> : null;
}

// The suggestion card the left panel shows bottom right (favs.css .ws-favtoast), reused by the layout recommendation
// (P6BP-233) with its own test ids and buttons. `primary` / `secondary` are { id, label, onClick }; an Undo notice uses secondary.
export function SugCard({ id, title, text, note, primary, secondary, dismissId, dismissLabel, onDismiss, onTimeout, bar = false, className = '' }) {
  const b = secondary || primary;
  const noteStr = note ? (/[.!?]$/.test(String(note).trim()) ? String(note).trim() : String(note).trim() + '.') : '';
  return (
    <div className={'ws-favtoast' + (className ? ' ' + className : '')} role="status" aria-live="polite" data-testid={id}>
      <div className="bd">
        <div className="tx"><b>{title}:{' '}</b><span>{text}.{' '}</span></div>
        {b ? <button type="button" className={'btn sm' + (secondary ? '' : ' primary')} data-testid={b.id} onClick={b.onClick}>{b.label}</button> : null}
        <button type="button" className="ib" aria-label={dismissLabel} title={dismissLabel} data-testid={dismissId} onClick={onDismiss}><G n="x" s={12} /></button>
      </div>
      {noteStr ? <p>{' '}{noteStr}</p> : null}
      {bar ? <i className="bar" onAnimationEnd={onTimeout || onDismiss} /> : null}
    </div>
  );
}

// The one bottom-right column every suggestion card is portalled into, so two cards stack with a gap instead of covering each other.
export function toastHost() {
  let el = document.getElementById('ws-toaststack');
  if (!el) { el = document.createElement('div'); el.id = 'ws-toaststack'; el.className = 'ws-toaststack'; document.body.appendChild(el); }
  return el;
}

// Bottom right: "Suggested left panel" with a 5 second bar, paused on hover; no click changes nothing. After a pick: the Undo notice.
const listeners = new Set();
let activeFavToastOwner = 0;
let nextFavToastId = 1;
function notify(t) { listeners.forEach(f => f(t)); }
export function FavToast({ app }) {
  const ownerId = React.useRef(0);
  if (!ownerId.current) ownerId.current = nextFavToastId++;
  const [isOwner, setIsOwner] = React.useState(false);
  React.useEffect(() => {
    if (!activeFavToastOwner) {
      activeFavToastOwner = ownerId.current;
      setIsOwner(true);
    }
    return () => {
      if (activeFavToastOwner === ownerId.current) activeFavToastOwner = 0;
    };
  }, []);
  const [t, setT] = React.useState(null), [seq, setSeq] = React.useState(0), s = F.useFavs(), keys = tabKeysOf(app);
  React.useEffect(() => { const f = (x) => { setT(x); setSeq(n => n + 1); }; listeners.add(f); return () => listeners.delete(f); }, []);
  const tab = app.state.tab, ws = app.state.ws || { wins: {}, groups: [] };
  const wins = Object.keys(ws.wins || {}).filter(k => { const g = (ws.groups || []).find(x => x.keys.includes(k)); return g && g.mode === 'float'; }).sort().join(' ');
  const last = React.useRef({ tab, wins });
  React.useEffect(() => {
    if (!isOwner) return;
    const was = last.current;
    last.current = { tab, wins };
    if (tab !== was.tab) { const id = F.suggestFor(F.readFavs(), { tab }, keys); if (id) notify({ kind: 'sug', id, why: tr('ws.tab.' + tab) }); else setT(x => (x && x.kind === 'sug' ? null : x)); return; } // a suggestion made for another screen goes; UX-006: the "for ..." slot names the screen with its canonical label (ws.tab.*), never a raw tree/header tagline
    const added = wins.split(' ').filter(k => k && !was.wins.split(' ').includes(k)).pop();
    if (added) { const fid = ws.wins[added].id, id = F.suggestFor(F.readFavs(), { feature: fid }, keys); if (id) notify({ kind: 'sug', id, why: app.wsFeatureName(fid) }); }
  }, [tab, wins, isOwner]);
  if (!t || !isOwner) return null;
  const close = () => setT(null);
  const sug = t.kind === 'sug';
  return createPortal(
    <SugCard key={seq} id="ws-fav-toast"
      title={tr(sug ? 'ws.fav.sug_title' : 'ws.fav.done_title')}
      text={sug ? tr('ws.fav.sug_for', { name: tplName(s, t.id), why: t.why }) : tplName(s, t.id)}
      note={sug ? tr('ws.fav.sug_note') : ''}
      primary={sug ? { id: 'ws-fav-use', label: tr('ws.fav.use'), onClick: () => { pickTpl(t.id, app); } } : null}
      secondary={sug ? null : { id: 'ws-fav-undo', label: tr('ws.fav.undo'), onClick: () => { F.patchFavs({ left: t.prev }); close(); } }}
      dismissId="ws-fav-dismiss" dismissLabel={tr('ws.fav.dismiss')} onDismiss={close} bar />,
    toastHost(),
  );
}
