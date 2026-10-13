// PRG-003 progress rules (Spider: for Duration activities progress = volume + actual finish, DurDone / WorkLoadDone are ignored and flagged;
// Productivity activities use volume done and remaining; remaining duration is recomputed from the remaining volume), on the F34 table
// (perfInput.applyInput) and on the script path PROJMONITORFILEEXPORT / IMPORT / APPLY. Hand-computed, synthetic. No client data.
// Usage: node scripts/test-progress-rules.mjs   (npm run test:progress-rules)
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import * as P from '../src/workspace/logic/perfInput.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

// 7-day calendar from Monday 2024-07-15 (day 0). A 5 d (Duration), B 4 d (Productivity, plan 100 m), D 5 d (no volume).
const S0 = '2024-07-15', HPD = 8;
const chain = () => {
  const H = 60, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7' });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [], startDate: S0, dataDate: 0,
    activities: [mk('A', 5, []), mk('B', 4, []), mk('D', 5, [])], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    ext: { F34: { plan: { A: { vol: 400, unit: 'm3' }, B: { vol: 100, unit: 'm', productivity: true } }, input: {}, archive: [] } } };
};
const rec = (rows, mode = 'cum') => ({ ...P.readRecord(chain()), input: { ...P.emptyInput('2024-07-22'), volMode: mode, rows } });
const run = (rows, ids) => P.applyInput(chain(), rec(rows), { startDate: S0, startIso: S0, endIso: '2024-07-22', ids });
const act = (r, id) => r.project.activities.find(a => a.id === id);

await t('F34 table: Duration activity takes progress from volume done; Volume Remaining alone does not move it', () => {
  let r = run({ A: { volDone: 100 } }, ['A']);
  eq([act(r, 'A').p6.phys, act(r, 'A').status, act(r, 'A').remain], [25, 'Active', 4], 'A 100 of 400 m3 = 25 %, remaining round(5 x 0.75) = 4 wd');
  r = run({ A: { volDone: 100, volRem: 50 } }, ['A']);
  eq([act(r, 'A').p6.phys, r.flags.map(f => f.field)], [25, ['volRem']], 'Duration: Volume Remaining beside Volume Done is ignored and flagged');
  r = run({ A: { volRem: 100 } }, ['A']);
  eq(act(r, 'A').p6.phys, 75, 'Volume Remaining alone (400 - 100 left) = 300 done = 75 %');
});

await t('F34 table: Duration activity - Dur. h Spent and Workload are ignored and flagged (AT-064), the actual finish completes it', () => {
  let r = run({ A: { volDone: 200, durSpentH: 32, workload: 3 } }, ['A']);
  eq([act(r, 'A').p6.phys, r.flags.map(f => f.field).sort()], [50, ['durSpentH', 'workload']], '50 % from volume; both ignored inputs named');
  r = run({ A: { volDone: 100, actFinish: '2024-07-18' } }, ['A']);
  eq([act(r, 'A').status, act(r, 'A').actFinish, act(r, 'A').remain], ['Complete', 4, 0], 'actual finish 18-Jul (day 3) = Complete, exclusive finish 4, whatever the volume says');
});

await t('F34 table: Productivity activity - volume done and remaining, remaining duration from the remaining volume', () => {
  let r = run({ B: { volDone: 25 } }, ['B']);
  eq([act(r, 'B').p6.phys, act(r, 'B').remain], [25, 3], 'B 25 of 100 m: remaining ceil(4 x 75 / 100) = 3 wd');
  r = run({ B: { volRem: 40 } }, ['B']);
  eq([act(r, 'B').p6.phys, act(r, 'B').remain], [60, 2], 'only Volume Remaining 40: 60 done, remaining ceil(4 x 40 / 100) = 2 wd');
  r = run({ B: { volDone: 25, volRem: 125 } }, ['B']);
  eq([act(r, 'B').remain, r.errors.length], [5, 0], 'done 25 + remaining 125 re-estimates the total at 150: remaining ceil(4 x 125 / 100) = 5 wd at the planned rate');
  r = run({ B: { volDone: 60, volRem: 0 } }, ['B']);
  eq([act(r, 'B').status, act(r, 'B').remain], ['Complete', 0], 'remaining volume 0 finishes the activity');
  r = run({ B: { volDone: 25, durRemainH: 8 } }, ['B']);
  eq([act(r, 'B').remain, r.flags.map(f => f.field)], [3, ['durRemainH']], 'Dur. h Remain is ignored and flagged: the volume decides');
  r = run({ B: { volDone: 10 }, D: { volDone: 10, pct: 20 } }, ['B', 'D']);
  eq(r.flags.filter(f => f.id === 'D').map(f => f.field), ['noVolume'], 'a volume typed on an activity without a planned volume is flagged (the % typed is used)');
});

// ---------------------------------------------------------------- script path
const setup = () => { const fs = memFs(), s = createSession({ E, fs, now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', project: chain(), code: 'P', ver: '1', startDate: S0 }); return { fs, s }; };
const INC = 'PROJMONITORINCLUDE (START : 15/07/2024, FINISH : 22/07/2024);\n';
// export, let `edit` change the cells of the named activities, import, apply
const cycle = (edit) => {
  const { fs, s } = setup(); let r = s.run(INC + 'PROJMONITORFILEEXPORT (mon/);\n');
  const file = fs.list().find(x => x.startsWith('mon/')), lines = fs.text(file).split(/\r\n/).filter(Boolean), head = lines[0].split('\t');
  const rows = lines.slice(1).map(l => l.split('\t')), cell = (row, col) => row[head.indexOf(col)];
  edit(rows, (row, col, v) => { row[head.indexOf(col)] = String(v); }, cell);
  fs.writeFile(file, [lines[0], ...rows.map(x => x.join('\t'))].join('\r\n') + '\r\n');
  r = s.run('PROJMONITORFILEIMPORT (mon/);\nPROJMONITORAPPLY ();\n');
  return { r, a: (id) => s.project().activities.find(x => x.id === id), warn: r.log.flatMap(e => e.warnings || []).join(' | ') };
};
const rowOf = (rows, id) => rows.find(x => x[1] === id);

await t('PROJMONITORFILEEXPORT writes the planned volume of the F34 plan; a fresh export applies nothing and warns of nothing', () => {
  const x = cycle(() => {});
  eq([x.a('A').status, x.a('B').status, x.r.exit, x.warn.trim()], [undefined, undefined, 0, ''], 'an untouched file changes no activity (no status set) and raises no flag');
  const { fs, s } = setup(); s.run(INC + 'PROJMONITORFILEEXPORT (mon/);\n');
  const lines = fs.text(fs.list().find(f => f.startsWith('mon/'))).split(/\r\n/).filter(Boolean);
  eq(lines[1].split('\t').slice(3, 6), ['400', '0', '400'], 'A: VolPlan 400, VolDone 0, VolRest 400');
});

await t('PROJMONITORAPPLY: Duration activity - progress from VolDone, DurDone / WorkLoadDone ignored and flagged', () => {
  const x = cycle((rows, set) => { const r = rowOf(rows, 'A'); set(r, 'VolDone', 240); set(r, 'VolRest', 160); set(r, 'DurDone', 4); });
  eq([x.a('A').status, x.a('A').remain, x.a('A').p6.phys], ['Active', 2, 60], 'A 240 of 400 = 60 %: remaining round(5 x 0.4) = 2 wd, DurDone 4 ignored');
  ok(/A: Dur\. h Spent is ignored/.test(x.warn) && x.r.exit === 1, 'the ignored DurDone is flagged by activity as a warning (exit 1)');
});

await t('PROJMONITORAPPLY: Productivity activity - remaining duration from the remaining volume', () => {
  let x = cycle((rows, set) => { const r = rowOf(rows, 'B'); set(r, 'VolDone', 25); set(r, 'VolRest', 75); });
  eq([x.a('B').status, x.a('B').remain], ['Active', 3], 'B 25 done / 75 left of 100: remaining ceil(4 x 75 / 100) = 3 wd');
  x = cycle((rows, set) => { const r = rowOf(rows, 'B'); set(r, 'VolDone', 25); set(r, 'VolRest', 125); set(r, 'DurRest', 1); });
  eq([x.a('B').remain], [5], 'done 25 + remaining 125 re-estimates 150: remaining 5 wd; DurRest 1 is ignored');
  ok(/B: Dur\. h Remain is ignored/.test(x.warn), 'the ignored DurRest is flagged');
  x = cycle((rows, set) => { const r = rowOf(rows, 'B'); set(r, 'VolDone', 60); set(r, 'VolRest', 0); });
  eq([x.a('B').status, x.a('B').remain], ['Complete', 0], 'remaining volume 0 completes the activity');
});

await t('PROJMONITORAPPLY: a Duration activity completes by actual finish; a Fin left at the plan date is not an actual', () => {
  let x = cycle((rows, set) => { set(rowOf(rows, 'D'), 'Fin', '2024-07-18'); });
  eq([x.a('D').status, x.a('D').actFinish, x.a('D').remain], ['Complete', 4, 0], 'Fin 18-Jul (planned 19-Jul) = actual finish: Complete, exclusive day 4');
  x = cycle((rows, set) => { set(rowOf(rows, 'D'), 'VolDone', 2); });
  eq([x.a('D').status, x.a('D').remain], ['Active', 3], 'D has no planned volume: VolPlan is its 5 d, VolDone 2 = 40 %, remaining round(5 x 0.6) = 3 wd');
});

console.log(fails ? `\nFAIL ${fails} failed, ${passes} passed` : `\nOK progress rules suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
