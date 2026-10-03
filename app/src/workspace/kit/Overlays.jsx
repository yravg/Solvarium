// The overlays of the kit that open on demand: the command palette (F28, Ctrl+K), Go to activity (U06, Ctrl+G) and the Find bar (U06, Ctrl+F).
// Lazy chunk: KitHost loads it the first time one of them opens. The models are pure (logic/palette.js, logic/navigate.js).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import * as PAL from '../logic/palette.js';
import * as NV from '../logic/navigate.js';
import { COMMANDS } from '../logic/commands.js';
import { getHotkeys, detectPlatform } from '../logic/hotkeys.js';
import { kitOn } from '../logic/kitBus.js';
import { tabsOf } from './useKitKeys.js';
import { reveal } from './reveal.js';

const kindLabel = (k) => tr('ws.pal.k_' + k);
const hl = (text, h) => (h ? <>{text.slice(0, h[0])}<mark>{text.slice(h[0], h[1])}</mark>{text.slice(h[1])}</> : text);

function useModal(onClose) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); if (prev && prev.focus && document.contains(prev)) try { prev.focus(); } catch { /* element gone */ } };
  }, []);
  return ref;
}

export function Palette({ app, v, initial, onClose }) {
  const api = app.wsApi(), prefs = api.prefs('F28');
  const [q, setQ] = useState(initial || ''), [cur, setCur] = useState(0);
  const items = useMemo(() => PAL.buildPaletteItems({
    t: tr, role: api.role(), commands: COMMANDS, features: app.wsFeatures(), hotkeys: getHotkeys(), platform: detectPlatform(), tabs: tabsOf(v),
    project: app.project, reveal: (id) => reveal(app, id), state: { app, api, t: tr, tabs: tabsOf(v) },
  }), []);
  const res = useMemo(() => PAL.searchPalette(items, q, { recent: prefs.get('recent', []) }), [items, q]);
  const ref = useModal(onClose), list = useRef(null);
  useEffect(() => { setCur(0); }, [q]);
  useEffect(() => { const el = list.current && list.current.querySelector('[aria-selected="true"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [cur, res]);
  const run = (row) => {
    if (!row) return;
    const r = PAL.activate(row);
    if (r.ran) { prefs.set('recent', PAL.pushRecentId(prefs.get('recent', []), row.item.id)); onClose(); }
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur(c => Math.min(res.rows.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCur(c => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(res.rows[cur]); }
    else if (e.key === 'Tab') { e.preventDefault(); }
  };
  const noun = res.mode === 'activity' ? tr('ws.pal.activities') : tr('ws.pal.commands');
  return createPortal(
    <div className="kit-pal-bg" data-testid="kit-palette-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="kit-pal" role="dialog" aria-modal="true" aria-label={tr('ws.pal.title')} data-testid="kit-palette" ref={ref}>
        <div className="kp-hd"><span className="kp-ico" aria-hidden="true">&#8981;</span>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={tr('ws.pal.placeholder')} role="combobox" aria-expanded="true" aria-controls="kit-pal-list"
            aria-activedescendant={res.rows[cur] ? 'kit-pal-r' + cur : undefined} aria-label={tr('ws.pal.title')} data-testid="kit-palette-input" spellCheck={false} />
          <kbd>Esc</kbd></div>
        <div className="kp-bd" role="listbox" id="kit-pal-list" ref={list} data-testid="kit-palette-list">
          {res.rows.length ? res.rows.map((r, i) => (
            <div key={r.item.id} id={'kit-pal-r' + i} role="option" aria-selected={i === cur ? 'true' : 'false'} aria-disabled={r.item.disabled ? 'true' : undefined}
              className={'kp-row' + (i === cur ? ' on' : '') + (r.item.disabled ? ' off' : '')} data-testid={'kit-pal-' + r.item.id} data-kind={r.item.kind}
              onMouseMove={() => { if (cur !== i) setCur(i); }} onClick={() => run(r)}>
              <span className={'kp-kd k-' + r.item.kind}>{kindLabel(r.item.kind)}</span>
              <span className="kp-nm">{hl(r.item.name, r.hl)}</span>
              <span className="kp-pt">{r.item.path}</span>
              {r.item.disabled ? <span className="kp-why" data-testid="kit-pal-why">{r.item.reason}</span> : r.item.key ? <kbd>{r.item.key}</kbd> : <span />}
            </div>
          )) : <div className="kp-none" data-testid="kit-pal-none">{tr('ws.pal.none', { q })}</div>}
        </div>
        <div className="kp-ft"><span>&uarr; &darr; {tr('ws.pal.move')}</span><span>Enter {tr('ws.pal.run')}</span><span>Esc {tr('ws.pal.close')}</span>
          <span className="kp-sp" /><span data-testid="kit-palette-count">{tr('ws.pal.count', { n: res.matches, m: res.mode === 'activity' ? (app.project ? app.project.activities.length : 0) : res.total, what: noun })}{res.activityMatches ? ' \u00b7 ' + tr('ws.pal.count_act', { a: res.activityMatches }) : ''}</span></div>
      </div>
    </div>,
    document.body,
  );
}

export function GoTo({ app, onClose }) {
  const api = app.wsApi(), prefs = api.prefs('U06');
  const [q, setQ] = useState(''), [cur, setCur] = useState(0);
  const recent = prefs.get('recent', []);
  const p = app.project, cpm = api.cpm();
  const rows = useMemo(() => (p ? NV.gotoMatches(p, cpm, q, { recent, limit: 8 }) : []), [q]);
  const ref = useModal(onClose);
  useEffect(() => { setCur(0); }, [q]);
  const sel = rows[cur];
  const go = (row, only) => {
    if (!row) return;
    prefs.set('recent', [row.id, ...recent.filter(x => x !== row.id)].slice(0, 6));
    onClose();
    reveal(app, row.id, { tab: only ? false : true });
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur(c => Math.min(rows.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCur(c => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(sel, e.altKey); }
  };
  const fmt = (d) => (d == null || !app.fmtDate ? '' : app.fmtDate(d));
  return createPortal(
    <div className="kit-pal-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="kit-pal goto" role="dialog" aria-modal="true" aria-label={tr('ws.nav.goto')} data-testid="kit-goto" ref={ref}>
        <div className="kp-hd"><b>{tr('ws.nav.goto')}</b>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={tr('ws.nav.goto_ph')} aria-label={tr('ws.nav.goto')} data-testid="kit-goto-input" spellCheck={false} />
          <kbd>Esc</kbd></div>
        <div className="kp-gt">
          <div className="kp-bd" role="listbox" data-testid="kit-goto-list">
            {rows.length ? rows.map((r, i) => (
              <div key={r.id} role="option" aria-selected={i === cur ? 'true' : 'false'} className={'kp-row' + (i === cur ? ' on' : '')} data-testid={'kit-goto-' + r.id} onMouseMove={() => { if (cur !== i) setCur(i); }} onClick={() => go(r, false)}>
                <span className="kp-id">{r.id}</span><span className="kp-nm">{r.name}</span><span className="kp-pt">{r.wbs}</span>{i === cur ? <kbd>Enter</kbd> : <span />}
              </div>
            )) : <div className="kp-none" data-testid="kit-goto-none">{tr('ws.nav.goto_none', { q })}</div>}
          </div>
          {sel ? (
            <div className="kp-pv" data-testid="kit-goto-preview">
              <div className="kp-lb">{tr('ws.nav.preview')}</div>
              <b>{sel.id} {sel.name}</b>
              <div>{sel.dur} {tr('ws.nav.wd')} &middot; {fmt(sel.S)}{sel.F != null ? ' → ' + fmt(Math.max(sel.S, sel.F - (sel.dur > 0 ? 1 : 0))) : ''}</div>
              <div>TF {sel.tf == null ? '-' : sel.tf + 'd'} &middot; {sel.crit ? tr('ws.nav.critical') : tr('ws.nav.not_critical')}</div>
              {sel.res.length ? <div className="kp-rs">{sel.res.join(' · ')}</div> : null}
            </div>
          ) : null}
        </div>
        <div className="kp-ft">{recent.length ? <span>{tr('ws.nav.recent')} {recent.slice(0, 5).map(id => <button key={id} type="button" className="kp-chip" onClick={() => go({ id }, false)}>{id}</button>)}</span> : null}
          <span className="kp-sp" /><span>Alt+Enter {tr('ws.nav.select_only')}</span><span>Enter {tr('ws.nav.go')}</span></div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- Find bar: matches are marked in every row of the table and the chart; Enter jumps to the next
export function FindBar({ app, onClose }) {
  const [q, setQ] = useState(''), [mode, setMode] = useState('all'), [cur, setCur] = useState(-1);
  const ids = useMemo(() => (app.project ? NV.findMatches(app.project, q, { mode }) : []), [q, mode]);
  const ref = useRef(null), idsRef = useRef(ids), curRef = useRef(cur);
  idsRef.current = ids; curRef.current = cur;
  const jump = (dir) => {
    const L = idsRef.current; if (!L.length) return;
    const k = NV.findStep(curRef.current, L.length, dir);
    setCur(k); reveal(app, L[k], { tab: false });
  };
  useEffect(() => {
    const offN = kitOn('find-next', () => jump(1)), offP = kitOn('find-prev', () => jump(-1));
    return () => { offN(); offP(); };
  }, []);
  useEffect(() => { setCur(-1); }, [q, mode]);
  // mark the rows (DOM attributes, so the Gantt render is untouched)
  useEffect(() => {
    const set = new Set(ids), now = ids[cur];
    let raf = 0;
    const mark = () => {
      raf = 0;
      document.querySelectorAll('[data-aid]').forEach(el => {
        const id = el.getAttribute('data-aid');
        if (set.has(id)) { el.setAttribute('data-find-hit', '1'); if (id === now) el.setAttribute('data-find-cur', '1'); else el.removeAttribute('data-find-cur'); }
        else { el.removeAttribute('data-find-hit'); el.removeAttribute('data-find-cur'); }
      });
    };
    mark();
    const root = document.querySelector('.ws-main') || document.body;
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(mark); });
    mo.observe(root, { childList: true, subtree: true });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); document.querySelectorAll('[data-find-hit]').forEach(el => { el.removeAttribute('data-find-hit'); el.removeAttribute('data-find-cur'); }); };
  }, [ids, cur]);
  useEffect(() => { const el = ref.current && ref.current.querySelector('input'); if (el) { el.focus(); el.select(); } }, []);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'Enter') { e.preventDefault(); jump(e.shiftKey ? -1 : 1); }
  };
  return (
    <div className="kit-find" ref={ref} role="search" data-testid="kit-find">
      <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={tr('ws.nav.find_ph')} aria-label={tr('ws.nav.find')} data-testid="kit-find-input" spellCheck={false} />
      <span className="cnt" data-testid="kit-find-count" aria-live="polite">{q ? (ids.length ? (cur < 0 ? ids.length : (cur + 1) + ' ' + tr('ws.nav.of') + ' ' + ids.length) : tr('ws.nav.no_match')) : ''}</span>
      <button type="button" onClick={() => jump(-1)} disabled={!ids.length} aria-label={tr('ws.nav.prev')} data-testid="kit-find-prev" title={tr('ws.nav.prev') + ' (Shift+Enter)'}>&#9650;</button>
      <button type="button" onClick={() => jump(1)} disabled={!ids.length} aria-label={tr('ws.nav.next')} data-testid="kit-find-next" title={tr('ws.nav.next') + ' (Enter, F3)'}>&#9660;</button>
      <select value={mode} onChange={e => setMode(e.target.value)} aria-label={tr('ws.nav.find_in')} data-testid="kit-find-mode">
        <option value="all">{tr('ws.nav.m_all')}</option><option value="names">{tr('ws.nav.m_names')}</option><option value="ids">{tr('ws.nav.m_ids')}</option><option value="res">{tr('ws.nav.m_res')}</option>
      </select>
      <button type="button" onClick={onClose} aria-label={tr('ws.pal.close')} data-testid="kit-find-close">&times;</button>
    </div>
  );
}
