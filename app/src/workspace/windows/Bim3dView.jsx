// F187 3D view (IFC / BIM 3D step 3a, boards BM01 / BM16): three.js WebGL render of the opened model (src/bim/scene3d.js).
// Renders on demand (no animation loop): orbit, pan, zoom at the cursor (OrbitControls), a click picks an element, keys: arrows pan,
// Home = Isometric, F = Fit. The parent drives it through a ref: view(name). Test hooks: data-view, data-render, data-opacity, data-tris, data-4d (the element states shown).
import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { tr } from '../../i18n/index.js';
import { buildModel, boundsOf, boundsOfIds, viewPose, setRenderMode, setOpacity, select, setHidden, setStates, elementAt, disposeModel } from '../../bim/scene3d.js';

const BUTTONS = {
  nav: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  rotate: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  pan: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
  zoom: { LEFT: THREE.MOUSE.DOLLY, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  select: { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, // left drag stays free for window select (BIM-151)
};

const Bim3dView = React.forwardRef(function Bim3dView({ meshes, label, mode, render, opacity, selected, hidden, locked, settings, labelOf, onPick, onError, states, colours }, ref) {
  const wrap = React.useRef(null), cv = React.useRef(null), s = React.useRef(null);
  const [view, setView] = React.useState('Isometric'), [tris, setTris] = React.useState(0), [tip, setTip] = React.useState(null);

  React.useEffect(() => {
    const el = cv.current, box = wrap.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true }); }
    catch (e) { onError(e); return undefined; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1e5);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 2, 1.5); scene.add(sun);
    const accent = getComputedStyle(box).getPropertyValue('--accent').trim() || '#0A7473';
    const model = buildModel(meshes, { highlight: accent });
    scene.add(model.group);
    const controls = new OrbitControls(camera, el);
    controls.zoomToCursor = true;
    controls.listenToKeyEvents(el);
    const draw = () => { renderer.render(scene, camera); setTris(renderer.info.render.triangles); };
    const go = (name, ids) => {
      const pose = viewPose(ids ? boundsOfIds(model, ids) : boundsOf(model), name, camera, controls.target);
      if (!pose) return;
      camera.position.copy(pose.position); camera.near = pose.near; camera.far = pose.far; camera.updateProjectionMatrix();
      controls.target.copy(pose.target); controls.update(); setView(ids ? 'Zoom To' : name); draw();
    };
    const size = () => {
      const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
    };
    const ro = new ResizeObserver(size); ro.observe(box);
    controls.addEventListener('change', draw);
    controls.addEventListener('start', () => setView(''));
    let down = null, hoverReq = 0;
    const rayAt = (e) => {
      const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      return [ray, e.clientX - r.left, e.clientY - r.top];
    };
    const pd = (e) => { down = [e.clientX, e.clientY]; setTip(null); };
    // hover tooltip (General Settings): one ray per animation frame, never while a button is held
    const pm = (e) => {
      if (!s.current.tooltip || e.buttons) return;
      cancelAnimationFrame(hoverReq);
      hoverReq = requestAnimationFrame(() => { const [ray, x, y] = rayAt(e), id = elementAt(model, ray); setTip(id == null ? null : { id, x, y }); });
    };
    const pl = () => { cancelAnimationFrame(hoverReq); setTip(null); };
    const pu = (e) => {
      if (!down || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      s.current.pick(elementAt(model, rayAt(e)[0], s.current.locked));
    };
    const key = (e) => { if (e.key === 'Home') { e.preventDefault(); go('Isometric'); } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); go('Fit'); } };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); el.addEventListener('keydown', key); el.addEventListener('pointermove', pm); el.addEventListener('pointerleave', pl);
    s.current = { model, controls, draw, go, pick: () => {}, locked: new Set(), tooltip: false };
    size(); go('Isometric');
    return () => {
      ro.disconnect(); controls.dispose();
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); el.removeEventListener('keydown', key); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerleave', pl); cancelAnimationFrame(hoverReq);
      disposeModel(model); renderer.dispose(); s.current = null;
    };
  }, [meshes]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { if (s.current) s.current.pick = onPick; }, [onPick, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.controls.mouseButtons = BUTTONS[mode] || BUTTONS.nav; } }, [mode, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setRenderMode(c.model, render); c.draw(); } }, [render, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setOpacity(c.model, opacity); c.draw(); } }, [opacity, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { select(c.model, selected); c.draw(); } }, [selected, meshes]);
  React.useEffect(() => { const c = s.current; if (c && hidden) { setHidden(c.model, hidden); c.draw(); } }, [hidden, meshes]);
  React.useEffect(() => { const c = s.current; if (c && (states || c.model.states)) { setStates(c.model, states || null, colours); c.draw(); } }, [states, colours, meshes]);
  React.useEffect(() => { if (s.current) { s.current.locked = locked || new Set(); s.current.tooltip = !!(settings && settings.tooltip); if (!s.current.tooltip) setTip(null); } }, [locked, settings, meshes]);
  React.useEffect(() => { const c = s.current; if (c && settings) { c.model.highlight.color.set(settings.selection); c.draw(); } }, [settings, meshes]);
  React.useImperativeHandle(ref, () => ({ view: (name) => s.current && s.current.go(name), zoomTo: (ids) => s.current && ids.length && s.current.go('Fit', ids) }), []);

  return (
    <div ref={wrap} className={'bim-3d bg-' + ((settings && settings.background) || 'Gradient').toLowerCase()} data-testid="bim-3d" data-view={view} data-render={render} data-opacity={opacity} data-tris={tris} data-mode={mode} data-4d={states ? [...states.values()].sort().join() : ''}>
      <canvas ref={cv} tabIndex={0} role="img" aria-label={label} aria-describedby="bim-3d-keys" data-testid="bim-canvas" />
      <span id="bim-3d-keys" hidden>{tr('ws.bim.keys')}</span>
      {tip ? <div className="bim-tip" role="tooltip" style={{ left: tip.x + 12, top: tip.y + 12 }} data-testid="bim-tip">{labelOf ? labelOf(tip.id) : '#' + tip.id}</div> : null}
    </div>
  );
});
export default Bim3dView;
