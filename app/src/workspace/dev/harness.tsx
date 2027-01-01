// DEV ONLY (not part of the build: only index.html is a rollup input). Mounts the real App and shows one feature window over it,
// before the workspace shell (WindowHost) exists:  http://localhost:<port>/ws-harness.html?f=F03&props={"x":1}
// The window gets the same `api` the shell will give it (workspace/api.js makeApi(app)), so what works here works in the shell.
import React from 'react';
import type { ComponentType, ReactElement, RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../App.tsx';
import { installAppDialogHost } from '../../views/AppDialogHost.tsx';
import '../../styles.css';
import '../../design/ui/ui.css';
import { loadWsStrings } from '../strings.js';
import { makeApi } from '../api.js';
import { collectFeatures } from '../registry.js';
import type { FeatureDescriptor } from '../features/featureTypes.ts';

interface HarnessWindow {
  __wsApi?: unknown;
  __wsApp?: unknown;
}

interface HarnessAppInstance {
  state: { ready?: boolean };
}

type FeatureWindowComp = ComponentType<{
  api: unknown;
  win: { id: string; featureId: string };
  props: Record<string, unknown>;
  close: () => void;
}>;

const feats = collectFeatures(import.meta.glob('../features/[FU][0-9][0-9]*.[jt]s', { eager: true })) as FeatureDescriptor[];
const q = new URLSearchParams(location.search);
const fid = q.get('f') || (feats[0] && feats[0].id);
let props: Record<string, unknown> = {};
try { props = JSON.parse(q.get('props') || '{}') as Record<string, unknown>; } catch { /* ignore */ }

function Overlay({ appRef }: { appRef: RefObject<HarnessAppInstance | null> }): ReactElement | null {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  const [Comp, setComp] = React.useState<FeatureWindowComp | null>(null);
  const [err, setErr] = React.useState('');
  React.useEffect(() => { const t = setInterval(tick, 300); return () => clearInterval(t); }, []);
  const d = feats.find((f) => f.id === fid);
  React.useEffect(() => {
    if (!d) { setErr('no descriptor ' + fid + ' in src/workspace/features'); return; }
    if (d.load) {
      Promise.all([d.load(), loadWsStrings()])
        .then(([m]) => m as { default: FeatureWindowComp })
        .then((m) => setComp(() => m.default))
        .catch((e: unknown) => setErr(String((e as { stack?: string })?.stack || e)));
    }
  }, [fid]);
  const app = appRef.current;
  if (!app || !app.state.ready) return null;
  const api = (window as unknown as HarnessWindow).__wsApi = makeApi(app);
  (window as unknown as HarnessWindow).__wsApp = app;
  const size = (d && d.size) || { w: 760, h: 520 };
  // zIndex above the shell layers under it on this page (up to 120) and below a body-portalled dialog (scrim 200), as in the app
  return (
    <div data-ws-harness={fid} style={{
      position: 'fixed', left: 40, top: 40, width: size.w, height: size.h,
      maxWidth: 'calc(100vw - 80px)', maxHeight: 'calc(100dvh - 80px)', boxSizing: 'border-box',
      zIndex: 150, background: '#fff', border: '1px solid #8886', borderRadius: 8,
      boxShadow: '0 12px 40px #0005', overflow: 'auto',
    }}>
      {err ? <pre style={{ color: '#b00', padding: 12, whiteSpace: 'pre-wrap' }}>{err}</pre> : Comp ? <Comp api={api} win={{ id: fid, featureId: fid }} props={props} close={() => { document.body.dataset.wsClosed = '1'; }} /> : <div style={{ padding: 12 }}>loading {fid}</div>}
    </div>
  );
}
function Root(): ReactElement {
  const ref = React.useRef<HarnessAppInstance | null>(null);
  const AppAny = App as unknown as ComponentType<{ ref?: RefObject<HarnessAppInstance | null> }>;
  return (<><AppAny ref={ref} /><Overlay appRef={ref} /></>);
}
installAppDialogHost();
createRoot(document.getElementById('root')!).render(<Root />);
