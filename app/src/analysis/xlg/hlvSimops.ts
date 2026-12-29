// HLV book, SIMOPS shifts, barges and the vessel pool (canvas row 8, board 39, cards XLG-73..75, XLG-166). Pure; moments in minutes
// (fieldTime.ts), hours decimal.
//   shiftHours / moveCut XLG-73 the diving matrix (leg x depth -> shift), dives per shift (a dive's bottom time covers cutsPerDive cuts),
//                        diving hours = dives x (LARS launch + bottom + recover), the b-part lifting window
//   checkMain     XLG-74 a Main task (no diving at the same time) placed in a diving a-part is flagged and offered the next b-parts
//   releaseBarge / transit / bargeScenario XLG-75 no release while a sea-fastening point is welded; arrival = depart + nm / kn; one cargo
//                        barge fewer: the barge idle longest goes off hire, barge-days saved
//   vesselPool / fuelPlan XLG-166 one vessel booked on several projects at once; fuel remaining on board per leg, a bunkering stop at the threshold
import { round } from './fieldTime.ts';

export interface DivingMatrix {
  depths: unknown[];
  legs: Array<{ leg: string; cells: string[] }>;
}

export interface SimopsShift {
  id: string;
  start: number;
  aH: number;
  bH: number;
  lars: number;
  bottom: number;
  recover: number;
}

export interface ShiftHoursRow {
  id: string;
  start: number;
  aFrom: number;
  aTo: number;
  bFrom: number;
  bTo: number;
  cuts: number;
  dives: number;
  diveH: number;
  fits: boolean;
}

export interface SimopsTask {
  id: string;
  cls: string;
  start: number;
  h: number;
}

export interface BargeInput {
  id: string;
  kind?: string;
  sfTotal: number;
  sfCut: number;
  lastUse?: number | null;
  released?: boolean;
  [k: string]: unknown;
}

export interface VesselBooking {
  vessel: string;
  project: string;
  start: number;
  end: number;
}

export interface FuelLeg {
  mode: string;
  start: number;
  hours: number;
  [k: string]: unknown;
}

const H = 60;

/** matrix { depths: [...], legs: [{ leg, cells: [shift id per depth] }] }, shifts [{ id, start, aH, bH, lars, bottom, recover }] */
export function shiftHours({ matrix, shifts, cutsPerDive = 10 }: { matrix: DivingMatrix; shifts: SimopsShift[]; cutsPerDive?: number }) {
  if (!(cutsPerDive > 0)) throw new Error('hlvSimops: cutsPerDive must be above 0');
  const cuts = new Map(shifts.map((s) => [s.id, 0]));
  for (const l of matrix.legs) for (const c of l.cells) { if (!cuts.has(c)) throw new Error(`hlvSimops: ${l.leg} names an unknown shift ${c}`); cuts.set(c, cuts.get(c)! + 1); }
  const rows: ShiftHoursRow[] = shifts.map((s) => {
    const n = cuts.get(s.id)!, dives = Math.ceil(n / cutsPerDive), diveH = round(dives * (s.lars + s.bottom + s.recover), 1);
    return { id: s.id, start: s.start, aFrom: s.start, aTo: s.start + s.aH * H, bFrom: s.start + s.aH * H, bTo: s.start + (s.aH + s.bH) * H, cuts: n, dives, diveH, fits: diveH <= s.aH };
  });
  return { rows, cuts: rows.reduce((s, r) => s + r.cuts, 0), diveH: round(rows.reduce((s, r) => s + r.diveH, 0), 1), liftH: round(shifts.reduce((s, x) => s + x.bH, 0), 1), windowH: round(shifts.reduce((s, x) => s + x.aH + x.bH, 0), 1), overflow: rows.filter((r) => !r.fits).map((r) => r.id) };
}
export function moveCut(matrix: DivingMatrix, leg: string, depth: number, shift: string): DivingMatrix {
  return { ...matrix, legs: matrix.legs.map((l) => l.leg !== leg ? l : { ...l, cells: l.cells.map((c, i) => i === depth ? shift : c) }) };
}

/** Main tasks overlapping a diving a-part, each offered the b-parts from the first one ending after its start, filled hour by hour */
export function checkMain({ tasks, shifts }: { tasks: SimopsTask[]; shifts: SimopsShift[] }) {
  const parts = shifts.map((s) => ({ a: [s.start, s.start + s.aH * H] as [number, number], b: [s.start + s.aH * H, s.start + (s.aH + s.bH) * H] as [number, number] })).sort((x, y) => x.a[0] - y.a[0]);
  const flagged: Array<{ id: string; start: number; dive: { from: number; to: number }; offer: Array<{ from: number; to: number }> | null }> = [];
  for (const t of tasks) {
    if (t.cls !== 'Main') continue;
    const end = t.start + Math.round(t.h * H), hit = parts.find((p) => t.start < p.a[1] && end > p.a[0]);
    if (!hit) continue;
    let left = Math.round(t.h * H); const offer: Array<{ from: number; to: number }> = [];
    for (const p of parts) { if (left <= 0) break; if (p.b[1] <= t.start) continue; const from = Math.max(p.b[0], t.start), take = Math.min(left, p.b[1] - from); if (take > 0) { offer.push({ from, to: from + take }); left -= take; } }
    flagged.push({ id: t.id, start: t.start, dive: { from: hit.a[0], to: hit.a[1] }, offer: left > 0 ? null : offer });
  }
  return { flagged, ok: flagged.length === 0 };
}

export function releaseBarge<T extends Pick<BargeInput, 'id' | 'sfTotal' | 'sfCut'>>(b: T): { error: string } | { barge: T & { released: true } } {
  const left = b.sfTotal - b.sfCut;
  if (left > 0) return { error: `${b.id}: ${left} sea-fastening point${left > 1 ? 's' : ''} still welded` };
  return { barge: { ...b, released: true } };
}
export function transit({ nm, kn, depart }: { nm: number; kn: number; depart: number }): { hours: number; arrive: number } {
  if (!(nm >= 0) || !(kn > 0)) throw new Error('hlvSimops: transit needs nm >= 0 and kn > 0');
  const hours = round(nm / kn, 1);
  return { hours, arrive: depart + Math.round(nm / kn * H) };
}
/** barges [{ id, kind, lastUse }]: the cargo barge idle longest before campaignEnd goes off hire at its last use */
export function bargeScenario({ barges, campaignEnd }: { barges: Array<{ id: string; kind?: string; lastUse?: number | null }>; campaignEnd: number }) {
  const cargo = barges.filter((b) => b.kind === 'cargo');
  const idle = cargo.filter((b): b is { id: string; kind?: string; lastUse: number } => b.lastUse != null && b.lastUse < campaignEnd).sort((a, b) => a.lastUse - b.lastUse || a.id.localeCompare(b.id))[0];
  if (!idle) return { from: cargo.length, to: cargo.length, offHire: null as string | null, bargeDays: 0, finish: campaignEnd };
  return { from: cargo.length, to: cargo.length - 1, offHire: idle.id, at: idle.lastUse, bargeDays: round((campaignEnd - idle.lastUse) / 1440, 1), finish: campaignEnd };
}

/** bookings [{ vessel, project, start, end }] -> clashes of one vessel on two projects at the same time */
export function vesselPool(bookings: VesselBooking[]) {
  const clashes: Array<{ vessel: string; a: string; b: string; from: number; to: number }> = [], by = new Map<string, VesselBooking[]>();
  for (const b of bookings) { if (!by.has(b.vessel)) by.set(b.vessel, []); by.get(b.vessel)!.push(b); }
  for (const [vessel, list] of by) {
    const s = [...list].sort((a, b) => a.start - b.start);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j].start < s[i].end; j++)
      if (s[j].project !== s[i].project) clashes.push({ vessel, a: s[i].project, b: s[j].project, from: s[j].start, to: Math.min(s[i].end, s[j].end) });
  }
  return { vessels: [...by.keys()], clashes };
}

/** legs [{ mode: transit | dp | anchored, start, hours }], rates t/day per mode: the moment fuel on board reaches minFrac x capacity */
export function fuelPlan({ capacity, rob, rates, legs, minFrac = 0.2 }: { capacity: number; rob: number; rates: Record<string, number>; legs: FuelLeg[]; minFrac?: number }) {
  if (!(capacity > 0) || !(rob >= 0)) throw new Error('hlvSimops: fuel needs capacity > 0 and rob >= 0');
  const floor = capacity * minFrac; let left = rob; const rows: Array<FuelLeg & { burn: number; rob: number }> = [];
  for (const l of legs) {
    const rate = rates[l.mode]; if (!(rate >= 0)) throw new Error(`hlvSimops: no fuel rate for ${l.mode}`);
    const burn = rate * l.hours / 24;
    if (left - burn < floor && rate > 0) {
      const h = (left - floor) / rate * 24, at = l.start + Math.round(Math.max(0, h) * H);
      rows.push({ ...l, burn: round(burn, 1), rob: round(Math.max(floor, left - burn), 1) });
      return { rows, bunker: { at, rob: round(floor, 1), pct: round(100 * floor / capacity), leg: l.mode, activity: { id: 'BUNKER', name: 'Bunkering', start: at } } };
    }
    left -= burn; rows.push({ ...l, burn: round(burn, 1), rob: round(left, 1) });
  }
  return { rows, bunker: null };
}
