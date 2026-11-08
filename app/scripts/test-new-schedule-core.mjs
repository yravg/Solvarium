// New schedule wizard pure core (NS-04): merge plan of a dropped file into a template project. Hand-computed cases.
// Usage: node scripts/test-new-schedule-core.mjs
import { mergePlan, applyMerge, normKey } from '../src/analysis/newschedule/merge.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));

const A = (id, name, wbs, dur, preds = []) => ({ id, name, wbs, dur, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req: {}, cal: 'main' });
const base = () => ({ key: 'b', name: 'Template', unit: 'wd', calendars: { main: {} }, resources: [],
  activities: [A('MOB', 'Mobilise', 'Prelim', 5), A('FND', 'Foundations', 'Sub', 15, ['MOB']), A('STR', 'Structure', 'Super', 30, ['FND']), A('HO', 'Handover', 'Close', 0, ['STR'])] });

console.log('normKey');
ok(normKey('  Foundations!! ') === normKey('foundations'), 'case, space and punctuation ignored');

console.log('match by id, then by wbs + name');
let file = { activities: [A('FND', 'Foundations', 'Sub', 20, ['MOB']), A('X9', 'structure', 'SUPER', 40, ['FND']), A('NEW1', 'Landscaping', 'Ext', 10, ['X9'])] };
let plan = mergePlan(base(), file);
eq(plan.matched.map(m => [m.id, m.fileId, m.by]), [['FND', 'FND', 'id'], ['STR', 'X9', 'wbsname']], 'FND by id, STR by wbs+name');
eq(plan.matched.find(m => m.id === 'FND').changes, { dur: 20 }, 'only the changed field is listed');
eq(plan.matched.find(m => m.id === 'STR').changes, { dur: 40 }, 'name case difference is not a change');
eq(plan.added.map(a => a.id), ['NEW1'], 'unmatched file row is added');
eq(plan.kept.sort(), ['HO', 'MOB'], 'template rows with no file match are kept');
eq(plan.counts, { matched: 2, added: 1, kept: 2, dropped: 0 }, 'counts add up');

console.log('apply');
const out = applyMerge(base(), plan);
eq(out.activities.map(a => a.id), ['MOB', 'FND', 'STR', 'HO', 'NEW1'], 'order: template then added');
eq(out.activities.find(a => a.id === 'FND').dur, 20, 'duration updated');
eq(out.activities.find(a => a.id === 'NEW1').preds, [{ id: 'STR', type: 'FS', lag: 0 }], 'added row pred X9 mapped to template id STR');
ok(out.activities.find(a => a.id === 'STR').preds[0].id === 'FND', 'matched row keeps template logic when file logic maps to same');
ok(base().activities[1].dur === 15, 'input project is not mutated');
const again = applyMerge(base(), mergePlan(base(), file));
ok(JSON.stringify(again) === JSON.stringify(out), 'deterministic');

console.log('logic from the file replaces template logic (mapped through matches)');
file = { activities: [A('A1', 'Mobilise', 'Prelim', 5), A('A2', 'Foundations', 'Sub', 15, [{ id: 'A1', type: 'SS', lag: 2 }])] };
const o2 = applyMerge(base(), mergePlan(base(), file));
eq(o2.activities.find(a => a.id === 'FND').preds, [{ id: 'MOB', type: 'SS', lag: 2 }], 'file link SS+2 on mapped ids');

console.log('options and warnings');
file = { activities: [A('Q1', 'Landscaping', 'Ext', 10, ['GHOST'])] };
plan = mergePlan(base(), file, { keepUnmatched: false });
eq(plan.dropped.sort(), ['FND', 'HO', 'MOB', 'STR'], 'keepUnmatched false drops template rows');
ok(plan.warnings.some(w => w.kind === 'missing_pred' && w.id === 'Q1' && w.pred === 'GHOST'), 'unknown predecessor is a warning');
const o3 = applyMerge(base(), plan);
eq(o3.activities.map(a => a.id), ['Q1'], 'only the file row remains');
eq(o3.activities[0].preds, [], 'unknown predecessor removed, not kept dangling');
file = { activities: [A('D', 'Dup', 'W', 1), A('D', 'Dup2', 'W', 2)] };
ok(mergePlan(base(), file).warnings.some(w => w.kind === 'duplicate_file_id' && w.id === 'D'), 'duplicate id in file is a warning; second row skipped');
file = { activities: [A('NEW', 'Roofing', 'Super', 'x')] };
ok(mergePlan(base(), file).warnings.some(w => w.kind === 'bad_duration' && w.id === 'NEW'), 'non-integer duration is reported');
ok(mergePlan(base(), { activities: [A('ID', 'foundation', 'Sub', 9)] }).matched.length === 0, 'fuzzy off: near name does not match');
ok(mergePlan(base(), null).counts.added === 0 && mergePlan(base(), {}).warnings.length === 0, 'empty input gives the empty plan');

console.log('cycle check after apply is the caller job: merge reports a loop it creates');
file = { activities: [A('MOB', 'Mobilise', 'Prelim', 5, ['HO'])] };
ok(mergePlan(base(), file).warnings.some(w => w.kind === 'loop'), 'file logic that closes a loop is a warning');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
