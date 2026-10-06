// Gate: Spider minute CPM on a Duration-type network must reproduce itself from inputs alone.
// Run A keeps Spider's calculated result fields (including an obsCont AsapStart that is not CurTime).
// Run B is the same file with those results removed and CurTime kept.
// Early start and finish must match to the minute. B's data date must be CurTime.
// A difference is a failure of this gate. Do not loosen it.
//
// Usage: node scripts/test-spider-noleak.mjs
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { parseSpiderDate } from '../src/io/spider.js';
import { act, build, link, sd } from './spider-synth.mjs';

const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const minute = (ms) => (ms == null ? null : Math.floor(ms / 60000));

const CURTIME = '1704096000'; // 2024-01-01 08:00 UTC, Monday
const DECOY = sd(2024, 2, 5, 8); // Monday 08:00, not CurTime

const full = build({
  start: DECOY,
  acts: [
    act('A', 16, {
      Name: 'Excavate', DurPlanD: '2',
      AsapStart: sd(2024, 6, 3, 8), AsapFin: sd(2024, 6, 4, 17),
      Start: sd(2024, 6, 3, 9), Fin: sd(2024, 6, 4, 16),
      AlapStart: sd(2024, 6, 10, 8), AlapFin: sd(2024, 6, 11, 17),
      Reserv: '40', f_DelayReason: 'decoy delay',
    }),
    act('B', 8, {
      Name: 'Pour', DurPlanD: '1',
      AsapStart: sd(2024, 6, 5, 8), AsapFin: sd(2024, 6, 5, 17),
      Start: sd(2024, 6, 5, 8), Fin: sd(2024, 6, 5, 17),
      AlapStart: sd(2024, 6, 12, 8), AlapFin: sd(2024, 6, 12, 17),
      Reserv: '16',
    }),
  ],
  links: [
    link('A', 'B', 'FS'),
    { ...link('B', 'A', 'FS'), f_UseInSched: 'No', f_ResourLink: 'Yes' },
  ],
});
full.project.CurTime = CURTIME;
full.obsCont[0].Name = 'Project summary';
full.obsCont[0].AsapFin = sd(2024, 2, 6, 17);
full.obsCont[0].Start = sd(2024, 2, 5, 8);
full.obsCont[0].Fin = sd(2024, 2, 6, 17);
full.obsCont[0].AlapStart = sd(2024, 2, 5, 8);
full.obsCont[0].AlapFin = sd(2024, 2, 6, 17);
full.obsCont[0].Reserv = '0';

const RESULT_KEY = (k) => k === 'Start' || k === 'Fin' || k === 'f_DelayReason' || /^(Asap|Alap|Reserv)/.test(k);

function stripResults(spj) {
  const copy = JSON.parse(JSON.stringify(spj));
  for (const row of [...(copy.activities || []), ...(copy.obsCont || [])]) {
    for (const k of Object.keys(row)) if (RESULT_KEY(k)) delete row[k];
  }
  copy.links = (copy.links || []).filter(l => String(l.f_ResourLink) !== 'Yes');
  return copy;
}

function solve(spj) {
  const net = NW.networkFromSpider(spj);
  const res = solveTimeCpm(net);
  return { net, res };
}

const bare = stripResults(full);
const A = solve(full);
const B = solve(bare);

let fails = 0;
const bad = (m) => { console.log('  ✗ ' + m); fails++; };
const good = (m) => { console.log('  ✓ ' + m); };

console.log('spider noleak: Duration network, result fields stripped');

const curMs = Number(full.project.CurTime) * 1000;
const decoyMs = parseSpiderDate(DECOY).getTime();
if (curMs === decoyMs) bad('setup: CurTime and obsCont AsapStart are the same instant');
else good('setup: obsCont AsapStart disagrees with CurTime');

if (bare.project.CurTime !== full.project.CurTime) bad('strip dropped CurTime');
else good('strip kept CurTime');
const leaked = [];
for (const row of [...(bare.activities || []), ...(bare.obsCont || [])]) {
  for (const k of Object.keys(row)) if (RESULT_KEY(k)) leaked.push((row.Code || row.Name || 'obs') + '.' + k);
}
if ((bare.links || []).some(l => String(l.f_ResourLink) === 'Yes')) leaked.push('link.f_ResourLink');
if (!(bare.days || []).some(d => d.Start && d.Fin)) leaked.push('calendar day Start/Fin missing');
if (leaked.length) bad('strip left result fields or broke the calendar: ' + leaked.join(', '));
else good('strip removed Asap*/Alap*/Start/Fin/Reserv*/f_DelayReason and f_ResourLink links');

const nAct = A.net.tasks.length, nLink = A.net.links.length;
if (nAct === 0) bad('activity count is 0');
else good(`activity count ${nAct}`);
if (nLink === 0) bad('link count is 0');
else good(`link count ${nLink}`);
if (B.net.tasks.length === 0) bad('stripped network activity count is 0');
if (B.net.links.length === 0) bad('stripped network link count is 0');

if (A.net.options.profile !== 'spider' || B.net.options.profile !== 'spider') bad('profile is not spider');
else good('profile spider');

if (B.net.dataDate !== curMs) bad(`data date of B is ${iso(B.net.dataDate)}, want CurTime ${iso(curMs)}`);
else good(`data date of B is CurTime ${iso(curMs)}`);
if (B.net.dataDate === decoyMs) bad(`data date of B is the decoy obs AsapStart ${iso(decoyMs)}`);
else good('data date of B is not the decoy obs AsapStart');

if (!A.res.ok) bad('full JSON did not solve: ' + (A.res.error || 'not ok'));
if (!B.res.ok) bad('stripped JSON did not solve: ' + (B.res.error || 'not ok'));

const moved = [];
if (A.res.ok && B.res.ok) {
  const byB = new Map(B.net.tasks.map((t, i) => [t.code, i]));
  for (let i = 0; i < A.net.tasks.length; i++) {
    const code = A.net.tasks[i].code;
    const j = byB.get(code);
    if (j == null) { moved.push(`${code} missing on stripped network`); continue; }
    for (const field of ['ES', 'EF']) {
      const a = A.res[field][i], b = B.res[field][j];
      if (minute(a) !== minute(b)) moved.push(`${code} ${field}: ${iso(a)} -> ${iso(b)}`);
    }
  }
  for (const t of B.net.tasks) {
    if (!A.net.tasks.some(x => x.code === t.code)) moved.push(`${t.code} missing on full network`);
  }
}

if (moved.length) {
  bad('early start/finish moved after result fields were removed:');
  for (const line of moved) console.log('    ' + line);
  console.log(`    dataDate A ${iso(A.net.dataDate)}  B ${iso(B.net.dataDate)}  CurTime ${iso(curMs)}  decoy obs AsapStart ${iso(decoyMs)}`);
} else if (A.res.ok && B.res.ok) good('early start and finish match to the minute');

console.log(fails ? `\n✗ spider-noleak FAILED (${fails})` : '\n✓ spider-noleak passed');
process.exit(fails ? 1 : 0);
