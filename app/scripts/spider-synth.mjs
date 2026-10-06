// Synthetic Spider-shaped JSON for the Spider tests (test-spider-minute-cpm.mjs builds its own copy; this one is shared by
// test-spider-floats.mjs). 2024-01-01 is a Monday. Calendars: CAL = Mon-Fri 8-12 + 13-17 (8 h a day, the site calendar),
// RC = Mon-Fri 8-16 (a resource calendar: CAL AND RC works 8-12 + 13-16, 7 h a day), C24 = round the clock.
// Resources: R1 on RC, R2 on CAL, R3 without calendar. No client data: every number is made up and hand-computed in the tests.
import { parseSpiderDate } from '../src/io/spider.js';

const p2 = (n) => String(n).padStart(2, '0');
export const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
export const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));

export const BASE = () => ({
  weeks: [
    { Code: '0', Name: 'Blank week' },
    { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'WR', Name: 'Mon-Fri 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'W24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', ...hoursCols([...WK5, 'Sat', 'Sun'], 24) },
  ],
  days: [
    ...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
    ...dayRows('WR', [2, 3, 4, 5, 6], '8:00', '16:00'),
    ...dayRows('W24', [1, 2, 3, 4, 5, 6, 7], '0:00', '24:00'),
  ],
  calendars: [
    { Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) },
    { Code: 'RC', Name: 'Resource 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: 'WR', ...hoursCols(WK5, 8) },
    { Code: 'C24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', WeekCode: 'W24', ...hoursCols([...WK5, 'Sat', 'Sun'], 24) },
  ],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R1', Name: 'Crew on 8-16', Calen: 'RC', Number: '1' }, { Code: 'R2', Name: 'Crew on the site calendar', Calen: 'CAL', Number: '1' }, { Code: 'R3', Name: 'Crew without calendar', Number: '1' }],
  assigns: [],
});
// act(code, hours, extra fields); link(pred, succ, type, lag, lagUnit, lagCal)
export const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
export const link = (pred, succ, type = 'FS', lag = 0, unit = 'Hour', cal = 'CAL') => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[type], LagType: 'Time', ...(lag ? { Lag: String(lag) } : {}), LagUnit: unit, Calen: cal, f_UseInSched: 'Yes', f_ResourLink: 'No' });
export function build({ start = sd(2024, 1, 1, 8), acts, links = [], over = {} }) {
  const d = parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: d ? String(Math.floor(d.getTime() / 1000)) : '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, ...over };
}
