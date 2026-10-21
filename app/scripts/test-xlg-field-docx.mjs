// XLG-114..117 WordCraft MOM extract (src/io/fieldDocx.js), board 49. Synthetic .docx built here: Aurora MOM-052 R2 (11 Dec 2025,
// tracked changes in the POB item with a comment), MOM-051 for the carried action, and Petrel / Kestrel MOMs with their own headings.
// Attendee names are planted in the NAME column and must never come out.
import { readDocx, momFromDocx, diffItems, STANDARD_ITEMS } from '../src/io/fieldDocx.js';
import { actionRegister, dueFromText } from '../src/analysis/xlg/fieldActions.js';
import { docx } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const NAMES = ['Zed Quorra', 'Yvo Pell', 'Uma Rask'];

const ATT = [['Operator B', 'CSR', 'Company site rep'], ['Operator B', 'HSE-A', 'HSE advisor'], ['Contractor A', 'OCM', 'Offshore construction mgr'], ['Contractor A', 'PE', 'Project engineer'],
  ['Contractor A', 'MS', 'Marine superintendent'], ['Contractor A', 'HSE-S', 'HSE supervisor'], ['Surveyor D', 'SVY', 'Party chief'], ['Diving Contractor C', 'DSUP', 'Dive supervisor']];
const head = (no, rev, date) => ({ table: [['DOC NO.', no, 'REV', rev], ['DATE', date, 'TIME', '09:00 - 09:40'], ['VENUE', 'HLV Aurora, conference room + Teams']] });
const att = { table: [['COMPANY', 'ROLE', 'FUNCTION', 'NAME'], ...ATT.map((a, i) => [...a, NAMES[i % 3]])] };
const aur = (no, rev, date, pob, actions) => docx([
  'MINUTES OF MEETING - DAILY PROGRESS', head('OPB-PFBB-AUR-MOM-' + no, rev, date), 'ATTENDEES', att,
  '1. SAFETY / HSE MATTERS', 'Toolbox talk on dropped objects held 06:30. 1 hazard report raised.',
  '2. WEATHER FORECAST', 'NE 15-20 kn, Hs 1.2-1.5 m for next 24 h.',
  '4. PROGRESS & 24HR LOOKAHEAD', { table: [['ACTIVITY', 'PLAN', 'ACTUAL', 'REMARKS'], ['PB-03 jacket piling', '4 / 4', '3 / 4', 'Pile A3 refusal at 61 m'], ['PB-03 topside lift', '12 Dec', '-', 'Lift plan rev B pending']] },
  '5. QAQC', 'NCR-031 grout bag repair open.', '6. PERMIT TO WORK', '14 permits live.',
  '7. POB / PERSONNEL', pob,
  '8. SUBCON', 'Diving Contractor C on shift.', '9. ANY OTHER BUSINESS', 'Crew change by CSV Meridian on 14 Dec.',
  'ACTION ITEMS', { table: [['NO.', 'ACTION', 'BY', 'DUE', 'STATUS'], ...actions] },
], { comments: { 7: 'As per Operator B comment' } });
const ca = { author: 'Zed Quorra' };
const pobR2 = { p: [{ comment: 7 }, 'POB ', { del: '262', ...ca }, { ins: '261', ...ca }, ' (previous ', { del: '263', ...ca }, { ins: '262', ...ca }, '; in 0, out ', { del: '0', ...ca }, { ins: '1', ...ca }, '); bunks free ', { del: '38', ...ca }, { ins: '39', ...ca }, ' of 300.'] };
const acts052 = [['049-04', 'Repair crane No.2 limit switch', 'MS', '10 Dec', 'Closed'], ['051-02', 'Close NCR-031 grout bag repair', 'QA/QC', '15/12/25', 'Open'],
  ['052-01', 'Submit lift plan rev B, PB-03 topside', 'OCM', 'by Friday', 'Open'], ['052-02', 'Update POB list after crew change', 'MS', 'before crew change', 'Open']];
const D52 = readDocx(aur('052', 'R2', '11 December 2025', pobR2, acts052));
const M = momFromDocx(D52);

// --- XLG-114 header and attendees
ok(M.no === '052' && M.rev === 'R2' && M.date === '2025-12-11' && M.from === '09:00' && M.to === '09:40', `MOM-${M.no} ${M.rev}, ${M.date}, ${M.from} to ${M.to}`);
ok(M.attendees.length === 8 && JSON.stringify(M.parties) === JSON.stringify({ 'Operator B': 2, 'Contractor A': 4, 'Surveyor D': 1, 'Diving Contractor C': 1 }), '8 attendees: Operator B 2, Contractor A 4, Surveyor D 1, Diving Contractor C 1');
ok(NAMES.every(n => !JSON.stringify(M).includes(n)) && M.attendees.every(a => !('name' in a)), 'no attendee name in the extract');

// --- XLG-115 the 9 standard items from variant headings
const pet = momFromDocx(readDocx(docx([head('OPB-PFBB-DSV-MOM-103', 'R0', '09 Feb 2026'), 'HSE', 'No incident.', 'WEATHER', 'Hs 1.1 m.', 'MARINE / DP', 'DP trials done.', 'PROGRESS', 'Spool 3-1 metrology.',
  'QUALITY', 'Nil.', 'PTW', '6 permits.', 'MANPOWER', 'POB 84.', 'SUBCONTRACTORS', 'ROV on shift.', 'AOB', 'Nil.'])));
const kes = momFromDocx(readDocx(docx([head('OPB-PFBB-PL-MOM-067', 'R0', '08 Dec 2025'), '1. SAFETY', 'Nil.', '2. WEATHER', 'NE 14 kn.', '3. ANCHOR HANDLING', 'AHT Tern ran No.6.', '4. LAY PROGRESS', '58 joints.',
  '5. QA / QC', 'UT reject joint 969.', '6. PERMIT TO WORK', '9 permits.', '7. POB', 'POB 236.', '8. SUBCON', 'Nil.', '9. ANY OTHER BUSINESS', 'Nil.'])));
const filled = (m) => STANDARD_ITEMS.map(([k]) => k).filter(k => m.items[k] !== 'missing');
ok(filled(pet).length === 9 && filled(kes).length === 9 && filled(M).length === 8, 'Petrel and Kestrel fill the same 9 items; Aurora MOM-052 fills 8');
ok(M.items.Marine === 'missing' && M.items.Personnel.heading === 'POB / PERSONNEL' && pet.items.Personnel.heading === 'MANPOWER', 'Marine shows missing on MOM-052; headings as each MOM writes them');
ok(M.items.Progress.tables[0].length === 2 && M.items.Progress.tables[0][0].ACTIVITY === 'PB-03 jacket piling' && M.items.Progress.tables[0][1].PLAN === '12 Dec', 'the progress table is read by its header row, 2 rows on PB-03');

// --- XLG-116 actions
const a = (no) => M.actions.find(x => x.no === no);
ok(M.actions.length === 4 && a('052-01').owner === 'OCM' && a('049-04').status === 'Closed', '4 actions with owner and status');
const d1 = dueFromText(a('052-01').due, M.date), d2 = dueFromText(a('052-02').due, M.date);
ok(d1.iso === '2025-12-12' && d1.confirm && d2.ask, '052-01 "by Friday" proposes 12 Dec 2025; 052-02 "before crew change" goes to Review');
const M51 = momFromDocx(readDocx(aur('051', 'R0', '10 December 2025', 'POB 263.', [['049-04', 'Repair crane No.2 limit switch', 'MS', '10 Dec', 'Open'], ['051-02', 'Close NCR-031 grout bag repair', 'QA/QC', '15/12/25', 'Open']])));
const reg = actionRegister([M51, M].map(m => ({ vessel: 'HLV Aurora', mom: 'MOM-' + m.no, date: m.date, actions: m.actions })), { dataDate: '2025-12-11' });
const r0502 = reg.actions.filter(x => x.id === '051-02');
ok(r0502.length === 1 && r0502[0].history.map(h => h.mom).join() === 'MOM-051,MOM-052' && reg.actions.find(x => x.id === '049-04').status === 'Closed', '051-02 stays one action across MOM-051 and 052; 049-04 closed');

// --- XLG-117 revision diff
const ch = M.changes.map(c => `${c.label} ${c.from} to ${c.to}`).join(', ');
ok(ch === 'POB 262 to 261, previous 263 to 262, out 0 to 1, bunks 38 to 39', 'MOM-052 shows ' + ch);
ok(M.changes.every(c => c.reason === 'As per Operator B comment' && !('author' in c) && c.item === 'Personnel'), 'the reason "As per Operator B comment" on the Personnel item; the change author name is never read');
ok(D52.blocks.find(b => b.kind === 'p' && b.before.startsWith('POB 262')).text.startsWith('POB 261'), 'before and after text both kept');
const R0 = momFromDocx(readDocx(aur('052', 'R0', '11 December 2025', 'POB 262 (previous 263; in 0, out 0); bunks free 38 of 300.', acts052)));
const R2plain = momFromDocx(readDocx(aur('052', 'R2', '11 December 2025', 'POB 261 (previous 262; in 0, out 1); bunks free 39 of 300.', acts052)));
const dif = diffItems(R0, R2plain);
ok(dif.length === 1 && dif[0].item === 'Personnel' && dif[0].before.startsWith('POB 262') && dif[0].after.startsWith('POB 261'), 'R0 to R2 compare without tracked changes finds the Personnel item');
let refused = 0; for (const b of [new Uint8Array([1, 2, 3]), new Uint8Array(51 * 1048576)]) { try { readDocx(b); } catch { refused++; } }
ok(refused === 2, 'a file that is not a docx or is too large is refused');

console.log(`\nfield docx: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
