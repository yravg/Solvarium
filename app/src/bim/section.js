// IFC / BIM 3D, B2 sections and measure (board BM04; matrix BIM-030 section box, BIM-031 section planes, BIM-032 measure). Our own
// layer over three.js clipping: the pinned engine has no clipping or measuring. The cut lives in the view, never in the model.
// Geometry is in metres (the engine scales placements to metres, as the web-ifc lineage does).
//   section = { box: { min: [x, y, z], max: [x, y, z] } | null, planes: [{ n: [x, y, z], c, off }] }  (y is up, front = +z)
//   clipPlanes(section)            THREE.Plane[] for renderer.clippingPlanes; a point is kept where every plane gives >= 0
//   boxOf(bounds) / faceOf(box, face) / withFace(box, face, v)   the box from a Box3, one face's coordinate, the box with one face moved
//   planeFromHit(point, normal)    a plane that cuts away the side the clicked face looks at (the camera side)
//   hitAt(model, raycaster, skip, planes)  the first visible, not clipped hit: { id, point, normal, verts } in world space
//   snap(hit, toScreen, px)        the hit face's nearest corner when it is within px pixels on screen, else the hit point
import * as THREE from 'three';

export const FACES = ['Top', 'Bottom', 'Front', 'Back', 'Right', 'Left'];
const AXIS = { Top: [1, 'max'], Bottom: [1, 'min'], Front: [2, 'max'], Back: [2, 'min'], Right: [0, 'max'], Left: [0, 'min'] };
export const MAX_PLANES = 6;

export function clipPlanes(section) {
  if (!section) return [];
  const out = [];
  const b = section.box;
  if (b) for (let a = 0; a < 3; a++) {
    const n = [0, 0, 0]; n[a] = 1;
    out.push(new THREE.Plane(new THREE.Vector3(...n), -b.min[a]));
    n[a] = -1;
    out.push(new THREE.Plane(new THREE.Vector3(...n), b.max[a]));
  }
  for (const p of section.planes || []) out.push(new THREE.Plane(new THREE.Vector3(...p.n), p.c - (p.off || 0)));
  return out;
}

// padded a little past the bounds, so a face on the model's outer surface is not cut by its own plane (no speckle)
export function boxOf(b3) {
  if (!b3 || b3.isEmpty()) return null;
  const pad = Math.max(1e-3, b3.getSize(new THREE.Vector3()).length() * 2e-3);
  return { min: b3.min.toArray().map(v => v - pad), max: b3.max.toArray().map(v => v + pad) };
}
export const faceOf = (box, face) => box[AXIS[face][1]][AXIS[face][0]];
/** the box with one face at v, kept at least a millimetre from its opposite face */
export function withFace(box, face, v) {
  const [a, side] = AXIS[face], next = { min: [...box.min], max: [...box.max] };
  if (!Number.isFinite(v)) return next;
  next[side][a] = side === 'max' ? Math.max(v, box.min[a] + 1e-3) : Math.min(v, box.max[a] - 1e-3);
  return next;
}
export const faceCentre = (box, face) => { const [a, side] = AXIS[face], c = [0, 1, 2].map(i => (box.min[i] + box.max[i]) / 2); c[a] = box[side][a]; return c; };
export const faceAxis = (face) => { const n = [0, 0, 0]; n[AXIS[face][0]] = 1; return n; };

export function planeFromHit(point, normal) {
  const n = new THREE.Vector3(normal.x, normal.y, normal.z).normalize();
  return { n: n.clone().negate().toArray().map(x => Math.round(x * 1e9) / 1e9 || 0), c: n.dot(point), off: 0 };
}

export function hitAt(model, raycaster, skip, planes = []) {
  const hit = raycaster.intersectObjects(model.group.children, false).find(h => h.object.isMesh && h.object.visible && !(skip && skip.has(h.object.userData.id)) && planes.every(p => p.distanceToPoint(h.point) >= -1e-6));
  if (!hit) return null;
  const m = hit.object, pos = m.geometry.getAttribute('position'), f = hit.face;
  const verts = f ? [f.a, f.b, f.c].map(i => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)) : [];
  const normal = f ? f.normal.clone().transformDirection(m.matrixWorld) : new THREE.Vector3(0, 1, 0);
  if (normal.dot(raycaster.ray.direction) > 0) normal.negate(); // DoubleSide: the face looks at the camera
  return { id: m.userData.id, point: hit.point.clone(), normal, verts };
}

export function snap(hit, toScreen, px = 10) {
  const at = toScreen(hit.point);
  let best = null, bd = px;
  for (const v of hit.verts) { const s = toScreen(v), d = Math.hypot(s[0] - at[0], s[1] - at[1]); if (d <= bd) { bd = d; best = v; } }
  return { point: (best || hit.point).clone(), snapped: !!best };
}
