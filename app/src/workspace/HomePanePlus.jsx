import React from 'react'; // HOD-023 (board HM22): the + of the Home work pane: create new, open an F<n> screen (search), Files
import { tr, addStrings } from '../i18n/index.js';
import home from '../i18n/ws/home.js';
import { CATALOG } from './catalog.js';
import { plusRows } from './logic/homeWorkTabs.js';
import { Icon } from './icons.jsx';

addStrings(home);
export default function HomePanePlus({ app }) {
  const [open, setOpen] = React.useState(false), [q, setQ] = React.useState('');
  const wrap = React.useRef(null), btn = React.useRef(null), input = React.useRef(null);
  const ws = app.state.ws || { wins: {} };
  const openIds = new Set(Object.values(ws.wins || {}).map(w => w.id));
  const rows = plusRows(q, CATALOG, (id) => !!(app.wsFeature && app.wsFeature(id)), (id) => openIds.has(id));
  const close = (focus) => { setOpen(false); setQ(''); if (focus && btn.current) btn.current.focus(); };
  const go = (id) => { close(false); app.wsOpen(id); };
  React.useEffect(() => { if (open && input.current) input.current.focus(); }, [open]);
  React.useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) close(false); };
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="hp-plus" ref={wrap} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(true); } }} onPointerDown={e => e.stopPropagation()}>
      <button type="button" ref={btn} className="ws-tbtn" aria-haspopup="dialog" aria-expanded={open} title={tr('ws.home.od.plus')} aria-label={tr('ws.home.od.plus')} data-testid="ws-home-plus" onClick={() => (open ? close(true) : setOpen(true))}><Icon n="plus" s={13} /></button>
      {open ? (
        <div className="hp-pop" role="dialog" aria-label={tr('ws.home.od.plus')} data-testid="ws-home-plus-pop">
          <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.home.od.plus_search')} aria-label={tr('ws.home.od.plus_search')} data-testid="ws-home-plus-q" />
          {rows.create.length ? <><span className="hc-cap">{tr('ws.home.od.plus_create')}</span>
            {rows.create.map(([id, key]) => <button key={id} type="button" className="hp-row" data-testid={'ws-home-plus-' + id} onClick={() => go(id)}><i className="f202-k">{id}</i>{tr(key)}</button>)}</> : null}
          {rows.screens.length ? <><span className="hc-cap">{tr('ws.home.od.plus_screens')}</span>
            {rows.screens.map(r => <button key={r.id} type="button" className="hp-row" data-testid={'ws-home-plus-' + r.id} onClick={() => go(r.id)}><i className="f202-k">{r.id}</i>{r.name}{r.open ? <em className="hp-open">{tr('ws.home.od.plus_is_open')}</em> : null}</button>)}</> : null}
          {rows.files ? <><span className="hc-cap">{tr('ws.home.od.plus_files')}</span>
            <button type="button" className="hp-row" data-testid="ws-home-plus-F202" onClick={() => go('F202')}><i className="f202-k">F202</i>{tr('ws.home.od.plus_files_open')}</button></> : null}
          {!rows.create.length && !rows.screens.length && !rows.files ? <p className="f202-em" data-testid="ws-home-plus-none">{tr('ws.home.od.plus_none')}</p> : null}
        </div>) : null}
    </span>
  );
}
