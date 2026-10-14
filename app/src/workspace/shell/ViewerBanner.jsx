// F74 viewer mode, app-wide: the read-only banner under the header and the hook the header controls use to disable themselves (logic/viewerMode.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { useRole, trialExpired } from '../../projects/role.js';
import { readEffective, bannerText, refusalText, capState, lockedTools } from '../logic/editions.js';
import { isViewOnly, viewerBanner, leaveViewer, subscribe } from '../logic/viewerMode.js';

/** true while the app is read-only; re-renders on a role change and on View as / Back */
export function useViewOnly() {
  const role = useRole(), [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => subscribe(tick), []);
  return isViewOnly(role);
}
/** the title a disabled control carries, '' when the app is editable; T-15-03: the expired trial names itself */
export const viewOnlyTitle = (off, key) => (off ? tr(trialExpired() ? 'trial.reason_expired' : 'ws.viewer.reason_' + key.replace(/-/g, '_')) : undefined);

export default function ViewerBanner() {
  const off = useViewOnly(); const b = off ? viewerBanner() : null;
  if (!b) return null;
  const text = trialExpired() ? tr('trial.banner') : b.who ? tr('ws.viewer.banner', { who: b.who }) : tr('ws.viewer.banner_anon');
  return (
    <div role="status" data-testid="viewer-banner" style={{ margin: '8px 0 0', padding: '7px 14px', borderRadius: 12, background: '#F6E7C1', color: '#3B2E0B', border: '1px solid #D9BC6E', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flex: 1 }}>{text}</span>
      {b.who ? <button type="button" className="btn ghost" onClick={leaveViewer} data-testid="viewer-leave">{tr('ws.viewer.leave')}</button> : null}
    </div>
  );
}

/** W-58: the edition's read-only note (Free Viewer, or a project over the Free cap); nothing under the default edition. E-03: over the cap it offers Delete to fit and Change edition,
 *  and lists the edit tools it locks: they stay focusable (aria-disabled) and the cap refusal is read on focus and hover */
const CapFitDialog = React.lazy(() => import('./CapFitDialog.jsx'));
export function EditionBanner({ app }) {
  const [fit, setFit] = React.useState(false), [why, setWhy] = React.useState('');
  let text = null, over = false, tools = [], reason = '';
  try {
    const rec = readEffective(globalThis.localStorage), st = capState(rec, app && app.project);
    text = bannerText(rec, app && app.project); over = !!text && !rec.lapsed && rec.edition !== 'viewer';
    tools = over ? lockedTools(st) : []; reason = tools.length ? refusalText({ ok: false, code: 'cap', cap: st.cap, count: st.count }) : '';
  } catch { text = null; }
  if (!text) return null;
  return (
    <div role="status" data-testid="edition-banner" style={{ margin: '8px 0 0', padding: '7px 14px', borderRadius: 12, background: '#F6E7C1', color: '#3B2E0B', border: '1px solid #D9BC6E', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ flex: 1, minWidth: 200 }}>{text}</span>
      {over && app.wsOpen ? (
        <React.Fragment>
          <button type="button" className="btn sm primary" data-testid="edition-banner-fit" onClick={() => setFit(true)}>{tr('ws.cap.fit_btn')}</button>
          <button type="button" className="btn sm" data-testid="edition-banner-change" onClick={() => app.wsOpen('F37')}>{tr('ws.cap.edition')}</button>
        </React.Fragment>
      ) : null}
      {tools.length ? (
        <div role="group" aria-label={tr('ws.cap.tools')} data-testid="edition-locked-tools" style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {tools.map(k => (
            <button key={k} type="button" className="btn sm" aria-disabled="true" aria-describedby="edition-lock-why" title={reason} data-testid={'edition-lock-' + k}
              style={{ opacity: .72 }} onFocus={() => setWhy(reason)} onMouseEnter={() => setWhy(reason)} onBlur={() => setWhy('')} onMouseLeave={() => setWhy('')} onClick={(e) => { e.preventDefault(); setWhy(reason); }}>
              {k === 'save' ? tr('ws.bar.save') : tr('ws.cap.t_' + k)}
            </button>
          ))}
          <span id="edition-lock-why" role="status" data-testid="edition-lock-why" style={{ flex: 1, minWidth: 200 }}>{why}</span>
        </div>
      ) : null}
      {fit ? <React.Suspense fallback={null}><CapFitDialog app={app} onClose={() => setFit(false)} /></React.Suspense> : null}
    </div>
  );
}
