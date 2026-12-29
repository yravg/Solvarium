// PLG-020 / PLG-023: the sandboxed frame of one extension window, shared by the window of an installed extension (XFrameWindow.tsx) and the
// live preview of Dev Tools (F170Window.jsx, on the sandbox app). The entry file runs in plugins/runtime.js FRAME_PAGE (opaque origin, CSP with
// no network, PRD 6.3) with the sol SDK inlined first; its calls come over the MessageChannel of plugins/bridge.js, pass the scope guard
// (plugins/guard.js) and reach plugins/host.js on `app` (the real app, or the Dev Tools sandbox stub). onCall(entry) logs every bridge call
// with its time (the Dev Tools console); onCrash / onDead report a silent or throwing frame and a frame that navigated away.
import React, { useEffect, useMemo, useRef } from 'react';
import SDK_TEXT from '../../plugins/sdk/sol.js?raw';
import { frameDoc, frameGuard, wrapDoc, FRAME_SANDBOX, FRAME_PAGE } from '../../plugins/runtime.js';
import { createHost } from '../../plugins/host.ts';
import { guardHost } from '../../plugins/guard.ts';
import { createBridge, withDownloadConsent, channelToken } from '../../plugins/bridge.ts';
import { getLocale } from '../../i18n/index.js';
import { confirmDialog } from '../../util/appDialog.ts';

const THEME_TOKENS = ['--ink', '--panel', '--card', '--line', '--accent', '--on-accent', '--text', '--muted', '--ok', '--warn', '--bad', '--font-sans', '--font-mono'];
// shortcut: a file:// page (the single-file build) has no frame page and no CSP, so it keeps srcdoc (wrapDoc: the same wrapper inline); a static host without x-frame.html shows a blank frame
const ROUTED = typeof location !== 'undefined' && location.protocol !== 'file:';
const themeOf = (): Record<string, string> => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(THEME_TOKENS.map((k) => [k.slice(2), cs.getPropertyValue(k).trim()])); };

export interface ExtFrameCallEntry {
  at: number;
  method?: string;
  args?: unknown;
  ok: boolean;
  code: string | null;
  ms: number;
}

export interface ExtFrameProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    role?: () => string;
    app?: unknown;
    selection?: () => unknown;
    project?: () => unknown;
    cpm?: () => { makespan?: number } | null;
  };
  app: {
    state?: { selection?: unknown; editRev?: unknown; tab?: string };
    project?: unknown;
    baseline?: { makespan?: number } | null;
    leveled?: { makespan?: number } | null;
    [key: string]: unknown;
  };
  rec: { manifest?: { scopes?: string[] }; [key: string]: unknown } | null;
  ext: { key: string; entry: string; window?: string; version?: string };
  name: string;
  args?: unknown;
  gen?: number;
  onCall?: (entry: ExtFrameCallEntry) => void;
  onCrash?: (why: string) => void;
  onDead?: () => void;
  testid?: string;
}

export default function ExtFrame({ api, app, rec, ext, name, args, gen = 0, onCall, onCrash, onDead, testid }: ExtFrameProps) {
  const token = useMemo<string>(() => channelToken(), [rec, gen]); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = useMemo<string | null>(() => (rec ? (frameDoc as unknown as (r: unknown, entry: string, opts: Record<string, unknown>) => string | null)(rec, ext.entry, { text: SDK_TEXT, key: ext.key, component: ext.window, token }) : null), [rec, ext.entry, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLoad = useMemo(() => (frameGuard as unknown as (onDead: () => void, onOk: ((e: { target: HTMLIFrameElement }) => void) | null) => (e: unknown) => void)(() => onDead && onDead(), ROUTED ? (e: { target: HTMLIFrameElement }) => e.target.contentWindow?.postMessage({ solDoc: doc }, '*') : null), [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<HTMLIFrameElement | null>(null);
  const cb = useRef<{ onCall?: ExtFrameProps['onCall']; onCrash?: ExtFrameProps['onCrash']; onDead?: ExtFrameProps['onDead'] }>({});
  cb.current = { onCall, onCrash, onDead };

  useEffect(() => {
    if (!doc || !rec) return undefined;
    const gesture = { on: false };
    const host = createHost(app, rec, { userGesture: () => gesture.on, args: args || {} });
    const guard = guardHost(host, rec, { app });
    const logged = async (msg: { method?: string; args?: unknown }) => {
      const t0 = performance.now();
      const a = await guard.call(msg);
      if (cb.current.onCall) cb.current.onCall({ at: Date.now(), method: msg && msg.method, args: msg && msg.args, ok: a.ok, code: a.ok ? null : a.error.code, ms: Math.round(performance.now() - t0) });
      return a;
    };
    const call = withDownloadConsent(logged, { gesture, confirm: async (file: string) => confirmDialog({ title: api.t('ws.dlg.download_title'), message: api.t('ws.plg.download_confirm', { ext: name, name: file }), confirmLabel: api.t('ws.dlg.download_confirm'), tone: 'primary', testid: 'plg-download' }) });
    const b = createBridge({ call, key: ext.key, component: ext.window, token, onCrash: (why: string) => cb.current.onCrash && cb.current.onCrash(why),
      init: () => ({ key: ext.key, version: ext.version, scopes: [...((rec.manifest && rec.manifest.scopes) || [])], theme: themeOf(), locale: getLocale(), role: api.role ? api.role() : 'viewer', context: host.methods['context.get']() }) });
    const onMsg = (e: MessageEvent) => { if (!ref.current) return; if (e.source === ref.current.contentWindow && e.data && (e.data as { solNav?: unknown }).solNav) { if (cb.current.onDead) cb.current.onDead(); return; } b.accept(e, ref.current.contentWindow); }; // solNav: the wrapper saw the extension navigate (runtime.js FRAME_WRAP_JS)
    window.addEventListener('message', onMsg);
    // events: the app's state is read four times a second (a window is not re-rendered on every app change); the bridge coalesces them
    const sig: Record<string, unknown> = {};
    const fire = (k: string, val: unknown, event: string, data: () => unknown) => { if (!(k in sig)) { sig[k] = val; return; } if (sig[k] !== val) { sig[k] = val; b.emit(event, data()); } };
    const watch = setInterval(() => {
      if (!b.connected()) return;
      const st = app.state || {};
      const selVal = app === api.app && api.selection ? api.selection() : null;
      fire('selection', JSON.stringify(st.selection || selVal), 'selection.changed', () => (app === api.app && api.selection ? api.selection() : st.selection || []));
      fire('project', app === api.app && api.project ? api.project() : app.project, 'project.opened', () => host.methods['context.get']().project);
      fire('rev', st.editRev, 'data.changed', () => ({ kind: 'activity', ids: [] }));
      const cpmVal = app === api.app && api.cpm ? api.cpm() : app.baseline;
      fire('cpm', cpmVal, 'cpm.solved', () => ({ finish: (cpmVal || {}).makespan ?? null }));
      fire('plan', app.leveled || null, 'plan.levelled', () => ({ finish: (app.leveled && app.leveled.makespan) ?? null }));
      fire('view', st.tab || '', 'view.changed', () => ({ view: st.tab || '' }));
      fire('theme', document.documentElement.getAttribute('data-theme') || '', 'theme.changed', themeOf);
    }, 250);
    return () => { clearInterval(watch); window.removeEventListener('message', onMsg); b.close(); };
  }, [doc, app]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!doc) return null;
  const baseUrl = String((import.meta.env && import.meta.env.BASE_URL) || '');
  return (
    <iframe key={token} ref={ref} title={api.t('ws.plg.frame_title', { name })} sandbox={FRAME_SANDBOX} {...(ROUTED ? { src: baseUrl + FRAME_PAGE } : { srcDoc: wrapDoc(doc) })} onLoad={onLoad} referrerPolicy="no-referrer"
      data-testid={testid} style={{ border: 0, width: '100%', height: '100%', display: 'block', background: 'var(--panel, #fff)' }} />
  );
}
