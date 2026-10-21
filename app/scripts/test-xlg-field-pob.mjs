// XLG-128..131 POB monitor (src/analysis/xlg/fieldPob.js, src/io/fieldXlsx.js readPobSheets / writeRoster), board 53. Synthetic Package 1
// fleet on 29 Jan 2026 built here: HLV Aurora 268 / 300 beds, DSV Petrel 84 / 96, CSV Meridian 62 / 80, AHT Tern 18 / 24 = 432 people.
// Identity columns (name, passport, birth date, ID expiry) carry planted values that must never reach any output.
import { strFromU8 } from 'fflate';
import { pobRoster, pobCapacity, pobForecast, certChecks, isIdentity } from '../src/analysis/xlg/fieldPob.js';
import { readPobSheets, writeRoster, openWorkbook } from '../src/io/fieldXlsx.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { xlsx } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const DATE = '2026-01-29';
const PLANT = ['Zed Quorra', 'X9912345', '1980-04-01', '2031-07-07', 'Yvo Pell']; // never to be read

// --- the fleet: [vessel, Marine, Construction, Operator B, Surveyor D, Subcontract]
const FLEET = [['HLV Aurora', 92, 141, 14, 3, 18], ['DSV Petrel', 38, 38, 4, 0, 4], ['CSV Meridian', 30, 26, 3, 0, 3], ['AHT Tern', 16, 0, 0, 2, 0]];
const BEDS = { 'HLV Aurora': 300, 'DSV Petrel': 96, 'CSV Meridian': 80, 'AHT Tern': 24 };
let seq = 2000;
const HEADER = ['ID', 'Name', 'Role', 'Company', 'Passport No.', 'Date of birth', 'Arrived', 'Bed', 'BOSIET expiry', 'Medical expiry', 'ID expiry'];
const person = (id, role, company, arrived = '12 Jan', bosiet = '14.09.27', medical = '02.06.27') => [id, PLANT[0], role, company, PLANT[1], PLANT[2], arrived, 'B-' + id.slice(2), bosiet, medical, PLANT[3]];
const sheets = {};
for (const [v, mar, con, op, svy, sub] of FLEET) {
  const rows = sheets[v] = [];
  const add = (n, role, company) => { for (let i = 0; i < n; i++) rows.push(person('P-' + (seq++), role, company)); };
  add(mar, 'AB seaman', 'Contractor A'); add(con, 'Rigger', 'Contractor A'); add(op, 'Company rep.', 'Operator B'); add(svy, 'Surveyor', 'Surveyor D'); add(sub, 'Welder', 'Sub. Weld');
}
// the board's checks: 7 expiring (Aurora 4, Petrel 2, Meridian 1), 1 expired medical on board, P-0731 on two vessels, P-1188 twice on Aurora
const set = (v, i, k, val) => { sheets[v][i][k] = val; };
set('HLV Aurora', 0, 8, '19.02.26'); set('HLV Aurora', 1, 8, '06.02.26'); set('HLV Aurora', 2, 8, '13.02.26'); set('HLV Aurora', 3, 9, '20.02.26');
set('DSV Petrel', 0, 9, '22.02.26'); set('DSV Petrel', 1, 8, '27.02.26'); set('CSV Meridian', 0, 8, '25.02.26');
set('DSV Petrel', 2, 9, '27.01.26');
sheets['DSV Petrel'][40] = person('P-0731', 'Rigger', 'Contractor A', '22 Jan'); sheets['CSV Meridian'][31] = person('P-0731', 'Rigger', 'Contractor A', '28 Jan');
sheets['HLV Aurora'][250] = person('P-1188', 'Welder', 'Sub. Weld', '26 Jan'); sheets['HLV Aurora'][251] = person('P-1188', 'Welder', 'Sub. Weld', '26 Jan');
sheets['AHT Tern'][0] = person('P-1415', 'Master', 'Contractor A', '05 Jan');

// one workbook per vessel, each with a hidden embarkation sheet of identity data that must never be inflated
const books = Object.entries(sheets).map(([v, rows]) => {
  const cells = {};
  HEADER.forEach((h, c) => { cells[String.fromCharCode(66 + c) + '4'] = h; });
  rows.forEach((r, i) => r.forEach((val, c) => { cells[String.fromCharCode(66 + c) + (5 + i)] = val; }));
  return { vessel: v, bytes: xlsx([{ name: 'POB', cells }, { name: 'EMB-10.02', hidden: true, cells: { B2: PLANT[4], C2: PLANT[1] } }]) };
});

// --- XLG-131 identity excluded at import
ok(['Name', 'Passport No.', 'Date of birth', 'ID expiry', 'Personnel ID', 'Mobile'].every(isIdentity) && !['ID', 'Role', 'Company', 'BOSIET expiry', 'Medical expiry', 'Bed'].some(isIdentity), 'identity headers are recognised, kept headers are not');
const read = books.map(b => readPobSheets(b.bytes, { vessel: b.vessel }));
ok(read.every(r => r.excludedSheets.includes('EMB-10.02') && r.sources.length === 1), 'the hidden embarkation sheet is never opened');
const sources = read.flatMap(r => r.sources);
const R = pobRoster(sources, { date: DATE });
const dump = JSON.stringify(R.rows) + JSON.stringify(sources.map(s => s.rows));
ok(PLANT.every(p => !dump.includes(p)), 'no planted identity value is in the read rows or the roster');
ok(R.excluded.join('|') === 'Name|Passport No.|Date of birth|ID expiry', 'the 4 identity columns are listed as excluded');
let refused = false; try { openWorkbook(books[0].bytes).read('EMB-10.02'); } catch (e) { refused = /excluded/.test(e.message); }
ok(refused, 'openWorkbook refuses to read the excluded sheet');
const out = safeUnzip(writeRoster(R.rows, { date: DATE })), text = Object.values(out).map(strFromU8).join('');
ok(PLANT.every(p => !text.includes(p)) && !/Passport|Date of birth|Name</.test(text), 'no excluded column reaches the workbook Solvarium writes');

// --- XLG-128 roster
const cap = pobCapacity(R.rows, BEDS);
ok(cap.pob === 432 && cap.vesselCount === 4, `29 Jan reads as ${cap.pob} people on ${cap.vesselCount} vessels`);
const A = cap.vessels.find(v => v.vessel === 'HLV Aurora');
ok(A.pob === 268 && A.beds === 300 && A.groups.Marine === 92 && A.groups.Construction === 141 && A.groups.Subcontract === 18, 'Aurora 268 / 300 by company group 92 / 141 / 14 / 3 / 18');
ok(cap.vessels.map(v => `${v.pob}/${v.beds}`).join(' ') === '268/300 84/96 62/80 18/24' && cap.free === 68, 'POB against beds per vessel, 68 free');
ok(R.rows.find(r => r.id === 'P-1415').days === 25 && R.rows.find(r => r.id === 'P-2000').days === 18, 'days on board count the arrival day (05 Jan = 25, 12 Jan = 18)');
ok(cap.manhours === 5184, 'manhours = POB x 12 h = 5,184');

// --- XLG-129 movements and crew change forecast
const F = pobForecast({ 'HLV Aurora': 265, 'DSV Petrel': 86 }, [
  { vessel: 'HLV Aurora', date: '2026-01-29', in: 22, out: 19, by: 'helicopter' }, { vessel: 'DSV Petrel', date: '2026-01-29', in: 6, out: 8, by: 'crew boat' },
  { vessel: 'HLV Aurora', date: '2026-02-03', in: 30, out: 6 }, { vessel: 'HLV Aurora', date: '2026-01-31', in: 26, out: 14 },
], BEDS);
ok(F['HLV Aurora'][0].end === 268 && F['DSV Petrel'][0].end === 84, 'movements 29 Jan: Aurora 265 + 22 - 19 = 268, Petrel 86 + 6 - 8 = 84');
const feb3 = F['HLV Aurora'].find(d => d.date === '2026-02-03');
ok(feb3.end === 304 && feb3.over === 4 && F['HLV Aurora'].find(d => d.date === '2026-01-31').end === 280, '03 Feb shows Aurora 304 over 300 beds (31 Jan 280)');

// --- XLG-130 certificates and duplicates
const K = certChecks(R.rows, DATE);
const per = (v) => K.expiring.filter(e => e.vessel === v).length;
ok(K.expiring.length === 7 && per('HLV Aurora') === 4 && per('DSV Petrel') === 2 && per('CSV Meridian') === 1, `the ${K.expiring.length} expiries within 30 days list (Aurora 4, Petrel 2, Meridian 1)`);
ok(K.expired.length === 1 && K.expired[0].cert === 'medical' && K.expired[0].date === '2026-01-27', '1 expired on board (medical 27 Jan)');
ok(K.duplicates.length === 2 && K.duplicates.find(d => d.id === 'P-0731').kind === 'two vessels' && K.duplicates.find(d => d.id === 'P-1188').kind === 'twice', '2 duplicates: P-0731 on two vessels, P-1188 twice');

console.log(`\nfield POB: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
