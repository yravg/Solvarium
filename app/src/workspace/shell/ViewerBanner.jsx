// F74 viewer mode, app-wide: the read-only banner under the header and the hook the header controls use to disable themselves (logic/viewerMode.js).
import React from 'react';
import { addStrings, tr } from '../../i18n/index.js';
import { useRole } from '../../projects/role.js';
import { VIEW_ONLY_CONTROLS, isViewOnly, viewerBanner, leaveViewer, subscribe } from '../logic/viewerMode.js';

const S = {
  'ws.viewer.banner': ['You are viewing as {who} (viewer). This view is read-only: Level, Optimize, Accept, Save version and Export are off. Ask an owner for edit rights.', 'Anda melihat sebagai {who} (pembaca). Tampilan ini hanya-baca: Ratakan, Optimalkan, Terima, Simpan versi, dan Ekspor nonaktif. Minta hak ubah kepada pemilik.'],
  'ws.viewer.banner_anon': ['You are a viewer. This view is read-only: Level, Optimize, Accept, Save version and Export are off. Ask an owner for edit rights.', 'Anda pembaca. Tampilan ini hanya-baca: Ratakan, Optimalkan, Terima, Simpan versi, dan Ekspor nonaktif. Minta hak ubah kepada pemilik.'],
  'ws.viewer.leave': ['Back to my role', 'Kembali ke peran saya'],
};
for (const c of VIEW_ONLY_CONTROLS) S['ws.viewer.reason_' + c.key] = [c.reason, 'Hanya melihat: ' + c.label.toLowerCase() + ' tidak tersedia'];
addStrings({ en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) });

/** true while the app is read-only; re-renders on a role change and on View as / Back */
export function useViewOnly() {
  const role = useRole(), [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => subscribe(tick), []);
  return isViewOnly(role);
}
/** the title a disabled control carries, '' when the app is editable */
export const viewOnlyTitle = (off, key) => (off ? tr('ws.viewer.reason_' + key) : undefined);

export default function ViewerBanner() {
  const off = useViewOnly(); const b = off ? viewerBanner() : null;
  if (!b) return null;
  return (
    <div role="status" data-testid="viewer-banner" style={{ margin: '8px 0 0', padding: '7px 14px', borderRadius: 12, background: '#F6E7C1', color: '#3B2E0B', border: '1px solid #D9BC6E', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flex: 1 }}>{b.who ? tr('ws.viewer.banner', { who: b.who }) : tr('ws.viewer.banner_anon')}</span>
      {b.who ? <button type="button" className="btn ghost" onClick={leaveViewer} data-testid="viewer-leave">{tr('ws.viewer.leave')}</button> : null}
    </div>
  );
}
