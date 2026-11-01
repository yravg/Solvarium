// Projects home: the uiux Files screen, template B1, on real data. Markup follows vendor/yravg-b1/screens/files.t1.tsx; the pieces are vendored, not rebuilt.
// Folders row = saved projects (a project is a folder of versions); templates row = catalog templates and demos; list / grid = project views.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { useCss } from '../../vendor/yravg-b1/_shared';
import { APP_SHELL_CSS, EmptyState, FilterButton, Icon, PlusSignIcon, SearchField, SectionHead, SelectMenu, SortButton, Tabs, TemplateCard, ViewToggle } from '../../vendor/yravg-b1/_affect/app-shell';
import { GlassFolder } from '../../vendor/yravg-b1/_affect/glass-folder';
import { Button } from '../../vendor/yravg-b1/_affect/button';
import { FILES_CSS } from '../../vendor/yravg-b1/screens/files.t1';
import UploadLocal from './UploadLocal.jsx';
import ProjectAccess from './ProjectAccess.jsx';
import './projects-home.css';
import { CATALOG, isTutorial, isDemoGalleryProject, latestCutoff, fmtDate, ago } from './store.js';
import { Thumb, FolderLibrary, catalogCat, seedOf } from './ProjectsTab.jsx';
import { openFeature } from '../workspace/open.js';
import { FEATURES } from '../workspace/features.js';
import { tr } from '../i18n/index.js';
import { demoChoice, setDemoChoice, demoEntry, shelfCatalog, demoFirst, isChosenDemo, isDemoClone, tutorialKey, DEMO_CHOICES } from './demo.js';

// The vendored pieces take no data-testid or text props: tag their DOM after render, so the source stays a plain copy.
function Tagged({ tag, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => tag(ref.current));
  return <div ref={ref} style={{ display: 'contents' }}>{children}</div>;
}
const attrs = (el, a) => { if (el) for (const k in a) el.setAttribute(k, a[k]); };

// A key on a control inside the card stays with that control.
const keyOpen = (fn) => (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } };
const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
const cx = (...c) => c.filter(Boolean).join(' ');

function ProjectFolder({ p, pv, demo, i }) {
  const [sharing, setSharing] = useState(false);
  const shared = !demo && typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote'; // T-10-02: organisation storage only
  const last = latestCutoff(p);
  const meta = [p.code, tr('ws.pj.activities', { n: last ? last.activity_count : 0 }), p.cutoffs.length === 1 ? tr('ws.pj.version_one') : tr('ws.pj.versions', { n: p.cutoffs.length }),
    last ? last.label + ' ' + fmtDate(last.cutoff_date) : tr('ws.pj.no_version'), p.industry, p.location, p.contract_no, tr('ws.pj.edited', { when: ago(p.updated_at) })].filter(Boolean).join(' · ');
  return (
    <div className={cx('ui-as-folder-card ui-as-rise', isTutorial(p) && 'tutorial', pv.activeId === p.id && 'selected')} style={{ '--i': i }} role="button" tabIndex={0} title={p.name + '\n' + meta} aria-current={pv.activeId === p.id ? 'true' : undefined} onClick={() => pv.requestOpen(p)} onKeyDown={keyOpen(() => pv.requestOpen(p))} data-testid={'project-card-' + p.code}>
      <span className="ui-as-folder-card__icon"><GlassFolder label="" /></span>
      <span className="ui-as-folder-card__text">
        <b>{p.name}</b>
        <span className="ui-as-meta">
          {isDemoClone(p) ? <span className="project-chip" data-testid="demo-badge">{tr('projects.demo_badge')}</span> : null}
          {p.ai_built ? <span className="project-chip" data-testid={'ai-built-' + p.code}>{tr('builder.tag')} {fmtDate(p.ai_built)}</span> : null}
          {meta}
        </span>
      </span>
      <span className="links">
        {shared ? <button className="linkish" onClick={stop(() => setSharing(true))} data-testid={'project-share-' + p.code}>{tr('projects.share')}</button> : null}
        <button className="linkish" onClick={stop(() => pv.duplicate(p))}>{tr('ws.pj.duplicate')}</button>
        <button className="linkish danger" onClick={stop(() => pv.askDelete(p))}>{tr('ws.pj.delete')}</button>
      </span>
      {sharing ? <ProjectAccess p={p} onClose={() => setSharing(false)} /> : null}
    </div>
  );
}

// The badge on TemplateCard's page: the source of a catalog entry. Only DOC, PDF and XLS have a colour of their own.
const DOC_TYPE = { blank: 'NEW', spider: 'SP', psplib: 'SM', other: 'DOC' };
const catKind = (c) => (c.key === 'blank' ? 'blank' : catalogCat(c));
function CatalogTile({ c, pv, i }) {
  return (
    <div className={cx('ui-as-rise pj-tile', c.tutorial && 'tutorial')} style={{ '--i': i }} title={tr(c.shelf === 'demos' ? 'ws.pj.foot_demo' : c.key === 'blank' ? 'ws.pj.foot_blank' : 'ws.pj.foot_tour')} onClick={() => pv.createFrom(c.key)} data-testid={'catalog-card-' + c.code}>
      <TemplateCard file={{ name: c.name, type: DOC_TYPE[catKind(c)] }} meta={[c.code, c.industry].filter(Boolean).join(' · ')} />
      {isChosenDemo(c) ? <span className="project-chip" data-testid="demo-badge">{tr('projects.demo_badge')}</span> : null}
      <div className="project-meta clamp">{c.desc}</div>
    </div>
  );
}

// Portfolios and documents (F02 SP-04-01): launchers into the programme (F75) and the report / document screens, shown only when those screens are built.
const HOME_LAUNCHERS = [
  { group: 'portfolios', id: 'F75', code: 'PORTFOLIO', desc: 'ws.pj.desc_portfolio' },
  { group: 'documents', id: 'F47', code: 'REPORTS', desc: 'ws.pj.desc_reports' },
  { group: 'documents', id: 'F38', code: 'DOCS', desc: 'ws.pj.desc_docs' },
];
function LauncherFolder({ l, i }) {
  const name = (FEATURES.find(f => f.id === l.id) || {}).name || l.id;
  return (
    <div className="ui-as-folder-card ui-as-rise" style={{ '--i': i }} role="button" tabIndex={0} title={tr(l.desc) + '\n' + tr('ws.pj.foot_window', { id: l.id })} onClick={() => openFeature(l.id)} onKeyDown={keyOpen(() => openFeature(l.id))} data-testid={'home-launch-' + l.id}>
      <span className="ui-as-folder-card__icon"><GlassFolder label="" /></span>
      <span className="ui-as-folder-card__text"><b>{name}</b><span className="ui-as-meta">{l.code} · {tr(l.desc)}</span></span>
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
          <Button size="sm" data-testid="demo-open" onClick={pv.openDemo}>{tr('projects.demo_open')}</Button>
          <Button size="sm" variant="secondary" data-testid="demo-benchmark" title={tr('projects.demo_benchmark_hint')} onClick={pv.openBenchmark}>{tr('projects.demo_benchmark')}</Button>
          <Button size="sm" variant="secondary" data-testid="demo-tutorial" onClick={() => pv.createFrom(tutorialKey(choice))}>{tr('projects.demo_tutorial')}</Button>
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
      <Button size="sm" data-testid="projects-start-import" title={tr('projects.start_import_t')} onClick={pv.importClick}>{tr('projects.start_import')}</Button>
      <Button size="sm" variant="secondary" data-testid="projects-start-demo" title={tr('projects.start_demo_t')} onClick={pv.openDemo}>{tr('projects.demo_open')}</Button>
      <Button size="sm" variant="secondary" data-testid="projects-start-blank" title={tr('projects.start_blank_t')} onClick={() => pv.createFrom('blank')}>{tr('projects.start_blank')}</Button>
    </div>
  );
}

const SHELVES = ['all', 'mine', 'templates', 'demos', 'docs'];
const SHELF_HEAD = { all: 'ws.rvux.shelf_mine', mine: 'ws.rvux.shelf_mine', templates: 'ws.pj.templates', demos: 'ws.pj.demos', docs: 'ws.rvux.shelf_docs' };
const none = (q) => <div className="ui-as-rise ui-as-files-empty"><EmptyState title={tr('ws.pj.none_hd')} text={q ? tr('ws.pj.none_query', { q }) : tr('ws.pj.none_filter')} /></div>;

export default function ProjectsHome({ pv }) {
  useCss('ui-app-shell', APP_SHELL_CSS);
  useCss('ui-screen-files', FILES_CSS);
  const [choice, setChoice] = useState(demoChoice);
  const [shelf, setShelf] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useState('code'), [dir, setDir] = useState('asc'), [view, setView] = useState('grid'), [filters, setFilters] = useState({});
  const needle = q.trim().toLowerCase(), types = filters.type || [];
  const hit = (x) => !needle || [x.name, x.code, x.industry, x.desc].some(t => t && String(t).toLowerCase().includes(needle));
  const typed = (c) => !types.length || types.includes(catKind(c));
  const order = (a, b) => (dir === 'asc' ? 1 : -1) * (sort === 'edited' ? String(b.updated_at || '').localeCompare(String(a.updated_at || '')) : a.code.localeCompare(b.code));
  const allMine = pv.rows.filter(p => !isDemoGalleryProject(p)), allDemos = pv.rows.filter(isDemoGalleryProject);
  const demos = allDemos.filter(hit).sort(order), mine = (shelf === 'all' ? pv.rows : allMine).filter(hit).sort(order); // on All, copies of demos sit in the folders row too
  const allTemplates = CATALOG.filter(c => c.shelf === 'templates' && shelfCatalog(c, choice));
  const templates = allTemplates.filter(hit).filter(typed), demoCat = demoFirst(CATALOG.filter(c => c.shelf === 'demos'), choice).filter(hit).filter(typed);
  const open = pv.rows.find(p => p.id === pv.activeId);
  const nDemos = allDemos.length + CATALOG.filter(c => c.shelf === 'demos').length;
  const counts = { all: allMine.length + nDemos + allTemplates.length, mine: allMine.length, templates: allTemplates.length, demos: nDemos };
  const on = (k) => shelf === 'all' || shelf === k;
  const tabLabel = (k) => tr('ws.rvux.shelf_' + k) + (counts[k] != null ? ' ' + counts[k] : '');
  const tabs = SHELVES.map(tabLabel);
  const kinds = [...new Set(CATALOG.map(catKind))].filter(k => k !== 'blank');
  const filter = <FilterButton label={tr('ws.pj.type')} groups={[{ id: 'type', label: tr('ws.pj.source'), options: kinds.map(k => ({ id: k, label: tr('ws.pj.src_' + k) })) }]} value={filters} onChange={setFilters} />;
  const sortTip = tr(dir === 'asc' ? 'ws.pj.sort_asc' : 'ws.pj.sort_desc');
  const tagTools = (el) => {
    const shelves = el.querySelectorAll('[role="tab"]');
    attrs(el.querySelector('[role="tablist"]'), { 'aria-label': tr('ws.rvux.shelf_aria') });
    SHELVES.forEach((k, i) => attrs(shelves[i], { 'data-testid': 'home-shelf-' + k }));
    attrs(el.querySelector('.ui-as-sort'), { 'aria-label': sortTip, title: sortTip });
    attrs(el.querySelector('[aria-haspopup="menu"]'), { 'aria-label': tr('ws.rvux.shelf_sort'), 'data-testid': 'home-sort' });
    attrs(el.querySelector('.ui-as-view'), { 'aria-label': tr('ws.pj.view') });
    el.querySelectorAll('.ui-as-view__btn').forEach((b, i) => attrs(b, { 'aria-label': tr(i ? 'ws.pj.view_list' : 'ws.pj.view_grid') }));
    attrs(el.querySelector('.ui-as-search input'), { 'data-testid': 'home-search' });
    attrs(el.querySelector('.ui-as-search__clear'), { 'aria-label': tr('ws.pj.search_clear') });
  };
  return (
    <div className="ydcs ydcs-page">
      <div className="ui-as pj-b1">
        <div className="ui-as-main">
          <div className="ui-as-page">
            <div className="pj-head">
              <div className="pj-head-title">
                <h1 className="ui-as-page-title">{tr('ws.pj.title')}</h1>
                <p className="ui-as-page-sub projects-sub">{[allMine.length ? tr('projects.sub_mine', { n: allMine.length }) : tr('projects.sub_mine0'), tr('projects.sub_demos', { n: nDemos }), tr('projects.sub_versions'), open ? tr('projects.sub_open', { code: open.code }) : null].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="pj-head-acts">
                <Button size="sm" variant="ghost" onClick={() => openFeature('U01')} data-testid="projects-pw-open" title="F2">{tr('ws.view.project_window')}</Button>
                <Button size="sm" variant="ghost" onClick={() => pv.setNav(true)} data-testid="projects-nav-open">{tr('ws.pj.navigator')}</Button>
                <UploadLocal />
                <Button size="sm" variant="secondary" onClick={pv.importClick} title={tr('ws.pj.import_t')}>{tr('ws.pj.import')}</Button>
              </div>
            </div>
            {pv.error ? <div className="error">{pv.error}</div> : null}
            <div className="pj-strips">
            {allMine.length ? null : <StartWizard pv={pv} />}
            {pv.current ? (
              <div className="home-strip" data-testid="projects-open-now">
                <div className="home-strip-text"><div className="project-industry">{tr('ws.rvux.open_now')}</div><div className="project-name">{pv.current.name} <span className="project-chip">{pv.current.code ? tr('ws.rvux.open_saved', { code: pv.current.code }) : tr('ws.rvux.open_unsaved')}</span></div><div className="project-meta">{tr('ws.rvux.open_meta', { n: pv.current.n, start: pv.current.start })}</div></div>
                {!pv.current.code && pv.saveCurrent ? <Button size="sm" variant="secondary" data-testid="projects-open-save" onClick={pv.saveCurrent}>{tr('ws.rvux.open_save')}</Button> : null}
                <Button size="sm" data-testid="projects-open-gantt" onClick={pv.goGantt}>{tr('ws.rvux.open_gantt')}</Button>
              </div>
            ) : null}
            </div>
            <Tagged tag={tagTools}>
              <SectionHead
                title={tr(SHELF_HEAD[shelf])}
                left={<Tabs items={tabs} value={tabLabel(shelf)} onChange={(l) => setShelf(SHELVES[tabs.indexOf(l)])} />}
                right={
                  <>
                    {shelf === 'templates' || shelf === 'demos' ? filter : null}
                    <SelectMenu value={sort} onChange={setSort} options={[{ value: 'code', label: tr('ws.rvux.shelf_by_code') }, { value: 'edited', label: tr('ws.rvux.shelf_by_edited') }]} />
                    <SortButton value={dir} onChange={setDir} />
                    <ViewToggle value={view} onChange={setView} />
                    <SearchField placeholder={tr('ws.rvux.shelf_find')} width={172} value={q} onChange={setQ} />
                    <Button size="sm" icon={<Icon icon={PlusSignIcon} size={15} />} onClick={() => pv.setNew(true)}>{tr('ws.pj.new_project')}</Button>
                  </>
                }
              />
            </Tagged>
            {on('mine') ? (mine.length ? (
              <div key={shelf + sort + dir + view + q} className="ui-as-folders" data-view={view}>{mine.map((p, i) => <ProjectFolder key={p.id} p={p} pv={pv} i={i} demo={isDemoGalleryProject(p)} />)}</div>
            ) : allMine.length || allDemos.length ? none(q) : (
              <div className="ui-as-rise ui-as-files-empty pj-empty-line">
                <EmptyState title={tr('ws.pj.empty_hd')} text={tr('ws.pj.empty_text')} action={<Button size="sm" variant="secondary" data-testid="projects-demo-jump" onClick={() => { setShelf('all'); setTimeout(() => { const el = document.getElementById('projects-demos'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }}>{tr('ws.rvux.demo_jump')}</Button>} />
              </div>
            )) : null}
            {on('templates') ? <>
              {shelf === 'all' ? <SectionHead title={tr('ws.pj.templates')} right={filter} /> : null}
              {templates.length ? <div key={shelf + q + types} className="ui-as-templates ui-as-file-grid">{templates.map((c, i) => <CatalogTile key={c.key} c={c} pv={pv} i={i} />)}</div> : none(q)}
            </> : null}
            {on('demos') ? <>
              <i id="projects-demos" />
              {shelf === 'all' ? <SectionHead title={tr('ws.pj.demos')} /> : null}
              <DemoFeature pv={pv} choice={choice} setChoice={setChoice} />
              <p className="projects-lead">{tr('ws.pj.demos_lead')}</p>
              {demos.length && shelf === 'demos' ? <div className="ui-as-folders pj-demo-saved" data-view={view}>{demos.map((p, i) => <ProjectFolder key={p.id} p={p} pv={pv} i={i} demo />)}</div> : null}
              {demoCat.length ? <div key={shelf + q + types} className="ui-as-templates ui-as-file-grid">{demoCat.map((c, i) => <CatalogTile key={c.key} c={c} pv={pv} i={i} />)}</div> : shelf === 'demos' && demos.length ? null : none(q)}
            </> : null}
            {on('docs') ? <>
              {['portfolios', 'documents'].map(g => {
                const ls = HOME_LAUNCHERS.filter(l => l.group === g && FEATURES.some(f => f.id === l.id));
                return ls.length ? <React.Fragment key={g}><SectionHead title={tr('ws.pj.' + g)} /><div className="ui-as-folders" data-view={view} data-testid={'home-group-' + g[0].toUpperCase() + g.slice(1)}>{ls.map((l, i) => <LauncherFolder key={l.id} l={l} i={i} />)}</div></React.Fragment> : null;
              })}
              <FolderLibrary pv={pv} />
            </> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
