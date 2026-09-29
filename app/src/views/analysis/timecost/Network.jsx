import React from 'react';
import Preview from '../Preview.jsx';

// Logic network (F22) — not built yet: preview only.
export function NetworkPreview() {
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">Logic network</span><div style={{ flexGrow: 1 }} /><span className="tag warn"><span className="dot" />preview</span></div>
    </div>);
}
export default function Network({ ctx }) {
  return <Preview ctx={ctx} board="Time–Cost · logic network (F22)" file="TimeCost.dc.html" />;
}
