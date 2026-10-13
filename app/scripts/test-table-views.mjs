// T-01 (F09 view catalogue): the 34 views in 7 groups with their engine state, the raw views (parked Spider tables read from the import carry, read-only), the Teams view
// (one row per activity, only the team name editable), the row counts of the pane, and a 10,000-row Monte Carlo table that stays cheap. Synthetic data, hand-computed.
// Usage: node scripts/test-table-views.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as V from '../src/workspace/logic/tableViews.js';
import { withExt } from '../src/workspace/logic/resModel.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const section = (s) => console.log('  ' + s);
const P0 = E.buildConstruction();
const ctx = { E, day0: Date.UTC(2024, 6, 15), unit: 'wd' };

section('the catalogue');
eq(V.CATALOGUE.map(g => g.id), ['act', 'res', 'cal', 'cost', 'str', 'risk', 'admin'], 'seven groups in the mock order');
eq(V.CATALOGUE.map(g => g.views.length), [7, 6, 3, 7, 4, 4, 3], 'views per group');
ok(V.CAT_VIEWS.length === 34 && new Set(V.CAT_VIEWS.map(v => v.id)).size === 34, '34 views, ids unique');
ok(V.CAT_VIEWS.every(v => ['model', 'raw', 'none'].includes(v.state)) && V.CAT_VIEWS.filter(v => v.state === 'raw').every(v => v.key), 'every raw view names its JSON key');
ok(TE.VIEWS.every(v => V.viewDef(v) && V.viewDef(v).state === 'model'), 'every editable view (TE.VIEWS) is a model view of the catalogue');
ok(V.CAT_VIEWS.filter(v => v.state === 'model').every(v => TE.VIEWS.includes(v.id)), 'every model view of the catalogue is an editable view');
eq(V.CAT_VIEWS.filter(v => v.state === 'none').map(v => v.id), ['archive'], 'Archive has no engine data');
ok(V.OLD_VIEWS.length === 8 && V.OLD_VIEWS.every(v => V.viewDef(v)), 'the eight views of before T-01 keep their ids (f09-view-<id> testids)');

section('raw views: three carriers');
const tsv = { F13: { tables: { interruptions: { fields: ['Code', 'Name', 'Start', 'Hours'], rows: [['I1', 'Rain', '01/06/20', '8'], ['I2', 'Strike', '02/06/20', '4.75']] } } } };
const PT = { ...P0, ext: { ...(P0.ext || {}), ...tsv } };
const t1 = V.rawTable(PT, 'interruptions');
eq(t1.fields, ['Code', 'Name', 'Start', 'Hours'], 'TSV carry: fields in file order');
eq(t1.rows.map(r => r.id), ['1', '2'], 'rows get a stable id');
eq(t1.rows[1].c, { Code: 'I2', Name: 'Strike', Start: '02/06/20', Hours: '4.75' }, 'a row is field -> text');
const PJ = { ...P0, ext: { ...(P0.ext || {}), F13j: { v: 1, dropped: false, whole: { markers: [{ Code: 'M1', Name: 'Gate' }, { Code: 'M2', Colour: 'red' }] } } } };
eq(V.rawTable(PJ, 'markers').fields, ['Code', 'Name', 'Colour'], 'JSON carry: the union of the keys in order of appearance');
const PS = { ...P0, spiderSource: { v: 1, types: [{ Code: 'T1', Name: 'Earthwork' }] } };
eq(V.rawTable(PS, 'types').rows.length, 1, 'the reduced Spider source is read too');
ok(V.rawTable(P0, 'markers') === null && V.rawTable({ ...P0, ext: { F13j: { dropped: true, whole: { markers: [{ Code: 'x' }] } } } }, 'markers') === null, 'no carry, or a dropped carry: null (no rows)');
ok(V.rawTable(PT, 'interruptions') === t1, 'the normalised table is cached per source');
eq([V.rawCell('8'), V.rawCell('4.75'), V.rawCell('007'), V.rawCell('1e3'), V.rawCell(''), V.rawCell(null), V.rawCell(' 5 ')], [8, 4.75, '007', '1e3', '', '', ' 5 '], 'a cell is a number only when the text is exactly that number');

section('raw views: columns, rows, no edits');
const f = TE.catalog('interruptions', PT, ctx);
eq(f.map(x => x.key), ['c.Code', 'c.Name', 'c.Start', 'c.Hours'], 'one column per carried field');
ok(f.every(x => !x.editable && x.why === 'raw_ro' && x.exact) && f[0].frozen && f[3].num && !f[1].num, 'read-only, first column frozen, numeric column flagged');
eq(TE.rowsOf('interruptions', PT, ctx).map(r => r.id), ['1', '2'], 'rows of the view');
const hours = f[3], r2 = TE.rowsOf('interruptions', PT, ctx)[1];
ok(TE.valueOf(hours, r2) === 4.75 && TE.formatValue(hours, 4.75, {}) === '4.75' && TE.formatValue(hours, 4.7549, {}) === '4.7549', 'a number keeps every digit (no 2-decimal rounding)');
eq(TE.defaultCols('interruptions', PT, ctx), ['c.Code', 'c.Name', 'c.Start', 'c.Hours'], 'default columns = the first twelve fields');
eq(TE.defaultCols('activities', PT, ctx), TE.DEFAULT_COLS.activities, 'a model view keeps its own default columns');
eq(TE.catalog('markers', P0, ctx), [], 'no data: no columns');
eq(TE.rowsOf('markers', P0, ctx), [], 'no data: no rows');
ok(TE.editCell('interruptions', PT, '1', 'c.Name', 'x', ctx).error === 'This table is read-only', 'an edit is refused');
eq(TE.catalog('archive', PT, ctx), [], 'Archive: no columns');
const sorted = TE.buildRows('interruptions', PT, { sort: [{ key: 'c.Hours', dir: 'desc' }], fields: f }, ctx).map(r => r.row.id);
eq(sorted, ['1', '2'], 'sorting a raw column works (numbers, 8 before 4.75)');

section('10,000 Monte Carlo rows');
{
  const rows = Array.from({ length: 10000 }, (_, i) => ({ ObjCode: 'A' + (i % 40), StructCode: 'S' + (i % 7), DurPlanD: String(10 + (i % 13)), DurSumD: String(12 + (i % 11)) }));
  const PM = { ...P0, ext: { ...(P0.ext || {}), F13j: { v: 1, dropped: false, whole: { monteCarlo: rows } } } };
  const t0 = Date.now(), flds = TE.catalog('monteCarlo', PM, ctx), built = TE.buildRows('monteCarlo', PM, { fields: flds }, ctx);
  ok(built.length === 10000 && flds.length === 4 && Date.now() - t0 < 2000, '10,000 rows build in under 2 s (the window renders ~40)');
  ok(TE.viewCount('monteCarlo', PM) === 10000, 'the pane count is the row count');
}

section('Teams: one row per activity, only the team name');
const acts = P0.activities;
eq(TE.rowsOf('teams', P0, ctx).length, acts.length, 'one row per activity');
eq(TE.catalog('teams', P0, ctx).map(x => x.key), ['id', 'name', 'team', 'dph', 'volume', 'dur', 'start', 'finish'], 'the mock columns');
ok(TE.catalog('teams', P0, ctx).filter(x => x.editable).map(x => x.key).join() === 'team', 'only Team is editable');
ok(TE.catalog('teams', P0, ctx).filter(x => x.key !== 'team').every(x => x.why === 'teams_ro' && !x.form), 'the others say why, and edit nothing through the activity form');
const id0 = acts[0].id, id1 = acts[1].id;
const PTm = { ...P0, ext: { ...(P0.ext || {}), F51: { v: 1, teams: { [id0]: { T1: { name: 'Team 1', lag: 0 } } } }, F11: { v: 1, asg: { [id1 + '|r|X']: { team: 'T9' } } } } };
const tf = TE.catalog('teams', PTm, ctx).find(x => x.key === 'team'), rowOf = (id) => TE.rowsOf('teams', PTm, ctx).find(r => r.id === id);
eq([TE.valueOf(tf, rowOf(id0)), TE.valueOf(tf, rowOf(id1)), TE.valueOf(tf, rowOf(acts[2].id))], ['Team 1', 'T9', ''], 'team name: the F51 name, else the assignment team label, else blank');
const ed = TE.editCell('teams', PTm, id0, 'team', 'Night shift', ctx);
ok(!ed.error && ed.project.ext.F51.teams[id0].T1.name === 'Night shift' && ed.project.ext.F51.teams[id0].T1.lag === 0, 'the team name is renamed, the lag kept');
ok(PTm.ext.F51.teams[id0].T1.name === 'Team 1', 'the input project is not changed');
const ed2 = TE.editCell('teams', PTm, id1, 'team', 'Crew B', ctx);
ok(!ed2.error && ed2.project.ext.F51.teams[id1].T9.name === 'Crew B', 'a team that only exists as an assignment label gets its F51 record');
ok(/no team/.test(TE.editCell('teams', PTm, acts[2].id, 'team', 'x', ctx).error), 'an activity without a team: refused with the reason');
ok(/needs a name/.test(TE.editCell('teams', PTm, id0, 'team', '', ctx).error), 'a blank team name is refused');
ok(/only the team name/.test(TE.editCell('teams', PTm, id0, 'dur', '5', ctx).error), 'any other cell is refused');

section('pane counts');
eq([TE.viewCount('activities', P0), TE.viewCount('links', P0), TE.viewCount('resources', P0), TE.viewCount('calendars', P0)], [acts.length, acts.reduce((s, a) => s + (a.preds || []).length, 0), P0.resources.length, Object.keys(P0.calendars).length], 'model counts');
ok(TE.viewCount('interruptions', PT) === 2 && TE.viewCount('markers', P0) === 0 && TE.viewCount('materials', P0) === 0, 'raw counts and an empty model count');
ok(V.CAT_VIEWS.every(v => Number.isFinite(TE.viewCount(v.id, P0))), 'every view has a count on a project with no carry');

console.log('test-table-views: ' + n + ' checks passed');
