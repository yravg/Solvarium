// IFC / BIM 3D step 3a (docs/roadmap/ifc-bim-3d.md; boards BM01, BM16): the three.js scene of an opened model, without the renderer.
import * as THREE from 'three';
import { texturePixels, boxUVs, TEX_PX } from './textures.ts';
import type { TexturePattern } from './textures.ts';

export const VIEWS: string[] = ['Top', 'Bottom', 'Front', 'Back', 'Left', 'Right', 'Isometric'];
export type ViewPreset = 'Top' | 'Bottom' | 'Front' | 'Back' | 'Left' | 'Right' | 'Isometric';
export const RENDER_MODES: string[] = ['Shaded', 'Wireframe', 'Shaded with edges'];
export type RenderMode = 'Shaded' | 'Wireframe' | 'Shaded with edges';
export const SEL_MODES: string[] = ['New', 'Add', 'Intersect', 'Subtract'];
export type SelectionMode = 'New' | 'Add' | 'Intersect' | 'Subtract';

const DIR: Record<string, readonly [number, number, number]> = {
  Top: [0, 1, 1e-4], Bottom: [0, -1, 1e-4], Front: [0, 0, 1], Back: [0, 0, -1], Left: [-1, 0, 0], Right: [1, 0, 0], Isometric: [1, 1, 1],
};

export interface MeshColor {
  x: number;
  y: number;
  z: number;
  w?: number;
}

export interface MeshPart {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array | Uint16Array;
  matrix: ArrayLike<number>;
  color?: MeshColor;
}

export interface ElementMeshInput {
  id: number;
  parts: MeshPart[];
}

export interface SceneModel {
  group: any;
  count: number;
  highlight: any;
  materials: any[];
  edges: any;
  opacity: number;
  mode?: RenderMode | string;
  selected?: Set<number>;
  stateMats?: Record<string, any>;
  texMaps?: Record<string, any>;
  states?: Map<number, string> | null;
  colours?: Map<number, string> | null;
  own?: Map<number, string> | null;
  tex?: Map<number, { p: TexturePattern; s: number }> | null;
  dim?: Set<number> | null;
}

export interface ViewPose {
  position: any;
  target: any;
  near: number;
  far: number;
}

export interface FourDStyleConfig {
  progress?: string;
  done?: string;
  future?: string;
  unlinked?: string;
}

export interface NdcRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function buildModel(meshes: ElementMeshInput[], { highlight = '#0f766e' }: { highlight?: string } = {}): SceneModel {
  const group = new THREE.Group(), mats = new Map<string, any>();
  const matOf = (c: MeshColor): any => {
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
  const model: SceneModel = { group, count: meshes.length, highlight: hl, materials: [...mats.values()], edges: null, opacity: 100 };
  setOpacity(model, 100);
  return model;
}

export function boundsOf(model: SceneModel): any {
  const b = new THREE.Box3();
  for (const mesh of model.group.children) if (mesh.visible) b.expandByObject(mesh);
  return b.isEmpty() ? new THREE.Box3().setFromObject(model.group) : b;
}

export function viewPose(bounds: any, view: string, camera: any, target?: any): ViewPose | null {
  if (bounds.isEmpty()) return null;
  const center = bounds.getCenter(new THREE.Vector3()), r = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 1e-3);
  let dir = view === 'Fit' ? camera.position.clone().sub(target || center) : new THREE.Vector3(...(DIR[view] || DIR.Isometric));
  if (dir.lengthSq() < 1e-12) dir = new THREE.Vector3(...DIR.Isometric);
  dir.normalize();
  const v = THREE.MathUtils.degToRad(camera.fov), h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
  const d = (r / Math.sin(Math.min(v, h) / 2)) * 1.05;
  return { position: center.clone().addScaledVector(dir, d), target: center, near: Math.max(r * 1e-3, (d - r) * 0.5), far: (d + r) * 2 };
}

const allMats = (model: SceneModel): any[] => [...model.materials, model.highlight, ...Object.values(model.stateMats || {})];
const baseOf = (mesh: any): any => mesh.userData.dimmed || mesh.userData.overlay || mesh.userData.base || mesh.userData.mat;
const showOf = (mesh: any): boolean => !mesh.userData.userHidden && !mesh.userData.stateHidden && !mesh.userData.colourHidden;

export function setRenderMode(model: SceneModel, mode: RenderMode | string): void {
  for (const m of allMats(model)) { m.wireframe = mode === 'Wireframe'; m.needsUpdate = true; }
  const edges = mode === 'Shaded with edges';
  if (edges && !model.edges) {
    model.edges = new THREE.LineBasicMaterial({ color: 0x222222 });
    for (const mesh of model.group.children) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), model.edges));
  }
  for (const mesh of model.group.children) for (const k of mesh.children) k.visible = edges;
  model.mode = mode;
}

export function setOpacity(model: SceneModel, pct: number): void {
  const p = Math.min(100, Math.max(10, Number(pct) || 100)) / 100;
  for (const m of allMats(model)) {
    m.opacity = (m.userData.alpha as number) * p;
    m.transparent = m.opacity < 1;
    m.depthWrite = !m.transparent;
    m.needsUpdate = true;
  }
  model.opacity = Math.round(p * 100);
}

export function select(model: SceneModel, ids: Iterable<any>): void {
  const on = new Set(ids);
  for (const mesh of model.group.children) mesh.material = on.has(mesh.userData.id) ? model.highlight : baseOf(mesh);
  model.selected = on;
}

export function setHidden(model: SceneModel, hidden: Set<any>): void {
  for (const mesh of model.group.children) {
    mesh.userData.userHidden = hidden.has(mesh.userData.id);
    mesh.visible = showOf(mesh);
  }
}

const stateMat = (model: SceneModel, k: string, color: string, alpha: number): any => {
  const mats = model.stateMats || (model.stateMats = {});
  const m = mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
  m.color.set(color); m.userData.alpha = alpha; m.wireframe = model.mode === 'Wireframe';
  m.opacity = alpha * (model.opacity || 100) / 100; m.transparent = m.opacity < 1; m.depthWrite = !m.transparent; m.needsUpdate = true;
  return m;
};
const HEX = /^#[0-9a-f]{6}$/i;
const repaint = (model: SceneModel): void => {
  for (const mesh of model.group.children) {
    if (!(model.selected && model.selected.has(mesh.userData.id))) mesh.material = baseOf(mesh);
  }
};

function overlayOf(model: SceneModel, mesh: any, hex?: string | null) {
  if (!hex || !HEX.test(hex)) return null;
  const alpha = mesh.userData.base?.userData.alpha ?? 1;
  return stateMat(model, 'overlay' + hex.toLowerCase() + '/' + alpha, hex, alpha);
}

export function setStates(model: SceneModel, states: Map<any, string> | null, c: FourDStyleConfig = {}): void {
  const ghost = stateMat(model, 'ghost', '#9CA3AF', 0.15);
  const prog = states ? stateMat(model, 'progress', c.progress && HEX.test(c.progress) ? c.progress : '#F59E0B', 1) : null;
  const done = states && c.done && HEX.test(c.done) ? stateMat(model, 'done', c.done, 1) : null;
  for (const mesh of model.group.children) {
    const st = states ? states.get(mesh.userData.id) || 'unlinked' : null;
    const how = st === 'notstarted' ? c.future : st === 'unlinked' ? c.unlinked : 'Shown';
    mesh.userData.base = !st ? null : st === 'progress' ? prog : st === 'done' ? done : how === 'Shown' ? null : ghost;
    mesh.userData.overlay = overlayOf(model, mesh, model.colours?.get(mesh.userData.id));
    mesh.userData.stateHidden = !!st && how === 'Hidden';
    mesh.visible = showOf(mesh);
  }
  repaint(model);
  model.states = states;
}

export function setColours(model: SceneModel, colours: Map<any, string> | null, only = false): void {
  for (const mesh of model.group.children) {
    const c = colours ? colours.get(mesh.userData.id) : null;
    mesh.userData.overlay = overlayOf(model, mesh, c);
    mesh.userData.colourHidden = !!colours && only && !c;
    mesh.visible = showOf(mesh);
  }
  repaint(model);
  model.colours = colours;
}

export function setOwnColours(
  model: SceneModel,
  colours: Map<any, string> | null,
  textures: Map<any, { p: TexturePattern; s: number }> | null = null,
): void {
  for (const mesh of model.group.children) {
    if (!mesh.userData.src) mesh.userData.src = mesh.userData.mat;
    const id = mesh.userData.id as number;
    const c = colours ? colours.get(id) : null;
    const t = textures ? textures.get(id) : null;
    const hex = c && HEX.test(c) ? c.toLowerCase() : '';
    if (t) {
      const g = mesh.geometry;
      if (g.userData.uvSize !== t.s) {
        g.setAttribute('uv', new THREE.BufferAttribute(boxUVs(g.attributes.position.array, g.attributes.normal.array, mesh.matrixWorld.elements, t.s), 2));
        g.userData.uvSize = t.s;
      }
      mesh.userData.mat = texMat(model, t.p, hex || '#ffffff');
    } else mesh.userData.mat = hex ? stateMat(model, 'own' + hex, hex, 1) : mesh.userData.src;
  }
  repaint(model);
  model.own = colours; model.tex = textures;
}

const texMat = (model: SceneModel, p: TexturePattern, hex: string): any => {
  const k = 'tex' + p + hex, mats = model.stateMats || (model.stateMats = {});
  if (!mats[k]) {
    const maps = model.texMaps || (model.texMaps = {});
    if (!maps[p]) {
      const tx = new THREE.DataTexture(texturePixels(p), TEX_PX, TEX_PX, THREE.RGBAFormat);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true;
      maps[p] = tx;
    }
    mats[k] = stateMat(model, k, hex, 1); mats[k].map = maps[p]; mats[k].needsUpdate = true;
  }
  return mats[k];
};

export function setDim(model: SceneModel, ids: Iterable<any> | null): void {
  const keep = ids ? new Set(ids) : null, ghost = keep ? stateMat(model, 'dim', '#9CA3AF', 0.12) : null;
  for (const mesh of model.group.children) mesh.userData.dimmed = keep && !keep.has(mesh.userData.id) ? ghost : null;
  repaint(model);
  model.dim = keep;
}

export function elementAt(model: SceneModel, raycaster: any, skip?: Set<any> | null): number | null {
  const hit = raycaster.intersectObjects(model.group.children, false).find((h: any) => h.object.isMesh && h.object.visible && !(skip && skip.has(h.object.userData.id)));
  return hit ? (hit.object.userData.id as number) : null;
}

export function boundsOfIds(model: SceneModel, ids: Iterable<any>): any {
  const want = new Set(ids), b = new THREE.Box3();
  for (const mesh of model.group.children) if (want.has(mesh.userData.id)) b.expandByObject(mesh);
  return b;
}

export function disposeModel(model: SceneModel): void {
  for (const mesh of [...model.group.children]) {
    for (const k of mesh.children) k.geometry.dispose();
    mesh.geometry.dispose();
    model.group.remove(mesh);
  }
  for (const m of allMats(model)) m.dispose();
  for (const t of Object.values(model.texMaps || {})) t.dispose();
  if (model.edges) model.edges.dispose();
}

export function elementsInRect(model: SceneModel, camera: any, rect: NdcRect, touching: boolean): number[] {
  const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1), y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; behind: boolean }>(), b = new THREE.Box3(), v = new THREE.Vector3();
  for (const mesh of model.group.children) {
    if (!mesh.visible) continue;
    b.setFromObject(mesh);
    const id = mesh.userData.id as number;
    const e = boxes.get(id) || { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, behind: false };
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
      if (v.z > 1) e.behind = true;
      e.x0 = Math.min(e.x0, v.x); e.x1 = Math.max(e.x1, v.x); e.y0 = Math.min(e.y0, v.y); e.y1 = Math.max(e.y1, v.y);
    }
    boxes.set(id, e);
  }
  const out: number[] = [];
  for (const [id, e] of boxes) {
    const hit = touching ? e.x1 >= x0 && e.x0 <= x1 && e.y1 >= y0 && e.y0 <= y1 : !e.behind && e.x0 >= x0 && e.x1 <= x1 && e.y0 >= y0 && e.y1 <= y1;
    if (hit) out.push(id);
  }
  return out;
}

export function combineSel(cur: any[], ids: any[], how: SelectionMode | string): any[] {
  const a = new Set(cur), b = new Set(ids);
  if (how === 'Add') return [...a, ...ids.filter((x) => !a.has(x))];
  if (how === 'Intersect') return cur.filter((x) => b.has(x));
  if (how === 'Subtract') return cur.filter((x) => !b.has(x));
  return [...ids];
}
