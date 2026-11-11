// Deterministic synthetic sample generator for PLAN cluster tutorial workflows.
// Usage: node scripts/tutorials/make-samples-plan.mjs (from app/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/engine/engine.js';
import { writeXlsx } from '../../src/analysis/quality/xlsx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../public/samples/tutorials/plan');
fs.mkdirSync(OUT_DIR, { recursive: true });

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
  return Buffer.from(out, 'utf8');
}

// 1. plan-01-review.xer: A valid small P6 schedule to analyze
const proj1 = {
  key: 'custom', name: 'Commercial Building Shell', unit: 'd', horizon: 100, defaultCal: 'wd5',
  calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, 100) },
  resources: [], currency: 'USD', dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
  activities: [
    { id: 'A1000', name: 'Notice to proceed', dur: 0, preds: [], req: {}, cal: 'wd5', wbs: 'Admin', kind: 'TT_Mile' },
    { id: 'A1010', name: 'Site mobilisation', dur: 5, preds: [{ id: 'A1000', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil' },
    { id: 'A1020', name: 'Bulk excavation', dur: 10, preds: [{ id: 'A1010', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil' },
    { id: 'A1030', name: 'Foundation concrete', dur: 8, preds: [{ id: 'A1020', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil' },
    { id: 'A1040', name: 'Structure completion', dur: 0, preds: [{ id: 'A1030', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil', kind: 'TT_FinMile' },
  ],
};
const cpm1 = E.solveCPM(proj1);
const xer1 = E.toXER(proj1, cpm1, { cpm: cpm1, start: new Date(Date.UTC(2024, 6, 1)) });
fs.writeFileSync(path.join(OUT_DIR, 'plan-01-review.xer'), xer1, 'utf8');

// 2. plan-03-activity-list.csv: Excel/CSV activity list
const csv3 = `Activity ID,Activity Name,Duration (days),Predecessors,WBS
A10,Mobilise,5,,Site
A20,Excavation,10,A10,Civil
A30,Foundation,8,A20FS+2,Civil
A40,Structure,12,A10SS+3,Civil
A50,Roofing,6,A30,A40FF+1d,Civil
A60,Handover,0,A50,Civil
`;
fs.writeFileSync(path.join(OUT_DIR, 'plan-03-activity-list.csv'), csv3, 'utf8');

// 3. plan-04-subcontractor.mpp: Fake binary MPP file to test upload guard
const mpp4 = Buffer.concat([
  Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]), // OLE composite header
  Buffer.from('Microsoft Project Binary File (synthetic stand-in for tutorials)\n', 'utf8')
]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-04-subcontractor.mpp'), mpp4);

// 4. plan-05-gantt.pdf: PDF Gantt layout with text layer
const pdf5 = makePdf([
  [
    'Activity ID Activity Name Original Duration Start Finish',
    'A1000 Notice to proceed 0 04-Jan-27 04-Jan-27',
    'A1010 Mobilise site 5 04-Jan-27 08-Jan-27',
    'A1020 Clear and grub 10 11-Jan-27 22-Jan-27',
  ],
  [
    'Activity ID Activity Name Original Duration Start Finish',
    'A1030 Excavate, zone A 5 25-Jan-27 05-Feb-27',
    'A1040 Pour slab 3 08/02/2027 10/02/2027',
  ]
]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-05-gantt.pdf'), pdf5);

// 5. plan-08-boq.xlsx: BoQ workbook with quantities and productivity norms
const boq8 = writeXlsx([{
  name: 'BoQ',
  rows: [
    ['Bill of quantities and productivity rates'],
    ['Activity ID', 'Description', 'Qty', 'Unit', 'Norm per day'],
    ['A3', 'Site clearing', 600, 'm2', 100],
    ['A4', 'Bulk excavation — zone A', 300, 'm3', 50],
  ]
}]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-08-boq.xlsx'), Buffer.from(boq8));

// 6. plan-09-itb.pdf: ITB tender document with scope and key dates
const itb9 = makePdf([
  [
    'Invitation to tender. ITB-2027-001',
    'Scope of work: Construction of a 3 storey office building in North District.',
    'Work comprises civil foundations, reinforced concrete structure, and fit-out.',
  ],
  [
    'Contract Key Dates and Milestones:',
    'Commencement date: 5 January 2027.',
    'Substantial completion date: 30 November 2027.',
  ]
]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-09-itb.pdf'), itb9);

// 7. plan-14-budget.xlsx: Priced BoQ / budget breakdown for baseline cost loading
const budget14 = writeXlsx([{
  name: 'Budget',
  rows: [
    ['Control Budget Breakdown'],
    ['WBS', 'Description', 'Budget'],
    ['Set-up & enabling', 'Site setup and preliminary enabling works', 11000],
    ['A4', 'Bulk excavation — zone A', 8000],
  ]
}]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-14-budget.xlsx'), Buffer.from(budget14));

// 8. plan-17-contract.txt: Contract conditions with key dates
const contract17 = `Contract Agreement and Key Dates
Clause 8.2 Time for Completion
The Contractor shall achieve completion of milestones by the dates specified below:
Key Date 1: Steel frame A complete 30/08/2024 for A14 Steel frame A
Milestone 2: Roof covering complete 04/10/2024 for A17 Roof covering
Clause 10.1 Taking-Over of the Works: 30/10/2024 for whole works (matched to A30 Handover)
`;
fs.writeFileSync(path.join(OUT_DIR, 'plan-17-contract.txt'), contract17, 'utf8');

// 9. plan-18-mep-sub.xer: Subcontractor MEP schedule for merge into master
const mep18 = {
  key: 'custom', name: 'MEP Subcontract Programme', unit: 'd', horizon: 60, defaultCal: 'wd5',
  calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, 60) },
  resources: [], currency: 'USD', dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
  activities: [
    { id: 'R', name: 'Pour', dur: 0, preds: [], req: {}, cal: 'wd5', kind: 'TT_Mile' },
    { id: 'A', name: 'MEP mobilise', dur: 2, preds: [{ id: 'R', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
    { id: 'X', name: 'MEP install', dur: 3, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
    { id: 'H', name: 'Handover', dur: 0, preds: [{ id: 'X', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', kind: 'TT_FinMile' },
  ],
};
const cpm18 = E.solveCPM(mep18);
const xer18 = E.toXER(mep18, cpm18, { cpm: cpm18, start: new Date(Date.UTC(2024, 6, 8)) });
fs.writeFileSync(path.join(OUT_DIR, 'plan-18-mep-sub.xer'), xer18, 'utf8');

// 10. plan-19-comments.xlsx: Client review comment register on baseline submission
const comments19 = writeXlsx([{
  name: 'Register',
  rows: [
    ['Client review comments on baseline Rev 0'],
    ['No.', 'Activity', 'Comment', 'Required action'],
    ['1', 'A3', 'Site clearing duration of 6 days is not justified', 'Change the duration of A3 to 4 days'],
    ['2', 'A4', 'Bulk excavation sequencing requires environmental clarification', 'Clarify method statement'],
  ]
}]);
fs.writeFileSync(path.join(OUT_DIR, 'plan-19-comments.xlsx'), Buffer.from(comments19));

console.log('PLAN synthetic samples generated in ' + OUT_DIR);
