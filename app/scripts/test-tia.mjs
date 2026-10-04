// test:tia — time impact analysis with fragnets (F16, MIP 3.6/3.7; Hub T-34-11): the source update never
// changes, two events on different dates give two windows in date order with a running total, an event
// before every update is refused, and the same run twice gives the same dates. Engine source untouched.
import { engineDiffOutsideFloatFix } from './engineGuard.mjs';
import { ok, done, riverside, rev, edit } from './forensics-fixture.mjs';
import { prep, finishIso, wdDiff, dataDateIso, daysBetweenIso } from '../src/analysis/forensics/rev.js';
import * as TIA from '../src/analysis/forensics/tia.js';

const base = riverside();
const c0 = prep(rev('rev 01', base)).cpm;
const U1 = rev('Update 1', base);
const U2 = rev('Update 2', edit(base, (q, A) => {
  q.dataDate = c0.F.A1020 + 3;
  Object.assign(A('A1010'), { status: 'Complete', actStart: c0.S.A1010, actFinish: c0.F.A1010 });
  Object.assign(A('A1020'), { status: 'Complete', actStart: c0.S.A1020, actFinish: c0.F.A1020 });
}));
const fragnet = (snet) => ({
  acts: [{ id: 'F-01', name: 'Design', dur: 20 }, { id: 'F-02', name: 'Fabricate', dur: 60 }, { id: 'F-03', name: 'Install', dur: 20 }],
  links: [{ from: 'F-01', to: 'F-02' }, { from: 'F-02', to: 'F-03' }],
  ties: [{ from: 'A1120', to: 'F-03' }, { from: 'F-03', to: 'A1230' }], snet: snet ? { act: 'F-01', iso: snet } : null,
});
const lateIso = dataDateIso(prep(U2));
const EV1 = { id: 'EV-01', title: 'Roof plant platform', date: '2024-07-16', tag: 'employer', fragnet: fragnet('2024-07-16') };
const EV2 = { id: 'EV-02', title: 'Late drawings', date: lateIso, tag: 'contractor', fragnet: fragnet(null) };

console.log('one event: unimpacted and impacted completion side by side');
const before = JSON.stringify([U1, U2].map(r => r.project.activities));
const im = TIA.impact(U1, EV1, ['A1300']);
ok(im.finish.days > 0 && im.finish.days === wdDiff(prep(U1), im.finish.before, im.finish.after), 'impact at completion: ' + im.finish.before + ' → ' + im.finish.after + ' (' + im.finish.days + ' wd)');
ok(im.impacted.tia && im.impacted.project.activities.length === U1.project.activities.length + 3, 'the impacted schedule is a separate copy holding the 3 fragnet activities');

console.log('two events: one window per event, in date order, with a running total');
const run = TIA.tiaRun([U1, U2], [EV2, EV1], ['A1300']);
ok(run.mip === 'MIP 3.7' && run.rows.map(r => r.ev.id).join() === 'EV-01,EV-02', 'rows in event-date order (given EV-02 first)');
ok(run.rows[0].into.label === 'Update 1' && run.rows[1].into.label === 'Update 2', 'each event goes into the update before it (' + run.rows.map(r => r.into.label).join(', ') + ')');
ok(run.rows[1].sum > 0 && run.rows[1].sum === run.rows[0].finish.days + run.rows[1].finish.days, 'running total adds the windows (' + run.rows.map(r => r.sum).join(' → ') + ' wd)');
ok(run.rows.every(r => r.rows.some(m => m.id === 'A1300')), 'each window reports the chosen milestone');
const table = TIA.tiaRows(run);
ok(table.length === 3 && table[1][0].startsWith('W1 Update 1 -> Update 2'), 'results table: header + one row per window');
ok(JSON.stringify([U1, U2].map(r => r.project.activities)) === before, 'the saved versions are unchanged after the run');

console.log('no update before the event');
const early = { ...EV1, id: 'EV-00', date: '2024-07-01', fragnet: fragnet(null) };
ok(TIA.updateBefore([U1, U2], early) === -1, 'no version has a data date on or before 01/07/2024');
const er = TIA.tiaRun([U1, U2], [early], ['A1300']);
ok(er.rows.length === 1 && er.rows[0].error && er.rows[0].finish === null && er.rows[0].sum === 0, 'the run refuses the event instead of guessing a window');

console.log('repeatable, engine untouched');
const again = TIA.tiaRun([U1, U2], [EV2, EV1], ['A1300']);
ok(JSON.stringify(TIA.tiaRows(again)) === JSON.stringify(table), 'the same analysis twice gives identical dates');
{ // T-34-03: impact table in wd and cd; split Gantt overlay rows
  const f = im.finish;
  ok(f.cd === daysBetweenIso(f.before, f.after) && f.cd >= f.days, 'impact at completion also in calendar days (' + f.days + ' wd = ' + f.cd + ' cd)');
  const o = TIA.overlayRows(im);
  ok(o.rows.filter(r => r.fragnet).map(r => r.id).join() === 'F-01,F-02,F-03' && o.rows.every(r => r.fragnet ? r.before === null : r.before && r.after.f !== r.before.f), 'overlay: the 3 fragnet bars plus only the activities whose finish moved');
  ok(o.rows.some(r => r.id === 'A1300' && r.days === im.impacted.cpm.F.A1300 - im.base.cpm.F.A1300) && o.t0 <= o.t1, 'overlay: completion bar moved by the impacted days');
  ok(TIA.overlayRows(im, 2).rows.length === 2 && TIA.overlayRows(im, 2).more === o.rows.length + o.more - 2, 'overlay caps the rows and counts the rest');
  const src = (await import('node:fs')).readFileSync(new URL('../src/views/analysis/forensics/Tia.jsx', import.meta.url), 'utf8');
  ok(/data-testid="fx-tia-overlay"/.test(src) && /<ImpactOverlay p=\{proposal\}/.test(src), 'TIA editor shows the split Gantt overlay under the impact table');
}
{ // T-34-02: # activity picker resolves typed IDs against the fragnet and the update
  const ends = ['F-01', 'A1010', 'a2'];
  ok(TIA.resolveId('#a1010', ends) === 'A1010' && TIA.resolveId(' ##F-01 ', ends) === 'F-01' && TIA.resolveId('a2', ends) === 'a2' && TIA.resolveId('#zz9', ends) === 'zz9', '# picker: case-insensitive ID match, # stripped, unknown text kept for the validator');
  const src = (await import('node:fs')).readFileSync(new URL('../src/views/analysis/forensics/Tia.jsx', import.meta.url), 'utf8');
  ok(/list="tia-acts"/.test(src) && /<datalist id="tia-acts">/.test(src) && /resolveId\(e\.target\.value, endpoints\)/.test(src), 'fragnet links and tie-ins use the # activity picker over the fragnet and the update');
}
{ // completion is the latest finish of the impacted schedule, also when the fragnet only moves another open end
  const open = { id: 'EV-09', title: 'Late handover works', date: '2024-07-16', tag: 'employer', fragnet: { acts: [{ id: 'F-09', name: 'Handover works', dur: c0.makespan + 10, cal: 'Curing' }], links: [], ties: [{ from: 'A1010', to: 'F-09' }] } };
  const o = TIA.impact(U1, open, ['A1300']);
  ok(o.finish.days > 0 && o.finish.at === 'F-09' && o.finish.after === finishIso(o.impacted, 'F-09') && o.finish.cd === daysBetweenIso(o.finish.before, o.finish.after), 'open-ended fragnet: completion moves to the fragnet finish (' + o.finish.days + ' wd), not 0');
  ok(o.rows.find(r => r.id === 'A1300').days === 0, 'the old finish activity itself did not move');
  ok(im.finish.id === 'A1300' && !im.finish.at, 'a fragnet tied back into the network: completion stays at the finish activity');
  const s = TIA.tiaRun([U1], [open], ['A1300'], 'single', 0);
  ok(s.rows[0].finish.days === o.finish.days && s.rows[0].sum === o.finish.days, 'per-event mode (MIP 3.6) counts the same completion shift');
}
const diff = engineDiffOutsideFloatFix(); // git diff HEAD on engine.js, apart from the sanctioned float lines (scripts/engineGuard.mjs)
ok(diff === '', 'src/engine/engine.js has no changes' + (diff ? ': ' + diff.slice(0, 200) : ''));

done('test:tia');
