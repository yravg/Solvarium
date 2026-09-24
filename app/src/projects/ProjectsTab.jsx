import React, { useState } from 'react';
import './projects.css';
import { CATALOG, isTutorial, isDemoGalleryProject, latestCutoff, fmtDate, ago } from './store.js';

// ClientC Offshore Project Library — loaded from /data/*.json
export const LIBRARY_PROJECTS = [
  {
    key: 'clienta-ti',
    url: '/data/clienta-ti.json',
    embedKey: 'lib_clienta',
    code: 'ClientA-TI',
    name: 'ClientA T&I — Jacket + Topside EPCI',
    industry: 'Offshore EPCI',
    client: 'Operator',
    tags: 'Operator | T&I | ClientA',
    icon: '⚓',
    desc: '308 activities — jacket load-out, tow, upending, piling, topside lift, HUC. Source: ClientA-REV B2.xer',
  },
  {
    key: 'clientb',
    url: '/data/clientb.json',
    embedKey: 'lib_clientb',
    code: 'ClientB-WHP',
    name: 'ClientB Field Ph1E — WHP Installation',
    industry: 'Offshore EPCI',
    client: 'Operator',
    tags: 'Operator | WHP | ClientB',
    icon: '🛢️',
    desc: '3108 activities — wellhead platform install, tie-in spools, flowline lay, HUC. Source: ClientB Rev.C1_FINAL_WHP.xer',
  },
  {
    key: 'clientd-ph7',
    url: '/data/clientd-ph7.json',
    embedKey: 'lib_clientd',
    code: 'ClientD-PH7',
    name: 'ClientD Phase 7 — Platform Modification',
    industry: 'Offshore EPCI',
    client: 'Operator',
    tags: 'ClientD | HUC | Ph7',
    icon: '🏗️',
    desc: '1211 activities — scaffold, piping mods, module lift, E&I HUC. Source: ClientD7T&I_2412.xer',
  },
];

// Views of the one projects collection (pv.rows). App owns rows + handlers (see App.projVals).

const sortByDate = (cs) => [...(cs || [])].sort((a, b) => b.cutoff_date.localeCompare(a.cutoff_date) || b.ver - a.ver);
const keyOpen = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

function SavedCard({ p, pv, demo }) {
  const last = latestCutoff(p);
  const acts = last ? last.activity_count : 0;
  const second = [p.location, p.contract_no].filter(Boolean).join(' · ');
  const cls = ['project-card', demo ? 'demo' : '', isTutorial(p) ? 'tutorial' : '', pv.activeId === p.id ? 'selected' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role="button" tabIndex={0} onClick={() => pv.requestOpen(p)} onKeyDown={keyOpen(() => pv.requestOpen(p))} data-testid={'project-card-' + p.code}>
      <div className="project-card-top">
        <div><div className="project-name">{p.name}</div><div className="project-industry">{p.industry || '—'}</div></div>
        <span className="project-chip">{p.code}</span>
      </div>
      <div className="project-meta">{acts} activities · {p.cutoffs.length} version{p.cutoffs.length === 1 ? '' : 's'} · {last ? last.label + ' ' + fmtDate(last.cutoff_date) : 'no version'}</div>
      {second ? <div className="project-meta">{second}</div> : null}
      <div className="project-card-foot">
        <span>edited {ago(p.updated_at)}</span>
        <span className="links">
          <button className="linkish" onClick={stop(() => pv.duplicate(p))}>Duplicate</button>
          <button className="linkish danger" onClick={stop(() => pv.askDelete(p))}>Delete</button>
        </span>
      </div>
    </div>
  );
}

function CatalogCard({ c, pv }) {
  const cls = ['project-card', c.shelf === 'demos' ? 'demo' : 'template', c.tutorial ? 'tutorial' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role="button" tabIndex={0} onClick={() => pv.createFrom(c.key)} onKeyDown={keyOpen(() => pv.createFrom(c.key))} data-testid={'catalog-card-' + c.code}>
      <div className="project-card-top">
        <div><div className="project-name">{c.name}</div><div className="project-industry">{c.industry}</div></div>
        <span className="project-chip">{c.code}</span>
      </div>
      <div className="project-meta">{c.desc}</div>
      <div className="project-card-foot"><span>{c.shelf === 'demos' ? 'catalog · opens a copy' : c.key === 'blank' ? 'new · 1 empty version' : 'catalog · opens a copy with tour'}</span></div>
    </div>
  );
}

function LibraryCard({ g, pv }) {
  const [loading, setLoading] = useState(false);
  const handle = async () => {
    if (loading || !pv.createFromLibrary) return;
    setLoading(true);
    try { await pv.createFromLibrary(g); } finally { setLoading(false); }
  };
  return (
    <div className="project-card template" role="button" tabIndex={0} onClick={handle} onKeyDown={keyOpen(handle)} data-testid={'lib-card-' + g.code} style={{ opacity: loading ? 0.6 : 1 }}>
      <div className="project-card-top">
        <div>
          <div className="project-name">{g.icon} {g.name}</div>
          <div className="project-industry">{g.industry}</div>
        </div>
        <span className="project-chip">{g.code}</span>
      </div>
      <div className="project-meta">{g.tags}</div>
      <div className="project-meta">{g.desc}</div>
      <div className="project-card-foot"><span>{loading ? 'Loading…' : 'ClientC library · opens a copy'}</span></div>
    </div>
  );
}

export function ProjectsHome({ pv }) {
  const mine = pv.rows.filter(p => !isDemoGalleryProject(p)).sort((a, b) => a.code.localeCompare(b.code));
  const demos = pv.rows.filter(isDemoGalleryProject);
  const open = pv.rows.find(p => p.id === pv.activeId);
  return (
    <div className="ydcs ydcs-page">
      <div className="projects-home">
        <div className="projects-home-head">
          <div>
            <h2>Projects</h2>
            <p className="projects-sub">{mine.length} my · {demos.length} demos · versions are data-date snapshots · {open ? 'open ' + open.code : 'none open'}</p>
          </div>
          <div className="projects-actions">
            <button className="dc-btn ghost" onClick={() => pv.setNav(true)} data-testid="projects-nav-open">Projects &amp; documents</button>
            <button className="dc-btn ghost" onClick={pv.importClick} title=".xer · Spider .json · .xlsx / .xlsm · PSPLIB .sm">Import</button>
            <button className="dc-btn primary" onClick={() => pv.setNew(true)}>+ New project</button>
          </div>
        </div>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <h3>My projects</h3>
        {mine.length ? (
          <div className="projects-grid">{mine.map(p => <SavedCard key={p.id} p={p} pv={pv} />)}</div>
        ) : (
          <div className="projects-empty">No saved projects yet. Create a blank project, import a schedule, or open a Demo.</div>
        )}
        <h3>Templates</h3>
        <div className="projects-grid">{CATALOG.filter(c => c.shelf === 'templates').map(c => <CatalogCard key={c.key} c={c} pv={pv} />)}</div>
        <h3>ClientC Projects</h3>
        <p className="projects-lead">Contractor offshore schedules imported from real P6 XER files. Opening one saves a copy to My Projects.</p>
        <div className="projects-grid">{LIBRARY_PROJECTS.map(g => <LibraryCard key={g.key} g={g} pv={pv} />)}</div>
        <h3>Demos</h3>
        <p className="projects-lead">Sample schedules: a construction job and PSPLIB benchmarks. Opening one clones it; the catalog stays read-only.</p>
        <div className="projects-grid">
          {demos.map(p => <SavedCard key={p.id} p={p} pv={pv} demo />)}
          {CATALOG.filter(c => c.shelf === 'demos').map(c => <CatalogCard key={c.key} c={c} pv={pv} />)}
        </div>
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
          <label className="project-card template" tabIndex={0} onKeyDown={keyOpen(pv.importClick)} onClick={(e) => { e.preventDefault(); pv.importClick(); }}>
            <div className="project-card-top"><div><div className="project-name">Import schedule</div><div className="project-industry">XER · Spider JSON · XLSX · SM</div></div><span className="project-chip">FILE</span></div>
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
function navRows(pv, storage) {
  const proj = (ps) => ps.flatMap(p => sortByDate(p.cutoffs).map(c => ({ key: 'c' + c.id, code: p.code, name: p.name, industry: p.industry, label: c.label, date: fmtDate(c.cutoff_date), project: p, cutoff: c })));
  const cat = (shelf) => CATALOG.filter(c => c.shelf === shelf).map(c => ({ key: 'k' + c.key, code: c.code, name: c.name, industry: c.industry, label: '—', date: '—', catalog: c }));
  if (storage === 'my') return proj(pv.rows.filter(p => !isDemoGalleryProject(p)).sort((a, b) => a.code.localeCompare(b.code)));
  if (storage === 'demos') return [...proj(pv.rows.filter(isDemoGalleryProject)), ...cat('demos')];
  return cat('templates');
}

function NavFooterMeta({ row, pv }) {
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
      <label className="grow">Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={commit} placeholder="What changed in this version" /></label>
    </>
  );
}

function Navigator({ pv }) {
  const [storage, setStorage] = useState(() => (pv.activeId && pv.rows.some(p => p.id === pv.activeId && isDemoGalleryProject(p)) ? 'demos' : 'my'));
  const [selKey, setSelKey] = useState(pv.activeCutoff ? 'c' + pv.activeCutoff.id : null);
  const [help, setHelp] = useState(false);
  const rows = navRows(pv, storage);
  const sel = rows.find(r => r.key === selKey) || null;
  const openRow = (r) => { if (!r) return; if (r.catalog) pv.createFrom(r.catalog.key); else pv.open(r.project, r.cutoff.id); pv.setNav(false); };
  const openLabel = pv.activeProject ? pv.activeProject.code + ' · ' + pv.activeCutoff.label : 'nothing';
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && pv.setNav(false)}>
      <div className="projects-navigator" role="dialog" aria-modal="true" aria-label="Projects and documents" data-testid="projects-navigator">
        <h3>Projects and documents</h3>
        <div className="nav-crumb">Projects · {STORAGES.find(s => s[0] === storage)[1]}</div>
        <div className="nav-body">
          <div className="nav-storages">
            {STORAGES.map(([k, label]) => <button key={k} className={storage === k ? 'active' : ''} onClick={() => { setStorage(k); setSelKey(null); }}>{label}</button>)}
          </div>
          <div className="nav-scroll">
            <table className="nav-table">
              <thead><tr><th>CODE</th><th>NAME</th><th>INDUSTRY</th><th>VERSION</th><th>DATA DATE</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} className={(r.key === selKey ? 'selected ' : '') + (r.catalog ? 'catalog' : '')} onClick={() => setSelKey(r.key)} onDoubleClick={() => openRow(r)}>
                    <td className="mono">{r.code}</td><td>{r.name}</td><td>{r.industry}</td><td>{r.label}</td><td className="mono">{r.date}</td>
                  </tr>
                ))}
                {!rows.length ? <tr><td colSpan={5} style={{ color: 'var(--text-dim)' }}>No projects here yet. Open a Template or Demo to create one.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        <div className="nav-foot">
          {sel && !sel.catalog ? <NavFooterMeta key={sel.key + ':' + sel.project.code} row={sel} pv={pv} /> : (
            <div className="nav-help">{help
              ? 'Rows are project × version. Double-click opens. Save version copies the selected version (the open one: your current edits) forward 7 days. Catalog rows open as a copy.'
              : 'Open ' + openLabel + '. Select a My-projects row to edit code and notes.'}</div>
          )}
        </div>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="row-actions">
          <button className="dc-btn ghost" disabled={!sel || !!sel.catalog} onClick={() => pv.saveVersion(sel.cutoff.id).then(c => c && setSelKey('c' + c.id))}>Save version</button>
          <button className="dc-btn danger" disabled={!sel || !!sel.catalog} onClick={() => pv.askDelete(sel.project)}>Delete</button>
          <button className="dc-btn primary" disabled={!sel} onClick={() => openRow(sel)}>Open</button>
          <button className="dc-btn ghost" onClick={() => pv.setNav(false)}>Close</button>
          <button className="dc-btn ghost" onClick={() => { setSelKey(null); setHelp(h => !h); }}>Help</button>
        </div>
      </div>
    </div>
  );
}

// Dialog stack, rendered once at the app root. Top of stack wins Esc (App.onKeyDown).
export function ProjectsDialogs({ pv }) {
  return (
    <div className="ydcs">
      <input type="file" ref={pv.projFileRef} accept=".sm,.SM,.txt,.xer,.XER,.json,.xlsx,.xlsm" onChange={pv.onProjFile} style={{ display: 'none' }} data-testid="project-import-input" />
      {pv.navOpen ? <Navigator pv={pv} /> : null}
      {pv.newOpen ? <NewProjectModal pv={pv} /> : null}
      {pv.propsOpen && pv.activeCutoff ? <VersionProperties key={pv.activeCutoff.id} pv={pv} /> : null}
      {pv.tourFor ? <TourPrompt pv={pv} /> : null}
      {pv.deleteFor ? <DeleteConfirm key={pv.deleteFor.id} pv={pv} /> : null}
    </div>
  );
}

// Topbar version picker (select · Properties · Save version), shown while a saved project is open.
export function VersionPicker({ pv }) {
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
      <button className="dc-btn ghost compact" onClick={() => pv.saveVersion(c.id)} title="Snapshot the current schedule as a new version">Save version</button>
    </div>
  );
}
