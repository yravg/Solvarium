// I-09 3D view of the IFC 4D pane (F12Ifc.jsx): the element boxes read by ifcBind.js on a canvas, orbit with the mouse or the keyboard, coloured by the schedule state of
// the bound activity at the 4D date. No library, no animation (the picture changes only on input, so prefers-reduced-motion has nothing to turn off). Pure maths in logic/ifcView.js.
import React from 'react';
import { Btn } from './c07kit.jsx';
import { homeCamera, orbit, zoomBy, keyOrbit, scene, draw, pick } from '../logic/ifcView.js';

const H = 360;
const tok = (el, name, fb) => (el && getComputedStyle(el).getPropertyValue(name).trim()) || fb;
// state -> look: the colours come from the theme tokens; done is solid, in progress hatched, not started plain, unbound dashed, so colour is never the only cue
function palette(el) {
  const accent = tok(el, '--accent', '#0f766e'), text = tok(el, '--text', '#1f2937'), card = tok(el, '--card', '#f7f7f7'), muted = tok(el, '--muted', '#636363');
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d'); let hatch = accent;
  if (g) { g.fillStyle = card; g.fillRect(0, 0, 8, 8); g.strokeStyle = accent; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.stroke(); hatch = el.getContext('2d').createPattern(c, 'repeat') || accent; }
  return { done: { fill: accent, stroke: text }, progress: { fill: hatch, stroke: text }, notstarted: { fill: card, stroke: text }, unbound: { fill: 'rgba(0,0,0,0)', stroke: muted, dash: [4, 3] } };
}

export default function F12Ifc3d({ t, boxes, state, names, onPick }) {
  const cv = React.useRef(null), drag = React.useRef(null);
  const [cam, setCam] = React.useState(homeCamera), [w, setW] = React.useState(640), [hover, setHover] = React.useState('');
  const sc = React.useMemo(() => scene(boxes, state, cam, w, H), [boxes, state, cam, w]);

  React.useEffect(() => {
    const el = cv.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => { const x = Math.round(e.contentRect.width); if (x > 40) setW(x); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  React.useEffect(() => {
    const el = cv.current, g = el && el.getContext('2d'); if (!g) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(w * dpr); el.height = Math.round(H * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(g, sc, w, H, palette(el));
  }, [sc, w]);
  React.useEffect(() => {   // a wheel listener must be non-passive to stop the page from scrolling under the model
    const el = cv.current; if (!el) return undefined;
    const on = (e) => { e.preventDefault(); setCam(c => zoomBy(c, e.deltaY < 0 ? 1.1 : 1 / 1.1)); };
    el.addEventListener('wheel', on, { passive: false }); return () => el.removeEventListener('wheel', on);
  }, []);

  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const label = (k) => { const n = names[k]; return n ? t('ws.imx.if_3d_hover', { name: n.name, cls: n.cls, n: n.n }) : ''; };
  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; cv.current.setPointerCapture && cv.current.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = drag.current;
    if (!d) { const [x, y] = at(e); setHover(label(pick(sc, x, y))); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    d.x = e.clientX; d.y = e.clientY; setCam(c => orbit(c, dx * 0.5, dy * 0.5));
  };
  const up = (e) => { const d = drag.current; drag.current = null; if (d && !d.moved) { const [x, y] = at(e), k = pick(sc, x, y); if (k) onPick(k); } };
  const key = (e) => { const c = keyOrbit(e.key, cam); if (c) { e.preventDefault(); setCam(c); } };

  return (
    <div className="imx-3d" data-testid="f12-ifc-3d">
      <canvas ref={cv} className="solv-keep-colours" style={{ height: H }} tabIndex={0} role="img" aria-label={t('ws.imx.if_3d_label')} aria-describedby="f12-ifc-3d-help" data-testid="f12-ifc-3d-canvas"
        data-yaw={Math.round(cam.yaw)} data-pitch={Math.round(cam.pitch)} data-zoom={cam.zoom.toFixed(2)} data-drawn={sc.items.length}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setHover('')} onKeyDown={key} />
      <div className="c7-row">
        <span className="c7-note" id="f12-ifc-3d-help">{t('ws.imx.if_3d_help')}</span>
        <span className="c7-grow" />
        <Btn onClick={() => setCam(homeCamera())} title={t('ws.imx.if_3d_reset')} data-testid="f12-ifc-3d-reset">{t('ws.imx.if_3d_reset')}</Btn>
      </div>
      <div className="c7-mono imx-3d-hover" aria-live="off" data-testid="f12-ifc-3d-hover">{hover || ' '}</div>
    </div>
  );
}
