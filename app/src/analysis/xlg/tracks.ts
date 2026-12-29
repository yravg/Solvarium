// XLG-8 vessel tracks (PRD docs/plans/excel-gantt-studio.prd.md, RS-XLG.4 ports vesselTracks + utmToLatLon to engine-rs crate
// solvarium-xlg, module tracks). Pure: no Date, no DOM; engine days are integers, an act covers days start .. end - 1.
//
// utmToLatLon({ e, n, zone, south }) -> { lat, lon } degrees, WGS84, Krüger series to n^3 (Karney 2011 / the Wikipedia UTM inverse;
//   millimetre-level inside a zone). zone 1..60; south = southern hemisphere (false northing 10,000 km). Rounded to 1e-9 deg, so the
//   Rust port (other libm, last-ulp sin / sinh differences) gives the same digits.
// parseUtmText(text) -> { e, n } | null: the coordinate cell text of the workbook family ("E 612 345.00 m\nN 9 xxx xxx.xx m"), spaces /
//   no-break spaces, '.' or ',' as thousand separators; the decimal mark is the last of '.' / ',' when both appear, else one that
//   appears once ("N 1 078.000,00 m" = 1078000). JS only (import time).
// vesselTracks(input) -> output
//   input  { acts: [{ id, label, vessel, start, end }], vessels: [id], coords: [{ code, e, n } | { code, lat, lon }], zone = 47,
//            south = false, speedKn = 8, day0?, day1? }   day0 / day1 default to the first start / the last end (day1 exclusive)
//   output { platforms: [{ code, lat, lon }],                       coords order, converted
//            vessels: [{ id, days: [Day], transits: [{ from, to, leave, arrive, nmi, hours, slackH }] }],   vessels order
//            simops: [{ day, platform, kind, vessels: [id], standby: [id] }],   by day, then platforms order; ids in vessels order
//            chain: [{ code, first, nmi }],                         platforms in visit order (first work day), cumulative straight-line nmi
//            unlocated }                                            acts whose label names no platform of coords
//   Day = { day, state: 'work', act, at, lat, lon } | { day, state: 'transit', from, to, lat, lon } | { day, state: 'idle', at, lat, lon }
//   A bar's platform = sequence.js platformOf over coords [{ code, donor }] (longest code or donor token; a removal names the donor, which
//   maps to the platform it feeds; "<PF>JKT" matches, "<PF>x" does not). A coord may carry an optional donor.
//   work: a located act of the vessel covers the day (the earliest start wins, then input order). Between two located acts at different
//   platforms the vessel leaves at the end of the first (day `leave`) on the straight line at speedKn; on day d it is at fraction
//   ((d - leave + 0.5) * 24) / hours (mid-day), linear in lat / lon, 'transit' until it arrives, then 'idle' at the next platform.
//   Owner decision (2026-10-19): before its first located act and after its last the vessel is 'idle' (standing by) at that platform; a
//   vessel with no located act is 'idle' with at / lat / lon null. SIMOPS = a platform on a day with at least one vessel in 'work' and two
//   or more vessels there in 'work' or 'idle': vessels = the working ones, standby = the idle ones; kind 'work' when two or more work,
//   else 'standby' (one works, the others stand by). A vessel in transit never counts.
//   nmi: haversine on the mean earth radius 6,371,008.8 m, 1 nmi = 1,852 m, rounded to 1e-6; hours = nmi / speedKn rounded to 1e-6;
//   slackH = (arrive - leave) * 24 - hours (negative: the gap is shorter than the transit).
// Refusals (Error): zone not an integer 1..60, speedKn not a positive number, a non-integer start / end, more than 20,000 days.
//
// F158 transit calculator (XLG-234, board 20), the single-leg view of the same straight-line numbers:
// transitLeg({ a, b, speedKn, allowPct = 0, departH = 0 }) -> { nmi, hours, wxHours, totalH, arriveH, days, errors }
//   a / b = { code, lat, lon }; nmi = nmiBetween; hours = nmi / speedKn, wxHours = hours x allowPct / 100 (weather allowance),
//   totalH = hours + wxHours, arriveH = departH + totalH (hours from the caller's origin), days = totalH / 24; each rounded to 1e-6.
//   errors (input the dialog lists and that blocks Apply): 'same' (a and b one platform), 'zero' (0 nmi), 'speed' (not > 0 and <= 25 kn),
//   'allow' (not 0..100 %); hours .. days are null when the speed (wxHours .. days: or the allowance) is wrong.
// distanceTable(platforms) -> [[nmi]]: nmiBetween of every pair, platforms order, 0 on the diagonal.

import { platformOf } from './sequence.ts';
import { wasmNmiDistanceMatrix, wasmUtmToLatLonBatch } from '../../engine/analysisWasmBridge.ts';

const A: any = 6378137, F = 1 / 298.257223563, K0 = 0.9996, R = 6371008.8, NM = 1852;
const N: any = F / (2 - F), N2 = N * N, N3 = N2 * N;
const AA: any = (A / (1 + N)) * (1 + N2 / 4 + (N2 * N2) / 64);
const BETA: any = [N / 2 - (2 * N2) / 3 + (37 * N3) / 96, N2 / 48 + N3 / 15, (17 * N3) / 480];
const DELTA: any = [2 * N - (2 * N2) / 3 - 2 * N3, (7 * N2) / 3 - (8 * N3) / 5, (56 * N3) / 15];
const DEG: any = 180 / Math.PI;
const r9: any = (x: any = undefined) => Math.round(x * 1e9) / 1e9;
const r6: any = (x: any = undefined) => Math.round(x * 1e6) / 1e6;

export function utmToLatLon({ e, n, zone = 47, south = false }: any) {
  if (!Number.isInteger(zone) || zone < 1 || zone > 60) throw new Error('zone must be an integer 1..60');
  const xi: any = (n - (south ? 10000000 : 0)) / (K0 * AA), eta = (e - 500000) / (K0 * AA);
  let xp: any = xi, ep = eta;
  for (let j: any = 1; j <= 3; j++) {
    xp -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    ep -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi: any = Math.asin(Math.sin(xp) / Math.cosh(ep));
  let phi: any = chi;
  for (let j: any = 1; j <= 3; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi);
  const lon0: any = zone * 6 - 183;
  return { lat: r9(phi * DEG), lon: r9(lon0 + Math.atan2(Math.sinh(ep), Math.cos(xp)) * DEG) };
}

export function parseUtmText(text: any = undefined) {
  if (typeof text !== 'string') return null;
  const num: any = (axis: any = undefined) => {
    const m: any = new RegExp('\\b' + axis + '\\s*[:=]?\\s*([0-9][0-9 \\u00a0.,]*)', 'i').exec(text);
    if (!m) return null;
    let s: any = m[1].replace(/[ \u00a0]/g, '').replace(/[.,]$/, '');
    // the decimal mark: the last of '.' / ',' when both appear ("1.078.000,00"), else a mark that appears once; a repeated one groups thousands
    const at: any = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')), both = s.includes('.') && s.includes(',');
    const dec: any = at >= 0 && (both || s.indexOf(s[at]) === at) ? at : -1;
    s = dec < 0 ? s.replace(/[.,]/g, '') : s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
    const x: any = Number(s);
    return s && Number.isFinite(x) ? x : null;
  };
  const e: any = num('E'), n = num('N');
  return e == null || n == null ? null : { e, n };
}

/** great-circle distance in nautical miles (haversine, mean radius), rounded to 1e-6 */
export function nmiBetween(a: any = undefined, b: any = undefined) {
  const p1: any = a.lat / DEG, p2 = b.lat / DEG, dp = p2 - p1, dl = (b.lon - a.lon) / DEG;
  const h: any = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return r6((2 * R * Math.asin(Math.min(1, Math.sqrt(h)))) / NM);
}

export function vesselTracks({ acts = [], vessels = [], coords = [], zone = 47, south = false, speedKn = 8, day0, day1 }: any) {
  if (!(typeof speedKn === 'number' && speedKn > 0 && Number.isFinite(speedKn))) throw new Error('speedKn must be a positive number');
  const platforms: any = coords.map((c: any) => (c.lat != null && c.lon != null ? { code: c.code, lat: c.lat, lon: c.lon } : { code: c.code, ...utmToLatLon({ e: c.e, n: c.n, zone, south }) }));
  const byCode: any = new Map(platforms.map((p: any) => [p.code, p]));
  const seq: any = coords.map((c: any) => ({ code: c.code, donor: c.donor || null }));
  for (const a of acts) if (!Number.isInteger(a.start) || !Number.isInteger(a.end)) throw new Error(`act ${a.id}: start / end must be integer days`);
  const d0: any = day0 ?? acts.reduce((m: any = undefined, a: any = undefined) => Math.min(m, a.start), Infinity), d1 = day1 ?? acts.reduce((m: any = undefined, a: any = undefined) => Math.max(m, a.end), -Infinity);
  if (!acts.length && (day0 == null || day1 == null)) return { platforms, vessels: vessels.map((id: any) => ({ id, days: [] as any[], transits: [] as any[] })), simops: [] as any[], chain: [] as any[], unlocated: 0 };
  if (!Number.isInteger(d0) || !Number.isInteger(d1)) throw new Error('day0 / day1 must be integer days');
  if (d1 - d0 > 20000) throw new Error('more than 20,000 days');
  let unlocated: any = 0;
  const located: any = acts.map((a: any = undefined, i: any = undefined) => { const at: any = platformOf(a.label || '', seq); if (!at) unlocated++; return { ...a, at, i }; }).filter((a: any) => a.at);
  const firstWork: any = new Map();
  const out: any = vessels.map((vid: any) => {
    const mine: any = located.filter((a: any) => a.vessel === vid && a.end > a.start).sort((x: any = undefined, y: any = undefined) => x.start - y.start || x.i - y.i);
    const transits: any[] = [];
    for (let k: any = 1; k < mine.length; k++) {
      const p: any = mine[k - 1], q = mine[k];
      if (p.at === q.at) continue;
      const nmi: any = nmiBetween(byCode.get(p.at), byCode.get(q.at)), hours = r6(nmi / speedKn);
      transits.push({ from: p.at, to: q.at, leave: p.end, arrive: q.start, nmi, hours, slackH: r6((q.start - p.end) * 24 - hours), k });
    }
    const days: any[] = [];
    for (let d: any = d0; d < d1; d++) {
      const w: any = mine.find((a: any) => a.start <= d && d < a.end);
      if (w) {
        const p: any = byCode.get(w.at);
        days.push({ day: d, state: 'work', act: w.id, at: w.at, lat: p.lat, lon: p.lon });
        const f: any = firstWork.get(w.at); if (f == null || d < f) firstWork.set(w.at, d);
        continue;
      }
      if (!mine.length) { days.push({ day: d, state: 'idle', at: null, lat: null, lon: null }); continue; }
      const k: any = mine.findIndex((a: any) => a.start > d); // the next located act
      if (k === 0 || k === -1) { const a: any = k === 0 ? mine[0] : mine[mine.length - 1], p = byCode.get(a.at); days.push({ day: d, state: 'idle', at: a.at, lat: p.lat, lon: p.lon }); continue; }
      const prev: any = mine[k - 1], next = mine[k], A0 = byCode.get(prev.at), B0 = byCode.get(next.at);
      const tr: any = transits.find(t => t.k === k);
      const frac: any = !tr || tr.hours <= 0 ? 1 : ((d - prev.end + 0.5) * 24) / tr.hours;
      if (frac >= 1) days.push({ day: d, state: 'idle', at: next.at, lat: B0.lat, lon: B0.lon });
      else days.push({ day: d, state: 'transit', from: prev.at, to: next.at, lat: r9(A0.lat + (B0.lat - A0.lat) * frac), lon: r9(A0.lon + (B0.lon - A0.lon) * frac) });
    }
    return { id: vid, days, transits: transits.map(({ k, ...t }: any = undefined) => t) };
  });
  const simops: any[] = [];
  for (let d: any = d0; d < d1; d++) {
    for (const p of platforms) {
      const at: any = (state: any = undefined) => out.filter((v: any) => { const x: any = v.days[d - d0]; return x && x.state === state && x.at === p.code; }).map((v: any) => v.id);
      const here: any = at('work'), standby = at('idle');
      if (here.length && here.length + standby.length > 1 && !simops.some(s => s.day === d && s.platform === p.code)) simops.push({ day: d, platform: p.code, kind: here.length > 1 ? 'work' : 'standby', vessels: here, standby });
    }
  }
  const order: any = platforms.filter((p: any) => firstWork.has(p.code)).map((p: any = undefined, i: any = undefined) => ({ p, first: firstWork.get(p.code), i })).sort((a: any = undefined, b: any = undefined) => a.first - b.first || a.i - b.i);
  let cum: any = 0;
  const chain: any = order.map((o: any = undefined, i: any = undefined) => { if (i) cum = r6(cum + nmiBetween(order[i - 1].p, o.p)); return { code: o.p.code, first: o.first, nmi: cum }; });
  return { platforms, vessels: out, simops, chain, unlocated };
}

export function transitLeg({ a, b, speedKn, allowPct = 0, departH = 0 }: any) {
  const nmi: any = nmiBetween(a, b), errors = [];
  if (a.code === b.code) errors.push('same');
  if (nmi === 0) errors.push('zero');
  const spOk: any = typeof speedKn === 'number' && speedKn > 0 && speedKn <= 25, alOk = typeof allowPct === 'number' && allowPct >= 0 && allowPct <= 100;
  if (!spOk) errors.push('speed');
  if (!alOk) errors.push('allow');
  const hours: any = spOk ? r6(nmi / speedKn) : null, wxHours = spOk && alOk ? r6((hours * allowPct) / 100) : null;
  const totalH: any = wxHours == null ? null : r6(hours + wxHours);
  return { nmi, hours, wxHours, totalH, arriveH: totalH == null ? null : r6(departH + totalH), days: totalH == null ? null : r6(totalH / 24), errors };
}

export function utmToLatLonBatch(
  pts: Array<{ e: number; n: number; zone?: number; south?: boolean }>,
  defaultZone = 47,
  defaultSouth = false,
): Array<{ lat: number; lon: number }> {
  const n = pts.length;
  if (!n) return [];
  const eastings = new Float64Array(n);
  const northings = new Float64Array(n);
  const zones = new Uint32Array(n);
  const southFlags = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const z = pts[i].zone ?? defaultZone;
    if (!Number.isInteger(z) || z < 1 || z > 60) throw new Error('zone must be an integer 1..60');
    eastings[i] = pts[i].e;
    northings[i] = pts[i].n;
    zones[i] = z;
    southFlags[i] = (pts[i].south ?? defaultSouth) ? 1 : 0;
  }
  const raw = wasmUtmToLatLonBatch(eastings, northings, zones, southFlags);
  if (raw) {
    const out: Array<{ lat: number; lon: number }> = new Array(n);
    for (let i = 0; i < n; i++) out[i] = { lat: raw[i * 2], lon: raw[i * 2 + 1] };
    return out;
  }
  return pts.map((p) => utmToLatLon({ e: p.e, n: p.n, zone: p.zone ?? defaultZone, south: p.south ?? defaultSouth }));
}

export function distanceTable(platforms: any = undefined) {
  const n = platforms ? platforms.length : 0;
  if (n > 1) {
    const lats = new Float64Array(n);
    const lons = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      lats[i] = platforms[i].lat;
      lons[i] = platforms[i].lon;
    }
    const raw = wasmNmiDistanceMatrix(lats, lons);
    if (raw) {
      const out: number[][] = new Array(n);
      for (let i = 0; i < n; i++) {
        const row = new Array<number>(n);
        const base = i * n;
        for (let j = 0; j < n; j++) row[j] = raw[base + j];
        out[i] = row;
      }
      return out;
    }
  }
  return platforms.map((p: any = undefined, i: any = undefined) => platforms.map((q: any = undefined, j: any = undefined) => (i === j ? 0 : nmiBetween(p, q))));
}
