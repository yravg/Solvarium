// Working layouts left of the Quick pins: ONE pill at every width. It names the current layout; a click on the name switches to the next one
// (Today, Planner, Reviewer, Presenting, then the user's own templates, then Today again). The caret opens the list of all of them with
// "Save current as template" (what is open now, saved under a name) and rename / delete of the user's own.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../../i18n/index.js';
import p6bp10 from '../../i18n/ws/p6bp10.js';
import { parsePlf } from '../../io/plf.js';
import { layoutFromPlf, layoutPatchFromPlf } from '../../io/plfLayout.js';
import { getPanels, BOTTOM_TABS } from '../logic/panels.js';
import { setRibbon, readRibbon } from '../logic/ribbonPref.js';
import { LAYOUTS, layoutPatch, snapshot, saveCustom, renameCustom, deleteCustom, readCustom, writeCustom } from '../logic/layoutPresets.js';
import { G } from './glyphs.jsx';
import { bestEffort } from '../../util/safe.js';
addStrings(p6bp10); // the menu can open before the late string chunk arrives

const KEY = 'airl.ws.layout';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };
const layLabel = (p, tip) => tr(p.p6 ? 'ws.p6bp7.' + (tip ? 'tip_' : 'lay_') + p.id.replace(/-/g, '_') : 'ws.v3q.lay_' + p.id + (tip ? '' : '_s'));
const BUILTIN_NAMES = () => LAYOUTS.flatMap(p => [p.id, layLabel(p)]);

function remember() {
  const P = getPanels();
  return { nav: P.get('nav'), bottom: P.get('bottom'), insp: P.get('insp'), ribbon: readRibbon(), tab: null };
}

export default function LayoutPresets({ app, tabs }) {
  const [cur, setCur] = React.useState(() => { try { const v = sessionStorage.getItem(KEY); return v && v !== 'presenting' ? v : 'today'; } catch (e) { return 'today'; } }); // the pill always names a layout: Today until another is picked (a reload ends Presenting: Esc needs the saved panels)
  const [open, setOpen] = React.useState(null); // { x, y } or null
  const [custom, setCustom] = React.useState(() => readCustom(store()));
  const [form, setForm] = React.useState(null); // { id: '' (new) | template id (rename), name, error } or null
  const btn = React.useRef(null), menu = React.useRef(null), fileRef = React.useRef(null);
  const saved = React.useRef(null);
  const picking = React.useRef(false);
  const [impErr, setImpErr] = React.useState('');
  const applyPatch = (id, patch) => {
    if (!patch) return;
    const P = getPanels();
    if (id === 'presenting' && !saved.current) saved.current = { ...remember(), tab: app.state.tab, prev: cur }; // Esc brings back the panels and the layout name from before
    P.patch('nav', patch.nav);
    const b = patch.bottom || {};
    const view = patch.tab || app.state.tab;
    if (b.panel === 'p6') {
      const { tab, display, ...rest } = b;
      P.patch('bottom', { ...rest, panel: 'p6' });
      const curB = P.get('bottom');
      if (tab || display) P.patch('bottom', { p6: { ...curB.p6, ...(tab ? { tab } : {}), ...(display ? { display } : {}) } });
    } else {
      const classic = b.tab && BOTTOM_TABS.includes(b.tab);
      P.patch('bottom', classic ? { ...b, panel: 'classic' } : b);
      if (b.tab) P.patchView('bottom', view, { tab: b.tab });
    }
    P.patch('insp', patch.insp);
    setRibbon(patch.ribbon);
    if (patch.gantt && app.setState) app.setState(s => ({ gantt: { ...(s.gantt || {}), ...patch.gantt } }));
    else if (id && app.setState && String((app.state.gantt || {}).layoutId || '').startsWith('p6-')) app.setState(s => ({ gantt: { ...(s.gantt || {}), layCols: [], layoutId: null, bandPalette: 'p6' } }));
    if (id) {
      try { sessionStorage.setItem(KEY, id); } catch (e) { bestEffort('layout pill: session storage blocked')(e); }
      setCur(id);
    }
    close();
    if (app.state.tab !== patch.tab && tabs[patch.tab]) tabs[patch.tab].onClick();
  };
  const apply = (id) => applyPatch(id, layoutPatch(id, custom));
  const showErr = (code) => {
    setImpErr(code);
    const r = btn.current && btn.current.parentNode && btn.current.parentNode.getBoundingClientRect();
    if (r) setOpen({ x: r.left, y: r.bottom + 4 });
  };
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    picking.current = false;
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { showErr('big'); return; }
    f.arrayBuffer().then((buf) => {
      const parsed = parsePlf(new Uint8Array(buf));
      const layout = layoutFromPlf(parsed);
      if (parsed.error || layout.error) { showErr(parsed.error && /5 MB/.test(parsed.error) ? 'big' : 'err'); return; }
      const patch = layoutPatchFromPlf(layout);
      if (!patch) { showErr('err'); return; }
      setImpErr('');
      applyPatch('', patch);
    }).catch(() => showErr('err'));
  };
  const close = () => { setOpen(null); setForm(null); };
  const persist = (list) => { setCustom(list); writeCustom(store(), list); };
  const submit = (e) => {
    e.preventDefault();
    const snap = snapshot({ panels: getPanels().all(), ribbon: readRibbon(), tab: app.state.tab });
    const r = form.id ? renameCustom(custom, form.id, form.name, BUILTIN_NAMES()) : saveCustom(custom, form.name, snap, BUILTIN_NAMES());
    if (r.error) { setForm({ ...form, error: r.error }); return; }
    persist(r.list);
    if (!form.id) { try { sessionStorage.setItem(KEY, r.id); } catch (err) { bestEffort('layout pill: session storage blocked')(err); } setCur(r.id); }
    close();
  };
  const remove = (id) => { persist(deleteCustom(custom, id)); if (cur === id) { try { sessionStorage.removeItem(KEY); } catch (err) { bestEffort('layout pill: session storage blocked')(err); } setCur(''); } };
  const restore = () => {
    const s = saved.current;
    if (!s) return;
    const P = getPanels();
    P.patch('nav', { open: s.nav.open, folded: s.nav.folded });
    P.patch('bottom', { open: s.bottom.open, tab: s.bottom.tab });
    P.patch('insp', { open: s.insp.open, folded: s.insp.folded, fold: s.insp.fold, panes: s.insp.panes });
    setRibbon({ collapsed: s.ribbon.collapsed, icons: s.ribbon.icons });
    saved.current = null;
    try { sessionStorage.setItem(KEY, s.prev); } catch (e) { bestEffort('layout pill: session storage blocked')(e); }
    setCur(s.prev);
    if (s.tab && s.tab !== app.state.tab && tabs[s.tab]) tabs[s.tab].onClick();
  };
  React.useEffect(() => { // a cancelled file dialog never fires change; drop the guard once the window is back
    const up = () => { if (picking.current) setTimeout(() => { picking.current = false; }, 400); };
    window.addEventListener('focus', up);
    return () => window.removeEventListener('focus', up);
  }, []);
  React.useEffect(() => { // Presenting also hides the 48 px rail and the folded inspector strip (shell-common.css [data-presenting])
    document.documentElement.toggleAttribute('data-presenting', cur === 'presenting');
    return () => document.documentElement.removeAttribute('data-presenting');
  }, [cur]);
  React.useEffect(() => { // the View menu's "Presenting" row asks for a layout by name
    const f = (e) => apply(e.detail);
    window.addEventListener('ws-apply-layout', f);
    return () => window.removeEventListener('ws-apply-layout', f);
  });
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || cur !== 'presenting' || !saved.current || e.defaultPrevented) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      e.preventDefault();
      restore();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cur, app.state.tab]);
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (picking.current) return; if (!(menu.current && menu.current.contains(e.target)) && !(btn.current && btn.current.contains(e.target))) close(); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const curPreset = LAYOUTS.find(p => p.id === cur);
  const curName = curPreset ? layLabel(curPreset) : (custom.find(t => t.id === cur) || {}).name || '';
  const order = [...LAYOUTS.map(p => p.id), ...custom.map(t => t.id)];
  const next = () => apply(order[(order.indexOf(cur) + 1) % order.length]);
  const row = (id, label, tip) => <button type="button" role="menuitem" className={'export-item' + (cur === id ? ' on' : '')} data-testid={(LAYOUTS.some(p => p.id === id) ? 'hdr-preset-' : 'hdr-layout-') + id} title={tip} onClick={() => apply(id)}>{label}</button>;
  return (
    <div className="hdr-layouts" role="group" aria-label={tr('ws.v3q.layouts')} data-testid="hdr-layouts">
      <input ref={fileRef} type="file" accept=".plf" hidden data-testid="hdr-layout-import-file" aria-label={tr('ws.p6bp10.import')} onChange={onFile} />
      <button type="button" className="lay-cur" data-testid="hdr-layouts-next" title={tr('ws.v3q.lay_next')} onClick={next}>{curName || tr('ws.v3q.lay_none')}</button>
      <button type="button" ref={btn} className="lay-one" data-testid="hdr-layouts-open" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} title={tr('ws.v3q.layouts') + (curName ? ' · ' + curName : '')} aria-label={tr('ws.v3q.layouts')} onClick={() => { if (open) { close(); return; } const r = btn.current.parentNode.getBoundingClientRect(); setOpen({ x: r.left, y: r.bottom + 4 }); }}><G n="chevd" s={12} /></button>
      {open ? createPortal(
        <div className="export-menu" role="menu" ref={menu} data-testid="hdr-layouts-menu" style={{ position: 'fixed', left: open.x, top: open.y, zIndex: 80, width: 240 }}>
          {LAYOUTS.map(p => <React.Fragment key={p.id}>{row(p.id, layLabel(p), layLabel(p, true))}</React.Fragment>)}
          {custom.length ? <div className="menu-hd">{tr('ws.v3q.lay_custom')}</div> : null}
          {custom.map(t => (
            <div key={t.id} className="lay-row">
              {row(t.id, t.name, tr('ws.v3q.lay_tip_custom', { name: t.name }))}
              <button type="button" role="menuitem" className="ib" data-testid={'hdr-layout-rename-' + t.id} title={tr('ws.v3q.lay_rename', { name: t.name })} aria-label={tr('ws.v3q.lay_rename', { name: t.name })} onClick={() => setForm({ id: t.id, name: t.name, error: '' })}><G n="note" s={12} /></button>
              <button type="button" role="menuitem" className="ib" data-testid={'hdr-layout-delete-' + t.id} title={tr('ws.v3q.lay_delete', { name: t.name })} aria-label={tr('ws.v3q.lay_delete', { name: t.name })} onClick={() => remove(t.id)}><G n="trash" s={12} /></button>
            </div>
          ))}
          {form ? (
            <form className="lay-form" data-testid="hdr-layout-form" onSubmit={submit}>
              <input type="text" value={form.name} autoFocus data-testid="hdr-layout-name" placeholder={tr('ws.v3q.lay_name_ph')} aria-label={tr('ws.v3q.lay_name_ph')} aria-invalid={form.error ? 'true' : 'false'}
                onChange={e => setForm({ ...form, name: e.target.value, error: '' })} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setForm(null); } }} />
              <button type="submit" className="export-item" data-testid="hdr-layout-ok">{tr('ws.v3q.lay_ok')}</button>
              <button type="button" className="export-item" onClick={() => setForm(null)}>{tr('ws.v3q.lay_cancel')}</button>
              {form.error ? <div className="lay-err" role="alert" data-testid="hdr-layout-error">{tr('ws.v3q.lay_err_' + form.error)}</div> : null}
            </form>
          ) : <button type="button" role="menuitem" className="export-item" data-testid="hdr-layout-save" onClick={() => setForm({ id: '', name: '', error: '' })}>{tr('ws.v3q.lay_save')}</button>}
          <button type="button" role="menuitem" className="export-item" data-testid="hdr-layout-import" onClick={() => { setImpErr(''); picking.current = true; if (fileRef.current) fileRef.current.click(); }}>{tr('ws.p6bp10.import')}</button>
          {impErr ? <div className="lay-err" role="alert" data-testid="hdr-layout-import-error">{tr('ws.p6bp10.import_' + impErr)}</div> : null}
        </div>, document.body) : null}
    </div>
  );
}
