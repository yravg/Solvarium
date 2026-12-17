import React from 'react';
import { tr, addStrings } from '../i18n/index.js';
import { bestEffort, reportFailure } from '../util/safe.js';
import home from '../i18n/ws/home.json' with { type: 'json' };
import { CATALOG } from './catalog.js';
import { PLUS_CATS, fileKindOf, plusRows } from './logic/homeWorkTabs.js';
import { ACCEPT } from './logic/homeDrop.js';
import { useDesk, deskJson } from '../views/homeDesk.js';
import { Icon } from './icons.jsx';

addStrings(home);
const LIVE_VIEWS = [
  ['gantt', 'GANTT', 'ws.home.od.view_gantt_full'],
  ['data', 'TABLE', 'ws.home.od.view_data_full'],
  ['dash', 'DASH', 'ws.home.od.view_dash_full'],
  ['sim', 'SIM', 'ws.home.od.view_sim_full'],
];
const CAT_LABEL = { all: 'ws.home.od.filter_all', screens: 'ws.home.od.pane_cat_screens', schedule: 'ws.home.od.filter_schedule', excel: 'ws.home.od.filter_excel', pdf: 'ws.home.od.filter_pdf', doc: 'ws.home.od.filter_doc' };
const BADGE = { schedule: 'SCH', excel: 'XLS', pdf: 'PDF', doc: 'DOC', other: 'FILE' };
const canImport = (name) => ACCEPT.includes((/\.[a-z0-9]+$/i.exec(name) || [''])[0].toLowerCase());

export default function HomePanePlus({ app }) {
  const desk = useDesk();
  const [open, setOpen] = React.useState(false), [q, setQ] = React.useState(''), [cat, setCat] = React.useState('all'), [files, setFiles] = React.useState([]), [hasGc, setHasGc] = React.useState(false);
  const wrap = React.useRef(null), btn = React.useRef(null), input = React.useRef(null);
  const ws = app.state.ws || { wins: {} };
  const openIds = new Set(Object.values(ws.wins || {}).map(w => w.id));
  const rows = plusRows(q, CATALOG, (id) => (id === 'F182' && !hasGc ? false : !!(app.wsFeature && app.wsFeature(id))), (id) => openIds.has(id), cat, files);
  const close = (focus) => { setOpen(false); setQ(''); setCat('all'); if (focus && btn.current) btn.current.focus(); };
  const go = (id, props) => { close(false); app.wsOpen(id, props); };
  const sLow = q.trim().toLowerCase();
  const liveRows = (cat === 'all' || cat === 'screens')
    ? LIVE_VIEWS.filter(([k, tag, key]) => !sLow || k.includes(sLow) || tag.toLowerCase().includes(sLow) || tr(key).toLowerCase().includes(sLow))
    : [];
  const openFile = (f) => {
    close(false);
    if (canImport(f.name)) {
      fetch('/api/fs/read?path=' + encodeURIComponent(f.path)).then(r => (r.ok ? r.blob() : null))
        .then(b => { if (b) { app.importFile(new File([b], f.name, { lastModified: f.mtime }), { preview: true, toProject: true }); app.setState({ tab: 'home', menu: null }); } }).catch(e => reportFailure(app, tr('ws.w1.open_failed', { name: f.name, reason: e && e.message ? e.message : '' }), e));
      return;
    }
    app.wsOpen('F202');
  };
  React.useEffect(() => { if (open && input.current) input.current.focus(); }, [open]);
  React.useEffect(() => {
    if (!open) return;
    fetch('/gridcraft/gridcraft.build.json').then(r => (r.ok ? r.json() : null)).then(j => setHasGc(!!(j && typeof j === 'object'))).catch(() => setHasGc(false));
  }, [open]);
  React.useEffect(() => {
    if (!open || !desk.local) return;
    deskJson('/api/fs/grants').then(j => {
      const first = (j.grants || []).find(g => g.ok);
      if (!first) { setFiles([]); return; }
      return deskJson('/api/fs/list?path=' + encodeURIComponent(first.path)).then(l => {
        const sep = l.path.includes('\\') ? '\\' : '/';
        setFiles((l.entries || []).filter(e => !e.dir).slice(0, 24).map(e => ({ name: e.name, path: l.path + sep + e.name, mtime: e.mtime })));
      });
    }).catch(bestEffort('home +: recent files list is optional'));
  }, [open, desk.local]);
  React.useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) close(false); };
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const any = liveRows.length || rows.create.length || rows.screens.length || rows.files || rows.recentFiles.length;
  return (
    <span className="hp-plus" ref={wrap} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(true); } }} onPointerDown={e => e.stopPropagation()}>
      <button type="button" ref={btn} className="ws-tbtn" aria-haspopup="dialog" aria-expanded={open} title={tr('ws.home.od.plus')} aria-label={tr('ws.home.od.plus')} data-testid="ws-home-plus" onClick={() => (open ? close(true) : setOpen(true))}><Icon n="plus" s={13} /></button>
      {open ? (
        <div className="hp-pop" role="dialog" aria-label={tr('ws.home.od.plus')} data-testid="ws-home-plus-pop">
          <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.home.od.plus_search')} aria-label={tr('ws.home.od.plus_search')} data-testid="ws-home-plus-q" />
          <div className="hp-cats" role="group" aria-label={tr('ws.home.od.files_filter')}>
            {PLUS_CATS.map(c => <button key={c} type="button" aria-pressed={cat === c} data-testid={'ws-home-plus-cat-' + c} onClick={() => setCat(c)}>{tr(CAT_LABEL[c])}</button>)}
          </div>
          {liveRows.length ? <><span className="hc-cap">{tr('ws.home.od.plus_views')}</span>
            {liveRows.map(([k, tag, key]) => <button key={k} type="button" className="hp-row" data-testid={'ws-home-plus-view-' + k} onClick={() => go('F203', { view: k })}><i className="f202-k">{tag}</i>{tr(key)}</button>)}</> : null}
          {rows.create.length ? <><span className="hc-cap">{tr('ws.home.od.plus_create')}</span>
            {rows.create.map(([id, key]) => <button key={id} type="button" className="hp-row" data-testid={'ws-home-plus-' + id} onClick={() => go(id)}><i className="f202-k">{id}</i>{tr(key)}</button>)}</> : null}
          {rows.screens.length ? <><span className="hc-cap">{tr('ws.home.od.plus_screens')}</span>
            {rows.screens.map(r => <button key={r.id} type="button" className="hp-row" data-testid={'ws-home-plus-' + r.id} onClick={() => go(r.id)}><i className="f202-k">{r.id}</i>{r.name}{r.open ? <em className="hp-open">{tr('ws.home.od.plus_is_open')}</em> : null}</button>)}</> : null}
          {rows.files ? <><span className="hc-cap">{tr('ws.home.od.plus_files')}</span>
            <button type="button" className="hp-row" data-testid="ws-home-plus-F202" onClick={() => go('F202')}><i className="f202-k">F202</i>{tr('ws.home.od.plus_files_open')}</button></> : null}
          {rows.recentFiles.length ? <><span className="hc-cap">{tr('ws.home.od.plus_recent_files')}</span>
            {rows.recentFiles.map(f => <button key={f.path} type="button" className="hp-row" title={f.path} data-testid="ws-home-plus-file" onClick={() => openFile(f)}><i className="f202-k">{BADGE[fileKindOf(f.name)]}</i><span className="hp-fn">{f.name}</span></button>)}</> : null}
          {!any ? <p className="f202-em" data-testid="ws-home-plus-none">{tr('ws.home.od.plus_none')}</p> : null}
        </div>) : null}
    </span>
  );
}
