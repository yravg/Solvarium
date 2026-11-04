// IFC / BIM 3D step 3a (docs/roadmap/ifc-bim-3d.md; boards BM01, BM16): the three.js scene of an opened model, without the renderer, so
// test:bim-scene runs it in Node. Input is engine.js meshes(): [{ id, parts: [{ positions, normals, indices, matrix, color }] }].
//   buildModel(meshes, { highlight })  -> model { group, count, highlight }: one mesh per part, userData.id = the element's express id
//   boundsOf(model) / viewPose(bounds, view, camera, target?) -> { position, target, near, far } that frames the model, or null when empty
//   setRenderMode(model, mode) / setOpacity(model, pct) / select(model, ids) / elementAt(model, raycaster) / disposeModel(model)
//   setStates(model, states, colours): the 4D colours of step 6 under the selection
import * as THREE from 'three';

export const VIEWS = ['Top', 'Bottom', 'Front', 'Back', 'Left', 'Right', 'Isometric'];
export const RENDER_MODES = ['Shaded', 'Wireframe', 'Shaded with edges'];
// y is up (engine.js); a hair of z on Top / Bottom keeps the orbit camera off its pole
const DIR = { Top: [0, 1, 1e-4], Bottom: [0, -1, 1e-4], Front: [0, 0, 1], Back: [0, 0, -1], Left: [-1, 0, 0], Right: [1, 0, 0], Isometric: [1, 1, 1] };

export function buildModel(meshes, { highlight = '#0f766e' } = {}) {
  const group = new THREE.Group(), mats = new Map();
  const matOf = (c) => {
    const k = [c.x, c.y, c.z, c.w].join();
    if (!mats.has(k)) {
      const m = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.x, c.y, c.z), side: THREE.DoubleSide });
      m.userData.alpha = c.w ?? 1;
      mats.set(k, m);
    }
    return mats.get(k);
  };
  for (const el of meshes) {
    for (const p of el.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3));
      g.setIndex(new THREE.BufferAttribute(p.indices, 1));
      const mesh = new THREE.Mesh(g, matOf(p.color || { x: 0.75, y: 0.75, z: 0.75, w: 1 }));
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(p.matrix);
      mesh.userData = { id: el.id, mat: mesh.material };
      group.add(mesh);
    }
  }
  group.updateMatrixWorld(true);
  const hl = new THREE.MeshLambertMaterial({ color: new THREE.Color(highlight), side: THREE.DoubleSide });
  hl.userData.alpha = 1;
  const model = { group, count: meshes.length, highlight: hl, materials: [...mats.values()], edges: null, opacity: 100 };
  setOpacity(model, 100);
  return model;
}

/** the box of the visible elements (all of them when every element is hidden), so Fit frames what the user sees */
export function boundsOf(model) {
  const b = new THREE.Box3();
  for (const mesh of model.group.children) if (mesh.visible) b.expandByObject(mesh);
  return b.isEmpty() ? new THREE.Box3().setFromObject(model.group) : b;
}

/** The camera pose for a predefined view, or 'Fit' (keeps the camera's direction to the target). */
export function viewPose(bounds, view, camera, target) {
  if (bounds.isEmpty()) return null;
  const center = bounds.getCenter(new THREE.Vector3()), r = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 1e-3);
  let dir = view === 'Fit' ? camera.position.clone().sub(target || center) : new THREE.Vector3(...DIR[view]);
  if (dir.lengthSq() < 1e-12) dir = new THREE.Vector3(...DIR.Isometric);
  dir.normalize();
  const v = THREE.MathUtils.degToRad(camera.fov), h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
  const d = (r / Math.sin(Math.min(v, h) / 2)) * 1.05;
  return { position: center.clone().addScaledVector(dir, d), target: center, near: Math.max(r * 1e-3, (d - r) * 0.5), far: (d + r) * 2 };
}

const allMats = (model) => [...model.materials, model.highlight, ...Object.values(model.stateMats || {})];
const baseOf = (mesh) => mesh.userData.base || mesh.userData.mat;
const showOf = (mesh) => !mesh.userData.userHidden && !mesh.userData.stateHidden;

export function setRenderMode(model, mode) {
  for (const m of allMats(model)) { m.wireframe = mode === 'Wireframe'; m.needsUpdate = true; }
  const edges = mode === 'Shaded with edges';
  if (edges && !model.edges) {
    model.edges = new THREE.LineBasicMaterial({ color: 0x222222 });
    for (const mesh of model.group.children) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), model.edges));
  }
  for (const mesh of model.group.children) for (const k of mesh.children) k.visible = edges;
  model.mode = mode;
}

export function setOpacity(model, pct) {
  const p = Math.min(100, Math.max(10, Number(pct) || 100)) / 100;
  for (const m of allMats(model)) {
    m.opacity = m.userData.alpha * p;
    m.transparent = m.opacity < 1;
    m.depthWrite = !m.transparent;
    m.needsUpdate = true;
  }
  model.opacity = Math.round(p * 100);
}

export function select(model, ids) {
  const on = new Set(ids);
  for (const mesh of model.group.children) mesh.material = on.has(mesh.userData.id) ? model.highlight : baseOf(mesh);
  model.selected = on;
}

export function setHidden(model, hidden) {
  for (const mesh of model.group.children) { mesh.userData.userHidden = hidden.has(mesh.userData.id); mesh.visible = showOf(mesh); }
}

/** 4D (BM06, BM07): states = Map elementId -> 'done' | 'progress' | 'notstarted' (an element not in it is not linked), or null to switch 4D off.
 *  c = { progress: '#rrggbb', done: '#rrggbb' or '' (the element keeps its colour), future / unlinked: 'Transparent' | 'Hidden' | 'Shown' }.
 *  The selection highlight and the user's hidden set stay on top; opacity and render mode apply to the state materials too. */
export function setStates(model, states, c = {}) {
  const mats = model.stateMats || (model.stateMats = {});
  const mat = (k, color, alpha) => {
    const m = mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
    m.color.set(color); m.userData.alpha = alpha; m.wireframe = model.mode === 'Wireframe';
    m.opacity = alpha * (model.opacity || 100) / 100; m.transparent = m.opacity < 1; m.depthWrite = !m.transparent; m.needsUpdate = true;
    return m;
  };
  const ghost = mat('ghost', '#9CA3AF', 0.15);
  const prog = states ? mat('progress', /^#[0-9a-f]{6}$/i.test(c.progress) ? c.progress : '#F59E0B', 1) : null;
  const done = states && /^#[0-9a-f]{6}$/i.test(c.done) ? mat('done', c.done, 1) : null;
  for (const mesh of model.group.children) {
    const st = states ? states.get(mesh.userData.id) || 'unlinked' : null, how = st === 'notstarted' ? c.future : st === 'unlinked' ? c.unlinked : 'Shown';
    mesh.userData.base = !st ? null : st === 'progress' ? prog : st === 'done' ? done : how === 'Shown' ? null : ghost;
    mesh.userData.stateHidden = !!st && how === 'Hidden';
    mesh.visible = showOf(mesh);
    if (!(model.selected && model.selected.has(mesh.userData.id))) mesh.material = baseOf(mesh);
  }
  model.states = states;
}

/** the nearest visible element on the ray, skipping `skip` (locked elements); three.js itself would also hit hidden meshes */
export function elementAt(model, raycaster, skip) {
  const hit = raycaster.intersectObjects(model.group.children, false).find(h => h.object.isMesh && h.object.visible && !(skip && skip.has(h.object.userData.id)));
  return hit ? hit.object.userData.id : null;
}

/** the box of some elements (Zoom To); empty when none of them has geometry */
export function boundsOfIds(model, ids) {
  const want = new Set(ids), b = new THREE.Box3();
  for (const mesh of model.group.children) if (want.has(mesh.userData.id)) b.expandByObject(mesh);
  return b;
}

export function disposeModel(model) {
  for (const mesh of [...model.group.children]) {
    for (const k of mesh.children) k.geometry.dispose();
    mesh.geometry.dispose();
    model.group.remove(mesh);
  }
  for (const m of allMats(model)) m.dispose();
  if (model.edges) model.edges.dispose();
}
