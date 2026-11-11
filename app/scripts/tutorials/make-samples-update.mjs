// Deterministic synthetic sample generator for UPDATE cluster tutorial workflows.
// Usage: node scripts/tutorials/make-samples-update.mjs (from app/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/engine/engine.js';
import { writeXlsx } from '../../src/analysis/quality/xlsx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../public/samples/tutorials/update');
fs.mkdirSync(OUT_DIR, { recursive: true });

function makeJpeg(date, le = true) {
  const t = [], w16 = (v) => (le ? t.push(v & 255, v >> 8) : t.push(v >> 8, v & 255)), w32 = (v) => (le ? t.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : t.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255));
  t.push(...(le ? [0x49, 0x49] : [0x4D, 0x4D])); w16(42); w32(8);
  w16(1); w16(0x8769); w16(4); w32(1); w32(26); w32(0); // IFD0 at 8: one entry, Exif IFD at 26
  w16(1); w16(0x9003); w16(2); w32(20); w32(44); w32(0); // Exif IFD at 26: DateTimeOriginal, 20 bytes at 44
  for (const ch of date + '\0') t.push(ch.charCodeAt(0));
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t], len = body.length + 2;
  return Buffer.from([0xFF, 0xD8, 0xFF, 0xE1, len >> 8, len & 255, ...body, 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
}

// 1. update-02-progress.csv: Weekly site progress sheet
const csv2 = `Activity ID,Description,% Complete,Actual Start,Actual Finish
A2,Mobilise & site setup,100,2024-07-01,2024-07-05
A3,Site clearing,50,2024-07-08,
`;
fs.writeFileSync(path.join(OUT_DIR, 'update-02-progress.csv'), csv2, 'utf8');

// 2. update-11-dpr.txt: Daily progress report text
const dpr11 = `Daily progress report 16/07/2024
Mobilise & site setup completed 05/07/2024.
Site clearing finished 15/07/2024.
Bulk excavation — zone A started 16/07/2024, 40% complete.
Weather fine.
`;
fs.writeFileSync(path.join(OUT_DIR, 'update-11-dpr.txt'), dpr11, 'utf8');

// 3. update-14-quantities.csv: Quantity-based progress sheet
const qty14 = `Activity ID,Description,Installed qty,Total qty
A4,Bulk excavation — zone A,90,360
`;
fs.writeFileSync(path.join(OUT_DIR, 'update-14-quantities.csv'), qty14, 'utf8');

// 4. update-15-comments.xlsx: Client review comment register on monthly update
const comments15 = writeXlsx([{
  name: 'Register',
  rows: [
    ['Client review comments on update Rev A'],
    ['No.', 'Activity', 'Comment', 'Required action'],
    ['1', 'A3', 'Site clearing duration of 6 days is not justified', 'Change the duration of A3 to 4 days'],
    ['2', 'A4', 'Bulk excavation requires additional environmental controls', 'Provide mitigation note'],
  ]
}]);
fs.writeFileSync(path.join(OUT_DIR, 'update-15-comments.xlsx'), Buffer.from(comments15));

// 5. update-18-site.jpg: Synthetic site progress photo with EXIF date
const jpg18 = makeJpeg('2024:07:18 09:00:00');
fs.writeFileSync(path.join(OUT_DIR, 'update-18-site.jpg'), jpg18);

// 6. update-19-mep-update.xer: Subcontractor progress update schedule
const mep19 = {
  key: 'custom', name: 'MEP Programme Update', unit: 'd', horizon: 60, defaultCal: 'wd5',
  calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, 60) },
  resources: [], currency: 'USD', dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
  dataDate: 14,
  activities: [
    { id: 'MEP-R', name: 'Pour', dur: 0, preds: [], req: {}, cal: 'wd5', status: 'Complete', actStart: 0, actFinish: 5, kind: 'TT_Mile' },
    { id: 'MEP-A', name: 'MEP mobilise', dur: 2, preds: [{ id: 'MEP-R', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', status: 'Complete', actStart: 5, actFinish: 7 },
    { id: 'MEP-X', name: 'MEP install', dur: 4, preds: [{ id: 'MEP-A', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', status: 'Active', actStart: 7, remain: 2 },
    { id: 'MEP-H', name: 'Handover', dur: 0, preds: [{ id: 'MEP-X', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', kind: 'TT_FinMile' },
  ],
};
const cpm19 = E.solveCPM(mep19);
const xer19 = E.toXER(mep19, cpm19, { cpm: cpm19, start: new Date(Date.UTC(2024, 6, 8)) });
fs.writeFileSync(path.join(OUT_DIR, 'update-19-mep-update.xer'), xer19, 'utf8');

console.log('UPDATE synthetic samples generated in ' + OUT_DIR);
