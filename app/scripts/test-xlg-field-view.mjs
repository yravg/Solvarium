// F126-F129 window glue (src/workspace/logic/fieldView.js): paste limits, identity columns dropped from a paste, vessel folders from picker
// paths, readField on synthetic PDF / workbook / Word files (findings for Review, no person name), addFindings numbering and no double queue.
import { parsePaste, pickRows, vesselFolders, readField, addFindings, MAX_PASTE } from '../src/workspace/logic/fieldView.js';
import { reviewQueue } from '../src/analysis/xlg/fieldReview.js';
import { xlsx, pdf, docx } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const rejects = async (p) => { try { await p; return false; } catch { return true; } };

// --- paste
const T = parsePaste('Vessel\tDate\tFrom\tTo\tCause\tName\tPassport No\nHLV Condor\t2025-06-12\t06:00\t12:30\tWOW\tZed Quorra\tX123\n\n');
const P = pickRows(T);
ok(T.rows.length === 1 && P.rows[0].vessel === 'HLV Condor' && P.rows[0].from === '06:00', 'a tab block from Excel: header row, one data row, keys by header');
ok(P.dropped.join() === 'Name,Passport No' && !JSON.stringify(P.rows).includes('Zed Quorra') && !JSON.stringify(P.rows).includes('X123'), 'name and passport columns are dropped, their cells never kept');
ok(parsePaste('a,b\n1,2').rows[0][1] === '2', 'comma separated when there is no tab');
let big = false; try { parsePaste('x'.repeat(MAX_PASTE + 1)); } catch { big = true; }
let many = false; try { parsePaste('h\n' + '1\n'.repeat(20002)); } catch { many = true; }
ok(big && many, 'a paste over 2 MB or over 20,000 rows is refused');

// --- folders
const V = vesselFolders(['Field/PLB Kestrel/DPR/a.pdf', 'Field/PLB Kestrel/b.xlsx', 'Field/DSV Petrel/MOM/c.docx', 'loose.pdf']);
ok(V.length === 3 && V[0].vessel === 'PLB Kestrel' && V[0].files.join() === 'PLB Kestrel/DPR/a.pdf,PLB Kestrel/b.xlsx' && V[2].vessel === 'loose.pdf', 'the first folder under the picked root is the vessel');

// --- readField
const mom = docx([{ table: [['DOC NO.', 'OPB-PFBB-AUR-MOM-052', 'REV', 'R0'], ['DATE', '11 December 2025', 'TIME', '09:00 - 09:40']] },
  { table: [['COMPANY', 'ROLE', 'NAME'], ['Contractor A', 'OCM', 'Zed Quorra']] }, '1. SAFETY', 'Nil.', '2. WEATHER', 'NE 15 kn.',
  'ACTION ITEMS', { table: [['NO.', 'ACTION', 'BY', 'DUE', 'STATUS'], ['052-01', 'Submit lift plan rev B', 'OCM', 'by Friday', 'Open'], ['052-02', 'Close NCR-031', 'QA/QC', '15/12/25', 'Open']] }]);
const X = await readField('OPB-PFBB-AUR-MOM-052.docx', mom, { vessel: 'HLV Aurora' });
const missing = X.findings.filter(f => / missing$/.test(f.field)).length, due = X.findings.find(f => f.field === 'Action 052-01 due');
ok(X.kind === 'docx' && X.mom.actions.length === 2 && missing === 7 && due && due.b.value === '2025-12-12' && due.text, 'MOM: 2 actions, 7 missing items to Review, "by Friday" proposes 12 Dec as text to confirm');
ok(!JSON.stringify(X).includes('Zed Quorra') && X.findings[0].report === 'HLV Aurora MOM-052' && X.day === null, 'no attendee name in the extract; the report label from vessel, type and number');
const scan = await readField('250612 OPB-CA-PFCC-PL-DPR-0060.pdf', await pdf({ pages: [{ image: true }] }), { vessel: 'PLB Heron' });
ok(scan.kind === 'pdf' && scan.findings.length === 1 && scan.findings[0].queue === 'OCR values' && scan.findings[0].a.ocr && scan.day === '2025-06-12', 'a scan sends its values to the OCR queue; day from the name');
const signed = await readField('KES-DPR-073.pdf', await pdf({ pages: [{ words: [['DAILY PROGRESS REPORT', 50, 800]] }], signatures: [{ name: 'Yvo Pell', when: '2025-12-15T10:05+06:30' }] }));
ok(signed.summary.find(s => s[0] === 'Signatures')[1] === '1 of 1 intact' && signed.findings.length === 0 && !JSON.stringify(signed).includes('Yvo Pell'), 'a signed text PDF: 1 of 1 intact, nothing to review, no signer name');
const book = await readField('notes.xlsx', xlsx([{ name: 'Sheet1', cells: { A1: 'x' } }, { name: 'Embarkation', cells: { A1: 'Zed Quorra' } }]));
ok(book.summary.find(s => s[0] === 'Not read (hidden or personal)')[1] === 1 && !JSON.stringify(book).includes('Zed Quorra'), 'a workbook: the personal sheet is not read');
ok(await rejects(readField('crew passport copy.pdf', new Uint8Array([37, 80, 68, 70]))) && await rejects(readField('a.txt', new Uint8Array(3))), 'a personal-data file name and an unknown kind are refused');

// --- addFindings
let L = addFindings([], X);
L = addFindings(L, scan);
const again = addFindings(L, X);
ok(L[0].id === 'R-0001' && L.length === X.findings.length + 1 && again.length === L.length && new Set(again.map(f => f.id)).size === again.length,
  'numbered from R-0001; the same file read twice is queued once');
const Q = reviewQueue(L);
ok(Q.openCount === L.length && Q.queues.find(q => q.name === 'OCR values').count === 1, 'the extract findings fill the review queues');

console.log(`\nfield view: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
