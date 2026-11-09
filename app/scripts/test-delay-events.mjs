// WF-T10 (CLAIMS-01, CLAIMS-03): delay events from letters and site paperwork (agent/delayEvents.js, agent/contextAnswer.js, agent/answersApp.js
// actionDecide 'log_events', state/history.js histSide). Synthetic files only, built here: a PDF letter, a Word site instruction, minutes by e-mail.
// Hand counts on the construction demo (day 0 = 01/07/2024, Mon to Fri): A3 Site clearing 6 wd, critical (total float 0), predecessor A2;
// A5 Bulk excavation zone B 7 wd, total float 4 wd, predecessor A3. 20/01/2025 (Mon) to 31/01/2025 (Fri): 21-24 Jan and 27-31 Jan = 9 working days.
// Usage: npm run test:delay-events
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { readContextFile } from '../src/agent/contextRead.js';
import { delayCandidates, logProposal, toEvent, isLogged, eotPick, eotNeed, eotAnswer, namedActs } from '../src/agent/delayEvents.js';
import { contextTurn, contextChatTurn } from '../src/agent/contextAnswer.js';
import { actionDecide } from '../src/agent/answersApp.js';
import { routeAnswer } from '../src/agent/answers.js';
import { buildDraft } from '../src/agent/draftChat.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { historyActions } from '../src/state/history.js';
import * as H from '../src/workspace/logic/undoHistory.js';

const mem = new Map(); // a browser storage for the event library of the demo
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const enc = (s) => new TextEncoder().encode(s);
const P = E.datasets.construction(), START = '2024-07-01', cpm = E.solveCPM(P);
const A = (id) => P.activities.find(a => a.id === id);
ok(A('A3').dur === 6 && cpm.TF.A3 === 0 && A('A3').preds.map(l => l.id).join() === 'A2' && A('A5').dur === 7 && cpm.TF.A5 === 4 && A('A5').preds.map(l => l.id).join() === 'A3', 'fixture: A3 6 wd critical after A2; A5 7 wd, float 4 wd, after A3');

function makePdf(pages) {
  const objs = [], add = (s) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('<< /Type /Pages /Kids [' + pages.map((_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach((lines, i) => {
    add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ' + (5 + i * 2) + ' 0 R /Resources << /Font << /F1 3 0 R >> >> >>');
    const s = 'BT /F1 11 Tf 50 740 Td 14 TL ' + lines.map(t => '(' + t.replace(/[()\\]/g, '\\$&') + ') Tj T*').join(' ') + ' ET';
    add('<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream');
  });
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return enc(out);
}
const xmlEsc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const docx = (paras) => zipSync({ 'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.map(p => `<w:p><w:r><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`), '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types/>') });

const letter = makePdf([[
  'Date: 3 February 2025',
  'Subject: Late access to Area B',
  'Access to Area B was delayed from 20/01/2025 to 31/01/2025 by the Employer.',
  'Under Clause 20.1 you shall submit the impacted programme within fourteen (14) days of this letter.',
  'The delay affects A3 Site clearing.',
]]);
const si = docx(['Site instruction SI-014', 'Date: 14/08/2024', 'Subject: Suspension of zone B excavation',
  'The Engineer suspended Bulk excavation — zone B (A5) on 12/08/2024 for 6 working days.', 'Any claim shall be notified within 28 days of the event.']);
const mom = ['From: Site Manager <site@example.test>', 'To: Planner <plan@example.test>', 'Subject: Minutes - weekly site meeting 7', 'Date: Mon, 3 Feb 2025 09:00:00 +0000',
  'Content-Type: text/plain; charset=utf-8', '', 'Item 4: steel delivery is late by 10 days.', 'Item 5: the contractor shall issue the revised look-ahead within 7 days.', ''].join('\r\n');
const [rL, rS, rM] = await Promise.all([readContextFile(letter, 'letter-area-b.pdf'), readContextFile(si, 'si-014.docx'), readContextFile(enc(mom), 'minutes-7.eml')]);
ok(rL.ok && rS.ok && rM.ok, 'the three synthetic files read as documents (PDF, Word, e-mail)');

console.log('delayCandidates: the events the paperwork states');
const cL = delayCandidates(rL.ref, P);
ok(cL.length === 1, 'letter: one event (the sentences that name no activity join the one that names A3)');
ok(cL[0].title === 'Late access to Area B Access to Area B was delayed from…' && cL[0].acts.map(a => a.id).join() === 'A3' && cL[0].page === 1, 'letter: title from the subject line (the PDF text layer runs it into the next line: cut at 60 characters), A3 named, page 1');
ok(cL[0].date.iso === '2025-01-20' && cL[0].date.from === 'text', 'letter: event date 20/01/2025, the first date of "delayed from 20/01/2025 to 31/01/2025"');
ok(cL[0].wd === 9 && cL[0].dur.unit === 'range' && cL[0].uncertain.some(u => /counted from 20\/01\/2025 to 31\/01\/2025, 9 working days Monday to Friday/.test(u)), 'letter: 9 working days counted from the range (21-24 Jan, 27-31 Jan), marked uncertain with the rule');
const cS = delayCandidates(rS.ref, P);
ok(cS.length === 1 && cS[0].acts.map(a => a.id).join() === 'A5' && cS[0].date.iso === '2024-08-12' && cS[0].wd === 6 && cS[0].dur.unit === 'working days' && cS[0].uncertain.length === 0, 'site instruction: A5, 12/08/2024, 6 working days as stated, nothing uncertain');
ok(!cS.some(c => c.wd === 28), 'a time limit ("within 28 days of the event") is never read as the delay');
const cM = delayCandidates(rM.ref, P);
ok(cM.length === 1 && cM[0].acts.length === 0 && cM[0].wd === 10 && cM[0].dur.unit === 'days', 'minutes: one event, no activity named, "late by 10 days"');
ok(cM[0].uncertain.some(u => /^activity: /.test(u)) && cM[0].uncertain.some(u => /has no unit, read as working days/.test(u)) && cM[0].uncertain.some(u => /letter date 03\/02\/2025 is used/.test(u)), 'minutes: activity, unit and date (the e-mail date) marked uncertain');
ok(cM[0].wd !== 7, 'minutes: "within 7 days" is a time limit, not the delay');
ok(delayCandidates({ name: 'x.txt', facts: { events: [] } }, P).length === 0 && namedActs('nothing here', P).length === 0, 'no event sentence: no candidate');

ok(delayCandidates({ name: 'l.pdf', facts: { subject: 'Late delivery of structural steel The structural steel delivery for A3 was delayed', events: [{ quote: 'The steel for A3 was delayed by 8 working days.', page: 1 }], dates: [] } }, P)[0].title === 'Late delivery of structural steel', 'a subject run into the body stops at the sentence starter ("steel The")');
console.log('the log proposal (CLAIMS-03)');
const all = [...cL, ...cS, ...cM];
const prop = logProposal(all, [], P, START, 7);
ok(prop.summary === 'Add 3 delay events to the log' && prop.id === 'dl7' && prop.action.kind === 'log_events' && prop.editCount === 3, 'one proposal "Add 3 delay events to the log", an action proposal');
ok(prop.action.events.map(e => e.id).join() === 'EV-01,EV-02,EV-03', 'ids EV-01..EV-03 on an empty log');
const e1 = prop.action.events[0];
ok(e1.fragnet.acts.length === 1 && e1.fragnet.acts[0].dur === 9 && e1.fragnet.ties.map(t => t.from + '>' + t.to).join() === 'A2>F1,F1>A3' && e1.date === '2025-01-20', 'EV-01: fragnet of 9 wd between A2 and A3 (draftFragnet "before A3"), dated 20/01/2025');
ok(e1.source === 'letter-area-b.pdf · p. 1 · "' + cL[0].quote + '"' && e1.from.file === 'letter-area-b.pdf' && e1.tag === 'neutral', 'EV-01 source: file, page and the sentence quoted');
ok(prop.action.events[2].fragnet.acts.length === 0 && prop.action.events[2].uncertain.length === 3, 'EV-03 (no activity named): logged without a fragnet, its uncertain fields kept');
ok(prop.edits[0].after === '20/01/2025 · 9 wd (?) · holds up A3 · letter-area-b.pdf p. 1' && prop.edits[1].after === '12/08/2024 · 6 wd · holds up A5 · si-014.docx', 'rows: date, duration, activity; uncertain fields marked (?)');
ok(prop.edits[2].after === '03/02/2025 (?) · 10 wd (?) · no activity (?) · minutes-7.eml', 'row of the minutes: every unsure field marked');
ok(logProposal(all, prop.action.events, P, START) === null && isLogged(cL[0], prop.action.events) === e1, 'events already in the log are not offered again');
const part = logProposal(all, [e1], P, START);
ok(part.summary === 'Add 2 delay events to the log' && part.action.events.map(e => e.id).join() === 'EV-02,EV-03', 'only the new ones, with the next free ids');

console.log('EoT from the paperwork (CLAIMS-01)');
ok(routeAnswer('what EoT do we get?') === 'tia' && routeAnswer('extension of time for this') === 'tia', 'the questions are the TIA route');
const env = { project: P, meta: { rev: 'Demo rev', name: 'Demo', startDate: START, dataDate: '01/07/2024' } };
const aS = await eotAnswer(cS, { msg: 'what EoT do we get?', env, facts: { 'si-014.docx': rS.ref.facts }, srcLine: 'Source: TIA fragnet engine · Demo rev · data date 01/07/2024.' });
ok(/\*\*Entitlement\*\* 2 wd by prospective TIA/.test(aS.text), 'A5 held up 6 wd with 4 wd of float: entitlement 2 wd');
ok(/\(\+2 wd\)/.test(aS.text), 'completion moves +2 wd');
ok(/\*\*Float used\*\* [^\n]*A5 4 → 0 wd/.test(aS.text), 'float used: A5 4 → 0 wd');
ok(/Source: si-014\.docx for the event/.test(aS.text) && /Source: TIA fragnet engine/.test(aS.text), 'Source lines: the paperwork and the engine');
ok(/Not logged yet: Accept below adds it to the delay event log as EV-01/.test(aS.text) && aS.proposal.action.events[0].id === 'EV-01', 'not logged yet: the proposal comes with the answer');
const aL = await eotAnswer(cL, { msg: 'what EoT do we get?', env, facts: { 'letter-area-b.pdf': rL.ref.facts } });
ok(/\*\*Entitlement\*\* 9 wd/.test(aL.text) && /\(\+9 wd\)/.test(aL.text), 'A3 critical, 9 wd from the range: entitlement 9 wd');
ok(/due \*\*17\/02\/2025\*\*/.test(aL.text), 'the notice limit of the letter (14 days of the letter, 17/02/2025) is in the answer');
const aM = await eotAnswer(cM, { msg: 'what EoT do we get?', env });
ok(eotNeed(cM[0]).join() === 'the activity it holds up' && /does not state \*\*the activity it holds up\*\*, so the fragnet cannot run/.test(aM.text) && !/Entitlement/.test(aM.text), 'minutes: asks for exactly the one missing piece (the activity), runs nothing');
ok(eotPick([...cL, ...cS], 'EoT for A5?') === cS[0] && eotPick([...cM, ...cS], 'EoT?') === cS[0], 'the event an id in the question names, else the first that can run');
const aLogged = await eotAnswer(cS, { msg: 'EoT?', env, events: prop.action.events });
ok(/This event is EV-02 of the delay event log/.test(aLogged.text) && aLogged.proposal === null, 'a logged event is run as itself (EV-02) and is not offered again');

console.log('contextTurn / contextChatTurn');
const ctx = { project: P, startDate: START, solve: (p) => E.solveCPM(p) };
const t = contextTurn({ ...ctx, msg: 'what does this letter say?', refs: [rL.ref], now: 3 });
ok(t.tool === 'propose' && t.proposal.action.kind === 'log_events' && /\*\*Add 1 delay event to the log\*\* \(below\)/.test(t.reply.text) && !/save fragnet/.test(t.reply.text), 'a letter read-out carries the log proposal (no "save fragnet" instruction any more)');
ok(/- Late access to Area B[^\n]*: duration: counted from/.test(t.reply.text), 'the uncertain fields are listed in the reply');
ok(contextTurn({ ...ctx, msg: 'x', refs: [rL.ref], events: [e1] }).tool === 'read' && /already in the delay event log/.test(contextTurn({ ...ctx, msg: 'x', refs: [rL.ref], events: [e1] }).reply.text), 'already logged: a read, no proposal');
const host = { E, project: P, state: { startDate: START }, attachProposalImpact: (x) => x };
const app = { project: P, state: { startDate: START, datasetKey: 'construction' }, schedule: () => scheduleApi(host) };
const g = await contextChatTurn(app, { msg: 'what EoT do we get?', refs: [rS.ref] }); // no analysisCtx here: the log is not readable, every event counts as new
ok(g.tool === 'analysis' && /\*\*Entitlement\*\* 2 wd/.test(g.reply.text) && g.reply.proposal.action.kind === 'log_events' && g.reply.matches[0].ids.includes('A5'), 'chat: "what EoT do we get?" with the site instruction runs the fragnet, cites, proposes the log entry');
ok(/Source: TIA fragnet engine \(analysis\/forensics\/tia\.js\) · open schedule · data date/.test(g.reply.text), 'the engine source line names the open version and its data date');
const g2 = await contextChatTurn(app, { msg: 'extension of time for this', refs: [rM.ref], events: [] });
ok(/does not state \*\*the activity it holds up\*\*/.test(g2.reply.text), 'chat: minutes without an activity: asks for it');
ok((await contextChatTurn(app, { msg: 'draft the EoT notice letter', refs: [rS.ref], events: [] })) === null, 'a draft asked with the file attached stays the draft route\'s');
const g3 = await contextChatTurn(app, { msg: 'what does this letter ask?', refs: [rL.ref], events: [] });
ok(g3.tool === 'propose' && g3.reply.proposal.action && !('project' in g3.reply.proposal), 'chat read-out: the log proposal lands on the reply as it is (nothing in the schedule changes)');

console.log('Accept: one write, one undo step');
const msgs = [], pushed = [], sides = [];
const fake = {
  E, project: P, state: { agent: { msgs: [{ t: 1, proposal: { ...prop } }] } },
  setState(fn) { const s = fn(this.state); Object.assign(this.state, s); }, agentPush: (m) => pushed.push(m),
  analysisCtx: () => ({ E, isDemo: true, meta: { name: 'Demo', rev: 'Demo rev' }, project: P, startDate: START }), renderVals: () => ({}),
  histSide: (label, side) => sides.push({ label, side }),
};
const { tiaStoreFor } = await import('../src/analysis/forensics/stores.js'), store = tiaStoreFor(fake.analysisCtx());
ok(store.events().length === 0, 'the demo log starts empty');
await actionDecide(fake, 1, true, prop, 'planner');
ok(store.events().map(e => e.id).join() === 'EV-01,EV-02,EV-03' && fake.state.agent.msgs[0].proposal.status === 'accepted', 'Accept: the three events are in the log, the card is accepted');
ok(sides.length === 1 && sides[0].label === 'Accept' && /Logged EV-01, EV-02, EV-03/.test(pushed[0].text), 'one undo step labelled Accept; the reply names the ids');
sides[0].side.undo();
ok(store.events().length === 0, 'Undo removes exactly those events');
sides[0].side.redo();
ok(store.events().length === 3, 'Redo puts them back');
await actionDecide(fake, 1, true, prop, 'planner');
ok(store.events().length === 3 && /already in the delay event log/.test(pushed[1].text) && sides.length === 1, 'a second Accept of the same events adds nothing and makes no step');
await actionDecide(fake, 1, true, prop, 'model');
ok(pushed[2].warn && store.events().length === 3, 'only the planner\'s own Accept logs events');

console.log('history: a side step on the real timeline');
const h = { ...historyActions, project: { a: 1 }, _undo: null, _prefs: { undoSteps: 50 }, histPrefs() { return this._prefs; }, histInstallKeys() { this._histKeys = true; },
  snapOnce(label) { this._undo = { label, project: this.project }; }, histFlush() {}, histRestore(snap) { this.project = snap.project; }, histCapture() { return { label: 'live', project: this.project }; } };
let side = 0;
h.histSide('Accept', { undo: () => { side--; }, redo: () => { side++; } }); side++;
ok(h.histInfo().canUndo && h.histInfo().label === 'Accept' && side === 1, 'histSide: one step labelled Accept on the timeline');
h.histUndo(); ok(side === 0 && h.project.a === 1, 'Undo runs side.undo; the schedule is as it was');
h.redo(); ok(side === 1, 'Redo runs side.redo');
const hh = H.createHistory(5); H.push(hh, { label: 'x', snap: {}, side: { undo() {}, redo() {} } }); ok(typeof hh.steps[0].side.undo === 'function', 'undoHistory.push keeps a side');

console.log('the EoT letter cites the logged event');
const rev = { label: 'Demo rev', project: P, startDate: START };
const d = buildDraft('eot-letter', { revisions: [rev], contract: [], events: store.events() }, { msg: 'draft the EoT notice letter for A5' });
ok(d.ok && /delay event EV-0\d/.test(d.value.text) && /Record: (letter-area-b\.pdf|si-014\.docx|minutes-7\.eml)/.test(d.value.text), 'the letter names the event and its record (file, page, sentence)');
const d2 = buildDraft('eot-letter', { revisions: [rev], contract: [], events: store.events() }, { eventId: 'EV-02' });
ok(/EV-02 "Suspension of zone B excavation"/.test(d2.value.text) && /Record: si-014\.docx · "The Engineer suspended/.test(d2.value.text), 'EV-02: the site instruction is cited as its record');

console.log('contracts');
const src = readFileSync(new URL('../src/agent/delayEvents.js', import.meta.url), 'utf8');
ok(/\/\/ Contract/.test(src) && !/engine\/engine\.js/.test(src) && !/\bcatch\s*\{\s*\}/.test(src) && !/localStorage\.|document\.|from 'react'/.test(src), 'delayEvents.js: contract header, pure (no engine import, no storage, no DOM)');
console.log(`\n✓ delay-events suite passed (${n} checks)`);
