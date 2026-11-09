// G37 logic tools: contained / uncontained links, one-shot remove, FS chain that refuses a loop,
// soft flag through save/load, XER export marker, driving path back to the start.
import * as E from '../src/engine/engine.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { projectToXER, markSoftLinks, parseXER } from '../src/io/xer.js';
import { reviewLinks, removeLinks, addChain, setSoft, drivingPath, ganttLinkPaint, suggestSoftLinks } from '../src/workspace/logic/logicReview.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const same = (a, b) => { const x = [...a].sort().join(','), y = [...b].sort().join(','); ok(x === y, x + ' = ' + y); };

const cal = E.makeCalendar('C', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, 80);
const act = (id, dur, preds) => ({ id, name: id, dur, cal: 'C', req: {}, preds: preds || [] });
const proj = (activities) => ({ key: 't', name: 't', unit: 'wd', horizon: 80, defaultCal: 'C', dataDate: 0, calendars: { C: cal }, resources: [], activities });
const link = (id, type = 'FS', extra) => ({ id, type, lag: 0, ...extra });
const keys = (rows) => rows.map(r => r.pred + '>' + r.succ);

// A -> B -> C, and D -> B. Selection B, C: contained B->C, uncontained A->B and C's outs.
const base = () => proj([
  act('A', 2, []),
  act('B', 3, [link('A'), link('D')]),
  act('C', 1, [link('B')]),
  act('D', 4, []),
  act('E', 1, [link('C'), link('D')]),
  act('F', 2, []),
]);

console.log('contained and uncontained');
{
  const r = reviewLinks(base(), ['B', 'C']);
  same(keys(r.contained), ['B>C']);
  same(keys(r.uncontained), ['A>B', 'D>B', 'C>E']);
  const one = reviewLinks(base(), ['F']);
  ok(one.contained.length === 0, 'one activity has no contained link');
  ok(one.uncontained.length === 0, 'an activity with no links has no uncontained link');
  const none = reviewLinks(base(), []);
  ok(none.contained.length === 0 && none.uncontained.length === 0, 'nothing selected lists no links');
}

console.log('remove');
{
  const p = base();
  const rev = reviewLinks(p, ['B', 'C']);
  const cut = removeLinks(p, rev.contained);
  const left = reviewLinks(cut.project, ['A', 'B', 'C', 'D', 'E']);
  same(keys(left.contained).concat(keys(left.uncontained)), ['A>B', 'D>B', 'C>E', 'D>E']);
  ok(cut.project.activities.find(a => a.id === 'C').preds.length === 0, 'contained B->C is gone');
  ok(cut.project.activities.find(a => a.id === 'B').preds.length === 2, 'links into B stay');
  const cutU = removeLinks(p, rev.uncontained);
  ok(cutU.project.activities.find(a => a.id === 'C').preds.some(l => l.id === 'B'), 'remove uncontained keeps the contained link');
  ok(!cutU.project.activities.find(a => a.id === 'B').preds.length, 'remove uncontained drops links that cross the selection');
}

console.log('add chain');
{
  const bare = proj([act('A', 1), act('B', 1), act('C', 1)]);
  const ch = addChain(bare, ['A', 'B', 'C']);
  ok(!ch.error, 'chain of three is accepted');
  const preds = (id) => ch.project.activities.find(a => a.id === id).preds;
  ok(preds('B').length === 1 && preds('B')[0].id === 'A' && preds('B')[0].type === 'FS' && !preds('B')[0].soft, 'A->B is a hard FS link');
  ok(preds('C').length === 1 && preds('C')[0].id === 'B' && preds('C')[0].type === 'FS', 'B->C is FS');
  // C -> A already. Chain A, B, C would close C -> A -> B -> C.
  const back = proj([act('C', 1, []), act('A', 1, [link('C')]), act('B', 1, [])]);
  const no = addChain(back, ['A', 'B', 'C']);
  ok(no.error === 'loop', 'a chain that would loop is refused (' + (no.error || '') + ')');
  ok(no.project.activities.find(a => a.id === 'B').preds.length === 0, 'a refused chain adds nothing');
  ok(no.project.activities.find(a => a.id === 'A').preds.length === 1, 'the existing link stays');
  ok(addChain(bare, ['A']).error === 'need-two', 'one activity cannot start a chain');
}

console.log('soft save and xer');
{
  const p = base();
  const soft = setSoft(p, [{ pred: 'A', succ: 'B', type: 'FS' }], true);
  ok(soft.project.activities.find(a => a.id === 'B').preds.find(l => l.id === 'A').soft === true, 'make soft sets the flag');
  ok(!soft.project.activities.find(a => a.id === 'B').preds.find(l => l.id === 'D').soft, 'the other link stays hard');
  const back = reviveProject(E, serializeProject(soft.project));
  ok(back.activities.find(a => a.id === 'B').preds.find(l => l.id === 'A').soft === true, 'soft survives save and load');
  const hard = setSoft(back, [{ pred: 'A', succ: 'B', type: 'FS' }], false);
  ok(!hard.project.activities.find(a => a.id === 'B').preds.find(l => l.id === 'A').soft, 'make hard clears the flag');
  const cpm = E.solveCPM(soft.project);
  const xer = markSoftLinks(projectToXER(soft.project, cpm, { cpm, start: '2024-07-15' }), soft.project);
  const row = parseXER(xer).tables.TASKPRED.rows.find(r => r.comments && String(r.comments).startsWith('SOFT'));
  ok(!!row, 'XER keeps a soft link as a TASKPRED comment SOFT (the relationship stays)');
  const paint = ganttLinkPaint({ soft: true }, {});
  const plain = ganttLinkPaint({ soft: false }, { critical: true });
  ok(paint.dash === true && paint.stroke === '#CA8A04', 'a soft link is drawn dashed');
  ok(plain.dash === false && plain.stroke === '#C2410C', 'a hard critical link stays solid');
}

console.log('driving path');
{
  // A finishes day 2 and D finishes day 4, so only D drives B. B finishes day 7, so B drives C and C drives E. A and F are off that chain.
  const p = base();
  const cpm = E.solveCPM(p);
  ok(cpm.ok, 'the sample schedules');
  same(drivingPath(p, 'E', cpm), ['D', 'B', 'C', 'E']);
  same(drivingPath(p, 'B', cpm), ['D', 'B']);
  const fwd = drivingPath(p, 'B', cpm, { successors: true });
  same(fwd, ['D', 'B', 'C', 'E']);
  ok(!fwd.includes('A') && !fwd.includes('F'), 'A and F are not on the driving path');
}

console.log('suggest soft links (M06)');
{
  // A ends day 2, D ends day 4, so D drives B and A -> B is the extra FS link M06 calls preferential.
  const p = base();
  const cpm = E.solveCPM(p);
  const sug = suggestSoftLinks(p, cpm);
  // C ends day 8 and drives E, so D -> E (D ends day 4) is preferential too.
  same(keys(sug), ['A>B', 'D>E']);
  ok(sug[0].type === 'FS' && sug[0].soft === false && typeof sug[0].reason === 'string' && sug[0].reason.length > 0, 'a suggestion is a hard FS row with a reason');
  // Accepting it through setSoft leaves nothing to suggest.
  const after = setSoft(p, sug, true).project;
  same(keys(suggestSoftLinks(after, E.solveCPM(after))), []);
  const one = setSoft(p, [sug[0]], true).project;
  same(keys(suggestSoftLinks(one, E.solveCPM(one))), ['D>E']);
  // A lag, a shared resource or a shared WBS parent take the link out of M06.
  const lagged = proj([act('A', 2, []), act('D', 4, []), act('B', 3, [link('A', 'FS', { lag: 1 }), link('D')])]);
  ok(suggestSoftLinks(lagged, E.solveCPM(lagged)).length === 0, 'a link with a lag is not suggested');
  const shared = proj([{ ...act('A', 2, []), req: { R: 1 } }, act('D', 4, []), { ...act('B', 3, [link('A'), link('D')]), req: { R: 1 } }]);
  ok(suggestSoftLinks(shared, E.solveCPM(shared)).length === 0, 'a shared resource is not suggested');
  const wbs = proj([{ ...act('A', 2, []), wbs: '1.1' }, act('D', 4, []), { ...act('B', 3, [link('A'), link('D')]), wbs: '1.2' }]);
  ok(suggestSoftLinks(wbs, E.solveCPM(wbs)).length === 0, 'a shared WBS parent is not suggested');
  ok(suggestSoftLinks(proj([act('A', 1)]), E.solveCPM(proj([act('A', 1)]))).length === 0, 'no links, no suggestions');
  ok(suggestSoftLinks(p, null).length === 0, 'no CPM result, no suggestions');
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
