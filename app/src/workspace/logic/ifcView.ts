// I-09 3D viewer maths, pure and dependency free: an orthographic (isometric at home) camera that orbits the model, the painter's-order scene of element boxes
// (ifcBind.js `boxes`: corner o + edge vectors u, v, w) and the canvas drawing. No animation anywhere: the picture changes only when the user drags, turns the wheel
// or presses a key, so prefers-reduced-motion needs nothing to switch off.
//   homeCamera() / orbit(cam, dYaw, dPitch) / zoomBy(cam, factor) / keyOrbit(key, cam)   camera in degrees, zoom 1 = the model fills the canvas
//   scene(boxes, state, cam, w, h) -> { items: [{ k, st, depth, faces: [{ pts, shade }] }] } far to near, 3 front faces per box
//   draw(ctx, scene, w, h, palette) / pick(scene, x, y) -> group key under the point, or ''
export type Vec3 = [number, number, number];
export type Pt2 = [number, number];

export interface IfcCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

export interface IfcBox {
  k: string;
  o: Vec3;
  u: Vec3;
  v: Vec3;
  w: Vec3;
}

export interface IfcSceneFace {
  pts: Pt2[];
  shade: number;
}

export interface IfcSceneItem {
  k: string;
  st: string;
  depth: number;
  faces: IfcSceneFace[];
}

export interface IfcScene {
  items: IfcSceneItem[];
}

export interface IfcPaletteStyle {
  fill: string | CanvasPattern;
  stroke: string;
  dash?: number[];
}

export const PITCH: readonly [number, number] = [5, 85];
export const ZOOM: readonly [number, number] = [0.25, 8];
export const KEY_STEP = 15;
const HOME: Readonly<IfcCamera> = Object.freeze({ yaw: 45, pitch: 35, zoom: 1 });
export const homeCamera = (): IfcCamera => ({ ...HOME });
const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v));
export const orbit = (cam: IfcCamera, dYaw: number, dPitch: number): IfcCamera => ({ ...cam, yaw: (((cam.yaw + dYaw) % 360) + 360) % 360, pitch: clamp(cam.pitch + dPitch, PITCH) });
export const zoomBy = (cam: IfcCamera, factor: number): IfcCamera => ({ ...cam, zoom: clamp(cam.zoom * factor, ZOOM) });
/** the camera after a key, or null when the key is not a viewer key */
export function keyOrbit(key: string, cam: IfcCamera): IfcCamera | null {
  switch (key) {
    case 'ArrowLeft': return orbit(cam, -KEY_STEP, 0);
    case 'ArrowRight': return orbit(cam, KEY_STEP, 0);
    case 'ArrowUp': return orbit(cam, 0, KEY_STEP);
    case 'ArrowDown': return orbit(cam, 0, -KEY_STEP);
    case '+': case '=': return zoomBy(cam, 1.25);
    case '-': case '_': return zoomBy(cam, 1 / 1.25);
    case 'Home': return homeCamera();
    default: return null;
  }
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// the three edge pairs of a box; k = the third edge, whose side (0 or 1) the face sits on
const FACES: readonly [number, number, number][] = [[0, 1, 2], [0, 2, 1], [1, 2, 0]];

export function scene(boxes: any, state: any, cam: IfcCamera, w: number, h: number): IfcScene {
  const list: IfcBox[] = Array.isArray(boxes) ? boxes : [];
  if (!list.length) return { items: [] };
  const corner = (b: IfcBox, i: number, j: number, k: number): Vec3 => [0, 1, 2].map(n => b.o[n] + i * b.u[n] + j * b.v[n] + k * b.w[n]) as Vec3;
  const all = list.flatMap(b => [0, 1].flatMap(i => [0, 1].flatMap(j => [0, 1].map(k => corner(b, i, j, k)))));
  const c = [0, 1, 2].map(n => (Math.min(...all.map(p => p[n])) + Math.max(...all.map(p => p[n]))) / 2) as Vec3;
  const R = Math.max(1e-9, ...all.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
  const scale = (0.45 * Math.min(w, h) / R) * cam.zoom, ya = cam.yaw * Math.PI / 180, pa = cam.pitch * Math.PI / 180;
  const cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pa), sp = Math.sin(pa);
  // view vector of a world vector: [screen x, screen up, depth]; a smaller depth is nearer
  const rot = (d: Vec3): Vec3 => { const x1 = d[0] * cy - d[1] * sy, y1 = d[0] * sy + d[1] * cy; return [x1, d[2] * cp + y1 * sp, y1 * cp - d[2] * sp]; };
  const items: IfcSceneItem[] = list.map(b => {
    const edge: Vec3[] = [b.u, b.v, b.w].map(rot), o = rot([b.o[0] - c[0], b.o[1] - c[1], b.o[2] - c[2]]);
    const at = (i: number, j: number, k: number): Vec3 => [0, 1, 2].map(n => o[n] + i * edge[0][n] + j * edge[1][n] + k * edge[2][n]) as Vec3;
    const px = (p: Vec3): Pt2 => [w / 2 + p[0] * scale, h / 2 - p[1] * scale];
    const faces: IfcSceneFace[] = [];
    for (const [a, bb, k] of FACES) for (const side of [0, 1]) {
      let n = cross(edge[a], edge[bb]);
      if (!(Math.hypot(...n) > 1e-12)) continue;
      if (dot(n, edge[k]) < 0) n = n.map(v => -v) as Vec3;          // outward for side 1
      if (!side) n = n.map(v => -v) as Vec3;                         // outward for side 0
      if (!(n[2] < 0)) continue;                             // faces away from the viewer
      const q = (s: number, t: number): Pt2 => { const idx: Vec3 = [0, 0, 0]; idx[a] = s; idx[bb] = t; idx[k] = side; return px(at(idx[0], idx[1], idx[2])); };
      const l = Math.hypot(...n), shade = Math.max(0.35, Math.min(1, 0.55 + 0.25 * n[1] / l + 0.2 * n[0] / l));
      faces.push({ pts: [q(0, 0), q(1, 0), q(1, 1), q(0, 1)], shade });
    }
    return { k: b.k, st: (state && state[b.k]) || 'unbound', depth: at(0.5, 0.5, 0.5)[2], faces };
  });
  return { items: items.sort((x, y) => y.depth - x.depth) };
}

/** palette: { done | progress | notstarted | unbound: { fill, stroke, dash? } }, fill a colour or a CanvasPattern; `shade` darkens a face with a translucent black */
export function draw(ctx: CanvasRenderingContext2D, sc: any, w: number, h: number, palette: Record<string, IfcPaletteStyle>): void {
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = 'round'; ctx.lineWidth = 1;
  for (const it of sc.items) {
    const p = palette[it.st] || palette.unbound;
    for (const f of it.faces) {
      ctx.beginPath(); f.pts.forEach((q: Pt2, i: number) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
      ctx.fillStyle = p.fill; ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,' + ((1 - f.shade) * 0.5).toFixed(3) + ')'; ctx.fill();
      ctx.strokeStyle = p.stroke; ctx.setLineDash(p.dash || []); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
}

const inside = (pts: Pt2[], x: number, y: number): boolean => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
/** the group of the nearest face under a point (scene items run far to near, so the last hit wins) */
export function pick(sc: any, x: number, y: number): string {
  let hit = '';
  for (const it of sc.items) if (it.faces.some((f: IfcSceneFace) => inside(f.pts, x, y))) hit = it.k;
  return hit;
}
