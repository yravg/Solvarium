// PLG-003 / PLG-020: the window of an installed extension (descriptor x:<key>:<window>, plugins/runtime.js). The package's entry file runs in
// a sandboxed frame (plugins/runtime.js FRAME_PAGE) (opaque origin, CSP with no network, PRD 6.3) with the sol SDK inlined first. Its calls come over the
// MessageChannel of plugins/bridge.js, pass the scope guard (plugins/guard.js) and reach plugins/host.js. A frame that goes silent or keeps
// throwing shows "Extension stopped" with Reload and Report.
import React from 'react';
import SDK_TEXT from '../../plugins/sdk/sol.js?raw';
import { recordOf, frameDoc, frameGuard, FRAME_SANDBOX, FRAME_PAGE } from '../../plugins/runtime.js';
import { createHost } from '../../plugins/host.js';
import { guardHost } from '../../plugins/guard.js';
import { createBridge, withDownloadConsent, channelToken } from '../../plugins/bridge.js';
import { getLocale } from '../../i18n/index.js';
import AskButton from '../../community/AskButton.jsx';

const THEME_TOKENS = ['--ink', '--panel', '--card', '--line', '--accent', '--on-accent', '--text', '--muted', '--ok', '--warn', '--bad', '--font-sans', '--font-mono'];
// shortcut: a file:// page (the single-file build) has no frame page and no CSP, so it keeps srcdoc; a static host without x-frame.html shows a blank frame
const ROUTED = typeof location !== 'undefined' && location.protocol !== 'file:';
const themeOf = () => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(THEME_TOKENS.map(k => [k.slice(2), cs.getPropertyValue(k).trim()])); };

export default function XFrameWindow({ api, win, props }) {
  const f = api.app.wsFeature ? api.app.wsFeature(win.id) : null, ext = f && f.ext, rec = ext ? recordOf(ext.key) : null;
  const [gen, setGen] = React.useState(0); // Reload = a new document and a new channel
  const token = React.useMemo(() => channelToken(), [rec, gen]);
  const doc = React.useMemo(() => (rec ? frameDoc(rec, ext.entry, { text: SDK_TEXT, key: ext.key, component: ext.window, token }) : null), [rec, ext && ext.entry, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const [dead, setDead] = React.useState(false), [crash, setCrash] = React.useState(null);
  const onLoad = React.useMemo(() => frameGuard(() => setDead(true), ROUTED ? (e) => e.target.contentWindow.postMessage({ solDoc: doc }, '*') : null), [doc]);
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (!doc) return undefined;
    const app = api.app, gesture = { on: false };
    const host = createHost(app, rec, { userGesture: () => gesture.on, args: (props && props.args) || {} });
    const guard = guardHost(host, rec, { app });
    const call = withDownloadConsent(guard.call, { gesture, confirm: async (name) => globalThis.confirm(api.t('ws.plg.download_confirm', { ext: f.name, name })) });
    const b = createBridge({ call, key: ext.key, component: ext.window, token, onCrash: setCrash,
      init: () => ({ key: ext.key, version: ext.version, scopes: [...(rec.manifest.scopes || [])], theme: themeOf(), locale: getLocale(), role: api.role(), context: host.methods['context.get']() }) });
    const onMsg = (e) => { if (ref.current) b.accept(e, ref.current.contentWindow); };
    window.addEventListener('message', onMsg);
    // events: the app's state is read four times a second (a window is not re-rendered on every app change); the bridge coalesces them
    const sig = {};
    const fire = (k, val, event, data) => { if (!(k in sig)) { sig[k] = val; return; } if (sig[k] !== val) { sig[k] = val; b.emit(event, data()); } };
    const watch = setInterval(() => {
      if (!b.connected()) return;
      fire('selection', JSON.stringify(api.selection()), 'selection.changed', () => api.selection());
      fire('project', api.project(), 'project.opened', () => host.methods['context.get']().project);
      fire('rev', app.state && app.state.editRev, 'data.changed', () => ({ kind: 'activity', ids: [] }));
      fire('cpm', api.cpm(), 'cpm.solved', () => ({ finish: (api.cpm() || {}).makespan ?? null }));
      fire('plan', app.leveled || null, 'plan.levelled', () => ({ finish: (app.leveled && app.leveled.makespan) ?? null }));
      fire('view', (app.state && app.state.tab) || '', 'view.changed', () => ({ view: (app.state && app.state.tab) || '' }));
      fire('theme', document.documentElement.getAttribute('data-theme') || '', 'theme.changed', themeOf);
    }, 250);
    return () => { clearInterval(watch); window.removeEventListener('message', onMsg); b.close(); };
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = () => {
    const title = api.t('ws.plg.report_title', { name: f.name, version: ext.version });
    const body = 'Extension: ' + ext.key + '@' + ext.version + '\nWindow: ' + ext.window + '\nReason: ' + crash + '\nLocale: ' + getLocale();
    if (api.app.wsFeature && api.app.wsFeature('F176')) { api.open('F176', { draft: { channel: 'bug-reports', type: 'bug', title, body, from: ext.key } }); return; }
    // shortcut: without the Community composer (F176, COM track) the report goes to the clipboard; the F176 branch takes over once it lands
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(title + '\n\n' + body)).then(() => api.toast(api.t('ws.plg.report_copied')), () => api.toast(title));
  };
  const reload = () => { setCrash(null); setDead(false); setGen(n => n + 1); };

  if (dead) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_left')}</b> <AskButton from="extension" info={{ key: ext ? ext.key : win.id, message: api.t('ws.plg.frame_left') }} /></div>;
  if (!doc) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_missing')}</b></div>;
  if (crash) {
    return (
      <div className="ws-failed" role="alert" data-testid={'x-stopped-' + win.id}>
        <b>{api.t('ws.plg.stopped')}</b>
        <p>{api.t(crash === 'silent' ? 'ws.plg.stopped_silent' : 'ws.plg.stopped_errors', { name: f.name })}</p>
        <button type="button" className="btn sm primary" onClick={reload} data-testid="x-reload" {...api.tip(api.t('ws.plg.reload_tip'))}>{api.t('ws.plg.reload')}</button>{' '}
        <button type="button" className="btn sm" onClick={report} data-testid="x-report" {...api.tip(api.t('ws.plg.report_tip'))}>{api.t('ws.plg.report')}</button>
      </div>
    );
  }
  return (
    <iframe key={token} ref={ref} title={api.t('ws.plg.frame_title', { name: f.name })} sandbox={FRAME_SANDBOX} {...(ROUTED ? { src: import.meta.env.BASE_URL + FRAME_PAGE } : { srcDoc: doc })} onLoad={onLoad} referrerPolicy="no-referrer"
      data-testid={'x-frame-' + win.id} style={{ border: 0, width: '100%', height: '100%', display: 'block', background: 'var(--panel, #fff)' }} />
  );
}
