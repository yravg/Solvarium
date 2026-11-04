// Texture Editor (BIM-171): procedural surface textures for IFC elements, no image files. Pure and DOM-free, so test:bim-panes and
// test:bim-scene run it in Node; the window draws the same pixels into a preview canvas and scene3d into a three.js DataTexture.
//   TEXTURES: the pattern names; TEX_SIZES: the tile size in metres
//   texturePixels(name) -> Uint8Array RGBA of TEX_PX x TEX_PX (one tile, repeats seamlessly)
//   cleanTextures(raw) -> { GlobalId: { p, s } } with unknown patterns and sizes dropped (ext.F187.textures is user data)
//   boxUVs(positions, normals, matrix, size) -> Float32Array uv: box mapping in world metres, so a 1 m tile is 1 m on every face
export const TEXTURES = ['Brick', 'Concrete', 'Wood', 'Tiles', 'Metal', 'Stone'];
export const TEX_SIZES = [0.5, 1, 2, 4];
export const TEX_PX = 64;

// one seeded RNG per pattern (mulberry32): the same pattern always gives the same pixels
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

export function texturePixels(name) {
  const n = TEX_PX, px = new Uint8Array(n * n * 4), r = rng(TEXTURES.indexOf(name) + 7), noise = Float32Array.from({ length: n * n }, () => r() - 0.5);
  const put = (x, y, [R, G, B]) => { const i = (y * n + x) * 4; px[i] = clamp(R); px[i + 1] = clamp(G); px[i + 2] = clamp(B); px[i + 3] = 255; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const z = noise[y * n + x];
    if (name === 'Brick') { // 4 courses of 2 bricks, every other course shifted by half a brick, 2 px mortar
      const row = Math.floor(y / 16), bx = (x + (row % 2) * 16) % 32, mortar = y % 16 < 2 || bx < 2;
      put(x, y, mortar ? [205 + z * 20, 200 + z * 20, 190 + z * 20] : [160 + z * 40 + (row % 2) * 8, 70 + z * 25, 50 + z * 20]);
    } else if (name === 'Concrete') { const v = 165 + z * 40 + noise[((y * 7) % n) * n + ((x * 3) % n)] * 25; put(x, y, [v, v, v - 4]); }
    else if (name === 'Wood') { const g = Math.sin((x / n) * Math.PI * 2 * 5 + Math.sin((y / n) * Math.PI * 2) * 1.5) * 18; put(x, y, [150 + g + z * 15, 100 + g * 0.7 + z * 10, 60 + g * 0.4]); }
    else if (name === 'Tiles') { const grout = x % 32 < 2 || y % 32 < 2; put(x, y, grout ? [150, 150, 150] : [236 + z * 10, 236 + z * 10, 232 + z * 10]); }
    else if (name === 'Metal') { const v = 175 + noise[y * n] * 30 + z * 12; put(x, y, [v - 6, v, v + 8]); }
    else { // Stone: irregular grey cells from 6 seeds, darker at the joints (wraps at the tile edge)
      const seeds = STONE_SEEDS; let d1 = Infinity, d2 = Infinity, k = 0;
      seeds.forEach(([sx, sy], i) => { for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { const d = Math.hypot(x - sx - ox, y - sy - oy); if (d < d1) { d2 = d1; d1 = d; k = i; } else if (d < d2) d2 = d; } });
      const v = d2 - d1 < 1.5 ? 95 : 140 + k * 9 + z * 30; put(x, y, [v, v - 2, v - 6]);
    }
  }
  return px;
}
const STONE_SEEDS = [[8, 10], [40, 6], [24, 30], [56, 34], [10, 50], [42, 54]];

export function cleanTextures(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [g, v] of Object.entries(raw)) if (v && TEXTURES.includes(v.p) && TEX_SIZES.includes(v.s)) out[String(g)] = { p: v.p, s: v.s };
  return out;
}

// world position and normal of each vertex; the axis the normal points along picks the other two as u, v
export function boxUVs(positions, normals, matrix, size) {
  const m = matrix, n = positions.length / 3, uv = new Float32Array(n * 2), k = 1 / size;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2], a = normals[i * 3], b = normals[i * 3 + 1], c = normals[i * 3 + 2];
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = Math.abs(m[0] * a + m[4] * b + m[8] * c), ny = Math.abs(m[1] * a + m[5] * b + m[9] * c), nz = Math.abs(m[2] * a + m[6] * b + m[10] * c);
    const [u, v] = nx >= ny && nx >= nz ? [wz, wy] : ny >= nz ? [wx, wz] : [wx, wy];
    uv[i * 2] = u * k; uv[i * 2 + 1] = v * k;
  }
  return uv;
}
