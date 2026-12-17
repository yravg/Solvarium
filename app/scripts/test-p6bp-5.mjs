// P6BP-110..125, 142, 145: discussion, feedback, expenses, risks, documents, the two hidden tabs, PROJCOST lines.
import fs from 'node:fs';
import { parseXER, xerToProject, writeBackXER } from '../src/io/xer.js';
import { groupsOf } from '../src/workspace/p6bp/columns.js';
import { bodyOf, menuFor } from '../src/workspace/p6bp/tabs.js';
import * as W from '../src/workspace/p6bp/w5.js';
import strings from '../src/i18n/ws/p6bp5.json' with { type: 'json' };

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL  ' + m); } else console.log('PASS  ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a)));

{
  ok(W.addPost({}, 'A', '  ', 'Ada') == null, 'an empty discussion post is refused');
  const b = W.addPost({}, 'A', ' hello ', 'Ada', 2);
  eq(b.A.posts[0].text, 'hello', 'a post keeps the trimmed text');
  const both = W.addPost(b, 'A', 'other', 'Bea', 1);
  eq(W.visiblePosts(both.A.posts, 'sent', 'Ada', 'newest').map(p => p.text), ['hello'], 'Sent is only the signed-in author');
  eq(W.visiblePosts(both.A.posts, 'received', 'Ada', 'oldest').map(p => p.text), ['other'], 'Received is everyone else');
  eq(W.visiblePosts(both.A.posts, 'all', 'Ada', 'oldest').map(p => p.at), [1, 2], 'Oldest to Newest is the reverse of the default');
  eq(W.visiblePosts(both.A.posts, 'all', 'Ada', 'newest').map(p => p.at), [2, 1], 'the default order is Newest to Oldest');
  eq([W.authorOf({}), W.authorOf({ userName: ' Ada ' })], ['You', 'Ada'], 'the author is the signed-in name, otherwise You');
}

{
  ok(W.addNote({}, 'A', '   ') == null, 'an empty note is refused');
  const n = W.addNote({}, 'A', ' bring bolts ', 5);
  eq(n.A.notes[0].text, 'bring bolts', 'Add appends a note on the activity');
  const f = W.addFeedback(n, 'A', ' done ', 6);
  ok(f.A.feedbackNew === true && f.A.feedback[0].text === 'done' && f.A.notes.length === 1, 'Add on feedback ticks New and leaves the notes');
  ok(W.setFeedbackNew(f, 'A', false).A.feedbackNew === false, 'the New flag can be cleared');
}

{
  let exp = W.addExpense([]);
  const id = exp[0].id;
  exp = W.patchExpense(exp, id, 'units', '4', 0);
  exp = W.patchExpense(exp, id, 'price', '5', 0);
  eq(exp[0].budgeted, 20, 'budgeted cost is units times price');
  exp = W.patchExpense(exp, id, 'budgeted', '30', 0);
  exp = W.patchExpense(exp, id, 'units', '9', 0);
  eq(exp[0].budgeted, 30, 'a typed budgeted cost stays when units change');
  exp = W.patchExpense(exp, id, 'auto', true, 50);
  eq([exp[0].actual, exp[0].remaining], [15, 15], 'auto compute actuals follows the percent');
  exp = W.patchExpense(exp, id, 'actual', '4', 50);
  ok(exp[0].auto === false && exp[0].actual === 4, 'typing an actual cost turns auto compute off');
  const p = { activities: [{ id: 'A', name: 'Dig', actCost: 100 }] };
  const saved = W.commitExpenses(p, 'A', exp);
  eq(saved.project.activities[0].actCost, 104, 'actCost stays the sum, resource actuals included');
  ok(p.activities[0].actCost === 100 && !p.activities[0].exp, 'the commit is a copy');
  const gone = W.commitExpenses(saved.project, 'A', W.deleteExpense(saved.project.activities[0].exp, id));
  eq([gone.project.activities[0].exp.length, gone.project.activities[0].actCost], [0, 100], 'Delete drops the line and its actual from the sum');
  const spec = W.colsOf('expenses');
  eq(W.groupsOf ? [] : groupsOf(spec.catalogue).map(g => g.group), ['ws.p6bp5.grp_costs', 'ws.p6bp5.grp_general', 'ws.p6bp5.grp_units'], 'the expense chooser groups are Costs, General, Units');
  ok(spec.defaults.join() === 'item,category,accrual,units,price,budgeted,actual,remaining,vendor,auto', 'the grid starts on the ten P6 expense columns');
  ok(!spec.defaults.includes('atCost') && spec.catalogue.some(c => c.field === 'atCost'), 'At Completion Cost is available, not on by default');
  eq(W.derived(exp[0], { actName: 'Dig', projectName: 'P', count: 1 }).atCost, 4 + exp[0].remaining, 'at completion cost is actual plus remaining');
}

{
  const reg = [{ id: 'R-01', title: 'Rain', category: 'Float', source: 'drag', status: 'accepted', owner: 'Ada', acts: ['A'] }];
  const snap = JSON.stringify(reg);
  const bag = W.linkRisk({}, 'A', 'R-01', reg);
  eq(bag.A.risks, ['R-01'], 'Assign links a register risk to the activity');
  eq(JSON.stringify(reg), snap, 'the register itself is not edited');
  ok(W.linkRisk(bag, 'A', 'nope', reg) == null, 'Assign refuses a risk that is not in the register');
  eq(W.riskRows(reg, bag.A.risks)[0], { id: 'R-01', name: 'Rain', category: 'Float', type: 'drag', status: 'accepted', owner: 'Ada' }, 'the grid reads the register through the link');
  eq(W.unlinkRisk(bag, 'A', 'R-01').A.risks, [], 'Remove unlinks');
  eq(JSON.stringify(reg), snap, 'Remove does not edit the register either');
  eq(W.pickRegister([{ id: 'R-02' }], reg).map(r => r.id), ['R-02'], 'the open register wins when it has rows');
  eq(W.pickRegister([], reg).map(r => r.id), ['R-01'], 'otherwise the stored register is used');
}

{
  ok(W.addDoc({}, 'A', { title: '  ' }).error === 'ws.p6bp5.err_title', 'a document needs a title');
  ok(W.addDoc({}, 'A', { title: 'Plan', url: 'javascript:alert(1)' }).error === 'ws.p6bp5.err_url', 'a link must be http or https');
  const d = W.addDoc({}, 'A', { title: ' Plan ', status: 'Draft', wp: true, url: 'https://example.com/a' });
  eq([d.bag.A.docs[0].title, d.bag.A.docs[0].url, d.bag.A.docs[0].wp], ['Plan', 'https://example.com/a', true], 'Assign stores title, status, the work-product flag and the link');
  ok(W.addDoc({}, 'A', { title: 'Bare' }).bag.A.docs[0].url === '', 'the link is optional');
  const edited = W.patchDoc(d.bag, 'A', d.bag.A.docs[0].id, { status: 'Final' });
  eq(edited.bag.A.docs[0].status, 'Final', 'Details edits the document fields');
  eq(W.removeDoc(d.bag, 'A', d.bag.A.docs[0].id).A.docs, [], 'Remove drops the document');
}

{
  ok(W.TASK_COLS.length >= 6 && W.CM_COLS.map(c => c[1]).join() === 'ws.p6bp5.cm_name,ws.p6bp5.cm_type,ws.p6bp5.cm_bic,ws.p6bp5.cm_bicini,ws.p6bp5.cm_status', 'Tasks has the Lean columns and Contract Management has its five');
  eq([bodyOf('discussion'), bodyOf('expenses'), bodyOf('tasks'), bodyOf('cmdocs')], ['discussion', 'expenses', 'tasks', 'cmdocs'], 'the five bodies are registered');
  ok(menuFor('expenses').columns === true && menuFor('discussion').columns === false, 'Customize Columns is on Expenses only among these tabs');
}

const xer = [
  'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tdb\tProject Management\tUSD',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\texport_flag', '%R\t1\tSYN\t1\t2024-10-14 08:00\tY',
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt', '%R\t1\tY\tStd\t8',
  '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\tstatus_code\ttarget_drtn_hr_cnt\trev_fdbk_flag',
  '%R\t10\t1\t\t1\tA\tDig\tTK_NotStart\t80\tY',
  '%T\tPROJCOST', '%F\tcost_item_id\tproj_id\ttask_id\tcost_name\tcost_load_type\ttarget_qty\tcost_per_qty\ttarget_cost\tact_cost\tremain_cost\tvendor_name\tauto_compute_act_flag\tcost_type_id',
  '%R\t5\t1\t10\tHaul\tCL_Start\t4\t5\t30\t12\t18\tYard\tN\tFuel',
  '%R\t6\t1\t10\tFee\tCL_End\t1\t0\t\t0\t0\tOffice\tY\t',
  '%E',
].join('\r\n');

{
  const { project } = xerToProject(xer);
  const a = project.activities[0];
  eq(a.exp.map(e => e.item), ['Haul', 'Fee'], 'each PROJCOST row is a line, including a zero actual');
  eq([a.exp[0].budgeted, a.exp[0].actual, a.exp[0].accrual, a.exp[0].vendor, a.exp[1].auto], [30, 12, 'CL_Start', 'Yard', true], 'the line keeps budget, actual, accrual, vendor and auto compute');
  eq(a.actCost, 12, 'actCost is still the sum of the actuals');
  ok(project.ext.P6BP.A.feedbackNew === true, 'rev_fdbk_flag Y is the feedback New flag');
  const edited = {
    ...project,
    ext: { ...project.ext, P6BP: { A: { ...project.ext.P6BP.A, feedbackNew: false } } },
    activities: project.activities.map(x => ({ ...x, exp: x.exp.map(e => e.id === '5' ? { ...e, actual: 15 } : e), actCost: 15 })),
  };
  const back = xerToProject(writeBackXER(xer, edited, { source: xer })).project;
  const b = back.activities[0];
  eq([b.exp.find(e => e.item === 'Haul').actual, b.exp.length, b.actCost], [15, 2, 15], 'expense lines export and import again');
  ok(back.ext.P6BP.A.feedbackNew === false, 'clearing New exports rev_fdbk_flag N');
  const px = parseXER(writeBackXER(xer, edited, { source: xer }));
  eq(px.tables.TASK.rows[0].rev_fdbk_flag, 'N', 'the TASK row carries the flag');
}

{
  eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian carry the same keys');
  ok(Object.values(strings.en).every(s => s === s.trim()), 'captions are trimmed');
  const read = (f) => fs.readFileSync(new URL('../src/workspace/p6bp/' + f, import.meta.url), 'utf8');
  const disc = read('Discussion.jsx'), exp = read('Expenses.jsx'), docs = read('WpDocs.jsx'), hid = read('Hidden.jsx'), risk = read('Risks.jsx');
  ok(disc.includes('api.setExt(EXT') && disc.includes('p6bp-disc-post-btn') && disc.includes("useState('newest')"), 'discussion posts through setExt and sorts newest first');
  ok(exp.includes('api.commit') && exp.includes('p6bp-exp-del') && exp.includes('ColumnChooser'), 'expenses commit once and open the column chooser');
  ok(docs.includes('noopener noreferrer') && docs.includes('p6bp-doc-details-btn') && docs.includes('disabled={locked || !pick}'), 'document links are safe and Details stays grey until a row is picked');
  ok(hid.includes('p6bp-cm-refresh') && hid.includes('p6bp-not-connected') && !hid.slice(0, hid.indexOf("kind === 'cmdocs'")).includes('<button'), 'Tasks has no buttons; both hidden tabs say not connected');
  ok(risk.includes('registerStore') && risk.includes('p6bp-risk-remove'), 'risks assign from the register');
  ok(read('Feedback.jsx').includes('p6bp-fb-new') && read('Feedback.jsx').includes('addFeedback'), 'feedback has the New flag');
}

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
