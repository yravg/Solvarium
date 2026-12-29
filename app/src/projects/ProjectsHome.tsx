// @ts-nocheck
// Projects home: the uiux Files screen, template A1, on real data. Markup follows vendor/yravg-a1/screens/files.tsx; the pieces are vendored, not rebuilt.
// Start row = catalog templates; project, demo and launcher rows share one table or card grid, so the view switch reaches all of them. List is the default.
import React, { useEffect, useRef, useState } from 'react';
import { useCss } from '../../vendor/yravg-a1/_shared';
import { Icon, Menu, Tabs, k, tint, useShellCss } from '../../vendor/yravg-a1/screens/app-shell';
import { FOLDER_CSS, Thumb, gridKeys } from '../../vendor/yravg-a1/screens/folder';
import { FILES_CSS } from '../../vendor/yravg-a1/screens/files';
import { useViewOnly } from '../workspace/shell/ViewerBanner.jsx';
import UploadLocal from './UploadLocal.tsx';
import ProjectAccess from './ProjectAccess.tsx';
import './projects-home.css';
import { CATALOG, isTutorial, isDemoGalleryProject, latestCutoff, fmtDate, ago } from './store.ts';
import { catalogCat } from './ProjectsTab.tsx';
import { FolderLibrary } from './FolderLibrary.tsx';
import { DemoFolders } from './DemoFolders.jsx';
import { Btn, Tagged, attrs, stop } from './a1.tsx';
import { DevPanel, UpdateCycle } from './DevFolder.tsx';
import { devRows, devItems, isDev, seedDev, DEV_NOTE } from './devFolder.ts';
import { openFeature } from '../workspace/open.js';
import { FEATURES } from '../workspace/features.js';
import { tr } from '../i18n/index.js';
import { useTrial } from './role.ts';
import { showTrialShelf } from '../workspace/logic/trial.js';
import './g46Strings.ts';
import { demoChoice, setDemoChoice, demoEntry, shelfCatalog, demoFirst, isChosenDemo, isDemoClone, tutorialKey, DEMO_CHOICES } from './demo.ts';
import ProjectFolders from './ProjectFolders.tsx';
import { buildNewTabUrl, openUrlInNewTab } from '../workspace/logic/projectSwitcher.ts';

const openProjectNewTab = (code, version = null) => {
  if (typeof window === 'undefined' || !code) return;
  openUrlInNewTab(buildNewTabUrl(window.location.href, { project: code, version, tab: 'gantt' }), window);
};

const cx = (...c) => c.filter(Boolean).join(' ');

// The badge says what a row is. A1's TypeBadge knows only office file types, which a schedule is not.
const BADGE = { project: ['PRJ', 'var(--accent)'], blank: ['NEW', 'var(--accent)'], spider: ['SP', 'var(--ink-dim)'], psplib: ['SM', 'var(--ink-dim)'], other: ['DOC', 'var(--ink-dim)'], link: ['APP', 'var(--ink-dim)'], scen: ['SCN', 'var(--accent)'], run: ['RUN', 'var(--ink-dim)'] };
const Badge = ({ kind }) => <span className="yr-folder__badge" style={tint(BADGE[kind][1])}>{BADGE[kind][0]}</span>;
const THUMB = { blank: 'doc', spider: 'sheet', psplib: 'sheet', other: 'doc' };
const catKind = (c) => (c.key === 'blank' ? 'blank' : catalogCat(c));
const footOf = (c) => tr(c.shelf === 'demos' ? 'ws.pj.foot_demo' : c.key === 'blank' ? 'ws.pj.foot_blank' : 'ws.pj.foot_tour');

function ProjectActions({ p, pv, demo }) {
  const readOnly = useViewOnly();
  const [sharing, setSharing] = useState(false);
  const shared = !demo && typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote';
  return (
    <>
      <span className="links" data-testid={'project-actions-' + p.code}>
        <button type="button" className="linkish" onClick={stop(() => openProjectNewTab(p.code, latestCutoff(p)?.label || null))} title={tr('ws.cps.open_new_tab')} data-testid={'project-newtab-' + p.code} data-feature="CPS22">{tr('ws.cps.projects_new_tab')}</button>
        {!readOnly && shared ? <button type="button" className="linkish" onClick={stop(() => setSharing(true))} data-testid={'project-share-' + p.code}>{tr('projects.share')}</button> : null}
        {!readOnly && <button type="button" className="linkish" onClick={stop(() => pv.duplicate(p))} data-testid={'project-duplicate-' + p.code} aria-label={tr('ws.pj.duplicate') + ' ' + p.name}>{tr('ws.pj.duplicate')}</button>}
        {!readOnly && <button type="button" className="linkish danger" onClick={stop(() => pv.askDelete(p))} data-testid={'project-delete-' + p.code} aria-label={tr('ws.pj.delete') + ' ' + p.name}>{tr('ws.pj.delete')}</button>}
      </span>
      {!readOnly && sharing ? <ProjectAccess p={p} onClose={() => setSharing(false)} /> : null}
    </>
  );
}

const projectItem = (p, pv, demo, pick) => {
  const last = latestCutoff(p);
  const details = [tr('ws.pj.activities', { n: last ? last.activity_count : 0 }), p.cutoffs.length === 1 ? tr('ws.pj.version_one') : tr('ws.pj.versions', { n: p.cutoffs.length }),
    last ? last.label + ' ' + fmtDate(last.cutoff_date) : tr('ws.pj.no_version'), p.industry, p.location, p.contract_no].filter(Boolean).join(' · ');
  return {
    key: p.id, testid: 'project-card-' + p.code, name: p.name, code: p.code, details, edited: ago(p.updated_at), badge: 'project', thumb: { kind: 'folder', children: p.cutoffs },
    title: p.name + '\n' + details, selected: pick.id === p.id, tutorial: isTutorial(p), select: () => pick.set(p.id), open: () => pv.requestOpen(p), actions: <ProjectActions p={p} pv={pv} demo={demo} />,
    chips: <>
      {isDemoClone(p) ? <span className="project-chip" data-testid="demo-badge">{tr('projects.demo_badge')}</span> : null}
      {p.ai_built ? <span className="project-chip" data-testid={'ai-built-' + p.code}>{tr('builder.tag')} {fmtDate(p.ai_built)}</span> : null}
    </>,
  };
};
const catalogItem = (c, pv) => ({
  key: c.key, testid: 'catalog-card-' + c.code, name: c.name, code: c.code, details: [c.industry, c.desc].filter(Boolean).join(' · '), badge: catKind(c), thumb: { kind: THUMB[catKind(c)] },
  title: footOf(c), tutorial: c.tutorial, open: () => pv.createFrom(c.key),
  actions: c.shelf === 'demos' ? <span className="links"><button className="linkish" onClick={stop(() => openProjectNewTab(c.code, null))} title={tr('ws.cps.open_new_tab')} data-testid={'catalog-newtab-' + c.code} data-feature="CPS22">{tr('ws.cps.projects_new_tab')}</button></span> : null,
  chips: isChosenDemo(c) ? <span className="project-chip" data-testid="demo-badge">{tr('projects.demo_badge')}</span> : null,
});
const devItem = (d, dev) => ({
  key: d.key, testid: 'dev-row-' + d.key, name: d.name, code: d.code, details: d.details, edited: d.edited, badge: 'scen', thumb: { kind: 'sheet' }, chips: <span className="project-chip" data-testid="dev-badge">{tr('ws.dv.chip')}</span>,
  title: d.name + '\n' + d.details, selected: dev.key === d.key, select: () => dev.set(d.key), open: () => dev.set(d.key),
});
const launcherItem = (l) => ({
  key: l.id, testid: 'home-launch-' + l.id, name: (FEATURES.find(f => f.id === l.id) || {}).name || l.id, code: l.code, details: tr(l.desc), badge: 'link', thumb: { kind: 'folder' },
  title: tr(l.desc) + '\n' + tr('ws.pj.foot_window', { id: l.id }), open: () => openFeature(l.id),
});

// Files A1's table and card grid, with the app's rows. The whole row opens; the name button gives it the keyboard.
function Items({ items, view, label, sort, dir, onSort, ...rest }) {
  if (view === 'grid') return (
    <ul {...rest} className="yr-files__grid" aria-label={label} onKeyDown={(e) => gridKeys(e, '.yr-folder__open')}>
      {items.map((it, i) => (
        <li key={it.key} className={cx('yr-folder__card', it.selected && 'selected', it.tutorial && 'tutorial')} style={{ animationDelay: Math.min(i, 10) * 35 + 'ms' }} title={it.title} aria-current={it.selected ? 'true' : undefined} data-testid={it.testid}>
          <button type="button" className="yr-folder__open" onClick={it.select || it.open} onDoubleClick={it.open}>
            <Thumb item={{ id: it.key, name: it.name, owner: '', ago: 0, kb: 0, ...it.thumb }} />
            <div className="yr-folder__name"><Badge kind={it.badge} /><span>{it.name}</span>{it.chips}</div>
            <div className="yr-folder__meta"><span>{[it.code, it.details].filter(Boolean).join(' · ')}</span></div>
          </button>
          {it.actions}
        </li>
      ))}
    </ul>
  );
  const asc = dir === 'asc';
  const th = (id, text) => (
    <th aria-sort={sort === id ? (asc === (id !== 'edited') ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => onSort(id)}>{text}{sort === id ? <Icon name="chevron" size={12} /> : null}</button>
    </th>
  );
  return (
    <div {...rest} className="yr-files__wrap">
      <table className="yr-files__table" aria-label={label}>
        <thead>
          <tr>{th('name', tr('ws.pj.col_name'))}{th('code', tr('ws.pj.col_code'))}<th className="yr-files__hide"><span style={{ padding: '8px 10px', display: 'inline-block' }}>{tr('ws.pj.col_details')}</span></th>{th('edited', tr('ws.pj.col_edited'))}<th><span className={k('sr')}>{tr('ws.pj.col_actions')}</span></th></tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={it.key} className={cx(it.selected && 'selected', it.tutorial && 'tutorial')} style={{ animationDelay: Math.min(i, 12) * 25 + 'ms' }} title={it.title} aria-current={it.selected ? 'true' : undefined} onClick={it.select || it.open} onDoubleClick={it.open} onKeyDown={(e) => { if (e.key === 'Enter' && it.select && !e.target.closest('.links')) it.open(); }} data-testid={it.testid}>
              <td><span className="yr-files__cell"><Badge kind={it.badge} /><button type="button" className="yr-files__name">{it.name}</button>{it.chips}</span></td>
              <td>{it.code}</td>
              <td className="yr-files__hide pj-details">{it.details}</td>
              <td>{it.edited}</td>
              <td className="pj-actions">{it.actions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Portfolios and documents (F02 SP-04-01): launchers into the programme (F75) and the report / document screens, shown only when those screens are built.
const HOME_LAUNCHERS = [
  { group: 'portfolios', id: 'F75', code: 'PORTFOLIO', desc: 'ws.pj.desc_portfolio' },
  { group: 'documents', id: 'F47', code: 'REPORTS', desc: 'ws.pj.desc_reports' },
  { group: 'documents', id: 'F38', code: 'DOCS', desc: 'ws.pj.desc_docs' },
];

// The demo, tutorial and benchmark in one place (owner ask 14 Oct 2026): 1km road #5 by default, Riverside Depot 30 on the switch.
function DemoFeature({ pv, choice, setChoice }) {
  const e = demoEntry(choice);
  return (
    <div className="home-feature" data-testid="demo-feature">
      <div className="home-feature-body">
        <div className="project-card-top"><div><div className="project-industry">{tr('projects.demo_featured_hd')}</div><div className="project-name">{e.name}</div></div><span className="project-chip">{e.code}</span></div>
        <div className="project-meta">{e.desc}</div>
        <div className="home-feature-acts">
          <Btn primary data-testid="demo-open" onClick={pv.openDemo}>{tr('projects.demo_open')}</Btn>
          <Btn data-testid="demo-benchmark" title={tr('projects.demo_benchmark_hint')} onClick={pv.openBenchmark}>{tr('projects.demo_benchmark')}</Btn>
          <Btn data-testid="demo-tutorial" onClick={() => pv.createFrom(tutorialKey(choice))}>{tr('projects.demo_tutorial')}</Btn>
          <Btn data-testid="demo-simple-sample" title={tr('ws.simple.sample_tip')} onClick={pv.openSample}>{tr('ws.simple.sample')}</Btn>
          <span style={{ flexGrow: 1 }} />
          <label className="home-field">
            {tr('projects.demo_pick')}
            <select data-testid="demo-choice" value={choice} onChange={(ev) => setChoice(setDemoChoice(ev.target.value))} aria-describedby="demo-choice-help">
              {DEMO_CHOICES.map(c => <option key={c} value={c}>{tr('projects.demo_opt_' + c)}</option>)}
            </select>
          </label>
        </div>
        <div className="project-meta" id="demo-choice-help">{tr('projects.demo_help')}</div>
      </div>
    </div>
  );
}

// Selected project: figures, then its versions at their data dates. Before anything is saved the pane shows the open schedule.
function Detail({ p, pv }) {
  const cur = pv.current;
  if (!p && !cur) return <aside className="pj-detail"><p className="project-meta">{tr('ws.pj.detail_none')}</p></aside>;
  const last = p ? latestCutoff(p) : null;
  const figs = p
    ? [[tr('ws.pj.fig_activities'), last ? last.activity_count : 0], [tr('ws.pj.fig_versions'), p.cutoffs.length], [tr('ws.pj.fig_date'), last ? fmtDate(last.cutoff_date) : '—'], [tr('ws.pj.col_edited'), ago(p.updated_at) || '—']]
    : [[tr('ws.pj.fig_activities'), cur.n], [tr('ws.pj.fig_start'), cur.start]];
  const versions = p ? [...p.cutoffs].sort((a, b) => String(b.cutoff_date).localeCompare(String(a.cutoff_date))) : [];
  return (
    <aside className="pj-detail" data-testid="pj-detail" aria-label={tr('ws.pj.detail')}>
      <div className="project-meta">{p ? p.code : tr('ws.rvux.open_now')}</div>
      <h2 className="pj-detail-name">{p ? p.name : cur.name}</h2>
      <dl className="pj-figs">{figs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {p ? <div className="home-feature-acts"><Btn primary data-testid="detail-open" onClick={() => pv.requestOpen(p)}>{tr('ws.pj.open')}</Btn><ProjectActions p={p} pv={pv} demo={isDemoGalleryProject(p)} /></div> : null}
      {p ? <>
        <h3 className="pj-detail-h">{tr('ws.pj.fig_versions')}</h3>
        <ol className="pj-versions" data-testid="detail-versions">
          {versions.map(c => (
            <li key={c.id}>
              <button type="button" className="linkish" onClick={(e) => { if (e.metaKey || e.ctrlKey) { e.preventDefault(); openProjectNewTab(p.code, c.label); } else pv.open(p, c.id); }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); openProjectNewTab(p.code, c.label); } }}>{c.label}</button>
              <span>{fmtDate(c.cutoff_date)}</span>
              <button type="button" className="linkish" title={tr('ws.cps.open_ver_new_tab')} data-testid={'detail-ver-newtab-' + c.id} onClick={() => openProjectNewTab(p.code, c.label)}>{tr('ws.cps.projects_new_tab')}</button>
            </li>
          ))}
        </ol>
        {last ? <div className="home-feature-acts"><Btn data-testid="detail-save-version" onClick={() => pv.saveVersion(last.id)}>{tr('ws.pj.save_version')}</Btn><Btn data-testid="detail-new-update" onClick={() => pv.askNewUpdate(p, last)}>{tr('ws.pj.new_update')}</Btn></div> : null}
        <UpdateCycle key={p.id} p={p} pv={pv} />
      </> : null}
    </aside>
  );
}

// Audit v2 F2 (decision #17): with no project of your own, the three ways in, first on the page
function StartWizard({ pv }) {
  return (
    <div className="home-strip" role="region" aria-labelledby="projects-start-hd" data-testid="projects-start">
      <div className="home-strip-text"><div className="project-name" id="projects-start-hd">{tr('projects.start_hd')}</div><div className="project-meta">{tr('projects.start_lead')}</div></div>
      <Btn primary data-testid="projects-start-import" title={tr('projects.start_import_t')} onClick={pv.importClick}>{tr('projects.start_import')}</Btn>
      <Btn data-testid="projects-start-demo" title={tr('projects.start_demo_t')} onClick={pv.openDemo}>{tr('projects.demo_open')}</Btn>
      <Btn data-testid="projects-start-schedule" title={tr('projects.start_schedule_t')} onClick={pv.newSchedule}>{tr('projects.start_schedule')}</Btn>
      <Btn data-testid="projects-start-blank" title={tr('projects.start_blank_t')} onClick={() => pv.createFrom('blank')}>{tr('projects.start_blank')}</Btn>
    </div>
  );
}

const SHELVES = ['all', 'folders', 'mine', 'templates', 'demos', 'development', 'docs'];
const SHELF_HEAD = { all: 'ws.rvux.shelf_mine', mine: 'ws.rvux.shelf_mine', templates: 'ws.pj.templates', demos: 'ws.pj.demos', development: 'ws.dv.title', docs: 'ws.rvux.shelf_docs' };
const none = (q) => <div className="yr-files__none"><b>{tr('ws.pj.none_hd')}</b><span>{q ? tr('ws.pj.none_query', { q }) : tr('ws.pj.none_filter')}</span></div>;

export default function ProjectsHome({ pv }: Record<string, any>) {
  useShellCss();
  useCss('folder', FOLDER_CSS);
  useCss('files', FILES_CSS);
  const [choice, setChoice] = useState(demoChoice);
  const [seed, setSeed] = useState({ busy: false, done: 0, total: 0, error: '' });
  const [picked, setPicked] = useState(null), [devKey, setDevKey] = useState(null), [, bumpDev] = useState(0); // bumpDev: a saved run refreshes the shelf rows
  const [shelf, setShelf] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useState('code'), [dir, setDir] = useState('asc'), [view, setView] = useState('list'), [type, setType] = useState('');
  const trialNow = useTrial();
  const trialOn = showTrialShelf(trialNow);
  useEffect(() => { if (shelf === 'trial' && !trialOn) setShelf('all'); }, [shelf, trialOn]);
  const needle = q.trim().toLowerCase();
  const hit = (x) => !needle || [x.name, x.code, x.industry, x.desc].some(t => t && String(t).toLowerCase().includes(needle));
  const typed = (c) => !type || catKind(c) === type;
  const order = (a, b) => (dir === 'asc' ? 1 : -1) * (sort === 'edited' ? String(b.updated_at || '').localeCompare(String(a.updated_at || '')) : String(a[sort] || '').localeCompare(String(b[sort] || '')));
  const sorted = (l) => (sort === 'code' && dir === 'asc' ? l : [...l].sort(order)); // the catalog keeps its own order until the user sorts
  const real = pv.rows.filter(p => !isDev(p)); // development projects live on their own shelf, never in My projects or its counts
  const allMine = real.filter(p => !isDemoGalleryProject(p)), allDemos = real.filter(isDemoGalleryProject);
  const demos = allDemos.filter(hit).sort(order), mine = (shelf === 'all' ? real : allMine).filter(hit).sort(order); // on All, copies of demos sit in the projects list too
  const allTemplates = CATALOG.filter(c => c.shelf === 'templates' && shelfCatalog(c, choice));
  const templates = sorted(allTemplates.filter(hit).filter(typed)), demoCat = sorted(demoFirst(CATALOG.filter(c => c.shelf === 'demos'), choice).filter(hit).filter(typed));
  const open = pv.rows.find(p => p.id === pv.activeId);
  const nDemos = allDemos.length + CATALOG.filter(c => c.shelf === 'demos').length;
  const counts = { all: allMine.length + nDemos + allTemplates.length, mine: allMine.length, templates: allTemplates.length, demos: nDemos, development: devItems().length };
  if (trialOn) counts.trial = nDemos;
  const shelves = trialOn ? [...SHELVES, 'trial'] : SHELVES;
  const on = (s) => shelf === 'all' || shelf === s;
  const kinds = [...new Set(CATALOG.map(catKind))].filter(c => c !== 'blank');
  const sortBy = [{ id: 'code', label: tr('ws.rvux.shelf_by_code') }, { id: 'name', label: tr('ws.pj.col_name') }, { id: 'edited', label: tr('ws.rvux.shelf_by_edited') }];
  const types = [{ id: '', label: tr('ws.pj.type_all') }, ...kinds.map(c => ({ id: c, label: tr('ws.pj.src_' + c) }))];
  const sortTip = tr(dir === 'asc' ? 'ws.pj.sort_asc' : 'ws.pj.sort_desc');
  const flip = () => setDir(d => (d === 'asc' ? 'desc' : 'asc'));
  const onSort = (id) => { if (id === sort) flip(); else { setSort(id); setDir('asc'); } };
  const list = { view, sort, dir, onSort };
  const selectedId = picked != null && pv.rows.some(p => p.id === picked) ? picked : pv.activeId;
  const pick = { id: selectedId, set: setPicked };
  const selectedP = pv.rows.find(p => p.id === selectedId) || null;
  const devAll = shelf === 'development' ? devRows(pv) : [], devList = devAll.filter(hit), devSel = devAll.find(d => d.key === devKey) || null;
  const seedNow = () => { setSeed({ busy: true, done: 0, total: 0, error: '' }); seedDev(pv, (done, total) => setSeed({ busy: true, done, total, error: '' })).then(() => setSeed(x => ({ ...x, busy: false })), (e) => setSeed({ busy: false, done: 0, total: 0, error: e.message })); };
  const seeded = devItems().every(it => pv.rows.some(r => r.notes === DEV_NOTE + it.key));
  const tried = useRef(false);
  useEffect(() => { if (shelf === 'development' && !seeded && !tried.current && pv.store) { tried.current = true; seedNow(); } }, [shelf, seeded]); // first open of the shelf creates the missing projects, once
  const tagTools = (el) => {
    attrs(el.querySelector('[aria-haspopup="menu"]'), { 'data-testid': 'home-sort' });
  };
  return (
    <div className="ydcs ydcs-page">
      <div className="yr-app-shell pj-a1">
        <div className={'yr-files ' + k('enter')}>
          <div className="pj-head">
            <div className="pj-head-title">
              <h1>{tr('ws.pj.title')}</h1>
              <p className="projects-sub">{[allMine.length ? tr('projects.sub_mine', { n: allMine.length }) : tr('projects.sub_mine0'), tr('projects.sub_demos', { n: nDemos }), tr('projects.sub_versions'), open ? tr('projects.sub_open', { code: open.code }) : null].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="pj-head-acts">
              <Btn ghost onClick={() => openFeature('U01')} data-testid="projects-pw-open" title="F2">{tr('ws.view.project_window')}</Btn>
              <Btn ghost onClick={() => pv.setNav(true)} data-testid="projects-nav-open">{tr('ws.pj.navigator')}</Btn>
              {nDemos ? <Btn onClick={() => setShelf('demos')} data-testid="projects-demos-btn">{`Try a demo (${nDemos})`}</Btn> : null}
              <UploadLocal />
              <Btn onClick={pv.importClick} title={tr('ws.pj.import_t')}>{tr('ws.pj.import')}</Btn>
            </div>
          </div>
          {pv.error ? <div className="error" role="alert">{pv.error}</div> : null}
          <div className="pj-strips">
            {pv.current ? (
              <div className="home-strip" data-testid="projects-open-now">
                <div className="home-strip-text"><div className="project-industry">{tr('ws.rvux.open_now')}</div><div className="project-name">{pv.current.name} <span className="project-chip">{pv.current.code ? tr('ws.rvux.open_saved', { code: pv.current.code }) : tr('ws.rvux.open_unsaved')}</span></div><div className="project-meta">{tr('ws.rvux.open_meta', { n: pv.current.n, start: pv.current.start })}</div></div>
                {!pv.current.code && pv.saveCurrent ? <Btn data-testid="projects-open-save" onClick={pv.saveCurrent}>{tr('ws.rvux.open_save')}</Btn> : null}
                <Btn primary data-testid="projects-open-gantt" onClick={pv.goGantt}>{tr('ws.rvux.open_gantt')}</Btn>
              </div>
            ) : null}
          </div>
          <div className={cx('pj-three', shelf === 'folders' && 'wide')}>
          <div className="pj-shelves">
            <div role="tablist" aria-orientation="vertical" aria-label={tr('ws.rvux.shelf_aria')}>
              {shelves.map(s => <button key={s} type="button" role="tab" aria-selected={shelf === s} onClick={() => setShelf(s)} data-testid={'home-shelf-' + s}><span>{tr('ws.rvux.shelf_' + s)}</span>{counts[s] != null ? <b>{counts[s]}</b> : null}</button>)}
            </div>
            {allMine.length ? null : <StartWizard pv={pv} />}
            {shelf === 'all' && templates.length ? (
              <section aria-label={tr('ws.pj.templates')}>
                <h2>{tr('ws.pj.start_template')}</h2>
                {templates.map(c => <button key={c.key} type="button" title={[c.code, c.industry, c.desc, footOf(c)].filter(Boolean).join(' · ')} onClick={() => pv.createFrom(c.key)} data-testid={'catalog-card-' + c.code}><span>{c.name}</span></button>)}
              </section>
            ) : null}
          </div>
          <div className="pj-main">
          <Tagged tag={tagTools}>
            <div className="yr-files__bar">
              {shelf === 'folders' ? null : <div className="yr-files__tools">
                <label className={k('field')}>
                  <Icon name="search" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ws.rvux.shelf_find')} aria-label={tr('ws.rvux.shelf_find')} data-testid="home-search" onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} />
                  {q ? <button type="button" className={k('iconbtn')} style={{ width: 22, height: 22 }} aria-label={tr('ws.pj.search_clear')} onClick={() => setQ('')}><Icon name="x" size={13} /></button> : null}
                </label>
                <Menu label={tr('ws.rvux.shelf_sort')} items={sortBy} value={sort} onSelect={setSort} align="end" trigger={<><Icon name="sort" size={14} />{sortBy.find(s => s.id === sort).label}</>} />
                <button type="button" className={k('iconbtn')} aria-label={sortTip} title={sortTip} onClick={flip} data-testid="home-sort-dir"><Icon name="updown" size={15} /></button>
                {on('templates') || shelf === 'demos' ? <Menu label={tr('ws.pj.source')} items={types} value={type} onSelect={setType} align="end" trigger={<>{type ? tr('ws.pj.src_' + type) : tr('ws.pj.type')}<Icon name="chevron" size={13} /></>} /> : null}
                <div className="yr-files__seg" role="group" aria-label={tr('ws.pj.view')}>
                  <button type="button" className={k('iconbtn')} aria-pressed={view === 'grid'} aria-label={tr('ws.pj.view_grid')} onClick={() => setView('grid')} data-testid="home-view-grid"><Icon name="grid" size={15} /></button>
                  <button type="button" className={k('iconbtn')} aria-pressed={view === 'list'} aria-label={tr('ws.pj.view_list')} onClick={() => setView('list')} data-testid="home-view-list"><Icon name="list" size={15} /></button>
                </div>
                <Btn primary onClick={() => pv.setNew(true)}><Icon name="plus" size={15} />{tr('ws.pj.new_project')}</Btn>
              </div>}
            </div>
          </Tagged>
          {on('mine') ? (
            <section aria-label={tr(SHELF_HEAD[shelf])}>
              <h2>{tr(SHELF_HEAD[shelf])}</h2>
              <ProjectFolders pv={pv} projects={mine} />
              {mine.length ? null : allMine.length || allDemos.length ? none(q) : (
                  <div className="pj-empty-line">
                    <b>{tr('ws.pj.empty_hd')}</b><span>{tr('ws.pj.empty_text')}</span>
                    <Btn data-testid="projects-demo-jump" onClick={() => { setShelf('all'); setTimeout(() => { const el = document.getElementById('projects-demos'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }}>{tr('ws.rvux.demo_jump')}</Btn>
                  </div>
                )}
            </section>
          ) : null}
          {shelf === 'templates' ? (
            <section aria-label={tr('ws.pj.templates')}>
              <h2>{tr('ws.pj.templates')}</h2>
              {templates.length ? <Items items={templates.map(c => catalogItem(c, pv))} label={tr('ws.pj.templates')} {...list} /> : none(q)}
            </section>
          ) : null}
          {shelf === 'trial' ? (
            <section aria-label={tr('ws.rvux.shelf_trial')} data-testid="home-trial">
              <h2>{tr('ws.rvux.shelf_trial')}</h2>
              <p className="projects-lead">{tr('projects.trial_lead')}</p>
              <DemoFolders pv={pv} needle={needle} />
              {demos.length ? <Items items={demos.map(p => projectItem(p, pv, true, pick))} label={tr('ws.rvux.shelf_trial')} {...list} /> : null}
              {demoCat.length ? <Items items={demoCat.map(c => catalogItem(c, pv))} label={tr('ws.rvux.shelf_trial')} {...list} /> : null}
              {!demos.length && !demoCat.length ? <div className="yr-files__none" data-testid="home-trial-empty"><b>{tr('projects.trial_empty_hd')}</b><span>{tr('projects.trial_empty')}</span></div> : null}
            </section>
          ) : null}
          {on('demos') ? (
            <section id="projects-demos" aria-label={tr('ws.pj.demos')}>
              <h2>{tr('ws.pj.demos')}</h2>
              <p className="projects-lead">{tr('ws.pj.demos_lead')}</p>
              <DemoFolders pv={pv} needle={needle} />
              {demos.length && shelf === 'demos' ? <Items items={demos.map(p => projectItem(p, pv, true, pick))} label={tr('ws.pj.demos')} {...list} /> : null}
              {demoCat.length ? <Items items={demoCat.map(c => catalogItem(c, pv))} label={tr('ws.pj.demos')} data-testid="home-demos" {...list} /> : shelf === 'demos' && demos.length ? null : none(q)}
            </section>
          ) : null}
          {shelf === 'development' ? (
            <section aria-label={tr('ws.dv.title')}>
              <h2>{tr('ws.dv.title')}</h2>
              <p className="projects-lead">{tr('ws.dv.lead')}</p>
              <div role="status" aria-live="polite">{seed.busy ? <span data-testid="dev-seeding">{tr('ws.dv.seeding', { done: seed.done, total: seed.total })}</span> : null}</div>
              {seed.error ? <div className="error" role="alert">{tr('ws.dv.seed_failed', { error: seed.error })}</div> : null}
              {!seeded && !seed.busy ? <Btn data-testid="dev-seed" onClick={seedNow}>{tr('ws.dv.seed')}</Btn> : null}
              {devList.length ? <Items items={devList.map(d => devItem(d, { key: devKey, set: setDevKey }))} label={tr('ws.dv.title')} data-testid="home-dev" {...list} /> : <div className="yr-files__none"><b>{tr('ws.pj.none_hd')}</b><span>{tr('ws.dv.none')}</span></div>}
            </section>
          ) : null}
          {shelf === 'folders' ? <FolderLibrary pv={pv} /> : null}
          {on('docs') ? <>
            {['portfolios', 'documents'].map(g => {
              const ls = HOME_LAUNCHERS.filter(l => l.group === g && FEATURES.some(f => f.id === l.id));
              return ls.length ? <section key={g} aria-label={tr('ws.pj.' + g)}><h2>{tr('ws.pj.' + g)}</h2><Items items={ls.map(launcherItem)} label={tr('ws.pj.' + g)} data-testid={'home-group-' + g[0].toUpperCase() + g.slice(1)} {...list} /></section> : null;
            })}
          </> : null}
          </div>
          {shelf === 'folders' ? null : <div className="pj-side">{shelf === 'development' ? (devSel ? <DevPanel key={devSel.key} row={devSel} pv={pv} onSaved={() => bumpDev(n => n + 1)} /> : <aside className="pj-detail"><p className="project-meta">{tr('ws.dv.lead')}</p></aside>) : <Detail p={selectedP} pv={pv} />}<DemoFeature pv={pv} choice={choice} setChoice={setChoice} /></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
