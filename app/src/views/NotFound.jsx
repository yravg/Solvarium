import React from 'react';
import { tr } from '../i18n/index.js';

// AUD2-A3 (decision #10): a link or hash naming no screen lands here, one page listing the screens, never the Gantt with a banner.
export default function NotFound({ name, tabs }) {
  return (
    <div role="main" data-testid="screen-404" style={{ maxWidth: 640, margin: '48px auto', padding: '0 16px' }}>
      <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>{tr('ws.rvux.nf_title', { tab: name || '' })}</h2>
      <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 14px' }}>{tr('ws.rvux.nf_pick')}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map(t => <button type="button" key={t.key} className="btn ghost sm" onClick={t.onClick}>{t.label}</button>)}
      </div>
    </div>
  );
}
