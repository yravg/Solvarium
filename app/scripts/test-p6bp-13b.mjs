// P6BP-203..212 live-session-2 tab behaviour. Node, no browser.
import { readFileSync } from 'node:fs';
import { setCode } from '../src/workspace/logic/inspectorDetail.js';
import * as W from '../src/workspace/p6bp/w13b.js';
import * as E from '../src/workspace/p6bp/w5.js';
import { gridCatalogue } from '../src/workspace/p6bp/catalogue.js';
import strings from '../src/i18n/ws/p6bp13b.json' with { type: 'json' };
import p5 from '../src/i18n/ws/p6bp5.json' with { type: 'json' };

let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL  ' + m); } else console.log('PASS  ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a)));
const src = (file) => readFileSync(new URL('../src/workspace/p6bp/' + file, import.meta.url), 'utf8');

ok(Object.keys(strings.en).join() === Object.keys(strings.id).join(), 'en and id share the p6bp13b keys');

{
  const posts = [{ id: '1', author: 'Ada', at: 2, text: 'mine' }, { id: '2', author: 'Bea', at: 1, text: 'other' }];
  eq(W.discussionList(posts, 'all', 'Ada', 'oldest').map((p) => p.text), ['other', 'mine'], '203 All lists the own post');
  eq(W.discussionList(posts, 'received', 'Ada', 'newest').map((p) => p.text), ['mine'], '203 Received lists the own post');
  eq(W.discussionList(posts, 'sent', 'Ada', 'newest').map((p) => p.text), ['other'], '203 Sent does not list the own post');
  const t0 = 1700000000000;
  eq(W.relativeWhen(t0, t0 + 10000).key, 'ws.p6bp13b.less_min', '203 under a minute');
  eq(W.relativeWhen(t0, t0 + 60000).key, 'ws.p6bp13b.one_min', '203 one minute');
  eq(W.relativeWhen(t0, t0 + 5 * 60000), { key: 'ws.p6bp13b.n_min', n: 5 }, '203 the label moves as time passes');
  const disc = src('Discussion.jsx');
  ok(disc.includes('discussionList') && disc.includes('relativeWhen') && disc.includes("setText('')"), '203 the tab clears the entry and shows the relative time');
}

{
  const at = Date.UTC(2026, 10, 7, 12);
  eq(W.noteHeading(at, 'admin'), '07-Nov-26 : admin', '204 notes heading');
  eq(W.feedbackLine('admin', at, 'done'), 'admin @ 07-Nov-26 : done', '204 feedback line');
  eq(W.newFeedbackEnabled({ feedback: [] }), false, '204 New stays disabled before an add');
  eq(W.newFeedbackEnabled({ feedback: [{ id: 'f' }] }), true, '204 New is enabled once a line exists');
  const fb = src('Feedback.jsx');
  ok(fb.includes('noteHeading') && fb.includes('feedbackLine') && fb.includes('newFeedbackEnabled'), '204 the panes use those formats');
}

{
  eq(W.topicChoices('less').includes('Lessons Learned'), true, '205 search finds a topic');
  ok(W.topicChoices('').includes('Constraints') && W.topicChoices('').includes('Corrective Actions'), '205 the topic list is the live set');
  const marked = W.sanitizeHtml(W.editorApply('Wear a hat', 'bullets') + W.editorApply('site', 'link', 'https://example.com/a'));
  ok(marked.includes('<ul>') && marked.includes('<li>') && marked.includes('href="https://example.com/a"'), '205 bullets and a link stay');
  const dirty = W.sanitizeHtml('<script>alert(1)</script><b>ok</b><a href="javascript:alert(1)">x</a><img src="https://example.com/a.png">');
  ok(dirty.includes('<b>ok</b>') && !dirty.includes('script') && !dirty.includes('javascript') && !dirty.includes('<img') && dirty.includes('href="https://example.com/a.png"'), '205 script and javascript are dropped; an image is only a link');
  const note = src('Notebook.jsx');
  ok(note.includes('topicChoices') && note.includes('sanitizeHtml') && note.includes('editorApply') && note.includes('p6bp4-topic-del'), '205 Add searches topics and Modify sanitises');
}

{
  const added = W.insertNewStep([{ name: 'Dig', weight: 1, pct: 0, desc: '' }]);
  eq(added.steps[1].name, '(New step)', '206 Add inserts (New step)');
  eq(added.editing, 1, '206 the new name opens in edit');
  const app = W.appendTemplate([{ name: 'Dig', weight: 1, pct: 0, desc: '' }], [{ name: 'Review', weight: 1, pct: 0, desc: '' }, { name: 'Sign', weight: 1, pct: 0, desc: '' }]);
  eq(app.steps.map((s) => s.name), ['Dig', 'Review', 'Sign'], '206 a template appends after the existing steps');
  eq(app.selected, [1, 2], '206 the appended rows are selected');
  eq([W.moveAllowed([0, 1]), W.moveAllowed([1])], [false, true], '206 Move is disabled while several rows are selected');
  const gone = W.deleteSteps(['A', 'B', 'C'].map((name) => ({ name })), [1]);
  eq([gone.steps.map((s) => s.name), gone.selected], [['A', 'C'], [1]], '206 Delete has no prompt stand-in: the next row is selected');
  ok(src('Steps.jsx').includes('deleteSteps') && !src('Steps.jsx').includes('confirm('), '206 the steps delete asks nothing');
}

{
  const row = E.addExpense([])[0];
  eq([row.item, row.accrual, row.units, row.price, row.budgeted, row.actual, row.remaining, row.auto], ['(New Expense Item)', 'CL_Uniform', 0, 0, 0, 0, 0, false], '207 Add defaults');
  eq(p5.en['ws.p6bp5.acc_uniform'], 'Uniform over Activity', '207 accrual reads Uniform over Activity');
  eq(W.expenseView(row), { item: '(New Expense Item)', accrual: 'CL_Uniform', units: '0.000', price: '0.00', budgeted: '0.00', actual: '0.00', remaining: '0.00', auto: false }, '207 units and money show the P6 decimals');
  ok(src('Expenses.jsx').includes('expenseView') && src('Expenses.jsx').includes('p6bp-exp-del'), '207 the grid shows the defaults; Delete is untouched');
}

{
  const project = {
    activities: [{ id: 'A', name: 'A', dur: 1, preds: [], codes: [] }],
    ext: { F16: { codeTypes: [
      { name: 'Phase', scope: 'global', values: ['FOUND', 'STRUC'], desc: { FOUND: 'Foundation', STRUC: 'Structure' } },
      { name: 'Dept', scope: 'eps', values: ['CON'], desc: { CON: 'Construction' } },
    ], codes: { A: { Phase: 'FOUND' } } } },
  };
  eq(W.codesInScope(project.ext.F16.codeTypes, 'global').map((t) => t.name), ['Phase'], '208 Global lists only that scope');
  eq(W.codesInScope(project.ext.F16.codeTypes, 'eps').map((t) => t.name), ['Dept'], '208 EPS is its own band set');
  eq(W.codeBands(W.codesInScope(project.ext.F16.codeTypes, 'global')).length, 1, '208 one band per code type');
  eq(W.currentCode(project.ext.F16, 'A', 'Phase'), 'FOUND', '208 the current value is preselected');
  const added = W.addCodeValue(project, 'Phase', 'FIN', 'Finish');
  ok(added.ext.F16.codeTypes[0].values.includes('FIN'), '208 a new value is added on the type');
  const assigned = setCode(added, 'A', 'Phase', 'STRUC');
  eq(assigned.project.ext.F16.codes.A, { Phase: 'STRUC' }, '208 a second value of the same type replaces the first');
  ok(src('Codes.jsx').includes('codeBands') && src('Codes.jsx').includes('p6bp4-code-remove'), '208 the assign window is wired; Remove is untouched');
}

{
  const docs = [
    { id: '1', title: 'OSHA', category: 'Regulatory/Compliance', url: 'https://example.com/osha' },
    { id: '2', title: 'Design', category: 'Design', privateLoc: 'javascript:alert(1)', publicLoc: 'https://example.com/d' },
  ];
  eq(W.docGroups(docs).map((g) => g.category), ['Regulatory/Compliance', 'Design'], '209 the grid groups by category');
  eq(W.projectBand('EC', docs).name, 'EC', '209 Assign groups under the project');
  eq(strings.en['ws.p6bp13b.proj_band'], 'Project: {name}', '209 the band caption is Project: name');
  const fields = W.detailFields({ title: 'OSHA', ref: 'R1', author: 'Ada', version: '2', date: '07-Nov-26', category: 'Regulatory/Compliance', status: 'Draft', deliverable: true, privateLoc: 'file:///x', publicLoc: 'https://example.com/d', description: 'Hat' });
  eq([fields.title, fields.ref, fields.author, fields.version, fields.date, fields.category, fields.status, fields.deliverable, fields.description], ['OSHA', 'R1', 'Ada', '2', '07-Nov-26', 'Regulatory/Compliance', 'Draft', true, 'Hat'], '209 Details lists every field');
  eq([W.launchUrl(fields.privateLoc), W.launchUrl(fields.publicLoc)], ['', 'https://example.com/d'], '209 Launch allows http and https only');
  ok(src('WpDocs.jsx').includes('detailFields') && src('WpDocs.jsx').includes('launchUrl') && src('WpDocs.jsx').includes('p6bp-doc-remove'), '209 details are read-only in the tab; Remove is untouched');
}

{
  const rows = [{ name: 'Zone', type: 'Text' }, { name: 'Flag', type: 'Indicator' }, { name: 'Start', type: 'Start Date' }];
  eq(W.udfChoices(rows, ['Zone'], 'flag').map((r) => r.name), ['Flag'], '210 search filters available fields');
  eq(W.moveUdf(['Zone'], 'Flag', 'add'), ['Zone', 'Flag'], '210 > adds the picked field');
  eq(W.moveUdf(['Zone', 'Flag'], 'Flag', 'up'), ['Flag', 'Zone'], '210 up reorders');
  eq(W.INDICATORS.map((i) => i.id), ['', 'red', 'yellow', 'green', 'blue', 'clear'], '210 the indicator popup is blank, four colours, clear');
  ok(W.isIndicator('Indicator') && !W.isIndicator('Text'), '210 only an indicator opens the popup');
  ok(src('Udf.jsx').includes('INDICATORS') && src('Udf.jsx').includes('udfChoices'), '210 the picker and the popup are on the tab');
}

{
  const a = { id: 'A', dur: 8, asg: [{ type: 'RT_Labor', budget: 577, actual: 0, remain: 577, cost: 34600, costActual: 0, costRemain: 34600 }] };
  const base = { id: 'A', dur: 8, asg: [{ type: 'RT_Labor', budget: 192, actual: 0, remain: 192, cost: 13440, costActual: 0, costRemain: 13440 }] };
  const project = { activities: [a], resources: [] };
  const units = W.summaryLive(project, a, 'units', base);
  eq(units.rows[0].cells[5], 192 - 577, '211 unit variance is baseline at completion minus current');
  const cost = W.summaryLive(project, { ...a, exp: [{ budgeted: 10, actual: 0, remaining: 10 }] }, 'cost', base);
  eq(cost.rows.map((r) => r.id), ['laborCost', 'nonlaborCost', 'materialCost', 'expenses', 'total'], '211 cost rows');
  eq(cost.rows[0].cells[5], 13440 - 34600, '211 cost variance is baseline minus current');
  eq(cost.rows[3].cells[0], 10, '211 expenses are their own row');
  eq([W.formatMoney(34600), W.formatMoney(-21160)], ['$34,600.00', '($21,160.00)'], '211 currency and parentheses');
  const dates = W.summaryLive(project, { tgtStart: 10, origStart: 10, actStart: null, remainStart: 10, remLateStart: 40, es: 10, ls: 40, tgtFinish: 20, origFinish: 20, actFinish: null, remainFinish: 20, remLateFinish: 50, ef: 18, lf: 50 }, 'dates', { tgtStart: 3, tgtFinish: 12 });
  eq(dates.columns, ['current', 'original', 'actual', 'remEarly', 'remLate', 'early', 'late', 'baseline'], '211 date columns');
  eq(dates.rows[0].cells, [10, 10, null, 10, 40, 10, 40, 3], '211 start row');
  eq(dates.rows[1].cells[7], 12, '211 baseline finish');
  ok(src('Summary.jsx').includes('summaryLive') && src('Summary.jsx').includes('formatMoney'), '211 the summary tab uses the live rows');
}

{
  eq(W.resourceGridMenu().map((m) => m.key), ['ws.p6bp13b.menu_cols'], '212 the grid menu is only Customize Resource Columns');
  eq(strings.en['ws.p6bp13b.dlg_cols'], 'Resource Assignment Columns', '212 dialog title');
  const groups = W.resourceGroups(gridCatalogue('resources').columns);
  eq(groups.map((g) => g.group), W.RES_GROUPS, '212 the P6 groups, in order');
  ok(groups.find((g) => g.group === 'General').columns.some((c) => c.id === 'rsrcName'), '212 General keeps Resource ID Name');
  ok(groups.find((g) => g.group === 'Activity User Defined').columns.length === 0, '212 an empty group still exists');
  eq(W.columnMoves({ side: '', id: '' }), { right: false, left: false }, '212 > and < are greyed until a pick');
  eq(W.columnMoves({ side: 'available', id: 'role' }), { right: true, left: false }, '212 a pick on the left enables >');
  eq(W.columnMoves({ side: 'selected', id: 'role' }), { right: false, left: true }, '212 a pick on the right enables <');
  const grid = src('Grid.jsx');
  const res = src('Resources.jsx');
  ok(grid.includes('onContext') && res.includes('resourceGridMenu') && src('AssignColumns.jsx').includes('columnMoves'), '212 right-click opens that dialog');
}

if (fail) { console.log('test-p6bp-13b: ' + fail + ' failed of ' + n); process.exit(1); }
console.log('test-p6bp-13b: ' + n + ' checks');
