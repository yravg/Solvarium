// F156 vessel utilisation and F157 SIMOPS windows (XLG-234, boards 18-19; Rust port engine-rs crate solvarium-xlg, module vessels).
// Both read the output of tracks.js vesselTracks, so the numbers are the ones the Vessel movement map shows. Pure: no Date, no DOM.
//
// vesselUtilisation({ tracks, period = 7, rates = {} }) -> { periods: [{ from, to }], vessels: [{ id, periods: [Use], total }] }
//   tracks.vessels[].days (one per day from the same first day); period = days per column (integer >= 1); periods cover the days
//   from the first day, the last one may be short; from / to = engine days, to inclusive.
//   Day state: work = 'work'; transit = 'transit'; standby = 'idle' between the vessel's first and last work day (on hire, waiting);
//   idle = 'idle' before its first or after its last work day, or a vessel that never works (off hire).
//   Use = { work, transit, standby, idle, days, pct: { work, transit, standby, idle } }, pct = 100 x n / days rounded to 0.1.
//   total = Use over every day plus onHire = work + transit + standby, workPct = 100 x work / onHire rounded to 0.1 (0 when onHire is 0)
//   and cost = onHire x rates[id] (the day rate; 0 when none).
// simopsWindows(simops) -> [{ id, platform, from, to, days, kind, vessels, standby }]
//   tracks.simops platform-days joined into windows: the same platform, kind, working and standby vessels on consecutive days.
//   Sorted by from, then the order the windows open (the simops order: by day, then platforms order); id = S01, S02, ...; to inclusive.
// Refusals (Error): period not an integer >= 1, a rate that is not a number, simops days not integers.

const r1 = (x) => Math.round(x * 10) / 10;
const STATES = ['work', 'transit', 'standby', 'idle'];
const use = (n, days) => ({ ...n, days, pct: Object.fromEntries(STATES.map(s => [s, days ? r1((100 * n[s]) / days) : 0])) });

export function vesselUtilisation({ tracks, period = 7, rates = {} }) {
  if (!Number.isInteger(period) || period < 1) throw new Error('period must be an integer >= 1');
  const vs = (tracks && tracks.vessels) || [], n = vs.reduce((m, v) => Math.max(m, v.days.length), 0), d0 = n ? vs.find(v => v.days.length).days[0].day : 0;
  const periods = [];
  for (let k = 0; k < n; k += period) periods.push({ from: d0 + k, to: d0 + Math.min(n, k + period) - 1 });
  const vessels = vs.map(v => {
    const rate = rates[v.id] ?? 0;
    if (typeof rate !== 'number' || !Number.isFinite(rate)) throw new Error(`rate of ${v.id} must be a number`);
    const w = v.days.map(x => x.state === 'work'), first = w.indexOf(true), last = w.lastIndexOf(true);
    const state = (x, i) => (x.state !== 'idle' ? x.state : first >= 0 && i > first && i < last ? 'standby' : 'idle');
    const count = (lo, hi) => { const c = { work: 0, transit: 0, standby: 0, idle: 0 }; for (let i = lo; i < hi && i < v.days.length; i++) c[state(v.days[i], i)]++; return c; };
    const ps = periods.map(p => { const c = count(p.from - d0, p.to - d0 + 1); return use(c, STATES.reduce((s, k) => s + c[k], 0)); });
    const t = use(count(0, v.days.length), v.days.length), onHire = t.work + t.transit + t.standby;
    return { id: v.id, periods: ps, total: { ...t, onHire, workPct: onHire ? r1((100 * t.work) / onHire) : 0, cost: onHire * rate } };
  });
  return { periods, vessels };
}

export function simopsWindows(simops = []) {
  const wins = [], open = new Map();
  for (const s of simops) {
    if (!Number.isInteger(s.day)) throw new Error('simops day must be an integer');
    const key = [s.platform, s.kind, s.vessels.join('+'), s.standby.join('+')].join('|'), w = open.get(key);
    if (w && w.to === s.day - 1) { w.to = s.day; w.days++; continue; }
    const nw = { id: '', platform: s.platform, from: s.day, to: s.day, days: 1, kind: s.kind, vessels: s.vessels.slice(), standby: s.standby.slice() };
    wins.push(nw); open.set(key, nw);
  }
  return wins.map((w, i) => ({ w, i })).sort((a, b) => a.w.from - b.w.from || a.i - b.i).map(({ w }, i) => ({ ...w, id: 'S' + String(i + 1).padStart(2, '0') }));
}
