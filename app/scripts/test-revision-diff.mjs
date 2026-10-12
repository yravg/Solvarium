// test:revision-diff — the forensic change list (F12, Hub T-30-08/T-30-09): store.compareVersions on two
// stored versions, one fixture pair per change group, identical revisions, exports and a 5,000-activity timing.
import * as E from '../src/engine/engine.js';
import { ok, done, riverside, rev, edit, mem } from './forensics-fixture.mjs';
import { createStore, serializeProject } from '../src/projects/store.js';
import { diffRevisions, CATS, CHIPS, FIELDS, chipOf, defaultFieldSettings, registerHtml, changeListMd, changeListCsv } from '../src/analysis/forensics/diff.js';
import { optionLabel, optionChanges, revisionFromRead, prep } from '../src/analysis/forensics/rev.js';
import { projectToXER } from '../src/io/xer.js';
import { readSchedule } from '../src/io/readSchedule.js';

const base = riverside();
const r1 = rev('Update 1', base);
const group = (d, cat) => d.changes.filter(c => c.cat === cat);

console.log('store.compareVersions');
{
  const st = mem(), api = createStore({ E, storage: st, fetchText: async () => '' });
  const p = await api.createProject({ name: 'Riverside', project: base, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  const c1 = p.cutoffs[0];
  const c2 = await api.saveVersion(c1.id, { project: edit(base, (q, A) => { A('A1200').dur = 14; }), startDate: '2024-07-15' });
  const snap = JSON.stringify([...st.m.entries()].filter(([k]) => !k.endsWith('.audit')));
  const r = await api.compareVersions(c1.id, c2.id);
  ok(!r.error && r.diff.base === 'Update 1' && r.diff.compare === 'Update 2', 'loads both versions and names them');
  ok(r.diff.changes.some(c => c.cat === 'inputs' && c.field === 'Original duration' && c.b === '14 d'), 'returns the full change list (duration 14 d in Inputs)');
  ok(JSON.stringify([...st.m.entries()].filter(([k]) => !k.endsWith('.audit'))) === snap, 'read-only: storage is byte-identical after the compare');
  const same = await api.compareVersions(c1.id, c1.id);
  ok(same.diff && same.diff.total === 0, 'a version compared with itself has no changes');
  const miss = await api.compareVersions(c1.id, 99999);
  ok(miss.error === 'Version not found' && !miss.diff, 'an unknown version returns a load error, no throw');
  st.removeItem('airl.projects.v1.p.' + c2.id);
  const bad = await api.compareVersions(c1.id, c2.id);
  ok(/no data/.test(bad.error || ''), 'a version without data returns "' + bad.error + '"');
}

console.log('one pair per change group');
const cal2 = edit(base, (q) => { q.calendars = { ...q.calendars, Std: E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 320, { nonWorkDays: [10] }) }; });
const pairs = {
  rollup: edit(base, (q, A) => { A('A1300').preds.push({ id: 'A1010', type: 'FS', lag: 0 }); A('A1200').dur = 30; }),
  activities: edit(base, (q, A) => { A('A1200').name = 'Renamed'; }),
  relationships: edit(base, (q, A) => { A('A1270').preds.find(x => x.id === 'A1240').type = 'SS'; }),
  calendars: cal2,
  lags: edit(base, (q, A) => { A('A1220').preds[0].lag = 3; }),
  resources: edit(base, (q, A) => { A('A1200').req = { CREW: 2 }; }),
  general: null,
  inputs: edit(base, (q, A) => { A('A1200').dur = 12; }),
  outputs: edit(base, (q, A) => { A('A1200').dur = 12; }),
  // W-42 object tables (test:compare-objects has the field-level cases)
  resperiods: edit(base, (q) => { q.ext = { F57: { avail: { R: [{ id: 'p1', start: '2024-08-01', finish: '2024-08-02', qty: 1, repeat: 'none' }] } } }; }),
  overtime: edit(base, (q) => { q.ext = { F57: { ot: { tiers: [{ comp: '*', from: '16:00', to: '22:00', days: [0], pct: 20 }], weekly: { regular: 40, pct: 0 } } } }; }),
  costs: edit(base, (q) => { q.ext = { F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable' }] } }; }),
  materials: edit(base, (q) => { q.ext = { F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement' }] } }; }),
};
for (const [cat] of CATS) {
  const d = cat === 'general' ? diffRevisions(r1, rev('Update 2', base, { progressOverride: true })) : diffRevisions(r1, rev('Update 2', pairs[cat]));
  ok(group(d, cat).length > 0 && d.counts[cat] === group(d, cat).length, `${cat}: ${d.counts[cat]} row(s), heading count matches`);
  ok(d.total === Object.values(d.counts).reduce((a, b) => a + b, 0), `${cat}: summary total = sum of group counts (${d.total})`);
}
ok(diffRevisions(r1, rev('Update 2', base, { progressOverride: true })).changes[0].flag === 'red', 'a scheduling option change is a red flag, listed first');
const dd = diffRevisions(r1, rev('Update 2', pairs.inputs));
const dur = dd.changes.find(c => c.field === 'Original duration');
ok(dur && dur.id === 'A1200' && dur.item && dur.a !== dur.b, 'a row names the activity, field, earlier and later value');
ok(dd.changes.filter(c => c.cat === 'outputs' && c.field === 'Early finish').every(c => /^[+−]\d+ wd$/.test(c.note)), 'date rows carry a signed change in wd');
ok(!dd.changes.some(c => c.a === c.b), 'no row shows an unchanged value');

console.log('US-FC01 resources category');
{
  const withReq = (req) => rev('Update 2', edit(base, (q, A) => { A('A1200').req = req; }));
  const rows = (d) => d.changes.filter(c => c.cat === 'resources');
  const a1 = rows(diffRevisions(r1, withReq({ CREW: 2 })));
  ok(a1.length === 1 && a1[0].field === 'Resource CREW' && a1[0].a === '—' && a1[0].b === '2' && a1[0].note === 'assigned' && a1[0].id === 'A1200' && a1[0].fkey === 'req', 'a resource assigned: one row naming the resource, 0 → 2, "assigned"');
  const r2 = rev('Update 2', edit(base, (q, A) => { A('A1200').req = { CREW: 2 }; }));
  const a2 = rows(diffRevisions(r2, withReq({ CREW: 3, CRANE: 1 })));
  ok(a2.map(c => c.field + ':' + c.a + '>' + c.b + ':' + c.note).join() === 'Resource CRANE:—>1:assigned,Resource CREW:2>3:+1 units', 'a changed requirement reads 2 → 3 (+1 units); each resource has its own row, sorted by resource');
  ok(rows(diffRevisions(r2, withReq({}))).map(c => c.note).join() === 'released', 'a resource released reads "released"');
  ok(CATS.some(([k, l]) => k === 'resources' && l === 'Resources') && FIELDS.some(f => f.key === 'req' && f.cat === 'resources') && defaultFieldSettings().req.compared === true, 'CATS and FIELDS carry the Resources category and the requirement field');
  ok(!rows(diffRevisions(r1, withReq({ CREW: 2 }), { ...defaultFieldSettings(), req: { shown: true, compared: false } })).length && !rows(diffRevisions(r1, withReq({ CREW: 2 }), { ...defaultFieldSettings(), req: { shown: false, compared: true } })).length, 'the field settings "compared" / "shown" switch resource rows off');
  ok(diffRevisions(r1, withReq({ CREW: 2 })).counts.resources === 1, 'the Resources heading count matches its rows');
}

console.log('US-FC01 change-type chips');
{
  const acts = base.activities, leaf = acts.find(a => a.id !== 'A1300' && !acts.some(b => b.preds.some(p => p.id === a.id)));
  const q = edit(base, (qq, A) => {
    A('A1200').dur = 12;
    A('A1270').preds.find(x => x.id === 'A1240').type = 'SS';
    A('A1240').cstr = { type: 'SNET', day: 60 };
    A('A1210').req = { CREW: 1 };
    qq.activities.push({ id: 'NEW1', name: 'New scope', wbs: 'Envelope', dur: 3, cal: 'Std', preds: [{ id: 'A1010', type: 'FS', lag: 0 }], req: {} });
    qq.activities = qq.activities.filter(a => a.id !== leaf.id);
  });
  const d = diffRevisions(r1, rev('Update 2', q));
  ok(CHIPS.map(c => c[0] + ':' + c[1]).join() === 'added:Added,deleted:Deleted,duration:Duration,logic:Logic,constraint:Constraint,resource:Resource', 'the six PRD chips, in order');
  ok(d.chips.added === 1 && d.chips.deleted === 1 && d.chips.duration === 1 && d.chips.constraint === 1 && d.chips.resource === 1 && d.chips.logic >= 3, `chip counts: added 1, deleted 1, duration 1, constraint 1, resource 1, logic ${d.chips.logic} (type change + new link + removed link)`);
  ok(d.changes.every(c => c.chip === chipOf(c)) && Object.values(d.chips).reduce((a, b) => a + b, 0) === d.changes.filter(c => c.chip).length, 'every row carries its chip and the chip counts add up');
  ok(chipOf({ cat: 'activities', field: 'Added' }) === 'added' && chipOf({ cat: 'relationships', field: 'Added' }) === 'logic' && chipOf({ cat: 'inputs', field: 'Original duration' }) === 'duration' && chipOf({ cat: 'inputs', field: 'Primary constraint' }) === 'constraint' && chipOf({ cat: 'general', field: 'Data date' }) === null, 'chipOf also reads rows without a field key (demo rows): link adds are logic, data-date changes have no chip');
}

console.log('US-FC01 summary statistics');
{
  const one = diffRevisions(r1, rev('Update 2', edit(base, (q, A) => { A('A1200').name = 'Renamed'; })));
  ok(one.matched === base.activities.length && one.changedIds.join() === 'A1200' && Math.abs(one.pctChanged - 1 / base.activities.length) < 1e-12 && one.durShiftWd === 0, `a rename touches one of ${one.matched} matched activities (${(one.pctChanged * 100).toFixed(2)} %), duration shift 0`);
  const dd = diffRevisions(r1, rev('Update 2', edit(base, (q, A) => { A('A1200').dur += 5; A('A1220').dur -= 2; q.activities.push({ id: 'NEW1', name: 'New', wbs: 'Envelope', dur: 9, cal: 'Std', preds: [{ id: 'A1010', type: 'FS', lag: 0 }], req: {} }); })));
  ok(dd.durShiftWd === 3 && dd.matched === base.activities.length, 'total duration shift = +5 − 2 = +3 wd over matched activities; the added activity (9 d) is not in it and not matched');
  ok(dd.pctChanged === dd.changedIds.filter(id => id !== 'NEW1').length / dd.matched && dd.pctChanged > 0 && dd.pctChanged <= 1, '% changed = distinct changed activities that are matched ÷ matched (the added activity is excluded)');
  ok(diffRevisions(r1, rev('Update 2', edit(base, (q, A) => { A('A1200').dur += 5; })), { ...defaultFieldSettings(), dur: { shown: true, compared: false } }).durShiftWd === 0, 'a duration field set to "not compared" adds nothing to the shift');
  const none = diffRevisions(r1, rev('Update 2', base));
  ok(none.pctChanged === 0 && none.durShiftWd === 0 && none.matched === base.activities.length, 'identical revisions: 0 % changed, 0 wd shift');
}

console.log('US-SO01 every scheduling option');
{
  const O = { retainedLogic: true, lagEarlyStart: 'N', useExpectEnd: 'N', calendarOnRelationshipLag: 'Predecessor' };
  const d = diffRevisions(rev('A', base, O), rev('B', base, { ...O, lagEarlyStart: 'Y', useExpectEnd: 'Y' }));
  const so = d.changes.filter(c => c.item === 'Scheduling options');
  ok(so.length === 2 && so.every(c => c.flag === 'red' && c.cat === 'general') && so.map(c => c.field + ':' + c.a + '>' + c.b).sort().join() === 'Lag from early start:No>Yes,Use expected finish dates:No>Yes', 'two flags changed: two red rows with readable names, No → Yes');
  ok(d.redFlags === 2 && d.changes[0].flag === 'red' && d.changes[1].flag === 'red', 'red flags are counted and sorted first');
  ok(diffRevisions(rev('A', base, { ...O, useExpectEnd: false }), rev('B', base, { ...O, useExpectEnd: 'N' })).total === 0, 'false and "N" are the same value: no change');
  ok(diffRevisions(rev('A', base, O), rev('B', base, { ...O, floatType: 'Finish' })).total === 0, 'an option recorded in only one file (importer upgraded between updates) is not a change');
  const wp2 = (o) => ({ ...rev('X', { ...base, schedOptions: o }), options: null });
  ok(diffRevisions(wp2({ retainedLogic: true, sched_float_type: 'FF' }), wp2({ retainedLogic: true, sched_float_type: 'SF' })).changes.some(c => c.flag === 'red' && c.field === 'Total float calculation' && c.a === 'FF' && c.b === 'SF'), 'options carried on project.schedOptions are read too; sched_* names are labelled');
  const miss = diffRevisions(rev('A', base, O), { label: 'B', project: base, startDate: '2024-07-15' });
  ok(miss.changes.length === 1 && miss.changes[0].flag === null && miss.changes[0].field === 'Recorded in file' && miss.redFlags === 0, 'options recorded in one file only: a plain note, not a red flag');
  ok(optionLabel('sched_calendar_on_relationship_lag') === 'Calendar for relationship lag' && optionLabel('someNewFlag') === 'Some new flag' && optionChanges({ a: 'Y' }, { a: 'N' })[0].a === 'Yes', 'option names: known ones labelled, unknown ones made readable; values normalised');
}

console.log('US-FC01 print / PDF of the change register');
{
  const q = edit(base, (qq, A) => { A('A1200').name = 'Cladding <b>&</b>'; A('A1200').dur = 12; });
  const d = diffRevisions(r1, rev('Update 2', q, { retainedLogic: true, progressOverride: true }));
  const html = registerHtml(d, { now: new Date('2026-10-01T00:00:00Z') });
  ok(/^<!doctype html>/.test(html) && html.includes('MIP 3.3') && html.includes('AACE 29R-03') && html.includes('Update 1') && html.includes('Update 2'), 'the print page is a full document naming the method (AACE 29R-03 MIP 3.3) and both revisions');
  ok(CATS.every(([k, l]) => !d.counts[k] || html.includes(`${l} (${d.counts[k]})`)) && html.includes('class="red"') && html.includes('red flag'), 'every non-empty change group is printed with its count; red flags are marked');
  ok(html.includes('Cladding &lt;b&gt;&amp;&lt;/b&gt;') && !html.includes('<b>&</b>'), 'activity names are escaped');
  ok(html.includes('@page') && html.includes('thead{display:table-header-group}') && html.includes('printed 2026-10-01') && /of \d+ matched activities changed/.test(html), 'A4 print rules with repeated table heads, a footer line and the summary statistics');
  ok(/No differences between these revisions/.test(registerHtml(diffRevisions(r1, rev('Update 2', base)))), 'identical revisions print "No differences"');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/forensics/Compare.jsx', import.meta.url), 'utf8');
  ok(/data-testid="fx-compare-print"/.test(src) && /registerHtml\(d/.test(src) && /data-testid="fx-compare-chips"/.test(src) && /data-testid="fx-compare-stats"/.test(src), 'Compare view: Print / PDF button, change-type chips and the summary statistics are wired');
}

console.log('US-FC01 two files straight into the compare');
{
  const mkXer = (proj) => { const cpm = E.solveCPM(proj); return projectToXER(proj, cpm, { cpm, start: '2024-07-15' }); };
  const buf = (txt) => new TextEncoder().encode(txt).buffer;
  const xA = mkXer(base), xB = mkXer(edit(base, (q, A) => { A('A1200').dur = 14; }));
  const ra = revisionFromRead(readSchedule(buf(xA), 'Riverside_R01.xer'), 'Riverside_R01.xer', '2024-07-15'), rb = revisionFromRead(readSchedule(buf(xB), 'Riverside_R02.xer'), 'Riverside_R02.xer', '2024-07-15');
  ok(ra.label === 'Riverside_R01' && rb.label === 'Riverside_R02' && ra.startDate === '2024-07-15' && ra.project.activities.length === base.activities.length, 'readSchedule → revision: label from the file name, day 0 from the file, same activities');
  const d = diffRevisions(prep(ra), prep(rb));
  ok(d.base === 'Riverside_R01' && d.compare === 'Riverside_R02' && d.changes.some(c => c.field === 'Original duration' && c.id === 'A1200' && c.b === '14 d') && d.chips.duration === 1, 'two XER files diff like two saved versions: the 9 → 14 d duration change is found');
  ok(ra.options && prep(ra) && d.changes.filter(c => c.flag === 'red').length === 0, 'scheduling options travel with the file (none changed here: no red flag)');
  let err = ''; try { revisionFromRead(null, 'x'); } catch (e) { err = e.message; }
  ok(/not a schedule file/.test(err), 'a failed read is an error, never an empty revision');
}

console.log('identical revisions');
const same = diffRevisions(r1, rev('Update 2', edit(base, () => {})));
ok(same.total === 0 && Object.values(same.counts).every(n => n === 0), 'same content: no rows and every group count 0 (no headings)');
ok(/No differences between these revisions/.test(changeListMd(same)) && !/^## /m.test(changeListMd(same)), 'the Markdown report says "No differences between these revisions" with no empty group headings');

console.log('exports carry the same rows and counts');
const md = changeListMd(dd), csv = changeListCsv(dd);
ok(/Update 1 \(DD 2024-07-15\) → Update 2 \(DD 2024-07-15\)/.test(md) && md.includes(dd.total + ' change'), 'Markdown names both revisions with their data dates and the total');
ok(CATS.every(([k, l]) => !dd.counts[k] || md.includes(`## ${l} (${dd.counts[k]})`)), 'one Markdown section per non-empty group with its count');
ok(csv.split('\r\n').filter(Boolean).length === dd.total + 2, 'CSV: header line, column line and one line per change');

console.log('5,000-activity timing');
{
  const N = 5000, cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 20000);
  const big = { key: 'big', name: 'big', unit: 'd', horizon: 20000, defaultCal: 'Std', calendars: { Std: cal }, resources: [], dataDate: 0,
    activities: Array.from({ length: N }, (_, i) => ({ id: 'A' + i, name: 'Act ' + i, wbs: 'W' + (i % 50), dur: 1 + (i % 7), cal: 'Std', req: {}, preds: i ? [{ id: 'A' + Math.floor(i / 2), type: 'FS', lag: 0 }] : [] })) };
  const big2 = edit(big, (q, A) => { for (let i = 0; i < N; i += 50) A('A' + i).dur += 2; });
  const t0 = performance.now(); const d = diffRevisions(rev('B1', big), rev('B2', big2)); const ms = performance.now() - t0;
  ok(d.counts.inputs === N / 50 && ms < 5000, `5,000 activities diffed in ${Math.round(ms)} ms (< 5 s), ${d.total} changes`);
}
ok(serializeProject(base) === serializeProject(riverside()), 'the fixture revision is unchanged after every comparison');

{ // T-30-11: the view's Compare button goes through the store API for two saved versions
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/forensics/Compare.jsx', import.meta.url), 'utf8');
  ok(/compareVersions\(A\.cid, B\.cid, settings\)/.test(src) && /onClick=\{runCompare\}/.test(src), 'Compare Revisions view runs store.compareVersions on two saved versions (T-30-11)');
}
done('test:revision-diff');
