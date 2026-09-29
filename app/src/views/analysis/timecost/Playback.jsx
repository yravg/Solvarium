import React from 'react';

// Time-lapse playback + S-curve strip (F23) — not built yet: preview only.
export default function Playback() {
  return (
    <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', flex: 'none' }}>
      <span className="lbl">Playback · S-curve</span><div style={{ flexGrow: 1 }} /><span className="tag warn"><span className="dot" />preview</span>
    </div>);
}
