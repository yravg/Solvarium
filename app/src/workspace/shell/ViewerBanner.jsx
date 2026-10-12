// F74 viewer mode, app-wide: the read-only banner under the header and the hook the header controls use to disable themselves (logic/viewerMode.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { useRole, trialExpired } from '../../projects/role.js';
import { readEdition, bannerText } from '../logic/editions.js';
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

/** W-58: the edition's read-only note (Free Viewer, or a project over the Free cap); nothing under the default edition */
export function EditionBanner({ app }) {
  let text = null;
  try { text = bannerText(readEdition(globalThis.localStorage), app && app.project); } catch { text = null; }
  if (!text) return null;
  return <div role="status" data-testid="edition-banner" style={{ margin: '8px 0 0', padding: '7px 14px', borderRadius: 12, background: '#F6E7C1', color: '#3B2E0B', border: '1px solid #D9BC6E', fontSize: 12.5 }}>{text}</div>;
}
