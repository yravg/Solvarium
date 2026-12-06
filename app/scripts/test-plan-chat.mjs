// WF-T17 "building and checking a schedule from words and documents": the planning turns of the chat (agent/planChat.js routes and readers,
// agent/planApp.js glue, io/pdfGantt.js) on synthetic files and the construction demo, through the same App mixins the chat runs
// (scripts/agent-harness.mjs). Every change is a proposal; the Accept tests go through agentDecide. Usage: node scripts/test-plan-chat.mjs
//
// Hand-computed facts:
//   PDF text: A1030 prints 5 d from Mon 25-Jan-27 to Fri 05-Feb-27 = 10 working days on a 5-day week, 12 on 7 -> flagged; the other rows fit.
//   Calendar network (start Mon 2024-07-01, wd5): A 5 d -> B 5 d. Old: A days 0-4, B days 7-11, F 12 -> finish 12/07/2024.
//     Holiday Wed 03/07/2024 (day 2): A 0,1,3,4,7 (F 8), B 8,9,10,11,14 (F 15) -> finish 15/07/2024, +3 calendar days.
//     6-day week, no holiday: A 0-4 (F 5), B 5,7,8,9,10 (F 11) -> finish 11/07/2024, -1 calendar day.
//   BoQ: A Excavate 300 m3 / (50 per day x 2 crews) = 3 d (was 5); B Pour 40 m3 / (8 x 2) = 2.5 -> 3 d (was 5); C has no norm; row D unmatched.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import * as P from '../src/agent/planChat.js';
import * as G from '../src/io/pdfGantt.js';
import { readActivityList } from '../src/io/activityList.js';
import { csvToWorkbook } from '../src/io/xlsxGantt.js';
import { grids } from '../src/io/importTemplates.js';
import { routeAnswer } from '../src/agent/answers.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const realTimeout = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);
let n = 0; const ok = (c, m, extra = '') => { assert.ok(c, m + (extra ? ' :: ' + String(extra).slice(0, 600) : '')); n++; };

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export * as CA from ${here('agent/contextAnswer.js')};\nexport * as D from ${here('agent/dcma.js')};\n` });
const { E, CA, D } = kit;

// --- routes: the workflow wordings reach their key; the chat's own wordings keep theirs
const R = (m) => routeAnswer(m);
for (const [m, k] of [["Make this schedule DCMA-clean for Friday's submission", 'subqa'], ['Is the schedule ready for submission?', 'subqa'], ['Fix lags', 'fixlags'], ['Convert the lags to activities', 'fixlags'], ['Fix hard constraints', 'fixhard'],
  ['Is the critical path credible?', 'cpreview'], ['Review the logic and driving path before issue', 'cpreview'], ['Set a 6-day working week calendar with 1 May 2027 as a holiday', 'calendar'], ['Add 25/12/2024 as a holiday to the calendar', 'calendar'],
  ['Which activities have no discipline code?', 'uncoded'], ['Load resources: 4 welders on all Install activities', 'resload'], ['Which templates do we have?', 'template'],
  ['New schedule for a 3 storey office building starting 5 January 2027', 'newsched'],
  ['Before we submit on Friday, run the DCMA 14 check and list the housekeeping fixes.', 'subqa'], ['Fix the open ends first.', 'subqa'],
  ['Build a schedule from this Excel activity list with id, name, duration and predecessors, starting 1 March.', 'newsched'], ['Which rows could not be read?', 'newsched'],
  ['We need a level 2 programme for a three-storey office by tomorrow. Build it.', 'newsched'], ['Now add a commissioning phase at the end.', 'newsched'],
  ['Review the driving path before issue: does the critical path make sense?', 'cpreview'], ['Which links look questionable?', 'cpreview'],
  ['Load the resources and show the histogram and the levelled finish.', 'resload'], ['Did the finish move after levelling?', 'resload'],
  ['Set the durations from the BoQ quantities and productivity norms, in cubic metres per day.', 'newsched'], ['Show the basis for each activity.', 'newsched'],
  ['Set up the project calendar: six-day week, public holidays, Ramadan hours and a night-shift crew calendar.', 'calendar'], ['Convert the durations to the new calendar.', 'calendar'],
  ['Map our WBS and activity codes to the contract structure, so no activity is uncoded.', 'uncoded'], ['How many are still uncoded?', 'uncoded']]) ok(R(m) === k, `route: "${m}" -> ${k}`, R(m));
for (const m of ['Run DCMA checks', 'Fix open ends', 'Show critical path', 'Level resources', 'Show the driving path', 'Where are the calendars?', 'Open the template library', 'Double the duration of #A5'])
  ok(!P.PLAN_ROUTES.some(r => r.test(m)) || R(m) !== P.PLAN_ROUTES.find(r => r.test(m)).key, `route: "${m}" is not a planning route`, R(m));

// --- dates: a range, ISO, dd/mm/yyyy, words; the work week
{ const d = P.datesIn('1 May 2027, shutdown from 20 December 2027 to 3 January 2028, 2027-08-17 and 25/12/2027');
  ok(d.length === 4 && d[0].from === '2027-05-01' && d[1].from === '2027-12-20' && d[1].to === '2028-01-03' && d[2].from === '2027-08-17' && d[3].from === '2027-12-25', 'datesIn: four dates, one range', JSON.stringify(d));
  ok(P.calendarAsk('6-day week').week.join('') === '1111110' && P.calendarAsk('we work Sunday to Thursday').week.join('') === '1111001', 'calendarAsk: 6-day week Mon-Sat; Sunday to Thursday'); }

// --- PLAN-05 PDF Gantt text layer -> rows, the date check, the activity-list CSV
const GANTT = '[page 1] Activity ID Activity Name Original Duration Start Finish WBS C1 Civil works A1000 Notice to proceed 0 04-Jan-27 04-Jan-27 A1010 Mobilise site 5 04-Jan-27 08-Jan-27 A1020 Clear and grub 10 11-Jan-27 22-Jan-27\n[page 2] Activity ID Activity Name A1030 Excavate, zone A 5 25-Jan-27 05-Feb-27 A1040 Pour slab 3d 08/02/2027 10/02/2027';
{ const g = G.ganttRows(GANTT), bad = g.rows.map(G.dateCheck);
  ok(g.rows.length === 5 && g.rows.map(r => r.id).join() === 'A1000,A1010,A1020,A1030,A1040' && g.rows[3].name === 'Excavate, zone A' && g.rows[3].page === 2 && g.pages === 2, 'ganttRows: 5 rows with names and pages', JSON.stringify(g));
  ok(bad.filter(Boolean).length === 1 && /5 d printed, 10 working days on a 5-day week \(12 on 7\)/.test(bad[3]), 'dateCheck: only A1030 (5 d printed, 10 wd)', bad.join(' | '));
  const sheets = grids(csvToWorkbook(new TextEncoder().encode(G.ganttCsv(g.rows)).buffer)), r = readActivityList(sheets[0].grid, { today: '2026-01-01' });
  ok(r.ok && r.value.project.activities.length === 5 && r.value.meta.list.start === '2027-01-04' && r.value.project.activities.find(a => a.id === 'A1030').cstr.day === 21, 'the CSV reads as an activity list: start 04/01/2027, A1030 SNET day 21', r.ok ? JSON.stringify(r.value.meta.list.mapping) : r.error);
  ok(G.ganttRows('[page 1] Scope of work. The contractor shall complete the works by 12 March 2027.').rows.length === 0, 'ganttRows: a scope text has no rows'); }

// --- PLAN-10 calendar proposal on the hand network
const wk = (p) => p.calendars.wd5;
const calNet = () => { const base = E.datasets.construction(); const H = 60; return { key: 'custom', name: 'SYN cal', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H) }, resources: [], currency: '', activities: [
  { id: 'A', name: 'Excavate', dur: 5, preds: [], req: {}, cal: 'wd5' }, { id: 'B', name: 'Pour', dur: 5, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, note: base.note }; };
{ const p = calNet(), solve = (x) => E.solveCPM(x);
  const c = P.calendarPlan(p, { startDate: '2024-07-01', msg: 'Add 3 July 2024 as a holiday to the calendar', solve });
  ok(c.fix && c.fix.days.join() === '2' && /12\/07\/2024 → \*\*15\/07\/2024\*\* \(\+3 calendar days\)/.test(c.text) && /A \+1 d|B \+1 d|B \+3 d/.test(c.text), 'calendar: holiday 03/07 -> finish 12/07 -> 15/07 (+3)', c.text);
  ok(E.solveCPM(c.project).F.B === 15 && !wk(c.project).isWork[2] && wk(p).isWork[2], 'applyPlanOp: day 2 off in the new calendar, the source untouched; B finishes F 15');
  const s = P.calendarPlan(p, { startDate: '2024-07-01', msg: 'Set a 6-day working week', solve });
  ok(s.fix && s.fix.week.join('') === '1111110' && /12\/07\/2024 → \*\*11\/07\/2024\*\* \(−1 calendar days\)/.test(s.text), '6-day week: finish 11/07/2024 (−1)', s.text);
  const none = P.calendarPlan(p, { startDate: '2024-07-01', msg: 'Set a 5-day week', solve });
  ok(!none.fix && /Nothing to change/.test(none.text), 'the same week and no date: nothing to change', none.text);
  const lines = [{ text: 'Public holidays 2024: Independence Day 3 July 2024', src: 'holidays.pdf' }];
  const fromDoc = P.calendarPlan(p, { startDate: '2024-07-01', msg: 'use these holidays in the calendar', lines, solve });
  ok(fromDoc.fix && /holidays\.pdf: "Public holidays 2024: Independence Day 3 July 2024"/.test(fromDoc.text), 'a holiday list: the date keeps its source line', fromDoc.text);
  ok(/Calendars book/.test(P.calendarPlan({ ...p, ext: { F03: {} } }, { startDate: '2024-07-01', msg: '6-day week', solve }).text), 'a Calendars book (F03): the change is sent there, no proposal'); }

// --- PLAN-11 codes: uncoded, the dictionary match, applyPlanOp
{ const p = { ...calNet(), activities: [...calNet().activities, { id: 'C', name: 'Install pipe spools', dur: 3, preds: [], req: {}, cal: 'wd5' }, { id: 'M', name: 'Handover', dur: 0, preds: [], req: {}, cal: 'wd5' }], ext: { F16: { codes: { A: { Discipline: 'CIV' } } } } };
  const u = P.uncoded(p, 'discipline');
  ok(u.type === 'Discipline' && u.ids.join() === 'B,C' && u.total === 3, 'uncoded: B and C lack Discipline (M is a milestone)', JSON.stringify(u));
  const m = P.codeMatch(p, [{ value: 'CIV', text: 'Civil: excavate, pour concrete' }, { value: 'PIP', text: 'Piping: install pipe spools, weld' }], 'Discipline');
  ok(m.rows.map(r => r.id + '=' + r.value).join() === 'A=CIV,B=CIV,C=PIP', 'codeMatch: A, B civil, C piping', JSON.stringify(m));
  const q = P.applyPlanOp(p, { op: 'plan:codes', type: 'Discipline', set: { B: 'CIV', C: 'PIP' } });
  ok(q.ext.F16.codes.C.Discipline === 'PIP' && q.ext.F16.codes.A.Discipline === 'CIV' && !p.ext.F16.codes.C, 'applyPlanOp codes: merged, source untouched'); }

// --- PLAN-12 path review on a hand network: A -> B FS+2, B carries an MSO
{ const p = calNet(); p.activities[1] = { ...p.activities[1], preds: [{ id: 'A', type: 'FS', lag: 2 }], cstr: { type: 'MSO', day: 9 } };
  const r = P.pathReview(p, E.solveCPM(p));
  ok(r.path.join() === 'A,B' && r.findings.some(f => f.kind === 'lag' && /A → B FS\+2/.test(f.text)) && r.findings.some(f => f.kind === 'hard') && r.fixIds.has('B'), 'pathReview: the lag and the hard constraint on the path', JSON.stringify(r.findings)); }

// --- PLAN-08 BoQ
{ const p = { ...calNet(), activities: [...calNet().activities, { id: 'C', name: 'Backfill', dur: 4, preds: [], req: {}, cal: 'wd5' }] };
  const b = P.boqRows([{ name: 'BoQ', rows: [['Bill of quantities'], ['Activity ID', 'Description', 'Qty', 'Unit', 'Norm per day'], ['A', 'Excavate', '300', 'm3', '50'], ['', 'Pour', '40', 'm3', '8'], ['C', 'Backfill', '120', 'm3', ''], ['D', 'Landscaping', '10', 'm2', '5']] }]);
  ok(b && b.rows.length === 4 && b.rows[0].row === 3, 'boqRows: header on row 2, four lines', JSON.stringify(b));
  const plan = P.boqPlan(p, b, { crews: 2 });
  ok(plan.rows.map(r => r.id + ':' + r.dur).join() === 'A:3,B:3' && plan.noNorm.map(r => r.id).join() === 'C' && plan.unmatched.map(r => r.ref).join() === 'D', 'boqPlan: A 3 d, B 3 d (2.5 up), C no norm, D unmatched', JSON.stringify(plan)); }

// --- PLAN-06 / 07 templates and crews from words
{ const { TEMPLATES } = await import('../src/workspace/logic/templateLib.js');
  const t = P.templateAsk('New schedule for a 3 storey office building starting 5 January 2027', TEMPLATES);
  ok(t && /Multi-storey/.test(t.template.name) && t.params.floors === 3 && t.start === '2027-01-05', 'templateAsk: building, 3 floors, start 05/01/2027', JSON.stringify(t && { n: t.template.name, p: t.params, s: t.start }));
  const w3 = P.templateAsk('We need a level 2 programme for a three-storey office by tomorrow. Build it.', TEMPLATES);
  ok(w3 && /Multi-storey/.test(w3.template.name) && w3.params.floors === 3, 'templateAsk: three-storey is 3 floors', JSON.stringify(w3 && w3.params));
  ok(!P.templateAsk('Start the substation template for 2 transformers', TEMPLATES), 'templateAsk: no substation template');
  ok(P.crewAsk('Load resources: 4 welders on all Install activities') === 'Assign 4 welders to all Install activities' && P.crewAsk('load manpower') === null, 'crewAsk'); }

// --- the chat, headless, on the construction demo: proposals and Accept
const mk = () => { const app = kit.makeApp(E.datasets.construction(), { startDate: '2024-07-15' }); app.agentAnalysis = async () => null; app.opened = []; app.wsOpen = (id, o) => { app.opened.push([id, o]); return { ok: true }; };
  app.commits = []; app.wsCommit = (edited, label) => { const cpm = E.solveCPM(edited); if (!cpm.ok) return { ok: false, error: cpm.error }; app.commits.push(label); app.project = edited; app.baseline = cpm; return { ok: true, cpm }; }; // App.wsCommit: the one commit path (re-solve, one undo step)
  return app; };
const ask = async (app, q, o) => { const k = app.state.agent.msgs.length; await app.agentSend(q, 'planner', o); return app.state.agent.msgs.slice(k).filter(m => m.role === 'agent'); };
const lagsOf = (p) => D.runHealth(p, E.solveCPM(p)).find(x => x.title === 'Lags');
{ const app = mk(), [m] = await ask(app, "Make this schedule DCMA-clean for Friday's submission");
  ok(/Pre-submission check/.test(m.text) && /\| Lags \| 3 \/ 41 \(7\.3%\) \| FAIL \|/.test(m.text) && /Lags: 3 fixes; say "Fix lags"/.test(m.text) && /Source: Validation checks/.test(m.text), 'subqa: the table with Lags 3/41 FAIL and the lag group', m.text);
  ok(m.proposal && m.proposal.fix && m.proposal.fix.kind === 'cleanse' && m.proposal.edits.length === 3, 'subqa: the lag fixes as a cleanse proposal', JSON.stringify(m.proposal && m.proposal.edits));
  const before = E.solveCPM(app.project).makespan;
  app.agentDecide(m.t, true);
  ok(app.project.activities.some(a => a.id === 'A6-L') && lagsOf(app.project).status === 'pass' && E.solveCPM(app.project).makespan === before, 'Accept: Wait activities inserted, Lags passes, the finish does not move', JSON.stringify(lagsOf(app.project))); }
{ const app = mk(), [m] = await ask(app, 'Is the critical path credible?');
  ok(/Driving path review/.test(m.text) && /A24 → A27 FS\+2/.test(m.text) && m.proposal && m.proposal.edits.length === 1, 'cpreview on the demo: the A24 → A27 lag, one fix proposed', m.text); }
{ const app = mk(), [m] = await ask(app, 'Set a 6-day working week with 15 August 2024 as a holiday');
  ok(m.proposal && m.proposal.action.kind === 'plan_fix' && m.proposal.action.fix.op === 'plan:calendar' && /Holidays added: 15\/08\/2024/.test(m.text) && /20\/11\/2024 → \*\*31\/10\/2024\*\*/.test(m.text), 'calendar on the demo: a proposal with the holiday, finish 20/11 -> 31/10/2024', m.text);
  const f0 = E.solveCPM(app.project).makespan;
  await app.agentDecide(m.t, true); await new Promise(r => realTimeout(r, 20));
  ok(app.project.calendars.wd5.week[5] === 1 && app.project.calendars.wd5.isWork[31] === 0 && app.commits.length === 1 && E.solveCPM(app.project).makespan === f0 - 20, 'Accept: one commit, Saturdays work, 15/08/2024 (day 31) off, finish 20 days earlier', app.commits.join());
  const [w] = await ask(mk(), 'Set a 6-day working week'); const auto = mk(); auto.state.agent.msgs.push({ ...w }); auto._autoApply = true; await auto.agentDecide(w.t, true); auto._autoApply = false;
  ok(!auto.commits.length && /needs your own Accept/.test(auto.state.agent.msgs.slice(-1)[0].text), 'an automatic apply never changes a calendar'); }
{ const app = mk(), [m] = await ask(app, 'Load resources: 4 laborers on all Piling activities');
  ok(m.proposal && /Laborers demand of all #piling activities to 4/.test(m.text), 'resload: through the rule parser (set_resource)', m.text);
  app.agentDecide(m.t, true);
  ok(app.project.activities.filter(a => /piling/i.test(a.name)).every(a => a.req.LAB === 4), 'Accept: LAB 4 on the piling activities');
  const [w] = await ask(mk(), 'Load resources: 4 welders on all Install activities');
  ok(!w.proposal && /No resource of this schedule matches "welders"/.test(w.text), 'resload: an unknown resource is named, nothing proposed', w.text); }
{ const app = mk(), [m] = await ask(app, 'New schedule for a 3 storey office building starting 5 January 2027');
  ok(m.proposal && m.proposal.action.kind === 'open_template' && /14 activities, 20 links/.test(m.text) && /Start 05\/01\/2027/.test(m.text), 'newsched: the building template preview, Accept opens it', m.text);
  let opened = null; app.builderOpen = async (res, mode) => { opened = { res, mode }; };
  await app.agentDecide(m.t, true); await new Promise(r => realTimeout(r, 20));
  ok(opened && opened.mode === 'new' && opened.res.project.activities.length === 14 && opened.res.startDate === '2027-01-05', 'Accept: builderOpen new project, 14 activities from 05/01/2027');
  const [w] = await ask(mk(), 'New schedule for a wind farm starting 5 January 2027');
  ok(/opened \*\*New schedule\*\*/i.test(w.text), 'newsched without a template: the wizard opens prefilled', w.text); }
{ const [m] = await ask(mk(), 'Which activities have no discipline code?');
  ok(/carries no activity codes/.test(m.text) && /code the schedule to this/.test(m.text), 'uncoded on the demo: no code types, the path to code it', m.text); }

// --- attached files (contextChatTurn hands them to planDocTurn first)
{ const app = mk(), ref = { name: 'Contractor print.pdf', kind: 'document', text: GANTT, pages: 2, truncated: false, sheets: [] }; let imported = null;
  app.importFile = async (file, opts) => { imported = { name: file.name, text: await file.text(), opts }; };
  const r = await CA.contextChatTurn(app, { msg: 'turn this into a schedule and tell me what does not add up', refs: [ref] });
  await new Promise(res => realTimeout(res, 20));
  ok(r && /5 activity rows/.test(r.reply.text) && /A1030 Excavate, zone A \(p\. 2\): 5 d printed/.test(r.reply.text) && /OCR/.test(r.reply.text), 'PDF Gantt: rows, the mismatch with its page, the OCR note', r && r.reply.text);
  ok(imported && imported.opts.preview && /^Activity ID,Activity Name/.test(imported.text) && /Contractor print \(from PDF\)\.csv/.test(imported.name), 'PDF Gantt: the CSV goes to the import check (preview), nothing loaded'); }
{ const app = mk(), ref = { name: 'scan.pdf', kind: 'document', text: '[page 1] Drawing title block', sheets: [] };
  const r = await CA.contextChatTurn(app, { msg: 'rebuild the schedule from this Gantt print', refs: [ref] });
  ok(r && /no activity rows/.test(r.reply.text) && /OCR, which Solvarium does not have/.test(r.reply.text), 'a PDF with no rows: the truthful refusal', r && r.reply.text); }
{ const app = mk(), ref = { name: 'ITB.pdf', kind: 'document', text: '[page 1] Invitation to tender. Scope of work: construction of a 3 storey office building. [page 2] Commencement date: 5 January 2027. Completion date: 30 November 2027.', sheets: [] };
  const r = await CA.contextChatTurn(app, { msg: 'tender programme from this', refs: [ref] });
  ok(r && /opened \*\*New schedule\*\*/.test(r.reply.text) && /page 2/.test(r.reply.text) && app.opened.some(([id, o]) => id === 'F190' && o.drop && o.drop.source === 'pdf'), 'ITB PDF: the wizard opens with the answers and their pages', r && r.reply.text); }
{ const app = mk(), ref = { name: 'BoQ.xlsx', kind: 'table', sheets: [{ name: 'BoQ', rows: [['Activity ID', 'Description', 'Qty', 'Unit', 'Norm per day'], ['A3', 'Site clearing', '600', 'm2', '100'], ['A99', 'Unknown', '5', 'nr', '1']] }] };
  const r = await CA.contextChatTurn(app, { msg: 'durations from these quantities, 2 crews per front', refs: [ref] });
  ok(r && /A3 Site clearing: 600 m2 ÷ \(100\/day × 2\) = \*\*3 d\*\*/.test(r.reply.text) && /row 3 A99/.test(r.reply.text) && r.reply.proposal && r.reply.proposal.edits[0].after === 3, 'BoQ: A3 600 / (100 x 2) = 3 d, A99 unmatched, a duration proposal', r && r.reply.text); }
{ const app = mk(), ref = { name: 'coding.xlsx', kind: 'table', sheets: [{ name: 'Discipline', rows: [['Code', 'Description'], ['CIV', 'Civil: excavation, piling, drainage, ground slab'], ['ARC', 'Architectural: partitions, plastering, decorations']] }] };
  const r = await CA.contextChatTurn(app, { msg: 'code the schedule to this dictionary', refs: [ref] });
  ok(r && r.reply.proposal && r.reply.proposal.action.fix.op === 'plan:codes' && /Discipline/.test(r.reply.text) && r.reply.proposal.action.fix.set.A6 === 'CIV', 'coding dictionary: a codes proposal (A6 Drainage -> CIV)', r && r.reply.text);
  const k = app.state.agent.msgs.length; app.agentPush({ role: 'agent', text: r.reply.text, proposal: r.reply.proposal, chips: [], mode: 'rules' }); const t = app.state.agent.msgs[k].t;
  app.agentDecide(t, true); await new Promise(res => realTimeout(res, 20));
  ok(((app.project.ext || {}).F16 || {}).codes && app.project.ext.F16.codes.A6.Discipline === 'CIV', 'Accept: the codes are kept with the activity codes (ext.F16)'); }

// --- chat-100 PLAN wordings (no file attached). A question is read-only: it must not level or edit the open schedule.
const snap = (a) => JSON.stringify([(a.project.activities || []).map(x => [x.id, x.dur, x.status, JSON.stringify(x.preds), x.req]), a.project.calendars[a.project.defaultCal].week, a.leveled ? 1 : 0, ((a.project.ext || {}).F16 || {}).codes || null]);
const body = (t) => String(t || '').replace(/^Earlier on similar projects:[^\n]*\n?/, '').trim();
const lead = (t) => /^(?:\*\*|Proposal|Draft)/.test(body(t));
const notHelp = (t) => !/I can query the schedule or propose edits|I do not know/.test(body(t));
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Before we submit on Friday, run the DCMA 14 check and list the housekeeping fixes.');
  ok(lead(m.text) && /DCMA/.test(m.text) && /[0-9]/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-02 question: DCMA table, no edit', m && m.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Fix the open ends first.');
  ok(lead(m.text) && /open|Open|fix|Fix|Accept|proposal|Proposal/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-02 follow: open ends proposal, schedule unchanged', m && m.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Build a schedule from this Excel activity list with id, name, duration and predecessors, starting 1 March.');
  ok(lead(m.text) && /schedule|Schedule|activit|Activit|mapping|Mapping/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-03 question: mapping, no file, no schedule written', m && m.text);
  const [w] = await ask(app, 'Which rows could not be read?');
  ok(lead(w.text) && /row|Row|refus|Refus|could not|none|no |[0-9]/.test(w.text) && !/could not be read|I do not know/.test(w.text) && snap(app) === before, 'PLAN-03 follow: refused rows, none', w && w.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'We need a level 2 programme for a three-storey office by tomorrow. Build it.');
  ok(lead(m.text) && /activit|Activit|schedule|Schedule|programme|Programme|level|Level/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-06 question: office programme preview', m && m.text);
  const [w] = await ask(mk(), 'Now add a commissioning phase at the end.');
  ok(lead(w.text) && /commission|Commission|activit|Activit/.test(w.text) && notHelp(w.text), 'PLAN-06 follow: commissioning phase', w && w.text); }
{ const app = mk(), { factsOf } = await import('../src/agent/answersApp.js'), { planReply } = await import('../src/agent/planApp.js');
  const m = await planReply(app, 'cpreview', 'Review the driving path before issue: does the critical path make sense?', factsOf(app));
  ok(m && lead(m.text) && /critical|Critical|driving|Driving|path|Path/.test(m.text) && !/I do not know/.test(m.text), 'PLAN-12 question via the plan route (the chat gate may still steal "before issue")', m && m.text);
  const before = snap(app), [w] = await ask(app, 'Which links look questionable?');
  ok(lead(w.text) && /link|Link|logic|Logic|soft|Soft|[0-9]|none|None|no /.test(w.text) && notHelp(w.text) && snap(app) === before, 'PLAN-12 follow: questionable links, unchanged', w && w.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Load the resources and show the histogram and the levelled finish.');
  ok(lead(m.text) && /histogram|Histogram|resource|Resource|level|Level/.test(m.text) && notHelp(m.text) && snap(app) === before && !app.leveled, 'PLAN-13 question: histogram from the CPM, not levelled', m && m.text);
  const [w] = await ask(app, 'Did the finish move after levelling?');
  ok(lead(w.text) && /finish|Finish|level|Level|moved|[0-9]/.test(w.text) && notHelp(w.text) && snap(app) === before, 'PLAN-13 follow: finish did not move', w && w.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Set the durations from the BoQ quantities and productivity norms, in cubic metres per day.');
  ok(lead(m.text) && /duration|Duration|norm|Norm|quantit|Quantit|BoQ|boq/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-08 question: BoQ rule, no file, durations unchanged', m && m.text);
  const [w] = await ask(app, 'Show the basis for each activity.');
  ok(lead(w.text) && /basis|Basis|norm|Norm|quantit|Quantit/.test(w.text) && notHelp(w.text) && snap(app) === before, 'PLAN-08 follow: no basis without a BoQ', w && w.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'Convert the durations to the new calendar.');
  ok(lead(m.text) && /duration|Duration|calendar|Calendar|convert|Convert/.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-10 follow: durations stay in working days', m && m.text); }
{ const app = mk(), before = snap(app), [m] = await ask(app, 'How many are still uncoded?');
  ok(lead(m.text) && /[0-9]|uncoded|Uncoded|none|None|no /.test(m.text) && notHelp(m.text) && snap(app) === before, 'PLAN-11 follow: uncoded count', m && m.text); }

console.log(`plan chat: ${n} checks passed`);
process.exit(0);
