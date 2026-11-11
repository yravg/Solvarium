// Deterministic synthetic sample generator for WORK cluster tutorial workflows.
// Usage: node scripts/tutorials/make-samples-work.mjs (from app/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/engine/engine.js';
import { projectToXER } from '../../src/io/xer.js';
import { writeXlsx } from '../../src/analysis/quality/xlsx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../public/samples/tutorials/work');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. work-01-schedule.xer: Clean synthetic P6 schedule for drop & ask and day-one onboarding
const proj = {
  key: 'custom', name: 'Commercial Office Shell', unit: 'd', horizon: 120, defaultCal: 'wd5',
  calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, 120) },
  resources: [], currency: 'USD', dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
  activities: [
    { id: 'W100', name: 'Notice to proceed', dur: 0, preds: [], req: {}, cal: 'wd5', wbs: 'Admin', kind: 'TT_Mile' },
    { id: 'W110', name: 'Site mobilisation', dur: 5, preds: [{ id: 'W100', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil' },
    { id: 'W120', name: 'Substructure piling', dur: 10, preds: [{ id: 'W110', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Civil' },
    { id: 'W130', name: 'Concrete frame erection', dur: 15, preds: [{ id: 'W120', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Structure' },
    { id: 'W140', name: 'Cladding and roof', dur: 10, preds: [{ id: 'W130', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Enclosure' },
    { id: 'W190', name: 'Building handover', dur: 0, preds: [{ id: 'W140', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Closeout', kind: 'TT_FinMile' },
  ],
};
const cpm = E.solveCPM(proj);
const xer01 = projectToXER(proj, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 1)) });
fs.writeFileSync(path.join(OUT_DIR, 'work-01-schedule.xer'), xer01, 'utf8');

// 2. work-02-memo.txt: Supporting memo dropped alongside schedule
const memo02 = `Project Controls Memo
Date: 15 July 2024
Subject: Baseline Schedule Submission

Please find attached the baseline schedule for the commercial office shell.
The programme spans 40 working days with planned completion on 23 August 2024.
Critical path runs through substructure piling and concrete frame erection.
`;
fs.writeFileSync(path.join(OUT_DIR, 'work-02-memo.txt'), memo02, 'utf8');

// 3. work-04-reconciliation.xlsx: Revision reconciliation workbook read as context
const recon04 = writeXlsx([{
  name: 'Reconciliation',
  rows: [
    ['Revision reconciliation workbook (synthetic)'],
    ['Cost Code', 'Description', 'Budget', 'Current Forecast', 'Variance'],
    ['CC-100', 'Substructure', 150000, 155000, 5000],
    ['CC-200', 'Core and shell', 280000, 275000, -5000],
    ['CC-300', 'MEP services', 120000, 125000, 5000],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'work-04-reconciliation.xlsx'), Buffer.from(recon04));

// 4. work-05-letter.txt: Contract letter read as context
const letter05 = `Date: 3 July 2024
Subject: Late steel delivery notice

To the Contractor:
Under Clause 20.1 you shall submit the impacted programme within fourteen (14) days of this letter.
The Order steel delivery is reported late.
Engineer Representative
`;
fs.writeFileSync(path.join(OUT_DIR, 'work-05-letter.txt'), letter05, 'utf8');

console.log('WORK synthetic samples generated in ' + OUT_DIR);
