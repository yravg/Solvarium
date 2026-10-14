// Small kit shared by the c11 windows (F30 F35 F71 F74 F75): stylesheet (injected with the chunk), chips, buttons, tabs, the app-change hook,
// and the hover tip + right-click menu every control carries.
//   Tips:   a control with data-testid="f35-fam-PROJ" gets title + data-tip from the string ws.tip.f35_fam_proj, or, when there is none, from the
//           string of the same slug with the trailing "_part" dropped (ws.tip.f35_fam): one string covers a family of controls. The string says what
//           the control is and its shortcut.
//   Menus:  data-ctx lists the actions of the control (longest slug prefix of the window's `ctx` map); right-click opens them in a small menu.
import React from 'react';
import { tr } from '../../i18n/index.js';
import css from './c11.css?inline';
import { injectCss } from './injectCss.js';
import c11 from '../../i18n/ws/c11.js';
import { TABLES } from '../../i18n/index.js';

injectCss('c11', css);
Object.assign(TABLES.en, c11.en); if (TABLES.id) Object.assign(TABLES.id, c11.id);

export const useT = (api) => React.useCallback((k, v) => api.t('ws.c11.' + k, v), [api]);

/** re-render when the schedule on screen changes (an edit, a replaced project) even when the host does not re-render the window */
export function useRev(api) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const sig = () => { const a = api.app; return a && a.state ? [a.state.editRev, a.state.tab, a.project && a.project.name, a.project && a.project.activities.length].join('|') : ''; };
  React.useEffect(() => { let last = sig(); const h = setInterval(() => { const s = sig(); if (s !== last) { last = s; tick(); } }, 300); return () => clearInterval(h); }, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  return sig();
}

export const Chip = ({ kind, children, testid, title, onClick, pressed }) => (onClick
  ? <button type="button" className={'c11-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title} onClick={onClick} aria-pressed={!!pressed}>{children}</button>
  : <span className={'c11-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>);
export const Btn = ({ kind, children, testid, ...p }) => <button type="button" className={'c11-btn' + (kind ? ' ' + kind : '')} data-testid={testid} {...p}>{children}</button>;
export function Sec({ title, kind, right, children, testid }) {
  return (
    <section className={'c11-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{right ? <><span className="c11-grow" />{right}</> : null}</h4> : null}
      {children}
    </section>
  );
}
/** the note box of the design boards: icon, then text (lead in <b>). kind: info | bad | warn | 'warn lock' */
export const Callout = ({ kind = 'info', testid, children }) => <div className={'c11-sec callout ' + kind} role={kind === 'bad' ? 'alert' : 'status'} data-testid={testid}><span className="c11-cb">{children}</span></div>;
export const Kpi = ({ label, value, sub, testid }) => <div className="c11-kpi" data-testid={testid}><b>{value}</b><span>{label}</span>{sub ? <small>{sub}</small> : null}</div>;
export function Check({ checked, onChange, label, sub, off, testid }) {
  return <label className="c11-check"><input type="checkbox" checked={!!checked} disabled={!!off} onChange={(e) => onChange && onChange(e.target.checked)} data-testid={testid} /><span>{label}</span>{sub ? <small className="c11-note">{sub}</small> : null}</label>;
}
export function Tabs({ tabs, value, onChange, testid }) {
  return (
    <div className="c11-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} data-testid={testid}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" className="c11-tab" aria-selected={id === value} onClick={() => onChange(id)} data-testid={testid + '-' + id}>{label}</button>)}
    </div>
  );
}
export const Row = ({ children, style }) => <div className="c11-row" style={style}>{children}</div>;
export const Lab = ({ label, children }) => <label className="c11-lab"><span>{label}</span>{children}</label>;

export function download(api, name, content, mime) {
  const app = api.app; const blob = new Blob([content], { type: mime || (/\.json$/i.test(name) ? 'application/json' : /\.csv$/i.test(name) ? 'text/csv' : /\.html$/i.test(name) ? 'text/html' : 'text/plain') });
  if (app.downloadBlob) app.downloadBlob(name, blob);
}
export async function copyText(api, text) {
  try { await navigator.clipboard.writeText(text); api.toast(api.t('ws.c11.copied')); return true; } catch { api.toast(api.t('ws.c11.copy_failed')); return false; }
}

// ---------------------------------------------------------------- tips and menus
export const slugOf = (id) => String(id || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
/** the tip string of a testid, or '' */
export function tipFor(api, testid) {
  let s = slugOf(testid);
  while (s) {
    const k = 'ws.tip.' + s, v = api.t(k);
    if (v && v !== k) return v;
    const i = s.lastIndexOf('_'); if (i < 0) break; s = s.slice(0, i);
  }
  return '';
}
const prefixMatch = (slug, map) => { let best = null; for (const k of Object.keys(map)) if ((slug === k || slug.startsWith(k + '_')) && (best === null || k.length > best.length)) best = k; return best; };

/**
 * useTips(ref, api, { ctx: { slug: [actionId] }, act: { actionId: (el, testid) => void } }) -> menu element (render it inside the root).
 * Tips and data-ctx are applied to every [data-testid] inside the root, also to nodes added later. Menu labels: ws.c11.ctx_<actionId>.
 */
export function useTips(ref, api, spec) {
  const sp = React.useRef(spec); sp.current = spec;
  const [menu, setMenu] = React.useState(null);
  React.useEffect(() => {
    const root = ref.current; if (!root) return undefined;
    let raf = 0;
    const apply = () => {
      raf = 0;
      root.querySelectorAll('[data-testid]').forEach(el => {
        const id = el.getAttribute('data-testid');
        if (el.__c11 !== id || !el.hasAttribute('title')) {
          el.__c11 = id; const tip = tipFor(api, id);
          if (tip) { el.setAttribute('data-tip', tip); if (!el.getAttribute('title') || el.__c11tip) { el.setAttribute('title', tip); el.__c11tip = true; } }
          const m = sp.current.ctx || {}, k = prefixMatch(slugOf(id), m);
          if (k !== null) el.setAttribute('data-ctx', m[k].join(','));
        }
      });
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
    apply();
    const mo = new MutationObserver(kick); mo.observe(root, { childList: true, subtree: true });
    const onCtx = (e) => {
      const el = e.target.closest ? e.target.closest('[data-ctx]') : null;
      const rootIds = (sp.current.ctx || {})[''] || [];
      const ids = el && root.contains(el) ? el.getAttribute('data-ctx').split(',').filter(Boolean) : rootIds;
      e.preventDefault();
      const r = root.getBoundingClientRect();
      setMenu({ x: Math.max(0, Math.min(e.clientX - r.left, r.width - 200)), y: Math.max(0, Math.min(e.clientY - r.top, r.height - 40)), ids: [...ids, 'tip', 'copy'], el: el || root });
    };
    const close = (e) => { if (!e || !e.target || !e.target.closest || !e.target.closest('.c11-ctx')) setMenu(null); };
    const key = (e) => { if (e.key === 'Escape') setMenu(null); };
    root.addEventListener('contextmenu', onCtx); document.addEventListener('mousedown', close); document.addEventListener('keydown', key);
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); root.removeEventListener('contextmenu', onCtx); document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (id) => {
    const m = menu; setMenu(null); if (!m) return;
    const tid = m.el.getAttribute ? m.el.getAttribute('data-testid') : '';
    if (id === 'tip') return api.toast(m.el.getAttribute('data-tip') || tipFor(api, tid) || api.t('ws.c11.no_tip'));
    if (id === 'copy') return copyText(api, (m.el.value != null && m.el.tagName !== 'BUTTON' ? m.el.value : m.el.innerText || '').trim());
    const f = (sp.current.act || {})[id]; if (f) f(m.el, tid);
  };
  return menu ? (
    <div className="c11-ctx" role="menu" style={{ left: menu.x, top: menu.y }} data-testid="c11-ctx" onContextMenu={e => e.preventDefault()}>
      {menu.ids.map(id => <button key={id} type="button" role="menuitem" data-testid={'c11-ctx-' + id} onClick={() => act(id)}>{api.t('ws.c11.ctx_' + id)}</button>)}
    </div>
  ) : null;
}
