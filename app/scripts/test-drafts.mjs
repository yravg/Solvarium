// WF-T06 hand-in drafts (analysis/drafts): the facts of a hand-built network checked against hand-computed dates, the nine drafts (citations,
// "to fill" markers, missing facts said plainly, deterministic), the text -> report model round trip, the Word / Excel / PowerPoint packages,
// the chat wording, and every draft on the public samples (Spider 1 km road versions, the P6 demo .xer files). Usage: npm run test:drafts
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { draftFacts, MISSING } from '../src/analysis/drafts/facts.ts';
import { KINDS, draft, blocks, toModel, draftIntent, fmtDate } from '../src/analysis/drafts/drafts.ts';
import { runUpdate } from '../src/agent/update/periodUpdate.ts';
import { tiaRun } from '../src/analysis/forensics/tia.ts';
import { build } from '../src/workspace/logic/reportFormats.ts';
import { toPptx } from '../src/io/pptxWrite.ts';
import { spiderToProject } from '../src/io/spider.js';
import { xerToProject } from '../src/io/xer.js';
import { draftReply, pickEvent, buildDraft } from '../src/agent/draftChat.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- a hand-built network on a Mon-Fri calendar, day 0 = Mon 15 Jul 2024; F is exclusive (last working day = F - 1)
//   A Mobilise 5 d (done 15-19 Jul) -> B Earthworks 10 d, started Mon 22 Jul, 6 d remain at the data date Mon 29 Jul (day 14): 29 Jul-2 Aug, 5 Aug
//   A -> C Drainage 5 d, not started (baseline start 22 Jul): 29 Jul-2 Aug; float to D's start (Tue 6 Aug) = Mon 5 Aug = 1 wd
//   B, C -> D Pavement 10 d: Tue 6 Aug .. Mon 19 Aug; D, N -> M Completion (milestone) at D's exclusive finish (day 36), printed as
//   Mon 19 Aug: the one finish convention of the screens (util/finishDay.js, UX-04: a closing milestone reads its predecessor's day)
//   C -> N Landscaping 2 d: Mon 5 - Tue 6 Aug, float to M = 7 Aug..19 Aug = 9 wd
//   baseline (target) dates on the activities put M on 17 Aug; the previous version (data date day 7) has A done and nothing else started:
//   there D runs Mon 5 .. Fri 16 Aug and M reads Fri 16 Aug
const L = (id) => ({ id, type: 'FS', lag: 0 });
const mk = (dd, extra = {}, { bl = true } = {}) => ({ key: 'syn', name: 'Synthetic road', unit: 'd', horizon: 200, defaultCal: 'Std', resources: [], dataDate: dd,
  calendars: { Std: E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 200) },
  activities: [
    { id: 'A', name: 'Mobilise', dur: 5, wbs: 'Prelims', preds: [], blStart: 0, blFinish: 5 },
    { id: 'B', name: 'Earthworks', dur: 10, wbs: 'Civils', preds: [L('A')], blStart: 7, blFinish: 19 },
    { id: 'C', name: 'Drainage', dur: 5, wbs: 'Civils', preds: [L('A')], blStart: 7, blFinish: 12 },
    { id: 'D', name: 'Pavement', dur: 10, wbs: 'Civils', preds: [L('B'), L('C')], blStart: 21, blFinish: 33 },
    { id: 'N', name: 'Landscaping', dur: 2, wbs: 'Finishes', preds: [L('C')], blStart: 14, blFinish: 16 },
    { id: 'M', name: 'Completion', dur: 0, wbs: 'Milestones', preds: [L('D'), L('N')], blStart: 33, blFinish: 33 },
  ].map(a => { const x = { cal: 'Std', req: {}, ...a, ...(extra[a.id] || {}) }; if (!bl) { delete x.blStart; delete x.blFinish; } return x; }) });
const CUR = { A: { status: 'Complete', actStart: 0, actFinish: 5 }, B: { status: 'Active', actStart: 7, remain: 6 } };
const rev = (label, project) => ({ label, project, startDate: '2024-07-15' });
const prev = rev('Rev A', mk(7, { A: CUR.A })), cur = rev('Rev B', mk(14, CUR));
const contract = [{ act: 'M', name: 'Completion', contract: '2024-08-23' }];

console.log('facts of the open version');
const F = draftFacts({ revisions: [prev, cur], contract }).value;
eq([F.version, F.prevLabel, F.ddIso, F.startIso], ['Rev B', 'Rev A', '2024-07-29', '2024-07-15'], 'version labels and the data date');
eq(F.counts, { total: 6, complete: 1, active: 1, notStarted: 4, milestones: 1 }, 'status counts');
eq(F.finish, { iso: '2024-08-19', id: 'M', name: 'Completion' }, 'forecast finish: M reads Mon 19 Aug (as the status bar FINISH)');
eq(F.baseline, { iso: '2024-08-17', varCd: 2 }, 'baseline finish 17 Aug, +2 calendar days');
eq(F.critical.map(x => [x.id, x.tf]), [['B', 0], ['D', 0], ['M', 0]], 'critical path B, D, M (float 0 wd)');
eq([F.critical[2].start, F.critical[2].finish], ['2024-08-19', '2024-08-19'], 'the milestone row reads 19 Aug too');
eq(F.critical.find(x => x.id === 'D'), { id: 'D', name: 'Pavement', start: '2024-08-06', finish: '2024-08-19', tf: 0, wbs: 'Civils' }, 'D runs Tue 6 Aug .. Mon 19 Aug');
eq(F.nearCritical.map(x => [x.id, x.tf]), [['C', 1]], 'C near-critical with 1 wd');
eq(F.lateStarts.map(x => [x.id, x.blStart, x.start, x.lateCd]), [['C', '2024-07-22', '2024-07-29', 7]], 'C not started, baseline start 22 Jul, now 29 Jul (+7 cd)');
eq(F.milestones, [{ id: 'M', name: 'Completion', done: false, forecast: '2024-08-19', baseline: '2024-08-17', varBlCd: 2, previous: '2024-08-16', movePrevCd: 3, contract: '2024-08-23', varConCd: -4 }], 'milestone row: contract, baseline, previous, forecast');
eq([F.lookahead.fromIso, F.lookahead.toIso, F.lookahead.rows.map(r => r.id)], ['2024-07-29', '2024-08-18', ['B', 'C', 'N', 'D']], '3-week window from the data date: B, C, N, D (M is after it)');
eq(F.lookahead.rows.map(r => [r.critical, r.near]), [[true, false], [false, true], [false, false], [true, false]], 'look-ahead flags');
eq(F.recent, { days: 7, since: 'Rev A', finished: [], started: [{ id: 'B', name: 'Earthworks', date: '2024-07-22' }] }, 'since Rev A (7 days): B started (A was already done)');
eq(F.period.finish, runUpdate({ baseline: prev, previous: prev, current: cur }).finish, 'period = runUpdate of the same three versions');
eq(F.changes, { added: [], removed: [], duration: [], logic: [] }, 'no structural change between the versions');
ok(F.evm === null && F.missing.includes('evm'), 'no cost: earned value is missing, not zero');
ok(F.health && F.health.pass + F.health.warn + F.health.fail > 0 && F.health.score != null, 'health ran: ' + F.health.pass + ' pass, ' + F.health.warn + ' warn, ' + F.health.fail + ' fail');
eq(F.calendars, [{ id: 'Std', name: 'Std', days: 5, used: 6 }], 'calendar summary');

console.log('missing facts are named, not guessed');
const solo = draftFacts({ revisions: [cur] }).value;
ok(solo.missing.includes('prev') && solo.missing.includes('contract') && solo.period === null && solo.changes === null, 'no earlier version: prev and contract missing');
eq(solo.recent.finished.map(x => [x.id, x.date]), [['A', '2024-07-19']], 'no earlier version: the last 14 days (A finished Fri 19 Jul)');
eq(solo.recent.started.map(x => x.id), ['B'], 'B started 22 Jul, inside the 14 days; A on day 0 is not');
const nobl = draftFacts({ revisions: [rev('Rev B', mk(14, CUR, { bl: false }))] }).value;
ok(nobl.baseline === null && nobl.lateStarts.length === 0 && nobl.missing.includes('bl'), 'no baseline dates: no variance, bl missing');
const t0 = draft('weekly-email', nobl).value.text;
ok(t0.includes(MISSING.bl) && t0.includes(MISSING.prev) && !/baseline finish of/.test(t0), 'the draft says what is missing instead of a variance');

console.log('refusals');
eq(draftFacts({ revisions: [] }).code, 'no-schedule', 'no version');
eq(draftFacts({ revisions: [rev('x', { ...mk(0), activities: [] })] }).code, 'no-schedule', 'no activity');
const loop = mk(0); loop.activities[0].preds = [L('M')];
eq(draftFacts({ revisions: [rev('loop', loop)] }).code, 'cpm', 'a logic loop does not calculate');
eq(draft('memo', F).code, 'unknown-kind', 'unknown draft');
eq(draft('weekly-email', null).code, 'no-facts', 'no facts');
const bad = draftFacts({ revisions: [rev('loop', loop), cur] }).value;
ok(bad.missing.includes('unsolved:loop') && /Version loop does not calculate/.test(draft('monthly-narrative', bad).value.text), 'an earlier version that does not calculate is named');

console.log('the nine drafts');
// every line with a number outside tables, headings, the subject and the closing lists carries a citation that the Sources list resolves
function checkCited(text, label) {
  const body = text.split(/\n(## )?Sources:?\n/)[0].split(/\n(## )?Not in the schedule:?\n/)[0];
  const nSrc = (text.split(/\n(?:## )?Sources:?\n/)[1] || '').split('\n').filter(l => /^- \[\d+\]/.test(l)).length;
  for (const l of body.split('\n')) {
    const s = l.replace(/\[to fill:[^\]]*\]/g, '').replace(/^Subject:.*/, '').replace(/^#+ .*/, '').replace(/^\|.*/, '');
    if (/\d/.test(s.replace(/\[\d+\]/g, ''))) ok(/\[\d+\]/.test(s), label + ': cited: ' + l.slice(0, 70));
    for (const m of l.matchAll(/\[(\d+)\]/g)) ok(+m[1] >= 1 && +m[1] <= nSrc, label + ': [' + m[1] + '] resolves');
  }
}
for (const k of KINDS) {
  const d = draft(k.id, F);
  ok(d.ok && d.value.text.length > 100 && d.value.formats.length > 0, k.id + ' (' + k.wf + ') drafts');
  ok(!/undefined|NaN|\[object/.test(d.value.text), k.id + ': no undefined / NaN');
  eq(draft(k.id, F).value.text, d.value.text, k.id + ': deterministic');
  checkCited(d.value.text, k.id);
}
const em = draft('weekly-email', F).value.text;
ok(em.startsWith('Subject: Synthetic road: weekly schedule status at 29 Jul 2024'), 'email subject');
ok(!/^#/m.test(em) && /\nSources:\n- \[1\] /.test(em), 'email stays plain text: no markdown headings');
ok(em.includes('Forecast completion is 19 Aug 2024 (Completion) [2], 2 calendar days later than the baseline finish of 17 Aug 2024 [3].'), 'email: finish vs baseline with citations');
ok(/Since Rev A the forecast finish moved \d working days? later \[\d\]/.test(em), 'email: period move');
ok(em.includes('Hello [to fill: recipient]') && em.includes('[to fill: your name]'), 'email: recipient and signature left to fill');
const nar = draft('monthly-narrative', F).value.text;
ok(nar.includes('Started since Rev A [') && nar.includes('Earthworks (B, 22 Jul 2024)'), 'narrative: started this period');
ok(nar.includes('Float lost this period') && nar.includes('Drainage 5 to 1 wd'), 'narrative: float erosion from runUpdate');
ok(nar.includes('No activity was added or removed'), 'narrative: changes since the previous update');
const ms = draft('milestone-table', F).value.text;
ok(ms.includes('| M | Completion | 23 Aug 2024 | 17 Aug 2024 | 16 Aug 2024 | 19 Aug 2024 | +2 | +3 | -4 |'), 'milestone table row');
const la = draft('lookahead-sheet', F).value.text;
ok(la.includes('4 activities start, run or finish between 29 Jul 2024 and 18 Aug 2024 [1]; 2 critical, 1 near-critical.'), 'look-ahead headline');
ok(la.indexOf('| B |') < la.indexOf('| C |') && la.indexOf('| D |') < la.indexOf('| N |'), 'look-ahead grouped by WBS (Civils before Finishes), by start inside');
const bos = draft('basis-of-schedule', F).value.text;
ok(bos.includes('The schedule holds 6 activities, of which 1 is a milestone') && bos.includes('Std: 5 working days a week, used by 6 activities'), 'basis of schedule: structure and calendars');
ok(draft('mpr-section', F).value.text.includes(MISSING.evm), 'MPR: earned value missing said plainly');
const op = draft('weekly-onepager', F).value.text;
ok(op.includes('## Starting this week\n- Drainage (C)'), 'one-pager: C starts this week');

console.log('EoT letter from a delay event and its fragnet result');
const ev = { id: 'EV-01', title: 'Late steel delivery', date: '2024-07-29', source: 'Site diary 29 Jul', tag: 'employer',
  fragnet: { acts: [{ id: 'F1', name: 'Steel delivery delay', dur: 10 }], links: [], ties: [{ from: 'A', to: 'F1', type: 'FS', lag: 0 }, { from: 'F1', to: 'D', type: 'FS', lag: 0 }] } };
const run = tiaRun([cur], [ev], ['M'], 'single', 0), row = run.rows[0];
// hand: F1 10 d from Mon 29 Jul = 29 Jul .. Fri 9 Aug; D then Mon 12 Aug .. Fri 23 Aug; M (finish milestone) reads D's last day, Fri 23 Aug (was Mon 19 Aug);
// WF-T21: it printed the exclusive index, Sat 24 Aug (was Tue 20 Aug), a day after the status bar
eq([row.finish.before, row.finish.after], ['2024-08-19', '2024-08-23'], 'TIA: completion 19 Aug -> 23 Aug');
const Fe = { ...F, src: { ...F.src, event: 'Delay event EV-01 in the event library (Forensics, TIA)', tia: 'Time impact analysis of EV-01 into Rev B (analysis/forensics/tia.js tiaRun, MIP 3.6)' } };
const let1 = draft('eot-letter', Fe, { event: ev, row, mip: run.mip }).value.text;
ok(let1.includes('we give notice of the delay event EV-01 "Late steel delivery", which occurred on 29 Jul 2024 [1]'), 'letter: the event, cited');
ok(let1.includes('Completion moves from 19 Aug 2024 to 23 Aug 2024: ' + (row.finish.days > 0 ? '+' : '') + row.finish.days + ' working days'), 'letter: completion move = the TIA row');
ok(let1.includes('extension of the Time for Completion of ' + row.finish.days + ' working day'), 'letter: days requested = the TIA row');
ok(let1.includes('recorded as an Employer risk event') && let1.includes('MIP 3.6'), 'letter: entitlement from the party tag, the method named');
checkCited(let1, 'eot-letter with event');
const let0 = draft('eot-letter', F).value.text;
ok(let0.includes('No delay event chosen') && let0.includes('[to fill: working days requested]') && !/\[\d+\]/.test(let0), 'letter without an event: nothing invented, all to fill');

console.log('text -> report model -> files');
const bs = blocks('# T\nintro\n## H1\n- a\n- b\n| x | y |\n|---|---|\n| 1 | 2 |\npara\n## H2\n');
eq(bs.map(b => b.t), ['title', 'p', 'h', 'li', 'li', 'table', 'p', 'h'], 'blocks in reading order');
eq(bs[5], { t: 'table', cols: ['x', 'y'], rows: [['1', '2']] }, 'pipe table parsed, separator dropped');
const doc = toModel('# T\nintro\n## H1\n- a\n- b\n| x | y |\n|---|---|\n| 1 | 2 |\npara\n## H2\n', 'doc');
eq(doc, { title: 'T', sections: [{ note: 'intro' }, { heading: 'H1', bullets: ['a', 'b'] }, { cols: ['x', 'y'], rows: [['1', '2']] }, { note: 'para' }, { heading: 'H2' }] }, 'Word model keeps the order');
const pp = toModel('# T\nintro\n## H1\n- a\n| x | y |\n|---|---|\n| 1 | 2 |\n', 'pptx');
eq(pp, { title: 'T', subtitle: 'intro', sections: [{ heading: 'H1', bullets: ['a'], cols: ['x', 'y'], rows: [['1', '2']] }] }, 'slide model: one slide per heading');
eq(toModel('# T\n## H\n' + Array.from({ length: 10 }, (_, i) => '- b' + i).join('\n'), 'pptx').sections.map(s => [s.heading, s.bullets.length]), [['H', 8], ['H (cont.)', 2]], 'long slide continues');
const xm = toModel(la, 'xlsx');
eq(xm.sections.map(s => s.heading), ['Table', 'Text'], 'Excel model: the table sheet plus a Text sheet');
eq(xm.sections[0].rows.length, 4, 'look-ahead sheet rows');
eq(toModel('plain', 'doc', 'Fallback').title, 'Fallback', 'no title line: the fallback title');

const xml = (bytes, re) => { const z = unzipSync(bytes); return Object.keys(z).filter(k => re.test(k)).map(k => strFromU8(z[k])).join(''); };
const docx = build(toModel(nar, 'doc'), 'docx', 'n');
const dx = xml(docx.bytes, /word\/document\.xml/);
ok(dx.includes('update narrative') && dx.includes('Forecast completion is 19 Aug 2024') && dx.includes('<w:tbl>'), 'docx holds the text and the look-ahead table');
const xl = xml(build(toModel(ms, 'xlsx'), 'xlsx', 'm').bytes, /sharedStrings|sheet\d/);
ok(xl.includes('Completion') && xl.includes('vs contract (cd)'), 'xlsx holds the milestone table');
const sl = toPptx(toModel(draft('meeting-slides', F).value.text, 'pptx')), slides = Object.keys(unzipSync(sl)).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k));
const heads = blocks(draft('meeting-slides', F).value.text).filter(b => b.t === 'h').length;
ok(slides.length === 1 + heads, 'pptx: title slide + one per heading (' + slides.length + ')');
ok(xml(sl, /ppt\/slides\/slide2\.xml/).includes('Status at a glance'), 'pptx slide 2 is the status slide');

console.log('chat wording');
const ask = { 'Draft the weekly status email for the client': 'weekly-email', 'write the monthly update narrative': 'monthly-narrative', 'Basis of update for Rev B': 'monthly-narrative',
  'Write the basis of schedule': 'basis-of-schedule', 'Draft the EoT notice letter for the late steel delivery': 'eot-letter', 'milestone forecast table for the monthly report': 'milestone-table',
  'print the 3-week look-ahead for the site meeting': 'lookahead-sheet', 'weekly one-pager for Monday': 'weekly-onepager', 'Draft the MPR schedule section': 'mpr-section',
  'make 5 slides for tomorrow\'s progress meeting': 'meeting-slides', 'buat surat klaim perpanjangan waktu': 'eot-letter', 'tulis email status mingguan': 'weekly-email' };
for (const [q, k] of Object.entries(ask)) eq(draftIntent(q), k, '"' + q + '"');
for (const q of ['3-week look-ahead', 'When does B finish?', 'show the critical path', 'Move B by 3 days', 'what is the email of the PM?']) eq(draftIntent(q), null, 'not a draft: "' + q + '"');
const follows = { 'Add the look-ahead section to it.': 'monthly-narrative', 'Make it shorter for the client.': 'weekly-email', 'Mark the assumptions I must confirm with the client.': 'basis-of-schedule', 'Write the narrative part of it.': 'monthly-narrative', 'Give me the one-page weekly status for the PM meeting: finish movement, late starts and the top three concerns.': 'weekly-onepager', 'Which of those concerns is the most urgent?': 'weekly-onepager', 'Use the critical path slide as the first one.': 'meeting-slides' };
for (const [q, k] of Object.entries(follows)) eq(draftIntent(q), k, 'follow: "' + q + '"');
eq(fmtDate('2024-08-05'), '5 Aug 2024', 'date format');

console.log('chat reply and the window inputs (no store in node: the open version alone)');
const stub = { project: cur.project, renderVals: () => ({}), analysisCtx: () => ({ E, project: cur.project, meta: { name: 'Synthetic road', rev: 'Rev B' }, startDate: '2024-07-15', isDemo: false }) };
const rep = await draftReply(stub, 'Write the weekly status email for the client');
eq(rep.opens, [{ feature: 'F198', props: { kind: 'weekly-email', eventId: null } }], 'reply opens the Drafts window on that draft');
ok(rep.template === 'draft' && rep.text.includes('Nothing is sent') && rep.text.includes('Forecast completion is 19 Aug 2024 (Completion) [2]'), 'reply carries the draft');
eq(await draftReply(stub, 'When does B finish?'), null, 'other questions fall through');
const lead = async (q, re) => { const r = await draftReply(stub, q); ok(r && /^(Draft|\*\*)/.test(r.text) && re.test(r.text), q + ' :: ' + (r && r.text || '').slice(0, 180)); return r; };
await lead('Add the look-ahead section to it.', /Draft|draft|narrative|Narrative/);
await lead('Make it shorter for the client.', /Draft|draft|email|Email|Subject|shorter|short/);
await lead('Mark the assumptions I must confirm with the client.', /assumption|Assumption|confirm|Confirm|question|Question/);
await lead('Write the narrative part of it.', /narrative|Narrative|Draft|draft/);
const page = await lead('Give me the one-page weekly status for the PM meeting: finish movement, late starts and the top three concerns.', /finish|Finish/);
ok(/concern|Concern|issue|Issue|late|Late|start|Start/.test(page.text), 'UPDATE-20 also names a concern, a late start or a start');
await lead('Which of those concerns is the most urgent?', /[0-9]|critical|Critical|urgent|float|Float/);
const firstSlide = await lead('Use the critical path slide as the first one.', /slide|Slide|deck|Deck/);
ok(firstSlide.text.indexOf('## Critical path') < firstSlide.text.indexOf('## Status at a glance'), 'critical path slide is the first section');
eq(await draftReply({ ...stub, project: null }, 'Write the weekly status email'), null, 'no schedule open: falls through');
const evs = [{ id: 'EV-01', title: 'Late steel delivery', date: '2024-07-29' }, { id: 'EV-02', title: 'Access road closed', date: '2024-08-01' }];
eq([pickEvent(evs, 'EV-01').id, pickEvent(evs, null, 'notice for ev-01').id, pickEvent(evs, null, 'letter for the steel delay').id, pickEvent(evs, null, 'EoT letter').id, pickEvent([], null, 'x')],
  ['EV-01', 'EV-01', 'EV-01', 'EV-02', null], 'event: by id, by id in the text, by title words, else the latest, none');
const bd = buildDraft('eot-letter', { revisions: [cur], contract, events: [ev] }, { eventId: 'EV-01' });
ok(bd.ok && bd.value.eventId === 'EV-01' && bd.value.text.includes('Completion moves from 19 Aug 2024 to 23 Aug 2024'), 'window path: the letter runs the TIA of the chosen event');
checkCited(bd.value.text, 'buildDraft eot-letter');

console.log('any open schedule: public samples');
const road = [1, 2, 3, 4, 5].map(v => { const { project } = spiderToProject(readFileSync(new URL(`../public/uploads/solvarium-demo/corridor_${v}.json`, import.meta.url), 'utf8')); return { label: 'v' + v, project, startDate: project.startDate }; });
const sampled = [['Solvarium bridge v1..v5', road], ['Solvarium bridge v5 alone', [road[4]]]];
const dir = new URL('../public/uploads/demo-files/solvarium-p6/', import.meta.url);
for (const f of readdirSync(dir).filter(x => x.endsWith('.xer')).sort().slice(0, 3)) {
  const r = xerToProject(readFileSync(new URL(f, dir), 'utf8'));
  sampled.push(['P6 demo ' + f, [{ label: f, project: r.project, startDate: r.startDate || r.project.startDate }]]);
}
for (const [label, revs] of sampled) {
  const fx = draftFacts({ revisions: revs });
  ok(fx.ok, label + ': facts' + (fx.ok ? '' : ' ' + fx.error));
  if (!fx.ok) continue;
  for (const k of KINDS) { const d = draft(k.id, fx.value); ok(d.ok && !/undefined|NaN|\[object/.test(d.value.text), label + ': ' + k.id); checkCited(d.value.text, label + ' ' + k.id); }
}

console.log('window strings and descriptor');
const S = (await import('../src/i18n/ws/drafts.json', { with: { type: 'json' } })).default, F198 = (await import('../src/workspace/features/F198.ts')).default;
eq(Object.keys(S.id).sort(), Object.keys(S.en).sort(), 'every string in English and Indonesian');
const win = readFileSync(new URL('../src/workspace/windows/F198Window.tsx', import.meta.url), 'utf8');
const used = [...new Set([...win.matchAll(/'(ws\.drafts\.[\w-]*[a-z0-9])'/g)].map(m => m[1]))];
const dyn = [...KINDS.flatMap(k => ['ws.drafts.t_' + k.id, 'ws.drafts.d_' + k.id]), ...[...new Set(KINDS.flatMap(k => k.formats))].map(f => 'ws.drafts.f_' + f), 'ws.drafts.edit', 'ws.drafts.preview'];
for (const k of [...used, ...dyn]) ok(S.en[k], 'string exists: ' + k);
eq([F198.id, F198.stories.length], ['F198', 15], 'F198 names the nine WF-T06 workflows and the six WF-T12 ones');
ok(!/fetch\(|sendMail|mailto:/.test(win + readFileSync(new URL('../src/agent/draftChat.ts', import.meta.url), 'utf8')), 'nothing is sent: no fetch, no mail route');

console.log('UX-003 tally family: one canonical clause on every draft surface');
// The old clause "X of Y checks pass" listed only three buckets behind an evaluated-only denominator and hid the N/A
// and informational checks; the canonical dcmaTally() lists every bucket and states the true total.
const { reviewDraft } = await import('../src/analysis/drafts/reviewDrafts.ts');
const TALLY_RE = /(\d+) pass, (\d+) warn, (\d+) fail(?:, (\d+) N\/A)?(?:, (\d+) informational)? across (\d+) DCMA checks?/;
const healthLines = (txt) => String(txt || '').split('\n').filter(l => l.includes('Schedule health:'));
for (const [label, txt] of [...KINDS.map(k => [k.id, (draft(k.id, F) || {}).value?.text]), ['baseline-package', (reviewDraft('baseline-package', F) || {}).value?.text]]) {
  const lines = healthLines(txt);
  if (!lines.length) continue;
  ok(lines.every(l => TALLY_RE.test(l)), label + ': the health line quotes the canonical tally clause', (lines[0] || '').slice(0, 120));
  const m = lines[0].match(TALLY_RE);
  const buckets = [+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0)];
  ok(buckets.reduce((a, b) => a + b, 0) === +m[6], label + ': the listed buckets sum to the stated total (' + buckets.join('+') + ' = ' + m[6] + ')');
  eq(buckets, [F.health.pass, F.health.warn, F.health.fail, F.health.na, F.health.info], label + ': every bucket the fact holds appears in the sentence');
  ok(!/of \d+ checks? pass|score null|0 of 0/.test(txt), label + ': no evaluated-only denominator, no "score null", no "0 of 0" left in the draft');
}
const firstHealth = healthLines((draft('monthly-narrative', F) || {}).value?.text)[0] || '';
ok(F.health.na > 0 ? new RegExp(F.health.na + ' N/A').test(firstHealth) : !/N\/A/.test(firstHealth), 'the clause names exactly the N/A checks the set holds (' + F.health.na + ')');
ok(F.health.info > 0 ? new RegExp(F.health.info + ' informational').test(firstHealth) : !/informational/.test(firstHealth), 'the clause names exactly the informational checks the set holds (' + F.health.info + ')');
// The unscored-set guard: a facts object with zero scored checks says so plainly instead of "0 of 0" or "score null".
const F0 = { ...F, health: { pass: 0, warn: 0, fail: 0, na: 3, info: 1, score: null, fails: [] } };
for (const [label, txt] of [['monthly-narrative', (draft('monthly-narrative', F0) || {}).value?.text], ['baseline-package', (reviewDraft('baseline-package', F0) || {}).value?.text]]) {
  ok(/Schedule health: no DCMA check could be scored on this version/.test(txt || ''), label + ': an unscoreable set is said plainly, never "0 of 0" or "score null"');
}

console.log(`\ndrafts: ${n} checks passed`);
