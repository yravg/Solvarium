// test:history — milestone history grid, largest movements and the field snapshot matrix (F13, Hub T-31-07).
import { ok, done, riverside, rev, edit } from './forensics-fixture.mjs';
import { prep, finishIso, tfWd, wdDiff, milestoneIds } from '../src/analysis/forensics/rev.js';
import { serializeProject } from '../src/projects/store.js';
import { milestoneGrid, finishMovements, snapshotMatrix, SNAP_FIELDS, NEAR_WD, gridRows, movementRows, matrixRows, historyMd, MIP_HISTORY } from '../src/analysis/forensics/history.js';

const base = riverside();
const v2 = edit(base, (q, A) => { A('A1200').dur = 14; A('A1220').preds[0].lag = 3; A('A1250').cstr = { type: 'SNET', day: 40 }; });
const v3 = edit(v2, (q, A) => { A('A1250').dur = 8; q.activities = q.activities.filter(a => a.id !== 'A1010'); for (const a of q.activities) a.preds = a.preds.filter(p => p.id !== 'A1010'); });
const revs = [rev('Update 1', base), rev('Update 2', v2), rev('Update 3', v3)];
const before = revs.map(r => serializeProject(r.project));
const P = revs.map(prep);

console.log('milestone grid');
const ms = milestoneIds(P[0]);
const g = milestoneGrid(revs, ms, 0);
ok(ms.length > 1 && g.rows.length === ms.length && g.cols.map(c => c.label).join() === 'Update 1,Update 2,Update 3', `one row per milestone (${ms.length}), one column per version in order`);
ok(g.rows.every(r => r.cells.every((c, i) => c.iso === (P[i].byId.has(r.id) ? finishIso(P[i], r.id) : null))), 'each cell is that version\'s finish date');
const gone = g.rows.find(r => r.id === 'A1010');
ok(gone && gone.cells[2].iso === null && gone.cells[0].iso, 'a milestone missing from a version has no date there (the view shows "not in this version")');
ok(g.rows.every(r => r.delta == null || r.delta === wdDiff(P[2], r.cells[0].iso, r.cells[2].iso)), 'delta is latest vs chosen version in working days');

console.log('largest movements');
const mv = finishMovements(revs[0], revs[2], 50);
ok(mv.length > 0 && mv.every((r, i) => i === 0 || Math.abs(mv[i - 1].dF) >= Math.abs(r.dF)), `ranked by |Δ finish| (${mv.length} moved)`);
ok(mv.every(r => r.dF === wdDiff(P[2], finishIso(P[0], r.id), finishIso(P[2], r.id), P[2].byId.get(r.id).cal)), 'Δ finish in working days, first → latest');
ok(mv.some(r => r.dF > 0), 'slips are positive (red in the view)');
const mv12 = finishMovements(revs[0], revs[1], 50);
ok(mv12.length && JSON.stringify(mv12) !== JSON.stringify(mv), 'two chosen versions give their own movements');

console.log('snapshot matrix per field');
for (const [f, t] of [['critical', (r, id) => tfWd(r, id) != null && tfWd(r, id) <= 0], ['negative', (r, id) => tfWd(r, id) != null && tfWd(r, id) < 0],
  ['constrained', (r, id) => !!(r.byId.get(id).cstr && r.byId.get(id).cstr.type)], ['zero', (r, id) => tfWd(r, id) === 0],
  ['near', (r, id) => tfWd(r, id) > 0 && tfWd(r, id) <= NEAR_WD]]) {
  const sm = snapshotMatrix(revs, f, 0);
  let exact = true;
  for (const row of sm.rows) row.cells.forEach((c, i) => { const want = !P[i].byId.has(row.id) ? 'not in file' : t(P[i], row.id) ? 'present' : 'absent'; if (c !== want) exact = false; });
  ok(sm.label === SNAP_FIELDS[f].label && exact && sm.counts.every((n, i) => n === sm.rows.filter(r => r.cells[i] === 'present').length), `${sm.label}: marks exactly where the field holds, count per version ${sm.counts.join('/')}`);
}
ok(snapshotMatrix(revs, 'constrained').counts.join() === '0,1,1', 'a constraint added in Update 2 shows from Update 2 on');
ok(snapshotMatrix(revs, 'critical').rows.find(r => r.id === 'A1010')?.cells.join() === 'present,present,not in file', 'an activity missing from a version reads "not in file"');

console.log('exports (T-31-10)');
const gr = gridRows(g), mr = movementRows(mv), sm0 = snapshotMatrix(revs, 'critical'), xr = matrixRows(sm0);
ok(gr.length === g.rows.length + 1 && gr[0].length === 3 + g.cols.length && gr.find(r => r[0] === 'A1010')[4] === 'not in this version', 'grid CSV rows: header + one per milestone, missing reads "not in this version"');
ok(mr.length === mv.length + 1 && mr.slice(1).every((r, i) => r[5] === mv[i].dF), 'movement rows carry Δ finish in wd');
ok(xr.length === sm0.rows.length + 2 && xr[xr.length - 1].slice(2).join() === sm0.counts.join(), 'matrix rows end with the count per version');
const md = historyMd({ grid: g, movements: mv, matrix: sm0, from: 'Update 1', to: 'Update 3' });
ok(/## Milestone finish dates/.test(md) && /## Largest finish movements \(Update 1 → Update 3\)/.test(md) && /## Snapshot matrix · Critical/.test(md) && md.split(/\n/).filter(l => l.startsWith('| A')).length >= g.rows.length + mv.length, 'one .md report holds grid, movements and matrix');

ok(/^MIP 3\.3 · /m.test(md) && MIP_HISTORY === 'MIP 3.3', 'the history report is labelled with its method (MIP 3.3)');
{ // FC04: the matrix names its marks in the PRD words (✓ present · absent · — not in file) and the delta can be taken against any revision
  const any0 = milestoneGrid(revs, ms, 0), anyMid = milestoneGrid(revs, ms, 1);
  ok(any0.vs === revs[0].label && anyMid.vs === revs[1].label && any0.rows.every(r => r.delta === null || typeof r.delta === 'number'), 'Δ finish is taken against the chosen comparison revision, by index');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/forensics/Compare.jsx', import.meta.url), 'utf8'), en = (await import('../src/i18n/en.js')).default;
  ok(/'✓'/.test(src) && en['forensics.snap_legend'].startsWith('✓') && /not in file/.test(en['forensics.snap_legend']) && /data-testid="fx-hist-vs"/.test(src), 'snapshot matrix draws ✓ for present, · absent, — not in file; the grid has a comparison-revision picker');
}

console.log('one version and read-only');
const one = milestoneGrid([revs[0]], ms);
ok(one.cols.length === 1 && one.rows.every(r => r.delta === null || r.delta === 0), 'a single version gives one column and no movement (the view asks for a second version)');
ok(revs.every((r, i) => serializeProject(r.project) === before[i]), 'versions are unchanged after every calculation');

done('test:history');
