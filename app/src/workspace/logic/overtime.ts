// Overtime rules and pay tiers (F57, SP-07-06, SP-20-15). Pure; no imports from the c05 model (resModel imports THIS file to scale assignment cost).
//
//   rule (ext.F57.ot) = { tiers: [{ comp: '*' | cost component name, from: 'HH:MM', to: 'HH:MM' (24:00 allowed), days: [0..6] Mon-first, pct }],
//                         weekly: { regular: hours per week, pct }   hours beyond `regular` in a week pay at least `pct` (0 = off),
//                         applies: 'cost' | 'cost-time' }
//   An hour of work pays   base x (1 + pct / 100)   where pct = the largest pct of the tiers that cover its day and clock time (tiers do NOT add up), or the
//   weekly pct when the hour is beyond the regular week hours and that is larger. A tier with from = 00:00, to = 24:00 and days = [5, 6] is "weekend +100 %".
//
// What the rule does to the project (stated, not hidden): COST. The cost of an assignment is scaled by the factor the rule gives for the calendar the activity
// works on (calendarFactor: the share of the calendar's working hours that fall in a tier). The Spider calendars carry the real shifts (8-12 + 13-17), the day
// grid's built-in calendars are 08:00-16:00 on their working weekdays. 'cost-time' (overtime also lengthens working time): the cost is then taken over the
// calendar EXTENDED by the tier windows (extendShifts), and timeFactor() says how much faster the work goes; periods.js applyOvertimeTime() writes that into the durations.
export interface OvertimeTier {
  comp: string;
  from: string;
  to: string;
  days: number[];
  pct: number;
  label: string;
}

export interface OvertimeRule {
  tiers: OvertimeTier[];
  weekly: { regular: number; pct: number };
  applies: 'cost' | 'cost-time';
}

export interface OvertimeSegment {
  day: number;
  from: string;
  to: string;
}

export interface PayBreakdownLine {
  day: number;
  from: string;
  to: string;
  hours: number;
  pct: number;
  amount: number;
}

export interface PayBreakdownResult {
  hours: number;
  base: number;
  surcharge: number;
  total: number;
  raw: { base: number; sur: number };
  lines: PayBreakdownLine[];
}

const hm = (s: unknown): number | null => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s)); if (!m || +m[2] > 59 || +m[1] > 24 || (+m[1] === 24 && +m[2] > 0)) return null; return +m[1] * 60 + +m[2]; };
export const fmtMin = (m: number): string => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

export function normalizeRule(r: any): OvertimeRule {
  const x = r || {};
  return {
    tiers: (x.tiers || []).map((t: any) => ({ comp: t.comp || '*', from: t.from || '00:00', to: t.to || '24:00', days: (t.days && t.days.length ? t.days : [0, 1, 2, 3, 4, 5, 6]).map(Number), pct: Number(t.pct) || 0, label: t.label || '' })),
    weekly: { regular: Number(x.weekly && x.weekly.regular) > 0 ? Number(x.weekly.regular) : 40, pct: Number(x.weekly && x.weekly.pct) || 0 },
    applies: x.applies === 'cost-time' ? 'cost-time' : 'cost',
  };
}
/** validate a tier: null or 'time' | 'order' | 'days' | 'pct' */
export function checkTier(t: any): 'time' | 'order' | 'days' | 'pct' | null {
  const a = hm(t.from), b = hm(t.to);
  if (a == null || b == null) return 'time';
  if (b <= a) return 'order';
  if (!Array.isArray(t.days) || !t.days.length || t.days.some((d: number) => !(d >= 0 && d <= 6))) return 'days';
  if (!(Number.isFinite(+t.pct) && +t.pct >= 0)) return 'pct';
  return null;
}

/** the tier surcharge (percent) of one minute of one weekday for a cost component */
function tierPct(rule: OvertimeRule, comp: string, day: number, minute: number): number {
  let best = 0;
  for (const t of rule.tiers) {
    if (t.comp !== '*' && t.comp !== comp) continue; // a tier names a cost component, or '*' for all of them
    if (!t.days.includes(day)) continue;
    const a = hm(t.from), b = hm(t.to);
    if (a != null && b != null && minute >= a && minute < b && t.pct > best) best = t.pct;
  }
  return best;
}
// the minute boundaries where a day's pct can change (tier edges)
const edges = (rule: OvertimeRule): number[] => [...new Set(rule.tiers.flatMap(t => [hm(t.from), hm(t.to)]).filter((x): x is number => x != null))];

/**
 * Pay for a week of work.  segments: [{ day: 0..6 (Mon-first), from: 'HH:MM', to: 'HH:MM' }] in time order within the week; rate = base per hour.
 * -> { hours, base, surcharge, total, lines: [{ day, from, to, hours, pct, amount }] } (lines are the pieces after splitting at tier edges and at the weekly threshold)
 */
export function payBreakdown(segments: OvertimeSegment[], rate: number, rule: any, comp = '*'): PayBreakdownResult {
  const r = normalizeRule(rule), E = edges(r), lines: PayBreakdownLine[] = [];
  let cum = 0, base = 0, sur = 0, hours = 0;
  const regularMin = r.weekly.regular * 60;
  const sorted = [...segments].sort((a, b) => a.day - b.day || (hm(a.from) ?? 0) - (hm(b.from) ?? 0));
  for (const s of sorted) {
    const a = hm(s.from), b = hm(s.to);
    if (a == null || b == null || b <= a) continue;
    const cuts = [a, b, ...E.filter(e => e > a && e < b)];
    const pts = [...new Set(cuts)].sort((x, y) => x - y);
    for (let i = 0; i + 1 < pts.length; i++) {
      let from = pts[i], to = pts[i + 1];
      while (from < to) {
        // split at the weekly threshold
        let seg = to - from;
        if (cum < regularMin && cum + seg > regularMin && r.weekly.pct > 0) seg = regularMin - cum;
        const t = tierPct(r, comp, s.day, from), over = r.weekly.pct > 0 && cum >= regularMin ? r.weekly.pct : 0, pct = Math.max(t, over);
        const h = seg / 60, b0 = h * rate, add = b0 * pct / 100;
        base += b0; sur += add; hours += h; cum += seg;
        lines.push({ day: s.day, from: fmtMin(from), to: fmtMin(from + seg), hours: h, pct, amount: b0 + add });
        from += seg;
      }
    }
  }
  const round = (x: number): number => Math.round(x * 100) / 100;
  return { hours, base: round(base), surcharge: round(sur), total: round(base + sur), raw: { base, sur }, lines };
}

/** The factor a rule puts on cost for a calendar: sum of hours x (1 + pct) over the calendar's weekly shifts / sum of hours. shifts: [7 x [[startMin, endMin]]] Mon-first. */
export function calendarFactor(rule: any, shifts: Array<Array<[number, number]>>, comp = '*'): number {
  const r = normalizeRule(rule);
  if (!r.tiers.length && !(r.weekly.pct > 0)) return 1;
  const segs: OvertimeSegment[] = [];
  shifts.forEach((list, day) => { for (const [s, e] of list || []) if (e > s) segs.push({ day, from: fmtMin(s), to: fmtMin(Math.min(e, 1440)) }); });
  if (!segs.length) return 1;
  const pay = payBreakdown(segs, 1, r, comp);
  return pay.hours > 0 ? (pay.raw.base + pay.raw.sur) / pay.hours : 1;
}

/**
 * The week's shifts with the tier windows added on the days the calendar already works (a tier lengthens a working day, it never opens a day off), merged.
 * ASSUMED: the Spider docs do not say how "applied to working time" extends the day; every tier window counts as overtime hours, whatever its cost component.
 */
export function extendShifts(rule: any, shifts: Array<Array<[number, number]>>): Array<Array<[number, number]>> {
  const r = normalizeRule(rule);
  return shifts.map((list, day) => {
    if (!(list && list.length)) return [];
    const all: Array<[number, number]> = [...list.map(([a, b]): [number, number] => [a, b]), ...r.tiers.filter(t => t.days.includes(day)).map((t): [number, number] => [hm(t.from) ?? 0, hm(t.to) ?? 0])].sort((x, y) => x[0] - y[0]);
    const out: Array<[number, number]> = [];
    for (const [a, b] of all) { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); }
    return out;
  });
}
const weekMin = (shifts: Array<Array<[number, number]>>): number => shifts.reduce((s, l) => s + (l || []).reduce((q, [a, b]) => q + Math.max(0, b - a), 0), 0);
/** working hours of the extended week / working hours of the plain week: 50 h against 40 h = 1.25 (1 when there is nothing to extend) */
export function timeFactor(rule: any, shifts: Array<Array<[number, number]>>): number {
  const base = weekMin(shifts);
  return base > 0 ? weekMin(extendShifts(rule, shifts)) / base : 1;
}
