// E-07 project-tree navigation (after the project window of a classic scheduling desktop): a tree of Projects, Portfolios and Documents on the left, the launchers of the selected
// object on the right, as a grid of coloured icons in titled groups (logic/navMode.js SPIDER_GROUPS). Shown instead of the grouped ribbon when the header's Navigation switch says "Project tree"; the switch (NavSeg) is always on screen, so the ribbon is one click away.
// Lazy chunk (Header loads it only in tree mode). Logic: logic/navMode.js. Opening an object: double-click or Enter on its row; a project that fails to open stays in the list with its reason, Retry or Hide.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { TI } from './treeIcons.jsx';
import { FEATURES } from '../features.js';
import { openFeature } from '../open.js';
import { bus } from '../components/useBus.js';
import { lockOf } from '../logic/editions.js';
import { recentExports } from '../../analysis/reports/manifest.js';
import { bestEffort } from '../../util/safe.js';
import { readSolvKey } from '../../util/storageMigrate.js';
import { isDemoGalleryProject } from '../../projects/store.js';
import * as NM from '../logic/navMode.js';

const clampW = (w) => Math.max(160, Math.min(520, w));
const sectionLabel =(id) => tr('ws.tree.s_' + id);

export default function SpiderTree({ app, tabs }) {
  const [open, setOpen] = React.useState({ 's:projects': true, 's:portfolios': true, 's:documents': true });
  const [sel, setSel] = React.useState(''), [focus, setFocus] = React.useState('s:projects');
  const [shut, setShut] = React.useState({}), [failed, setFailed] = React.useState({}), [hidden, setHidden] = React.useState([]), [busy, setBusy] = React.useState('');
  const keyed = React.useRef(false), root = React.useRef(null);
  // width of the object list: drag the splitter or press Left / Right on it; kept per browser
  const [lw, setLw] = React.useState(() => { try { return clampW(+readSolvKey('solv.navtree.w', 'schedmate.navtree.w') || 250); } catch { return 250; } });
  React.useEffect(() => { try { localStorage.setItem('solv.navtree.w', String(lw)); } catch (e) { bestEffort('storage blocked: the tree width holds for the session')(e); } }, [lw]);
  const splitDrag = (e) => {
    const x0 = e.clientX, w0 = lw;
    const mv = (m) => setLw(clampW(w0 + m.clientX - x0)), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const rows = app.state.projRows || [], a = app.projActive ? app.projActive() : null, activeId = a ? a.project.id : null;
  const docs = React.useMemo(() => recentExports().list(), [app.state.tab]);
  const model = NM.treeModel({ rows, activeId, current: !a && app.project ? { name: app.project.name, count: (app.project.activities || []).length } : null, failed, hidden, docs, isDemo: isDemoGalleryProject });
  const flat = NM.visibleRows(model, open), all = model.flatMap(s => s.items.flatMap(i => [i, ...(i.children || [])]));
  const find = (k) => all.find(i => i.key === k) || null;
  const cur = find(sel) || find(activeId ? 'p:' + activeId : 'p:current');
  const projOf = (it) => (it && (it.kind === 'project' || it.kind === 'member') ? rows.find(p => p.id === it.id) : null);
  const label = (it) => (it.kind === 'portfolio' ? tr('ws.tree.pf_all') : it.label);
  React.useEffect(() => { if (keyed.current && root.current) { keyed.current = false; const el = root.current.querySelector('[data-nt-key="' + focus + '"]'); if (el) el.focus(); } }, [focus]);

  // open a project; a refusal (not the Save / Discard / Cancel prompt) marks the row failed with the reason the app gave
  const openProject = async (p) => {
    setBusy(p.id);
    const ok = await app.projGo(p);
    await new Promise(r => setTimeout(r, 0)); // projUi.error is set by the same call
    const err = app.state.projUi && app.state.projUi.error;
    setBusy('');
    setFailed(f => { const n = { ...f }; if (ok) delete n[p.id]; else if (err) n[p.id] = err; return n; });
    return ok;
  };
  const goTab = async (key, p) => { if (p && p.id !== activeId && !(await openProject(p))) return; if (tabs[key]) tabs[key].onClick(); };
  const defaultView = async (it) => {
    const p = projOf(it);
    if (it.current) { if (tabs.gantt) tabs.gantt.onClick(); return; }
    if (p) { if (await openProject(p) && tabs.gantt) tabs.gantt.onClick(); return; }
    if (it.kind === 'portfolio') openFeature('F75'); else if (it.kind === 'document') openFeature('F47');
  };
  const onKey = (e, it) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (it.item) { setSel(it.key); defaultView(it.item); } else setOpen(o => ({ ...o, [it.key]: !o[it.key] })); return; }
    const r = NM.treeKey(flat, open, it.key, e.key);
    if (!r) return;
    e.preventDefault(); keyed.current = true;
    if (r.open != null) setOpen(o => ({ ...o, [it.key]: r.open }));
    setFocus(r.focus);
  };
  const empty = !model[0].count;
  // the status bar reads the counts of what the tree lists (open projects, portfolios), only while the tree is shown
  const nP = model[0].count, nF = model[1].count;
  React.useEffect(() => { bus.set('navcounts', { projects: nP, portfolios: nF }); }, [nP, nF]);
  React.useEffect(() => () => bus.set('navcounts', null), []);
  const newProject = () => { app.setState({ tab: 'projects' }); app.projUiSet({ new: true }); }, openFile = () => tabs.projects && tabs.projects.onClick();

  const row = (r) => {
    const it = r.item, sec = !it, k = r.key, isOpen = !!open[k], expandable = sec || (it.children && it.children.length);
    const state = it && busy && it.id === busy ? 'opening' : it ? it.state : '';
    return (
      <li role="none" key={k}>
        <div role="treeitem" className={'nt-row l' + r.level + (sel === k || (!sel && it && it.state === 'open' && it.kind === 'project') ? ' sel' : '') + (state ? ' ' + state : '')} data-nt-key={k} data-testid={'nt-' + k.replace(/[^a-z0-9]+/gi, '-')} data-state={state || undefined}
          aria-level={r.level} aria-expanded={expandable ? (isOpen ? 'true' : 'false') : undefined} aria-selected={sel === k ? 'true' : 'false'} tabIndex={focus === k ? 0 : -1}
          onFocus={() => setFocus(k)} onKeyDown={e => onKey(e, r)} onClick={() => { setFocus(k); if (sec) setOpen(o => ({ ...o, [k]: !o[k] })); else setSel(k); }}
          onDoubleClick={() => { if (it) defaultView(it); }}>
          {expandable ? <button type="button" tabIndex={-1} className="nt-car" aria-hidden="true" title={tr(isOpen ? 'ws.tree.fold' : 'ws.tree.unfold')} onClick={e => { e.stopPropagation(); setOpen(o => ({ ...o, [k]: !o[k] })); }}><G n={isOpen ? 'chevd' : 'chevr'} s={12} /></button> : <span className="nt-car" aria-hidden="true" />}
          <TI n={sec ? 'folder' : it.kind === 'document' ? 'document' : it.kind === 'portfolio' ? 'portfolio' : 'project'} s={16} />
          <span className="nt-lb">{sec ? sectionLabel(r.section) : label(it)}</span>
          {sec ? <span className="nt-n" data-testid={'nt-count-' + r.section} title={tr('ws.tree.count_tip')}>{model.find(s => s.id === r.section).count}</span> : it.count != null ? <span className="nt-n" title={tr('ws.tree.count_tip')}>{it.count}</span> : null}
          {state === 'failed' ? <span className="nt-bad" data-testid={'nt-failed-' + it.id}><G n="close" s={11} />{tr('ws.tree.failed')}</span> : null}
        </div>
        {state === 'opening' ? <div className="nt-load" role="status" data-testid="nt-opening"><i /><span>{tr('ws.tree.opening')}</span></div> : null}
        {state === 'failed' && it.kind === 'project' ? (
          <div className="nt-err" role="alert" data-testid={'nt-err-' + it.id}>
            <span>{it.reason}</span>
            <button type="button" className="btn" data-testid={'nt-retry-' + it.id} title={tr('ws.tree.retry_tip')} onClick={() => projOf(it) && openProject(projOf(it))}>{tr('ws.tree.retry')}</button>
            <button type="button" className="btn" data-testid={'nt-hide-' + it.id} title={tr('ws.tree.hide_tip')} onClick={() => setHidden(h => [...h, it.id])}>{tr('ws.tree.hide')}</button>
          </div>) : null}
      </li>
    );
  };
  const section = (s) => {
    const sr = flat.find(r => r.key === 's:' + s.id), kids = flat.filter(r => r.section === s.id && r.item);
    return (
      <ul role="group" key={s.id} className="nt-sec">
        {row(sr)}
        {open['s:' + s.id] ? (
          s.items.length ? <ul role="group">{s.items.map(it => (
            <React.Fragment key={it.key}>
              {row(kids.find(r => r.key === it.key))}
              {it.children && open[it.key] ? <ul role="group">{it.children.map(c => row(kids.find(r => r.key === c.key)))}</ul> : null}
            </React.Fragment>))}</ul>
            : <li role="none" className="nt-none" data-testid={'nt-none-' + s.id}>{tr('ws.tree.none_' + s.id)}{s.id === 'projects' ? <span className="nt-act"><button type="button" className="btn primary" data-testid="nt-new" title={tr('ws.tree.new_tip')} onClick={newProject}>{tr('ws.tree.new')}</button><button type="button" className="btn" data-testid="nt-openfile" title={tr('ws.tree.openfile_tip')} onClick={openFile}>{tr('ws.tree.openfile')}</button></span> : null}</li>
        ) : null}
      </ul>
    );
  };

  // the launcher pane: project, portfolio or document
  const p = projOf(cur), ver = p ? (p.cutoffs || []).reduce((x, y) => (!x || y.cutoff_date > x.cutoff_date ? y : x), null) : null;
  const groups = cur && cur.kind === 'portfolio' ? NM.portfolioLaunchers() : cur && (cur.kind === 'project' || cur.kind === 'member') ? NM.projectLaunchers(Object.keys(tabs)) : [];
  const dead = cur && cur.state === 'failed' ? tr('ws.tree.locked_why', { why: cur.reason }) : ''; // a project that did not open: its launchers wait for it
  const launch = (l) => {
    const nm = (k) => { const v = tr('ws.tree.l_' + k); return v === 'ws.tree.l_' + k ? null : v; };
    if (l.type === 'tab') { const t = tabs[l.key]; return <button type="button" key={'t' + l.key} className={'nt-l' + (dead ? ' locked' : t.on && (cur.current || (p && p.id === activeId)) ? ' on' : '')} data-testid={'nt-go-' + l.key} aria-disabled={dead ? 'true' : undefined} title={dead || tr('ws.hdr.h_' + l.key)} onClick={() => { if (!dead) goTab(l.key, p); }}><TI n={dead ? 'lock' : l.icon} s={22} /><span className="nt-lt">{nm(l.key) || t.label}</span></button>; }
    const f = FEATURES.find(x => x.id === l.id); if (!f) return null;
    const lk = lockOf(l.id, f.name), name = l.tab ? tr('ws.tree.pf_' + l.tab) : nm(l.lk) || f.name, sub = l.tab || l.sub;
    return (
      <button type="button" key={'w' + l.id + (sub || '')} className={'nt-l' + (lk || dead ? ' locked' : '')} data-testid={'nt-win-' + l.id + (sub ? '-' + sub : '')} aria-disabled={lk || dead ? 'true' : undefined} title={dead || (lk ? lk.tip : f.name)}
        onClick={() => { if (!dead) openFeature(l.id, l.tab ? { tab: l.tab } : l.props); }}><TI n={lk || dead ? 'lock' : l.icon} s={22} /><span className="nt-lt">{name}</span>{lk && !dead ? <span className="nt-pro" data-testid={'nt-lock-' + l.id}>{lk.tag}</span> : null}</button>
    );
  };
  const title = cur && (cur.kind === 'project' || cur.kind === 'member') ? tr('ws.tree.ph', { name: (cur.current || (p && p.id === activeId)) && NM.projectTitle(app.project, '') || cur.label }) : cur ? (cur.kind === 'document' ? cur.label : label(cur)) : '';
  return (
    <div className="navtree" data-testid="navtree" ref={root} style={{ gridTemplateColumns: lw + 'px minmax(0, 1fr)' }}>
      <nav className="nt-left" aria-label={tr('ws.tree.hd')}>
        <div className="nt-tools"><button type="button" className="btn" data-testid="nt-tool-new" title={tr('ws.tree.new_tip')} onClick={newProject}><G n="plus" s={12} />{tr('ws.tree.new_s')}</button><button type="button" className="btn" data-testid="nt-tool-open" title={tr('ws.tree.openfile_tip')} onClick={openFile}>{tr('ws.tree.openfile')}</button></div>
        <div className="nt-hd">{tr('ws.tree.hd')}</div>
        <ul role="tree" aria-label={tr('ws.tree.hd')} className="nt-tree" data-testid="nt-tree">{model.map(section)}</ul>
      </nav>
      <div className="nt-split" role="separator" aria-orientation="vertical" tabIndex={0} data-testid="nt-split" style={{ left: lw - 3 }} onPointerDown={splitDrag}
        onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setLw(w => clampW(w + (e.key === 'ArrowLeft' ? -16 : 16))); } }} />
      <section className="nt-pane" aria-label={tr('ws.tree.pane')} data-testid="nt-pane" data-kind={cur ? cur.kind : 'none'}>
        {!cur ? <div className="nt-empty" data-testid="nt-pane-empty">{empty ? tr('ws.tree.pane_none') : tr('ws.tree.pane_pick')}</div> : (
          <>
            <div className="nt-ph">
              <b data-testid="nt-title">{title}</b>
              <span className="nt-chip">{tr('ws.tree.k_' + (cur.kind === 'member' ? 'project' : cur.kind))}</span>
              {ver ? <span className="nt-chip ok">{tr('ws.tree.version', { v: ver.label })}</span> : null}
              {cur.count != null && cur.kind !== 'portfolio' ? <span className="nt-sub">{tr('ws.tree.acts', { n: cur.count })}</span> : cur.kind === 'portfolio' ? <span className="nt-sub">{tr('ws.tree.projs', { n: cur.count })}</span> : null}
              <span className="nt-sp" />
              <button type="button" className="btn primary" data-testid="nt-open-default" disabled={cur.state === 'failed'} title={cur.state === 'failed' ? cur.reason : tr('ws.tree.open_tip')} onClick={() => defaultView(cur)}>{tr('ws.tree.open_' + (cur.kind === 'member' ? 'project' : cur.kind))}</button>
            </div>
            <p className="nt-note">{tr(cur.kind === 'project' || cur.kind === 'member' ? 'ws.tree.note_pj' : 'ws.tree.note_' + cur.kind)}</p>
            <div className="nt-grid">
              {groups.map(g => <div key={g.id} className="nt-card" data-testid={'nt-grp-' + g.id}><h4><button type="button" className="nt-gt" aria-expanded={shut[g.id] ? 'false' : 'true'} data-testid={'nt-gt-' + g.id} onClick={() => setShut(o => ({ ...o, [g.id]: !o[g.id] }))}><span className="nt-gm" aria-hidden="true">{shut[g.id] ? '+' : '−'}</span><span className="nt-gl">{tr(g.id === 'portfolio' ? 'ws.tree.k_portfolio' : 'ws.tree.g_' + g.id)}</span></button></h4>{shut[g.id] ? null : <div className="nt-ls">{g.items.map(launch)}</div>}</div>)}
            </div>
          </>)}
      </section>
    </div>
  );
}
