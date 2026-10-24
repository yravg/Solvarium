// PLG-003: the window of an installed extension (descriptor x:<key>:<window>, plugins/runtime.js). The package's entry file runs in a
// sandboxed srcdoc frame: opaque origin, CSP with no network (PRD 6.3). The bridge (sol.*) arrives with PLG-020.
import React from 'react';
import { recordOf, frameDoc, frameGuard, FRAME_SANDBOX } from '../../plugins/runtime.js';
import AskButton from '../../community/AskButton.jsx';

export default function XFrameWindow({ api, win }) {
  const f = api.app.wsFeature ? api.app.wsFeature(win.id) : null, ext = f && f.ext, rec = ext ? recordOf(ext.key) : null;
  const doc = rec ? frameDoc(rec, ext.entry) : null;
  const [dead, setDead] = React.useState(false);
  const onLoad = React.useMemo(() => frameGuard(() => setDead(true)), [doc]);
  if (dead) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_left')}</b> <AskButton from="extension" info={{ key: ext ? ext.key : win.id, message: api.t('ws.plg.frame_left') }} /></div>;
  if (!doc) return <div className="ws-failed" role="alert"><b>{api.t('ws.plg.frame_missing')}</b></div>;
  return (
    <iframe title={api.t('ws.plg.frame_title', { name: f.name })} sandbox={FRAME_SANDBOX} srcDoc={doc} onLoad={onLoad} referrerPolicy="no-referrer"
      data-testid={'x-frame-' + win.id} style={{ border: 0, width: '100%', height: '100%', display: 'block', background: 'var(--panel, #fff)' }} />
  );
}
