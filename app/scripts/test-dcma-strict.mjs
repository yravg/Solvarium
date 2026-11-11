// Audit v2 W4 (AUD2-C1..C10): the strict DCMA 14 profile that the Validation tab, F85 Health checks and the Dashboard score.
// T-C: Riverside Depot (construction demo) -> #3 lags FAIL, 14 DCMA checks listed in DCMA order, #11/#13/#14 N/A "no baseline",
// every counted check shows `n / N (%)`, N/A never counts toward the score, extras in their own group and unscored.
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { runHealth, dcmaHealthScore, dcmaCounts, scoreTone } from '../src/agent/dcma.js';
import { DEFAULT_SCHEME, PRESETS, presetScheme, runScheme, editableScheme } from '../src/analysis/quality/metrics.js';
import { scheduleOf, criticalPathTest } from '../src/analysis/quality/schedule.js';
import { preExportDcma } from '../src/analysis/quality/preExport.js';
import { runSpiderLevel, rscCriticalPathTest } from '../src/analysis/parity/spiderLevel.js';
import { spiderToProject } from '../src/io/spider.js';
import { build, act, link } from './spider-synth.mjs';
import { loadKit } from './agent-harness.mjs';

let fail = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? ' · ' + info : '')); if (!ok) fail++; };

const p = E.buildConstruction(), cpm = E.solveCPM(p);
const f = runHealth(p, cpm);
const dcma = f.filter(x => x.group === 'dcma'), extras = f.filter(x => x.group === 'extras');

// C1 / C3: exactly the 14 checks, in DCMA order
check('C1 14 DCMA checks, numbered 1..14', dcma.length === 14 && dcma.every((x, i) => x.no === i + 1), dcma.map(x => x.no + ' ' + x.title).join(' | '));
check('C1 default set is the strict DCMA 14 preset', DEFAULT_SCHEME.preset === 'DCMA14' && PRESETS.DCMA14.readOnly === true);
// C2: lags 3 of the links = 7.3 % > 5 % -> FAIL (links, not activities: DCMA #3 / Fuse "3. Lags" divide by relationships)
const lags = dcma.find(x => x.no === 3);
check('C2 #3 lags FAIL on Riverside', lags.status === 'fail' && /^3 \/ \d+ \(/.test(lags.text), lags.text);
check('C2 #3 lag limit is 5 %', lags.threshold === 0.05);
const strict = (code) => presetScheme('DCMA14').metrics.find(m => m.code === code);
check('C2 #6 high float > 44 wd and #8 high duration > 44 wd', /tf_wd > 44/.test(strict('FL1').filter) && /rem > 44/.test(strict('DU1').filter));
// C4: #4 counts links
const fs = dcma.find(x => x.no === 4), links = scheduleOf(p, cpm).links.length;
check('C4 #4 FS share counted over links', new RegExp('^\\d+ / ' + links + ' \\(').test(fs.text), fs.text + ' · links ' + links);
// C6: n / N (%) with incomplete activities (links for #2-#4) as denominator
const counted = dcma.filter(x => x.no <= 11 && x.status !== 'n/c');
check('C6 every counted check shows n / N (%)', counted.length >= 9 && counted.every(x => /^\d+ \/ \d+ \(\d+(\.\d)?%\)$/.test(x.text)), counted.map(x => x.no + ':' + x.text).join(' '));
const prog = { ...p, activities: p.activities.map((a, i) => (i < 3 ? { ...a, status: 'Complete' } : a)) };
const g = runHealth(prog, E.solveCPM(prog)).find(x => x.no === 1);
check('C6 denominator = incomplete activities', g.text.endsWith(' / ' + (p.activities.length - 3) + ' (0.0%)'), g.text);
// C8: baseline checks N/A with the reason, never scored
for (const no of [11, 13, 14]) {
  const r = dcma.find(x => x.no === no);
  check(`C8 #${no} N/A no baseline`, r.status === 'n/c' && /^N\/A — no baseline/.test(r.message), r.message);
}
const noNa = runHealth(p, cpm, { ...DEFAULT_SCHEME, metrics: DEFAULT_SCHEME.metrics.filter(m => !['PR1', 'CP2', 'PR2'].includes(m.code)) });
check('C8 N/A checks do not move the score', dcmaHealthScore(f) === dcmaHealthScore(noNa), dcmaHealthScore(f) + ' vs ' + dcmaHealthScore(noNa));
// C5: CP test in one unit (working days of the delayed activity's calendar), never "+-"
const cpt = dcma.find(x => x.no === 12);
check('C5 #12 passes on Riverside, delay and finish in wd', cpt.status === 'pass' && /delay 10 wd/.test(cpt.message) && /finish \+10 wd/.test(cpt.message) && !/\+-/.test(cpt.message), cpt.message);
const vt12 = runHealth(p, cpm, presetScheme('VALIDATION')).find(x => x.code === 'VT12');
check('C5 Validation VT12 reads like CP1: delay, finish and activity shift in wd', vt12.text === cpt.text && /^delay 10 wd at \S+ → finish \+10 wd \(activity \+10 wd\)$/.test(vt12.text) && vt12.status === 'pass', vt12.text + ' | ' + cpt.text);
const x = E.buildDragFig1();
x.activities.push({ id: 'X', name: 'X', dur: 2, preds: [], req: {}, cstr: { type: 'FNLT', day: 1 } });
const xc = runHealth(x, E.solveCPM(x)).find(r => r.no === 12);
check('C5 #12 fails when the finish does not move as much', xc.status === 'fail' && !/\+-/.test(xc.message), xc.message);
// a 7-day activity calendar on the critical path: the old test compared the delay (on the activity calendar) with the finish move on the project calendar
// every activity on the 7-day calendar, the project calendar stays 5-day: a 10 wd delay moves the finish 10 days of the 7-day calendar, ~8 of the 5-day one
const c7 = { ...p, activities: p.activities.map(a => ({ ...a, cal: 'all7' })) };
const t7 = criticalPathTest(scheduleOf(c7, E.solveCPM(c7)));
check('C5 CP test measures delay and finish on the delayed activity calendar', t7 && t7.unitCal === 'all7' && t7.finishShift === 10 && t7.pass, JSON.stringify(t7));
// C10: extras grouped, not DCMA, unscored
check('C10 four Solvarium extras', extras.length === 4 && extras.every(e => e.weight === 0), extras.map(e => e.title).join(', '));
const run = runScheme(DEFAULT_SCHEME, scheduleOf(p, cpm));
check('C10 composite counts DCMA checks only', run.rows.filter(r => r.weight > 0).every(r => r.def.group !== 'extras'));
// decision #6: completed activities out of the extras
const z = { ...p, activities: [...p.activities, { id: 'Z0', name: 'done ms', dur: 0, preds: [{ id: p.activities[0].id, type: 'FS', lag: 0 }], req: { [p.resources[0].id]: 1 }, status: 'Complete' }] };
check('decision 6 completed zero-duration not flagged', !runHealth(z, E.solveCPM(z)).find(e => e.code === 'EX1').ids.includes('Z0'));
// C7: read-only presets; an edit makes a custom copy
const ed = editableScheme(presetScheme('DCMA14'));
check('C7 editing DCMA 14 makes a custom copy', ed.preset === null && ed.from === 'DCMA14' && PRESETS.GAO.readOnly === true && editableScheme(ed) === ed);
// C9: Spider / RCS profile - volume-based SS/FF lag links are informational for #3/#4
const sp = E.buildConstruction();
const vol = sp.activities.find(a => (a.preds || []).some(q => q.lag > 0));
vol.preds = vol.preds.map(q => (q.lag > 0 ? { ...q, type: 'SS', spider: { lagType: 'Volume', lagUnit: '% of volume', lag: 30 } } : q));
const plain = runHealth(sp, E.solveCPM(sp)).find(r => r.no === 3), spf = runHealth(sp, E.solveCPM(sp), undefined, { profile: 'spider' });
const sl = spf.find(r => r.no === 3), s4 = spf.find(r => r.no === 4);
check('C9 volume SS/FF lags leave #3 under the Spider profile', sl.metric < plain.metric && /Spider \/ RCS/.test(sl.message), plain.text + ' -> ' + sl.text + ' · ' + sl.message);
check('C9 volume SS links leave #4 under the Spider profile', /informational/.test(s4.message), s4.message);
check('C9 resource-critical CP test named without a Spider RSC run', /resource-critical test: no Spider RSC run/.test(spf.find(r => r.no === 12).message), spf.find(r => r.no === 12).message);
// C9 resource-critical CP test on a Spider RSC run. Hand-computed (the project of test-agent-spider.mjs): S -> A 16 h (R1) -> C 8 h -> E 8 h,
// S -> B 8 h (R1) -> D 8 h -> E, F 8 h (R2); R1 capacity 1, Mon-Fri 8 h from Mon 1 Jan 2024. RSC: B Mon, A Tue-Wed, C Thu, E Fri.
// Resource-critical, not started, earliest: B. B + 10 wd = 88 h: re-levelled, A (16 h) now goes first Mon-Tue, B Wed 3 -> Wed 17 Jan,
// D Thu 18, E Fri 19 Jan: the finish moves 10 wd (= the delay: pass), B itself 12 wd.
{
  const res = (code, n) => ({ Code: code, Name: 'Res ' + code, Number: String(n), Calen: 'CAL' }), asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
  const spj = build({ acts: [act('S', 0), act('A', 16), act('B', 8), act('C', 8), act('D', 8), act('E', 8), act('F', 8)],
    links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
    over: { resources: [res('R1', 1), res('R2', 2)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('F', 'R2')] } });
  const sp = spiderToProject(spj).project, run = runSpiderLevel(sp, {}), t = rscCriticalPathTest(run);
  check('C9 RSC CP test: B delayed 10 wd, finish +10 wd, B +12 wd (re-levelled), pass', t && t.id === 'B' && t.finishShift === 10 && t.actShift === 12 && t.pass, JSON.stringify(t));
  check('C9 RSC CP test: no run, no test', rscCriticalPathTest(null) === null);
  const f12 = runHealth(sp, E.solveCPM(sp), undefined, { profile: 'spider', rcpt: t }).find(f => f.no === 12);
  // in the app the profile applies by itself (state/spider.js healthOpts): no RSC plan = named, after Level › Spider RSC = the RSC test
  const { makeApp } = await loadKit(), app = makeApp(sp, { custom: true });
  const n12 = () => app.runDcmaChecks().findings.find(f => f.no === 12);
  check('C9 app on the Spider profile: #12 says no Spider RSC run', app.calcProfile() === 'spider' && /no Spider RSC run/.test(n12().message), n12().message);
  app.spiderLevelRun({}, { silent: true });
  check('C9 app after Level › Spider RSC: #12 is the resource-critical test', /^resource-critical \(Spider RSC\) · delay 10 wd at B/.test(n12().text), n12().text);
  check('C9 the RSC test is levelled once per run, not per check run', app.healthOpts().rcpt === app.healthOpts().rcpt && app.healthOpts().rcpt.id === 'B');
  const f85 = readFileSync(new URL('../src/workspace/windows/F85Window.jsx', import.meta.url), 'utf8');
  check('C9 the F85 checks window reads the CPM of the Validation tab (cpmForView) and its profile', /const cpm = api\.cpm\(\)/.test(f85) && /cpm: \(\) => \(app\.cpmForView \?/.test(readFileSync(new URL('../src/workspace/api.js', import.meta.url), 'utf8')) && /runHealth\(project, cpm, scheme, app\.healthOpts\(\)\)/.test(f85));
  const t2 = rscCriticalPathTest({ ...run, res: { ...run.res, finish: run.res.start } });
  check('C9 the RSC test reuses the run\'s own levelling as its base (one re-levelling, not two)', t2.finishShift !== t.finishShift, JSON.stringify(t2));
  check('C9 #12 answered by the resource-critical test under the Spider profile',f12.status === 'pass' && /^resource-critical \(Spider RSC\) · delay 10 wd at B → finish \+10 wd \(activity \+12 wd\)/.test(f12.text), f12.text);
}
// pre-export: checks that will be N/A in the written file, never presented as pass
const pe = preExportDcma(p, cpm);
check('pre-export lists #11/#13/#14 N/A for missing baseline', [11, 13, 14].every(n => pe.na.some(r => r.no === n && /baseline/.test(r.why))) && pe.na.every(r => r.status === 'n/c'), JSON.stringify(pe.na));
check('pre-export never lists an N/A check as scored', !pe.scored.some(r => pe.na.some(n => n.no === r.no)));

// C10 (round 3): #10 is DCMA's informational Resources check (INFO by PAM); it was titled "Unassigned work", the name of the scored extra EX4
{
  const r10 = dcma.find(x => x.no === 10), ex4 = extras.find(x => x.code === 'EX4');
  check('C10 #10 Resources is INFO and named apart from the EX4 extra', r10.status === 'info' && /^Resources/.test(r10.title) && ex4.status !== 'info' && ex4.title !== r10.title, r10.title + ' ' + r10.status + ' | ' + ex4.title + ' ' + ex4.status);
}

// C11: a saved project.assurance.scheme that lists the extras without their definitions (no custom[]) still scores them, never INFO
{
  const sc = presetScheme('DCMA14'), { custom, ...bare } = sc;
  const ex = q => runHealth(q, cpm).filter(x => x.group === 'extras').map(x => x.code + ':' + x.status).join(' ');
  const saved = { ...p, assurance: { scheme: bare } };
  check('C11 saved scheme without custom[]: extras read as the preset, EX4 not INFO', ex(saved) === ex(p) && !/info/.test(ex(saved)), ex(saved) + ' vs ' + ex(p));
}

// T-UI-AUDIT F10: the Validation line "18 checks = 12 pass · 1 warn · 1 fail · 3 N/A" summed to 17; #10 Resources is 'info' and sat in no bucket
{
  const c = dcmaCounts(f);
  check('F10 every check lands in one bucket (Riverside: 12 pass, 1 warn, 1 fail, 3 N/A, 1 info = 18)', c.pass + c.warn + c.fail + c.na + c.info === f.length && JSON.stringify(c) === '{"pass":12,"warn":1,"fail":1,"na":3,"info":1}', JSON.stringify(c) + ' of ' + f.length);
  check('F10 marks count the same as statuses (N/A, INFO, unknown -> not scored)', JSON.stringify(dcmaCounts([{ mark: 'PASS' }, { mark: 'N/A' }, { mark: 'INFO' }, { status: 'n/c' }, { status: 'odd' }])) === '{"pass":1,"warn":0,"fail":0,"na":3,"info":1}');
  check('F10 one tone rule for the score tile and the summary pill: >= 80 ok, >= 50 warn, else bad', scoreTone(90) === 'ok' && scoreTone(80) === 'ok' && scoreTone(79.9) === 'warn' && scoreTone(50) === 'warn' && scoreTone(49) === 'bad' && scoreTone(null) === null);
}

console.log(fail ? `\n${fail} FAILED` : '\nall dcma-strict checks passed');
process.exit(fail ? 1 : 0);
