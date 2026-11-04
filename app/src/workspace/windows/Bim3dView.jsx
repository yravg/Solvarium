// F187 3D view (IFC / BIM 3D step 3a, boards BM01 / BM16): three.js WebGL render of the opened model (src/bim/scene3d.js).
// Renders on demand (no animation loop): orbit, pan, zoom at the cursor (OrbitControls), a click picks an element, keys: arrows pan,
// Home = Isometric, F = Fit. Selection Mode: a left drag draws a window (left to right: elements inside, right to left: elements it
// touches, BIM-151). projection 'Perspective' | 'Ortho' (BIM-114); rotateType moves the orbit centre before a rotate (ours: the
// reference names the tool, not its choices). The parent drives it through a ref: view(name), zoomTo(ids).
// Test hooks: data-view, data-render, data-opacity, data-tris, data-4d (the element states shown), data-paint (coloured elements), data-proj, data-rotate.
import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { tr } from '../../i18n/index.js';
import { buildModel, boundsOf, boundsOfIds, viewPose, setRenderMode, setOpacity, select, setHidden, setStates, setColours, setDim, elementAt, elementsInRect, disposeModel } from '../../bim/scene3d.js';

const BUTTONS = {
  nav: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  rotate: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  pan: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
  zoom: { LEFT: THREE.MOUSE.DOLLY, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  select: { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, // left drag stays free for window select (BIM-151)
};
export const ROTATE_TYPES = ['Around Target', 'Around Model Centre', 'Around Selection'];

const Bim3dView = React.forwardRef(function Bim3dView({ meshes, label, mode, render, opacity, selected, hidden, locked, settings, labelOf, onPick, onWindow, onContext, onError, states, colours, paint, dim, projection = 'Perspective', rotateType = ROTATE_TYPES[0] }, ref) {
  const wrap = React.useRef(null), cv = React.useRef(null), s = React.useRef(null);
  const [view, setView] = React.useState('Isometric'), [tris, setTris] = React.useState(0), [tip, setTip] = React.useState(null), [rect, setRect] = React.useState(null);

  React.useEffect(() => {
    const el = cv.current, box = wrap.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true }); }
    catch (e) { onError(e); return undefined; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene(), persp = new THREE.PerspectiveCamera(45, 1, 0.01, 1e5), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1e5);
    let camera = persp;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 2, 1.5); scene.add(sun);
    const accent = getComputedStyle(box).getPropertyValue('--accent').trim() || '#0A7473';
    const model = buildModel(meshes, { highlight: accent });
    scene.add(model.group);
    const controls = new OrbitControls(camera, el);
    controls.zoomToCursor = true;
    controls.listenToKeyEvents(el);
    const draw = () => { renderer.render(scene, camera); setTris(renderer.info.render.triangles); };
    // the ortho frustum shows what the perspective camera shows at the target's distance
    const fitOrtho = () => {
      const d = persp.position.distanceTo(controls.target), h = d * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2)), w = h * persp.aspect;
      Object.assign(ortho, { left: -w, right: w, top: h, bottom: -h, near: -persp.far, far: persp.far, zoom: 1 });
      ortho.position.copy(persp.position); ortho.quaternion.copy(persp.quaternion); ortho.updateProjectionMatrix();
    };
    const go = (name, ids) => {
      const pose = viewPose(ids ? boundsOfIds(model, ids) : boundsOf(model), name, persp, controls.target);
      if (!pose) return;
      persp.position.copy(pose.position); persp.near = pose.near; persp.far = pose.far; persp.updateProjectionMatrix();
      controls.target.copy(pose.target); persp.lookAt(pose.target);
      if (camera === ortho) fitOrtho();
      controls.update(); setView(ids ? 'Zoom To' : name); draw();
    };
    const project = (kind) => {
      const next = kind === 'Ortho' ? ortho : persp;
      if (next === camera) return;
      if (next === ortho) { persp.position.copy(camera.position); persp.quaternion.copy(camera.quaternion); fitOrtho(); }
      else { // an ortho zoom is a camera distance in perspective
        const dir = ortho.position.clone().sub(controls.target), d = dir.length() / (ortho.zoom || 1);
        persp.position.copy(controls.target).addScaledVector(dir.normalize(), d); persp.quaternion.copy(ortho.quaternion); persp.updateProjectionMatrix();
      }
      camera = next; controls.object = camera; controls.update(); draw();
    };
    const size = () => {
      const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
      renderer.setSize(w, h, false); persp.aspect = w / h; persp.updateProjectionMatrix();
      if (camera === ortho) { const hh = (ortho.top - ortho.bottom) / 2; ortho.left = -hh * persp.aspect; ortho.right = hh * persp.aspect; ortho.updateProjectionMatrix(); }
      draw();
    };
    const ro = new ResizeObserver(size); ro.observe(box);
    controls.addEventListener('change', draw);
    controls.addEventListener('start', () => setView(''));
    let down = null, win = null, hoverReq = 0;
    const ndc = (x, y) => { const r = el.getBoundingClientRect(); return [((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1]; };
    const rayAt = (e) => {
      const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(...ndc(e.clientX, e.clientY)), camera);
      return [ray, e.clientX - r.left, e.clientY - r.top];
    };
    const pd = (e) => {
      down = [e.clientX, e.clientY]; setTip(null);
      if (s.current.mode === 'select' && e.button === 0) { win = [e.clientX, e.clientY]; el.setPointerCapture && el.setPointerCapture(e.pointerId); return; }
      // Set Rotate Type: the orbit centre moves to the model or the selection before a rotate (the view re-centres on it)
      const rt = s.current.rotateType, sel = s.current.selected || [];
      if (e.button === 0 && (s.current.mode === 'nav' || s.current.mode === 'rotate') && rt !== ROTATE_TYPES[0]) {
        const b = rt === 'Around Selection' && sel.length ? boundsOfIds(model, sel) : rt === 'Around Model Centre' ? boundsOf(model) : null;
        if (b && !b.isEmpty()) { b.getCenter(controls.target); controls.update(); draw(); }
      }
    };
    // hover tooltip (General Settings): one ray per animation frame, never while a button is held
    const pm = (e) => {
      if (win && e.buttons & 1) { const r = el.getBoundingClientRect(); setRect({ x: Math.min(win[0], e.clientX) - r.left, y: Math.min(win[1], e.clientY) - r.top, w: Math.abs(e.clientX - win[0]), h: Math.abs(e.clientY - win[1]), touching: e.clientX < win[0] }); return; }
      if (!s.current.tooltip || e.buttons) return;
      cancelAnimationFrame(hoverReq);
      hoverReq = requestAnimationFrame(() => { const [ray, x, y] = rayAt(e), id = elementAt(model, ray); setTip(id == null ? null : { id, x, y }); });
    };
    const pl = () => { cancelAnimationFrame(hoverReq); setTip(null); };
    const pu = (e) => {
      if (win && e.button === 0) {
        const start = win; win = null; setRect(null);
        if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) {
          const [ax, ay] = ndc(start[0], start[1]), [bx, by] = ndc(e.clientX, e.clientY), lk = s.current.locked;
          s.current.onWindow(elementsInRect(model, camera, { x0: ax, y0: ay, x1: bx, y1: by }, e.clientX < start[0]).filter(id => !lk.has(id)));
          return;
        }
      }
      if (!down || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      s.current.pick(elementAt(model, rayAt(e)[0], s.current.locked));
    };
    // viewport right-click (BIM-153): only a click, not the end of a right-drag pan
    const cm = (e) => {
      e.preventDefault();
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const r = el.getBoundingClientRect();
      s.current.onContext({ id: elementAt(model, rayAt(e)[0], s.current.locked), x: e.clientX, y: e.clientY, left: e.clientX - r.left, top: e.clientY - r.top });
    };
    const key = (e) => {
      if (e.key === 'Home') { e.preventDefault(); go('Isometric'); } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); go('Fit'); }
      else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = el.getBoundingClientRect(); s.current.onContext({ id: null, x: r.left + r.width / 2, y: r.top + r.height / 2, keyboard: true }); }
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); el.addEventListener('keydown', key); el.addEventListener('pointermove', pm); el.addEventListener('pointerleave', pl); el.addEventListener('contextmenu', cm);
    s.current = { model, controls, draw, go, project, pick: () => {}, onWindow: () => {}, onContext: () => {}, locked: new Set(), tooltip: false, mode: 'nav', rotateType: ROTATE_TYPES[0], selected: [] };
    size(); go('Isometric');
    return () => {
      ro.disconnect(); controls.dispose();
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); el.removeEventListener('keydown', key); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerleave', pl); el.removeEventListener('contextmenu', cm); cancelAnimationFrame(hoverReq);
      disposeModel(model); renderer.dispose(); s.current = null;
    };
  }, [meshes]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { if (s.current) Object.assign(s.current, { pick: onPick, onWindow: onWindow || (() => {}), onContext: onContext || (() => {}) }); }, [onPick, onWindow, onContext, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.mode = mode; c.controls.mouseButtons = BUTTONS[mode] || BUTTONS.nav; } }, [mode, meshes]);
  React.useEffect(() => { if (s.current) s.current.rotateType = rotateType; }, [rotateType, meshes]);
  React.useEffect(() => { const c = s.current; if (c) c.project(projection); }, [projection, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setRenderMode(c.model, render); c.draw(); } }, [render, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setOpacity(c.model, opacity); c.draw(); } }, [opacity, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.selected = selected; select(c.model, selected); c.draw(); } }, [selected, meshes]);
  React.useEffect(() => { const c = s.current; if (c && hidden) { setHidden(c.model, hidden); c.draw(); } }, [hidden, meshes]);
  React.useEffect(() => { const c = s.current; if (c && (states || c.model.states)) { setStates(c.model, states || null, colours); c.draw(); } }, [states, colours, meshes]);
  // colour-coded views (BIM-141): after the 4D effect, which they replace (the window never passes both)
  React.useEffect(() => { const c = s.current; if (c && (paint || c.model.colours)) { setColours(c.model, paint ? paint.colours : null, !!(paint && paint.only)); if (!paint && c.model.states) setStates(c.model, c.model.states, colours); c.draw(); } }, [paint, meshes]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { const c = s.current; if (c && (dim || c.model.dim)) { setDim(c.model, dim || null); c.draw(); } }, [dim, meshes]);
  React.useEffect(() => { if (s.current) { s.current.locked = locked || new Set(); s.current.tooltip = !!(settings && settings.tooltip); if (!s.current.tooltip) setTip(null); } }, [locked, settings, meshes]);
  React.useEffect(() => { const c = s.current; if (c && settings) { c.model.highlight.color.set(settings.selection); c.draw(); } }, [settings, meshes]);
  React.useImperativeHandle(ref, () => ({ view: (name) => s.current && s.current.go(name), zoomTo: (ids) => s.current && ids.length && s.current.go('Fit', ids) }), []);

  return (
    <div ref={wrap} className={'bim-3d bg-' + ((settings && settings.background) || 'Gradient').toLowerCase()} data-testid="bim-3d" data-view={view} data-render={render} data-opacity={opacity} data-tris={tris} data-mode={mode}
      data-4d={states ? [...states.values()].sort().join() : ''} data-proj={projection} data-rotate={rotateType} data-dim={dim ? dim.size : ''} data-paint={paint ? paint.colours.size + (paint.only ? ' only' : '') : ''}>
      <canvas ref={cv} tabIndex={0} role="img" aria-label={label} aria-describedby="bim-3d-keys" data-testid="bim-canvas" />
      <span id="bim-3d-keys" hidden>{tr('ws.bim.keys')}</span>
      {rect ? <div className={'bim-rect' + (rect.touching ? ' touch' : '')} data-testid="bim-rect" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} /> : null}
      {tip ? <div className="bim-tip" role="tooltip" style={{ left: tip.x + 12, top: tip.y + 12 }} data-testid="bim-tip">{labelOf ? labelOf(tip.id) : '#' + tip.id}</div> : null}
    </div>
  );
});
export default Bim3dView;
