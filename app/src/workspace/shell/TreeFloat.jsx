// The project tree as a floating panel instead of a band over the page: drag the title bar to move it, drag the corner to resize, X closes it.
// Clicking "Project tree" in the Navigation switch again (setNavMode fires its event every time) brings a closed panel back.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';

const EVT = 'schedmate:navmode';

export default function TreeFloat({ children }) {
  const [open, setOpen] = React.useState(true), [pos, setPos] = React.useState({ x: 16, y: 96 });
  React.useEffect(() => { const f = () => setOpen(true); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  const drag = (e) => {
    if (e.target.closest('button')) return;
    const sx = e.clientX - pos.x, sy = e.clientY - pos.y;
    const mv = (m) => setPos({ x: Math.max(0, Math.min(window.innerWidth - 120, m.clientX - sx)), y: Math.max(0, Math.min(window.innerHeight - 40, m.clientY - sy)) });
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  if (!open) return null;
  return createPortal(
    <div className="tree-float" data-testid="tree-float" role="dialog" aria-label={tr('ws.tree.hd')} style={{ left: pos.x, top: pos.y }}>
      <div className="tf-bar" onPointerDown={drag}><b>{tr('ws.tree.hd')}</b><button type="button" className="btn icon" data-testid="tree-float-close" aria-label={tr('ws.pd.close')} title={tr('ws.pd.close')} onClick={() => setOpen(false)}><G n="close" s={12} /></button></div>
      <div className="tf-body">{children}</div>
    </div>, document.body);
}
