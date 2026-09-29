// Shared fixture for the forensic suites (test:history, test:revision-diff, test:halfstep, test:tia):
// the Riverside demo network as an engine project (Std 5d, Site 6d, Curing 7d; day 0 = Mon 15/07/2024).
import * as E from '../src/engine/engine.js';
import { RIVERSIDE } from '../src/analysis/demo/riverside.js';
import { cloneProject } from '../src/analysis/forensics/rev.js';

export let fails = 0;
export const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
export const done = (name) => { console.log(fails ? `\n${name}: ${fails} failed` : `\n${name}: all passed`); process.exit(fails ? 1 : 0); };

const H = 320;
export function riverside() {
  const cal = (id, week) => E.makeCalendar(id, id, week, 0, H);
  return {
    key: 'riverside', name: 'Riverside · 30', unit: 'd', horizon: H, defaultCal: 'Std',
    calendars: { Std: cal('Std', [1, 1, 1, 1, 1, 0, 0]), Site: cal('Site', [1, 1, 1, 1, 1, 1, 0]), Curing: cal('Curing', [1, 1, 1, 1, 1, 1, 1]) },
    resources: [], activities: RIVERSIDE.activities.map(a => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, cal: a.cal, preds: a.preds.map(p => ({ ...p })), req: {} })),
    dataDate: 0,
  };
}
export const rev = (label, project, options = { retainedLogic: true }, startDate = '2024-07-15') => ({ label, project, startDate, options });
export const edit = (p, fn) => { const q = cloneProject(p); fn(q, id => q.activities.find(a => a.id === id)); return q; };
export const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
