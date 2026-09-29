import React from 'react';

// Acceleration box under the step log (TimeCost.dc.html). F44 — not built yet: preview only.
export default function Acceleration() {
  return (
    <div style={{ margin: '6px 14px 10px', padding: '6px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 10.5, lineHeight: 1.45, color: '#3E4B41' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Acceleration · crash ≤ 20%</span><div style={{ flexGrow: 1 }} /><span className="tag warn"><span className="dot" />preview</span></div>
    </div>);
}
