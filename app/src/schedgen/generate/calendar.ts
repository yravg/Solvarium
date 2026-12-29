// SchedGen calendar: the work week of the industry (or the spec), fixed-date public holidays of a region and weather downtime in the wet / winter
// season, as one engine calendar (makeCalendar with non-working exception days). Pure; the RNG decides which season days are lost.
//
// Contract
//   REGIONS                                   { id: { label, week?, holidays: ['MM-DD'], season: [month 0..11] } }
//   dayIndex(startIso, iso) / isoOf(startIso, day)
//   buildCalendar({ start, week, hours, region, weather, horizon, rng }) -> engine calendar 'SG1' + { hoursPerDay, holidays: n, weatherDays: n }
import { makeCalendar } from '../../engine/engine.js';
import { wasmSchedgenCalendarScan } from '../../engine/analysisWasmBridge.ts';
import type { Rng } from '../rng.ts';

export interface RegionDef {
  label: string;
  week?: number[];
  holidays: string[];
  season: number[];
}

export interface BuildCalendarOptions {
  start: string;
  week?: number[];
  hours: number;
  region?: string;
  weather?: number;
  horizon: number;
  rng: Rng;
}

export const REGIONS: Record<string, RegionDef> = {
  generic: { label: 'Generic (fixed-date holidays)', holidays: ['01-01', '12-25', '12-26'], season: [11, 0, 1] },
  uk: { label: 'United Kingdom', holidays: ['01-01', '12-25', '12-26'], season: [10, 11, 0, 1] },
  us: { label: 'United States', holidays: ['01-01', '06-19', '07-04', '11-11', '12-25'], season: [11, 0, 1] },
  id: { label: 'Indonesia', holidays: ['01-01', '05-01', '06-01', '08-17', '12-25'], season: [10, 11, 0, 1, 2] },
  br: { label: 'Brazil', holidays: ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'], season: [11, 0, 1, 2] },
  au: { label: 'Australia', holidays: ['01-01', '01-26', '04-25', '12-25', '12-26'], season: [5, 6, 7] },
  me: { label: 'Middle East (Sunday to Thursday)', week: [1, 1, 1, 1, 0, 0, 1], holidays: ['12-02'], season: [6, 7] },
  ns: { label: 'North Sea (offshore)', holidays: ['12-25', '01-01'], season: [10, 11, 0, 1, 2] },
};
const DAY = 864e5;
export const dayIndex = (start: string, iso: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / DAY);
export const isoOf = (start: string, day: number): string => new Date(Date.parse(start + 'T00:00:00Z') + day * DAY).toISOString().slice(0, 10);

const REGION_PACKED_CACHE = new Map<string, { holMd: Uint16Array; seasonMask: number }>();

function packedRegion(regionKey: string, r: RegionDef) {
  let cached = REGION_PACKED_CACHE.get(regionKey);
  if (cached) return cached;
  const holMd = new Uint16Array(r.holidays.length);
  for (let i = 0; i < r.holidays.length; i++) {
    const [mStr, dStr] = r.holidays[i].split('-');
    holMd[i] = (+mStr) * 100 + (+dStr);
  }
  let seasonMask = 0;
  for (const m of r.season) seasonMask |= 1 << m;
  cached = { holMd, seasonMask };
  REGION_PACKED_CACHE.set(regionKey, cached);
  return cached;
}

export function buildCalendar({ start, week, hours, region = 'generic', weather = 0, horizon, rng }: BuildCalendarOptions): any {
  const regKey = REGIONS[region] ? region : 'generic';
  const R = REGIONS[regKey], wk = (R.week && week === undefined ? R.week : week || R.week || [1, 1, 1, 1, 1, 0, 0]).map(x => (x ? 1 : 0));
  const startMs = Date.parse(start + 'T00:00:00Z');
  const day0 = (new Date(startMs).getUTCDay() + 6) % 7;
  const off = new Set<number>();
  let holidays = 0, weatherDays = 0;

  const { holMd, seasonMask } = packedRegion(regKey, R);
  const wkU8 = Uint8Array.from(wk);
  const scanned = wasmSchedgenCalendarScan(Math.round(startMs / DAY), wkU8, day0, holMd, seasonMask, weather, horizon);
  if (scanned) {
    holidays = scanned[0];
    const nHol = scanned[1];
    const nWx = scanned[2];
    for (let i = 0; i < nHol; i++) off.add(scanned[3 + i]);
    if (weather > 0 && nWx > 0) {
      const thresh = Math.min(0.6, weather * 2.5);
      const wxStart = 3 + nHol;
      for (let i = 0; i < nWx; i++) {
        if (rng.next() < thresh) {
          off.add(scanned[wxStart + i]);
          weatherDays++;
        }
      }
    }
  } else {
    for (let t = 0; t <= horizon + 1; t++) {
      const d = new Date(startMs + t * DAY), md = d.toISOString().slice(5, 10);
      if (R.holidays.includes(md)) { if (wk[(day0 + t) % 7]) holidays++; off.add(t); continue; }
      if (weather > 0 && R.season.includes(d.getUTCMonth()) && wk[(day0 + t) % 7] && rng.next() < Math.min(0.6, weather * 2.5)) { off.add(t); weatherDays++; }
    }
  }
  const name = wk.filter(Boolean).length + '-day week, ' + hours + ' h' + (holidays ? ', ' + R.label + ' holidays' : '') + (weatherDays ? ', weather allowance' : '');
  return { ...makeCalendar('SG1', name, wk, day0, horizon, { nonWorkDays: off }), hoursPerDay: hours, holidays, weatherDays, region };
}
