// IFC / BIM 3D, B2 sections and measure (board BM04; matrix BIM-030 section box, BIM-031 section planes, BIM-032 measure).
import * as THREE from 'three';
import type { SceneModel } from './scene3d.ts';

export const FACES: string[] = ['Top', 'Bottom', 'Front', 'Back', 'Right', 'Left'];
export type SectionFace = 'Top' | 'Bottom' | 'Front' | 'Back' | 'Right' | 'Left';
const AXIS: Record<string, readonly [0 | 1 | 2, 'min' | 'max']> = {
  Top: [1, 'max'], Bottom: [1, 'min'], Front: [2, 'max'], Back: [2, 'min'], Right: [0, 'max'], Left: [0, 'min'],
};
export const MAX_PLANES = 6;

export interface SectionBox {
  min: [number, number, number];
  max: [number, number, number];
}

export interface SectionPlaneSpec {
  n: [number, number, number];
  c: number;
  off?: number;
}

export interface SectionSpec {
  box?: SectionBox | null;
  planes?: SectionPlaneSpec[];
}

export interface SectionHit {
  id: number;
  point: any;
  normal: any;
  verts: any[];
}

export function clipPlanes(section: SectionSpec | null | undefined): any[] {
  if (!section) return [];
  const out: any[] = [];
  const b = section.box;
  if (b) for (let a = 0; a < 3; a++) {
    const n: [number, number, number] = [0, 0, 0]; n[a] = 1;
    out.push(new THREE.Plane(new THREE.Vector3(...n), -b.min[a]));
    n[a] = -1;
    out.push(new THREE.Plane(new THREE.Vector3(...n), b.max[a]));
  }
  for (const p of section.planes || []) out.push(new THREE.Plane(new THREE.Vector3(...p.n), p.c - (p.off || 0)));
  return out;
}

export function boxOf(b3: any): SectionBox | null {
  if (!b3 || b3.isEmpty()) return null;
  const pad = Math.max(1e-3, b3.getSize(new THREE.Vector3()).length() * 2e-3);
  return {
    min: b3.min.toArray().map((v: number) => v - pad) as [number, number, number],
    max: b3.max.toArray().map((v: number) => v + pad) as [number, number, number],
  };
}

export const faceOf = (box: SectionBox, face: SectionFace | string): number => box[AXIS[face][1]][AXIS[face][0]];

export function withFace(box: SectionBox, face: SectionFace | string, v: number): SectionBox {
  const [a, side] = AXIS[face], next: SectionBox = { min: [...box.min] as [number, number, number], max: [...box.max] as [number, number, number] };
  if (!Number.isFinite(v)) return next;
  next[side][a] = side === 'max' ? Math.max(v, box.min[a] + 1e-3) : Math.min(v, box.max[a] - 1e-3);
  return next;
}

export const faceCentre = (box: SectionBox, face: SectionFace | string): [number, number, number] => {
  const [a, side] = AXIS[face], c = [0, 1, 2].map((i) => (box.min[i] + box.max[i]) / 2) as [number, number, number];
  c[a] = box[side][a];
  return c;
};

export const faceAxis = (face: SectionFace | string): [number, number, number] => {
  const n: [number, number, number] = [0, 0, 0];
  n[AXIS[face][0]] = 1;
  return n;
};

export function planeFromHit(point: any, normal: { x: number; y: number; z: number }): SectionPlaneSpec {
  const n = new THREE.Vector3(normal.x, normal.y, normal.z).normalize();
  return { n: n.clone().negate().toArray().map((x: number) => Math.round(x * 1e9) / 1e9 || 0) as [number, number, number], c: n.dot(point), off: 0 };
}

export function hitAt(model: SceneModel, raycaster: any, skip?: Set<any> | null, planes: any[] = []): SectionHit | null {
  const hit = raycaster.intersectObjects(model.group.children, false).find((h: any) =>
    h.object.isMesh && h.object.visible && !(skip && skip.has(h.object.userData.id)) && planes.every((p: any) => p.distanceToPoint(h.point) >= -1e-6));
  if (!hit) return null;
  const m = hit.object, pos = m.geometry.getAttribute('position'), f = hit.face;
  const verts = f ? [f.a, f.b, f.c].map((i: number) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)) : [];
  const normal = f ? f.normal.clone().transformDirection(m.matrixWorld) : new THREE.Vector3(0, 1, 0);
  if (normal.dot(raycaster.ray.direction) > 0) normal.negate();
  return { id: m.userData.id as number, point: hit.point.clone(), normal, verts };
}

export function snap(hit: SectionHit, toScreen: (v: any) => number[], px = 10): { point: any; snapped: boolean } {
  const at = toScreen(hit.point);
  let best: any = null, bd = px;
  for (const v of hit.verts) {
    const s = toScreen(v), d = Math.hypot(s[0] - at[0], s[1] - at[1]);
    if (d <= bd) { bd = d; best = v; }
  }
  return { point: (best || hit.point).clone(), snapped: !!best };
}
