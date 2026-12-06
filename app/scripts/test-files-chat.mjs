// WF-T18 files in and out from the chat (agent/filesChat.js wording and texts, agent/filesApp.js glue, agent/subMerge.js): back to P6 with the
// round-trip check, print the Gantt, Excel look-ahead, MS Project .mpp, subcontractor merge. Synthetic schedules only. Usage: node scripts/test-files-chat.mjs
//
// The master (calendar all7, start Mon 2024-07-01, working days = calendar days, data date day 4 = 05/07/2024):
//   A Excavate 3 d (complete 0-3, WBS Civil) -> B Pour 2 d (active from 3, 1 d left, Civil) -> M Handover (milestone, Civil)
//   D Order steel 1 d (Supply) -> M.   Progressed CPM: B 3-5, D 4-5, M 5: makespan 5, finish day 4 = 05/07/2024.
// The subcontractor file "MEP-programme.xml" (its own day 0 = 2024-07-08, so offset +7), activities R Pour (milestone, no predecessor),
//   A MEP mobilise 2 d <- R, X MEP install 3 d <- A, H Handover (milestone) <- X.
//   Id A is taken in the master, so every file id gets the prefix MEP- (MEP-R, MEP-A, MEP-X, MEP-H). Ties: R has no predecessor in the file and
//   the master has one "Pour" (B): B -> MEP-R. H has a predecessor and the master has one "Handover" (M): MEP-H -> M.
//   After: MEP-R at 5 (after B), MEP-A 5-7, MEP-X 7-10, MEP-H 10, M 10: makespan 5 -> 10 (+5), master finish 05-Jul-24 -> 10-Jul-24 (the app date format).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export * as PA from ${here('agent/answersApp.js')};\nexport * as AN from ${here('agent/answers.js')};\nexport * as FC from ${here('agent/filesChat.js')};\nexport * as FA from ${here('agent/filesApp.js')};\nexport * as SM from ${here('agent/subMerge.js')};\nexport * as PR from ${here('agent/progressAttach.js')};\nexport * as HD from ${here('workspace/logic/homeDrop.js')};\nexport * as XR from ${here('io/xer.js')};\nexport * as XP from ${here('io/xerPlan.js')};\n` });
const { E, PA, AN, FC, FA, SM, PR, HD, XR, XP } = kit;
let n = 0; const ok = (c, m, extra = '') => { assert.ok(c, m + (extra ? ' :: ' + extra : '')); n++; };

const base = E.datasets.construction();
const mk = (over = {}) => ({
  key: 'custom', name: 'SYN master', unit: 'd', horizon: 60, defaultCal: 'all7', calendars: base.calendars, resources: [], currency: '', dataDate: 4,
  activities: [
    { id: 'A', name: 'Excavate', dur: 3, preds: [], req: {}, cal: 'all7', wbs: 'Civil', status: 'Complete', actStart: 0, actFinish: 3 },
    { id: 'B', name: 'Pour', dur: over.B || 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil', status: 'Active', actStart: 3, remain: (over.B || 2) - 1 },
    { id: 'D', name: 'Order steel', dur: 1, preds: [], req: {}, cal: 'all7', wbs: 'Supply' },
    { id: 'M', name: 'Handover', dur: 0, preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'D', type: 'FS', lag: 0 }], req: {}, cal: 'all7', wbs: 'Civil' },
  ],
});
const sub = () => ({
  key: 'custom', name: 'MEP programme', unit: 'd', horizon: 40, defaultCal: 'all7', calendars: base.calendars, resources: [],
  activities: [
    { id: 'R', name: 'Pour', dur: 0, preds: [], req: {} },
    { id: 'A', name: 'MEP mobilise', dur: 2, preds: [{ id: 'R', type: 'FS', lag: 0 }], req: {} },
    { id: 'X', name: 'MEP install', dur: 3, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {} },
    { id: 'H', name: 'Handover', dur: 0, preds: [{ id: 'X', type: 'FS', lag: 0 }], req: {} },
  ],
});
const app = (p = mk()) => kit.makeApp(p, { custom: true, startDate: '2024-07-01' });
const ask = async (a, q) => { const r = await PA.answerTurn(a, q); return r && r.reply; };
// the open schedule's .xer as state/io.js xerTextOpen writes it (toXER, writeBackXER, the plan on screen)
const xerOf = (p) => { const cpm = E.solveCPM(p); const x = XR.markSoftLinks(XR.writeBackXER(E.toXER(p, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 1)) }), p, {}), p); return XP.applyPlan(x, p, XP.planFor(p, { cpm, start: '2024-07-01' }), { code: 'SYN' }); };

// --- routes: each request reaches its route, and the existing ones keep theirs
const R = (q) => AN.routeAnswer(q);
for (const [q, k] of [['send this update back to P6', 'p6back'], ['send the client the XER', 'p6back'], ['submit the schedule in P6 format', 'p6back'], ['run the round-trip check before I hand the file back to P6', 'p6back'],
  ['export XER', 'export'], ['print the Gantt A3 landscape for the wall', 'print'], ['PDF of the critical path Gantt, A3 landscape, for the monthly report', 'print'],
  ['Excel look-ahead for the site team, 3 weeks, by area', 'laxlsx'], ['3-week look-ahead for zone A as Excel for the foremen', 'laxlsx'], ['the subcontractor sent an .mpp file', 'mpp'],
  ['merge the MEP update into the master', 'merge'], ['print the 3-week look-ahead for the site meeting', 'draft'], ['3-week look-ahead', 'lookahead'], ['Export schedule summary PDF', null], ['how do I export to P6', null]])
  ok(R(q) === k, `route "${q}" -> ${k}`, String(R(q)));
ok(new Set(AN.ANSWER_ROUTES.map(r => r.key)).size === AN.ANSWER_ROUTES.length, 'route keys stay unique with the file routes in');
for (const [q, k] of [
  ['Here is our rev 08 and the contractor\'s rev 08. What is different between them?', 'p6back'],
  ['Show the logic changes only.', 'p6back'],
  ['What changed in the file that was not carried over?', 'p6back'],
  ['Does it keep the calendars and the UDFs?', 'p6back'],
  ['What if it has no dates in it?', 'mpp'],
  ['Which interface milestones were created?', 'merge'],
  ['Add blank progress columns.', 'laxlsx'],
  ['Make it A1 instead.', 'print'],
]) ok(R(q) === k, `route "${q}" -> ${k}`, String(R(q)));

// --- wording
ok(JSON.stringify(FC.printAsk('print the Gantt A3 landscape for the wall')) === JSON.stringify({ paper: 'A3', orientation: 'landscape', pages: null, critical: false }), 'printAsk: A3 landscape');
ok(JSON.stringify(FC.printAsk('PDF of the critical path Gantt on A1 portrait, fit to 2 pages')) === JSON.stringify({ paper: 'A1', orientation: 'portrait', pages: 2, critical: true }), 'printAsk: A1 portrait, 2 pages, critical');
ok(JSON.stringify(FC.laAsk('Excel look-ahead for the site team, 3 weeks, by area')) === JSON.stringify({ weeks: 3, resource: '', wbs: '', byArea: true }), 'laAsk: 3 weeks by area, "the site team" is no resource', JSON.stringify(FC.laAsk('Excel look-ahead for the site team, 3 weeks, by area')));
ok(JSON.stringify(FC.laAsk('3-week look-ahead for zone A as Excel for the foremen')) === JSON.stringify({ weeks: 3, resource: '', wbs: 'A', byArea: false }), 'laAsk: zone A is a WBS filter, not a resource "zone"');
ok(FC.mergeIntent('merge this into the master') && FC.mergeIntent('integrate the steel programme with the master schedule') && !FC.mergeIntent('what is the master finish'), 'mergeIntent');

// --- PLAN-04 / IMP-004: .mpp is readable (Project 2010+); chat and Home drop still name the Save As XML fallback
{ const r = await ask(app(), 'the subcontractor sent an .mpp file');
  ok(/File > Save As/.test(r.text) && /XML Format/.test(r.text) && /Project 2010/.test(r.text) && /P6 \.xer/.test(r.text), 'mpp: reads Project 2010+ with Save As XML fallback', r.text); }
ok(HD.dzText('unsupported', { ext: 'mpp' }).key === 'import.mpp_xml' && HD.dzText('unsupported', { ext: 'MPP' }).key === 'import.mpp_xml' && HD.dzText('unsupported', { ext: 'zip' }).key === 'parity.import_unsupported', 'Home drop row: an .mpp names the password/older fallback, another type stays generic');

// --- WORK-10: Excel look-ahead. Window [4, 25): B (3-5), D (4-5), M (5); A is complete. By area: Civil B, M; Supply D.
{ const a = app(); let got = null; a.downloadBlob = (name, blob) => { got = { name, blob }; }; a.exportBase = () => 'SYN';
  const r = await ask(a, 'Excel look-ahead for the site team, 3 weeks, by area');
  ok(got && got.name === 'SYN-lookahead-3w.xlsx' && got.blob.size > 0, 'look-ahead: the workbook is downloaded', got && got.name);
  ok(/3 activities from 05\/07\/2024 to 25\/07\/2024/.test(r.text) && /- Civil: 2/.test(r.text) && /- Supply: 1/.test(r.text) && /Source: look-ahead from the data date/.test(r.text), 'look-ahead: 3 activities, 2 sheets by area, the window and the source', r.text);
  ok(r.matches[0].ids.join() === 'B,D,M', 'look-ahead: the rows in start order B, D, M', r.matches[0].ids.join()); }
{ const la = { weeks: 3, fromIso: '2024-07-05', toIso: '2024-07-25', rows: [{ id: 'B', name: 'Pour', wbs: 'Civil', start: '2024-07-04', finish: '2024-07-05', dur: 2, resources: '', float: 0, critical: true }] };
  const [sh] = FC.lookaheadBook(la, { dataDate: '2024-07-05' }), grid = sh.rows.map(r => [...r]);
  grid[4][9] = '2024-07-04'; grid[4][11] = 50; // a foreman fills Actual Start and % Complete
  const back = PR.progressFromGrid(grid);
  ok(back.ok && back.rows.length === 1 && back.rows[0].id === 'B' && back.rows[0].pct === 50 && back.rows[0].start === '04/07/2024' && back.statusDate === '05/07/2024', 'look-ahead sheet: filled and sent back, it reads as a progress return (progressAttach)', JSON.stringify(back)); }
{ const r = await ask(app(), '2-week look-ahead for zone Z as Excel');
  ok(/No activity of .* in WBS "Z"/.test(r.text) && /no workbook was made/.test(r.text), 'look-ahead: an empty window says so and makes no file', r.text); }

// --- WORK-11: print the Gantt opens F47 Print with the words' setup
{ const a = app(); let opened = null; a.wsOpen = (id, props) => { opened = { id, props }; return { ok: true }; };
  const r = await ask(a, 'print the Gantt A3 landscape for the wall');
  ok(opened && opened.id === 'F47' && opened.props.tab === 'print' && opened.props.setup.paper === 'A3' && opened.props.setup.orientation === 'landscape' && !opened.props.setup.filter, 'print: F47 print tab, A3 landscape', JSON.stringify(opened));
  ok(/Print preview is open/.test(r.text) && /Save as PDF/.test(r.text) && r.opens[0].feature === 'F47', 'print: the reply says Print > Save as PDF and keeps an Open chip', r.text);
  const r2 = await ask(a, 'PDF of the critical path Gantt on A1 portrait');
  ok(opened.props.setup.paper === 'A1' && opened.props.setup.orientation === 'portrait' && /No saved filter named "critical"/.test(r2.text), 'print: critical asked, no saved filter: every row prints and the reply says so', r2.text);
  const p = mk(); p.ext = { F24: { saved: [{ name: 'Critical path only', def: {} }] } };
  const b = app(p); b.wsOpen = a.wsOpen;
  await ask(b, 'PDF of the critical path Gantt, A3 landscape, on 2 pages');
  ok(opened.props.setup.filter === 'Critical path only' && opened.props.setup.fit.mode === 'pages' && opened.props.setup.fit.n === 2, 'print: a saved "critical" filter and fit to 2 pages are set', JSON.stringify(opened.props.setup));
  const c = app(); c.wsOpen = () => ({ ok: false, error: 'F47 is locked' });
  ok((await ask(c, 'print the Gantt')).warn, 'print: a window that does not open is a warning with the reason'); }

// --- UPDATE-16 / WORK-09 / PLAN-20: the round-trip check, then the export proposal
{ const p = mk(), a = app(p); a.xerTextOpen = () => xerOf(p); a.exportBase = () => 'SYN';
  const r = await ask(a, 'send this update back to P6');
  if (process.env.SHOW) console.log(r.text);
  ok(/Round-trip check of SYN\.xer/.test(r.text) && /No differences\*\* in 4 activities/.test(r.text), 'round trip: clean, 4 activities', r.text);
  ok(/\| Activities \| 4 \| 4 \|/.test(r.text) && /\| Links \| 3 \| 3 \|/.test(r.text) && /\| With actuals \| 2 \| 2 \|/.test(r.text) && /\| Complete \| 1 \| 1 \|/.test(r.text) && /\| In progress \| 1 \| 1 \|/.test(r.text), 'round trip: counts of activities, links, actuals, complete, in progress match', r.text);
  ok(/\| Data date \| 05\/07\/2024 \| 05\/07\/2024 \|/.test(r.text) && /\| Finish \(CPM\) \| 05\/07\/2024 \| 05\/07\/2024 \|/.test(r.text), 'round trip: data date and CPM finish read back the same', r.text);
  ok(/Strict DCMA 14 before export: \d+ pass, \d+ warn, \d+ fail/.test(r.text) && r.proposal && r.proposal.action.kind === 'export_xer' && /Accept downloads the \.xer/.test(r.text), 'round trip: DCMA line, then the export proposal (Accept downloads; no saved version)', r.text);
  let opened = 0; a.openXerDialog = () => { opened++; };
  a.state.agent.msgs = [{ role: 'agent', t: 9, proposal: r.proposal }];
  PA.actionDecide(a, 9, true, r.proposal, 'auto');
  ok(opened === 0 && a.state.agent.msgs[0].proposal.status === 'pending', 'export: an automatic accept is held');
  PA.actionDecide(a, 9, true, r.proposal, 'planner');
  ok(opened === 1 && a.state.agent.msgs[0].proposal.status === 'accepted', 'export: the planner\'s Accept opens the export'); }
{ const p = mk(), a = app(p); a.xerTextOpen = () => xerOf(mk({ B: 5 })); // a file that does not match the schedule: B 2 d on screen, 5 d in the file
  const r = await ask(a, 'Export to XER');
  ok(/\*\*\d+ differences?\*\* found/.test(r.text) && /- B original duration: 2 → 5/.test(r.text) && /Check the \d+ differences? above/.test(r.text) && r.matches[0].ids.includes('B'), 'round trip: a changed duration is listed (schedule → file) and B is in the match list', r.text); }
{ const p = mk(), a = app(p); a.xerTextOpen = () => xerOf(p);
  a._custom = { ...a._custom, name: 'SYN-rev1.xer', xer: xerOf(mk({ B: 4 })) }; // imported from a file where B was 4 d
  const r = await ask(a, 'Export for the client\'s P6 and tell me what changed');
  ok(/What P6 will see different from the imported file SYN-rev1\.xer: 1 duration change \(B 4 → 2 d\)/.test(r.text), 'PLAN-20: what changed since the imported original', r.text); }

// --- PLAN-18: a new subcontractor schedule filed under its own WBS node with tie-in links
{ const M = mk(), plan = SM.planSubMerge(M, sub(), { offset: 7, name: 'MEP-programme.xml' });
  ok(plan.ok && plan.mode === 'insert' && plan.phase === 'MEP-programme' && plan.prefix === 'MEP-', 'merge: a new schedule, filed under MEP-programme, prefix MEP-', JSON.stringify({ mode: plan.mode, phase: plan.phase, prefix: plan.prefix, error: plan.error }));
  ok(plan.added.join() === 'MEP-R,MEP-A,MEP-X,MEP-H' && plan.project.activities.length === 8 && new Set(plan.project.activities.map(a => a.id)).size === 8, 'merge: 4 activities added, 8 unique ids');
  ok(['A', 'B', 'D', 'M'].every(id => plan.project.activities.find(a => a.id === id).name === M.activities.find(a => a.id === id).name), 'merge: the master keeps its own ids');
  ok(JSON.stringify(plan.ties) === JSON.stringify([{ from: 'B', to: 'MEP-R', why: 'same name "Pour"' }, { from: 'MEP-H', to: 'M', why: 'same name "Handover"' }]), 'merge: ties B -> MEP-R (start milestone) and MEP-H -> M (finish milestone)', JSON.stringify(plan.ties));
  ok(plan.project.activities.every(a => a.id.startsWith('MEP-') ? a.wbs === 'MEP-programme' : true) && plan.project.activities.find(a => a.id === 'MEP-A').preds[0].id === 'MEP-R', 'merge: WBS node and the file\'s own links follow the new ids');
  const imp = SM.mergeImpact(E, M, plan.project, plan.ties);
  ok(imp.before === 5 && imp.after === 10 && imp.ties[1].at === 'M' && imp.ties[1].beforeDay === 5 && imp.ties[1].afterDay === 10, 'merge impact: makespan 5 -> 10, Handover M 5 -> 10', JSON.stringify(imp));
  const t = FC.mergeText(plan, imp, { name: 'MEP-programme.xml', fmt: (d) => kit.makeApp(mk(), { custom: true, startDate: '2024-07-01' }).fmtDate(d) });
  ok(/Master finish \(CPM\): 05-Jul-24 → 10-Jul-24 \(\+5 calendar days\)/.test(t) && /prefix \*\*MEP-\*\*/.test(t) && /B → MEP-R \(same name "Pour"\)/.test(t), 'merge text: the prefix, the ties and the finish impact', t); }
{ const S = sub(); S.activities.push({ id: 'Q', name: 'Excavate', dur: 0, preds: [{ id: 'H', type: 'FS', lag: 0 }], req: {} }); // feeds master A, which leads to B -> MEP-R -> ... -> Q: a loop
  const plan = SM.planSubMerge(mk(), S, { offset: 0, name: 'MEP' });
  ok(plan.ok && plan.skippedTies.length === 1 && /would close a loop/.test(plan.skippedTies[0].why) && E.solveCPM(plan.project).ok, 'merge: a tie that would close a loop is skipped, the result still solves', JSON.stringify(plan.skippedTies)); }
{ const S = sub(); S.activities[1] = { ...S.activities[1], status: 'Complete', actStart: 0, actFinish: 2 };
  const plan = SM.planSubMerge(mk(), S, { offset: -3, name: 'MEP' });
  ok(!plan.ok && /before the master's start/.test(plan.error), 'merge: a date before the master\'s day 0 refuses', plan.error); }

// --- UPDATE-19: the subcontractor's next update of activities already merged
{ const M2 = SM.planSubMerge(mk(), sub(), { offset: 7, name: 'MEP-programme.xml' }).project;
  const S2 = { ...sub(), activities: [
    { id: 'MEP-R', name: 'Pour', dur: 0, preds: [], req: {} },
    { id: 'MEP-A', name: 'MEP mobilise', dur: 2, preds: [{ id: 'MEP-R', type: 'FS', lag: 0 }], req: {}, status: 'Complete', actStart: 0, actFinish: 2 },
    { id: 'MEP-X', name: 'MEP install', dur: 4, preds: [{ id: 'MEP-A', type: 'FS', lag: 0 }], req: {} },
    { id: 'MEP-H', name: 'Handover', dur: 0, preds: [{ id: 'MEP-X', type: 'FS', lag: 0 }], req: {} },
    { id: 'MEP-Y', name: 'Testing', dur: 1, preds: [{ id: 'MEP-X', type: 'FS', lag: 0 }], req: {} }] };
  const plan = SM.planSubMerge(M2, S2, { offset: 7, name: 'MEP-update-2.xml' });
  ok(plan.ok && plan.mode === 'update' && plan.phase === 'MEP-programme', 'update: 4 of 5 ids known, read as an update of WBS MEP-programme', JSON.stringify({ mode: plan.mode, phase: plan.phase, error: plan.error }));
  const ch = Object.fromEntries(plan.updated.map(u => [u.id, u.changes]));
  ok(JSON.stringify(ch['MEP-A']) === JSON.stringify({ status: [null, 'Complete'], actStart: [null, 7], actFinish: [null, 9] }) && JSON.stringify(ch['MEP-X']) === JSON.stringify({ dur: [3, 4] }) && plan.updated.length === 2, 'update: MEP-A complete 7-9 (moved +7), MEP-X 3 -> 4 d', JSON.stringify(ch));
  ok(plan.added.join() === 'MEP-Y' && plan.project.activities.find(a => a.id === 'MEP-Y').wbs === 'MEP-programme' && plan.notInSub.length === 0, 'update: MEP-Y joins the node; nothing of the node is missing from the file');
  ok(!SM.planSubMerge(M2, sub2Same(M2), { offset: 0, name: 'x' }).ok, 'update: a file that changes nothing refuses'); }
function sub2Same(M2) { return { ...sub(), activities: M2.activities.filter(a => a.id.startsWith('MEP-')).map(a => ({ ...a })) }; }

// --- the Home drop + "merge this into the master": the proposal, then Accept = one commit
{ const a = app(); let committed = null; a.wsCommit = (p, label) => { committed = { p, label }; return { ok: true }; };
  a.state.importPreview = { kind: 'MSPXML', name: 'MEP-programme.xml', project: sub(), meta: { day0: '2024-07-08' } };
  ok(await FA.mergeDropped(a, a.state.importPreview, 'merge this into the master'), 'drop: merged as a proposal');
  const [u, m] = a.state.agent.msgs;
  ok(u.role === 'user' && m.proposal && m.proposal.action.kind === 'merge_sub' && a.state.importPreview === null && committed === null, 'drop: the question, the proposal, the import check cleared, nothing committed yet');
  ok(m.proposal.edits.filter(e => e.field === 'link').length === 2 && /10-Jul-24/.test(m.text), 'drop: 2 tie rows on the card and the finish impact in the text', m.text);
  PA.actionDecide(a, m.t, true, m.proposal, 'planner');
  await new Promise(r => setTimeout(r, 0));
  ok(committed && committed.label === 'Merge MEP-programme.xml' && committed.p.activities.length === 8 && committed.p.activities.find(x => x.id === 'M').preds.some(p => p.id === 'MEP-H'), 'Accept: one commit of the merged master (8 activities, M after MEP-H)', committed && committed.label);
  ok(a.state.agent.msgs.find(x => x.t === m.t).proposal.status === 'accepted', 'Accept: the card reads accepted');
  PA.actionDecide(a, m.t, true, m.proposal, 'planner'); await new Promise(r => setTimeout(r, 0));
  ok(a.state.agent.msgs[a.state.agent.msgs.length - 1].warn, 'Accept twice: the merge is gone from memory, the reply says so and nothing changes'); }
{ const a = app(); a.project = { ...a.project, activities: [] };
  ok(!(await FA.mergeDropped(a, { name: 'x.xml', project: sub(), meta: {} }, 'merge this into the master')), 'drop: no master open, the import goes on as before'); }
{ const r = await ask(app(), 'merge the MEP update into the master');
  ok(/drop the subcontractor's file here/.test(r.text) && /merge this into the master/.test(r.text), 'merge with no file waiting: says how', r.text); }

// --- chat-100 follow-ups with no file attached: the reply carries the words, and names the one path
{ const a = app();
  const hit = async (q, re, what) => { const r = await ask(a, q); ok(r && re.test(r.text) && /^(?:\*\*|Proposal:)/.test(r.text), what, r && r.text); };
  await hit('Here is our rev 08 and the contractor\'s rev 08. What is different between them?', /added|deleted|changed|[0-9]/, 'WORK-06: 0 added, deleted or changed until the second rev is dropped');
  await hit('Show the logic changes only.', /logic|link|pred/, 'WORK-06 follow: logic, link or predecessor');
  await hit('What changed in the file that was not carried over?', /carried over|not carried|changed|lost/, 'UPDATE-16 follow: carried over, with no .xer written here');
  await hit('Does it keep the calendars and the UDFs?', /calendar|UDF|udf|code/, 'WORK-09 follow: calendars, UDFs or codes');
  await hit('What if it has no dates in it?', /date|XML|xml|Save|save/, 'PLAN-04 follow: no dates, save as XML');
  await hit('The subcontractor sent a Microsoft Project .mpp file. Can you read it and check its logic?', /MS Project|mpp|XML|Project/, 'PLAN-04: .mpp, with the Save As XML path');
  await hit('Which interface milestones were created?', /milestone|interface|[0-9]/, 'PLAN-18 follow: 0 interface milestones');
  await hit('Add blank progress columns.', /column|blank|progress|Excel|xlsx/, 'WORK-10 follow: blank progress columns on the Excel look-ahead');
  a.wsOpen = () => ({ ok: true });
  await hit('Make it A1 instead.', /A1|PDF|pdf|print|Print/, 'WORK-11 follow: A1 print');
  const bare = FC.bareFileTurn('The subcontractor sent a Microsoft Project .mpp file. Can you read it and check its logic?');
  ok(bare && bare.key === 'mpp' && /mpp|XML|Project/.test(bare.reply.text) && bare.reply.text.startsWith('**'), 'PLAN-04 with no schedule: the .mpp reply still starts with the heading', bare && bare.reply.text);
  const dates = FC.bareFileTurn('What if it has no dates in it?');
  ok(dates && /date|XML|Save/.test(dates.reply.text) && dates.reply.text.startsWith('**'), 'PLAN-04 follow with no schedule: dates and Save As XML', dates && dates.reply.text); }

console.log(`test-files-chat: ${n} checks passed`);
