// Quick access (U06), lazy chunk: the breadcrumb bar with back / forward, the floating mini toolbar over a selection and the small dialogs
// (assign, duration, delay) the toolbar, the context menus and the hotkeys open. Every edit is a plan from logic/quickEdit.js committed through
// api.commit: one gesture, one undo step. A viewer sees the buttons greyed with the reason.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import * as QE from '../logic/quickEdit.js';
import * as NV from '../logic/navigate.js';
import { kitOn, kitEmit } from '../logic/kitBus.js';
import { getHotkeys, formatCombo, detectPlatform } from '../logic/hotkeys.js';
import { getNavHistory } from './navStore.js';
import { reveal } from './reveal.js';
import { MIME } from '../logic/dnd.js';

const key = (id) => { const k = getHotkeys().keyOf(id); return k ? formatCombo(k, detectPlatform()) : ''; };
const selOf = (app) => app.wsApi().selection();

// ---------------------------------------------------------------- the dialogs of the toolbar
export function QuickDialog({ app, kind, at, onClose }) {
  const api = app.wsApi(), p = api.project(), ids = selOf(app), role = api.role();
  const first = p.activities.find(a => a.id === ids[0]);
  const [res, setRes] = useState((p.resources[0] || {}).id || ''), [units, setUnits] = useState(1), [replace, setReplace] = useState(false);
  const [num, setNum] = useState(kind === 'duration' ? (first ? first.dur : 1) : 1);
  const ref = useRef(null), [xy, setXy] = useState({ x: Math.max(8, Math.min(at.x, window.innerWidth - 320)), y: Math.max(8, at.y) });
  useLayoutEffect(() => { const r = ref.current && ref.current.getBoundingClientRect(); if (r) setXy(c => ({ x: c.x, y: Math.max(8, Math.min(c.y, window.innerHeight - r.height - 8)) })); }, [kind]);
  useEffect(() => { const el = ref.current && ref.current.querySelector('input,select'); if (el) el.focus(); }, []);
  const preview = useMemo(() => (kind === 'assign' && res ? QE.assignPreview(p, api.cpm(), ids, res, { replace, units: +units || 1 }) : null), [kind, res, units, replace]);
  const apply = () => {
    let plan;
    if (kind === 'assign') plan = QE.assignResource(p, ids, res, { role, units: +units, replace });
    else if (kind === 'duration') plan = QE.setDurations(p, ids, num, { role });
    else plan = QE.delayActivities(p, api.cpm(), ids, num, { role });
    if (!plan.ok) { api.toast(tr('ws.q.no_' + plan.reason)); return; }
    const r = api.commit(plan.edited, plan.label);
    if (r.ok) { api.select(ids); onClose(); } else api.toast(r.error || tr('ws.q.no_solve'));
  };
  const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
  return createPortal(
    <div className="kit-quick-dlg" role="dialog" aria-label={tr('ws.q.dlg_' + kind)} data-testid={'kit-q-' + kind} ref={ref} style={{ left: xy.x, top: xy.y }} onKeyDown={onKey}>
      <div className="qd-hd">{tr('ws.q.dlg_' + kind)}<span className="qd-sub">{tr('ws.q.rows', { n: ids.length })}</span></div>
      {kind === 'assign' ? (
        <>
          <label>{tr('ws.q.resource')}<select value={res} onChange={e => setRes(e.target.value)} data-testid="kit-q-res">{p.resources.map(r => <option key={r.id} value={r.id}>{r.id} {r.name} ({tr('ws.q.cap')} {r.cap})</option>)}</select></label>
          <label>{tr('ws.q.units')}<input type="number" min="1" max="999" value={units} onChange={e => setUnits(e.target.value)} data-testid="kit-q-units" /></label>
          <label className="ck"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} data-testid="kit-q-replace" />{tr('ws.q.replace')}</label>
          {preview && preview.ok ? <div className="qd-pv" data-testid="kit-q-preview">{tr('ws.q.peak', { res, a: preview.peakBefore, b: preview.peakAfter, cap: preview.cap })} &middot; {tr('ws.q.over', { a: preview.overBefore, b: preview.overAfter })}</div> : null}
        </>
      ) : (
        <label>{kind === 'duration' ? tr('ws.q.duration_wd') : tr('ws.q.delay_wd')}<input type="number" step="1" value={num} onChange={e => setNum(e.target.value)} data-testid="kit-q-num" /></label>
      )}
      <div className="qd-ft"><button type="button" className="btn ink" onClick={apply} data-testid="kit-q-apply">{tr('ws.q.apply')}</button><button type="button" className="btn" onClick={onClose}>{tr('ws.pal.close')}</button></div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- the mini toolbar over a selection (Gantt)
export function MiniToolbar({ app, v }) {
  const api = app.wsApi(), prefs = api.prefs('U06');
  const [pos, setPos] = useState(null), [dlg, setDlg] = useState(null), [hidden, setHidden] = useState(null);
  const ids = app.state.tab === 'gantt' ? selOf(app) : [];
  const sigKey = ids.join(',');
  const enabled = prefs.get('mini', true) !== false;
  const viewer = api.role() === 'viewer';
  useEffect(() => { setHidden(null); }, [sigKey]);
  useEffect(() => kitOn('quick', (m) => {
    const sc = document.querySelector('[data-testid="gantt-scroll"]'), r = sc ? sc.getBoundingClientRect() : { left: 300, top: 200, width: 600 };
    setDlg({ kind: m.do, at: pos ? { x: pos.x, y: pos.y + 44 } : { x: r.left + r.width / 2 - 140, y: r.top + 80 } });
  }), [pos]);
  // the position is kept in a ref as well: the layout effect below runs after every render, so it must not schedule a state update unless the place really moved
  const posRef = useRef(null);
  const move = (next) => {
    const p = posRef.current;
    if (next === null ? p === null : p && Math.abs(p.x - next.x) < 1 && Math.abs(p.y - next.y) < 1) return;
    posRef.current = next; setPos(next);
  };
  const place = () => {
    if (!ids.length || app.state.tab !== 'gantt') { move(null); return; }
    const els = ids.map(id => document.querySelector('[data-testid="gt-row-' + id + '"]')).filter(Boolean);
    const sc = document.querySelector('[data-testid="gantt-scroll"]');
    if (!els.length || !sc) { move(null); return; }
    const rs = els.map(e => e.getBoundingClientRect()), top = Math.min(...rs.map(r => r.top)), bottom = Math.max(...rs.map(r => r.bottom));
    const box = sc.getBoundingClientRect();
    if (bottom < box.top + 40 || top > box.bottom) { move(null); return; }
    const w = 400, x = Math.max(8, Math.min(box.left + box.width * 0.55 - w / 2, window.innerWidth - w - 8));
    const y = top - 42 < box.top + 46 ? Math.min(bottom + 6, box.bottom - 40) : top - 42;
    move({ x, y });
  };
  useLayoutEffect(place);
  useEffect(() => {
    let raf = 0; const f = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };
    window.addEventListener('scroll', f, true); window.addEventListener('resize', f);
    const key = (e) => { if (e.key === 'Escape' && ids.length && !dlg && !(e.target.closest && e.target.closest('input,textarea,select,[role=dialog]'))) setHidden(sigKey); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', f, true); window.removeEventListener('resize', f); window.removeEventListener('keydown', key); if (raf) cancelAnimationFrame(raf); };
  }, [sigKey, !!dlg]);
  const ws = app.state.ws, covered = !!(ws && ws.groups && ws.groups.some(g => g.max || (g.mode === 'float' && !g.min))); // a floating or maximised window is above the Gantt: the toolbar stays out of its way
  const show = enabled && pos && hidden !== sigKey && ids.length > 0 && !covered;
  const run = (id) => { const c = api.hotkeys; void c; kitCommand(app, id); };
  const btn = (id, label, cmd, off, reason) => (
    <button type="button" className="km-b" disabled={off} data-testid={'kit-mini-' + id} onClick={() => run(cmd)} {...api.tip('gantt:mini', off ? reason : tr('ws.q.tip_' + id), { hotkey: cmd })} aria-label={label}>{label}</button>
  );
  return (
    <>
      {show ? createPortal(
        <div className="kit-mini" role="toolbar" aria-label={tr('ws.q.mini')} data-testid="kit-mini" style={{ left: pos.x, top: pos.y }}>
          <span className="km-n" data-testid="kit-mini-count">{tr('ws.q.n_selected', { n: ids.length })}</span>
          {btn('link', tr('ws.q.b_link'), 'edit.link', viewer || ids.length < 2, viewer ? tr('ws.cmd.r_viewer') : tr('ws.cmd.r_select_two'))}
          {btn('unlink', tr('ws.q.b_unlink'), 'edit.unlink', viewer || ids.length < 2, viewer ? tr('ws.cmd.r_viewer') : tr('ws.cmd.r_select_two'))}
          {btn('assign', tr('ws.q.b_assign'), 'edit.assign', viewer, tr('ws.cmd.r_viewer'))}
          {btn('duration', tr('ws.q.b_duration'), 'edit.duration', viewer, tr('ws.cmd.r_viewer'))}
          {btn('delay', tr('ws.q.b_delay'), 'edit.delay', viewer, tr('ws.cmd.r_viewer'))}
          {btn('filter', tr('ws.q.b_filter'), 'view.filter-selection', false, '')}
          <button type="button" className="km-b km-x" aria-label={tr('ws.pal.close')} data-testid="kit-mini-close" onClick={() => setHidden(sigKey)}>&times;</button>
        </div>, document.body) : null}
      {dlg ? <QuickDialog app={app} kind={dlg.kind} at={dlg.at} onClose={() => setDlg(null)} /> : null}
    </>
  );
}

/** run a command of the list by id with the app (the toolbar, like the palette, uses the same handlers) */
function kitCommand(app, id) {
  import('../logic/commands.js').then(({ COMMANDS, commandState }) => {
    const c = COMMANDS.find(x => x.id === id);
    const ctx = { app, api: app.wsApi(), t: tr };
    if (!c) return;
    const st = commandState(c, ctx);
    if (st.disabled) { ctx.api.toast(/^ws\./.test(st.reason) ? tr(st.reason) : st.reason); return; }
    c.run(ctx);
  });
}

// ---------------------------------------------------------------- the breadcrumb bar, back and forward, the resource chips
const Seg = ({ id, label, sub, items, onPick, open, setOpen }) => (
  <span className="kq-seg">
    <button type="button" className={'kq-sg' + (open === id ? ' on' : '')} aria-haspopup="menu" aria-expanded={open === id ? 'true' : 'false'} data-testid={'kit-crumb-' + id} onClick={() => setOpen(open === id ? null : id)}>
      <b>{label}</b>{sub ? <small>{sub}</small> : null}<i aria-hidden="true">&#9662;</i>
    </button>
    {open === id ? (
      <div className="kit-menu" role="menu" data-testid={'kit-crumb-menu-' + id}>
        {items.map(it => <button type="button" role="menuitem" key={it.key} className={it.on ? 'on' : ''} data-testid={'kit-crumb-item-' + it.key} onClick={(e) => { setOpen(null); onPick(it, e); }}><span className="kq-lb">{it.label}</span>{it.note ? <small>{it.note}</small> : null}</button>)}
        {items.foot ? items.foot : null}
      </div>
    ) : null}
  </span>
);

export function QuickBar({ app, v }) {
  const api = app.wsApi(), prefs7 = api.prefs('U07');
  const hist = getNavHistory();
  const [open, setOpen] = useState(null), [, bump] = useState(0), [strip, setStrip] = useState(() => prefs7.get('strip', true) !== false);
  const navigating = useRef(0);
  const tab = app.state.tab, p = app.project, ids = selOf(app), sel = ids[0] || null;
  const info = app.state.ready && app.wsShellInfo ? app.wsShellInfo() : null;
  const cpm = api.cpm();
  const crit = cpm && cpm.critical ? cpm.critical : new Set();
  // history: every tab and every first selected activity is a step; going back or forward does not add one
  useEffect(() => {
    if (!app.state.ready || !['gantt', 'data', 'dash', 'agent'].includes(tab)) return;
    if (Date.now() < navigating.current) return;
    const a = p && sel ? p.activities.find(x => x.id === sel) : null;
    hist.push(a ? { kind: 'act', tab, id: a.id, label: a.id + ' ' + a.name } : { kind: 'tab', tab, label: (v.mainTabs.find(t => t.key === tab) || {}).label || tab });
    bump(n => n + 1);
  }, [tab, sel, app.state.ready]);
  const goEntry = (e) => {
    if (!e) return;
    navigating.current = Date.now() + 500;
    if (e.tab && e.tab !== app.state.tab) api.goTab(e.tab);
    if (e.id) reveal(app, e.id, { tab: false }); else api.select([]);
    bump(n => n + 1);
  };
  useEffect(() => kitOn('nav', ({ dir }) => goEntry(dir < 0 ? hist.back() : hist.forward())), []);
  useEffect(() => { const off = kitOn('quick-prefs', () => bump(n => n + 1)); return off; }, []);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!(e.target.closest && e.target.closest('.kit-quickbar .kq-seg,.kit-hist'))) setOpen(null); };
    const key = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', key, true); };
  }, [open]);
  if (!app.state.ready || !p || !['gantt', 'data'].includes(tab)) return null;

  const act = sel ? p.activities.find(a => a.id === sel) : null;
  const phases = NV.phasesOf(p, crit);
  const wbs = act ? (act.wbs || '') : null;
  const projRows = app.state.projRows || [], active = app.projActive ? app.projActive() : null;
  const projItems = projRows.map(r => ({ key: 'p' + r.id, label: r.name, note: r.code, on: !!(active && active.project.id === r.id), row: r }));
  projItems.foot = <button type="button" role="menuitem" className="kq-foot" data-testid="kit-crumb-all" onClick={() => { setOpen(null); api.goTab('projects'); }}>{tr('ws.nav.all_projects')}</button>;
  const verItems = active ? [...active.project.cutoffs].sort((a, b) => (a.cutoff_date < b.cutoff_date ? 1 : -1)).map((c, i, arr) => ({ key: 'v' + c.id, label: c.label, note: c.cutoff_date + (i === arr.length - 1 ? ' ' + tr('ws.nav.baseline') : ''), on: c.id === active.cutoff.id, cid: c.id })) : [];
  const phItems = phases.map(ph => ({ key: 'w' + ph.name, label: ph.name || tr('ws.nav.no_phase'), note: tr('ws.nav.act_crit', { a: ph.count, c: ph.crit }), on: ph.name === wbs, ph }));
  phItems.foot = <div className="kq-foot kq-hint" data-testid="kit-crumb-hint">{tr('ws.nav.phase_hint')}</div>;
  const actItems = act ? NV.siblingsOf(p, act.id).map(a => ({ key: 'a' + a.id, label: a.id + ' ' + a.name, note: a.dur + ' ' + tr('ws.nav.wd'), on: a.id === act.id, id: a.id })) : [];
  const tabLabel = (k) => ((v.mainTabs || []).find(x => x.key === k) || (v.labTabs || []).find(x => x.key === k) || { label: k }).label;
  const list = hist.list();
  const fmtAgo = (m) => (m < 1 ? tr('ws.nav.now_') : tr('ws.nav.min_ago', { n: m }));
  const resources = QE.resourcesOf(p);
  const back = hist.canBack(), fwd = hist.canForward();
  return (
    <div className="kit-quickbar" data-testid="kit-quickbar" data-ctx="quickbar">
      <div className="kq-bar">
        <span className="kq-nav">
          <button type="button" className="kq-ib" disabled={!back} aria-label={tr('ws.nav.back')} data-testid="kit-back" onClick={() => goEntry(hist.back())} {...api.tip('quickbar:back', tr('ws.nav.back'), { hotkey: 'view.back' })}>&#8592;</button>
          <button type="button" className="kq-ib" disabled={!fwd} aria-label={tr('ws.nav.forward')} data-testid="kit-forward" onClick={() => goEntry(hist.forward())} {...api.tip('quickbar:forward', tr('ws.nav.forward'), { hotkey: 'view.forward' })}>&#8594;</button>
          <button type="button" className="kq-ib kq-hs" aria-haspopup="menu" aria-expanded={open === 'hist' ? 'true' : 'false'} aria-label={tr('ws.nav.history')} data-testid="kit-history" onClick={() => setOpen(open === 'hist' ? null : 'hist')} {...api.tip('quickbar:history', tr('ws.nav.history'))}>&#9662;</button>
          {open === 'hist' ? (
            <div className="kit-menu kit-hist" role="menu" data-testid="kit-hist-menu">
              {list.slice(0, 10).map(e => <button type="button" role="menuitem" key={e.k} className={e.now ? 'on' : ''} data-testid={'kit-hist-' + e.k} onClick={() => { setOpen(null); goEntry(hist.go(e.k)); }}><span className="kq-lb">{e.label}</span><small>{e.now ? tr('ws.nav.now') : fmtAgo(e.ago)} &middot; {tabLabel(e.tab)}</small></button>)}
            </div>
          ) : null}
        </span>
        <nav className="kq-crumbs" aria-label={tr('ws.nav.breadcrumb')}>
          <Seg id="project" label={info ? info.name : ''} sub={info && info.code ? info.code : ''} items={projItems} open={open} setOpen={setOpen} onPick={(it) => app.projRequestOpen && app.projRequestOpen(it.row)} />
          {active ? <><span className="kq-sp">&rsaquo;</span><Seg id="version" label={active.cutoff.label} sub={active.cutoff.cutoff_date} items={verItems} open={open} setOpen={setOpen} onPick={(it) => app.projGo && app.projGo(active.project, it.cid)} /></> : null}
          {wbs != null ? <><span className="kq-sp">&rsaquo;</span><Seg id="wbs" label={wbs || tr('ws.nav.no_phase')} items={phItems} open={open} setOpen={setOpen}
            onPick={(it, e) => { if (e && (e.ctrlKey || e.metaKey)) app.setState(s => ({ gantt: { ...(s.gantt || {}), focus: { ids: it.ph.ids, label: it.ph.name } } })); else reveal(app, it.ph.ids[0], { tab: false }); }} /></> : null}
          {act ? <><span className="kq-sp">&rsaquo;</span><Seg id="act" label={act.id + ' ' + act.name} items={actItems} open={open} setOpen={setOpen} onPick={(it) => reveal(app, it.id, { tab: false })} /></> : null}
        </nav>
        <span className="kq-sp2" />
        <button type="button" className="kq-tb" data-testid="kit-find-open" onClick={() => kitEmit('find')} {...api.tip('quickbar:find', tr('ws.nav.find'), { hotkey: 'find.open' })}>{tr('ws.nav.find')} <kbd>{key('find.open')}</kbd></button>
        <button type="button" className="kq-tb" data-testid="kit-goto-open" onClick={() => kitEmit('goto')} {...api.tip('quickbar:goto', tr('ws.nav.goto'), { hotkey: 'find.go-to' })}>{tr('ws.nav.goto')} <kbd>{key('find.go-to')}</kbd></button>
        <button type="button" className={'kq-tb' + (strip ? ' on' : '')} aria-pressed={strip ? 'true' : 'false'} data-testid="kit-strip-toggle" onClick={() => { prefs7.set('strip', !strip); setStrip(!strip); }} {...api.tip('quickbar:strip', tr('ws.dnd.strip_tip'))}>{tr('ws.dnd.strip')}</button>
      </div>
      {strip && tab === 'gantt' ? (
        <div className="kq-chips" data-testid="kit-res-strip" role="list" aria-label={tr('ws.dnd.strip')}>
          <span className="kq-lb">{tr('ws.dnd.strip_hint')}</span>
          {resources.map(r => (
            <span key={r.id} role="listitem" className="kq-chip" draggable={api.role() !== 'viewer'} data-res={r.id} data-testid={'kit-chip-' + r.id} title={api.role() === 'viewer' ? tr('ws.dnd.no_resource_viewer') : tr('ws.dnd.chip_tip', { id: r.id })}
              onDragStart={(e) => { e.dataTransfer.setData(MIME.res, r.id); e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'copy'; }}>
              <i style={{ background: r.color || '#8A8264' }} />{r.id}<small>{tr('ws.q.cap')} {r.cap}</small>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
