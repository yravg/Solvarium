// G40 · schedule difference report: deterministic text from diffRevisions (no model).
import { readFileSync } from 'fs';
import * as E from '../src/engine/engine.js';
import { ok, done } from './forensics-fixture.mjs';
import { diffRevisions } from '../src/analysis/forensics/diff.js';
import { diffReport } from '../src/analysis/forensics/diffReport.js';

const cal = () => E.makeCalendar('Cal', 'Cal', [1, 1, 1, 1, 1, 1, 1], 0, 80);
const proj = (activities) => ({
  name: 'Pair', unit: 'd', horizon: 80, defaultCal: 'Cal',
  calendars: { Cal: cal() }, resources: [], activities, dataDate: 0,
});
const rev = (label, activities) => ({ label, project: proj(activities), startDate: '2024-07-15', options: { retainedLogic: true } });
const act = (id, name, dur, pred) => ({ id, name, dur, cal: 'Cal', preds: pred ? [{ id: pred, type: 'FS', lag: 0 }] : [], req: {} });

const A = [
  act('A1', 'Start work', 10),
  { ...act('A2', 'Follow on', 4, 'A1') },
  act('A3', 'Side work', 3, 'A1'),
  act('GONE', 'Dropped work', 1),
];
const B = [
  act('A1', 'Start work', 10),
  { ...act('A2', 'Follow on', 4, 'A1'), preds: [{ id: 'A1', type: 'SS', lag: 0 }] },
  act('A3', 'Side work', 9, 'A1'),
  act('NEW', 'Added work', 1),
];
const left = rev('Update 1', A), right = rev('Update 2', B);
const diff = diffRevisions(left, right);
const fin = diff.changes.find(r => r.cat === 'rollup' && r.field === 'Finish');
const wd = (note) => { const m = /([+−-]?)(\d+)\s*wd/.exec(note || ''); return m ? ((m[1] === '−' || m[1] === '-') ? -1 : 1) * Number(m[2]) : 0; };

console.log('hand-written pair');
ok(fin && wd(fin.note) === 5, 'diff finish is +5 wd (' + (fin && fin.note) + ')');
ok(diff.chips.added === 1 && diff.chips.deleted === 1 && diff.chips.logic === 1, 'diff chips: one added, one removed, one logic change');
ok(diff.changes.some(r => r.fkey === 'crit'), 'diff records a critical-path change');

const r = diffReport(left, right);
ok(r.summary.finishDays === wd(fin.note) && r.summary.diffFinishDays === wd(fin.note), 'summary finish days equal the diff rollup note');
ok(r.summary.added === diff.chips.added && r.summary.removed === diff.chips.deleted && r.summary.logic === diff.chips.logic, 'added, removed and logic counts equal the diff chips');
ok(r.summary.total === diff.total && r.summary.durShiftWd === diff.durShiftWd, 'total and duration shift equal the diff (' + diff.total + ', ' + diff.durShiftWd + ' wd)');
ok(r.summary.criticalPathChanged === diff.changes.some(c => c.fkey === 'crit'), 'critical path flag equals the diff Critical rows');
ok(r.summary.identical === false && r.markdown.includes('+5') && r.markdown.includes('Added work') && r.markdown.includes('Dropped work'), 'the report names the finish move, the added activity and the removed activity');
ok(/SS/.test(r.markdown) && /critical path changed/i.test(r.markdown), 'the report names the logic change and that the critical path changed');
ok(r.summary.cost == null && /no cost figure/i.test(r.markdown), 'cost is omitted when the schedules carry no cost figure');

const priced = diffReport(left, right, { costA: 1000, costB: 1250, peakA: 4, peakB: 6 });
ok(priced.summary.cost === 250 && priced.summary.peak === 2 && priced.summary.diffFinishDays === 5, 'a caller-supplied cost and peak are reported; the diff finish is unchanged');
ok(/250/.test(priced.markdown) && /peak/i.test(priced.markdown), 'the priced report mentions cost and the resource peak');

const levelled = diffReport(left, right, { finishDays: 9 });
ok(levelled.summary.finishDays === 9 && levelled.summary.diffFinishDays === 5, 'a levelled finish is the summary figure; the CPM finish from the diff stays beside it');

console.log('identical pair');
const same = diffReport(left, rev('Update 2', A.map(a => ({ ...a, preds: a.preds.map(p => ({ ...p })) }))));
const sameDiff = diffRevisions(left, rev('Update 2', A.map(a => ({ ...a, preds: a.preds.map(p => ({ ...p })) }))));
ok(sameDiff.total === 0 && same.summary.identical && same.summary.total === 0 && same.markdown.includes('No differences'), 'identical schedules: the diff is empty and the report says No differences');
ok(!/^### /m.test(same.markdown), 'an identical pair has no empty change sections');

console.log('one side missing');
const miss = diffReport(left, null);
ok(miss.summary.missing === 'b' && /missing/i.test(miss.markdown) && miss.summary.identical === false, 'a missing compare side is reported, not thrown');
ok(diffReport(null, null).summary.missing === 'both', 'both sides missing is its own state');

console.log('large diff caps each section at 10');
const many = (dur) => Array.from({ length: 15 }, (_, i) => act('T' + i, 'Task ' + i, dur));
const big = diffReport(rev('A', many(5)), rev('B', many(6)));
const moved = big.changes.moved;
ok(big.summary.total > 10 && moved.length === 10 && big.changes.movedMore === 5, 'activities that moved most: top 10, and 5 more (' + moved.length + ' shown, ' + big.changes.movedMore + ' more)');
ok(big.markdown.includes('and 5 more'), 'the markdown says and 5 more');

console.log('Bahasa Indonesia');
const idn = diffReport(left, rev('Update 2', A.map(a => ({ ...a, preds: a.preds.map(p => ({ ...p })) }))), { locale: 'id' });
ok(idn.markdown.includes('Tidak ada perbedaan'), 'the identical report in id says Tidak ada perbedaan');
const idnDiff = diffReport(left, right, { locale: 'id' });
ok(idnDiff.markdown.includes('Jalur kritis berubah') && idnDiff.markdown.includes('Added work'), 'the id report translates the sentences and keeps activity names');

console.log('screens');
const compare = readFileSync(new URL('../src/views/analysis/forensics/Compare.jsx', import.meta.url), 'utf8');
const explore = readFileSync(new URL('../src/projects/ExploreScenarios.jsx', import.meta.url), 'utf8');
ok(/data-testid="fx-diff-report"/.test(compare) && /diffReport\(/.test(compare) && /DiffReportPanel/.test(compare), 'forensic Compare has a Report button and shows the panel');
ok(/data-testid="ex-cmp-report"/.test(explore) && /diffReport\(/.test(explore), 'the Explore Compare card has a Report button');

done('test:diff-report');
