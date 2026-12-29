import { bestEffort } from '../util/safe.js';
import React, { useState, useEffect, type Dispatch, type SetStateAction, type PointerEvent as ReactPointerEvent } from 'react';
import { navRect, clampFloat, readNavWin, NAV_WIN_KEY, DEFAULT_NAV_WIN } from './navWindow.ts';
import './projects.css';
import * as ST from './storages.ts';
import { StorageTree, StorageTools, userStorageId } from './StorageBar.tsx';
import { CATALOG, isDemoGalleryProject, fmtDate, nextPeriod, versionLabel, latestCutoff } from './store.ts';
import ParityBadge from './ParityBadge.tsx';
import { tr } from '../i18n/index.js';
import { isChosenDemo } from './demo.ts';
import { shapeLibrary, projectCat, samePath } from './libraryCats.ts';
import { ProfileChoice } from '../views/SpiderBits.tsx';
import { useViewOnly, viewOnlyTitle } from '../workspace/shell/ViewerBanner.jsx';
import { G } from '../workspace/shell/glyphs.jsx';
import { keyActivate } from '../util/keyActivate.ts';
import { isDemoSandbox } from './account.ts';

export type LibCatEntry = readonly [string, string, string];

export interface ThumbProps {
  kind: string;
  seed?: number;
}

export interface ProjectsDialogsProps {
  pv: Record<string, any>;
}

// Project folders (library.mjs): the categories, grouped by the origin of the import file. The shelf itself is FolderLibrary.jsx.
export const LIB_CATS: readonly LibCatEntry[] = [['p6', 'P6', '.xer'], ['excel', 'Excel', '.xlsx · .xlsm · .xlsb'], ['spider', 'SDPM Layout', '.json · .sprj'], ['psplib', 'PSPLIB', '.sm · PSPLIB .xer'], ['other', 'Other files', 'decks, mail, archives']];
export const OPENABLE = /\.(xer|sprj|sm|json|xlsx|xlsm|xml|p6xml)$/i;
export const fmtSize = (n: number): string => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

const Glyph = G as (props: { n: string; s?: number; style?: any; cls?: string }) => React.ReactElement;
const ProfileChoiceComp = ProfileChoice as (props: any) => React.ReactElement;
// served: null while asking, true with the dev server's /api/library, false without it (pick a folder instead).
export function useFolderLibrary(): [Record<string, any> | null, () => void, boolean | null, Dispatch<SetStateAction<Record<string, any> | null>>] {
  const [lib, setLib] = useState<Record<string, any> | null>(null);
  const [served, setServed] = useState<boolean | null>(null);
  const [scan, setScan] = useState(0);
  useEffect(() => {
    if (isDemoSandbox()) { setServed(false); return; }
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

// Views of the one projects collection (pv.rows). App owns rows + handlers (see App.projVals).

const sortByDate = (cs: Record<string, any>[] | null | undefined): Record<string, any>[] => [...(cs || [])].sort((a, b) => b.cutoff_date.localeCompare(a.cutoff_date) || b.ver - a.ver);
const keyOpen = (fn: () => void) => (e: React.KeyboardEvent): void => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

// Rows carry `cat` (the Project folders categories): the import kind of a project, the extension of a file, the source of a catalog entry.
export const catalogCat = (c: Record<string, any>): string => (c.spiderJson ? 'spider' : c.sm || c.location === 'PSPLIB' ? 'psplib' : 'other');

// Schematic preview on a card, one drawing per source type. It shows the kind of file, never the schedule's data; `seed` only varies the shape.
export const seedOf = (s: unknown): number => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);
const NET: readonly [number, number][] = [[14, 36], [52, 16], [52, 56], [96, 36], [136, 16], [136, 56]], NET_EDGES: readonly [number, number][] = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5]];
export function Thumb({ kind, seed = 0 }: ThumbProps): React.ReactElement {
  const body = kind === 'blank' ? <><circle cx="80" cy="36" r="17" className="dash" /><path d="M80 29v14M73 36h14" className="line" /></>
    : kind === 'psplib' ? <>{NET_EDGES.map(([p, q]) => <path key={p + '-' + q} d={'M' + NET[p] + 'L' + NET[q]} className="line" />)}{NET.map((n, i) => <circle key={i} cx={n[0]} cy={n[1]} r="5" className={i === seed % 6 ? 'on' : ''} />)}</>
      : kind === 'excel' ? [0, 1, 2, 3, 4].map(r => [0, 1, 2, 3, 4, 5].map(c => <rect key={r + '-' + c} x={20 + c * 20} y={8 + r * 12} width="19" height="11" className={(r * 6 + c + seed) % 9 === 0 ? 'on' : 'cell'} />))
        : [0, 1, 2, 3, 4].map(i => { const x = 8 + ((seed * (i + 2)) % 13) + i * 15, w = 22 + ((seed * (i + 5)) % 34); return <rect key={i} x={x} y={8 + i * 11} width={Math.min(w, 152 - x)} height="6" rx="1" className={i === seed % 5 ? 'on' : ''} />; });
  return <svg className="thumb" viewBox="0 0 160 72" aria-hidden="true">{body}</svg>;
}

function CatalogCard({ c, pv }: { c: Record<string, any>; pv: Record<string, any> }): React.ReactElement {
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

function NewProjectModal({ pv }: { pv: Record<string, any> }): React.ReactElement {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && pv.setNew(false)}>
      <div className="projects-modal" role="dialog" aria-modal="true" aria-label="New project">
        <h3>New project</h3>
        <p className="lead">Opening Tutorial or Demo clones the catalog into Demos. The original catalog is not edited.</p>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="projects-grid">
          {CATALOG.map((c: Record<string, any>) => <CatalogCard key={c.key} c={c} pv={pv} />)}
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

const TourGroup = ({ pv, title, sub, watch, practise }: { pv: Record<string, any>; title: string; sub: string; watch: string; practise: string }) => (
    <div className="tour-group">
      <div><b>{title}</b><span>{sub}</span></div>
      <div className="btns">
        <button className="dc-btn primary compact" onClick={() => pv.onTour(watch)}>Watch</button>
        <button className="dc-btn compact" onClick={() => pv.onTour(practise)}>Practise</button>
      </div>
    </div>
  );

function TourPrompt({ pv }: { pv: Record<string, any> }): React.ReactElement {
  const p = pv.tourFor;
  return (
    <div className="overlay">
      <div className="dialog tour" role="dialog" aria-modal="true">
        <h3>Take a tour of {p.code}?</h3>
        <p>{p.name}. Watch plays a guided walkthrough; Practise opens the tool to try it yourself.</p>
        <TourGroup pv={pv} title="Tour general" sub="Watch: Simulate tour · Practise: ask the Agent" watch="general-watch" practise="general-practise" />
        <TourGroup pv={pv} title="Tour for planner" sub="Watch: How it works · Practise: Gantt" watch="planner-watch" practise="planner-practise" />
        <div className="actions"><button className="dc-btn ghost" onClick={() => pv.onTour('open')}>Just open</button></div>
      </div>
    </div>
  );
}

function DeleteConfirm({ pv }: { pv: Record<string, any> }): React.ReactElement {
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

function VersionProperties({ pv }: { pv: Record<string, any> }): React.ReactElement {
  const c = pv.activeCutoff;
  const [label, setLabel] = useState<string>(c.label);
  const [date, setDate] = useState<string>(c.cutoff_date);
  const [notes, setNotes] = useState<string>(c.notes || '');
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true">
        <h3>Version properties</h3>
        <p>Any data date. Save stores edits in this version; use New update to start a new period.</p>
        <label>Label<input value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label>Data date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {pv.calc && pv.calc.canSwitch ? (
          <div data-testid="props-calc" style={{ margin: '8px 0 4px' }}>
            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>{tr('spider.props_profile')}</div>
            <ProfileChoiceComp s={pv.calc} testid="props-profile" />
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

function NewUpdateModal({ pv }: { pv: Record<string, any> }): React.ReactElement {
  const { project: p, cutoff: c } = pv.newUpdateFor;
  const maxVer = Math.max(0, ...(p.cutoffs || []).map((x: Record<string, any>) => x.ver || 0));
  const latest = latestCutoff(p) || c;
  const baseDate = latest.cutoff_date > c.cutoff_date ? latest.cutoff_date : c.cutoff_date;
  const [date, setDate] = useState<string>(() => nextPeriod(baseDate));
  const [label, setLabel] = useState<string>(() => versionLabel(maxVer + 1));
  const [notes, setNotes] = useState('');
  const taken = (p.cutoffs || []).some((x: Record<string, any>) => x.cutoff_date === date);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !taken;
  const submit = () => { if (valid) pv.newUpdate(c.id, { cutoff_date: date, label: label.trim() || versionLabel(maxVer + 1), notes }); };
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label={tr('ws.pj.new_update')} data-testid="new-update-dialog">
        <h3>{tr('ws.pj.new_update')}</h3>
        <p>Start a new update from {c.label} ({fmtDate(c.cutoff_date)}) with its own data date.</p>
        <label>Data date<input type="date" data-testid="new-update-date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        {taken ? <div className="error" data-testid="new-update-date-err">A version already uses {date}. Pick another date.</div> : null}
        <label>Label<input data-testid="new-update-label" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label>Notes<input data-testid="new-update-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional update notes" /></label>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="actions">
          <button type="button" className="dc-btn ghost" data-testid="new-update-cancel" onClick={pv.cancelNewUpdate}>Cancel</button>
          <button type="button" className="dc-btn primary" data-testid="new-update-submit" disabled={!valid} onClick={submit}>{tr('ws.pj.new_update')}</button>
        </div>
      </div>
    </div>
  );
}

const STORAGES: readonly [string, string][] = [['my', 'My projects'], ['templates', 'Templates'], ['demos', 'Demos']];
// The files of a storage folder as Spider lists them: CODE.VER.sprj (and .sdoc) are one row per code with its versions; settings (.ini) are not listed.
const VER_FILE = /^(.+)\.(\d+)\.(sprj|sdoc|json)$/i;
const fileDate = (f: Record<string, any>): string => fmtDate(new Date(f.mtime).toISOString().slice(0, 10));
function folderRows(files: Record<string, any>[]): Record<string, any>[] {
  const groups = new Map<string, Record<string, any>>(), out: Record<string, any>[] = [];
  for (const f of files) {
    if (/\.ini$/i.test(f.name)) continue;
    const m = VER_FILE.exec(f.name), dir = f.rel.slice(0, f.rel.length - f.name.length);
    if (!m) { out.push({ key: 'f' + f.id, code: f.name.replace(/\.[^.]*$/, ''), name: f.rel, file: f, cat: f.cat }); continue; }
    const k = dir + m[1];
    if (!groups.has(k)) {
      const g = { key: 'g' + f.root + ':' + k, code: (dir ? dir : '') + m[1], cat: f.cat, versions: [] as Record<string, any>[] };
      groups.set(k, g);
      out.push(g);
    }
    groups.get(k)!.versions.push({ ver: Number(m[2]), file: f });
  }
  for (const r of out) {
    if (r.versions) {
      r.versions.sort((a: Record<string, any>, b: Record<string, any>) => a.ver - b.ver);
      r.file = r.versions.reduce((a: Record<string, any>, b: Record<string, any>) => (b.file.mtime > a.file.mtime ? b : a)).file; // the latest saved, as Spider selects it
      r.name = tr('ws.e4.st_versions', { n: r.versions.length });
    }
    Object.assign(r, { industry: (LIB_CATS.find(c => c[0] === r.cat) || [])[1], label: r.versions ? (VER_FILE.exec(r.file.name) || [])[2] : tr('ws.e4.st_file'), date: fileDate(r.file) });
  }
  return out;
}
function navRows(pv: Record<string, any>, storage: string, rec: ST.StorageRecord, lib: Record<string, any> | null): Record<string, any>[] {
  const proj = (ps: Record<string, any>[]) => ps.flatMap(p => sortByDate(p.cutoffs).map(c => ({ key: 'c' + c.id, code: p.code, name: p.name, industry: p.industry, label: c.label, date: fmtDate(c.cutoff_date), project: p, cutoff: c, cat: projectCat(p as any) })));
  const cat = (shelf: string) => CATALOG.filter((c: Record<string, any>) => c.shelf === shelf).map((c: Record<string, any>) => ({ key: 'k' + c.key, code: c.code, name: c.name, industry: c.industry, label: '—', date: '—', catalog: c, cat: catalogCat(c) }));
  const uid = userStorageId(storage); // a storage of the user: the projects saved in it, then the files of its folder (Path to files)
  if (uid) {
    const s = ST.rows(rec, { showHidden: true }).find(x => x.id === uid), root = s && lib ? lib.roots.findIndex((r: Record<string, any>) => samePath(r.dir, s.path)) : -1;
    const files = root < 0 ? [] : folderRows(lib!.files.filter((f: Record<string, any>) => f.root === root));
    return [...proj(pv.rows.filter((p: Record<string, any>) => !isDemoGalleryProject(p) && p.storage === uid).sort((a: Record<string, any>, b: Record<string, any>) => a.code.localeCompare(b.code))), ...files];
  }
  if (storage === 'my') return proj(pv.rows.filter((p: Record<string, any>) => !isDemoGalleryProject(p) && !ST.rows(rec, { showHidden: false }).some(s => s.id === p.storage)).sort((a: Record<string, any>, b: Record<string, any>) => a.code.localeCompare(b.code)));
  if (storage === 'demos') return [...proj(pv.rows.filter(isDemoGalleryProject)), ...cat('demos')];
  return cat('templates');
}

function NavFooterMeta({ row, pv, rec }: { row: Record<string, any>; pv: Record<string, any>; rec: ST.StorageRecord }): React.ReactElement {
  const [code, setCode] = useState<string>(row.project.code);
  const [notes, setNotes] = useState<string>(row.cutoff.notes || '');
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
          {ST.rows(rec).map(s => <option key={s.id} value={s.id}>{'\u00a0'.repeat(s.depth * 2) + s.name}</option>)}
        </select>
      </label>
      <label className="grow">Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={commit} placeholder="What changed in this version" /></label>
    </>
  );
}

function Navigator({ pv }: { pv: Record<string, any> }): React.ReactElement {
  const [storage, setStorage] = useState<string>(() => (pv.activeId && pv.rows.some((p: Record<string, any>) => p.id === pv.activeId && isDemoGalleryProject(p)) ? 'demos' : 'my'));
  const [selKey, setSelKey] = useState<string | null>(pv.activeCutoff ? 'c' + pv.activeCutoff.id : null);
  const [help, setHelp] = useState(false);
  const [rec, setRecState] = useState<ST.StorageRecord>(() => ST.load()), [showHidden, setShowHidden] = useState(false);
  const [lib, rescan] = useFolderLibrary();
  const [type, setType] = useState('all');
  const [verId, setVerId] = useState<string | null>(null); // the version file picked in the Ver pane
  const setRec = (r: Record<string, any>) => { ST.save(r as any); setRecState(ST.normalize(r as any)); };
  const every = navRows(pv, storage, rec, lib);
  const rows = type === 'all' ? every : every.filter(r => r.cat === type);
  const sel0 = rows.find(r => r.key === selKey) || null;
  const sel: any = sel0 && sel0.versions ? { ...sel0, file: (sel0.versions.find((v: Record<string, any>) => v.file.id === verId) || { file: sel0.file }).file } : sel0;
  const openRow = (r: Record<string, any> | null, toProject = false) => {
    if (!r) return;
    if (r.catalog) pv.createFrom(r.catalog.key); else if (r.file) pv.openLibraryFile(r.file, toProject); else pv.open(r.project, r.cutoff.id);
    if (rec.closeAuto) pv.setNav(false);
  };
  const pickStorage = (k: string) => { setStorage(k); setSelKey(null); };
  const pickRow = (r: Record<string, any>) => { setSelKey(r.key); setVerId(null); };
  const [win, setWinState] = useState(() => { try { return readNavWin(localStorage.getItem(NAV_WIN_KEY)); } catch { return DEFAULT_NAV_WIN; } });
  const setWin = (w: typeof DEFAULT_NAV_WIN) => { setWinState(w); try { localStorage.setItem(NAV_WIN_KEY, JSON.stringify(w)); } catch (e) { bestEffort('blocked storage: the window still works, only unremembered')(e); } };
  const view = () => ({ width: window.innerWidth, height: window.innerHeight });
  const rect = navRect(win.mode, win.float, view());
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (win.mode !== 'float' || (e.target as HTMLElement).closest('button')) return;
    const x = e.clientX || 0, y = e.clientY || 0, f = rect, el = e.currentTarget.parentElement!;
    let last = f;
    const move = (m: PointerEvent) => { last = clampFloat({ ...f, left: f.left + m.clientX - x, top: f.top + m.clientY - y }, view()); el.style.left = last.left + 'px'; el.style.top = last.top + 'px'; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setWin({ ...win, float: last }); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const openLabel = pv.activeProject ? pv.activeProject.code + ' · ' + pv.activeCutoff.label : 'nothing';
  return (
    <div className="projects-navigator nav-window" style={rect as unknown as React.CSSProperties} data-mode={win.mode} role="dialog" aria-modal="false" aria-label="Projects and documents" data-testid="projects-navigator">
        <div className="nav-title" onPointerDown={drag}>
          <h3>Projects and documents</h3>
          {([['left', 'Dock left', '◧'], ['right', 'Dock right', '◨'], ['max', 'Maximize', '▢'], ['float', 'Float', '▭']] as const).map(([m, label, g]) => (
            <button key={m} type="button" className="dc-btn ghost compact" aria-label={label} title={label} aria-pressed={win.mode === m} onClick={() => setWin({ ...win, mode: m })} data-testid={'nav-win-' + m}>{g}</button>
          ))}
        </div>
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
                  <tr key={r.key} className={(r.key === selKey ? 'selected ' : '') + (r.catalog || r.file ? 'catalog' : '')} onClick={() => pickRow(r)} onDoubleClick={() => openRow(r.key === selKey ? sel : r)} data-testid={r.versions ? 'nav-code-' + r.code : r.file ? 'nav-file-' + r.file.name : undefined} tabIndex={0} onKeyDown={keyActivate(() => pickRow(r))} aria-selected={r.key === selKey}>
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
                  {sel.versions.map((v: Record<string, any>) => (
                    <tr key={v.file.id} className={v.file.id === sel.file.id ? 'selected' : ''} onClick={() => setVerId(v.file.id)} onDoubleClick={() => openRow({ ...sel, file: v.file })} data-testid={'nav-ver-' + v.ver} tabIndex={0} onKeyDown={keyActivate(() => setVerId(v.file.id))} aria-selected={v.file.id === sel.file.id}>
                      <td className="mono">{v.ver}</td><td className="mono">{fileDate(v.file)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
        <div className="nav-foot">
          {sel && sel.file ? <div className="nav-help mono" data-testid="nav-file-path">{[(lib && lib.roots[sel.file.root] || {}).dir, sel.file.rel].join('/')} · {fmtSize(sel.file.size)}</div> : sel && sel.cutoff ? <NavFooterMeta key={sel.key + ':' + sel.project.code} row={sel} pv={pv} rec={rec} /> : (
            <div className="nav-help">{help
              ? 'Rows are project × version. Double-click opens. Save version copies the selected version (the open one: your current edits) forward 7 days. Catalog rows open as a copy.'
              : 'Open ' + openLabel + '. Select a My-projects row to edit code and notes.'}</div>
          )}
        </div>
        {pv.error ? <div className="error">{pv.error}</div> : null}
        <div className="row-actions">
          <button className="dc-btn ghost" disabled={!sel || !sel.cutoff} onClick={() => pv.saveVersion(sel!.cutoff.id).then((c: Record<string, any>) => c && setSelKey('c' + c.id))}>{tr('ws.pj.save_version')}</button>
          <button className="dc-btn ghost" data-testid="nav-new-update" disabled={!sel || !sel.cutoff} onClick={() => pv.askNewUpdate(sel.project, sel.cutoff)}>{tr('ws.pj.new_update')}</button>
          <button className="dc-btn ghost" data-testid="import-as-version" disabled={!sel || !sel.cutoff} onClick={() => pv.importVersionClick(sel.cutoff.id)} title={tr('projects.import_version_hint')}>{tr('projects.import_version')}</button>
          <button className="dc-btn ghost" data-testid="version-export-xer" disabled={!sel || !sel.cutoff} onClick={() => pv.exportXer(sel.cutoff.id, sel.project.id)}>{tr('export.p6_title')}</button>
          <button className="dc-btn danger" disabled={!sel || !sel.cutoff} onClick={() => pv.askDelete(sel.project)}>Delete</button>
          {sel && sel.file ? <button className="dc-btn ghost" onClick={() => openRow(sel, true)} title={tr('ws.e4.st_to_my_tip')} data-testid="nav-file-to-my">{tr('ws.e4.st_to_my')}</button> : null}
          <button className="dc-btn primary" disabled={!sel || (!!sel.file && !OPENABLE.test(sel.file.name))} onClick={() => openRow(sel)} data-testid="nav-open">Open</button>
          <button className="dc-btn ghost" onClick={() => pv.setNav(false)}>Close</button>
          <button className="dc-btn ghost" onClick={() => { setSelKey(null); setHelp(h => !h); }}>Help</button>
        </div>
    </div>
  );
}

// Parent proposal (PRD US-EN01): the imported file shares most activity IDs with a library project, so it is offered as the
// next update of that project (no slot) or, if the user says so, a new project (a slot). Answer through pv.chooseParent.
function ParentPrompt({ pv }: { pv: Record<string, any> }): React.ReactElement {
  const f = pv.parentFor;
  const pct = Math.round(f.ratio * 100);
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label={tr('projects.parent_title')} data-testid="parent-prompt">
        <h3>{tr('projects.parent_title')}</h3>
        <p data-testid="parent-prompt-text">{tr('projects.parent_text', { name: f.code ? `${f.code} · ${f.projectName}` : f.projectName, shared: f.shared.toLocaleString('en-US'), total: f.total.toLocaleString('en-US'), pct, next: f.next })}</p>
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
export function ProjectsDialogs({ pv }: ProjectsDialogsProps): React.ReactElement {
  return (
    <div className="ydcs project-dialogs">
      <style>{`
        .project-dialogs > .overlay { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
        .project-dialogs > .overlay > .dialog { min-width: 0; max-height: 100%; overflow: auto; overflow-wrap: anywhere; box-sizing: border-box; }
        .project-dialogs > .overlay > .dialog[data-testid="parent-prompt"] { width: min(540px, 100%); }
        .project-dialogs > .overlay > .dialog input { min-width: 0; max-width: 100%; box-sizing: border-box; }
        .project-dialogs > .overlay > .dialog > .actions { flex-wrap: wrap; }
        .project-dialogs > .overlay > .dialog > .actions > button { max-width: 100%; min-width: 0; height: auto; min-height: var(--h-control); white-space: normal; overflow-wrap: anywhere; padding-block: 5px; }
        @media (max-width: 560px) {
          .project-dialogs > .overlay > .dialog > .actions > button { width: 100%; }
        }
      `}</style>
      <input type="file" ref={pv.projFileRef} accept=".slv,.SLV,.yrm,.YRM,.sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.sprj,.xlsx,.xlsm,.csv,.CSV" onChange={pv.onProjFile} style={{ display: 'none' }} data-testid="project-import-input" />
      {pv.navOpen ? <Navigator pv={pv} /> : null}
      {pv.newOpen ? <NewProjectModal pv={pv} /> : null}
      {pv.propsOpen && pv.activeCutoff ? <VersionProperties key={pv.activeCutoff.id} pv={pv} /> : null}
      {pv.tourFor ? <TourPrompt pv={pv} /> : null}
      {pv.demoLoading ? <div className="dialog" role="status" aria-live="polite" data-testid="demo-loading" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 60, maxWidth: 360 }}>{tr('projects.demo_loading', { name: pv.demoLoading })}<progress style={{ display: 'block', width: '100%', marginTop: 8 }} aria-label={tr('projects.demo_loading', { name: pv.demoLoading })} /></div> : null}
      {pv.deleteFor ? <DeleteConfirm key={pv.deleteFor.id} pv={pv} /> : null}
      {pv.newUpdateFor ? <NewUpdateModal key={pv.newUpdateFor.cutoff.id} pv={pv} /> : null}
      {pv.parentFor ? <ParentPrompt pv={pv} /> : null}
    </div>
  );
}

// Header version strip next to the project pill: version select + Properties / Save / Export icons.
function VersionPicker({ pv }: { pv: Record<string, any> }): React.ReactElement | null {
  const ro = useViewOnly(); // F74 viewer mode
  const p = pv.activeProject, c = pv.activeCutoff;
  if (!p || !c) return null;
  const saveWhy = viewOnlyTitle(ro, 'save-version') || tr('ws.pj.save_in_place');
  const newWhy = viewOnlyTitle(ro, 'save-version') || tr('ws.pj.new_update');
  return (
    <div className="ydcs cutoff-picker hdr-ver" data-testid="version-picker">
      <select value={c.id} onChange={(e) => pv.open(p, Number(e.target.value))} aria-label="Version" title={p.code}>
        {sortByDate(p.cutoffs).map(x => <option key={x.id} value={x.id}>{x.label} · {fmtDate(x.cutoff_date)}</option>)}
      </select>
      <button type="button" className="btn icon" data-testid="picker-props" aria-label={tr('ws.pj.pill_props')} title={tr('ws.pj.pill_props')} onClick={() => pv.setProps(true)}><Glyph n="note" s={14} /><span className="sr-only">Properties</span></button>
      <button type="button" className="btn icon" data-testid="picker-save-version" aria-label={tr('ws.pj.save_in_place')} title={saveWhy} disabled={ro} onClick={() => pv.saveVersion(c.id)}><Glyph n="save" s={14} /><span className="sr-only">{tr('ws.pj.save_version')}</span></button>
      <button type="button" className="btn icon" data-testid="picker-new-update" aria-label={tr('ws.pj.new_update')} title={newWhy} disabled={ro} onClick={() => pv.askNewUpdate(p, c)}><Glyph n="plus" s={14} /><span className="sr-only">{tr('ws.pj.new_update')}</span></button>
      <button type="button" className="btn icon" data-testid="picker-export-xer" aria-label={tr('export.p6_title')} title={tr('export.p6_title')} onClick={() => pv.exportXer(c.id, p.id)}><Glyph n="dl" s={14} /><span className="sr-only">{tr('export.p6_title')}</span></button>
    </div>
  );
}
