// fdlibm exp / log (FreeBSD e_exp.c / e_log.c), operation for operation as engine-rs solvarium-fields js.rs ports them.
// V8 once used these for Math.exp / Math.log; newer V8 rounds them differently, so the DCF and risk maths call these to stay
// bit for bit equal on every browser, Node and the Rust port (RS-FLD.4).
const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
const HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0;
const LO = 1 - HI;
const bits = (hi: number, lo: number): number => { u32[HI] = hi >>> 0; u32[LO] = lo >>> 0; return f64[0]; };
const hiWord = (x: number): number => { f64[0] = x; return u32[HI] | 0; };
const withHi = (x: number, hi: number): number => { f64[0] = x; u32[HI] = hi >>> 0; return f64[0]; };

const LN2_HI = bits(0x3fe62e42, 0xfee00000);
const LN2_LO = bits(0x3dea39ef, 0x35793c76);
const TWO54 = bits(0x43500000, 0);
const LG = [[0x3fe55555, 0x55555593], [0x3fd99999, 0x9997fa04], [0x3fd24924, 0x94229359], [0x3fcc71c5, 0x1d8e78af],
  [0x3fc74664, 0x96cb03de], [0x3fc39a09, 0xd078c69f], [0x3fc2f112, 0xdf3e5244]].map(([h, l]) => bits(h, l));
const THIRD = bits(0x3fd55555, 0x55555555);

export function log(x: number): number {
  let hx = hiWord(x), k = 0;
  if (hx < 0x00100000) {
    if (x === 0) return -Infinity;
    if (hx < 0 || Number.isNaN(x)) return NaN;
    k -= 54; x *= TWO54; hx = hiWord(x);
  }
  if (hx >= 0x7ff00000) return x + x;
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  const i = (hx + 0x95f64) & 0x00100000;
  x = withHi(x, hx | (i ^ 0x3ff00000));
  k += i >> 20;
  const f = x - 1, dk = k;
  if ((0x000fffff & (2 + hx)) < 3) {
    if (f === 0) return k === 0 ? 0 : dk * LN2_HI + dk * LN2_LO;
    const r = f * f * (0.5 - THIRD * f);
    return k === 0 ? f - r : dk * LN2_HI - ((r - dk * LN2_LO) - f);
  }
  const s = f / (2 + f), z = s * s, w = z * z;
  const t1 = w * (LG[1] + w * (LG[3] + w * LG[5]));
  const t2 = z * (LG[0] + w * (LG[2] + w * (LG[4] + w * LG[6])));
  const r = t2 + t1;
  if (((hx - 0x6147a) | (0x6b851 - hx)) > 0) {
    const hfsq = 0.5 * f * f;
    return k === 0 ? f - (hfsq - s * (hfsq + r)) : dk * LN2_HI - ((hfsq - (s * (hfsq + r) + dk * LN2_LO)) - f);
  }
  return k === 0 ? f - s * (f - r) : dk * LN2_HI - ((s * (f - r) - dk * LN2_LO) - f);
}

const P = [[0x3fc55555, 0x5555553e], [0xbf66c16c, 0x16bebd93], [0x3f11566a, 0xaf25de2c], [0xbebbbd41, 0xc5d26bf1],
  [0x3e663769, 0x72bea4d0]].map(([h, l]) => bits(h, l));
const INVLN2 = bits(0x3ff71547, 0x652b82fe);
const TWOM1000 = bits(0x01700000, 0);
const TWO1023 = bits(0x7fe00000, 0);
const O_THRESHOLD = bits(0x40862e42, 0xfefa39ef);
const U_THRESHOLD = bits(0xc0874910, 0xd52d3051);

export function exp(x: number): number {
  const whole = hiWord(x), neg = whole < 0, hx = whole & 0x7fffffff;
  if (hx >= 0x40862e42) {
    if (Number.isNaN(x)) return x;
    if (!Number.isFinite(x)) return neg ? 0 : x;
    if (x > O_THRESHOLD) return Infinity;
    if (x < U_THRESHOLD) return 0;
  }
  let hi = 0, lo = 0, k = 0;
  if (hx > 0x3fd62e42) {
    if (hx < 0x3ff0a2b2) {
      if (x === 1) return Math.E;
      if (neg) { hi = x + LN2_HI; lo = -LN2_LO; k = -1; } else { hi = x - LN2_HI; lo = LN2_LO; k = 1; }
    } else {
      k = Math.trunc(INVLN2 * x + (neg ? -0.5 : 0.5));
      hi = x - k * LN2_HI; lo = k * LN2_LO;
    }
    x = hi - lo;
  } else if (hx < 0x3e300000) return 1 + x;
  const t = x * x;
  const twopk = bits(0x3ff00000 + ((k >= -1021 ? k : k + 1000) << 20), 0);
  const c = x - t * (P[0] + t * (P[1] + t * (P[2] + t * (P[3] + t * P[4]))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - ((lo - (x * c) / (2 - c)) - hi);
  if (k >= -1021) return k === 1024 ? y * 2 * TWO1023 : y * twopk;
  return y * twopk * TWOM1000;
}
