// DEV ONLY (not part of the build: only index.html is a rollup input). Mounts the real App and shows one feature window over it,
// before the workspace shell (WindowHost) exists:  http://localhost:<port>/ws-harness.html?f=F03&props={"x":1}
// The window gets the same `api` the shell will give it (workspace/api.js makeApi(app)), so what works here works in the shell.
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../App.jsx';
import '../../styles.css';
import { loadWsStrings } from '../strings.js';
import { makeApi } from '../api.js';
import { collectFeatures } from '../registry.js';

const feats = collectFeatures(import.meta.glob('../features/[FU][0-9][0-9]*.[jt]s', { eager: true }));
const q = new URLSearchParams(location.search);
const fid = q.get('f') || (feats[0] && feats[0].id);
let props = {}; try { props = JSON.parse(q.get('props') || '{}'); } catch { /* ignore */ }

function Overlay({ appRef }) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const [Comp, setComp] = React.useState(null), [err, setErr] = React.useState('');
  React.useEffect(() => { const t = setInterval(tick, 300); return () => clearInterval(t); }, []);
  const d = feats.find(f => f.id === fid);
  React.useEffect(() => {
    if (!d) { setErr('no descriptor ' + fid + ' in src/workspace/features'); return; }
    if (d.load) Promise.all([d.load(), loadWsStrings()]).then(([m]) => m).then(m => setComp(() => m.default)).catch(e => setErr(String(e && e.stack || e)));
  }, [fid]);
  const app = appRef.current;
  if (!app || !app.state.ready) return null;
  const api = window.__wsApi = makeApi(app); window.__wsApp = app;
  const size = (d && d.size) || { w: 760, h: 520 };
  // zIndex above the shell layers under it on this page (up to 120) and below a body-portalled dialog (scrim 200), as in the app
  return (
    <div data-ws-harness={fid} style={{ position: 'fixed', left: 40, top: 40, width: size.w, height: size.h, zIndex: 150, background: '#fff', border: '1px solid #8886', borderRadius: 8, boxShadow: '0 12px 40px #0005', overflow: 'auto' }}>
      {err ? <pre style={{ color: '#b00', padding: 12, whiteSpace: 'pre-wrap' }}>{err}</pre> : Comp ? <Comp api={api} win={{ id: fid, featureId: fid }} props={props} close={() => { document.body.dataset.wsClosed = '1'; }} /> : <div style={{ padding: 12 }}>loading {fid}</div>}
    </div>
  );
}
function Root() { const ref = React.useRef(null); return (<><App ref={ref} /><Overlay appRef={ref} /></>); }
createRoot(document.getElementById('root')).render(<Root />);
