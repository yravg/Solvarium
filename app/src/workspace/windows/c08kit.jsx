// Shared bits of the c08 windows (versions, progress, control): the c04 kit plus a polling hook for state the App keeps outside React state
// (the undo timeline, the open version's store row) and small formatters.
import React from 'react';
import './c08.css';
import { useAppRev as useAppRev04 } from './c04kit.jsx';
import { tr } from '../../i18n/index.js';
export * from './c04kit.jsx';

// ---- tooltips and context-menu hooks (cross-cutting requirement). Until the shared kit (api.tip / api.contextMenu) lands, every control of a c08
// window carries `title` + `data-tip` (what it is, with its shortcut) from the strings ws.tip.<testid>, and `data-ctx` (the actions its right-click
// menu offers) from CTX below. The key is the control's data-testid: a trailing id part falls away until a string matches (f05-open-3 -> f05_open).
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function lookup(id, get) {
  let k = slug(id);
  while (k) { const v = get(k); if (v) return v; const i = k.lastIndexOf('_'); if (i < 0) break; k = k.slice(0, i); }
  return '';
}
export const tipFor = (id) => lookup(id, (k) => { const key = 'ws.tip.' + k, v = tr(key); return v === key ? '' : v; });
export const CTX = {
  f05_ver: 'open,baseline,compare,export', f05_item: 'open', f05_bak: 'restore,test', f31_row: 'revert,filter', f31_log_row: 'audit', f34_row: 'add,copy', f34_period: 'drill', f34_fact: 'drill',
  f36_row: 'copy,gantt', f36_bar: 'select', f36_result: 'delete', f46_row: 'copy,gantt', f46_trend: 'copy', f54_row: 'copy', f54_event: 'copy', f62_point: 'copy', f62_var: 'copy', f62_group: 'collapse',
  f67_mgr: 'form,return,notice', f67_row: 'accept,reject', f67_mrow: 'copy', tab: 'close',
};
export const ctxFor = (id) => lookup(id, (k) => CTX[k] || '');
/** after every render: give each tracked control of the window its tooltip and context-menu actions (once; React does not manage these attributes) */
export function useTips() {
  React.useEffect(() => {
    for (const el of document.querySelectorAll('.c4 [data-testid]')) {
      if (el.hasAttribute('data-tip')) continue;
      const id = el.getAttribute('data-testid');
      if (!/^(f(05|31|34|36|46|54|62|67)|tab)-?/.test(id)) continue;
      const tip = tipFor(id), ctx = ctxFor(id);
      if (tip) { el.setAttribute('data-tip', tip); if (!el.getAttribute('title')) el.setAttribute('title', tip); }
      if (ctx) el.setAttribute('data-ctx', ctx);
    }
  });
}
/** the c04 hook (re-render on app changes) plus the tooltips */
export function useAppRev(api) { const r = useAppRev04(api); useTips(); return r; }

/** re-render when `read()` returns another string (polls every 250 ms: the timeline and the store are not React state) */
export function useWatch(read) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const last = React.useRef(null);
  React.useEffect(() => {
    last.current = read();
    const h = setInterval(() => { const s = read(); if (s !== last.current) { last.current = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return tick;
}
/** every stored version of the open project, oldest first, with its project loaded; the open version stands in with the working state.
 *  -> { versions: null (loading) | [{ id, ver, label, cutoff, project, startDate, records }], vers (same, working state in the open one) } */
export function useVersionList(api, { records = [] } = {}) {
  const app = api.app, store = app.projApi, active = app.projActive ? app.projActive() : null, rows = app.state.projRows || [];
  const [versions, setVersions] = React.useState(null);
  React.useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    let dead = false;
    (async () => {
      if (!active) { setVersions([]); return; }
      const out = [];
      for (const c of active.project.cutoffs.slice().sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver)) {
        try {
          const v = await store.loadVersion(c.id), rec = {};
          for (const k of records) { try { rec[k] = store.loadRecords(c.id, k); } catch { rec[k] = []; } }
          out.push({ id: c.id, ver: c.ver, label: c.label, cutoff: c.cutoff_date, project: v.project, startDate: v.startDate || app.state.startDate, records: rec });
        } catch { /* an unreadable version is left out */ }
      }
      if (!dead) setVersions(out);
    })();
    return () => { dead = true; };
  }, [active && active.cutoff.id, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = api.project();
  const vers = (versions || []).map(v => (active && v.id === active.cutoff.id ? { ...v, project } : v));
  return { versions, vers, active };
}
export const hhmm =(ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export const stamp = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + hhmm(ms); };
/** a promise-returning action with a visible error: `const [run, err] = useRun()`; run(fn) sets err to the message of a throw */
export function useRun() {
  const [err, setErr] = React.useState('');
  const run = React.useCallback(async (fn) => { try { setErr(''); return await fn(); } catch (e) { setErr((e && e.message) || String(e)); return null; } }, []);
  return [run, err, setErr];
}
export const downloadText = (api, name, text, type = 'text/csv') => {
  if (api.app.downloadText) return api.app.downloadText(name, text, type);
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** a binary file (xlsx, docx) through the same download path as text files */
export const downloadBytes = (api, name, bytes, type = 'application/octet-stream') => {
  const blob = new Blob([bytes], { type });
  if (api.app.downloadBlob) return api.app.downloadBlob(name, blob);
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
/** PDF: the print-ready page goes to the browser's print dialog (Save as PDF), the fallback the Reports packs and the print setup use */
export const printHtml = (html) => {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const doc = f.contentWindow.document; doc.open(); doc.write(html); doc.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* no print dialog here */ } setTimeout(() => f.remove(), 3000); }, 200);
  return f;
};

/** copy text to the clipboard; false when the browser refuses (the caller can say so) */
export async function copyToClipboard(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall through to the textarea route */ }
  try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return !!ok; } catch { return false; }
}
