// F187 3D view (IFC / BIM 3D step 3a, boards BM01 / BM16): three.js WebGL render of the opened model (src/bim/scene3d.js).
// Renders on demand (no animation loop): orbit, pan, zoom at the cursor (OrbitControls), a click picks an element, keys: arrows pan,
// Home = Isometric, F = Fit. Selection Mode: a left drag draws a window (left to right: elements inside, right to left: elements it
// touches, BIM-151). projection 'Perspective' | 'Ortho' (BIM-114); rotateType moves the orbit centre before a rotate (ours: the
// reference names the tool, not its choices). The parent drives it through a ref: view(name), zoomTo(ids).
// Sections and measure (B2, BM04): section = { box, planes } clips the view (bim/section.js); the box shows six face handles to drag;
// tool 'plane' cuts along a clicked face, tool 'measure' measures between two clicks (snapping to face corners; Escape ends).
// View tools (B2, BM16): fov (Field of View, degrees), grid { on, step } (a ground grid under the model), aspect ('Free' | '16:9' | '4:3' |
// '1:1': the view is letterboxed), own (Element Colors, Map id -> colour); ref.shot({ type, scale, bg }) -> a data URL of the view.
// Camera (B2): onCamera({ pos, target }) after every move (one per frame), ref.cam() / ref.setCam(pos, target) / ref.plan(ids) (element
// footprints on the ground, for the Level Map, BIM-166). Walk Mode (BIM-005, mode 'walk'): W A S D or the arrows walk, Q / E go down / up,
// Shift is faster, a drag looks around.
// Test hooks: data-cam (camera x,z), data-fov, data-grid, data-aspect, data-own (coloured elements), data-tex (textured elements), data-view, data-clip (clip planes), data-measure (last distance in metres), data-render, data-opacity, data-tris, data-4d (the element states shown), data-paint (coloured elements), data-proj, data-rotate.
import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { tr } from '../../i18n/index.js';
import { buildModel, boundsOf, boundsOfIds, viewPose, setRenderMode, setOpacity, select, setHidden, setStates, setColours, setOwnColours, setDim, elementsInRect, disposeModel } from '../../bim/scene3d.js';
import { clipPlanes, boxOf, faceCentre, faceAxis, withFace, FACES, planeFromHit, hitAt, snap } from '../../bim/section.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const BUTTONS = {
  nav: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  rotate: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  pan: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
  zoom: { LEFT: THREE.MOUSE.DOLLY, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
  select: { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, // left drag stays free for window select (BIM-151)
  walk: { LEFT: null, MIDDLE: null, RIGHT: null }, // Walk Mode moves the camera itself
};
export const ROTATE_TYPES = ['Around Target', 'Around Model Centre', 'Around Selection'];

const Bim3dView = (React as any).forwardRef(function Bim3dView(props: any, ref: any) {
  const { meshes, label, mode, render, opacity, selected, hidden, locked, settings, labelOf, onPick, onWindow, onContext, onError, states, colours, paint, dim, projection = 'Perspective', rotateType = ROTATE_TYPES[0], section = null, tool = '', onSection, onMeasure, fmtLen = (d: any) => d.toFixed(2) + ' m', fov = 45, grid = null, aspect = 'Free', own = null, tex = null, onCamera } = props;
  const wrap = React.useRef<any>(null), cv = React.useRef<any>(null), s = React.useRef<any>(null);
  const [view, setView] = React.useState('Isometric'), [tris, setTris] = React.useState(0), [tip, setTip] = React.useState<any>(null), [rect, setRect] = React.useState<any>(null), [mlab, setMlab] = React.useState<any>(null), [mlen, setMlen] = React.useState(''), [camAt, setCamAt] = React.useState('');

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
    // a second scene over the clipped model: the section box handles and the measure line are never cut
    const over = new THREE.Scene(), handles = new THREE.Group(), mline = new THREE.Group();
    over.add(handles, mline);
    let measure = { a: null, b: null };
    const toScreen = (v: any) => { const q = v.clone().project(camera), rr = el.getBoundingClientRect(); return [(q.x + 1) / 2 * rr.width, (1 - q.y) / 2 * rr.height]; };
    const draw = () => {
      renderer.clippingPlanes = s.current ? s.current.planes : [];
      renderer.render(scene, camera); setTris(renderer.info.render.triangles);
      renderer.clippingPlanes = []; renderer.autoClear = false; renderer.clearDepth(); renderer.render(over, camera); renderer.autoClear = true;
      if (measure.a && measure.b) { const m = toScreen((measure.a as any).clone().add(measure.b).multiplyScalar(0.5)); setMlab({ x: m[0], y: m[1] }); } else setMlab(null);
    };
    const handleMat = new THREE.MeshBasicMaterial({ color: accent, depthTest: false }), dotMat = new THREE.MeshBasicMaterial({ color: '#DC2626', depthTest: false }), lineMat = new THREE.LineBasicMaterial({ color: '#DC2626', depthTest: false });
    const setHandles = (box: any) => {
      for (const k of [...handles.children]) { handles.remove(k); k.geometry.dispose(); }
      if (!box) return;
      const size = Math.max(...box.max.map((v: any, i?: any) => v - box.min[i])) * 0.02 || 0.05;
      for (const f of FACES) { const h = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), handleMat); h.position.set(...faceCentre(box, f)); h.userData.face = f; h.renderOrder = 2; handles.add(h); }
    };
    const setLine = () => {
      for (const k of [...mline.children]) { mline.remove(k); k.geometry.dispose(); }
      const pts = [measure.a, measure.b].filter(Boolean), b = boundsOf(model), r0 = b.isEmpty() ? 0.05 : b.getSize(new THREE.Vector3()).length() * 0.004;
      for (const q of pts) { const d = new THREE.Mesh(new THREE.SphereGeometry(r0, 10, 6), dotMat); d.position.copy(q); d.renderOrder = 3; mline.add(d); }
      if (pts.length === 2) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat); l.renderOrder = 3; mline.add(l); }
    };
    // the ortho frustum shows what the perspective camera shows at the target's distance
    const fitOrtho = () => {
      const d = persp.position.distanceTo(controls.target), h = d * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2)), w = h * persp.aspect;
      Object.assign(ortho, { left: -w, right: w, top: h, bottom: -h, near: -persp.far, far: persp.far, zoom: 1 });
      ortho.position.copy(persp.position); ortho.quaternion.copy(persp.quaternion); ortho.updateProjectionMatrix();
    };
    const go = (name: any, ids?: any) => {
      const pose = viewPose(ids ? boundsOfIds(model, ids) : boundsOf(model), name, persp, controls.target);
      if (!pose) return;
      persp.position.copy(pose.position); persp.near = pose.near; persp.far = pose.far; persp.updateProjectionMatrix();
      controls.target.copy(pose.target); persp.lookAt(pose.target);
      if (camera === ortho) fitOrtho();
      controls.update(); setView(ids ? 'Zoom To' : name); draw();
    };
    const project = (kind: any) => {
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
      let w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
      const ar = ({ '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1 } as any)[s.current ? s.current.aspect : 'Free'];
      if (ar) { if (w / h > ar) w = Math.round(h * ar); else h = Math.round(w / ar); }
      Object.assign(el.style, ar ? { width: w + 'px', height: h + 'px', left: (box.clientWidth - w) / 2 + 'px', top: (box.clientHeight - h) / 2 + 'px' } : { width: '', height: '', left: '', top: '' });
      renderer.setSize(w, h, false); persp.aspect = w / h; persp.updateProjectionMatrix();
      if (camera === ortho) { const hh = (ortho.top - ortho.bottom) / 2; ortho.left = -hh * persp.aspect; ortho.right = hh * persp.aspect; ortho.updateProjectionMatrix(); }
      draw();
    };
    const ro = new ResizeObserver(size); ro.observe(box);
    controls.addEventListener('change', draw);
    let camReq = 0;
    const camOut = () => { cancelAnimationFrame(camReq); camReq = requestAnimationFrame(() => { const c = s.current; if (!c) return; const v = { pos: camera.position.toArray(), target: controls.target.toArray() }; setCamAt(v.pos[0].toFixed(2) + ',' + v.pos[2].toFixed(2)); c.onCamera(v); }); };
    controls.addEventListener('change', camOut);
    const setCam = (pos: any, target?: any) => { const d = new THREE.Vector3(...target).sub(new THREE.Vector3(...pos)); camera.position.set(...pos); controls.target.set(...target); if (d.lengthSq() > 0) camera.lookAt(controls.target); if (camera === ortho) persp.position.copy(camera.position); controls.update(); draw(); camOut(); };
    // Walk Mode: a step is 1 % of the model size (Shift: 4 times), the target moves with the camera
    const walkStep = () => { const b = boundsOf(model); return b.isEmpty() ? 0.5 : Math.max(0.05, b.getSize(new THREE.Vector3()).length() * 0.01); };
    const walk = (fwd: any, side?: any, up?: any, fast?: any) => {
      const dir = controls.target.clone().sub(camera.position); dir.y = 0;
      if (dir.lengthSq() < 1e-9) dir.set(0, 0, -1);
      dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)), k = walkStep() * (fast ? 4 : 1);
      const mv = dir.multiplyScalar(fwd * k).add(right.multiplyScalar(side * k)).add(new THREE.Vector3(0, up * k, 0));
      setCam(camera.position.clone().add(mv).toArray(), controls.target.clone().add(mv).toArray());
    };
    const look = (dx: any, dy?: any) => { // yaw and pitch around the camera
      const off = controls.target.clone().sub(camera.position), sph = new THREE.Spherical().setFromVector3(off);
      sph.theta -= dx * 0.005; sph.phi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.phi + dy * 0.005));
      setCam(camera.position.toArray(), camera.position.clone().add(new THREE.Vector3().setFromSpherical(sph)).toArray());
    };
    // the ground footprint of each element (x / z box), for the Level Map
    const plan = (ids: any) => { const want = ids ? new Set(ids) : null, by = new Map(); for (const m of model.group.children) { const id = m.userData.id; if (want && !want.has(id)) continue; const b = by.get(id) || new THREE.Box3(); b.expandByObject(m); by.set(id, b); } return [...by].map(([id, b]: any) => ({ id, x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z, y0: b.min.y, y1: b.max.y })); };
    controls.addEventListener('start', () => setView(''));
    let down: any = null, win: any = null, hoverReq = 0, drag: any = null, walkLook: any = null;
    const ndc = (x: any, y?: any) => { const r = el.getBoundingClientRect(); return [((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1]; };
    const rayAt = (e: any) => {
      const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(...ndc(e.clientX, e.clientY)), camera);
      return [ray, e.clientX - r.left, e.clientY - r.top];
    };
    const pd = (e: any) => {
      down = [e.clientX, e.clientY]; setTip(null);
      if (s.current.mode === 'walk' && e.button === 0) { walkLook = [e.clientX, e.clientY]; el.setPointerCapture && el.setPointerCapture(e.pointerId); return; }
      // a section box handle: drag along its axis, the cut follows the pointer
      if (e.button === 0 && handles.children.length) {
        const hh = rayAt(e)[0].intersectObjects(handles.children, false)[0];
        if (hh) {
          const f = hh.object.userData.face, box = s.current.section.box, c = new THREE.Vector3(...faceCentre(box, f)), ax = new THREE.Vector3(...faceAxis(f));
          const a = toScreen(c), b = toScreen(c.clone().add(ax)), sv = [b[0] - a[0], b[1] - a[1]], len2 = sv[0] * sv[0] + sv[1] * sv[1];
          if (len2 > 1e-6) { drag = { f, box, x: e.clientX, y: e.clientY, sv, len2, start: c.getComponent(faceAxis(f).indexOf(1)) }; controls.enabled = false; el.setPointerCapture && el.setPointerCapture(e.pointerId); return; }
        }
      }
      if (s.current.mode === 'select' && e.button === 0) { win = [e.clientX, e.clientY]; el.setPointerCapture && el.setPointerCapture(e.pointerId); return; }
      // Set Rotate Type: the orbit centre moves to the model or the selection before a rotate (the view re-centres on it)
      const rt = s.current.rotateType, sel = s.current.selected || [];
      if (e.button === 0 && (s.current.mode === 'nav' || s.current.mode === 'rotate') && rt !== ROTATE_TYPES[0]) {
        const b = rt === 'Around Selection' && sel.length ? boundsOfIds(model, sel) : rt === 'Around Model Centre' ? boundsOf(model) : null;
        if (b && !b.isEmpty()) { b.getCenter(controls.target); controls.update(); draw(); }
      }
    };
    // hover tooltip (General Settings): one ray per animation frame, never while a button is held
    const pm = (e: any) => {
      if (walkLook && e.buttons & 1) { look(e.clientX - walkLook[0], e.clientY - walkLook[1]); walkLook = [e.clientX, e.clientY]; return; }
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y, t = (dx * drag.sv[0] + dy * drag.sv[1]) / drag.len2; s.current.onSection({ ...s.current.section, box: withFace(drag.box, drag.f, drag.start + t) }); return; }
      if (win && e.buttons & 1) { const r = el.getBoundingClientRect(); setRect({ x: Math.min(win[0], e.clientX) - r.left, y: Math.min(win[1], e.clientY) - r.top, w: Math.abs(e.clientX - win[0]), h: Math.abs(e.clientY - win[1]), touching: e.clientX < win[0] }); return; }
      if (!s.current.tooltip || e.buttons) return;
      cancelAnimationFrame(hoverReq);
      hoverReq = requestAnimationFrame(() => { const [ray, x, y] = rayAt(e), id = (hitAt(model, ray, null, s.current.planes) || {}).id ?? null; setTip(id == null ? null : { id, x, y }); });
    };
    const pl = () => { cancelAnimationFrame(hoverReq); setTip(null); };
    const pu = (e: any) => {
      if (walkLook) { const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4; walkLook = null; if (moved) return; }
      if (drag) { drag = null; controls.enabled = true; return; }
      if (win && e.button === 0) {
        const start = win; win = null; setRect(null);
        if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) {
          const [ax, ay] = ndc(start[0], start[1]), [bx, by] = ndc(e.clientX, e.clientY), lk = s.current.locked;
          s.current.onWindow(elementsInRect(model, camera, { x0: ax, y0: ay, x1: bx, y1: by }, e.clientX < start[0]).filter((id: any) => !lk.has(id)));
          return;
        }
      }
      if (!down || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const tl = s.current.tool, hit = hitAt(model, rayAt(e)[0], tl ? null : s.current.locked, s.current.planes);
      if (tl === 'plane') { if (hit) s.current.onSection({ ...(s.current.section || { box: null }), planes: [...((s.current.section && s.current.section.planes) || []), planeFromHit(hit.point, hit.normal)] }); return; }
      if (tl === 'measure') {
        if (!hit) return;
        const q = snap(hit, toScreen).point;
        if (!measure.a || measure.b) measure = { a: q, b: null }; else measure = { ...measure, b: q };
        setLine(); draw();
        const d = measure.b ? (measure as any)!.a.distanceTo(measure.b) : null;
        setMlen(d == null ? '' : String(Math.round(d * 1e6) / 1e6)); s.current.onMeasure(d);
        return;
      }
      s.current.pick(hit ? hit.id : null);
    };
    // viewport right-click (BIM-153): only a click, not the end of a right-drag pan
    const cm = (e: any) => {
      e.preventDefault();
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const r = el.getBoundingClientRect();
      s.current.onContext({ id: (hitAt(model, rayAt(e)[0], s.current.locked, s.current.planes) || {}).id ?? null, x: e.clientX, y: e.clientY, left: e.clientX - r.left, top: e.clientY - r.top });
    };
    const key = (e: any) => {
      if (s.current.mode === 'walk') {
        const k = e.key.toLowerCase(), m = ({ w: [1, 0, 0], arrowup: [1, 0, 0], s: [-1, 0, 0], arrowdown: [-1, 0, 0], a: [0, -1, 0], arrowleft: [0, -1, 0], d: [0, 1, 0], arrowright: [0, 1, 0], q: [0, 0, -1], e: [0, 0, 1] } as any)[k];
        if (m) { e.preventDefault(); e.stopPropagation(); (walk as any)(...m, e.shiftKey); return; }
      }
      if (e.key === 'Escape' && (measure.a || s.current.tool === 'measure')) { measure = { a: null, b: null }; setLine(); draw(); setMlen(''); s.current.onMeasure(null, true); return; }
      if (e.key === 'Home') { e.preventDefault(); go('Isometric'); } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); go('Fit'); }
      else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = el.getBoundingClientRect(); s.current.onContext({ id: null, x: r.left + r.width / 2, y: r.top + r.height / 2, keyboard: true }); }
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); el.addEventListener('keydown', key); el.addEventListener('pointermove', pm); el.addEventListener('pointerleave', pl); el.addEventListener('contextmenu', cm);
    // ground grid (Grid Options): under the model, the size of its footprint, in metres
    let gridObj: any = null;
    const setGrid = (g: any) => {
      if (gridObj) { scene.remove(gridObj); gridObj.geometry.dispose(); gridObj.material.dispose(); gridObj = null; }
      const b = boundsOf(model);
      if (!g || !g.on || b.isEmpty()) return;
      const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), step = g.step > 0 ? g.step : 1;
      const n = Math.min(400, Math.ceil(Math.max(sz.x, sz.z) * 1.4 / step) || 1);
      gridObj = new THREE.GridHelper(n * step, n, 0x737373, 0xB0B0B0); gridObj.position.set(c.x, b.min.y - 1e-3, c.z); scene.add(gridObj);
    };
    // Screenshot (BIM-154): the view at scale times its size, over the chosen background (Current = the view's own)
    // the Level Map in the screenshot's bottom-right corner (BIM-154): every footprint from above, the camera dot and its look line
    const mapInset = (g: any, w?: any, h?: any, k?: any) => {
      const pr = plan(null); if (!pr.length) return;
      const e = pr.reduce((a: any, p?: any) => [Math.min(a[0], p.x0), Math.min(a[1], p.z0), Math.max(a[2], p.x1), Math.max(a[3], p.z1)], [Infinity, Infinity, -Infinity, -Infinity]);
      const sx = Math.max(e[2] - e[0], 1e-6), sz = Math.max(e[3] - e[1], 1e-6), side = Math.round(Math.min(w, h) * 0.28), pad = Math.round(8 * k), inner = Math.round(6 * k);
      const f = (side - 2 * inner) / Math.max(sx, sz), bw = Math.round(sx * f + 2 * inner), bh = Math.round(sz * f + 2 * inner), x0 = w - bw - pad, y0 = h - bh - pad;
      const X = (x: any) => x0 + inner + (x - e[0]) * f, Y = (z: any) => y0 + inner + (z - e[1]) * f, cl = (v: any, lo?: any, hi?: any) => Math.min(hi, Math.max(lo, v));
      g.save();
      g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(x0, y0, bw, bh);
      g.lineWidth = Math.max(1, k); g.strokeStyle = '#525252'; g.strokeRect(x0 + 0.5, y0 + 0.5, bw - 1, bh - 1);
      g.fillStyle = '#A3A3A3'; for (const p of pr) g.fillRect(X(p.x0), Y(p.z0), Math.max(1, (p.x1 - p.x0) * f), Math.max(1, (p.z1 - p.z0) * f));
      const c = camera.position, t = controls.target, cx = cl(X(c.x), x0 + 4 * k, x0 + bw - 4 * k), cy = cl(Y(c.z), y0 + 4 * k, y0 + bh - 4 * k);
      g.strokeStyle = '#2563EB'; g.lineWidth = 1.5 * k; g.setLineDash([3 * k, 2 * k]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cl(X(t.x), x0, x0 + bw), cl(Y(t.z), y0, y0 + bh)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#2563EB'; g.strokeStyle = '#FFFFFF'; g.beginPath(); g.arc(cx, cy, 4 * k, 0, 2 * Math.PI); g.fill(); g.stroke();
      g.restore();
    };
    const shot = ({ type = 'png', scale = 1, bg = 'Current', map = false }: any) => {
      const w0 = el.width, h0 = el.height, w = Math.round(w0 * scale), h = Math.round(h0 * scale);
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); if (camera === persp) persp.updateProjectionMatrix();
      draw();
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const g = out.getContext('2d'), cur = s.current.background, fill = bg === 'Current' ? cur : bg;
      if (fill === 'Gradient') { const gr = g!.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#FAFAFA'); gr.addColorStop(1, '#ECECEC'); g!.fillStyle = gr; }
      else g!.fillStyle = fill === 'Dark' ? '#1F2937' : fill === 'Transparent' && type !== 'jpeg' ? 'rgba(0,0,0,0)' : '#FFFFFF'; // a JPG has no transparency
      g!.fillRect(0, 0, w, h);
      g!.drawImage(el, 0, 0);
      if (map) mapInset(g, w, h, scale);
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); size();
      return out.toDataURL(type === 'jpeg' ? 'image/jpeg' : 'image/png', 0.92);
    };
    s.current = { model, controls, draw, go, project, setCam, plan, onCamera: () => {}, setHandles, setGrid, shot, size, persp, aspect: 'Free', background: 'Gradient', clearMeasure: () => { measure = { a: null, b: null }; setLine(); setMlen(''); }, pick: () => {}, onWindow: () => {}, onContext: () => {}, onSection: () => {}, onMeasure: () => {}, locked: new Set(), tooltip: false, mode: 'nav', rotateType: ROTATE_TYPES[0], selected: [], planes: [], section: null, tool: '' };
    size(); go('Isometric');
    return () => {
      ro.disconnect(); controls.dispose();
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); el.removeEventListener('keydown', key); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerleave', pl); el.removeEventListener('contextmenu', cm); cancelAnimationFrame(hoverReq);
      cancelAnimationFrame(camReq); setGrid(null); setHandles(null); measure = { a: null, b: null }; setLine(); [handleMat, dotMat, lineMat].forEach((m: any) => m.dispose());
      disposeModel(model); renderer.dispose(); s.current = null;
    };
  }, [meshes]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { if (s.current) Object.assign(s.current, { pick: onPick, onWindow: onWindow || (() => {}), onContext: onContext || (() => {}), onSection: onSection || (() => {}), onMeasure: onMeasure || (() => {}) }); }, [onPick, onWindow, onContext, onSection, onMeasure, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.section = section; c.planes = clipPlanes(section); c.setHandles(section && section.box); c.draw(); } }, [section, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.tool = tool; if (tool !== 'measure') { c.clearMeasure(); c.draw(); } } }, [tool, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.mode = mode; c.controls.mouseButtons = (BUTTONS as any)[mode] || BUTTONS.nav; c.controls.enabled = mode !== 'walk'; } }, [mode, meshes]);
  React.useEffect(() => { if (s.current) s.current.onCamera = onCamera || (() => {}); }, [onCamera, meshes]);
  React.useEffect(() => { if (s.current) s.current.rotateType = rotateType; }, [rotateType, meshes]);
  React.useEffect(() => { const c = s.current; if (c) c.project(projection); }, [projection, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setRenderMode(c.model, render); c.draw(); } }, [render, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { setOpacity(c.model, opacity); c.draw(); } }, [opacity, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.selected = selected; select(c.model, selected); c.draw(); } }, [selected, meshes]);
  React.useEffect(() => { const c = s.current; if (c && hidden) { setHidden(c.model, hidden); c.draw(); } }, [hidden, meshes]);
  React.useEffect(() => { const c = s.current; if (c && (states || c.model.states)) { setStates(c.model, states || null, colours); c.draw(); } }, [states, colours, meshes]);
  // colour-coded views (BIM-141): after the 4D effect, which they replace (the window never passes both)
  React.useEffect(() => { const c = s.current; if (c && (paint || c.model.colours)) { setColours(c.model, paint ? paint.colours : null, !!(paint && paint.only)); if (!paint && c.model.states) setStates(c.model, c.model.states, colours); c.draw(); } }, [paint, meshes]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { const c = s.current; if (c && (own || tex || c.model.own || c.model.tex)) { setOwnColours(c.model, own || null, tex || null); c.draw(); } }, [own, tex, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.persp.fov = Math.min(120, Math.max(10, Number(fov) || 45)); c.persp.updateProjectionMatrix(); c.draw(); } }, [fov, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.setGrid(grid); c.draw(); } }, [grid, meshes]);
  React.useEffect(() => { const c = s.current; if (c) { c.aspect = aspect; c.size(); } }, [aspect, meshes]);
  React.useEffect(() => { if (s.current) s.current.background = (settings && settings.background) || 'Gradient'; }, [settings, meshes]);
  React.useEffect(() => { const c = s.current; if (c && (dim || c.model.dim)) { setDim(c.model, dim || null); c.draw(); } }, [dim, meshes]);
  React.useEffect(() => { if (s.current) { s.current.locked = locked || new Set(); s.current.tooltip = !!(settings && settings.tooltip); if (!s.current.tooltip) setTip(null); } }, [locked, settings, meshes]);
  React.useEffect(() => { const c = s.current; if (c && settings) { c.model.highlight.color.set(settings.selection); c.draw(); } }, [settings, meshes]);
  (React as any).useImperativeHandle(ref, () => ({ view: (name: any) => s.current && s.current.go(name), zoomTo: (ids: any) => s.current && ids.length && s.current.go('Fit', ids), cam: () => (s.current ? { pos: s.current.controls.object.position.toArray(), target: s.current.controls.target.toArray() } : null), setCam: (pos: any, target?: any) => s.current && s.current.setCam(pos, target), plan: (ids: any) => (s.current ? s.current.plan(ids) : []), shot: (o: any) => (s.current ? s.current.shot(o || {}) : null), box: (ids: any) => (s.current ? boxOf(ids && ids.length ? boundsOfIds(s.current.model, ids) : boundsOf(s.current.model)) : null) }), []);

  return (
    <div ref={wrap} className={'bim-3d bg-' + ((settings && settings.background) || 'Gradient').toLowerCase()} data-testid="bim-3d" data-view={view} data-render={render} data-opacity={opacity} data-tris={tris} data-mode={mode}
      data-4d={states ? [...states.values()].sort().join() : ''} data-proj={projection} data-rotate={rotateType} data-dim={dim ? dim.size : ''} data-paint={paint ? paint.colours.size + (paint.only ? ' only' : '') : ''} data-clip={clipPlanes(section).length} data-tool={tool} data-measure={mlen} data-fov={fov} data-grid={grid && grid.on ? grid.step : ''} data-aspect={aspect} data-own={own ? own.size : ''} data-tex={tex ? tex.size : ''} data-cam={camAt}>
      <canvas ref={cv} className="solv-keep-colours" tabIndex={0} role="img" aria-label={label} aria-describedby="bim-3d-keys" data-testid="bim-canvas" />
      <span id="bim-3d-keys" hidden>{tr('ws.bim.keys')}</span>
      {rect ? <div className={'bim-rect' + (rect.touching ? ' touch' : '')} data-testid="bim-rect" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} /> : null}
      {mlab && mlen ? <div className="bim-mlab" data-testid="bim-mlab" style={{ left: mlab.x, top: mlab.y }}>{fmtLen(Number(mlen))}</div> : null}
      {tip ? <div className="bim-tip" role="tooltip" style={{ left: tip.x + 12, top: tip.y + 12 }} data-testid="bim-tip">{labelOf ? labelOf(tip.id) : '#' + tip.id}</div> : null}
    </div>
  );
});
export default Bim3dView;
