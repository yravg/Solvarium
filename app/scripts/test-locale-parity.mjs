// T-17-13: the UI language never touches the schedule. For each of the twelve locales, switch the app
// locale AND the JS runtime's default formatting locale, then solve the same project and export it.
// Engine results (critical path, finish, duration) and the XER, Spider and Excel files must be
// byte-identical to the English run.
import * as E from '../src/engine/engine.js';
import { LOCALES, setLocale, getLocale, intlTag } from '../src/i18n/index.js';
import { projectToXER } from '../src/io/xer.js';
import { projectToSpiderJSON, projectToSpiderTabText } from '../src/io/spider.js';
import { projectToGanttWorkbook } from '../src/io/xlsxGantt.js';

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };

// Any exporter that formats with the runtime default locale would pick this up.
const orig = {
  num: Number.prototype.toLocaleString, date: Date.prototype.toLocaleString,
  dateD: Date.prototype.toLocaleDateString, dateT: Date.prototype.toLocaleTimeString,
};
function forceRuntimeLocale(tag) {
  Number.prototype.toLocaleString = function (l, o) { return orig.num.call(this, l ?? tag, o); };
  Date.prototype.toLocaleString = function (l, o) { return orig.date.call(this, l ?? tag, o); };
  Date.prototype.toLocaleDateString = function (l, o) { return orig.dateD.call(this, l ?? tag, o); };
  Date.prototype.toLocaleTimeString = function (l, o) { return orig.dateT.call(this, l ?? tag, o); };
}

const DAY0 = '2024-07-15';
const hex = (u8) => Buffer.from(u8).toString('base64');
function runOnce() {
  const p = E.buildConstruction();
  const cpm = E.solveCPM(p);
  const crit = p.activities.filter(a => cpm.TF && cpm.TF[a.id] === 0).map(a => a.id).join(',');
  return {
    engine: JSON.stringify({ makespan: cpm.makespan, crit, S: cpm.S || cpm.ES, F: cpm.F || cpm.EF }),
    xer: projectToXER(p, cpm, { cpm, start: DAY0 }),
    spider: projectToSpiderJSON(p, cpm, { day0: DAY0 }),
    spiderTab: projectToSpiderTabText(p),
    xlsx: hex(projectToGanttWorkbook(p, cpm, { day0: DAY0, title: p.name })),
  };
}

ok(LOCALES.length === 12, 'twelve locales (' + LOCALES.map(l => l.code).join(' ') + ')');
setLocale('en'); forceRuntimeLocale('en');
const base = runOnce();
ok(/"makespan":\d+/.test(base.engine) && base.engine.includes('"crit":"'), 'English run has a makespan and a critical path');
for (const l of LOCALES) {
  setLocale(l.code); forceRuntimeLocale(intlTag(l.code));
  ok(getLocale() === l.code, l.code + ': app locale switched');
  const r = runOnce();
  for (const k of Object.keys(base)) ok(r[k] === base[k], l.code + ': ' + k + ' identical to English (' + base[k].length + ' chars)');
}
// Excel is zipped: two exports a few seconds apart must still match (fixed zip timestamps).
const t0 = Date.now; Date.now = () => t0() + 7 * 86400000;
const later = runOnce(); Date.now = t0;
ok(later.xlsx === base.xlsx, 'Excel export a week later is byte-identical (zip timestamps fixed)');
Object.assign(Number.prototype, { toLocaleString: orig.num });
Object.assign(Date.prototype, { toLocaleString: orig.date, toLocaleDateString: orig.dateD, toLocaleTimeString: orig.dateT });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
