// Shared bits of the c08 windows (versions, progress, control): the c04 kit plus a polling hook for state the App keeps outside React state
// (the undo timeline, the open version's store row) and small formatters.
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import './c08.css';
import { useAppRev as useAppRev04 } from './c04kit.tsx';
import type { C04Api } from './c04kit.tsx';
import { tr } from '../../i18n/index.js';
export * from './c04kit.tsx';

// ---- tooltips and context-menu hooks (cross-cutting requirement). Until the shared kit (api.tip / api.contextMenu) lands, every control of a c08
// window carries `title` + `data-tip` (what it is, with its shortcut) from the strings ws.tip.<testid>, and `data-ctx` (the actions its right-click
// menu offers) from CTX below. The key is the control's data-testid: a trailing id part falls away until a string matches (f05-open-3 -> f05_open).
const slug = (s: string): string => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function lookup(id: string, get: (k: string) => string): string {
  let k = slug(id);
  while (k) { const v = get(k); if (v) return v; const i = k.lastIndexOf('_'); if (i < 0) break; k = k.slice(0, i); }
  return '';
}
export const tipFor = (id: string): string => lookup(id, (k) => { const key = 'ws.tip.' + k, v = tr(key); return v === key ? '' : v; });
export const CTX: Record<string, string> = {
  f05_ver: 'open,baseline,compare,export', f05_item: 'open', f05_bak: 'restore,test', f31_row: 'revert,filter', f31_log_row: 'audit', f34_row: 'add,copy', f34_period: 'drill', f34_fact: 'drill',
  f36_row: 'copy,gantt', f36_bar: 'select', f36_result: 'delete', f46_row: 'copy,gantt', f46_trend: 'copy', f54_row: 'copy', f54_event: 'copy', f62_point: 'copy', f62_var: 'copy', f62_group: 'collapse',
  f67_mgr: 'form,return,notice', f67_row: 'accept,reject', f67_mrow: 'copy', tab: 'close',
};
export const ctxFor = (id: string): string => lookup(id, (k) => CTX[k] || '');
/** after every render: give each tracked control of the window its tooltip and context-menu actions (once; React does not manage these attributes) */
export function useTips(): void {
  useEffect(() => {
    Array.from(document.querySelectorAll('.c4 [data-testid]')).forEach((el) => {
      if (el.hasAttribute('data-tip')) return;
      const id = el.getAttribute('data-testid');
      if (!id || !/^(f(05|31|34|36|46|54|62|67)|tab)-?/.test(id)) return;
      const tip = tipFor(id), ctx = ctxFor(id);
      if (tip) { el.setAttribute('data-tip', tip); if (!el.getAttribute('title')) el.setAttribute('title', tip); }
      if (ctx) el.setAttribute('data-ctx', ctx);
    });
  });
}
/** the c04 hook (re-render on app changes) plus the tooltips */
export function useAppRev(api: C04Api | unknown): string { const r = useAppRev04(api); useTips(); return r; }

/** re-render when `read()` returns another string (polls every 250 ms: the timeline and the store are not React state) */
export function useWatch(read: () => string): () => void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const last = useRef<string | null>(null);
  useEffect(() => {
    last.current = read();
    const h = setInterval(() => { const s = read(); if (s !== last.current) { last.current = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return tick;
}

export interface StoredVersion {
  id: string;
  ver: number;
  label?: string;
  cutoff: string;
  project: unknown;
  startDate?: string;
  records: Record<string, unknown[]>;
}

export interface C08Cutoff {
  id: string;
  ver: number;
  label?: string;
  cutoff_date: string;
}

export interface C08ActiveProj {
  project: { cutoffs: C08Cutoff[] };
  cutoff: { id: string };
}

export interface C08Api {
  project: () => unknown;
  app: {
    state: { projRows?: unknown[]; startDate?: string };
    projApi: {
      loadVersion: (id: string) => Promise<{ project: unknown; startDate?: string }>;
      loadRecords: (id: string, kind: string) => unknown[];
    };
    projActive?: () => C08ActiveProj | null;
    projLoad?: () => void;
    downloadText?: (name: string, text: string, type: string) => void;
    downloadBlob?: (name: string, blob: Blob) => void;
  };
}

/** every stored version of the open project, oldest first, with its project loaded; the open version stands in with the working state.
 *  -> { versions: null (loading) | [{ id, ver, label, cutoff, project, startDate, records }], vers (same, working state in the open one) } */
export function useVersionList(api: C08Api | unknown, { records = [] }: { records?: string[] } = {}) {
  const c8 = api as C08Api;
  const app = c8.app, store = app.projApi, active = app.projActive ? app.projActive() : null, rows = app.state.projRows || [];
  const [versions, setVersions] = useState<StoredVersion[] | null>(null);
  useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let dead = false;
    (async () => {
      if (!active) { setVersions([]); return; }
      const out: StoredVersion[] = [];
      for (const c of active.project.cutoffs.slice().sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver)) {
        try {
          const v = await store.loadVersion(c.id), rec: Record<string, unknown[]> = {};
          for (const k of records) { try { rec[k] = store.loadRecords(c.id, k); } catch { rec[k] = []; } }
          out.push({ id: c.id, ver: c.ver, label: c.label, cutoff: c.cutoff_date, project: v.project, startDate: v.startDate || app.state.startDate, records: rec });
        } catch { /* an unreadable version is left out */ }
      }
      if (!dead) setVersions(out);
    })();
    return () => { dead = true; };
  }, [active && active.cutoff.id, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = c8.project();
  const vers = (versions || []).map((v: StoredVersion) => (active && v.id === active.cutoff.id ? { ...v, project } : v));
  return { versions, vers, active };
}
export const hhmm = (ms: number): string => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export const stamp = (ms: number): string => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + hhmm(ms); };

/** a promise-returning action with a visible error: `const [run, err] = useRun()`; run(fn) sets err to the message of a throw */
export function useRun(): [<T>(fn: () => Promise<T> | T) => Promise<T | null>, string, Dispatch<SetStateAction<string>>] {
  const [err, setErr] = useState('');
  const run = useCallback(async <T,>(fn: () => Promise<T> | T): Promise<T | null> => {
    try { setErr(''); return await fn(); } catch (e) { setErr((e instanceof Error && e.message) || String(e)); return null; }
  }, []);
  return [run, err, setErr];
}
export const downloadText = (api: unknown, name: string, text: string, type = 'text/csv'): void => {
  const app = (api as { app?: { downloadText?: (name: string, text: string, type: string) => void } } | null | undefined)?.app;
  if (app?.downloadText) { app.downloadText(name, text, type); return; }
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** a binary file (xlsx, docx) through the same download path as text files */
export const downloadBytes = (api: unknown, name: string, bytes: BlobPart | Uint8Array | ArrayBuffer, type = 'application/octet-stream'): void => {
  const blob = new Blob([bytes as BlobPart], { type });
  const app = (api as { app?: { downloadBlob?: (name: string, blob: Blob) => void } } | null | undefined)?.app;
  if (app?.downloadBlob) { app.downloadBlob(name, blob); return; }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
/** PDF: the print-ready page goes to the browser's print dialog (Save as PDF), the fallback the Reports packs and the print setup use */
export const printHtml = (html: string): HTMLIFrameElement => {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const doc = f.contentWindow?.document; if (doc) { doc.open(); doc.write(html); doc.close(); }
  setTimeout(() => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { /* no print dialog here */ } setTimeout(() => f.remove(), 3000); }, 200);
  return f;
};

/** copy text to the clipboard; false when the browser refuses (the caller can say so) */
export async function copyToClipboard(text: string): Promise<boolean> {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall through to the textarea route */ }
  try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return !!ok; } catch { return false; }
}
