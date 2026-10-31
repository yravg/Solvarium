import React, { useState, useEffect } from 'react';
import UploadLocal from './UploadLocal.jsx';
import ProjectAccess from './ProjectAccess.jsx';
import './projects.css';
import * as ST from './storages.js';
import { StorageTree, StorageTools, userStorageId, pickPath, addFolder } from './StorageBar.jsx';
import { CATALOG, isTutorial, isDemoGalleryProject, latestCutoff, fmtDate, ago } from './store.js';
import ParityBadge from './ParityBadge.jsx';
import { openFeature } from '../workspace/open.js';
import { FEATURES } from '../workspace/features.js';
import { tr } from '../i18n/index.js';
import { demoChoice, setDemoChoice, demoEntry, shelfCatalog, demoFirst, isChosenDemo, isDemoClone, tutorialKey, DEMO_CHOICES } from './demo.js';
import { TOP, shapeLibrary, pickedLibrary, entriesFromInput, entriesFromHandle, projectCat, samePath } from './libraryCats.js';
import { ProfileChoice } from '../views/SpiderBits.jsx';
import { useViewOnly, viewOnlyTitle } from '../workspace/shell/ViewerBanner.jsx';

// Project folders (library.mjs): every file under the configured folders, read in
// place, grouped by the origin of the import file. Without the dev server's
// /api/library (static or single-file build) the shelf offers "Pick a folder":
// showDirectoryPicker() where the browser has it, <input webkitdirectory> elsewhere.
const LIB_CATS = [['p6', 'P6', '.xer'], ['excel', 'Excel', '.xlsx · .xlsm · .xlsb'], ['spider', 'Spider Project', '.json · .sprj'], ['psplib', 'PSPLIB', '.sm · PSPLIB .xer'], ['other', 'Other files', 'decks, mail, archives']];
const OPENABLE = /\.(xer|sprj|sm|json|xlsx|xlsm|xml|p6xml)$/i;
const WHY_NOT = { xlsb: 'binary workbook: save as .xlsx', xls: 'old workbook: save as .xlsx' };
const LIB_CAP = 500;
const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

// served: null while asking, true with the dev server's /api/library, false without it (pick a folder instead).
function useFolderLibrary() {
  const [lib, setLib] = useState(null);
  const [served, setServed] = useState(null);
  const [scan, setScan] = useState(0);
  useEffect(() => {
    let live = true;
    fetch('/api/library')
      .then(r => (r.ok ? r.json() : null))
      .then(m => {
        if (!live) return;
        if (!m || !Array.isArray(m.files)) { setServed(false); return; }
        setServed(true); setLib(shapeLibrary(m));
      })
      .catch(() => { if (live) setServed(false); }); // no /api (static build, file://) or not JSON
    return () => { live = false; };
  }, [scan]);
  return [lib, () => setScan(n => n + 1), served, setLib];
}

// Pick a folder in the browser. The directory handle is not kept, so a reload asks again.
function PickFolder({ onPicked, again }) {
  const ref = React.useRef(null);
  const pick = async () => {
    if (typeof window !== 'undefined' && window.showDirectoryPicker) {
      try { const h = await window.showDirectoryPicker(); onPicked(pickedLibrary(h.name, await entriesFromHandle(h))); } catch { /* cancelled */ }
    } else if (ref.current) ref.current.click();
  };
  const onInput = (e) => { const { dir, entries } = entriesFromInput(e.target.files || []); if (entries.length) onPicked(pickedLibrary(dir, entries)); e.target.value = ''; };
  return (
    <>
      <button className="linkish" onClick={pick} data-testid="lib-pick">{again ? tr('projects.pick_folder_again') : tr('projects.pick_folder')}</button>
      <input ref={ref} type="file" webkitdirectory="" directory="" multiple hidden onChange={onInput} data-testid="lib-pick-input" />
    </>
  );
}

function FolderLibrary({ pv }) {
  const [lib, rescan, served, setLib] = useFolderLibrary();
  const [cat, setCat] = useState('p6');
  const [dir, setDir] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [addMsg, setAddMsg] = useState('');
  if (served === null) return null;
  // + Add folder: the Windows folder dialog of this computer, then the folder joins the list (library.local.json)
  const addDir = async () => {
    setAddMsg('');
    const r = await pickPath('folder');
    const f = r.path ? await addFolder(r.path) : r;
    if (f.error) setAddMsg(tr('ws.e4.st_err_' + f.error)); else if (f.dir) rescan();
  };
  if (!lib) {
    return (
      <>
        <h3>Project folders</h3>
        <p className="projects-lead" data-testid="folder-library-pick">{tr('projects.pick_folder_lead')} <PickFolder onPicked={setLib} /></p>
      </>
    );
  }
  const picked = !!lib.roots[0].picked;
  const inCat = lib.files.filter(f => f.cat === cat);
  const byDir = new Map();
  for (const f of inCat) byDir.set(f.dir, (byDir.get(f.dir) || 0) + 1);
  const dirs = [...byDir].sort((a, b) => (b[0] === TOP) - (a[0] === TOP) || a[0].localeCompare(b[0], undefined, { numeric: true }));
  const curDir = dirs.some(d => d[0] === dir) ? dir : (dirs[0] || [null])[0];
  const needle = q.trim().toLowerCase();
  const all = needle ? inCat.filter(f => f.rel.toLowerCase().includes(needle)) : inCat.filter(f => f.dir === curDir);
  const rows = all.slice(0, LIB_CAP);
  const hidden = lib.roots.reduce((n, r) => n + (r.hidden || 0), 0);
  const open = async (f, toProject) => {
    if (busy) return;
    setBusy(f.id);
    try { await pv.openLibraryFile(f, toProject); } finally { setBusy(null); }
  };
  return (
    <>
      <h3>Project folders</h3>
      <p className="projects-lead">
        {lib.roots.map(r => r.dir + (r.error ? ' (' + r.error + ')' : '')).join(' · ')} · {lib.files.length} files{hidden ? ' · ' + hidden + ' macOS metadata files (._*, .DS_Store) not listed' : ''} · read in place, nothing copied ·{' '}
        {picked ? <PickFolder onPicked={setLib} again /> : <button className="linkish" onClick={rescan}>Rescan</button>}
        {picked ? null : <> · <button className="linkish" onClick={addDir} title={tr('ws.e4.lib_add_folder_tip')} data-testid="lib-add-folder">{tr('ws.e4.lib_add_folder')}</button></>}
        {' · '}<button className="linkish" onClick={pv.importClick} title={tr('ws.e4.lib_add_file_tip')} data-testid="lib-add-file">{tr('ws.e4.lib_add_file')}</button>
        {addMsg ? <span role="alert" className="lib-note" style={{ color: 'var(--danger)' }} data-testid="lib-add-msg"> · {addMsg}</span> : null}
        {picked ? <span className="lib-note" data-testid="lib-pick-note"> · {tr('projects.pick_folder_note')}</span> : null}
      </p>
      <div className="lib-panel" data-testid="folder-library">
        <div className="nav-storages">
          {LIB_CATS.map(([k, label, exts]) => (
            <button key={k} className={cat === k ? 'active' : ''} onClick={() => { setCat(k); setDir(null); }} data-testid={'lib-cat-' + k}>
              <span className="lib-cat-name">{label}<b>{lib.files.filter(f => f.cat === k).length}</b></span>
              <span className="lib-cat-ext">{exts}</span>
            </button>
          ))}
        </div>
        <div className="nav-storages lib-dirs">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={'Search ' + inCat.length + ' files'} aria-label="Search files" />
          {dirs.map(([d, n]) => (
            <button key={d} className={!needle && d === curDir ? 'active' : ''} onClick={() => { setDir(d); setQ(''); }} title={d}>
              <span className="lib-dir">{d}</span><b>{n}</b>
            </button>
          ))}
          {!dirs.length ? <div className="lib-none">No files of this type.</div> : null}
        </div>
        <div className="nav-scroll">
          <table className="nav-table">
            <thead><tr><th>NAME</th>{needle ? <th>FOLDER</th> : null}<th>SIZE</th><th>MODIFIED</th><th></th></tr></thead>
            <tbody>
              {rows.map(f => {
                const ext = f.name.split('.').pop().toLowerCase();
                const can = OPENABLE.test(f.name);
                return (
                  <tr key={f.id} className={can ? '' : 'lib-off'} onDoubleClick={() => can && open(f, false)} data-testid={'lib-file-' + f.name}>
                    <td title={f.rel}>{f.name}</td>
                    {needle ? <td className="mono">{f.dir}</td> : null}
                    <td className="mono">{fmtSize(f.size)}</td>
                    <td className="mono">{fmtDate(new Date(f.mtime).toISOString().slice(0, 10))}</td>
                    <td className="lib-act">{busy === f.id ? 'Opening…' : can ? (
                      <><button className="linkish" onClick={() => open(f, false)}>Open</button><button className="linkish" onClick={() => open(f, true)} title="Import and save a copy in My projects">+ My projects</button></>
                    ) : (WHY_NOT[ext] || 'not a schedule')}</td>
                  </tr>
                );
              })}
              {all.length > rows.length ? <tr><td colSpan={5} className="lib-none">{all.length - rows.length} more: refine the search.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// Views of the one projects collection (pv.rows). App owns rows + handlers (see App.projVals).

const sortByDate = (cs) => [...(cs || [])].sort((a, b) => b.cutoff_date.localeCompare(a.cutoff_date) || b.ver - a.ver);
const keyOpen = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

// Rows carry `cat` (the Project folders categories): the import kind of a project, the extension of a file, the source of a catalog entry.
const catalogCat = (c) => (c.spiderJson ? 'spider' : c.sm || c.location === 'PSPLIB' ? 'psplib' : 'other');

// Schematic preview on a card, one drawing per source type. It shows the kind of file, never the schedule's data; `seed` only varies the shape.
const seedOf = (s) => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);
const NET = [[14, 36], [52, 16], [52, 56], [96, 36], [136, 16], [136, 56]], NET_EDGES = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5]];
function Thumb({ kind, seed = 0 }) {
  const body = kind === 'blank' ? <><circle cx="80" cy="36" r="17" className="dash" /><path d="M80 29v14M73 36h14" className="line" /></>
    : kind === 'psplib' ? <>{NET_EDGES.map(([p, q]) => <path key={p + '-' + q} d={'M' + NET[p] + 'L' + NET[q]} className="line" />)}{NET.map((n, i) => <circle key={i} cx={n[0]} cy={n[1]} r="5" className={i === seed % 6 ? 'on' : ''} />)}</>
      : kind === 'excel' ? [0, 1, 2, 3, 4].map(r => [0, 1, 2, 3, 4, 5].map(c => <rect key={r + '-' + c} x={20 + c * 20} y={8 + r * 12} width="19" height="11" className={(r * 6 + c + seed) % 9 === 0 ? 'on' : 'cell'} />))
        : [0, 1, 2, 3, 4].map(i => { const x = 8 + ((seed * (i + 2)) % 13) + i * 15, w = 22 + ((seed * (i + 5)) % 34); return <rect key={i} x={x} y={8 + i * 11} width={Math.min(w, 152 - x)} height="6" rx="1" className={i === seed % 5 ? 'on' : ''} />; });
  return <svg className="thumb" viewBox="0 0 160 72" aria-hidden="true">{body}</svg>;
}

function SavedCard({ p, pv, demo }) {
  const [sharing, setSharing] = useState(false);
  const shared = !demo && typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote'; // T-10-02: organisation storage only
  const last = latestCutoff(p);
  const acts = last ? last.activity_count : 0;
  const second = [p.location, p.contract_no].filter(Boolean).join(' · ');
  const cls = ['project-card', isTutorial(p) ? 'tutorial' : '', pv.activeId === p.id ? 'selected' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role="button" tabIndex={0} onClick={() => pv.requestOpen(p)} onKeyDown={keyOpen(() => pv.requestOpen(p))} data-testid={'project-card-' + p.code}>
      <Thumb kind={projectCat(p)} seed={seedOf(p.code)} />
      <div className="project-card-top">
        <div className="project-name" title={p.name}>{p.name}</div>
        <span className="project-chip">{p.code}</span>
      </div>
      <div className="project-industry">{p.industry || '—'}</div>
      {isDemoClone(p) ? <div className="project-meta" data-testid="demo-badge"><span className="project-chip">{tr('projects.demo_badge')}</span></div> : null}
      <div className="project-meta">{acts} activities · {p.cutoffs.length} version{p.cutoffs.length === 1 ? '' : 's'} · {last ? last.label + ' ' + fmtDate(last.cutoff_date) : 'no version'}</div>
      {second ? <div className="project-meta">{second}</div> : null}
      {p.ai_built ? <div className="project-meta" data-testid={'ai-built-' + p.code}><span className="project-chip">{tr('builder.tag')}</span> {fmtDate(p.ai_built)}</div> : null}
      <div className="project-card-foot">
        <span>edited {ago(p.updated_at)}</span>
        <span className="links">
          {shared ? <button className="linkish" onClick={stop(() => setSharing(true))} data-testid={'project-share-' + p.code}>{tr('projects.share')}</button> : null}
          <button className="linkish" onClick={stop(() => pv.duplicate(p))}>Duplicate</button>
          <button className="linkish danger" onClick={stop(() => pv.askDelete(p))}>Delete</button>
        </span>
      </div>
      {sharing ? <ProjectAccess p={p} onClose={() => setSharing(false)} /> : null}
    </div>
  );
}

function CatalogCard({ c, pv }) {
  const cls = ['project-card', c.tutorial ? 'tutorial' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role="button" tabIndex={0} onClick={() => pv.createFrom(c.key)} onKeyDown={keyOpen(() => pv.createFrom(c.key))} data-testid={'catalog-card-' + c.code}>
      <Thumb kind={c.key === 'blank' ? 'blank' : catalogCat(c)} seed={seedOf(c.code)} />
      <div className="project-card-top">
        <div className="project-name" title={c.name}>{c.name}</div>
        <span className="project-chip">{c.code}</span>
      </div>
      <div className="project-industry">{c.industry}</div>
      {isChosenDemo(c) ? <div className="project-meta" data-testid="demo-badge"><span className="project-chip">{tr('projects.demo_badge')}</span></div> : null}
      <div className="project-meta clamp">{c.desc}</div>
      <div className="project-card-foot"><span>{c.shelf === 'demos' ? 'catalog · opens a copy' : c.key === 'blank' ? 'new · 1 empty version' : 'catalog · opens a copy with tour'}</span></div>
    </div>
  );
}

// Portfolios and documents (F02 SP-04-01): launcher cards into the programme (F75) and the report / document screens, shown only when those screens are built.
const HOME_LAUNCHERS = [
  { group: 'Portfolios', id: 'F75', code: 'PORTFOLIO', desc: 'Programme of projects: Projects Gantt, hierarchy, shared resources and the aggregate dashboard' },
  { group: 'Documents', id: 'F47', code: 'REPORTS', desc: 'Report templates, period grids, print preview and page setup for the open project' },
  { group: 'Documents', id: 'F38', code: 'DOCS', desc: 'Documentation hub: sources, schema, requirements and scope map' },
];
function LauncherCard({ l }) {
  const name = (FEATURES.find(f => f.id === l.id) || {}).name || l.id;
  return (
    <div className="project-card" role="button" tabIndex={0} onClick={() => openFeature(l.id)} onKeyDown={keyOpen(() => openFeature(l.id))} data-testid={'home-launch-' + l.id}>
      <div className="project-card-top"><div className="project-name" title={name}>{name}</div><span className="project-chip">{l.code}</span></div>
      <div className="project-meta clamp">{l.desc}</div>
      <div className="project-card-foot"><span>{l.id} · opens a window</span></div>
    </div>
  );
}

// The demo, tutorial and benchmark in one place (owner ask 14 Oct 2026): 1km road #5 by default, Riverside Depot 30 on the switch.
function DemoFeature({ pv, choice, setChoice }) {
  const e = demoEntry(choice);
  return (
    <div className="home-feature" data-testid="demo-feature">
      <Thumb kind="spider" seed={seedOf(e.code)} />
      <div className="home-feature-body">
        <div className="project-card-top"><div><div className="project-industry">{tr('projects.demo_featured_hd')}</div><div className="project-name">{e.name}</div></div><span className="project-chip">{e.code}</span></div>
        <div className="project-meta">{e.desc}</div>
        <div className="home-feature-acts">
          <button className="dc-btn primary" type="button" data-testid="demo-open" onClick={pv.openDemo}>{tr('projects.demo_open')}</button>
          <button className="dc-btn" type="button" data-testid="demo-benchmark" title={tr('projects.demo_benchmark_hint')} onClick={pv.openBenchmark}>{tr('projects.demo_benchmark')}</button>
          <button className="dc-btn" type="button" data-testid="demo-tutorial" onClick={() => pv.createFrom(tutorialKey(choice))}>{tr('projects.demo_tutorial')}</button>
          <span style={{ flexGrow: 1 }} />
          <label className="home-field">
            {tr('projects.demo_pick')}
            <select data-testid="demo-choice" value={choice} onChange={(ev) => setChoice(setDemoChoice(ev.target.value))} aria-describedby="demo-choice-help">
              {DEMO_CHOICES.map(k => <option key={k} value={k}>{tr('projects.demo_opt_' + k)}</option>)}
            </select>
          </label>
        </div>
        <div className="project-meta" id="demo-choice-help">{tr('projects.demo_help')}</div>
      </div>
    </div>
  );
}

// Audit v2 F2 (decision #17): with no project of your own, the three ways in, first on the page
function StartWizard({ pv }) {
  return (
    <div className="home-strip" role="region" aria-labelledby="projects-start-hd" data-testid="projects-start">
      <div className="home-strip-text"><div className="project-name" id="projects-start-hd">{tr('projects.start_hd')}</div><div className="project-meta">{tr('projects.start_lead')}</div></div>
      <button className="dc-btn primary" type="button" data-testid="projects-start-import" title={tr('projects.start_import_t')} onClick={pv.importClick}>{tr('projects.start_import')}</button>
      <button className="dc-btn" type="button" data-testid="projects-start-demo" title={tr('projects.start_demo_t')} onClick={pv.openDemo}>{tr('projects.demo_open')}</button>
      <button className="dc-btn" type="button" data-testid="projects-start-blank" title={tr('projects.start_blank_t')} onClick={() => pv.createFrom('blank')}>{tr('projects.start_blank')}</button>
    </div>
  );
}

// The yravg UI Files screen: quick starts, shelf tabs with counts, search and sort, then cards with a preview.
const SHELVES = ['all', 'mine', 'templates', 'demos', 'docs'];
export function ProjectsHome({ pv }) {
  const [choice, setChoice] = useState(demoChoice);
  const [shelf, setShelf] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useState('code');
  const needle = q.trim().toLowerCase();
  const hit = (x) => !needle || [x.name, x.code, x.industry, x.desc].some(t => t && String(t).toLowerCase().includes(needle));
  const order = (a, b) => (sort === 'edited' ? String(b.updated_at || '').localeCompare(String(a.updated_at || '')) : a.code.localeCompare(b.code));
  const allMine = pv.rows.filter(p => !isDemoGalleryProject(p)), allDemos = pv.rows.filter(isDemoGalleryProject);
  const mine = allMine.filter(hit).sort(order), demos = allDemos.filter(hit).sort(order);
  const allTemplates = CATALOG.filter(c => c.shelf === 'templates' && shelfCatalog(c, choice));
  const demoCat = demoFirst(CATALOG.filter(c => c.shelf === 'demos'), choice).filter(hit);
  const open = pv.rows.find(p => p.id === pv.activeId);
  const nDemos = allDemos.length + CATALOG.filter(c => c.shelf === 'demos').length;
  const counts = { all: allMine.length + nDemos + allTemplates.length, mine: allMine.length, templates: allTemplates.length, demos: nDemos };
  const on = (k) => shelf === 'all' || shelf === k;
  return (
    <div className="ydcs ydcs-page">
      <div className="projects-home">
        <div className="projects-home-head">
          <div className="projects-home-title">
            <h2>Projects</h2>
            <p className="projects-sub">{[allMine.length ? tr('projects.sub_mine', { n: allMine.length }) : tr('projects.sub_mine0'), tr('projects.sub_demos', { n: nDemos }), tr('projects.sub_versions'), open ? tr('projects.sub_open', { code: open.code }) : null].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="projects-actions">
            <button className="dc-btn ghost" onClick={() => openFeature('U01')} data-testid="projects-pw-open" title="F2">{tr('ws.view.project_window')}</button>
            <button className="dc-btn ghost" onClick={() => pv.setNav(true)} data-testid="projects-nav-open">Projects &amp; documents</button>
            <UploadLocal />
            <button className="dc-btn ghost" onClick={pv.importClick} title=".xer · P6 / MS Project .xml · Spider .json · .xlsx / .xlsm · PSPLIB .sm">Import</button>
            <button className="dc-btn primary" onClick={() => pv.setNew(true)}>+ New project</button>
          </div>
        </div>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        {allMine.length ? null : <StartWizard pv={pv} />}
        {pv.current ? (
          <div className="home-strip" data-testid="projects-open-now">
            <div className="home-strip-text"><div className="project-industry">{tr('ws.rvux.open_now')}</div><div className="project-name">{pv.current.name} <span className="project-chip">{pv.current.code ? tr('ws.rvux.open_saved', { code: pv.current.code }) : tr('ws.rvux.open_unsaved')}</span></div><div className="project-meta">{tr('ws.rvux.open_meta', { n: pv.current.n, start: pv.current.start })}</div></div>
            {!pv.current.code && pv.saveCurrent ? <button className="dc-btn ghost" type="button" data-testid="projects-open-save" onClick={pv.saveCurrent}>{tr('ws.rvux.open_save')}</button> : null}
            <button className="dc-btn primary" type="button" data-testid="projects-open-gantt" onClick={pv.goGantt}>{tr('ws.rvux.open_gantt')}</button>
          </div>
        ) : null}
        <div className="home-tools">
          <div className="home-tabs" role="group" aria-label={tr('ws.rvux.shelf_aria')}>
            {SHELVES.map(k => <button key={k} type="button" className={shelf === k ? 'on' : ''} aria-pressed={shelf === k} onClick={() => setShelf(k)} data-testid={'home-shelf-' + k}>{tr('ws.rvux.shelf_' + k)}{counts[k] != null ? <b>{counts[k]}</b> : null}</button>)}
          </div>
          <input type="search" className="home-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ws.rvux.shelf_find')} aria-label={tr('ws.rvux.shelf_find')} data-testid="home-search" />
          <label className="home-field">{tr('ws.rvux.shelf_sort')}
            <select value={sort} onChange={(e) => setSort(e.target.value)} data-testid="home-sort"><option value="code">{tr('ws.rvux.shelf_by_code')}</option><option value="edited">{tr('ws.rvux.shelf_by_edited')}</option></select>
          </label>
        </div>
        {on('mine') ? <>
          <h3>My projects</h3>
          {mine.length ? (
            <div className="projects-grid">{mine.map(p => <SavedCard key={p.id} p={p} pv={pv} />)}</div>
          ) : (
            <div className="projects-empty">No saved projects yet. Create a blank project, import a schedule, or open a Demo. <button type="button" className="dc-btn ghost" data-testid="projects-demo-jump" onClick={() => { setShelf('all'); setTimeout(() => { const el = document.getElementById('projects-demos'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }}>{tr('ws.rvux.demo_jump')}</button></div>
          )}
        </> : null}
        {on('templates') ? <>
          <h3>Templates</h3>
          <div className="projects-grid">{allTemplates.filter(hit).map(c => <CatalogCard key={c.key} c={c} pv={pv} />)}</div>
        </> : null}
        {on('demos') ? <>
          <h3 id="projects-demos">Demos</h3>
          <DemoFeature pv={pv} choice={choice} setChoice={setChoice} />
          <p className="projects-lead">Sample schedules: a construction job and PSPLIB benchmarks. Opening one clones it; the catalog stays read-only.</p>
          <div className="projects-grid">
            {demos.map(p => <SavedCard key={p.id} p={p} pv={pv} demo />)}
            {demoCat.map(c => <CatalogCard key={c.key} c={c} pv={pv} />)}
          </div>
        </> : null}
        {on('docs') ? <>
          {['Portfolios', 'Documents'].map(g => { const ls = HOME_LAUNCHERS.filter(l => l.group === g && FEATURES.some(f => f.id === l.id)); return ls.length ? <React.Fragment key={g}><h3>{g}</h3><div className="projects-grid" data-testid={'home-group-' + g}>{ls.map(l => <LauncherCard key={l.id} l={l} />)}</div></React.Fragment> : null; })}
          <FolderLibrary pv={pv} />
        </> : null}
      </div>
    </div>
  );
}

function NewProjectModal({ pv }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && pv.setNew(false)}>
      <div className="projects-modal" role="dialog" aria-modal="true" aria-label="New project">
        <h3>New project</h3>
        <p className="lead">Opening Tutorial or Demo clones the catalog into Demos. The original catalog is not edited.</p>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="projects-grid">
          {CATALOG.map(c => <CatalogCard key={c.key} c={c} pv={pv} />)}
          <label className="project-card" tabIndex={0} onKeyDown={keyOpen(pv.importClick)} onClick={(e) => { e.preventDefault(); pv.importClick(); }}>
            <Thumb kind="excel" seed={3} />
            <div className="project-card-top"><div className="project-name">Import schedule</div><span className="project-chip">FILE</span></div>
            <div className="project-industry">XER · Spider JSON · XLSX · SM</div>
            <div className="project-meta">Creates a My project from a Primavera, Spider, Excel Gantt or PSPLIB file.</div>
          </label>
        </div>
        <div className="row-actions"><button className="dc-btn ghost" onClick={() => pv.setNew(false)}>Close</button></div>
      </div>
    </div>
  );
}

function TourPrompt({ pv }) {
  const p = pv.tourFor;
  const Group = ({ title, sub, watch, practise }) => (
    <div className="tour-group">
      <div><b>{title}</b><span>{sub}</span></div>
      <div className="btns">
        <button className="dc-btn primary compact" onClick={() => pv.onTour(watch)}>Watch</button>
        <button className="dc-btn compact" onClick={() => pv.onTour(practise)}>Practise</button>
      </div>
    </div>
  );
  return (
    <div className="overlay">
      <div className="dialog tour" role="dialog" aria-modal="true">
        <h3>Take a tour of {p.code}?</h3>
        <p>{p.name}. Watch plays a guided walkthrough; Practise opens the tool to try it yourself.</p>
        <Group title="Tour general" sub="Watch: Simulate tour · Practise: ask the Agent" watch="general-watch" practise="general-practise" />
        <Group title="Tour for planner" sub="Watch: How it works · Practise: Gantt" watch="planner-watch" practise="planner-practise" />
        <div className="actions"><button className="dc-btn ghost" onClick={() => pv.onTour('open')}>Just open</button></div>
      </div>
    </div>
  );
}

function DeleteConfirm({ pv }) {
  const p = pv.deleteFor;
  const [code, setCode] = useState('');
  const match = code.trim().toUpperCase() === p.code;
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true">
        <h3>Delete {p.name}?</h3>
        <p>Type the project code <b>{p.code}</b> to confirm. This removes every version snapshot.</p>
        <input autoFocus value={code} placeholder={p.code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && match && pv.confirmDelete(p, code)} style={{ width: '100%', fontFamily: 'var(--font-mono)' }} aria-label="Project code" />
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="actions" style={{ marginTop: 14 }}>
          <button className="dc-btn ghost" onClick={pv.cancelDelete}>Cancel</button>
          <button className="dc-btn danger" disabled={!match} onClick={() => pv.confirmDelete(p, code)}>Delete</button>
        </div>
      </div>
    </div>
  );
}

function VersionProperties({ pv }) {
  const c = pv.activeCutoff;
  const [label, setLabel] = useState(c.label);
  const [date, setDate] = useState(c.cutoff_date);
  const [notes, setNotes] = useState(c.notes || '');
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true">
        <h3>Version properties</h3>
        <p>Any data date. Save version defaults to 7 days after the latest. Changing the date does not clone data.</p>
        <label>Label<input value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label>Data date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {pv.calc && pv.calc.canSwitch ? (
          <div data-testid="props-calc" style={{ margin: '8px 0 4px' }}>
            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>{tr('spider.props_profile')}</div>
            <ProfileChoice s={pv.calc} testid="props-profile" />
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>{tr('spider.props_profile_note')}</div>
          </div>
        ) : null}
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="actions">
          <button className="dc-btn ghost" onClick={() => pv.setProps(false)}>Cancel</button>
          <button className="dc-btn primary" onClick={() => pv.patchCutoff(c.id, { label, cutoff_date: date, notes }, true)}>Save</button>
        </div>
      </div>
    </div>
  );
}

const STORAGES = [['my', 'My projects'], ['templates', 'Templates'], ['demos', 'Demos']];
// The files of a storage folder as Spider lists them: CODE.VER.sprj (and .sdoc) are one row per code with its versions; settings (.ini) are not listed.
const VER_FILE = /^(.+)\.(\d+)\.(sprj|sdoc|json)$/i;
const fileDate = (f) => fmtDate(new Date(f.mtime).toISOString().slice(0, 10));
function folderRows(files) {
  const groups = new Map(), out = [];
  for (const f of files) {
    if (/\.ini$/i.test(f.name)) continue;
    const m = VER_FILE.exec(f.name), dir = f.rel.slice(0, f.rel.length - f.name.length);
    if (!m) { out.push({ key: 'f' + f.id, code: f.name.replace(/\.[^.]*$/, ''), name: f.rel, file: f, cat: f.cat }); continue; }
    const k = dir + m[1];
    if (!groups.has(k)) out.push(groups.set(k, { key: 'g' + f.root + ':' + k, code: (dir ? dir : '') + m[1], cat: f.cat, versions: [] }).get(k));
    groups.get(k).versions.push({ ver: Number(m[2]), file: f });
  }
  for (const r of out) {
    if (r.versions) {
      r.versions.sort((a, b) => a.ver - b.ver);
      r.file = r.versions.reduce((a, b) => (b.file.mtime > a.file.mtime ? b : a)).file; // the latest saved, as Spider selects it
      r.name = tr('ws.e4.st_versions', { n: r.versions.length });
    }
    Object.assign(r, { industry: (LIB_CATS.find(c => c[0] === r.cat) || [])[1], label: r.versions ? (VER_FILE.exec(r.file.name) || [])[2] : tr('ws.e4.st_file'), date: fileDate(r.file) });
  }
  return out;
}
function navRows(pv, storage, rec, lib) {
  const proj = (ps) => ps.flatMap(p => sortByDate(p.cutoffs).map(c => ({ key: 'c' + c.id, code: p.code, name: p.name, industry: p.industry, label: c.label, date: fmtDate(c.cutoff_date), project: p, cutoff: c, cat: projectCat(p) })));
  const cat = (shelf) => CATALOG.filter(c => c.shelf === shelf).map(c => ({ key: 'k' + c.key, code: c.code, name: c.name, industry: c.industry, label: '—', date: '—', catalog: c, cat: catalogCat(c) }));
  const uid = userStorageId(storage); // a storage of the user: the projects saved in it, then the files of its folder (Path to files)
  if (uid) {
    const s = ST.rows(rec, { showHidden: true }).find(x => x.id === uid), root = s && lib ? lib.roots.findIndex(r => samePath(r.dir, s.path)) : -1;
    const files = root < 0 ? [] : folderRows(lib.files.filter(f => f.root === root));
    return [...proj(pv.rows.filter(p => !isDemoGalleryProject(p) && p.storage === uid).sort((a, b) => a.code.localeCompare(b.code))), ...files];
  }
  if (storage === 'my') return proj(pv.rows.filter(p => !isDemoGalleryProject(p) && !ST.rows(rec, { showHidden: false }).some(s => s.id === p.storage)).sort((a, b) => a.code.localeCompare(b.code)));
  if (storage === 'demos') return [...proj(pv.rows.filter(isDemoGalleryProject)), ...cat('demos')];
  return cat('templates');
}

function NavFooterMeta({ row, pv, rec }) {
  const [code, setCode] = useState(row.project.code);
  const [notes, setNotes] = useState(row.cutoff.notes || '');
  const commit = () => {
    const body = code.trim().toUpperCase() !== row.project.code ? { code } : null;
    pv.saveNavMeta(row.project.id, body, row.cutoff.id, notes !== (row.cutoff.notes || '') ? notes : null);
  };
  return (
    <>
      <label>CODE<input className="code" value={code} onChange={(e) => setCode(e.target.value)} onBlur={commit} /></label>
      <label>VER<input readOnly value={row.cutoff.ver} /></label>
      <label>{tr('ws.e4.st_move')}
        <select value={ST.storageOf(rec, row.project)} onChange={(e) => pv.saveNavMeta(row.project.id, { storage: e.target.value }, row.cutoff.id, null)} data-testid="nav-storage-move">
          <option value="">{tr('ws.e4.st_root')}</option>
          {ST.rows(rec).map(s => <option key={s.id} value={s.id}>{' '.repeat(s.depth * 2) + s.name}</option>)}
        </select>
      </label>
      <label className="grow">Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={commit} placeholder="What changed in this version" /></label>
    </>
  );
}

function Navigator({ pv }) {
  const [storage, setStorage] = useState(() => (pv.activeId && pv.rows.some(p => p.id === pv.activeId && isDemoGalleryProject(p)) ? 'demos' : 'my'));
  const [selKey, setSelKey] = useState(pv.activeCutoff ? 'c' + pv.activeCutoff.id : null);
  const [help, setHelp] = useState(false);
  const [rec, setRecState] = useState(() => ST.load()), [showHidden, setShowHidden] = useState(false);
  const [lib, rescan] = useFolderLibrary();
  const [type, setType] = useState('all');
  const [verId, setVerId] = useState(null); // the version file picked in the Ver pane
  const setRec = (r) => { ST.save(r); setRecState(ST.normalize(r)); };
  const every = navRows(pv, storage, rec, lib);
  const rows = type === 'all' ? every : every.filter(r => r.cat === type);
  const sel0 = rows.find(r => r.key === selKey) || null;
  const sel = sel0 && sel0.versions ? { ...sel0, file: (sel0.versions.find(v => v.file.id === verId) || { file: sel0.file }).file } : sel0;
  const openRow = (r, toProject = false) => {
    if (!r) return;
    if (r.catalog) pv.createFrom(r.catalog.key); else if (r.file) pv.openLibraryFile(r.file, toProject); else pv.open(r.project, r.cutoff.id);
    if (rec.closeAuto) pv.setNav(false);
  };
  const pickStorage = (k) => { setStorage(k); setSelKey(null); };
  const pickRow = (r) => { setSelKey(r.key); setVerId(null); };
  const openLabel = pv.activeProject ? pv.activeProject.code + ' · ' + pv.activeCutoff.label : 'nothing';
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && pv.setNav(false)}>
      <div className="projects-navigator" role="dialog" aria-modal="true" aria-label="Projects and documents" data-testid="projects-navigator">
        <h3>Projects and documents</h3>
        <div className="nav-crumb">Projects · {(STORAGES.find(s => s[0] === storage) || [0, (ST.rows(rec, { showHidden: true }).find(s => 'u:' + s.id === storage) || { name: '' }).name])[1]}</div>
        <StorageTools rec={rec} setRec={setRec} storage={storage} setStorage={pickStorage} showHidden={showHidden} setShowHidden={setShowHidden} onFolder={rescan} />
        <div className="nav-body">
          <div className="nav-storages">
            {STORAGES.map(([k, label]) => <button key={k} className={storage === k ? 'active' : ''} onClick={() => pickStorage(k)}>{label}</button>)}
            <StorageTree rec={rec} storage={storage} setStorage={pickStorage} showHidden={showHidden} />
          </div>
          <div className="nav-storages nav-types" data-testid="nav-types">
            <button className={type === 'all' ? 'active' : ''} onClick={() => setType('all')} data-testid="nav-type-all"><span className="lib-cat-name">{tr('ws.e4.st_all_types')}<b>{every.length}</b></span></button>
            {LIB_CATS.map(([k, label, exts]) => (
              <button key={k} className={type === k ? 'active' : ''} onClick={() => setType(k)} data-testid={'nav-type-' + k}>
                <span className="lib-cat-name">{k === 'other' ? tr('ws.e4.st_cat_other') : label}<b>{every.filter(r => r.cat === k).length}</b></span>
                <span className="lib-cat-ext">{k === 'other' ? tr('ws.e4.st_cat_other_ext') : exts}</span>
              </button>
            ))}
          </div>
          <div className="nav-scroll">
            <table className="nav-table">
              <thead><tr><th>CODE</th><th>NAME</th><th>INDUSTRY</th><th>VERSION</th><th>DATA DATE</th><th>{tr('nav.parity').toUpperCase()}</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} className={(r.key === selKey ? 'selected ' : '') + (r.catalog || r.file ? 'catalog' : '')} onClick={() => pickRow(r)} onDoubleClick={() => openRow(r.key === selKey ? sel : r)} data-testid={r.versions ? 'nav-code-' + r.code : r.file ? 'nav-file-' + r.file.name : undefined}>
                    <td className="mono">{r.code}</td><td title={r.file ? r.file.rel : undefined}>{r.name}</td><td>{r.industry}</td><td>{r.label}</td><td className="mono">{r.date}</td><td><ParityBadge parity={r.cutoff && r.cutoff.parity} applicable={!!r.cutoff} /></td>
                  </tr>
                ))}
                {!rows.length ? <tr><td colSpan={6} style={{ color: 'var(--text-dim)' }}>No projects here yet. Open a Template or Demo to create one.</td></tr> : null}
              </tbody>
            </table>
          </div>
          {sel && sel.versions ? (
            <div className="nav-scroll nav-vers" data-testid="nav-versions">
              <table className="nav-table">
                <thead><tr><th>VER</th><th>DATE</th></tr></thead>
                <tbody>
                  {sel.versions.map(v => (
                    <tr key={v.file.id} className={v.file.id === sel.file.id ? 'selected' : ''} onClick={() => setVerId(v.file.id)} onDoubleClick={() => openRow({ ...sel, file: v.file })} data-testid={'nav-ver-' + v.ver}>
                      <td className="mono">{v.ver}</td><td className="mono">{fileDate(v.file)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
        <div className="nav-foot">
          {sel && sel.file ? <div className="nav-help mono" data-testid="nav-file-path">{[(lib.roots[sel.file.root] || {}).dir, sel.file.rel].join('/')} · {fmtSize(sel.file.size)}</div> : sel && sel.cutoff ? <NavFooterMeta key={sel.key + ':' + sel.project.code} row={sel} pv={pv} rec={rec} /> : (
            <div className="nav-help">{help
              ? 'Rows are project × version. Double-click opens. Save version copies the selected version (the open one: your current edits) forward 7 days. Catalog rows open as a copy.'
              : 'Open ' + openLabel + '. Select a My-projects row to edit code and notes.'}</div>
          )}
        </div>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="row-actions">
          <button className="dc-btn ghost" disabled={!sel || !sel.cutoff} onClick={() => pv.saveVersion(sel.cutoff.id).then(c => c && setSelKey('c' + c.id))}>Save version</button>
          <button className="dc-btn ghost" data-testid="import-as-version" disabled={!sel || !sel.cutoff} onClick={() => pv.importVersionClick(sel.cutoff.id)} title={tr('projects.import_version_hint')}>{tr('projects.import_version')}</button>
          <button className="dc-btn ghost" data-testid="version-export-xer" disabled={!sel || !sel.cutoff} onClick={() => pv.exportXer(sel.cutoff.id, sel.project.id)}>{tr('export.p6_title')}</button>
          <button className="dc-btn danger" disabled={!sel || !sel.cutoff} onClick={() => pv.askDelete(sel.project)}>Delete</button>
          {sel && sel.file ? <button className="dc-btn ghost" onClick={() => openRow(sel, true)} title={tr('ws.e4.st_to_my_tip')} data-testid="nav-file-to-my">{tr('ws.e4.st_to_my')}</button> : null}
          <button className="dc-btn primary" disabled={!sel || (!!sel.file && !OPENABLE.test(sel.file.name))} onClick={() => openRow(sel)} data-testid="nav-open">Open</button>
          <button className="dc-btn ghost" onClick={() => pv.setNav(false)}>Close</button>
          <button className="dc-btn ghost" onClick={() => { setSelKey(null); setHelp(h => !h); }}>Help</button>
        </div>
      </div>
    </div>
  );
}

// Parent proposal (PRD US-EN01): the imported file shares most activity IDs with a library project, so it is offered as the
// next update of that project (no slot) or, if the user says so, a new project (a slot). Answer through pv.chooseParent.
function ParentPrompt({ pv }) {
  const f = pv.parentFor;
  const pct = Math.round(f.ratio * 100);
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label={tr('projects.parent_title')} data-testid="parent-prompt">
        <h3>{tr('projects.parent_title')}</h3>
        <p data-testid="parent-prompt-text">{tr('projects.parent_text', { name: f.projectName, shared: f.shared.toLocaleString('en-US'), total: f.total.toLocaleString('en-US'), pct, next: f.next })}</p>
        <p className="cap" style={{ fontSize: 11.5 }}>{f.blocked ? tr(f.blocked === 'archived' ? 'projects.parent_blocked_archived' : 'projects.parent_blocked_readonly', { name: f.projectName }) : tr('projects.parent_no_slot')}</p>
        <div className="actions">
          <button className="dc-btn ghost" data-testid="parent-cancel" onClick={() => pv.chooseParent('cancel')}>{tr('projects.parent_cancel')}</button>
          <button className="dc-btn" data-testid="parent-new" onClick={() => pv.chooseParent('new')}>{tr('projects.parent_new')}</button>
          <button className="dc-btn primary" data-testid="parent-attach" disabled={!!f.blocked} onClick={() => pv.chooseParent('attach')} autoFocus>{tr('projects.parent_attach', { next: f.next })}</button>
        </div>
      </div>
    </div>
  );
}

// Dialog stack, rendered once at the app root. Top of stack wins Esc (App.onKeyDown).
export function ProjectsDialogs({ pv }) {
  return (
    <div className="ydcs">
      <input type="file" ref={pv.projFileRef} accept=".sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.xlsx,.xlsm,.csv,.CSV" onChange={pv.onProjFile} style={{ display: 'none' }} data-testid="project-import-input" />
      {pv.navOpen ? <Navigator pv={pv} /> : null}
      {pv.newOpen ? <NewProjectModal pv={pv} /> : null}
      {pv.propsOpen && pv.activeCutoff ? <VersionProperties key={pv.activeCutoff.id} pv={pv} /> : null}
      {pv.tourFor ? <TourPrompt pv={pv} /> : null}
      {pv.demoLoading ? <div className="dialog" role="status" aria-live="polite" data-testid="demo-loading" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 60, maxWidth: 360 }}>{tr('projects.demo_loading', { name: pv.demoLoading })}<progress style={{ display: 'block', width: '100%', marginTop: 8 }} aria-label={tr('projects.demo_loading', { name: pv.demoLoading })} /></div> : null}
      {pv.deleteFor ? <DeleteConfirm key={pv.deleteFor.id} pv={pv} /> : null}
      {pv.parentFor ? <ParentPrompt pv={pv} /> : null}
    </div>
  );
}

// Topbar version picker (select · Properties · Save version), shown while a saved project is open.
export function VersionPicker({ pv }) {
  const ro = useViewOnly(); // F74 viewer mode
  const p = pv.activeProject, c = pv.activeCutoff;
  if (!p || !c) return null;
  return (
    <div className="ydcs cutoff-picker" data-testid="version-picker">
      <span className="lbl">Version</span>
      <span className="code">{p.code}</span>
      <select value={c.id} onChange={(e) => pv.open(p, Number(e.target.value))} aria-label="Version">
        {sortByDate(p.cutoffs).map(x => <option key={x.id} value={x.id}>{x.label} · {fmtDate(x.cutoff_date)}</option>)}
      </select>
      <button className="dc-btn ghost compact" onClick={() => pv.setProps(true)}>Properties</button>
      <button className="dc-btn ghost compact" onClick={() => pv.saveVersion(c.id)} disabled={ro} title={viewOnlyTitle(ro, 'save-version') || 'Snapshot the current schedule as a new version'}>Save version</button>
      <button className="dc-btn ghost compact" data-testid="picker-export-xer" onClick={() => pv.exportXer(c.id, p.id)}>{tr('export.p6_title')}</button>
    </div>
  );
}
