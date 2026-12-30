// XLG-9 Vessel movement (F117): the pure glue between the app and analysis/xlg/tracks.ts, so the window only draws.
// tracksInput(project, cpm, coords, opts) -> vesselTracks input: one act per vessel (resource) an activity is booked on, so an activity on
//   two vessels puts both at its platform; its dates the CPM on screen (ES .. EF, EF exclusive); vessels = the project resources in order.
// projector(platforms, w, h, pad) -> (lat, lon) => [x, y]: equirectangular around the mid latitude (lon scaled by cos lat), fit into w x h
//   with the aspect kept; north up. A field of a few hundred km, so no map projection library is needed.
// chainX(day, chain, byCode, width, pad) -> x on the time-location chart (platforms in visit order spaced by straight-line nmi), null when the
//   vessel has no position or stands at a platform off the chain.
import { nmiBetween } from '../../analysis/xlg/tracks.ts';

export interface TracksInputOptions {
  zone?: number;
  south?: boolean;
  speedKn?: number;
}

export interface TrackActivityInput {
  id: string;
  label: string;
  vessel: string;
  start: number;
  end: number;
}

export interface TracksInputResult {
  acts: TrackActivityInput[];
  vessels: string[];
  coords: unknown[];
  zone: number;
  south: boolean;
  speedKn: number;
}

export interface GeoPlatform {
  lat: number;
  lon: number;
  code?: string;
}

export interface ChainStop {
  code: string;
  nmi: number;
}

export interface VesselDayPosition {
  lat?: number | null;
  lon?: number | null;
  state?: string;
  at?: string;
  from?: string;
  to?: string;
}

export function tracksInput(
  project: any,
  cpm: any,
  coords: any,
  { zone = 47, south = false, speedKn = 8 }: TracksInputOptions = {},
): TracksInputResult {
  const vessels = (project?.resources || []).map((r: any) => r.id), isVessel = new Set(vessels), acts: TrackActivityInput[] = [];
  for (const a of project?.activities || []) {
    if (!cpm || cpm.ES[a.id] == null) continue;
    for (const rid of Object.keys(a.req || {})) if (isVessel.has(rid)) acts.push({ id: a.id, label: a.name || '', vessel: rid, start: cpm.ES[a.id], end: cpm.EF[a.id] });
  }
  return { acts, vessels, coords: coords || [], zone, south, speedKn };
}

export function projector(platforms: GeoPlatform[], w: number, h: number, pad = 24): (lat: number, lon: number) => [number, number] {
  const lats = platforms.map(p => p.lat), lons = platforms.map(p => p.lon);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
  const spanX = Math.max((lo1 - lo0) * k, 1e-6), spanY = Math.max(la1 - la0, 1e-6);
  const s = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * s) / 2, oy = (h - spanY * s) / 2;
  return (lat: number, lon: number): [number, number] => [ox + (lon - lo0) * k * s, h - oy - (lat - la0) * s];
}

export function chainX(
  day: VesselDayPosition | null | undefined,
  chain: ChainStop[],
  byCode: Map<string, GeoPlatform>,
  width: number,
  pad = 24,
): number | null {
  const total = chain.length ? chain[chain.length - 1].nmi : 0;
  const xOf = (code?: string): number | null => { const c = chain.find(x => x.code === code); return c ? pad + (total ? (c.nmi / total) : 0.5) * (width - 2 * pad) : null; };
  if (!day || day.lat == null) return null;
  if (day.state !== 'transit') return xOf(day.at);
  const a = xOf(day.from), b = xOf(day.to);
  if (a == null || b == null) return null;
  const fromP = day.from ? byCode.get(day.from) : undefined;
  const toP = day.to ? byCode.get(day.to) : undefined;
  if (!fromP || !toP) return a;
  const all = nmiBetween(fromP, toP);
  return all ? a + (b - a) * Math.min(1, nmiBetween(fromP, day as GeoPlatform) / all) : a;
}
