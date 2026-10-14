// T-01 (F09 view catalogue): the 34 views in 7 groups with their engine state, the raw views (parked Spider tables read from the import carry, read-only), the Teams view
// (one row per activity, only the team name editable), the row counts of the pane, and a 10,000-row Monte Carlo table that stays cheap. Synthetic data, hand-computed.
// Usage: node scripts/test-table-views.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as V from '../src/workspace/logic/tableViews.js';
import { withExt } from '../src/workspace/logic/resModel.js';
import { projectToTsv } from '../src/workspace/logic/spiderTsv.js';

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
eq(TE.catalog('teams', P0, ctx).map(x => x.key), ['id', 'name', 'team', 'type', 'volume', 'dur', 'days', 'start'], 'the mock columns');
eq(TE.catalog('teams', P0, ctx).map(x => x.name), ['Activity', 'Name', 'Team', 'Type', 'Volume', 'Dur (d)', 'Days', 'ASAP start'], 'the mock headers');
ok(TE.catalog('teams', P0, ctx).filter(x => x.editable).map(x => x.key).join() === 'team', 'only Team is editable');
ok(TE.catalog('teams', P0, ctx).filter(x => x.key !== 'team').every(x => (x.why === 'teams_ro' || x.key === 'dur' && x.why === 'teams_dur') && !x.form), 'the others say why, and edit nothing through the activity form');
{ // Dur (d) keeps Spider's fraction (DurPlanD) and Days its working days (NumDays); without Spider data both come from the day grid
  const tc = TE.catalog('teams', P0, ctx), a0 = acts[0], rw = TE.rowsOf('teams', P0, ctx)[0], at = (k, c = ctx, P = P0) => TE.valueOf(TE.catalog('teams', P, c).find(x => x.key === k), TE.rowsOf('teams', P, c)[0]);
  eq([at('dur'), at('days')], [a0.dur, a0.dur > 0 ? a0.dur : 0], 'no Spider data: the day-grid duration');
  const PSp = { ...P0, spiderSource: { v: 1, activities: [{ Code: a0.id, DurPlanD: '4.76' }] } };
  eq(at('dur', ctx, PSp), 4.76, 'DurPlanD gives the fractional days');
  eq(at('days', { ...ctx, sp: (id) => (id === a0.id ? { fields: { NumDays: '5' } } : null) }, PSp), 5, 'NumDays gives the days that hold working time');
  eq([TE.formatValue(tc.find(x => x.key === 'dur'), 4.76, {}), TE.formatValue(tc.find(x => x.key === 'dur'), 5, {}), TE.formatValue(tc.find(x => x.key === 'volume'), 5000, {})], ['4.76', '5.00', '5,000'], 'Dur shows two decimals, Volume groups thousands');
}
const id0 = acts[0].id, id1 = acts[1].id;
const PTm = { ...P0, ext: { ...(P0.ext || {}), F51: { v: 1, teams: { [id0]: { T1: { name: 'Team 1', lag: 0 } } } }, F11: { v: 1, asg: { [id1 + '|r|X']: { team: 'T9' } } } } };
const tf = TE.catalog('teams', PTm, ctx).find(x => x.key === 'team'), rowOf = (id) => TE.rowsOf('teams', PTm, ctx).find(r => r.id === id);
eq([TE.valueOf(tf, rowOf(id0)), TE.valueOf(tf, rowOf(id1)), TE.valueOf(tf, rowOf(acts[2].id))], ['Team 1', 'T9', ''], 'team name: the F51 name, else the assignment team label, else blank');
{ const PTy = { ...PTm, ext: { ...PTm.ext, F51: { v: 1, teams: { [id0]: { T1: { name: 'Team 1', lag: 0, type: 'drl' } } } } } }, ty = TE.catalog('teams', PTy, ctx).find(x => x.key === 'type');
  eq([TE.valueOf(ty, TE.rowsOf('teams', PTy, ctx).find(r => r.id === id0)), TE.valueOf(ty, TE.rowsOf('teams', PTy, ctx).find(r => r.id === id1))], ['drl', ''], 'TYPE is the Spider team type code, blank when the team has none');
  eq(TE.editCell('teams', PTy, id0, 'team', 'X', ctx).project.ext.F51.teams[id0].T1.type, 'drl', 'renaming the team keeps its type'); }
const ed = TE.editCell('teams', PTm, id0, 'team', 'Night shift', ctx);
ok(!ed.error && ed.project.ext.F51.teams[id0].T1.name === 'Night shift' && ed.project.ext.F51.teams[id0].T1.lag === 0, 'the team name is renamed, the lag kept');
ok(PTm.ext.F51.teams[id0].T1.name === 'Team 1', 'the input project is not changed');
const ed2 = TE.editCell('teams', PTm, id1, 'team', 'Crew B', ctx);
ok(!ed2.error && ed2.project.ext.F51.teams[id1].T9.name === 'Crew B', 'a team that only exists as an assignment label gets its F51 record');
ok(/no team/.test(TE.editCell('teams', PTm, acts[2].id, 'team', 'x', ctx).error), 'an activity without a team: refused with the reason');
ok(/needs a name/.test(TE.editCell('teams', PTm, id0, 'team', '', ctx).error), 'a blank team name is refused');
ok(/only the team name/.test(TE.editCell('teams', PTm, id0, 'dur', '5', ctx).error), 'any other cell is refused');

section('raw views: the switch (ext.F09.rawEdit), documentation, validation, write-back');
{
  eq([V.rawKind('interruptions'), V.rawKind('types'), V.rawKind('skills'), V.rawKind('weeks'), V.rawKind('wbs'), V.rawKind('monteCarlo'), V.rawKind('statistic'), V.rawKind('activities'), V.rawKind('archive')],
    ['carry', 'carry', 'model', 'model', 'model', 'result', 'result', null, null], 'a raw view is carried, read into a model, or a result of Spider\'s own run');
  eq([V.rawDoc('types').src, V.rawDoc('types').table, V.rawDoc('skills').src, V.rawDoc('crews').cont[0].table, V.rawDoc('interruptions').src, V.rawDoc('resPeriods').src, V.rawDoc('archive').src], ['appc', 'typedescr', 'appc', 'resmult_cont', 'none', 'none', 'f34'], 'documented from Appendix C, the F34 archive, else none (ASSUMED)');
  ok(V.rawDoc('types').cols.includes('TypeName') && V.rawDoc('skills').cont[0].cols.includes('Prior') && V.rawDoc('archive').cols.includes('fromVer'), 'the documented columns are the Appendix C / F34 ones');
  const why = (id, mode) => V.rawEditable(id, mode).why || 'ok';
  eq([why('types', 'ro'), why('types', undefined), why('types', 'doc'), why('interruptions', 'doc'), why('interruptions', 'all'), why('skills', 'all'), why('monteCarlo', 'all'), why('archive', 'all'), why('activities', 'all')],
    ['raw_ro', 'raw_ro', 'ok', 'raw_undoc', 'ok', 'raw_model', 'raw_result', 'raw_ro', 'raw_ro'], 'doc = documented carried tables, all = every carried table, never a model or a result');
  const PT2 = { ...P0, ext: { ...(P0.ext || {}), F13j: { v: 1, dropped: false, whole: { types: [{ Code: 'T1', Name: 'Earthwork', Width: 12 }, { Code: 'T2', Width: 7 }], weeks: [{ Code: 'W1' }], monteCarlo: [{ ObjCode: 'A' }] } } } };
  const ed = (view, row, key, text, mode, p = PT2) => TE.editCell(view, p, row, key, text, { ...ctx, rawEdit: mode });
  ok(ed('types', '1', 'c.Name', 'x', 'ro').error === 'This table is read-only' && ed('types', '1', 'c.Name', 'x', undefined).error === 'This table is read-only', 'switch off: refused, the message of before');
  ok(TE.catalog('types', PT2, ctx).every(x => !x.editable && x.why === 'raw_ro') && TE.catalog('types', PT2, { ...ctx, rawEdit: 'doc' }).every(x => x.editable && !x.why), 'columns follow the switch (default read-only)');
  ok(TE.catalog('weeks', PT2, { ...ctx, rawEdit: 'all' }).every(x => !x.editable && x.why === 'raw_model') && TE.catalog('monteCarlo', PT2, { ...ctx, rawEdit: 'all' }).every(x => x.why === 'raw_result'), 'a model table or a result keeps its reason, whatever the switch');
  const r1 = ed('types', '1', 'c.Name', ' Cut and fill ', 'doc');
  ok(!r1.error && r1.project.ext.F13j.whole.types[0].Name === 'Cut and fill' && PT2.ext.F13j.whole.types[0].Name === 'Earthwork', 'JSON carry: the cell is written trimmed, the input project is not changed');
  ok(V.rawTable(r1.project, 'types').rows[0].c.Name === 'Cut and fill' && r1.project.ext.F13j.whole.types[1] === PT2.ext.F13j.whole.types[1], 'the view reads the edit; other rows are shared, not copied');
  ok(ed('types', '1', 'c.Width', '15', 'doc').project.ext.F13j.whole.types[0].Width === 15 && ed('types', '1', 'c.Width', '', 'doc').project.ext.F13j.whole.types[0].Width === '', 'a number stays a number; blank is kept as an empty cell');
  { const PX = { ...PT2, ext: { ...PT2.ext, F13j: { ...PT2.ext.F13j, whole: { ...PT2.ext.F13j.whole, types: [{ Code: 'T1', Width: 12 }, { Code: 'T2', Width: 'n/a' }] } } } }; ok(ed('types', '1', 'c.Width', 'abc', 'doc', PX).project.ext.F13j.whole.types[0].Width === 'abc', 'a text typed into a number cell of a mixed column is kept as text, never NaN'); }
  ok(/Width is a number/.test(ed('types', '1', 'c.Width', 'wide', 'doc').error) && /Width is a number/.test(ed('types', '1', 'c.Width', '1e3', 'doc').error), 'a numeric column refuses text');
  ok(/already exists/.test(ed('types', '2', 'c.Code', 'T1', 'doc').error) && /required/.test(ed('types', '2', 'c.Code', ' ', 'doc').error) && !ed('types', '2', 'c.Code', 'T3', 'doc').error, 'a Code stays filled and unique');
  ok(/tab or a line break/.test(ed('types', '1', 'c.Name', 'a\tb', 'doc').error) && /at most 1000/.test(ed('types', '1', 'c.Name', 'x'.repeat(1001), 'doc').error), 'no tab / line break, at most 1000 characters');
  ok(/Unknown column/.test(ed('types', '1', 'c.Nope', 'x', 'doc').error) && /Unknown column/.test(ed('types', '1', 'Name', 'x', 'doc').error) && /Row not found/.test(ed('types', '9', 'c.Name', 'x', 'doc').error), 'unknown column or row: refused');
  ok(ed('weeks', '1', 'c.Code', 'W9', 'all').error === 'This table is read-only' && ed('monteCarlo', '1', 'c.ObjCode', 'B', 'all').error === 'This table is read-only', 'model tables and results refuse the edit even if called directly');
  ok(ed('interruptions', '1', 'c.Name', 'Wind', 'doc', PT).error === 'This table is read-only' && ed('interruptions', '1', 'c.Name', 'Wind', 'all', PT).project.ext.F13.tables.interruptions.rows[0][1] === 'Wind', 'undocumented tables edit only in "all"; a TSV carry takes the text');
  const rp = ed('interruptions', '2', 'c.Hours', '5.5', 'all', PT).project;
  ok(rp.ext.F13.tables.interruptions.rows[1][3] === '5.5' && rp.ext.F13.tables.interruptions.rows[0] === PT.ext.F13.tables.interruptions.rows[0] && PT.ext.F13.tables.interruptions.rows[1][3] === '4.75', 'TSV carry: one row copied, the rest shared, the input untouched');
  ok(ed('interruptions', '2', 'c.Hours', 'many', 'all', PT).error === 'Hours is a number', 'Hours (all numbers) refuses text');
  const tsvOut = projectToTsv(rp, {}), tf = tsvOut.files.find(f => /interruptions\.txt$/i.test(f.name));
  ok(tf && /5\.5/.test(tf.text) && !/4\.75/.test(tf.text), 'the TSV export writes the edited cell');
  const PTD = { ...P0, ext: { ...(P0.ext || {}), F13: { tables: { typedescr: { fields: ['Type', 'TypeName'], rows: [['1', 'Earthwork']] } } } } };
  ok(V.rawTable(PTD, 'types').rows[0].c.TypeName === 'Earthwork' && ed('types', '1', 'c.TypeName', 'Roadwork', 'doc', PTD).project.ext.F13.tables.typedescr.rows[0][1] === 'Roadwork', 'a TSV set carries the types table as typedescr: it is read and edited there');
  const PSO = { ...P0, spiderSource: { v: 1, types: [{ Code: 'T1' }] } };
  ok(TE.catalog('types', PSO, { ...ctx, rawEdit: 'all' }).every(x => !x.editable && x.why === 'raw_nocarrier') && ed('types', '1', 'c.Code', 'T9', 'all', PSO).error === 'This table is read-only', 'rows that live only in the reduced Spider source are not edited');
}

section('pane counts');
eq([TE.viewCount('activities', P0), TE.viewCount('links', P0), TE.viewCount('resources', P0), TE.viewCount('calendars', P0)], [acts.length, acts.reduce((s, a) => s + (a.preds || []).length, 0), P0.resources.length, Object.keys(P0.calendars).length], 'model counts');
ok(TE.viewCount('interruptions', PT) === 2 && TE.viewCount('markers', P0) === 0 && TE.viewCount('materials', P0) === 0, 'raw counts and an empty model count');
ok(V.CAT_VIEWS.every(v => Number.isFinite(TE.viewCount(v.id, P0))), 'every view has a count on a project with no carry');

console.log('test-table-views: ' + n + ' checks passed');
