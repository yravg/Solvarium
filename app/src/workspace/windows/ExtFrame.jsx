// PLG-020 / PLG-023: the sandboxed frame of one extension window, shared by the window of an installed extension (XFrameWindow.jsx) and the
// live preview of Dev Tools (F170Window.jsx, on the sandbox app). The entry file runs in plugins/runtime.js FRAME_PAGE (opaque origin, CSP with
// no network, PRD 6.3) with the sol SDK inlined first; its calls come over the MessageChannel of plugins/bridge.js, pass the scope guard
// (plugins/guard.js) and reach plugins/host.js on `app` (the real app, or the Dev Tools sandbox stub). onCall(entry) logs every bridge call
// with its time (the Dev Tools console); onCrash / onDead report a silent or throwing frame and a frame that navigated away.
import React from 'react';
import SDK_TEXT from '../../plugins/sdk/sol.js?raw';
import { frameDoc, frameGuard, wrapDoc, FRAME_SANDBOX, FRAME_PAGE } from '../../plugins/runtime.js';
import { createHost } from '../../plugins/host.js';
import { guardHost } from '../../plugins/guard.js';
import { createBridge, withDownloadConsent, channelToken } from '../../plugins/bridge.js';
import { getLocale } from '../../i18n/index.js';
import { confirmDialog } from '../../util/appDialog.ts';

const THEME_TOKENS = ['--ink', '--panel', '--card', '--line', '--accent', '--on-accent', '--text', '--muted', '--ok', '--warn', '--bad', '--font-sans', '--font-mono'];
// shortcut: a file:// page (the single-file build) has no frame page and no CSP, so it keeps srcdoc (wrapDoc: the same wrapper inline); a static host without x-frame.html shows a blank frame
const ROUTED = typeof location !== 'undefined' && location.protocol !== 'file:';
const themeOf = () => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(THEME_TOKENS.map(k => [k.slice(2), cs.getPropertyValue(k).trim()])); };

export default function ExtFrame({ api, app, rec, ext, name, args, gen = 0, onCall, onCrash, onDead, testid }) {
  const token = React.useMemo(() => channelToken(), [rec, gen]); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = React.useMemo(() => (rec ? frameDoc(rec, ext.entry, { text: SDK_TEXT, key: ext.key, component: ext.window, token }) : null), [rec, ext.entry, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLoad = React.useMemo(() => frameGuard(() => onDead && onDead(), ROUTED ? (e) => e.target.contentWindow.postMessage({ solDoc: doc }, '*') : null), [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = React.useRef(null);
  const cb = React.useRef({}); cb.current = { onCall, onCrash, onDead };

  React.useEffect(() => {
    if (!doc) return undefined;
    const gesture = { on: false };
    const host = createHost(app, rec, { userGesture: () => gesture.on, args: args || {} });
    const guard = guardHost(host, rec, { app });
    const logged = async (msg) => {
      const t0 = performance.now(), a = await guard.call(msg);
      if (cb.current.onCall) cb.current.onCall({ at: Date.now(), method: msg && msg.method, args: msg && msg.args, ok: a.ok, code: a.ok ? null : a.error.code, ms: Math.round(performance.now() - t0) });
      return a;
    };
    const call = withDownloadConsent(logged, { gesture, confirm: async (file) => confirmDialog({ title: api.t('ws.dlg.download_title'), message: api.t('ws.plg.download_confirm', { ext: name, name: file }), confirmLabel: api.t('ws.dlg.download_confirm'), tone: 'primary', testid: 'plg-download' }) });
    const b = createBridge({ call, key: ext.key, component: ext.window, token, onCrash: (why) => cb.current.onCrash && cb.current.onCrash(why),
      init: () => ({ key: ext.key, version: ext.version, scopes: [...(rec.manifest.scopes || [])], theme: themeOf(), locale: getLocale(), role: api.role(), context: host.methods['context.get']() }) });
    const onMsg = (e) => { if (!ref.current) return; if (e.source === ref.current.contentWindow && e.data && e.data.solNav) { if (cb.current.onDead) cb.current.onDead(); return; } b.accept(e, ref.current.contentWindow); }; // solNav: the wrapper saw the extension navigate (runtime.js FRAME_WRAP_JS)
    window.addEventListener('message', onMsg);
    // events: the app's state is read four times a second (a window is not re-rendered on every app change); the bridge coalesces them
    const sig = {};
    const fire = (k, val, event, data) => { if (!(k in sig)) { sig[k] = val; return; } if (sig[k] !== val) { sig[k] = val; b.emit(event, data()); } };
    const watch = setInterval(() => {
      if (!b.connected()) return;
      const st = app.state || {};
      fire('selection', JSON.stringify(st.selection || (app === api.app ? api.selection() : null)), 'selection.changed', () => (app === api.app ? api.selection() : st.selection || []));
      fire('project', app === api.app ? api.project() : app.project, 'project.opened', () => host.methods['context.get']().project);
      fire('rev', st.editRev, 'data.changed', () => ({ kind: 'activity', ids: [] }));
      fire('cpm', app === api.app ? api.cpm() : app.baseline, 'cpm.solved', () => ({ finish: ((app === api.app ? api.cpm() : app.baseline) || {}).makespan ?? null }));
      fire('plan', app.leveled || null, 'plan.levelled', () => ({ finish: (app.leveled && app.leveled.makespan) ?? null }));
      fire('view', st.tab || '', 'view.changed', () => ({ view: st.tab || '' }));
      fire('theme', document.documentElement.getAttribute('data-theme') || '', 'theme.changed', themeOf);
    }, 250);
    return () => { clearInterval(watch); window.removeEventListener('message', onMsg); b.close(); };
  }, [doc, app]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!doc) return null;
  return (
    <iframe key={token} ref={ref} title={api.t('ws.plg.frame_title', { name })} sandbox={FRAME_SANDBOX} {...(ROUTED ? { src: import.meta.env.BASE_URL + FRAME_PAGE } : { srcDoc: wrapDoc(doc) })} onLoad={onLoad} referrerPolicy="no-referrer"
      data-testid={testid} style={{ border: 0, width: '100%', height: '100%', display: 'block', background: 'var(--panel, #fff)' }} />
  );
}
