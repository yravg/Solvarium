// PLG-003 / PLG-020: the window of an installed extension (descriptor x:<key>:<window>, plugins/runtime.js). The package's entry file runs in
// a sandboxed frame (plugins/runtime.js FRAME_PAGE) (opaque origin, CSP with no network, PRD 6.3) with the sol SDK inlined first. Its calls come over the
// MessageChannel of plugins/bridge.js, pass the scope guard (plugins/guard.js) and reach plugins/host.js. A frame that goes silent or keeps
// throwing shows "Extension stopped" with Reload and Report.
import React from 'react';
import { recordOf } from '../../plugins/runtime.js';
import { getLocale } from '../../i18n/index.js';
import AskButton from '../../community/AskButton.jsx';
import ExtFrame from './ExtFrame.jsx';

export default function XFrameWindow({ api, win, props }) {
  const f = api.app.wsFeature ? api.app.wsFeature(win.id) : null, ext = f && f.ext, rec = ext ? recordOf(ext.key) : null;
  const [gen, setGen] = React.useState(0); // Reload = a new document and a new channel
  const [dead, setDead] = React.useState(false), [crash, setCrash] = React.useState(null);

  const report = () => {
    const title = api.t('ws.plg.report_title', { name: f.name, version: ext.version });
    const body = 'Extension: ' + ext.key + '@' + ext.version + '\nWindow: ' + ext.window + '\nReason: ' + crash + '\nLocale: ' + getLocale();
    if (api.app.wsFeature && api.app.wsFeature('F176')) { api.open('F176', { draft: { channel: 'bug-reports', type: 'bug', title, body, from: ext.key } }); return; }
    // shortcut: without the Community composer (F176, COM track) the report goes to the clipboard; the F176 branch takes over once it lands
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(title + '\n\n' + body)).then(() => api.toast(api.t('ws.plg.report_copied')), () => api.toast(title));
  };
  const reload = () => { setCrash(null); setDead(false); setGen(n => n + 1); };

  if (dead) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_left')}</b> <AskButton from="extension" info={{ key: ext ? ext.key : win.id, message: api.t('ws.plg.frame_left') }} /></div>;
  if (!rec || !rec.files || !rec.files[ext.entry]) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_missing')}</b></div>;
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
  return <ExtFrame api={api} app={api.app} rec={rec} ext={ext} name={f.name} args={props && props.args} gen={gen} onCrash={setCrash} onDead={() => setDead(true)} testid={'x-frame-' + win.id} />;
}
