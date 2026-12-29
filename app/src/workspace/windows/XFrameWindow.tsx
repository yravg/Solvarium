// PLG-003 / PLG-020: the window of an installed extension (descriptor x:<key>:<window>, plugins/runtime.js). The package's entry file runs in
// a sandboxed frame (plugins/runtime.js FRAME_PAGE) (opaque origin, CSP with no network, PRD 6.3) with the sol SDK inlined first. Its calls come over the
// MessageChannel of plugins/bridge.js, pass the scope guard (plugins/guard.js) and reach plugins/host.js. A frame that goes silent or keeps
// throwing shows "Extension stopped" with Reload and Report.
import React, { useState } from 'react';
import { recordOf } from '../../plugins/runtime.ts';
import { getLocale } from '../../i18n/index.js';
import AskButton from '../../community/AskButton.tsx';
import ExtFrame from './ExtFrame.tsx';

export interface ExtensionMeta {
  key: string;
  version: string;
  window?: string;
  entry: string;
  [key: string]: unknown;
}

interface ExtensionFeature {
  name: string;
  ext?: ExtensionMeta;
}

export interface XFrameWindowProps {
  api: {
    app: { wsFeature?: (id: string) => ExtensionFeature | null };
    t: (key: string, vars?: Record<string, unknown>) => string;
    open: (id: string, props?: Record<string, unknown>) => void;
    toast: (msg: string) => void;
    tip: (text: string) => Record<string, unknown>;
  };
  win: { id: string };
  props?: { args?: unknown };
}

export default function XFrameWindow({ api, win, props }: XFrameWindowProps) {
  const f = api.app.wsFeature ? api.app.wsFeature(win.id) : null;
  const ext = f && f.ext;
  const rec = ext ? (recordOf(ext.key) as { files?: Record<string, unknown>; [key: string]: unknown } | null) : null;
  const [gen, setGen] = useState<number>(0); // Reload = a new document and a new channel
  const [dead, setDead] = useState<boolean>(false);
  const [crash, setCrash] = useState<string | null>(null);

  const report = () => {
    if (!f || !ext) return;
    const title = api.t('ws.plg.report_title', { name: f.name, version: ext.version });
    const body = 'Extension: ' + ext.key + '@' + ext.version + '\nWindow: ' + ext.window + '\nReason: ' + crash + '\nLocale: ' + getLocale();
    if (api.app.wsFeature && api.app.wsFeature('F176')) { api.open('F176', { draft: { channel: 'bug-reports', type: 'bug', title, body, from: ext.key } }); return; }
    // shortcut: without the Community composer (F176, COM track) the report goes to the clipboard; the F176 branch takes over once it lands
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(title + '\n\n' + body)).then(() => api.toast(api.t('ws.plg.report_copied')), () => api.toast(title));
  };
  const reload = () => { setCrash(null); setDead(false); setGen((n) => n + 1); };

  if (dead) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_left')}</b> <AskButton from="extension" info={{ key: ext ? ext.key : win.id, message: api.t('ws.plg.frame_left') }} /></div>;
  if (!rec || !ext || !rec.files || !rec.files[ext.entry]) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_missing')}</b></div>;
  if (crash) {
    return (
      <div className="ws-failed" role="alert" data-testid={'x-stopped-' + win.id}>
        <b>{api.t('ws.plg.stopped')}</b>
        <p>{api.t(crash === 'silent' ? 'ws.plg.stopped_silent' : 'ws.plg.stopped_errors', { name: f ? f.name : '' })}</p>
        <button type="button" className="btn sm primary" onClick={reload} data-testid="x-reload" {...api.tip(api.t('ws.plg.reload_tip'))}>{api.t('ws.plg.reload')}</button>{' '}
        <button type="button" className="btn sm" onClick={report} data-testid="x-report" {...api.tip(api.t('ws.plg.report_tip'))}>{api.t('ws.plg.report')}</button>
      </div>
    );
  }
  return <ExtFrame api={api} app={api.app} rec={rec} ext={ext} name={f ? f.name : ''} args={props && props.args} gen={gen} onCrash={setCrash} onDead={() => setDead(true)} testid={'x-frame-' + win.id} />;
}
