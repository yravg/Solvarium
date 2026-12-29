// XLG-124..127 Downtime by cause across vessels (board 52). Pure.
// downtimeEvents(rows, { causes }) -> { events, droppedSheets, spellings, unlisted }
//   rows: [{ vessel, date: ISO, from: 'hh:mm', to: 'hh:mm', cause (as reported), critical: 'Y'|'N'|bool, weather: 'Agreed'|'Not agreed'|''|null,
//            platform, source (DPR no.), sheet (summary sheet name, optional), response (Operator response line, kept) }]
//   One event per row; hours from from / to, a 'to' at or before 'from' runs past midnight. Cause -> canonical cause by the cause list, then the
//   alias map (trailing spaces, case, the client's name for the Operator), then keywords (unlisted, flagged). Group -> account: Weather and
//   Operator causes go to the Operator, Contractor and Equipment causes to the Contractor. Copies of one summary sheet ('DOWNTIME (1)',
//   'DOWNTIME (2)') are read once per vessel. "Agreed" is never decided here: it comes from the row (the Operator response, set by a person).
// downtimeSummary(events, { calendar: { vessel: hours }, reported: { vessel: hours } }) -> campaigns, per day critical / non-critical,
//   claimable standby, balance checks. Hours to 2 decimals, percentages to 0.1.
import { span, h2, r1 } from './fieldUtil.ts';
import { wasmFieldDowntimeSummary } from '../../engine/analysisWasmBridge.ts';

export type DowntimeGroup = 'Weather' | 'Operator' | 'Contractor' | 'Equipment';
export type DowntimeWeatherState = 'agreed' | 'not agreed' | 'open';

export interface DowntimeCauseConfig {
  list: Array<{ cause: string; group: DowntimeGroup }>;
  aliases: Record<string, string>;
}

export interface DowntimeInputRow {
  vessel: string;
  date: string;
  from: string;
  to: string;
  cause: string;
  critical?: boolean | string | number;
  weather?: string | null;
  platform?: string;
  source?: string;
  sheet?: string;
  response?: string;
}

export interface DowntimeEvent {
  vessel: string;
  date: string;
  from: string;
  to: string;
  min: number;
  hours: number;
  reported: string;
  cause: string;
  group: DowntimeGroup;
  account: string;
  critical: boolean;
  weather: DowntimeWeatherState | null;
  platform: string;
  source: string;
  response: string;
  unlisted: boolean;
}

export const GROUPS: DowntimeGroup[] = ['Weather', 'Operator', 'Contractor', 'Equipment'];
const ACCOUNT: Record<DowntimeGroup, string> = { Weather: 'Operator', Operator: 'Operator', Contractor: 'Contractor', Equipment: 'Contractor' };
export const DEFAULT_CAUSES: DowntimeCauseConfig = {
  list: ([['WEATHER', 'Weather'], ['STAND BY - CPY', 'Weather'], ['OPERATOR STANDBY', 'Operator'], ['STAND BY - CTR', 'Contractor'], ['EQUIPMENT', 'Equipment'],
    ['BREAKDOWN ROV', 'Equipment'], ['TENSIONER', 'Equipment'], ['WELDING REPAIR', 'Contractor'], ['ANCHOR HANDLING', 'Contractor']] as Array<[string, DowntimeGroup]>).map(([cause, group]) => ({ cause, group })),
  aliases: { 'OPR B': 'OPERATOR STANDBY', 'OPERATOR B': 'OPERATOR STANDBY', 'STANDBY - CPY': 'STAND BY - CPY' },
};
const KEYWORDS: Array<[RegExp, DowntimeGroup]> = [[/WEATHER|\bWOW\b|\bHS\b|SWELL/, 'Weather'], [/STAND ?BY.*(CPY|COMPANY|OPERATOR|CLIENT)|OPERATOR|PERMIT/, 'Operator'],
  [/BREAKDOWN|EQUIPMENT|TENSIONER|CRANE|\bROV\b|WINCH|FAULT/, 'Equipment']];
const norm = (s: unknown): string => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
const flagY = (v: unknown): boolean => v === true || /^(y|yes|1|true)$/i.test(String(v == null ? '' : v).trim());
function weatherFlag(v: unknown): DowntimeWeatherState {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (!t) return 'open';
  if (/^(not|n\b|no\b|disagree)/.test(t)) return 'not agreed';
  if (/^(agreed|y|yes|a)$/.test(t)) return 'agreed';
  return 'open';
}

/** raw cause -> { cause, group, unlisted } */
export function mapCause(raw: unknown, causes: DowntimeCauseConfig = DEFAULT_CAUSES): { cause: string; group: DowntimeGroup; unlisted: boolean; parent?: string } {
  const n = norm(raw), byName = new Map(causes.list.map((c) => [norm(c.cause), c]));
  const hit = byName.get(n) || byName.get(norm(causes.aliases[n]));
  if (hit) return { cause: hit.cause, group: hit.group, unlisted: false };
  // a listed cause followed by a detail in brackets or after a space ('WELDING REPAIR (PILE)'), else keywords
  const pre = [...byName.keys()].filter((k) => n.startsWith(k + ' ')).sort((a, b) => b.length - a.length)[0];
  if (pre) { const c = byName.get(pre)!; return { cause: n, group: c.group, unlisted: true, parent: c.cause }; }
  const kw = KEYWORDS.find(([re]) => re.test(n));
  return { cause: n, group: kw ? kw[1] : 'Contractor', unlisted: true };
}

export function downtimeEvents(rows: DowntimeInputRow[], { causes = DEFAULT_CAUSES }: { causes?: DowntimeCauseConfig } = {}) {
  // one copy per summary-sheet stem and vessel: 'DOWNTIME (2)' is a copy of 'DOWNTIME'
  const stem = (s: unknown): string => String(s || '').replace(/\s*\(\d+\)\s*$/, '').trim().toUpperCase();
  const keep = new Map<string, string>(), droppedSheets: string[] = [];
  for (const r of rows) {
    if (!r.sheet) continue;
    const k = r.vessel + '|' + stem(r.sheet), cur = keep.get(k);
    if (cur == null || String(r.sheet) < cur) keep.set(k, String(r.sheet));
  }
  const events: DowntimeEvent[] = [], spell = new Map<string, string>(), unlisted = new Set<string>(), problems: Array<{ source?: string; reason: string }> = [];
  for (const r of rows) {
    if (r.sheet && keep.get(r.vessel + '|' + stem(r.sheet)) !== String(r.sheet)) { if (!droppedSheets.includes(r.vessel + ' ' + r.sheet)) droppedSheets.push(r.vessel + ' ' + r.sheet); continue; }
    const min = span(r.from, r.to) as number | null;
    if (min == null) { problems.push({ source: r.source, reason: 'time' }); continue; }
    const m = mapCause(r.cause, causes);
    if (String(r.cause) !== m.cause && !m.unlisted) spell.set(String(r.cause), m.cause);
    if (m.unlisted) unlisted.add(m.cause);
    events.push({
      vessel: r.vessel, date: r.date, from: r.from, to: r.to, min, hours: h2(min) as number, reported: String(r.cause), cause: m.cause, group: m.group,
      account: ACCOUNT[m.group], critical: flagY(r.critical), weather: m.group === 'Weather' ? weatherFlag(r.weather) : null,
      platform: r.platform || '', source: r.source || '', response: r.response || '', unlisted: m.unlisted,
    });
  }
  return { events, droppedSheets, problems, spellings: [...spell].map(([raw, cause]) => ({ raw, cause })), unlisted: [...unlisted] };
}

export function downtimeSummary(events: DowntimeEvent[], { calendar = {}, reported = {} }: { calendar?: Record<string, number>; reported?: Record<string, number> } = {}) {
  const vessels = [...new Set(events.map((e) => e.vessel))];
  if (events.length && vessels.length) {
    const vMap = new Map(vessels.map((v, i) => [v, i]));
    const dateList = [...new Set(events.map((e) => e.date))].sort();
    const dMap = new Map(dateList.map((d, i) => [d, i]));
    const vIds = new Uint32Array(events.length);
    const dIds = new Int32Array(events.length);
    const mins = new Float64Array(events.length);
    const gCodes = new Uint8Array(events.length);
    const wCodes = new Uint8Array(events.length);
    const cFlags = new Uint8Array(events.length);
    const resolveByV: Array<Array<{ date: string; from: string; to: string; hours: number; weather: DowntimeWeatherState | null; source: string; response: string }>> = vessels.map(() => []);
    const openByV: Array<Array<{ date: string; from: string; to: string; hours: number; weather: DowntimeWeatherState | null; source: string; response: string }>> = vessels.map(() => []);
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const vi = vMap.get(e.vessel)!;
      vIds[i] = vi;
      dIds[i] = dMap.get(e.date)!;
      mins[i] = e.min;
      gCodes[i] = e.group === 'Weather' ? 0 : e.group === 'Operator' ? 1 : e.group === 'Contractor' ? 2 : 3;
      wCodes[i] = e.weather === 'agreed' ? 1 : e.weather === 'not agreed' ? 2 : e.weather === 'open' ? 3 : 0;
      cFlags[i] = e.critical ? 1 : 0;
      if (e.weather === 'not agreed') resolveByV[vi].push({ date: e.date, from: e.from, to: e.to, hours: e.hours, weather: e.weather, source: e.source, response: e.response });
      else if (e.weather === 'open') openByV[vi].push({ date: e.date, from: e.from, to: e.to, hours: e.hours, weather: e.weather, source: e.source, response: e.response });
    }
    const vCal = new Float64Array(vessels.length);
    const vRep = new Float64Array(vessels.length);
    for (let v = 0; v < vessels.length; v++) {
      vCal[v] = calendar[vessels[v]] || 0;
      vRep[v] = reported[vessels[v]] == null ? NaN : reported[vessels[v]];
    }
    const wr = wasmFieldDowntimeSummary(vIds, dIds, mins, gCodes, wCodes, cFlags, vCal, vRep, vessels.length);
    if (wr) {
      const campaigns = vessels.map((v, i) => {
        const o = i * 20;
        return {
          vessel: v, events: wr[o], calendarH: wr[o + 1], downH: wr[o + 2],
          pctCal: Number.isNaN(wr[o + 3]) ? null : wr[o + 3],
          weatherH: wr[o + 4], pctWeather: Number.isNaN(wr[o + 5]) ? null : wr[o + 5],
          byAccount: { wxAgreed: wr[o + 6], wxOpen: wr[o + 7], operator: wr[o + 8], contractor: wr[o + 9], equipment: wr[o + 10] },
          criticalH: wr[o + 11], nonCriticalH: wr[o + 12],
        };
      });
      const claims = vessels.map((v, i) => {
        const o = i * 20;
        return {
          vessel: v, claimable: wr[o + 13], days: wr[o + 14], notAgreed: wr[o + 15], open: wr[o + 16], toResolve: wr[o + 17],
          resolve: [...resolveByV[i], ...openByV[i]],
        };
      });
      const balance = vessels.map((v, i) => {
        const o = i * 20;
        const rep = reported[v];
        return { vessel: v, sum: wr[o + 18], reported: rep == null ? null : rep, ok: wr[o + 19] !== 0 };
      });
      const perDay: Record<string, Array<{ date: string; critical: number; nonCritical: number }>> = {};
      let p = vessels.length * 20;
      for (let i = 0; i < vessels.length; i++) {
        const nd = wr[p++] | 0;
        const arr: Array<{ date: string; critical: number; nonCritical: number }> = [];
        for (let k = 0; k < nd; k++) {
          arr.push({ date: dateList[wr[p++] | 0], critical: wr[p++], nonCritical: wr[p++] });
        }
        perDay[vessels[i]] = arr;
      }
      return { campaigns, perDay, claims, balance };
    }
  }
  const sum = (list: DowntimeEvent[]): number => list.reduce((a, e) => a + e.min, 0);
  const campaigns = vessels.map((v) => {
    const ev = events.filter((e) => e.vessel === v), down = sum(ev), wx = ev.filter((e) => e.group === 'Weather');
    const by = {
      wxAgreed: h2(sum(wx.filter((e) => e.weather === 'agreed'))) as number, wxOpen: h2(sum(wx.filter((e) => e.weather !== 'agreed'))) as number,
      operator: h2(sum(ev.filter((e) => e.group === 'Operator'))) as number, contractor: h2(sum(ev.filter((e) => e.group === 'Contractor'))) as number, equipment: h2(sum(ev.filter((e) => e.group === 'Equipment'))) as number,
    };
    const cal = calendar[v] || 0;
    return {
      vessel: v, events: ev.length, calendarH: cal, downH: h2(down) as number, pctCal: cal ? (r1(down / 60 / cal * 100) as number) : null, weatherH: h2(sum(wx)) as number, pctWeather: down ? (r1(sum(wx) / down * 100) as number) : null, byAccount: by,
      criticalH: h2(sum(ev.filter((e) => e.critical))) as number, nonCriticalH: h2(sum(ev.filter((e) => !e.critical))) as number,
    };
  });
  const perDay = Object.fromEntries(vessels.map((v) => {
    const days = new Map<string, { date: string; critical: number; nonCritical: number }>();
    for (const e of events) if (e.vessel === v) { const d = days.get(e.date) || { date: e.date, critical: 0, nonCritical: 0 }; d[e.critical ? 'critical' : 'nonCritical'] += e.min; days.set(e.date, d); }
    return [v, [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => ({ date: d.date, critical: h2(d.critical) as number, nonCritical: h2(d.nonCritical) as number }))];
  }));
  const claims = vessels.map((v) => {
    const ev = events.filter((e) => e.vessel === v);
    const claimable = sum(ev.filter((e) => (e.group === 'Weather' && e.weather === 'agreed') || e.group === 'Operator'));
    const notAgreed = ev.filter((e) => e.weather === 'not agreed'), open = ev.filter((e) => e.weather === 'open');
    return {
      vessel: v, claimable: h2(claimable) as number, days: r1(claimable / 60 / 24) as number, notAgreed: h2(sum(notAgreed)) as number, open: h2(sum(open)) as number, toResolve: h2(sum(notAgreed) + sum(open)) as number,
      resolve: [...notAgreed, ...open].map((e) => ({ date: e.date, from: e.from, to: e.to, hours: e.hours, weather: e.weather, source: e.source, response: e.response })),
    };
  });
  const balance = vessels.map((v) => {
    const s = h2(sum(events.filter((e) => e.vessel === v))) as number, rep = reported[v];
    return { vessel: v, sum: s, reported: rep == null ? null : rep, ok: rep == null || Math.abs(rep - s) < 0.005 };
  });
  return { campaigns, perDay, claims, balance };
}
