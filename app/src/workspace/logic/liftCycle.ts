import { addDays, daysBetween } from '../../io/xlsxGantt.js';

export interface LiftCycleRow {
  id: string;
  start: string;
  end: string;
  locked?: boolean;
  a: { name: string; wbs?: string; dur: number };
}

export interface LiftCycleLoad {
  id: string;
  start: string;
  days: number;
  offset: number;
}

export interface LiftCycleTrip {
  site: string;
  barge: string;
  id: string;
  previous: string | null;
  turn: number;
  mobilized: string;
  loads: LiftCycleLoad[];
  lift: string;
  finish: string;
  arrival: string;
  work: number;
  hold?: { activity: string; testEnd: string | null; at: number; release: string };
  hydro?: number;
  lead?: number;
}

export interface LiftCycleModel {
  vessel: string;
  trips: LiftCycleTrip[];
  issues: string[];
  start: string;
  end: string;
  tail: number;
  standby: number;
  fixed: number;
}

const later = (a: string, b: string): string => (a > b ? a : b);
const plus = (d: string, n: number): string => addDays(d, n);
const gap = daysBetween;
const name = (r: LiftCycleRow): string => r.a.name.trim();
const wait = (r: LiftCycleRow): boolean => /^standby\s*\(cargo barge/i.test(name(r));
const hydro = (r: LiftCycleRow): boolean => /^standby\s*\(hydro test\)/i.test(name(r));
const valid = (d: string): boolean => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && plus(d, 0) === d;
export function readLiftCycle(rows: LiftCycleRow[]): LiftCycleModel | { error: string } | null {
  const lanes = new Map<string, LiftCycleRow[]>();
  for (const r of rows) {
    const lane = r.a.wbs || '';
    if (!/^(HLV\b|Cargo Barge\s*#)/i.test(lane)) continue;
    if (!lanes.has(lane)) lanes.set(lane, []);
    lanes.get(lane)!.push(r);
  }
  const lifts = [...lanes.keys()].filter(k => /^HLV\b/i.test(k));
  if (lifts.length !== 1 || lanes.size < 2) return null;
  const bad = (error: string): { error: string } => ({ error });
  const vessel = lifts[0], hlv = lanes.get(vessel)!, issues: string[] = [], trips: LiftCycleTrip[] = [];
  for (const [lane, seq] of lanes) {
    seq.sort((a, b) => a.start.localeCompare(b.start));
    if (seq.some((r, i) => r.locked || gap(r.start, r.end) + 1 !== r.a.dur || (i && seq[i - 1].end >= r.start))) return bad('Check progress, overlaps and calendars before testing a continuous campaign.');
    if (lane === vessel) continue;
    const barge = lane.split(/[\r\n]/)[0]; let previous: string | null = null, loads: LiftCycleRow[] = [], available: number | null = null;
    for (const r of seq) {
      if (/^loadout\b/i.test(name(r))) loads.push(r);
      if (!/^infield$/i.test(name(r))) continue;
      const matches = hlv.filter(j => /\sJKT$/i.test(name(j)) && j.start <= r.end && j.end >= r.start);
      if (matches.length !== 1 || !loads.length || loads.length > 2) return bad('Map one jacket lift and one or two loadouts to each infield period.');
      const j = matches[0], ts = hlv[hlv.indexOf(j) + 1], site = name(j).replace(/\sJKT$/i, '');
      if (!ts || name(ts).toLowerCase() !== site.toLowerCase() + ' ts' || plus(j.end, 1) !== ts.start) return bad('Check jacket and topside sequence for ' + site + '.');
      if (j.start < r.start) issues.push(`${site}: lift ${j.start} precedes ${barge} infield ${r.start} by ${gap(j.start, r.start)} d. Confirm clearance and handover.`);
      if (ts.end > r.end) issues.push(`${site}: topside ends ${ts.end} after ${barge} leaves ${r.end}.`);
      const segment = seq.slice(available === null ? 0 : available, seq.indexOf(loads[0]));
      if (!segment.length || (previous && !segment.some(x => /^transit/i.test(name(x))))) return bad('Missing mobilization or return leg for ' + barge + '.');
      const trip: LiftCycleTrip = { site, barge, id: j.id, previous, turn: segment.reduce((n, x) => n + x.a.dur, 0), mobilized: segment[0].start, loads: loads.map((x, i) => ({ id: x.id, start: x.start, days: x.a.dur, offset: gap(x.start, loads[i + 1]?.start || r.start) })), lift: j.start, finish: ts.end, arrival: r.start, work: gap(j.start, ts.end) + 1 };
      trips.push(trip); previous = j.id; available = seq.indexOf(r) + 1; loads = [];
    }
    if (loads.length || !previous) return bad('Incomplete cargo sequence for ' + barge + '.');
  }
  trips.sort((a, b) => a.lift.localeCompare(b.lift));
  if (!trips.length || new Set(trips.map(t => t.id)).size !== trips.length || trips.length !== hlv.filter(j => /\sJKT$/i.test(name(j))).length) return bad('A unique infield period is required for every jacket.');
  let cursor = hlv[0].start;
  for (const t of trips) {
    const before = hlv.filter(r => r.start >= cursor && r.end < t.lift);
    const total = (fn: (r: LiftCycleRow) => boolean): number => before.filter(fn).reduce((n, r) => n + r.a.dur, 0);
    const holds = before.filter(hydro);
    if (holds.length > 1) return bad('Review separate hydro-test handovers before combining waits.');
    if (holds.length) {
      const following = hlv[hlv.indexOf(holds[0]) + 1];
      const station = name(following).match(/@\s*([\w-]+)/)?.[1]?.toUpperCase();
      const tests = station ? rows.filter(x => /^DSV\b/i.test(x.a.wbs || '') && /hydro test/i.test(name(x)) && name(x).toUpperCase().split(/[^A-Z0-9]+/).includes(station)) : [];
      t.hold = { activity: name(following), testEnd: tests.length === 1 ? tests[0].end : null, at: gap(cursor, holds[0].start) - before.filter(x => wait(x) && x.start < holds[0].start).reduce((n, r) => n + r.a.dur, 0), release: plus(holds[0].end, 1) };
    }
    t.hydro = total(hydro); t.lead = gap(cursor, t.lift) - total(wait); cursor = plus(t.finish, 1);
  }
  return { vessel, trips, issues, start: hlv[0].start, end: hlv.at(-1)!.end, tail: gap(trips.at(-1)!.finish, hlv.at(-1)!.end), standby: hlv.filter(x => /^standby/i.test(name(x))).reduce((n, x) => n + x.a.dur, 0), fixed: hlv.filter(x => /^standby/i.test(name(x)) && !wait(x) && !hydro(x)).reduce((n, x) => n + x.a.dur, 0) };
}
export function solveLiftCycle(model: any, { mc = {}, early = false, handover = {}, delay = 0 }: { mc?: Record<string, string>; early?: boolean; handover?: Record<string, string>; delay?: number } = {}): { results: any[]; standby: number; end: string; overlaps: string[] } {
  if (!model?.trips?.length || !Number.isInteger(delay) || delay < 0 || delay > 365) throw Error('Check campaign and return delay.');
  const results: any[] = [], ends = new Map<string, string>(), windows: any[] = [], overlaps: string[] = []; let cursor = model.start!, standby = model.fixed!;
  for (const t of model.trips) {
    if (t.previous && !ends.has(t.previous)) throw Error('Check barge order.');
    const release = handover[t.id] || t.hold?.release;
    if (release && !valid(release)) throw Error('Check handover date.');
    if (t.hold && t.hold.testEnd && release && release <= t.hold.testEnd) overlaps.push(t.hold.activity + ': proposed release ' + release + ' requires a revised diving sequence. The source hydro test ends ' + t.hold.testEnd + '.');
    const held = t.hold && release ? Math.max(0, gap(plus(cursor, t.hold.at), release)) : 0;
    const ready = plus(cursor, (t.lead || 0) - (t.hydro || 0) + held);
    let next = t.previous ? plus(ends.get(t.previous)!, 1 + t.turn + delay) : plus(t.mobilized, t.turn);
    const loads = t.loads.map((l: LiftCycleLoad, i: number) => {
      const date = mc[l.id]; if (date && !valid(date)) throw Error('Check completion date.');
      const floor = date ? plus(date, 1) : l.start;
      const movable = early && date;
      const limit = movable ? floor : later(floor, l.start);
      const available = !i && !t.previous && movable ? limit : next;
      const start = later(limit, available), end = plus(start, l.days - 1);
      const driver = available > limit ? (i ? 'Same barge transfer' : t.previous ? 'Barge return' : 'Mobilization') : date && floor === limit ? 'MC + 1' : 'Chart date';
      next = plus(start, l.offset);
      const row = { ...l, source: l.start, start, end, driver, available, mc: date || '', barge: t.barge, site: t.site };
      for (const w of windows) if (w.barge !== t.barge && w.start <= end && w.end >= start) overlaps.push(`${w.site} / ${t.site}: concurrent loadouts ${later(w.start, start)} to ${w.end < end ? w.end : end}. Confirm berth capacity.`);
      windows.push(row); return row;
    });
    const lift = later(ready, next), finish = plus(lift, t.work - 1), idle = gap(ready, lift);
    standby += idle + held; cursor = plus(finish, 1); ends.set(t.id, finish);
    results.push({ ...t, loads, ready, held, arrival: next, lift, finish, idle, bargeWait: gap(next, lift), mob: t.previous ? null : plus(loads[0].start, -t.turn) });
  }
  return { results, standby, end: plus(cursor, (model.tail || 0) - 1), overlaps };
}
