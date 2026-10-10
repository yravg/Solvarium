// The mock's four layouts. One button, so the header keeps Search, Quick and the five numbers.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { getPanels } from '../logic/panels.js';
import { setRibbon, readRibbon } from '../logic/ribbonPref.js';
import { LAYOUTS, layoutPatch } from '../logic/layoutPresets.js';

const KEY = 'airl.ws.layout';

function remember() {
  const P = getPanels();
  return { nav: P.get('nav'), bottom: P.get('bottom'), insp: P.get('insp'), ribbon: readRibbon(), tab: null };
}

export default function LayoutPresets({ app, tabs }) {
  const [cur, setCur] = React.useState(() => { try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; } });
  const [open, setOpen] = React.useState(null); // { x, y } or null
  const btn = React.useRef(null);
  const saved = React.useRef(null);
  const apply = (id) => {
    const patch = layoutPatch(id);
    if (!patch) return;
    const P = getPanels();
    if (id === 'presenting') saved.current = { ...remember(), tab: app.state.tab };
    P.patch('nav', patch.nav);
    P.patch('bottom', patch.bottom);
    P.patch('insp', patch.insp);
    setRibbon(patch.ribbon);
    try { sessionStorage.setItem(KEY, id); } catch (e) { /* private mode */ }
    setCur(id); setOpen(null);
    if (app.state.tab !== patch.tab && tabs[patch.tab]) tabs[patch.tab].onClick();
  };
  const restore = () => {
    const s = saved.current;
    if (!s) return;
    const P = getPanels();
    P.patch('nav', { open: s.nav.open, folded: s.nav.folded });
    P.patch('bottom', { open: s.bottom.open, tab: s.bottom.tab });
    P.patch('insp', { open: s.insp.open, folded: s.insp.folded, fold: s.insp.fold, panes: s.insp.panes });
    setRibbon({ collapsed: s.ribbon.collapsed, icons: s.ribbon.icons });
    saved.current = null;
    try { sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ }
    setCur('');
    if (s.tab && s.tab !== app.state.tab && tabs[s.tab]) tabs[s.tab].onClick();
  };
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
  return (
    <div className="hdr-layouts" role="toolbar" aria-label={tr('ws.v3q.layouts')} data-testid="hdr-layouts">
      <button type="button" ref={btn} className={'lay-one' + (cur ? ' on' : '')} data-testid="hdr-layouts-open" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} title={tr('ws.v3q.layouts')} onClick={() => { const r = btn.current.getBoundingClientRect(); setOpen(open ? null : { x: r.left, y: r.bottom + 4 }); }}>{cur ? tr('ws.v3q.lay_' + cur + '_s') : tr('ws.v3q.layouts')} {'▾'}</button>
      {open ? createPortal(
        <div className="export-menu" role="menu" data-testid="hdr-layouts-menu" style={{ position: 'fixed', left: open.x, top: open.y, zIndex: 80, width: 220 }}>
          {LAYOUTS.map(p => (
            <button type="button" role="menuitem" key={p.id} className={'export-item' + (cur === p.id ? ' on' : '')} data-testid={'hdr-layout-' + p.id} title={tr('ws.v3q.lay_' + p.id)} onClick={() => apply(p.id)}>{tr('ws.v3q.lay_' + p.id + '_s')}</button>
          ))}
        </div>, document.body) : null}
    </div>
  );
}
