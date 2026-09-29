// test:revision-diff — the forensic change list (F12, Hub T-30-08/T-30-09): store.compareVersions on two
// stored versions, one fixture pair per change group, identical revisions, exports and a 5,000-activity timing.
import * as E from '../src/engine/engine.js';
import { ok, done, riverside, rev, edit, mem } from './forensics-fixture.mjs';
import { createStore, serializeProject } from '../src/projects/store.js';
import { diffRevisions, CATS, changeListMd, changeListCsv } from '../src/analysis/forensics/diff.js';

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
  general: null,
  inputs: edit(base, (q, A) => { A('A1200').dur = 12; }),
  outputs: edit(base, (q, A) => { A('A1200').dur = 12; }),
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
