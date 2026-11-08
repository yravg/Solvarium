// CT-04 Contract tab data: forms.js (LD / notice / EoT numbers per library contract), scheduleReq.js (Exhibit C defaults
// as an excChecks pack), exhibitA.js (Exhibit A scope per industry pack). Run: node scripts/test-contract-data.mjs
import { CONTRACTS } from '../src/agent/industry/contracts.js';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.js';
import { FORMS, FORM_FIELDS, formFor, missingForms } from '../src/analysis/contract/forms.js';
import { exhibitCFor, scheduleReqFor } from '../src/analysis/contract/scheduleReq.js';
import { exhibitAFor, defaultFormFor } from '../src/analysis/contract/exhibitA.js';
import { autoChecks, manualChecks, submissionCalendar } from '../src/analysis/xlg/excChecks.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const ids = CONTRACTS.map((c) => c.id);

// forms
ok(missingForms(ids).length === 0, 'every library contract has a forms row (missing: ' + missingForms(ids).join(',') + ')');
ok(formFor('nope') === null && missingForms(['nope']).join() === 'nope', 'unknown id gives null and is listed missing');
const fx = formFor('fidic-red-2017'), f99 = formFor('fidic-red-1999');
ok(fx.ld.clauseRef === '8.8' && fx.eot.ref === '8.5' && fx.notice.delayDays === 28 && fx.notice.claimDays === 84, 'FIDIC 2017: 8.8 / 8.5 / 28 / 84');
ok(f99.ld.clauseRef === '8.7' && f99.eot.ref === '8.4' && f99.notice.claimDays === 42, 'FIDIC 1999: 8.7 / 8.4 / 42');
ok(formFor('nec4-ecc-c').notice.unit === 'week' && formFor('nec4-ecc-c').eot.ref === '63.5', 'NEC4: weeks, 63.5');
for (const id of ids) {
  const r = formFor(id), listed = [...r.confirmed, ...r.verify];
  const bad = FORM_FIELDS.filter((p) => get(r, p) != null && !listed.includes(p));
  ok(!bad.length, id + ': every stated field is confirmed or in verify' + (bad.length ? ' (unlisted: ' + bad + ')' : ''));
  ok(!r.confirmed.some((p) => r.verify.includes(p)), id + ': no field both confirmed and verify');
}
ok(Object.keys(FORMS).every((k) => ids.includes(k)), 'no forms row for an id outside the library');

// Exhibit C
ok(exhibitCFor('nope') === null && scheduleReqFor('nope') === null, 'unknown form gives null');
const fixture = { dataDate: '2026-03-01', anchors: { ED: '2026-01-01' }, facts: { openEnds: { noSucc: 0, noPred: 0 }, calendars: [{ name: '6d', days: 6 }], file: { name: 'a.xer', format: 'xer' } } };
for (const id of ids) {
  const p = exhibitCFor(id);
  let res = null, err = '';
  try { res = [...autoChecks({ ...p, ...fixture }), ...manualChecks(p), ...submissionCalendar({ ...p, ...fixture })]; } catch (e) { err = e.message; }
  ok(res && res.length === p.auto.length + p.manual.length + p.submissions.length && !err, id + ': Exhibit C pack runs through excChecks ' + err);
  const r = scheduleReqFor(id);
  ok(Object.values(r).every((x) => x.tag === 'common' || x.tag === 'form-specific') && r.floatOwner.tag === 'form-specific', id + ': every default tagged, float form-specific');
}
const chk = autoChecks({ ...exhibitCFor('epc-lstk'), ...fixture });
ok(chk.find((c) => c.id === 'EC-06').result === 'pass' && chk.find((c) => c.id === 'EC-01').result === 'open', 'facts present pass, absent stay open');
ok(scheduleReqFor('fidic-yellow-2017').baselineDueDays.value === 28 && scheduleReqFor('nec4-ecc-a').floatOwner.value === 'contractor', 'FIDIC 28-day programme, NEC terminal float to Contractor');

// Exhibit A
ok(INDUSTRY_PACKS.length === 12, '12 packs');
for (const pk of INDUSTRY_PACKS) {
  const a = exhibitAFor(pk.id), n = a ? a.items.length : 0;
  ok(a && n >= 6 && n <= 12, pk.id + ': ' + n + ' Exhibit A items (6-12)');
  ok(a && new Set(a.items.map((i) => i.id)).size === n, pk.id + ': item ids unique');
  ok(a && a.items.every((i) => i.name && ['contractor', 'employer', 'shared'].includes(i.responsibility)), pk.id + ': names and responsibility set');
  ok(a && a.deliverables.length && a.interfaces.length && a.exclusions.length, pk.id + ': deliverables, interfaces, exclusions present');
  ok(ids.includes(defaultFormFor(pk.id)) && defaultFormFor(pk.id) === pk.contracts[0], pk.id + ': default form is its first library contract');
}
ok(exhibitAFor('nope') === null && defaultFormFor('nope') === null, 'unknown pack gives null');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
