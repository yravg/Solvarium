// QA-11: toXER writes the same dates in every time zone. Callers pass day 0 as a UTC-midnight instant
// (new Date(app.startUTC())), and the importer reads P6 stamps in UTC, so a round trip must not move the
// schedule in zones west of UTC (America/New_York used to export every date one day early).
// Node re-reads process.env.TZ on change, so one process covers several zones.
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const row = (xer, table, field) => {
  const lines = xer.split(/\r?\n/); const t = lines.indexOf('%T\t' + table);
  const f = lines[t + 1].split('\t').slice(1), r = lines[t + 2].split('\t').slice(1);
  return r[f.indexOf(field)];
};

const p = E.buildConstruction(), cpm = E.solveCPM(p);
const ref = {};
for (const tz of ['UTC', 'Asia/Jakarta', 'America/New_York', 'America/Los_Angeles', 'Pacific/Auckland']) {
  process.env.TZ = tz;
  const offH = -new Date(Date.UTC(2024, 0, 1)).getTimezoneOffset() / 60;
  for (const [label, start] of [['UTC Date', new Date(Date.UTC(2024, 0, 1))], ['ISO string', '2024-01-01'], ['ms', Date.UTC(2024, 0, 1)]]) {
    const xer = E.toXER(p, cpm, { cpm, start });
    const ps = row(xer, 'PROJECT', 'plan_start_date'), ts = row(xer, 'TASK', 'early_start_date');
    ok(ps === '2024-01-01 08:00', tz + ' (UTC' + (offH >= 0 ? '+' : '') + offH + ') ' + label + ': plan start 2024-01-01 08:00 (got ' + ps + ')');
    if (!ref[label]) ref[label] = xer.replace(/^ERMHDR[^\r\n]*/, '');
    else ok(xer.replace(/^ERMHDR[^\r\n]*/, '') === ref[label], tz + ' ' + label + ': whole file identical to the UTC export (first task start ' + ts + ')');
  }
  const back = xerToProject(E.toXER(p, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 15)) }));
  ok(back.meta.day0 === '2024-07-15', tz + ': round trip keeps day 0 = 2024-07-15 (got ' + back.meta.day0 + ')');
  const f0 = back.project.activities.map(a => a.dur).join(','), f1 = p.activities.map(a => a.dur).join(',');
  ok(f0 === f1, tz + ': round trip keeps every duration');
}

console.log(fail ? '\n' + fail + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fail ? 1 : 0);
