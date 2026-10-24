// XLG-132..135 action register from MOMs and XLG-133 due dates from text (src/analysis/xlg/fieldActions.js), board 54. Synthetic DSV Petrel
// MOM-001..108 (MOM n is held 29 Oct 2025 + n days, so MOM-103 = 09 Feb 2026), data date 14 Feb 2026, plus Kestrel 101 MOMs / 120 actions
// and Aurora 38 / 46 for the fleet (312 actions from 247 MOMs). Petrel: 146 actions = 121 closed + 19 open (4 overdue) + 6 info.
import { dueFromText, actionRegister, carryInto, onGantt, actionMarker } from '../src/analysis/xlg/fieldActions.js';
import { addDays } from '../src/analysis/xlg/fieldUtil.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

// --- XLG-133 due dates from text
const D = (t, mom, o) => dueFromText(t, mom, o);
ok(D('end of Feb', '2026-02-14').iso === '2026-02-28' && D('end of Feb', '2026-02-14').confirm, '"end of Feb" shows 28 Feb to confirm');
ok(D('ASAP', '2026-02-08').ask && D('ASAP', '2026-02-08').iso === null, '"ASAP" asks for a date');
ok(D('next Mon', '2026-02-07').iso === '2026-02-09', '"next Mon" from Sat 07 Feb = 09 Feb');
ok(D('Fri', '2026-02-11').iso === '2026-02-13' && D('by Friday', '2025-12-11').iso === '2025-12-12' && D('by Friday', '2025-12-11').confirm, '"Fri" = the next Friday; "by Friday" from Thu 11 Dec proposes 12 Dec 2025');
ok(D('by 5th', '2026-02-02').iso === '2026-02-05' && D('by 5th', '2026-02-07').iso === '2026-03-05', '"by 5th" = the next 5th');
ok(D('w/e 21 Feb', '2026-02-11').iso === '2026-02-21' && !D('w/e 21 Feb', '2026-02-11').confirm, '"w/e 21 Feb" is the week ending');
ok(D('12/02', '2026-02-09').iso === '2026-02-12' && D('13.02', '2026-02-12').iso === '2026-02-13' && D('17-Feb', '2026-02-12').iso === '2026-02-17' && D('15/12/25', '2025-12-10').iso === '2025-12-15', 'day before month as the book writes dates');
ok(D('before tie-in', '2026-02-10', { linkStart: '2026-02-16' }).iso === '2026-02-16' && !D('before tie-in', '2026-02-10', { linkStart: '2026-02-16' }).confirm, '"before tie-in" = start of the linked activity');
ok(D('before crew change', '2025-12-11').ask, 'an event word with no linked activity asks for a date');
ok(D('each shift', '2026-02-13').ask && D('', '2026-02-13').ask, '"each shift" and blank ask for a date');

// --- the Petrel MOMs
const momDate = (n) => addDays('2025-10-29', n), MOM = (n) => 'MOM-' + String(n).padStart(3, '0');
const moms = Array.from({ length: 108 }, (_, i) => ({ vessel: 'DSV Petrel', mom: MOM(i + 1), date: momDate(i + 1), actions: [] }));
const say = (n, a) => moms[n - 1].actions.push(a);
const ACT = (k) => 'ACT-P-' + String(k).padStart(3, '0');
// the board's rows
say(96, { no: ACT(118), owner: 'Contractor A', text: 'Revised lift plan, PB-05 jacket', due: 'by 5th', status: 'Open' });
say(101, { no: ACT(126), owner: 'Operator B', text: 'Confirm SIMOPS window at PB-05', due: 'next Mon', status: 'Open' }); say(103, { no: ACT(126), status: 'Closed' });
say(102, { no: ACT(129), owner: 'Contractor A', text: 'Mobilise spare ROV umbilical', due: 'ASAP', status: 'Open' });
say(103, { no: ACT(131), owner: 'Contractor A', text: 'Seabed rectification, PB-05 riser', due: '12/02', status: 'Open', link: 'A-173' });
for (const n of [104, 106, 107, 108]) say(n, { no: ACT(131), status: 'Open' });
say(104, { no: ACT(134), owner: 'Contractor A', text: 'Replace R71 gasket per NCR-017', due: 'before tie-in', status: 'Open', link: 'A-175' });
say(104, { no: ACT(137), owner: 'Surveyor D', text: 'Issue metrology memo SM-098', due: '11 Feb', status: 'Open' });
say(105, { no: ACT(139), owner: 'Contractor A', text: 'Bunkering plan with supply boat', due: 'Fri', status: 'Open' }); say(106, { no: ACT(139), status: 'Closed' });
say(105, { no: ACT(140), owner: 'Operator B', text: 'Close PB-04 handover punch list', due: 'w/e 21 Feb', status: 'Open' });
say(105, { no: ACT(141), owner: 'Operator B', text: 'Supply boat now Tue / Fri', status: 'Info' });
say(106, { no: ACT(142), owner: 'Contractor A', text: 'BOSIET for 18 Feb crew change', due: '17-Feb', status: 'Open' });
say(106, { no: ACT(143), owner: 'Operator B', text: 'Issue PTW hot work PB-06', due: '13.02', status: 'Open', link: 'A-178' });
say(107, { no: ACT(144), owner: 'Contractor A', text: 'No diving above Hs 1.8 m', due: 'each shift', status: 'Open', link: 'A-174' });
say(107, { no: ACT(145), owner: 'Contractor A', text: 'Punch: CP anode at PB-04', due: '16 Feb', status: 'Open', link: 'A-171' });
say(108, { no: ACT(146), owner: 'Contractor A', text: 'Demob plan to the Operator', due: 'end of Feb', status: 'Open', link: 'A-205' });
// the rest: 8 more open (6 linked, due after the data date), 5 more info, 119 closed (raised in MOM k, closed in MOM k + 1)
for (let k = 0; k < 8; k++) say(100 + k, { no: ACT(150 + k), owner: 'Contractor A', text: 'Open item ' + k, due: '20/02', status: 'Open', link: k < 5 ? 'A-18' + k : undefined });
for (let k = 0; k < 5; k++) say(90 + k, { no: ACT(160 + k), owner: 'Operator B', text: 'Info item ' + k, status: 'Info' });
for (let k = 0; k < 119; k++) { const n = 1 + (k % 95); say(n, { no: ACT(200 + k), owner: 'Contractor A', text: 'Closed item ' + k, due: '+1', status: 'Open' }); say(n + 1, { no: ACT(200 + k), status: 'Closed' }); }
const activities = { 'A-173': '2026-02-13', 'A-175': '2026-02-16', 'A-178': '2026-02-16', 'A-174': '2026-02-14', 'A-171': '2026-02-18', 'A-205': '2026-02-27', ...Object.fromEntries(Array.from({ length: 6 }, (_, k) => ['A-18' + k, '2026-02-25'])) };
const fleetMoms = [...moms,
  ...Array.from({ length: 101 }, (_, i) => ({ vessel: 'PLB Kestrel', mom: MOM(i + 1), date: addDays('2025-10-02', i + 1), actions: i < 100 ? [{ no: 'K-' + i, text: 'k' + i, status: i < 98 ? 'Closed' : 'Open', due: '30/01' }, ...(i < 20 ? [{ no: 'K2-' + i, text: 'k2 ' + i, status: 'Closed' }] : [])] : [] })),
  ...Array.from({ length: 38 }, (_, i) => ({ vessel: 'HLV Aurora', mom: MOM(i + 1), date: addDays('2025-11-04', i + 1), actions: [{ no: 'A-' + i, text: 'a' + i, status: i < 33 ? 'Closed' : 'Open' }, ...(i < 8 ? [{ no: 'A2-' + i, text: 'a2 ' + i, status: i < 6 ? 'Closed' : 'Info' }] : [])] })),
];

// --- XLG-132 register
const R = actionRegister(fleetMoms, { dataDate: '2026-02-14', activities });
const P = R.vessels.find(v => v.vessel === 'DSV Petrel');
ok(P.actions === 146 && P.moms === 108, `Petrel reads as ${P.actions} actions from ${P.moms} MOMs`);
ok(P.closed === 121 && P.open === 19 && P.overdue === 4 && P.info === 6, `Petrel ${P.closed} closed, ${P.open} open (${P.overdue} overdue), ${P.info} info`);
ok(R.fleet.actions === 312 && R.fleet.moms === 247, `the fleet reads as ${R.fleet.actions} from ${R.fleet.moms}`);
const a131 = R.actions.find(a => a.id === 'ACT-P-131'), a118 = R.actions.find(a => a.id === 'ACT-P-118');
ok(a131.raisedMom === 'MOM-103' && a131.due.iso === '2026-02-12' && a131.late === 2 && a118.late === 9, 'ACT-P-131 raised in MOM-103, due 12 Feb, 2 d late; ACT-P-118 9 d late');
ok(R.actions.find(a => a.id === 'ACT-P-126').closedMom === 'MOM-103', 'closed when a MOM says closed, with the closing MOM');
const txt = actionRegister([{ vessel: 'DSV Petrel', mom: 'MOM-104', date: '2026-02-10', actions: [{ text: 'Seabed rectification at PB-05 riser base', owner: 'Contractor A', status: 'Open' }] },
  { vessel: 'DSV Petrel', mom: 'MOM-106', date: '2026-02-12', actions: [{ text: 'Seabed rectification PB-05 riser base', status: 'Open' }] }]);
ok(txt.actions.length === 1 && txt.actions[0].history.length === 2, 'the same text in a later MOM is matched to the open action, not raised again');

// --- XLG-134 history and carry-over
ok(a131.history.length === 5 && a131.history.map(h => h.mom).join(',') === 'MOM-103,MOM-104,MOM-106,MOM-107,MOM-108', 'ACT-P-131 shows 5 MOMs in date order');
ok(a131.history.map(h => h.status).join(',') === 'Open,Open,Open,Overdue,Overdue', 'its status per MOM turns Overdue after 12 Feb: ' + a131.history.map(h => h.date + ' ' + h.status).join(', '));
const next = carryInto(R.actions, 'DSV Petrel', '2026-02-15');
ok(next.length === 19 && next.slice(0, 4).every(a => a.overdue) && !next[4].overdue, 'MOM-109 opens with 4 overdue');
ok(next.slice(0, 4).map(a => a.id).join(',') === 'ACT-P-118,ACT-P-137,ACT-P-131,ACT-P-143', 'overdue first, oldest due first');

// --- XLG-135 on the Gantt
const G = onGantt(R.actions.filter(a => a.vessel === 'DSV Petrel'), activities, '2026-02-14');
ok(G.length === 11, `${G.length} of 19 open Petrel actions sit on their activities`);
ok(G.find(g => g.action === 'ACT-P-131').red && !G.find(g => g.action === 'ACT-P-145').red && G.find(g => g.action === 'ACT-P-146').red, 'red once the due passes the start (ACT-P-146 due 28 Feb after A-205 starts 27 Feb), or overdue');

// --- XLG-135 the marker on the Gantt row: open MOM actions kept on the project (ext F126 extracts), by linked activity
{
  const ext = { F126: { extracts: [{ vessel: 'DSV Test', name: 'm1', mom: { no: '0001', date: '2026-03-02', actions: [
    { no: 1, text: 'Fit spool on deck', owner: 'OCM', due: '05/03/2026', status: 'Open', link: 'A1' },
    { no: 2, text: 'Survey the pipeline route', owner: 'OCM', due: '12/03/2026', status: 'Open', link: 'A1' },
    { no: 3, text: 'Close the hot work permit', owner: 'OCM', due: '04/03/2026', status: 'Closed', link: 'A2' },
    { no: 4, text: 'Order ring gaskets', owner: 'OCM', due: '06/03/2026', status: 'Open', link: 'A3' },
    { no: 5, text: 'Agree standby hours', owner: 'OCM', due: '06/03/2026', status: 'Open' }] } }] } };
  const mk = actionMarker(ext, '2026-03-02'), late = actionMarker(ext, '2026-03-07');
  const a1 = mk('A1', '2026-03-10');
  ok(a1 && a1.n === 2 && a1.red && a1.ids.length === 2, 'A1 holds 2 open actions; red because one is due 12 Mar after the 10 Mar start');
  const a3 = mk('A3', '2026-03-10');
  ok(a3 && a3.n === 1 && !a3.red && !a1.ids.includes(a3.ids[0]), 'A3: 1 open action due 6 Mar before its 10 Mar start, not red');
  ok(late('A3', '2026-03-10').red, 'A3 turns red once the data date (7 Mar) passes its due (6 Mar)');
  ok(mk('A2', '2026-03-10') === null && mk('A9', '2026-03-10') === null && mk('A1', null) === null, 'no marker for a closed action, an unlinked activity or an unplaced row');
  ok(actionMarker({}, '2026-03-02')('A1', '2026-03-10') === null && actionMarker(undefined, '2026-03-02')('A1', '2026-03-10') === null, 'no field data, no marker');
}
console.log(`\nfield actions: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
