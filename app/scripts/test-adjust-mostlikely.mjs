// F19 "Adjust durations" / "Cancel adjustment" (SCH-012) and "Select most likely schedule" (MC-002): the options drive the calculation.
// Synthetic Spider JSON (scripts/spider-synth.mjs: 2024-01-01 is a Monday, CAL = Mon-Fri 08-12 + 13-17, 8 h a day); every moment below is
// hand-computed in the comment next to it. Option off = the code path of before (byte-identical). The rules: the Spider PRD 6.7 sentence ("may
// start earlier and last longer, at reduced workload, if that shortens the project") and the stretch rule settled on the Duration Adjustment export
// (spiderDrag.js rule 4, test-spider-golden).
// Scope: Adjust reaches the Spider minute CPM view (dates, floats, DRAG). It is NOT applied in resource levelling (RSC / Level): no source gives that
// rule (HANDOFF 'Duration Adjustment': one sample, 64 h in the CPM, 24 h levelled, rule underivable); a check below pins it.
// Optional real-export gate (key spider-adjust-cpm: Duration Adjustment_CPM.json, AIRL_SPIDER_DIR + AIRL_SPIDER_MAP) SKIPs without it. That file already
// stores the ADJUSTED result (DurPlan 64 h), so its dates cannot tell Adjust on from off; its exported DRAG (8, -, 8) can.
//
// Usage: npm run test:adjust-mostlikely
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import * as SW from '../src/workspace/logic/switches.js';
import { existsSync, readFileSync } from 'node:fs';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { reviewModel } from '../src/workspace/logic/floatReview.js';
import { spiderFixture } from './fixtures.mjs';
import { normalizeCalcOptions, applyCalcRecord, CALC_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { build, act, link, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const spider = (spj) => SP.spiderToProject(spj).project;
const withF19 = (p, rec) => ({ ...p, ext: { ...(p.ext || {}), F19: normalizeCalcOptions(rec) } });
const dates = (p, code) => { const a = spiderAnalysis(p); return a.ok ? iso(a.byCode.get(code).ES) + ' -> ' + iso(a.byCode.get(code).EF) : a.error; };
const fin = (p) => iso(spiderAnalysis(p).finish);

// ---------------------------------------------------------------- Adjust durations
// P 16 h (Mon 1 - Tue 2 Jan, ends 17:00) and Q 40 h (ends Fri 5 Jan 17:00) start together. X is adjustable (f_Adjusted), FS after P and FF with Q;
// its workload is 8 h at 100 % load (the shortest it can last), so the window between its start bound (Tue 17:00 = worked hour 16) and its
// finish bound (Fri 17:00 = worked hour 40) is 24 h.
const adjFile = (xH, qH = 40, workload = true) => build({
  acts: [act('P', 16), act('Q', qH), act('X', xH, { f_Adjusted: 'Yes' })], links: [link('P', 'X', 'FS'), link('Q', 'X', 'FF')],
  over: { assigns: !workload ? [] : [{ OperCode: 'X', ResCode: 'R2', Number: '1', Load: '100', LoadMin: '100', WorkLoadPlan: '8', DurPlan: String(xH) }] },
});
t('Adjust durations: a short adjustable activity starts earlier and lasts longer (8 h -> 24 h)', () => {
  const p = spider(adjFile(8));
  eq(dates(p, 'X'), '2024-01-05 08:00 -> 2024-01-05 17:00', 'off: 8 h, the FF bound with Q holds it to Fri 08:00 - 17:00');
  eq(dates(withF19(p, {}), 'X'), dates(p, 'X'), 'default F19 record: the same dates');
  eq(dates(withF19(p, { adjustDurations: true }), 'X'), '2024-01-03 08:00 -> 2024-01-05 17:00', 'on: starts Wed 3 Jan 08:00 (right after P), lasts 24 h, finishes with Q');
  eq(fin(withF19(p, { adjustDurations: true })), fin(p), 'the project finish does not move (Fri 5 Jan 17:00)');
});
t('Adjust durations: a long adjustable activity shrinks to the window (40 h -> 24 h), the project finishes earlier', () => {
  const p = spider(adjFile(40));
  eq(dates(p, 'X') + ' | ' + fin(p), '2024-01-03 08:00 -> 2024-01-09 17:00 | 2024-01-09 17:00', 'off: 40 h from Wed 3 Jan 08:00 ends Tue 9 Jan 17:00 and holds the project');
  const on = withF19(p, { adjustDurations: true });
  eq(dates(on, 'X') + ' | ' + fin(on), '2024-01-03 08:00 -> 2024-01-05 17:00 | 2024-01-05 17:00', 'on: 24 h, ends with Q; the project ends Fri 5 Jan 17:00');
});
t('Adjust durations: never shorter than the workload at the highest load (floor 8 h)', () => {
  const p = spider(adjFile(20, 16)); // Q 16 h ends Tue 17:00: the window is 0
  eq(dates(p, 'X'), '2024-01-03 08:00 -> 2024-01-05 12:00', 'off: 20 h from Wed 3 Jan 08:00 ends Fri 5 Jan 12:00');
  eq(dates(withF19(p, { adjustDurations: true }), 'X'), '2024-01-03 08:00 -> 2024-01-03 17:00', 'on: window 0, floor 8 h: Wed 3 Jan 08:00 - 17:00');
});
t('Adjust durations: no workload (no assignment) = no known shortest duration, never below the stored one (ASSUMED)', () => {
  const p = spider(adjFile(20, 16, false)); // window 0 (Q ends Tue 17:00)
  eq(dates(withF19(p, { adjustDurations: true }), 'X'), '2024-01-03 08:00 -> 2024-01-05 12:00', 'window 0: stays 20 h, Wed 3 Jan 08:00 - Fri 5 Jan 12:00 (does not collapse to 0 h)');
  const q = spider(adjFile(40, 40, false)); // window 24 h, stored 40 h
  eq(dates(withF19(q, { adjustDurations: true }), 'X'), dates(q, 'X'), 'window 24 h below the stored 40 h: not shrunk without a workload');
  const g = spider(adjFile(8, 40, false)); // window 24 h, stored 8 h
  eq(dates(withF19(g, { adjustDurations: true }), 'X'), '2024-01-03 08:00 -> 2024-01-05 17:00', 'window 24 h above the stored 8 h: still stretched to the window');
});
t('Cancel adjustment: the activity goes back to its own duration, whatever "Adjust durations" says', () => {
  const p = spider(adjFile(40));
  const both = withF19(p, { adjustDurations: true, cancelAdjust: true });
  eq(dates(both, 'X') + ' | ' + fin(both), dates(p, 'X') + ' | ' + fin(p), 'adjust + cancel = the 40 h of the file');
  eq(dates(withF19(p, { cancelAdjust: true }), 'X'), dates(p, 'X'), 'cancel alone changes nothing');
  eq(dates(withF19(p, { adjustDurations: true }), 'X'), '2024-01-03 08:00 -> 2024-01-05 17:00', 'and adjusting again re-applies it (nothing was written into the file)');
});
t('Adjust durations off: byte-identical Spider analysis', () => {
  const p = spider(adjFile(40)), a = spiderAnalysis(p), b = spiderAnalysis(withF19(p, {}));
  eq(JSON.stringify(b.rows), JSON.stringify(a.rows), 'rows identical with a default F19 record');
  eq(JSON.stringify(spiderAnalysis(withF19(p, { cancelAdjust: true })).rows), JSON.stringify(a.rows), 'rows identical with cancel only');
});

// The DRAG column and the float review follow the Adjust option, like the schedule on the same screen (state/spider.js, floatReview.js, reserveView.js).
// Hand-computed on adjFile(40) (P 16 h, Q 40 h, X 40 h adjustable, floor 8 h): Adjust off, finish Tue 9 Jan 17:00; removing P lets X start Mon 1 Jan and end with
// Q (Fri 5 Jan 17:00): 16 h; removing Q frees the FF bound but X still ends Jan 9: 0; removing X leaves Q: 16 h. Adjust on, finish Fri 5 Jan 17:00: removing P
// changes nothing (window already starts at the data date's work: 0); removing Q leaves X its 8 h floor (Wed 3 Jan 17:00): 16 h; removing X: 0.
t('DRAG follows the Adjust option: its base finish is the finish the screen shows', () => {
  const p = spider(adjFile(40)), want = { off: [16, 0, 16], on: [0, 16, 0] };
  for (const [k, rec] of [['off', {}], ['on', { adjustDurations: true }]]) {
    const q = withF19(p, rec), a = spiderAnalysis(q), d = computeSpiderDrag(a.net, { adjust: !!a.net.options.adjust });
    eq(iso(d.base.finish), iso(a.finish), `${k}: drag base finish = schedule finish (${iso(a.finish)})`);
    eq(reviewModel(q, '2024-01-01').rows.map(r => r.dragH).join(), want[k].join(), `${k}: review drag hours P, Q, X = ${want[k]}`);
  }
});
t('Adjust is a CPM option: resource levelling (Level / RSC) does not apply it (no source for that rule)', () => {
  const p = spider(adjFile(40)), off = runSpiderLevel(p, {}), on = runSpiderLevel(withF19(p, { adjustDurations: true }), {});
  eq(iso(on.finish) + ' ' + iso(on.cpmFinish), iso(off.finish) + ' ' + iso(off.cpmFinish), 'levelled finish and logic bound are the plan of the file whether Adjust is on or off');
  ok(iso(spiderAnalysis(withF19(p, { adjustDurations: true })).finish) !== iso(on.cpmFinish), 'the CPM view with Adjust on is shorter than the level run (the documented scope)');
});

// ---------------------------------------------------------------- Select most likely schedule
// A 8 h, trigger T (risk event, p %), R 24 h rework after T, B 8 h after A and R. Not occurring: B Tue 2 Jan 08:00 - 17:00; occurring: R Tue 2 - Thu 4 Jan,
// B Fri 5 Jan 17:00. Day grid: 2 working days without R, 5 with it.
const trgFile = (prob) => build({ acts: [act('A', 8), act('T', 0, { DPH: 'Trigger', f_TriggerProb: String(prob) }), act('R', 24), act('B', 8)], links: [link('A', 'T'), link('T', 'R'), link('A', 'B'), link('R', 'B')] });
const dayFin = (p) => E.solveCPM(p).makespan;
const on = (p, rec = {}) => applyCalcRecord(p, normalizeCalcOptions({ mostLikely: true, ...rec }));
const OFF = '2024-01-02 17:00', ON = '2024-01-05 17:00';
const bEF = (p) => iso(spiderAnalysis(p).byCode.get('B').EF);
t('Select most likely schedule: a 60 % trigger occurs, a 40 % one does not (Spider minute CPM and day grid)', () => {
  const p60 = spider(trgFile(60)), p40 = spider(trgFile(40));
  eq(bEF(p60) + ' ' + dayFin(p60), OFF + ' 2', 'off, 60 %: the trigger does not occur (deterministic schedule)');
  const m60 = on(p60);
  eq(bEF(m60) + ' ' + dayFin(m60), ON + ' 5', 'on, 60 %: R runs, B Fri 5 Jan 17:00; day grid 5 working days');
  const m40 = on(p40);
  eq(bEF(m40) + ' ' + dayFin(m40), OFF + ' 2', 'on, 40 %: below 50 %, the trigger does not occur');
  eq(bEF(on(spider(trgFile(50)))), OFF, 'on, exactly 50 %: not above 50 %, does not occur');
  eq(bEF(on(spider(trgFile(100)), {})), ON, '100 % always occurs');
  eq(bEF(spider(trgFile(100))), ON, '100 % occurs with the option off too');
});
t('Select most likely schedule: probability threshold from the F61 record', () => {
  const p40 = spider(trgFile(40)), th = (v) => SW.setMostLikely(p40, { on: false, rule: 'threshold', threshold: v }).project;
  eq(bEF(on(th(40))), ON, 'threshold 40 %, trigger 40 %: occurs (at least the threshold)');
  eq(bEF(on(th(41))), OFF, 'threshold 41 %: does not occur');
  eq(bEF(th(40)), OFF, 'the rule is kept but the option is off: does not occur');
  eq(dayFin(on(th(40))), 5, 'day grid follows the same decision');
});
t('Select most likely schedule: off again restores the branch; the F19 record and the F61 record agree', () => {
  const p60 = spider(trgFile(60)), m = on(p60), back = applyCalcRecord(m, normalizeCalcOptions({ mostLikely: false }));
  eq(bEF(back) + ' ' + dayFin(back), OFF + ' 2', 'option off: R is cancelled again, dates as before');
  const shape = (q) => q.activities.map(a => `${a.id}:${a.dur}:${!!a.cancelled}:${a.preds.map(x => x.id)}`).join(' ');
  eq(shape(back), shape(p60), 'day-grid activities (duration, cancelled, live links) as imported; the kept-aside values stay in cx');
  eq(String(SW.mostLikelyOf(m).on) + ' ' + m.ext.F19.mostLikely + ' ' + m.spiderSource.schedmate.mostLikely.on, 'true true true', 'on: F61 record, F19 record and the Spider source say so');
  eq(String(SW.mostLikelyOf(back).on) + ' ' + back.ext.F19.mostLikely, 'false false', 'off: both say so');
  const same = applyCalcRecord(p60, normalizeCalcOptions({}));
  eq(same.activities === p60.activities && same.spiderSource === p60.spiderSource, true, 'a record that does not touch the option leaves activities and source as they were');
});

// ---------------------------------------------------------------- what the dialog may claim
t('F19 support flags: yes only for what is wired', () => {
  eq([CALC_SUPPORT.adjustDurations, CALC_SUPPORT.cancelAdjust, CALC_SUPPORT.mostLikely].join(), 'yes,yes,yes', 'adjust, cancel and most likely are effective');
});

// ---------------------------------------------------------------- optional gate: the owner's Duration Adjustment CPM export
t('real export (Duration Adjustment CPM): Adjust on reproduces the exported dates and DRAG; the dates alone cannot tell on from off', () => {
  const f = spiderFixture('spider-adjust-cpm');
  if (!existsSync(f)) { console.log('  - SKIP: no Duration Adjustment export (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP key spider-adjust-cpm)'); return; }
  const spj = JSON.parse(readFileSync(f, 'utf8')), p = spider(spj);
  const dragOf = (rec) => reviewModel(withF19(p, rec), '2020-01-20').rows.map(r => r.dragH);
  for (const [k, rec] of [['off', {}], ['on', { adjustDurations: true }]]) {
    const a = spiderAnalysis(withF19(p, rec)), bad = a.net.tasks.filter((x, i) => a.res.ES[i] !== x.spider.ES || a.res.EF[i] !== x.spider.EF).length;
    eq(bad, 0, `Adjust ${k}: every start and finish equals Spider's AsapStart / AsapFin (the file stores the adjusted 64 h)`);
  }
  const want = spj.activities.map(x => (x.f_DRAGH === '' || x.f_DRAGH == null ? 0 : +x.f_DRAGH)), got = dragOf({ adjustDurations: true });
  eq(got.map(Math.round).join(), want.join(), 'Adjust on: DRAG hours equal the exported f_DRAGH');
  ok(dragOf({}).map(Math.round).join() !== want.join(), 'Adjust off: DRAG is plain removal and differs from the export');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
