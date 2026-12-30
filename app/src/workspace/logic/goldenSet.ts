// A seeded, synthetic Spider-shaped dataset with the STRUCTURE of the golden "House A scenario 1" fixture of the Spider PRD (section 20.1):
// 31 items (23 activities incl. 2 hammocks + 8 milestones), 37 links (32 FS / 2 SS / 3 FF), 7 resources, 46 assignments, calendar Mon-Fri
// 08:00-12:00 / 13:00-17:00, start 01/06/2009 08:00, finish 22/09/2009 17:00 = 82 working days, hammocks of 62 and 34 days with 1,984 and 816 resource-hours,
// resource-hours A 4,208 / B 6,248 / C 1,264. No vendor text or data: names are generic, the numbers are DESIGNED here (hand-computed in
// test-ws-c10.mjs) so the acceptance runner (F08) has a golden dataset that always runs; the real file, when the owner loads it, is scored by
// the same checks. The seed only shuffles the row order of the export (same seed = same bytes); every check must be order independent.
//
//   houseALike(seed = 20090601)  -> Spider JSON object (spiderToProject reads it)
//   GOLDEN_EXPECTED_DATES           -> { code: { s, f } } start / finish as UTC wall-clock ms, computed here by a plain working-day count
//                                      (independent of the engine under test)
//   goldenText(seed)                -> the same as pretty JSON text (download)

export interface GoldenExpectedSpan {
  s: number;
  f: number;
}

const p2 = (n: number): string => String(n).padStart(2, '0');
const sd = (ms: number): string => { const d = new Date(ms); return `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${p2(d.getUTCFullYear() % 100)}  ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00`; };
const DAY0 = Date.UTC(2009, 5, 1); // Monday 01/06/2009
const H8 = 8 * 3600000;
// the date of working day n (0 = the start day), Mon-Fri, no holidays
const workDay = (n: number): number => { const w = Math.floor(n / 5), r = n % 5; return DAY0 + (w * 7 + r) * 86400000; };
const startAt = (e: number): number => workDay(e) + H8;                  // 08:00 of working day e
const finishAt = (f: number): number => workDay(f - 1) + 9 * 3600000 + 8 * 3600000; // 17:00 of working day f - 1

// [code, name, days]
const ACT: ReadonlyArray<readonly [string, string, number]> = [
  ['a1', 'Site preparation', 8], ['a2', 'Foundations', 12], ['a3', 'Structure', 10], ['a4', 'Roof', 14], ['a5', 'Services', 10], ['a6', 'Finishes', 12], ['a7', 'Handover works', 16],
  ['b1', 'Work package 1', 5], ['b2', 'Work package 2', 8], ['b3', 'Work package 3', 6], ['b4', 'Work package 4', 6], ['b5', 'Work package 5', 7], ['b6', 'Work package 6', 9], ['b7', 'Work package 7', 11],
  ['b8', 'Work package 8', 6], ['b9', 'Work package 9', 8], ['b10', 'Work package 10', 3], ['b11', 'Work package 11', 4], ['b12', 'Work package 12', 7], ['b13', 'Work package 13', 9], ['b14', 'Work package 14', 12],
];
const MS: ReadonlyArray<readonly [string, string]> = [['M0', 'Start'], ['M1', 'Site ready'], ['M2', 'Structure complete'], ['M3', 'Services in'], ['M4', 'Finishes done'], ['M5', 'Package 14 done'], ['M6', 'Package 9 done'], ['M7', 'End']];
const HAM: ReadonlyArray<readonly [string, string, number]> = [['H1', 'Supervision', 4], ['H2', 'Quality control', 3]]; // code, name, units booked on the hammock span
// FS links, then the SS and FF ones
const FS = 'M0>a1 a1>a2 a2>a3 a3>a4 a4>a5 a5>a6 a6>a7 a7>M7 a1>b1 b1>b2 b2>b3 b3>a4 a2>b4 b4>b5 b5>a5 a3>b6 b6>b7 b7>a6 a4>b8 b8>b9 b9>a7 b10>b11 b11>a2 a5>b12 a5>b13 b13>b14 a1>M1 a3>M2 a5>M3 a6>M4 b14>M5 b9>M6'.split(' ');
const SS = ['a3>H1', 'a3>H2'], FF = ['a6>b12', 'a7>H1', 'a5>H2'];
// resource-days (days x units) per activity and class, resources of a class rotate per activity: "act:C4,B2;..."
const ASG = 'a1:C4,B2;a2:C1,A4;a3:B2,A2;a4:B4,B2;a5:B3,B4,B2;a6:B4,A4;a7:A4,B2;b1:A4,C3;b2:A4,C2;b3:B3,A4;b4:B4,B2;b5:B4,B2;b6:A4,B2;b7:A4,C3;b8:C2,B3,C1;b9:B2,A2;b10:B4,C2;b11:B2,A2;b12:C2,A4;b13:A4,B3;b14:B4,C1';
export const GOLDEN_RESOURCES: Record<string, string[]> = { A: ['RA1', 'RA2'], B: ['RB1', 'RB2', 'RB3'], C: ['RC1', 'RC2'] };

// forward pass on whole working days: FS, SS and FF with no lag (the activity keeps its duration; a FF pushes the start)
function schedule(): { es: Record<string, number>; ef: Record<string, number> } {
  const dur: Record<string, number> = Object.fromEntries([...ACT.map(a => [a[0], a[2]]), ...MS.map(m => [m[0], 0]), ...HAM.map(h => [h[0], 0])]);
  const preds: Record<string, Array<[string, 'FS' | 'SS' | 'FF']>> = {};
  const add = (list: string[], type: 'FS' | 'SS' | 'FF') => list.forEach(s => { const [p, q] = s.split('>'); (preds[q] = preds[q] || []).push([p, type]); });
  add(FS, 'FS'); add(SS, 'SS'); add(FF, 'FF');
  const es: Record<string, number> = {}, ef: Record<string, number> = {};
  const done = (n: string): boolean => es[n] != null;
  const place = (n: string): void => {
    if (done(n)) return;
    let s = 0, f: number | null = null;
    for (const [p, t] of preds[n] || []) { place(p); if (t === 'FS') s = Math.max(s, ef[p]); else if (t === 'SS') s = Math.max(s, es[p]); else f = Math.max(f == null ? 0 : f, ef[p]); }
    const hammock = n[0] === 'H';
    if (hammock) { // a hammock spans from its SS predecessor's start to its FF predecessor's finish
      const ss = (preds[n] || []).filter(x => x[1] === 'SS').map(x => es[x[0]]), ff = (preds[n] || []).filter(x => x[1] === 'FF').map(x => ef[x[0]]);
      es[n] = Math.min(...ss); ef[n] = Math.max(...ff); return;
    }
    es[n] = s; ef[n] = s + dur[n];
    if (f != null && ef[n] < f) { ef[n] = f; es[n] = f - dur[n]; }
  };
  Object.keys(dur).forEach(place);
  return { es, ef };
}
const SCH = schedule();
export const GOLDEN_DAYS: { span: number; hammock: Record<string, number> } = { span: Math.max(...Object.values(SCH.ef)), hammock: { H1: SCH.ef.H1 - SCH.es.H1, H2: SCH.ef.H2 - SCH.es.H2 } };
export const GOLDEN_EXPECTED_DATES: Record<string, GoldenExpectedSpan> = Object.fromEntries(Object.keys(SCH.es).map(n => {
  const ms = n[0] === 'M';
  // a milestone with a predecessor sits at that predecessor's finish (17:00 of the last working day), the first one at the project start
  const t = ms ? (SCH.es[n] === 0 ? startAt(0) : finishAt(SCH.es[n])) : 0;
  return [n, ms ? { s: t, f: t } : { s: startAt(SCH.es[n]), f: finishAt(SCH.ef[n]) }];
}));

function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shuffled = <T,>(arr: T[], r: () => number): T[] => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function houseALike(seed = 20090601): Record<string, any> {
  const r = rng(seed);
  const E = GOLDEN_EXPECTED_DATES;
  const WK = { Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' };
  const row = (code: string, name: string, dph: string, extra: Record<string, string> = {}) => ({ Code: code, Name: name, Calen: 'CAL', DPH: dph, AsapStart: sd(E[code].s), AsapFin: sd(E[code].f), ...extra });
  const activities = [
    ...ACT.map(([c, n, d]) => row(c, n, 'Duration', { DurPlan: String(d * 8) })),
    ...MS.map(([c, n]) => row(c, n, 'Milestone')),
    ...HAM.map(([c, n]) => row(c, n, 'Hammock', { DurPlan: String(GOLDEN_DAYS.hammock[c] * 8) })),
  ];
  const typeName: Record<'FS' | 'SS' | 'FF', string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish' };
  const linkGroups: Array<[string[], 'FS' | 'SS' | 'FF']> = [[FS, 'FS'], [SS, 'SS'], [FF, 'FF']];
  const links = linkGroups.flatMap(([list, t]) => list.map(s => { const [p, q] = s.split('>'); return { PredCode: p, SuccCode: q, TypeSF: typeName[t], LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' }; }));
  const resources = Object.values(GOLDEN_RESOURCES).flat().map(code => ({ Code: code, Name: 'Resource ' + code, Number: '10', Calen: 'CAL' }));
  const assigns: Array<{ OperCode: string; ResCode: string; Number: string; Load: string }> = [];
  for (const spec of ASG.split(';')) {
    const [a, list] = spec.split(':'), used: Record<string, number> = {};
    for (const x of list.split(',')) {
      const cls = x[0], n = +x.slice(1), pool = GOLDEN_RESOURCES[cls], k = used[cls] = (used[cls] || 0);
      used[cls]++;
      assigns.push({ OperCode: a, ResCode: pool[k % pool.length], Number: String(n), Load: '100' });
    }
  }
  HAM.forEach(([c, , n], i) => assigns.push({ OperCode: c, ResCode: i === 0 ? 'RB1' : 'RA1', Number: String(n), Load: '100' }));
  return {
    project: { Code: 'CF-S1-SYN', Name: 'House A s1 (synthetic stand-in)', CurTime: String(DAY0 / 1000) },
    weeks: [{ Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...WK }],
    days: [2, 3, 4, 5, 6].flatMap(n => [{ WeekCode: 'W5', DayNumber: String(n), Start: '8:00', Fin: '12:00' }, { WeekCode: 'W5', DayNumber: String(n), Start: '13:00', Fin: '17:00' }]),
    calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...WK }],
    excepts: [], calendarsExcepts: [],
    obsCont: [{ Calen: 'CAL', AsapStart: sd(startAt(0)), AsapFin: sd(finishAt(GOLDEN_DAYS.span)), DurPlan: String(GOLDEN_DAYS.span * 8) }],
    activities: shuffled(activities, r), links: shuffled(links, r), resources: shuffled(resources, r), assigns: shuffled(assigns, r),
  };
}
export const goldenText = (seed?: number): string => JSON.stringify(houseALike(seed), null, 1);
