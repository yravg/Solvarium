// IFC / BIM 3D step 3a (docs/roadmap/ifc-bim-3d.md; boards BM01, BM16): the three.js scene of an opened model, without the renderer, so
// test:bim-scene runs it in Node. Input is engine.js meshes(): [{ id, parts: [{ positions, normals, indices, matrix, color }] }].
//   buildModel(meshes, { highlight })  -> model { group, count, highlight }: one mesh per part, userData.id = the element's express id
//   boundsOf(model) / viewPose(bounds, view, camera, target?) -> { position, target, near, far } that frames the model, or null when empty
//   setRenderMode(model, mode) / setOpacity(model, pct) / select(model, ids) / elementAt(model, raycaster) / disposeModel(model)
//   setStates(model, states, colours): the 4D colours of step 6 under the selection
//   setColours(model, colours, only): the colour-coded views (Custom Breakdowns), the same layer as the 4D states
//   setOwnColours(model, colours, textures): Element Colors and the Texture Editor, the element's own look under every other layer
import * as THREE from 'three';
import { texturePixels, boxUVs, TEX_PX } from './textures.js';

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
const baseOf = (mesh) => mesh.userData.dimmed || mesh.userData.base || mesh.userData.mat;
const showOf = (mesh) => !mesh.userData.userHidden && !mesh.userData.stateHidden && !mesh.userData.colourHidden;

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
const stateMat = (model, k, color, alpha) => {
  const mats = model.stateMats || (model.stateMats = {});
  const m = mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
  m.color.set(color); m.userData.alpha = alpha; m.wireframe = model.mode === 'Wireframe';
  m.opacity = alpha * (model.opacity || 100) / 100; m.transparent = m.opacity < 1; m.depthWrite = !m.transparent; m.needsUpdate = true;
  return m;
};
const HEX = /^#[0-9a-f]{6}$/i;
const repaint = (model) => { for (const mesh of model.group.children) if (!(model.selected && model.selected.has(mesh.userData.id))) mesh.material = baseOf(mesh); };

export function setStates(model, states, c = {}) {
  const ghost = stateMat(model, 'ghost', '#9CA3AF', 0.15);
  const prog = states ? stateMat(model, 'progress', HEX.test(c.progress) ? c.progress : '#F59E0B', 1) : null;
  const done = states && HEX.test(c.done) ? stateMat(model, 'done', c.done, 1) : null;
  for (const mesh of model.group.children) {
    const st = states ? states.get(mesh.userData.id) || 'unlinked' : null, how = st === 'notstarted' ? c.future : st === 'unlinked' ? c.unlinked : 'Shown';
    mesh.userData.base = !st ? null : st === 'progress' ? prog : st === 'done' ? done : how === 'Shown' ? null : ghost;
    mesh.userData.stateHidden = !!st && how === 'Hidden';
    mesh.visible = showOf(mesh);
  }
  repaint(model);
  model.states = states;
}

/** Colour-coded views (BIM-141): colours = Map elementId -> '#rrggbb' (a Custom Breakdown), or null to end them; only = hide the
*  elements without a colour (Show Only Colored Elements). Same layer as the 4D states: under Isolate With Dim and the selection. */
export function setColours(model, colours, only = false) {
  for (const mesh of model.group.children) {
    const c = colours ? colours.get(mesh.userData.id) : null;
    mesh.userData.base = c && HEX.test(c) ? stateMat(model, 'c' + c.toLowerCase(), c, 1) : null;
    mesh.userData.colourHidden = !!colours && only && !c;
    mesh.visible = showOf(mesh);
  }
  repaint(model);
  model.colours = colours;
}

/** Element Colors and Texture Editor (BIM-171): colours = Map elementId -> '#rrggbb' replaces the IFC colour, textures = Map elementId ->
 *  { p: pattern, s: tile metres } lays a procedural texture over it (tinted by the own colour, else white). The element's own layer: under
 *  4D, the colour-coded views, the dim and the selection; null or a missing id returns to the source colour. */
export function setOwnColours(model, colours, textures = null) {
  for (const mesh of model.group.children) {
    if (!mesh.userData.src) mesh.userData.src = mesh.userData.mat;
    const id = mesh.userData.id, c = colours ? colours.get(id) : null, t = textures ? textures.get(id) : null, hex = c && HEX.test(c) ? c.toLowerCase() : '';
    if (t) {
      const g = mesh.geometry;
      if (g.userData.uvSize !== t.s) { g.setAttribute('uv', new THREE.BufferAttribute(boxUVs(g.attributes.position.array, g.attributes.normal.array, mesh.matrixWorld.elements, t.s), 2)); g.userData.uvSize = t.s; }
      mesh.userData.mat = texMat(model, t.p, hex || '#ffffff');
    } else mesh.userData.mat = hex ? stateMat(model, 'own' + hex, hex, 1) : mesh.userData.src;
  }
  repaint(model);
  model.own = colours; model.tex = textures;
}
// one material per pattern and tint, one DataTexture per pattern; kept with the state materials so opacity, wireframe and dispose reach them
const texMat = (model, p, hex) => {
  const k = 'tex' + p + hex, mats = model.stateMats || (model.stateMats = {});
  if (!mats[k]) {
    const maps = model.texMaps || (model.texMaps = {});
    if (!maps[p]) { const tx = new THREE.DataTexture(texturePixels(p), TEX_PX, TEX_PX, THREE.RGBAFormat); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true; maps[p] = tx; }
    mats[k] = stateMat(model, k, hex, 1); mats[k].map = maps[p]; mats[k].needsUpdate = true;
  }
  return mats[k];
};

/** Isolate With Dim (BIM-153): every element outside ids is drawn as a grey ghost; null ends it. Over the 4D colours, under the selection. */
export function setDim(model, ids) {
  const keep = ids ? new Set(ids) : null, ghost = keep ? stateMat(model, 'dim', '#9CA3AF', 0.12) : null;
  for (const mesh of model.group.children) mesh.userData.dimmed = keep && !keep.has(mesh.userData.id) ? ghost : null;
  repaint(model);
  model.dim = keep;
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
  for (const t of Object.values(model.texMaps || {})) t.dispose();
  if (model.edges) model.edges.dispose();
}

/** window select (BIM-151): elements whose screen box lies inside the window (touching = false, a left-to-right drag) or crosses it
 *  (touching = true, right to left). rect is in normalised device coordinates (-1..1, y up). Hidden elements are skipped. */
export function elementsInRect(model, camera, rect, touching) {
  const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1), y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
  const boxes = new Map(), b = new THREE.Box3(), v = new THREE.Vector3();
  for (const mesh of model.group.children) {
    if (!mesh.visible) continue;
    b.setFromObject(mesh);
    const e = boxes.get(mesh.userData.id) || { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, behind: false };
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
      if (v.z > 1) e.behind = true;
      e.x0 = Math.min(e.x0, v.x); e.x1 = Math.max(e.x1, v.x); e.y0 = Math.min(e.y0, v.y); e.y1 = Math.max(e.y1, v.y);
    }
    boxes.set(mesh.userData.id, e);
  }
  const out = [];
  for (const [id, e] of boxes) {
    const hit = touching ? e.x1 >= x0 && e.x0 <= x1 && e.y1 >= y0 && e.y0 <= y1 : !e.behind && e.x0 >= x0 && e.x1 <= x1 && e.y0 >= y0 && e.y1 <= y1;
    if (hit) out.push(id);
  }
  return out;
}

export const SEL_MODES = ['New', 'Add', 'Intersect', 'Subtract'];
/** the selection after a pick or a window, by Selection Modes */
export function combineSel(cur, ids, how) {
  const a = new Set(cur), b = new Set(ids);
  if (how === 'Add') return [...a, ...ids.filter(x => !a.has(x))];
  if (how === 'Intersect') return cur.filter(x => b.has(x));
  if (how === 'Subtract') return cur.filter(x => !b.has(x));
  return [...ids];
}
