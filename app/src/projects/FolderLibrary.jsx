// Project folders on the uiux Files screen, template A1: every file under the configured folders, read in place, grouped by the origin of the import file.
// Tabs, folder tiles and table follow vendor/yravg-a1/screens/files.tsx, the breadcrumb follows folder.tsx. Folders open in place, so a deep path reads in full.
// A level with subfolders lists its newest files under the tiles, so a project opens without a click through its folder. All files drops the tiles and names the folder of each row.
// Without the dev server's /api/library (static or single-file build) the shelf offers "Pick a folder": showDirectoryPicker() where the browser has it, <input webkitdirectory> elsewhere.
import React, { useRef, useState } from 'react';
import { useCss } from '../../vendor/yravg-a1/_shared';
import { Icon, Menu, Tabs, k, tint, useShellCss } from '../../vendor/yravg-a1/screens/app-shell';
import { FOLDER_CSS } from '../../vendor/yravg-a1/screens/folder';
import { FILES_CSS } from '../../vendor/yravg-a1/screens/files';
import { Btn, Tagged, attrs, stop } from './a1.jsx';
import './projects-home.css';
import { pickPath, addFolder } from './StorageBar.jsx';
import { fmtDate } from './store.js';
import { LIB_CATS, OPENABLE, fmtSize, useFolderLibrary } from './ProjectsTab.jsx';
import { TOP, pickedLibrary, entriesFromInput, entriesFromHandle } from './libraryCats.js';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.js';
import { openFeature } from '../workspace/open.js';

const WHY_NOT = { xlsb: 'ws.pj.lib_why_xlsb', xls: 'ws.pj.lib_why_xls' };
const LIB_CAP = 500, RECENT = 15;
const dateOf = (ms) => fmtDate(new Date(ms).toISOString().slice(0, 10));
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const COMPARE = { name: (a, b) => byName(a.name, b.name), size: (a, b) => b.size - a.size, recent: (a, b) => b.mtime - a.mtime };

// The folders of a file, top first. With several roots shapeLibrary labels a folder 'root / sub/dir'.
const segments = (f) => f.dir.replace(TOP, '').split(/\s*\/\s*/).filter(Boolean);

const extOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

// The subfolders directly under `trail` with their whole file count and latest change, the files directly in it, and every file below it.
function folderLevel(files, trail) {
  const dirs = new Map(), here = [], under = [];
  for (const f of files) {
    const s = segments(f);
    if (!trail.every((t, i) => s[i] === t)) continue;
    under.push(f);
    if (s.length === trail.length) { here.push(f); continue; }
    const d = dirs.get(s[trail.length]) || { name: s[trail.length], n: 0, mtime: 0 };
    d.n++; d.mtime = Math.max(d.mtime, f.mtime);
    dirs.set(d.name, d);
  }
  return { dirs: [...dirs.values()].sort((a, b) => byName(a.name, b.name)), here, under };
}

// Pick a folder in the browser. The directory handle is not kept, so a reload asks again.
function PickFolder({ onPicked, again }) {
  const ref = useRef(null);
  const pick = async () => {
    if (typeof window !== 'undefined' && window.showDirectoryPicker) {
      try { const h = await window.showDirectoryPicker(); onPicked(pickedLibrary(h.name, await entriesFromHandle(h))); } catch (e) { bestEffort('folder picker cancelled')(e); }
    } else if (ref.current) ref.current.click();
  };
  const onInput = (e) => { const { dir, entries } = entriesFromInput(e.target.files || []); if (entries.length) onPicked(pickedLibrary(dir, entries)); e.target.value = ''; };
  return (
    <>
      <Btn onClick={pick} data-testid="lib-pick">{tr(again ? 'projects.pick_folder_again' : 'projects.pick_folder')}</Btn>
      <input ref={ref} type="file" webkitdirectory="" directory="" multiple hidden onChange={onInput} data-testid="lib-pick-input" />
    </>
  );
}

// inWindow: already the F181 window, so no Pop out button.
export function FolderLibrary({ pv, inWindow }) {
  useShellCss();
  useCss('folder', FOLDER_CSS);
  useCss('files', FILES_CSS);
  const [lib, rescan, served, setLib] = useFolderLibrary();
  const [cat, setCat] = useState('p6'), [path, setPath] = useState([]), [q, setQ] = useState(''), [sort, setSort] = useState('recent'), [view, setView] = useState('folders'), [ext, setExt] = useState(null);
  const [busy, setBusy] = useState(null), [addMsg, setAddMsg] = useState(''), [sync, setSync] = useState(null);
  if (served === null) return null;
  const head = <h2>{tr('ws.pj.lib_title')}</h2>;
  if (!lib) return <section aria-label={tr('ws.pj.lib_title')}>{head}<p className="projects-lead" data-testid="folder-library-pick">{tr('projects.pick_folder_lead')}</p><PickFolder onPicked={setLib} /></section>;
  // Sync: laptop and VPS records, newest wins, nothing deleted (tools/sync-records.py behind POST /api/records-sync; only the laptop's own server runs it)
  const runSync = async () => {
    setSync({ busy: true });
    try {
      const r = await fetch('/api/records-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'both' }) });
      const j = await r.json().catch(() => ({ ok: false, out: 'HTTP ' + r.status }));
      setSync({ ok: !!j.ok, out: j.out || (j.ok ? '' : 'HTTP ' + r.status) });
    } catch (e) { setSync({ ok: false, out: String(e && e.message || e) }); }
  };
  // + Add folder: the Windows folder dialog of this computer, then the folder joins the list (library.local.json)
  const addDir = async () => {
    setAddMsg('');
    const r = await pickPath('folder');
    const f = r.path ? await addFolder(r.path) : r;
    if (f.error) setAddMsg(tr('ws.e4.st_err_' + f.error)); else if (f.dir) rescan();
  };
  const open = async (f, toProject) => {
    if (busy) return;
    setBusy(f.id);
    try { await pv.openLibraryFile(f, toProject); } finally { setBusy(null); }
  };
  const picked = !!lib.roots[0].picked;
  const hidden = lib.roots.reduce((n, r) => n + (r.hidden || 0), 0);
  const ofCat = lib.files.filter(f => f.cat === cat);
  const counts = new Map();
  for (const f of ofCat) { const e = extOf(f.name); counts.set(e, (counts.get(e) || 0) + 1); }
  const type = counts.has(ext) ? ext : null; // a rescan can take the picked type away
  const inCat = type === null ? ofCat : ofCat.filter(f => extOf(f.name) === type);
  const typeLabel = (e) => (e ? '.' + e : tr('ws.pj.lib_no_ext'));
  const types = [{ id: 'all', label: tr('ws.pj.type_all') }, ...[...counts].sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map(([e, n]) => ({ id: '.' + e, label: typeLabel(e) + ' · ' + n }))];
  const needle = q.trim().toLowerCase();
  // A rescan can take the open folder away: fall back to the top.
  const level = folderLevel(inCat, path), lost = !level.dirs.length && !level.here.length;
  const trail = lost ? [] : path;
  const { dirs, here, under } = lost ? folderLevel(inCat, []) : level;
  const allFiles = view === 'all';
  const recent = !needle && !allFiles && dirs.length > 0; // the tiles stay, the table shows what changed last
  const chosen = needle ? inCat.filter(f => f.rel.toLowerCase().includes(needle)) : allFiles ? under : recent ? [...under].sort(COMPARE.recent).slice(0, RECENT) : here;
  const all = [...chosen].sort(COMPARE[sort]);
  const rows = all.slice(0, LIB_CAP);
  const showDir = needle || allFiles || recent;
  const dirOf = (f) => segments(f).slice(needle ? 0 : trail.length).join(' / ') || tr('ws.pj.lib_this_folder');
  const [, catLabel] = LIB_CATS.find(c => c[0] === cat);
  const go = (t) => { setPath(t); setQ(''); };
  const th = (id, text) => (
    <th aria-sort={sort === id ? (id === 'name' ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort(id)}>{text}{sort === id ? <Icon name="chevron" size={12} /> : null}</button>
    </th>
  );
  const tagTabs = (el) => el.querySelectorAll('[role="tab"]').forEach((t, i) => attrs(t, { 'data-testid': 'lib-cat-' + LIB_CATS[i][0] }));
  const tagTop = (el) => attrs(el.querySelector('[aria-haspopup="menu"]'), { 'data-testid': 'lib-type' });
  const seg = (id, text) => <button type="button" className={k('iconbtn')} aria-pressed={view === id} onClick={() => setView(id)} data-testid={'lib-view-' + id}>{text}</button>;
  return (
    <section aria-label={tr('ws.pj.lib_title')}>
      {head}
      <p className="projects-lead">
        {[...lib.roots.map(r => r.dir + (r.error ? ' (' + r.error + ')' : '')), tr('ws.pj.lib_files', { n: lib.files.length }), hidden ? tr('ws.pj.lib_hidden', { n: hidden }) : null, tr('ws.pj.lib_in_place')].filter(Boolean).join(' · ')}
        {picked ? <span className="lib-note" data-testid="lib-pick-note"> · {tr('projects.pick_folder_note')}</span> : null}
        {sync && !sync.busy ? <span role={sync.ok ? 'status' : 'alert'} className="lib-note" style={{ whiteSpace: 'pre-line', ...(sync.ok ? {} : { color: 'var(--danger)' }) }} data-testid="lib-sync-msg"> · {tr(sync.ok ? 'ws.pj.lib_sync_done' : 'ws.pj.lib_sync_failed')}{' '}{sync.out}</span> : null}
        {addMsg ? <span role="alert" className="lib-note" style={{ color: 'var(--danger)' }} data-testid="lib-add-msg"> · {addMsg}</span> : null}
      </p>
      <div className="pj-lib" data-testid="folder-library">
        <Tagged tag={tagTabs}>
          <div className="yr-files__bar">
            <Tabs label={tr('ws.pj.lib_title')} value={cat} onChange={(id) => { setCat(id); setExt(null); go([]); }} tabs={LIB_CATS.map(([id, label]) => ({ id, label, count: lib.files.filter(f => f.cat === id).length }))} />
            <div className="yr-files__tools">
              <label className={k('field')}>
                <Icon name="search" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ws.pj.lib_search', { n: inCat.length })} aria-label={tr('ws.pj.lib_search_aria')} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} />
                {q ? <button type="button" className={k('iconbtn')} style={{ width: 22, height: 22 }} aria-label={tr('ws.pj.search_clear')} onClick={() => setQ('')}><Icon name="x" size={13} /></button> : null}
              </label>
              {picked ? <PickFolder onPicked={setLib} again /> : <Btn onClick={rescan} data-testid="lib-rescan">{tr('ws.pj.lib_rescan')}</Btn>}
              {picked ? null : <Btn onClick={runSync} disabled={!!(sync && sync.busy)} title={tr('ws.pj.lib_sync_tip')} data-testid="lib-sync">{tr(sync && sync.busy ? 'ws.pj.lib_syncing' : 'ws.pj.lib_sync')}</Btn>}
              {picked ? null : <Btn onClick={addDir} title={tr('ws.e4.lib_add_folder_tip')} data-testid="lib-add-folder">{tr('ws.e4.lib_add_folder')}</Btn>}
              <Btn onClick={pv.importClick} title={tr('ws.e4.lib_add_file_tip')} data-testid="lib-add-file">{tr('ws.e4.lib_add_file')}</Btn>
              {inWindow ? null : <Btn onClick={() => openFeature('F181')} title={tr('ws.pj.lib_pop_t')} data-testid="lib-pop-out">{tr('ws.pj.lib_pop')}</Btn>}
            </div>
          </div>
        </Tagged>
        <Tagged tag={tagTop}>
        <div className="yr-folder__top">
          {needle ? <div className="yr-folder__crumbs" role="status">{tr('ws.pj.lib_results', { q: q.trim(), n: all.length })}</div> : (
            <nav className="yr-folder__crumbs" aria-label={tr('ws.pj.lib_crumbs')}>
              <ol>
                {[catLabel, ...trail].map((c, i) => (
                  <li key={i}>
                    {i === trail.length ? <span aria-current="page">{c}</span>
                      : <><button type="button" className="yr-folder__crumb" onClick={() => go(trail.slice(0, i))}>{c}</button><Icon name="right" size={14} /></>}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <Menu label={tr('ws.pj.type')} items={types} value={type === null ? 'all' : '.' + type} onSelect={(id) => setExt(id === 'all' ? null : id.slice(1))} align="end" trigger={<>{type === null ? tr('ws.pj.type_all') : typeLabel(type)}<Icon name="chevron" size={13} /></>} />
          <div className="yr-files__seg" role="group" aria-label={tr('ws.pj.view')}>{seg('folders', tr('ws.pj.lib_by_folder'))}{seg('all', tr('ws.pj.lib_all_files'))}</div>
        </div>
        </Tagged>
        {!needle && !allFiles && dirs.length ? (
          <div className="yr-files__dirs" role="group" aria-label={tr('ws.pj.lib_folders')}>
            {dirs.map((d, i) => (
              <button key={d.name} type="button" className="yr-files__dir" style={{ animationDelay: Math.min(i, 10) * 40 + 'ms' }} title={d.name} onClick={() => go([...trail, d.name])}>
                <span><Icon name="folder" size={18} /></span>
                <span><b>{d.name}</b><small>{d.n === 1 ? tr('ws.pj.lib_file_one') : tr('ws.pj.lib_files', { n: d.n })} · {dateOf(d.mtime)}</small></span>
              </button>
            ))}
          </div>
        ) : null}
        {recent && rows.length ? <h2 className="pj-lib-sub">{tr('ws.pj.lib_recent')}</h2> : null}
        {rows.length ? (
          <div className="yr-files__wrap">
            <table className="yr-files__table" aria-label={trail[trail.length - 1] || catLabel}>
              <thead>
                <tr>{th('name', tr('ws.pj.col_name'))}{showDir ? <th className="yr-files__hide"><span style={{ padding: '8px 10px', display: 'inline-block' }}>{tr('ws.pj.lib_col_folder')}</span></th> : null}{th('size', tr('ws.pj.lib_col_size'))}{th('recent', tr('ws.pj.lib_col_modified'))}<th><span className={k('sr')}>{tr('ws.pj.col_actions')}</span></th></tr>
              </thead>
              <tbody>
                {rows.map((f, i) => {
                  const fileExt = extOf(f.name);
                  const can = OPENABLE.test(f.name);
                  return (
                    <tr key={f.id} className={can ? undefined : 'lib-off'} style={{ animationDelay: Math.min(i, 12) * 25 + 'ms' }} title={f.rel} onClick={can ? () => open(f, false) : undefined} data-testid={'lib-file-' + f.name} tabIndex={0} onKeyDown={keyActivate(can ? () => open(f, false) : undefined)}>
                      <td><span className="yr-files__cell"><span className="yr-folder__badge" style={tint(can ? 'var(--accent)' : 'var(--ink-dim)')}>{fileExt.slice(0, 4).toUpperCase() || '—'}</span>{can ? <button type="button" className="yr-files__name">{f.name}</button> : <span className="yr-files__name">{f.name}</span>}</span></td>
                      {showDir ? <td className="yr-files__hide pj-lib-dir" title={f.dir}>{dirOf(f)}</td> : null}
                      <td>{fmtSize(f.size)}</td>
                      <td>{dateOf(f.mtime)}</td>
                      <td className="pj-actions">{busy === f.id ? tr('ws.pj.lib_opening') : can ? (
                        <span className="links">
                          <button className="linkish" onClick={stop(() => open(f, false))}>{tr('ws.pj.lib_open')}</button>
                          <button className="linkish" onClick={stop(() => open(f, true))} title={tr('ws.pj.lib_to_my_t')}>{tr('ws.pj.lib_to_my')}</button>
                        </span>
                      ) : <span className="pj-lib-why">{tr(WHY_NOT[fileExt] || 'ws.pj.lib_why_none')}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {all.length > rows.length ? <p className="projects-lead">{tr('ws.pj.lib_more', { n: all.length - rows.length })}</p> : null}
            {recent && under.length > rows.length ? <Btn onClick={() => setView('all')} data-testid="lib-show-all">{tr('ws.pj.lib_show_all', { n: under.length })}</Btn> : null}
          </div>
        ) : needle ? <div className="yr-files__none"><b>{tr('ws.pj.none_hd')}</b><span>{tr('ws.pj.none_query', { q: q.trim() })}</span></div>
          : dirs.length ? null : <div className="yr-files__none"><b>{tr('ws.pj.lib_none')}</b></div>}
      </div>
    </section>
  );
}
