// Update windows (T-32-09): out-of-order data dates, unschedulable versions and renamed activities.
// Runs under npm run test:analysis.
import { ok, done, riverside, rev, edit } from './forensics-fixture.mjs';
import { prep, prepChain, finishIso, dataDateIso } from '../src/analysis/forensics/rev.js';
import { windowList, windowPaths, longestPath } from '../src/analysis/forensics/windows.js';

const base = riverside();
const r1 = rev('Update 1', base);
const c0 = prep(r1).cpm;
const prog = edit(base, (q, A) => {
  q.dataDate = c0.F.A1020 + 3;
  Object.assign(A('A1010'), { status: 'Complete', actStart: c0.S.A1010, actFinish: c0.F.A1010 });
  Object.assign(A('A1020'), { status: 'Complete', actStart: c0.S.A1020, actFinish: c0.F.A1020 });
  Object.assign(A('A1030'), { status: 'Active', actStart: c0.S.A1030, remain: 9 });
});
const r2 = rev('Update 2', prog);

console.log('T-32-09 out-of-order data dates');
{
  const inOrder = windowList([r1, r2]), swapped = windowList([r2, r1]);
  ok(swapped.length === 1 && swapped[0].A.label === 'Update 1' && swapped[0].B.label === 'Update 2', 'versions saved out of order are windowed in data-date order');
  ok(swapped[0].dF === inOrder[0].dF && swapped[0].fA === inOrder[0].fA && swapped[0].fB === inOrder[0].fB, 'same finish movement whatever the saved order');
  ok(dataDateIso(swapped[0].A) <= dataDateIso(swapped[0].B), 'window runs from the earlier data date to the later one');
  const same = windowList([rev('X', base), rev('Y', base)]);
  ok(same[0].A.label === 'X' && same[0].dF === 0, 'equal data dates keep the saved order and show no movement');
}

console.log('T-32-09 unschedulable versions');
{
  const loop = edit(base, (q, A) => { const first = q.activities[0], last = q.activities[q.activities.length - 1]; first.preds.push({ id: last.id, type: 'FS', lag: 0 }); });
  const chain = prepChain([r1, rev('Broken', loop), r2]);
  ok(chain.revs.length === 2 && chain.skipped.join() === 'Broken', 'a version the engine cannot schedule is left out and named');
  const w = windowList(chain.revs);
  ok(w.length === 1 && w[0].A.label === 'Update 1' && w[0].B.label === 'Update 2', 'the windows skip over it: Update 1 → Update 2');
  ok(prepChain([]).revs.length === 0 && prepChain(null).skipped.length === 0, 'no versions: empty chain, nothing skipped');
}

console.log('T-32-09 renamed activities');
{
  const path = longestPath(prep(r1)), mid = path[Math.floor(path.length / 2)], fin = path[path.length - 1];
  const ren = (p) => edit(p, (q) => { for (const a of q.activities) { if (a.id === mid) a.id = mid + 'R'; if (a.id === fin) a.id = fin + 'R'; for (const l of a.preds) { if (l.id === mid) l.id = mid + 'R'; if (l.id === fin) l.id = fin + 'R'; } } });
  const rR = rev('Update 2', ren(base));
  const wp = windowPaths(r1, rR);
  const chip = wp.after.find(c => c.id === mid + 'R');
  ok(chip && chip.cls === 'ren' && chip.was === mid, `a renamed path activity reads renumbered (${mid} → ${mid}R), not entered`);
  ok(!wp.left.some(c => c.id === mid) && !wp.entered.some(c => c.id === mid + 'R'), 'the rename is neither dropped nor added');
  const w = windowList([r1, rR])[0];
  ok(w.finishId === fin + 'R' && w.fA === finishIso(prep(r1), fin) && w.dF === 0, 'the renamed finish activity is matched across the window, no movement');
  ok(w.fB === finishIso(prep(rR), fin + 'R'), 'the finish shown equals the version\'s own finish date');
}

done('update windows');
