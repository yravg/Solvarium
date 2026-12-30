// WF-T02: files that are not schedules are read as context, never a dead end (agent/fileRole.js, agent/contextRead.js, agent/contextAnswer.js).
// Synthetic files only, built here: a site progress return (.xlsx, .csv), a revision reconciliation workbook, an activity list, a PDF letter,
// a Word daily report, an e-mail. Expected values are worked out by hand from the construction demo (A2 Mobilise & site setup 5 wd, A3 Site
// clearing 6 wd, day 0 = 01/07/2024).
// Usage: npm run test:context-files
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.ts';
import { fileRole, sheetKind, refusal, textTable } from '../src/agent/fileRole.js';
import { readContextFile, readDocument, docFacts, emlText, dateOf, textRows } from '../src/agent/contextRead.js';
import { contextTurn, contextChatTurn, applyProgressFix, refRole, progressLines } from '../src/agent/contextAnswer.ts';
import { scheduleApi } from '../src/agent/scheduleApi.ts';
import { docsBlock, refsNote } from '../src/agent/docsBlock.ts';
import { guardUpload, CONTEXT_EXTS } from '../src/io/uploadGuard.ts';
import { refFromText } from '../src/workspace/logic/chatRefs.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const u8 = (x) => new Uint8Array(x instanceof ArrayBuffer ? x : x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x);
const enc = (s) => new TextEncoder().encode(s);
const xlsx = (sheets) => u8(writeXlsx(sheets));
const P = E.datasets.construction(), START = '2024-07-01', solve = (p) => E.solveCPM(p);
const ctx = { project: P, startDate: START, solve };
const A = (id) => P.activities.find(a => a.id === id);
ok(A('A2').name === 'Mobilise & site setup' && A('A2').dur === 5 && A('A3').name === 'Site clearing' && A('A3').dur === 6, 'fixture: the construction demo as the hand counts assume');

function makePdf(pages) { // one text line per entry; pages: [[line]]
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

// ------------------------------------------------------------------ synthetic files
const progressX = xlsx([{ name: 'Week 05', rows: [['Site progress return'], ['Status date', '12/07/2024'], [],
  ['Activity ID', 'Description', '% Complete', 'Actual Start', 'Actual Finish'],
  ['A2', 'Mobilise & site setup', 100, '2024-07-01', '2024-07-05'],
  ['A3', 'Site clearing', 40, '2024-07-08', ''],
  ['ZZ9', 'Not in the plan', 10, '', '']] }]);
const progressFrac = enc('Activity ID;% Complete;Actual Start\nA2;1;01/07/2024\nA3;0.4;08/07/2024\n');
const recon = xlsx([
  { name: 'Summary', rows: [['Revision reconciliation'], ['Finish rev 02', '14/03/2025'], ['Finish rev 03', '02/04/2025'], ['Movement', '+19 cd']] },
  { name: 'Reconciliation', rows: [['Activity ID', 'Change', 'Reason', 'Days'], ['A2', 'duration 5 to 8', 'late access', 3], ['B999', 'deleted', 'scope removed', 0], ['A3', 'logic changed', 'resequenced', 2]] },
]);
const list = enc('Activity ID,Activity Name,Duration,Predecessors\nL10,Site setup,5,\nL20,Excavation,10,L10\n');
const gantt = xlsx([{ name: 'Plan', rows: [['Task', 'Start', 'Finish'], ['Setup', '2024-07-01', '2024-07-05']] }]);
const plainDates = xlsx([{ name: 'Dates', rows: [['Activity ID', 'Start', 'Finish'], ['A2', '2024-07-01', '2024-07-05']] }]);
const letterPdf = makePdf([[
  'Date: 3 February 2025',
  'Subject: Late access to Area B',
  'Access to Area B was delayed from 20/01/2025 to 31/01/2025 by the Employer.',
  'Under Clause 20.1 you shall submit the impacted programme within fourteen (14) days of this letter.',
  'The delay affects A3 Site clearing.',
], ['Any claim shall be notified within 5 working days of 7 February 2025.']]);
const dpr = docx(['Daily progress report 05/07/2024', 'Mobilise & site setup completed 05/07/2024.', 'Site clearing started 08/07/2024, 30% complete.', 'Weather fine. No incidents.']);
const eml = ['From: Site Manager <site@example.test>', 'To: Planner <plan@example.test>', 'Subject: Minutes - weekly site meeting', 'Date: Mon, 3 Feb 2025 09:00:00 +0000',
  'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="b1"', '', '--b1', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
  'The contractor shall issue the revised look-ahead within 7 days. Steel delivery =', 'is late by 10 days.', '--b1', 'Content-Type: text/html', '', '<p>html copy</p>', '--b1--', ''].join('\r\n');

console.log('fileRole: what the file is for');
ok(fileRole('update.xer') === 'schedule' && fileRole('plan.xml') === 'schedule' && fileRole('x.sprj') === 'schedule', 'P6 / XML / Spider files are schedules');
ok(fileRole('plan.mpp') === 'schedule' && fileRole('plan.mpp', { bytes: new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]) }) === 'schedule' && refusal('plan.mpp') === '' && !/cannot read/.test(refusal('plan.mpp', { bytes: new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]) })), 'MPP (IMP-004): a schedule the importer reads, no refusal, never "cannot read"');
ok(fileRole('x.bin', { bytes: new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]) }) === 'unsupported' && /Save As > XML/.test(refusal('x.bin', { bytes: new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]) })) && /Rename it to \.mpp/.test(refusal('x.bin', { bytes: new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]) })), 'a binary MS Project file under another name is told by its signature: rename to .mpp or Save As XML');
ok(['letter.pdf', 'mom.docx', 'mail.eml'].every(f => fileRole(f) === 'document'), 'PDF, Word and e-mail are documents');
ok(fileRole('note.txt', { text: 'Dear Sir,\nPlease find the minutes attached.\nRegards' }) === 'document', 'a prose .txt is a document');
ok(fileRole('return.txt', { text: 'id\tpct\tactual start\nA2\t100\t01/07/2024\nA3\t40\t08/07/2024' }) === 'progress', 'a tab table .txt with an id and a % is a progress return');
ok(fileRole('wk05.xlsx', { bytes: progressX }) === 'progress', 'site progress .xlsx (id, %, actual dates) is a progress return');
ok(fileRole('wk05.csv', { bytes: progressFrac }) === 'progress', 'site progress .csv (semicolons) is a progress return');
ok(fileRole('recon.xlsx', { bytes: recon }) === 'table-context', 'reconciliation workbook (Summary + Reconciliation) is table context');
ok(fileRole('list.csv', { bytes: list }) === 'schedule' && /Import wizard/.test(refusal('list.csv', { bytes: list })) && /Import from text/.test(refusal('list.csv', { bytes: list })), 'activity list without dates: a schedule; the refusal names Import wizard and Import from text');
ok(fileRole('gantt.xlsx', { bytes: gantt }) === 'schedule' && refusal('gantt.xlsx', { bytes: gantt }) === '', 'a Task / Start / Finish table imports: no refusal');
ok(sheetKind([['Activity ID', 'Start', 'Finish'], ['A2', '2024-07-01', '2024-07-05']]) === 'other' && fileRole('d.xlsx', { bytes: plainDates }) === 'table-context', 'plain Start / Finish without a % or "actual" is not read as progress');
ok(fileRole('x.xlsx') === 'schedule', 'a spreadsheet with no sniff keeps the import path (the import decides)');
ok(fileRole('a.zip') === 'unsupported' && /read as context in the chat/.test(refusal('a.zip')), 'an unknown type: the refusal lists what opens and that letters are read in the chat');
ok(/Home/.test(refusal('l.pdf')) && /Accept/.test(refusal('wk05.xlsx', { bytes: progressX })) && /Import wizard/.test(refusal('r.xlsx', { bytes: recon })), 'every refusal names the path that works');
ok(textTable('a,b\n1,2\n3,4').length === 3 && textTable('Hello, world.\nNo table here at all') === null, 'a text table needs the same delimiter count on most lines');

console.log('uploadGuard: a document dropped on an import names the chat path');
ok(CONTEXT_EXTS.join() === 'pdf,docx,eml' && /attach it with your question/.test(guardUpload(enc('%PDF-1.4 x'), 'notes.pdf')), '.pdf to an import: "attach it with your question" on Home');
ok(guardUpload(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 1, 2]), 'plan.mpp') === null && /not a \.mpp schedule/.test(guardUpload(enc('plain text'), 'plan.mpp') || ''), '.mpp (IMP-004): an OLE .mpp passes to the reader, a non-OLE one fails the signature check');

console.log('docFacts: dates, time limits, clauses (hand counts)');
ok(dateOf('3 February 2025') === '2025-02-03' && dateOf('Feb 3, 2025') === '2025-02-03' && dateOf('03/02/2025') === '2025-02-03' && dateOf('3rd of Feb 2025') === '2025-02-03' && dateOf('soon') === null, 'dates as written: day month year, US month first, dd/mm/yyyy, ordinals');
const f1 = docFacts('Date: 3 February 2025\nUnder Clause 20.1 you shall submit the impacted programme within fourteen (14) days of this letter. Access was delayed from 20/01/2025 to 31/01/2025. See Sub-Clause 8.4(b).');
ok(f1.dated.iso === '2025-02-03', 'letter date from the "Date:" line');
ok(f1.periods.length === 1 && f1.periods[0].n === 14 && f1.periods[0].unit === 'calendar days' && f1.periods[0].due.iso === '2025-02-17', '"within fourteen (14) days": due 17/02/2025 = 03/02/2025 + 14 calendar days');
ok(f1.clauses.join() === '20.1,8.4(b)', 'clauses 20.1 and 8.4(b)');
ok(f1.events.some(e => /delayed/.test(e.quote)) && f1.obligations.some(o => /shall submit/.test(o.quote)), 'the delay sentence is an event, the "shall submit" sentence an obligation');
const f2 = docFacts('Dated 7 February 2025. Notify within 5 working days.');
ok(f2.periods[0].unit === 'working days' && f2.periods[0].due.iso === '2025-02-14', '5 working days after Fri 07/02/2025 = Fri 14/02/2025 (Mon to Fri)');
ok(docFacts('Reply within 2 weeks.').periods[0].days === 14 && !docFacts('Reply within 2 weeks.').periods[0].due, 'weeks are 7 days; with no letter date no due date is made up');

// WF-T21: a CSV / TXT reference keeps RFC 4180 quotes: a comma, a doubled quote and a line break inside a quoted cell stay in that cell
{ const rows = (t, n = 'c.csv') => JSON.stringify(refFromText(n, 1, t).sheets[0].rows);
  ok(rows('ID,Name,Cost\nA1,"Excavate, Area B",1200\nA2,"Pour ""C30"" slab","3,400"\nA3,"two\nlines",5\n') === JSON.stringify([['ID', 'Name', 'Cost'], ['A1', 'Excavate, Area B', '1200'], ['A2', 'Pour "C30" slab', '3,400'], ['A3', 'two lines', '5']]), 'CSV reference: quoted commas, doubled quotes and a quoted line break are one cell each (its spaces folded, as every cell)');
  ok(rows('ID;Name\nA1;"Grout; seal"\n') === JSON.stringify([['ID', 'Name'], ['A1', 'Grout; seal']]), 'semicolon CSV: a quoted ; stays in its cell');
  ok(rows('ID\tNote\nA1\tPipe 5" dia, PN16\n', 't.txt') === JSON.stringify([['ID', 'Note'], ['A1', 'Pipe 5" dia, PN16']]), 'tab file: an inch mark inside a cell is text, not a quote'); }
console.log('readers: PDF, Word, e-mail, text');
// WF-T21: a number is an Excel date only under a date header that names no amount, and only from 1970 to 2100 (45000 = 15/03/2023)
{ const tr = textRows([['Activity ID', 'Actual', 'Actual cost', 'Actual finish', 'Planned value', 'Start qty', 'Spend', 'Due', 'Date'], ['A2', 45000, 45000, 45000, 30000, 25000, 60000, 45000, 12], ['A3', 1, 2, 80000, 4, 5, 6, 7, 45000.5]]);
  ok(JSON.stringify(tr[1]) === JSON.stringify(['A2', '45000', '45000', '2023-03-15', '30000', '25000', '60000', '2023-03-15', '12']), 'sheet cells: Actual / Actual cost / Planned value / Start qty / Spend keep their numbers; Actual finish and Due 45000 -> 2023-03-15; 12 under Date is no date: ' + JSON.stringify(tr[1]));
  ok(tr[2][3] === '80000' && tr[2][8] === '2023-03-15', 'out of range (80000, year 2119) stays a number; a date-time serial under Date is its day'); }
const rp = await readDocument(letterPdf, 'letter.pdf');
ok(rp.ok && rp.pages === 2 && /\[page 2\]/.test(rp.text), 'PDF: text layer with page markers, 2 pages');
ok(rp.facts.dated.iso === '2025-02-03' && rp.facts.periods.find(p => p.n === 14).due.iso === '2025-02-17' && rp.facts.periods.find(p => p.n === 14).page === 1, 'PDF: 14 days on page 1, due 17/02/2025');
ok(rp.facts.periods.find(p => p.n === 5).page === 2, 'PDF: the working-day limit is cited to page 2');
// WF-T21: the subject line stays its own line: the text layer keeps the PDF's line breaks, so the next sentence is not joined to it
ok(rp.facts.subject === 'Late access to Area B' && rp.facts.events.some(e => e.quote === 'Subject: Late access to Area B'), 'PDF: subject "Late access to Area B" exactly, not run into the next sentence: ' + JSON.stringify(rp.facts.subject));
ok(/\[page 1\] Date: 3 February 2025\nSubject: Late access to Area B\nAccess to Area B was delayed/.test(rp.text), 'PDF text: one line per PDF line under the page marker');
ok(rp.facts.events.some(e => /^Subject: Late access to Area B/.test(e.quote)) && !rp.facts.events.some(e => /Date: 3 February/.test(e.quote)) && /^Late access to Area B/.test(rp.facts.subject), 'PDF (one text line per page): the "Date:" and "Subject:" labels start their own sentences; the subject is read');
const rd = await readDocument(dpr, 'dpr.docx');
ok(rd.ok && /Site clearing started 08\/07\/2024/.test(rd.text), 'Word: paragraphs read through fieldDocx readDocx');
const e1 = emlText(eml);
ok(e1.meta.subject === 'Minutes - weekly site meeting' && /Steel delivery is late by 10 days/.test(e1.text) && !/html copy/.test(e1.text), 'e-mail: headers, the text/plain part, quoted-printable soft breaks joined');
const re = await readDocument(enc(eml), 'minutes.eml');
ok(re.ok && re.facts.dated.iso === '2025-02-03' && re.facts.periods[0].due.iso === '2025-02-10', 'e-mail: the Date header dates it; "within 7 days" is due 10/02/2025');
ok(!(await readDocument(makePdf([['']]), 'scan.pdf')).ok && /could not be read|no text/.test((await readDocument(makePdf([['']]), 'scan.pdf')).reason), 'a PDF with no text layer is refused with the reason');
ok(!(await readDocument(enc('PK broken'), 'x.docx')).ok, 'a broken .docx is refused, not thrown');

console.log('readContextFile: the reference each file becomes');
const cP = await readContextFile(progressX, 'wk05.xlsx'), cR = await readContextFile(recon, 'recon.xlsx'), cD = await readContextFile(letterPdf, 'letter.pdf'), cL = await readContextFile(list, 'list.csv');
ok(cP.ok && cP.role === 'progress' && cP.ref.kind === 'progress' && cP.ref.sheets[0].rows.some(r => r[0] === 'A2'), 'progress .xlsx -> a progress reference');
ok(cR.ok && cR.role === 'table-context' && cR.ref.sheets.map(s => s.name).join() === 'Summary,Reconciliation', 'reconciliation -> a table reference with both sheets');
ok(cD.ok && cD.ref.kind === 'document' && cD.ref.sheets.length === 0 && cD.ref.facts.dated.iso === '2025-02-03', 'PDF letter -> a document reference (chatRefs shape: name, size, sheets [])');
ok(!cL.ok && cL.role === 'schedule' && /Import wizard/.test(cL.reason), 'activity list: not a reference, the reason names Import wizard');
ok(!(await readContextFile(enc('ERMHDR\t1'), 'u.xer')).ok, 'an .xer is not a reference: it imports');
const cG = await readContextFile(gantt, 'gantt.xlsx');
ok(cG.ok && cG.ref.kind === 'table', 'a task-table workbook the import could not open is still read as a table reference');
ok(refRole(cP.ref) === 'progress' && refRole(cR.ref) === 'table-context' && refRole(cD.ref) === 'document' && refRole({ name: 'l.csv', sheets: [{ name: 'l', rows: textTable(new TextDecoder().decode(list)) }] }) === 'schedule', 'refRole on references');

console.log('UPDATE-02: a site progress sheet becomes a progress proposal');
const t1 = contextTurn({ ...ctx, msg: 'update progress', refs: [cP.ref] });
ok(t1.tool === 'propose' && t1.proposal && t1.proposal.kind === 'progress' && t1.proposal.status === 'pending', 'a progress proposal, pending');
const ed = (id, field) => t1.proposal.edits.find(e => e.activityId === id && e.field === field);
ok(ed('A2', 'actual start').after === '01/07/2024' && ed('A2', 'actual finish').after === '05/07/2024', 'A2 actual start 01/07/2024, actual finish 05/07/2024 (as reported)');
ok(ed('A3', 'actual start').after === '08/07/2024' && ed('A3', '% complete (reported)').after === '40' && ed('A3', 'remaining (wd)').after === '4', 'A3 started 08/07/2024 at 40 %: the % is in the change list, remaining 6 wd x 60 % = 3.6, rounded up to 4');
ok(/ZZ9/.test(t1.reply.text) && /Refused/.test(t1.reply.text), 'ZZ9 (not in the schedule) is listed as refused');
ok(/Activity ID → activity id/.test(t1.reply.text) && /% Complete → % complete/.test(t1.reply.text), 'the column mapping is shown');
ok(/as of 12\/07\/2024/i.test(t1.reply.text) && /Accept applies/.test(t1.reply.text) && !/commit progress/i.test(t1.reply.text), 'status date from the sheet; Accept / Reject, not a second typed command');
ok(t1.proposal.summary === 'Progress as of 12/07/2024' && t1.proposal.matches[0].ids.join() === 'A2,A3', 'summary = the undo label; matches A2, A3');
const applied = applyProgressFix(P, t1.proposal.fix), a2 = applied.activities.find(a => a.id === 'A2'), a3 = applied.activities.find(a => a.id === 'A3');
ok(a2.status === 'Complete' && a2.actStart === 0 && a2.actFinish === 5 && a3.status === 'Active' && a3.actStart === 7, 'Accept (applyProgressFix): A2 complete days 0..5, A3 active from day 7; one statusUpdate');
ok(P.activities.find(a => a.id === 'A2').status == null, 'the open project is untouched until Accept');
ok(JSON.stringify(applyProgressFix(P, t1.proposal.fix)) === JSON.stringify(applied), 'applyProgressFix is deterministic');
const t1b = contextTurn({ ...ctx, msg: 'update progress as of 15/07/2024', refs: [cP.ref] });
ok(t1b.proposal.summary === 'Progress as of 15/07/2024' && /from your message/.test(t1b.reply.text), 'a status date in the message wins and the reply says so');
const cF = await readContextFile(progressFrac, 'wk05.csv'), tF = contextTurn({ ...ctx, msg: 'record this', refs: [cF.ref] });
ok(tF.proposal && tF.proposal.edits.find(e => e.activityId === 'A3' && e.field === '% complete (reported)').after === '40' && /fractions/.test(tF.reply.text), 'a % column of fractions (0.4) is read as 40 % and the reply says so');
ok(contextTurn({ ...ctx, live: true, msg: 'x', refs: [cP.ref] }).proposal, 'with a model ready the progress return still comes back as the proposal (deterministic)');

const host = { E, project: P, state: { startDate: START }, attachProposalImpact: (x) => ({ ...x, impact: { seen: !!x.project } }) };
const app = { project: P, state: host.state, schedule: () => scheduleApi(host) };
const g = await contextChatTurn(app, { msg: 'update progress', refs: [cP.ref] });
ok(g.tool === 'propose' && g.reply.proposal.kind === 'progress' && /^pg\d+$/.test(g.reply.proposal.id) && g.reply.proposal.impact.seen && !('project' in g.reply.proposal), 'contextChatTurn: the proposal goes through schedule().propose (impact on the updated project), lands without its project copy');
ok((await contextChatTurn(app, { msg: 'x', refs: [] })) === null, 'contextChatTurn: no references, no turn');
ok((await contextChatTurn(app, { msg: 'Show critical path', refs: [cD.ref], events: [] })) === null && (await contextChatTurn(app, { msg: 'What is the total float of #A3?', refs: [cR.ref] })) === null, 'a question the rules understand is answered by them, the files stay attached');
ok((await contextChatTurn(app, { msg: 'What does this letter ask of us and by when?', refs: [cD.ref], events: [] })).tool === 'propose' && (await contextChatTurn(app, { msg: 'Use this reconciliation as context: why did the finish move?', refs: [cR.ref] })).tool === 'read', 'questions about the files are answered from them (the letter with its delay event log proposal, WF-T10)');
// integration (WF-T01 + T03 + T06): a plain question the answer routes take (first review, a draft) is theirs; the files stay attached
ok((await contextChatTurn(app, { msg: 'Analyze this schedule', refs: [cD.ref, cR.ref] })) === null && (await contextChatTurn(app, { msg: 'Write the weekly status email', refs: [cD.ref], events: [] })) === null, 'a first review or a draft asked with files attached is the answer route\'s (agent/answers.js), not a file read-out');
ok((await contextChatTurn(app, { msg: 'Review this letter', refs: [cD.ref], events: [] })).tool === 'propose' && (await contextChatTurn(app, { msg: 'Check this file', refs: [cR.ref] })).tool === 'read', '"review this letter" / "check this file" is about the attached file, not a schedule review');
const both = contextTurn({ ...ctx, msg: 'what does the letter ask of us and by when?', refs: [cR.ref, cD.ref] }).reply.text;
ok(/letter\.pdf/.test(both) && !/recon\.xlsx/.test(both), 'a question naming "the letter" reads the letter only, not every attached file');
const rec = contextTurn({ ...ctx, msg: 'what does the reconciliation workbook say?', refs: [cR.ref, cD.ref] }).reply.text;
ok(/recon\.xlsx/.test(rec) && !/letter\.pdf/.test(rec), 'a question naming the workbook reads the workbook only');
ok(/recon\.xlsx/.test(contextTurn({ ...ctx, msg: 'what do these files say?', refs: [cR.ref, cD.ref] }).reply.text), 'a question naming no kind reads every file');
ok((await contextChatTurn(app, { msg: 'What changed since last update?', refs: [cP.ref] })) === null && (await contextChatTurn(app, { msg: 'Analyze this schedule', refs: [cP.ref] })) === null, 'a plain question an answer route takes is answered by it even with a progress return not applied yet');
ok((await contextChatTurn(app, { msg: 'update progress', refs: [cP.ref] })).reply.proposal, 'control: asking for progress still brings the proposal');
const note = refsNote([cD.ref, cR.ref]);
ok(note === 'Read as context with this question, not the open schedule: **letter.pdf** (document), **recon.xlsx** (2 sheets). Ask about them by name.', 'refsNote: one line naming each file and what it is  → ' + note);
ok(refsNote([]) === '', 'refsNote: no files, no line');
ok((await contextChatTurn(app, { msg: 'Show critical path', refs: [cP.ref] })).reply.proposal, 'a progress return not applied yet still comes back as the proposal');
const doneApp = { ...app, project: applyProgressFix(P, t1.proposal.fix) };
ok(contextTurn({ ...ctx, project: doneApp.project, msg: 'Show critical path', refs: [cP.ref], understood: true }) === null, 'once applied, the return no longer takes over other questions');
ok(/Nothing to apply/.test(contextTurn({ ...ctx, project: doneApp.project, msg: 'update progress', refs: [cP.ref] }).reply.text), 'asked again about progress once applied: "Nothing to apply"');

console.log('UPDATE-11: progress from a daily report');
ok(progressLines('Mobilise & site setup completed 5 July 2024.').length === 1 && progressLines('Mobilise & site setup completed 5 July 2024.')[0].line.includes('05/07/2024'), 'a DPR line with a written date is normalised to dd/mm/yyyy');
const cDpr = await readContextFile(dpr, 'dpr.docx'), t2 = contextTurn({ ...ctx, msg: "pull this week's actuals", refs: [cDpr.ref] });
ok(t2.proposal && t2.proposal.edits.some(e => e.activityId === 'A2' && e.field === 'actual finish' && e.after === '05/07/2024'), 'DPR: "Mobilise & site setup completed 05/07/2024" -> A2 actual finish 05/07/2024');
ok(t2.proposal.edits.some(e => e.activityId === 'A3' && e.field === 'actual start' && e.after === '08/07/2024'), 'DPR: "Site clearing started 08/07/2024" -> A3 actual start 08/07/2024');
ok(/> Mobilise & site setup completed 05\/07\/2024/.test(t2.reply.text), 'the DPR lines are quoted as the source');
ok(contextTurn({ ...ctx, msg: 'what does this say?', refs: [cDpr.ref] }).proposal == null, 'a DPR with a plain question is read as context, no proposal');

console.log('WORK-05 / CLAIMS-01 / CLAIMS-03: a letter read as context');
const t3 = contextTurn({ ...ctx, msg: 'what does this ask of us and by when?', refs: [cD.ref] });
ok(t3.tool === 'propose' && t3.proposal.action.kind === 'log_events' && t3.proposal.summary === 'Add 1 delay event to the log', 'nothing changes in the schedule; the delay event it states comes as the log proposal (WF-T10)');
ok(/Dated \*\*03\/02\/2025\*\*/.test(t3.reply.text) && /due \*\*17\/02\/2025\*\*: 14 calendar days after the letter date 03\/02\/2025/.test(t3.reply.text), 'reply: dated 03/02/2025, due 17/02/2025 with the count');
ok(/due \*\*14\/02\/2025\*\*: 5 working days after the date the text gives 07\/02\/2025/.test(t3.reply.text), 'reply: "within 5 working days of 7 February 2025" counts from 07/02/2025 (Fri) to 14/02/2025, not from the letter date');
ok(/Clauses cited: 20\.1/.test(t3.reply.text) && /> Access to Area B was delayed from 20\/01\/2025 to 31\/01\/2025 by the Employer\. \(p\. 1\)/.test(t3.reply.text) && !/Late access to Area B Access/.test(t3.reply.text), 'clause 20.1 and the event sentence quoted with its page, without the subject line run into it (WF-T21)');
ok(/A3 Site clearing · 6 wd · 08\/07\/2024 → 15\/07\/2024 · critical/.test(t3.reply.text), 'the activity it names: A3 Site clearing, 6 wd, Mon 08/07 to Mon 15/07/2024 (A2 takes 01-05/07), critical');
ok(/Accept adds it to the delay event log/.test(t3.reply.text) && /what EoT do we get\?/.test(t3.reply.text), 'the next steps are named: Accept logs the event, "what EoT do we get?" runs the fragnet');
ok(contextTurn({ ...ctx, live: true, msg: 'x', refs: [cD.ref] }) === null, 'with a model ready the letter goes to the model (docsBlock)');
const blk = docsBlock([cD.ref, cR.ref]);
const docsBlockImports = [...readFileSync(new URL('../src/agent/docsBlock.ts', import.meta.url), 'utf8').matchAll(/^import\s+.*from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]);
ok(docsBlockImports.every(p => p.endsWith('agentWasmBridge.ts')), 'docsBlock.ts imports only agentWasmBridge (the Home composer loads it)');
ok(/letter\.pdf/.test(blk) && /due 2025-02-17/.test(blk) && /\[page 1\]/.test(blk) && !/Reconciliation/.test(blk), 'docsBlock: the document text with its facts; tables are left to the table block');
ok(docsBlock([cD.ref], 200).length < 400 && /cut here/.test(docsBlock([cD.ref], 200)), 'docsBlock is cut at its budget and says so');

console.log('WORK-04: a workbook with no task table read as context');
const t4 = contextTurn({ ...ctx, msg: 'why did the finish move?', refs: [cR.ref] });
ok(/2 sheets: Summary \(4 rows\), Reconciliation \(4 rows\)/.test(t4.reply.text), 'sheets and row counts');
ok(/- Finish rev 02: 14\/03\/2025/.test(t4.reply.text) && /Movement: \+19 cd/.test(t4.reply.text), 'summary pairs shown as written');
ok(/A2 · file \(Reconciliation\): A2 \| duration 5 to 8/.test(t4.reply.text) && /schedule now: A2 Mobilise & site setup · 5 wd/.test(t4.reply.text), 'A2 row checked against the schedule (5 wd now)');
ok(/B999 \(Reconciliation\) · not in the open schedule/.test(t4.reply.text), 'B999 is not in the open schedule');
ok(!/connect a model/i.test(t4.reply.text + t3.reply.text + t1.reply.text), 'no "connect a model" dead end');

console.log('PLAN-03: an activity list names its path');
const listRef = { name: 'list.csv', size: 1, sheets: [{ name: 'list.csv', rows: textTable(new TextDecoder().decode(list)) }] };
const t5 = contextTurn({ ...ctx, msg: 'make this a schedule', refs: [listRef] });
ok(/Import wizard/.test(t5.reply.text) && /Import from text/.test(t5.reply.text), 'activity list: Import wizard and Import from text');

console.log('no open schedule, nothing invented');
ok(/Open the schedule it updates first/.test(contextTurn({ project: null, startDate: START, msg: 'update', refs: [cP.ref] }).reply.text), 'a progress return with no schedule open: says what to do first');
ok(/No letter date found/.test(contextTurn({ ...ctx, msg: 'x', refs: [{ name: 'n.txt', kind: 'document', sheets: [], text: 'Please reply within 7 days.', facts: docFacts('Please reply within 7 days.') }] }).reply.text), 'no letter date: no due date is made up');
ok(contextTurn({ ...ctx, msg: 'x', refs: [] }) === null, 'no references: no turn');

console.log('contracts');
for (const f of ['fileRole.js', 'contextRead.js', 'contextAnswer.ts', 'docsBlock.ts']) {
  const src = readFileSync(new URL('../src/agent/' + f, import.meta.url), 'utf8');
  const hasHeader = f === 'docsBlock.ts' ? /export interface Document/.test(src) : /\/\/ .*Contract|\/\/ Contract/.test(src);
  ok(hasHeader && !/engine\/engine\.js/.test(src) && !/connect a model/i.test(src) && !/\bcatch\s*\{\s*\}/.test(src), f + ': contract header, no engine import, no "connect a model", no bare catch');
}
ok(!readFileSync(new URL('../src/engine/engine.js', import.meta.url), 'utf8').includes('contextAnswer'), 'engine untouched');
console.log(`\n✓ context-files suite passed (${n} checks)`);
