// Small kit shared by the c11 windows (F30 F35 F71 F74 F75): stylesheet (injected with the chunk), chips, buttons, tabs, the app-change hook,
// and the hover tip + right-click menu every control carries.
//   Tips:   a control with data-testid="f35-fam-PROJ" gets title + data-tip from the string ws.tip.f35_fam_proj, or, when there is none, from the
//           string of the same slug with the trailing "_part" dropped (ws.tip.f35_fam): one string covers a family of controls. The string says what
//           the control is and its shortcut.
//   Menus:  data-ctx lists the actions of the control (longest slug prefix of the window's `ctx` map); right-click opens them in a small menu.
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, MouseEvent as ReactMouseEvent, ReactElement, ReactNode, RefObject } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import css from './c11.css?inline';
import { injectCss } from './injectCss.ts';
import c11 from '../../i18n/ws/c11.json' with { type: 'json' };

injectCss('c11', css);
addStrings(c11);

export interface C11Api {
  t: (key: string, vars?: Record<string, unknown>) => string;
  toast: (msg: string) => void;
  app: {
    state?: { editRev?: number; tab?: string };
    project?: { name?: string; activities: unknown[] } | null;
    downloadBlob?: (name: string, blob: Blob) => void;
  };
}

export const useT = (api: { t: (key: string, vars?: Record<string, unknown>) => string }) =>
  useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.c11.' + k, v), [api]);

/** re-render when the schedule on screen changes (an edit, a replaced project) even when the host does not re-render the window */
export function useRev(api: C11Api | unknown): string {
  const c = api as C11Api | null | undefined;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const sig = () => { const a = c?.app; return a && a.state ? [a.state.editRev, a.state.tab, a.project && a.project.name, a.project && a.project.activities.length].join('|') : ''; };
  useEffect(() => { let last = sig(); const h = setInterval(() => { const s = sig(); if (s !== last) { last = s; tick(); } }, 300); return () => clearInterval(h); }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  return sig();
}

export interface ChipProps { kind?: string; children?: ReactNode; testid?: string; title?: string; onClick?: () => void; pressed?: boolean; }
export const Chip = ({ kind, children, testid, title, onClick, pressed }: ChipProps) => (onClick
  ? <button type="button" className={'c11-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title} onClick={onClick} aria-pressed={!!pressed}>{children}</button>
  : <span className={'c11-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>);

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: string; children?: ReactNode; testid?: string; }
export const Btn = ({ kind, children, testid, ...p }: BtnProps) => <button type="button" className={'c11-btn' + (kind ? ' ' + kind : '')} data-testid={testid} {...p}>{children}</button>;

export interface SecProps { title?: ReactNode; kind?: string; right?: ReactNode; children?: ReactNode; testid?: string; }
export function Sec({ title, kind, right, children, testid }: SecProps) {
  return (
    <section className={'c11-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{right ? <><span className="c11-grow" />{right}</> : null}</h4> : null}
      {children}
    </section>
  );
}

export interface CalloutProps { kind?: string; testid?: string; children?: ReactNode; }
/** the note box of the design boards: icon, then text (lead in <b>). kind: info | bad | warn | 'warn lock' */
export const Callout = ({ kind = 'info', testid, children }: CalloutProps) => <div className={'c11-sec callout ' + kind} role={kind === 'bad' ? 'alert' : 'status'} data-testid={testid}><span className="c11-cb">{children}</span></div>;

export interface KpiProps { label: ReactNode; value: ReactNode; sub?: ReactNode; testid?: string; }
export const Kpi = ({ label, value, sub, testid }: KpiProps) => <div className="c11-kpi" data-testid={testid}><b>{value}</b><span>{label}</span>{sub ? <small>{sub}</small> : null}</div>;

export interface CheckProps { checked?: boolean; onChange?: (checked: boolean) => void; label?: ReactNode; sub?: ReactNode; off?: boolean; testid?: string; }
export function Check({ checked, onChange, label, sub, off, testid }: CheckProps) {
  return <label className="c11-check"><input type="checkbox" checked={!!checked} disabled={!!off} onChange={(e) => onChange && onChange(e.target.checked)} data-testid={testid} /><span>{label}</span>{sub ? <small className="c11-note">{sub}</small> : null}</label>;
}

export interface TabsProps<T extends string = string> { tabs: [T, ReactNode][]; value: T; onChange: (id: T) => void; testid?: string; }
export function Tabs<T extends string = string>({ tabs, value, onChange, testid }: TabsProps<T>) {
  return (
    <div className="c11-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} data-testid={testid}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" className="c11-tab" aria-selected={id === value} onClick={() => onChange(id)} data-testid={testid + '-' + id}>{label}</button>)}
    </div>
  );
}

export interface RowProps { children?: ReactNode; style?: CSSProperties; }
export const Row = ({ children, style }: RowProps) => <div className="c11-row" style={style}>{children}</div>;

export interface LabProps { label: ReactNode; children?: ReactNode; }
export const Lab = ({ label, children }: LabProps) => <label className="c11-lab"><span>{label}</span>{children}</label>;

export function download(api: C11Api | unknown, name: string, content: BlobPart, mime?: string): void {
  const app = (api as C11Api | null | undefined)?.app; const blob = new Blob([content], { type: mime || (/\.json$/i.test(name) ? 'application/json' : /\.csv$/i.test(name) ? 'text/csv' : /\.html$/i.test(name) ? 'text/html' : 'text/plain') });
  if (app?.downloadBlob) app.downloadBlob(name, blob);
}
export async function copyText(api: C11Api | unknown, text: string): Promise<boolean> {
  const c = api as C11Api | null | undefined;
  try { await navigator.clipboard.writeText(text); c?.toast?.(c.t('ws.c11.copied')); return true; } catch { c?.toast?.(c.t('ws.c11.copy_failed')); return false; }
}

// ---------------------------------------------------------------- tips and menus
export const slugOf = (id: string | null | undefined): string => String(id || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
/** the tip string of a testid, or '' */
export function tipFor(api: { t: (k: string) => string }, testid: string | null | undefined): string {
  let s = slugOf(testid);
  while (s) {
    const k = 'ws.tip.' + s, v = api.t(k);
    if (v && v !== k) return v;
    const i = s.lastIndexOf('_'); if (i < 0) break; s = s.slice(0, i);
  }
  return '';
}
const prefixMatch = (slug: string, map: Record<string, string[]>): string | null => { let best: string | null = null; for (const k of Object.keys(map)) if ((slug === k || slug.startsWith(k + '_')) && (best === null || k.length > best.length)) best = k; return best; };

interface C11Element extends HTMLElement {
  __c11?: string | null;
  __c11tip?: boolean;
  value?: string;
}

export interface C11TipSpec {
  ctx?: Record<string, string[]>;
  act?: Record<string, (el: HTMLElement, testid: string) => void>;
}

/**
 * useTips(ref, api, { ctx: { slug: [actionId] }, act: { actionId: (el, testid) => void } }) -> menu element (render it inside the root).
 * Tips and data-ctx are applied to every [data-testid] inside the root, also to nodes added later. Menu labels: ws.c11.ctx_<actionId>.
 */
export function useTips(ref: RefObject<HTMLElement | null>, api: C11Api | unknown, spec: C11TipSpec): ReactElement | null {
  const c = api as C11Api;
  const sp = useRef(spec); sp.current = spec;
  const [menu, setMenu] = useState<{ x: number; y: number; ids: string[]; el: C11Element } | null>(null);
  useEffect(() => {
    const root = ref.current; if (!root) return undefined;
    let raf = 0;
    const apply = () => {
      raf = 0;
      root.querySelectorAll<C11Element>('[data-testid]').forEach(el => {
        const id = el.getAttribute('data-testid');
        if (el.__c11 !== id || !el.hasAttribute('title')) {
          el.__c11 = id; const tip = tipFor(c, id);
          if (tip) { el.setAttribute('data-tip', tip); if (!el.getAttribute('title') || el.__c11tip) { el.setAttribute('title', tip); el.__c11tip = true; } }
          const m = sp.current.ctx || {}, k = prefixMatch(slugOf(id), m);
          if (k !== null) el.setAttribute('data-ctx', m[k].join(','));
        }
      });
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
    apply();
    const mo = new MutationObserver(kick); mo.observe(root, { childList: true, subtree: true });
    const onCtx = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const el = target && target.closest ? target.closest<C11Element>('[data-ctx]') : null;
      const rootIds = (sp.current.ctx || {})[''] || [];
      const ids = el && root.contains(el) ? (el.getAttribute('data-ctx') || '').split(',').filter(Boolean) : rootIds;
      e.preventDefault();
      const r = root.getBoundingClientRect();
      setMenu({ x: Math.max(0, Math.min(e.clientX - r.left, r.width - 200)), y: Math.max(0, Math.min(e.clientY - r.top, r.height - 40)), ids: [...ids, 'tip', 'copy'], el: el || (root as C11Element) });
    };
    const close = (e: MouseEvent) => { const target = e.target as HTMLElement | null; if (!e || !target || !target.closest || !target.closest('.c11-ctx')) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    root.addEventListener('contextmenu', onCtx); document.addEventListener('mousedown', close); document.addEventListener('keydown', key);
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); root.removeEventListener('contextmenu', onCtx); document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (id: string) => {
    const m = menu; setMenu(null); if (!m) return;
    const tid = m.el.getAttribute ? (m.el.getAttribute('data-testid') || '') : '';
    if (id === 'tip') { c.toast(m.el.getAttribute('data-tip') || tipFor(c, tid) || c.t('ws.c11.no_tip')); return; }
    if (id === 'copy') { void copyText(c, (m.el.value != null && m.el.tagName !== 'BUTTON' ? m.el.value : m.el.innerText || '').trim()); return; }
    const f = (sp.current.act || {})[id]; if (f) f(m.el, tid);
  };
  return menu ? (
    <div className="c11-ctx" role="menu" style={{ left: menu.x, top: menu.y }} data-testid="c11-ctx" onContextMenu={(e: ReactMouseEvent<HTMLDivElement>) => e.preventDefault()}>
      {menu.ids.map((id: string) => <button key={id} type="button" role="menuitem" data-testid={'c11-ctx-' + id} onClick={() => act(id)}>{c.t('ws.c11.ctx_' + id)}</button>)}
    </div>
  ) : null;
}
