// Document tabs above the workspace (U08): the projects / versions open in this session. Each tab shows the project, the version, its data
// date, the calculation profile and an unsaved dot. A click switches the live version (asking first when there are unsaved edits: save a
// version, discard, or cancel); right-click (or the menu key) gives Open beside current, Duplicate as scenario, Pin as baseline, Close
// others, Reveal in Projects. Drag a tab onto the workspace to compare it beside the open one in the side-by-side window (U08).
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { getDocTabs, tabFromRow, neighbour, compareTarget, openBeside } from '../logic/docTabs.js';

const CALC = { day: 'ws.dt.calc_day', spider: 'ws.dt.calc_spider', p6: 'ws.dt.calc_p6' };
const DRAG = 'application/x-ws-doc';

export default function DocTabs({ app }) {
  const tabs = getDocTabs(app.wsUser ? app.wsUser() : 'local');
  useSyncExternalStore(tabs.subscribe, tabs.version, tabs.version);
  const [pending, setPending] = useState(null); // { tab } waiting for the unsaved-changes answer
  const [drag, setDrag] = useState(null);       // cid being dragged
  const [over, setOver] = useState(null);       // 'left' | 'right' | null
  const q = getQuick();
  const a = app.projActive ? app.projActive() : null;
  const rows = app.state.projRows || [];
  const dirty = app.wsDirty ? app.wsDirty() : false;
  const calc = app.calcProfile ? app.calcProfile() : '';

  // the open version is always a tab; stale tabs (deleted versions) go
  useEffect(() => { if (rows.length) tabs.prune(rows); }, [rows]);
  useEffect(() => { if (a) tabs.add(tabFromRow(a.project, a.cutoff, { calc })); }, [a && a.cutoff.id, a && a.cutoff.label, a && a.cutoff.cutoff_date, calc]);

  useEffect(() => {
    if (!pending) return undefined;
    const k = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPending(null); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [pending]);

  const list = tabs.list();
  if (!list.length) return null;
  const activeCid = a ? a.cutoff.id : null;
  const rowOf = (t) => rows.find(r => r.id === t.pid);

  const open = (t) => { const r = rowOf(t); if (r) app.projGo(r, t.cid); };
  const openNow = (t) => { const r = rowOf(t); if (r) app.projOpen(r, t.cid); }; // Discard was the answer to this guard: projGo would ask again (F02 wsGuard)
  const switchTo = (t) => { if (t.cid === activeCid) return; if (dirty && a) setPending({ tab: t }); else open(t); };
  const closeTab = (t) => {
    if (t.cid === activeCid) { const n = neighbour(list, t.cid); if (n != null) { const nt = tabs.get(n); tabs.remove(t.cid); if (nt) switchTo(nt); return; } }
    tabs.remove(t.cid);
  };
  const itemOf = (key, label, hint, run, extra = {}) => ({ type: 'item', key, label, hint: hint || '', run, ...extra });
  const tabMenu = (e, t) => {
    e.preventDefault();
    const x = e.clientX || (e.currentTarget.getBoundingClientRect().left), y = e.clientY || (e.currentTarget.getBoundingClientRect().bottom);
    const row = rowOf(t);
    const hasCompare = list.length >= 2 || (row && (row.cutoffs || []).length >= 2);
    q.menu({ x, y, title: t.code + ' ' + t.label, items: [
      itemOf('beside', tr('ws.dt.m_beside'), '', () => { const other = t.cid === activeCid ? compareTarget(tabs, t.cid, rows) : t.cid; if (other != null) openBeside(app, '$cur', other); }, { disabled: !hasCompare, reason: tr('ws.dt.m_need2') }),
      itemOf('dup', tr('ws.dt.m_dup'), '', () => { const r = rowOf(t); if (r) app.projDuplicate(r); }, { disabled: !rowOf(t) || (app.wsRole && app.wsRole() === 'viewer'), reason: tr('ws.cmd.reason_viewer') }),
      itemOf('pin', t.baseline ? tr('ws.dt.m_unpin') : tr('ws.dt.m_pin'), '', () => tabs.toggleBaseline(t.cid), { on: t.baseline }),
      itemOf('close', tr('ws.dt.m_close'), '', () => closeTab(t)),
      itemOf('others', tr('ws.dt.m_others'), '', () => tabs.closeOthers(t.cid), { disabled: list.length < 2, reason: tr('ws.dt.m_need2') }),
      itemOf('reveal', tr('ws.dt.m_reveal'), '', () => app.setState({ tab: 'projects' })),
    ] });
  };
  const addMenu = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), items = [];
    for (const row of rows.slice(0, 12)) {
      const latest = row.cutoffs && row.cutoffs.length ? [...row.cutoffs].sort((a1, b1) => String(b1.cutoff_date || '').localeCompare(String(a1.cutoff_date || '')))[0] : null;
      if (latest) items.push(itemOf('p' + row.id, row.code + ' · ' + row.name, latest.label + ' ' + latest.cutoff_date, () => { const t = tabFromRow(row, latest); tabs.add(t); switchTo(t); }, { on: a && a.project.id === row.id }));
    }
    items.push(itemOf('all', tr('ws.q.bc_all_projects'), '', () => app.setState({ tab: 'projects' })));
    q.menu({ x: r.left, y: r.bottom + 4, title: tr('ws.dt.new_tab'), items });
  };

  // dropping a tab on the workspace: the left half puts it left of the open version, the right half right of it
  const zone = (e) => { const b = e.currentTarget.getBoundingClientRect(); return e.clientX < b.left + b.width / 2 ? 'left' : 'right'; };
  const drop = (e) => {
    e.preventDefault();
    const cid = Number(e.dataTransfer.getData(DRAG)) || drag, z = zone(e);
    setDrag(null); setOver(null);
    if (cid == null || cid === activeCid) return;
    if (z === 'left') openBeside(app, cid, '$cur'); else openBeside(app, '$cur', cid);
  };
  const hostEl = drag != null && typeof document !== 'undefined' ? document.querySelector('.ws-host') : null;
  const hb = hostEl ? hostEl.getBoundingClientRect() : null;

  return (
    <div className="wq-tabs" role="tablist" aria-label={tr('ws.dt.aria')} data-testid="wq-doctabs">
      {list.map(t => {
        const on = t.cid === activeCid;
        const row = rowOf(t);
        const cuts = row && row.cutoffs ? [...row.cutoffs].sort((a1, b1) => String(a1.cutoff_date || '').localeCompare(String(b1.cutoff_date || ''))) : [];
        return (
          <div key={t.pid} className={'tab' + (on ? ' on' : '') + (t.baseline ? ' base' : '')} role="tab" aria-selected={on ? 'true' : 'false'} tabIndex={0} data-testid={'wq-tab-' + t.cid} data-project-tab={t.pid} draggable
            onClick={() => switchTo(t)} onContextMenu={e => tabMenu(e, t)} onAuxClick={e => { if (e.button === 1) { e.preventDefault(); closeTab(t); } }} onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}
            onKeyDown={e => { if (e.target.tagName === 'SELECT') return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTo(t); } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) tabMenu(e, t); }}
            onDragStart={e => { e.dataTransfer.setData(DRAG, String(t.cid)); e.dataTransfer.effectAllowed = 'copy'; setDrag(t.cid); }} onDragEnd={() => { setDrag(null); setOver(null); }}
            title={t.name + ' - ' + t.label + ' - ' + tr('ws.dt.data_date') + ' ' + t.date}>
            <b>{t.code}</b>
            {cuts.length > 1 ? (
              <select className="ver-pick" data-testid={'wq-tab-ver-' + t.pid} value={t.cid} aria-label={t.code + ' version'}
                onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
                onChange={e => { const next = cuts.find(c => c.id === Number(e.target.value)); if (next) switchTo(tabFromRow(row, next, { calc })); }}>
                {cuts.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            ) : <span className="v">{t.label}</span>}
            <span className="d">{t.date}</span>
            {on && dirty ? <i className="dot" data-testid="wq-tab-dirty" title={tr('ws.dt.unsaved')} aria-label={tr('ws.dt.unsaved')} /> : null}
            {t.baseline ? <span className="bs" data-testid={'wq-tab-base-' + t.cid}>{tr('ws.dt.baseline')}</span> : null}
            {(on ? calc : t.calc) && CALC[on ? calc : t.calc] ? <span className="cc" data-testid={'wq-tab-calc-' + t.cid}>{tr(CALC[on ? calc : t.calc])}</span> : null}
            <button type="button" className="x" data-testid={'wq-tab-x-' + t.cid} aria-label={tr('ws.dt.close', { name: t.code + ' ' + t.label })} title={tr('ws.dt.close', { name: t.code + ' ' + t.label })} onClick={e => { e.stopPropagation(); closeTab(t); }}>&times;</button>
          </div>
        );
      })}
      <button type="button" className="new" data-testid="wq-tab-new" aria-haspopup="menu" aria-label={tr('ws.dt.new_tab')} title={tr('ws.dt.new_tab')} onClick={addMenu}>+</button>
      {drag != null && hb ? (
        <div className="wq-split-zones" data-testid="wq-split-zones" style={{ left: hb.left, top: hb.top, width: hb.width, height: hb.height }} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(zone(e)); }} onDragLeave={() => setOver(null)} onDrop={drop}>
          <div className={'z' + (over === 'left' ? ' on' : '')} data-testid="wq-split-left"><b>{tr('ws.dt.zone_left')}</b></div>
          <div className={'z' + (over === 'right' ? ' on' : '')} data-testid="wq-split-right"><b>{tr('ws.dt.zone_right')}</b></div>
        </div>
      ) : null}
      {pending && a ? (
        <div className="wq-scrim" data-testid="wq-dirty-scrim"><div className="wq-modal" role="alertdialog" aria-modal="true" aria-label={tr('ws.dt.dirty_title')} data-testid="wq-dirty">
          <b>{tr('ws.dt.dirty_title', { name: a.project.code + ' ' + a.cutoff.label })}</b>
          <p className="note">{tr('ws.dt.dirty_body')}</p>
          <div className="row">
            <button type="button" className="btn sm primary" data-testid="wq-dirty-save" onClick={async () => { const t = pending.tab; setPending(null); const c = await app.projSaveVersion(a.cutoff.id); if (c) open(t); }}>{tr('ws.dt.dirty_save')}</button>
            <button type="button" className="btn sm" data-testid="wq-dirty-discard" onClick={() => { const t = pending.tab; setPending(null); openNow(t); }}>{tr('ws.dt.dirty_discard')}</button>
            <button type="button" className="btn sm" data-testid="wq-dirty-cancel" onClick={() => setPending(null)}>{tr('ws.dt.dirty_cancel')}</button>
          </div>
        </div></div>
      ) : null}
    </div>
  );
}
