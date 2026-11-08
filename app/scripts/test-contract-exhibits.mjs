// Contract tab Exhibit A scope view + Exhibit C live run (CT-07). Synthetic data, hand-computed numbers.
import { packForForm, seedScope, scopeCoverage, validateScope, filterScope, scopeCsv, RESPONSIBILITY } from '../src/analysis/contract/scopeView.js';
import { factsFromProject, packFor } from '../src/analysis/contract/exhibitCRun.js';
import { autoChecks, manualChecks, checkSummary, submissionCalendar } from '../src/analysis/xlg/excChecks.js';
import { exhibitCFor } from '../src/analysis/contract/scheduleReq.js';

let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

// ---- Exhibit A
const s = seedScope('building');
eq('seed from pack', [s.items.length > 2, s.items[0].responsibility !== undefined, s.items[0].wbs, s.general.deliverables.split('\n').length], [true, true, '', 2]);
eq('pack for form', [packForForm('epci-lstk'), packForForm('nope')], ['offshore-oil-gas', null]);
eq('unknown pack', seedScope('nope'), null);
const items = [
  { id: 'A1', name: 'Piling', responsibility: 'contractor', wbs: 'T10' },
  { id: 'A2', name: 'Permits', responsibility: 'employer', wbs: '' },
  { id: 'A3', name: 'Fit-out', responsibility: 'shared', wbs: 'GONE' },
  { id: 'A4', name: 'Handover', responsibility: 'contractor', wbs: 'T20' },
];
const cov = scopeCoverage(items, ['T10', 'T20', 'T30']);
eq('coverage', cov, { total: 4, linked: 2, unlinked: ['A2'], broken: ['A3'] });
eq('coverage empty', scopeCoverage([], []), { total: 0, linked: 0, unlinked: [], broken: [] });
eq('filter', filterScope(items, 'contractor').map((i) => i.id), ['A1', 'A4']);
eq('filter all', filterScope(items, '').length, 4);
eq('validate ok', validateScope(items), []);
eq('validate bad', validateScope([{ id: 'A1', name: '', responsibility: 'x' }, { id: 'A1', name: 'n', responsibility: 'shared' }, { id: '', name: 'n', responsibility: 'shared' }]),
  [{ path: 'items[0].name', code: 'required' }, { path: 'items[0].responsibility', code: 'enum' }, { path: 'items[1].id', code: 'duplicate' }, { path: 'items[2].id', code: 'required' }]);
eq('csv escaping', scopeCsv([{ id: 'A1', name: 'Pile, "deep"', deliverables: 'd', interfaces: '', exclusions: '', responsibility: 'shared', wbs: 'T10' }]).split('\n'),
  ['id,name,deliverables,interfaces,exclusions,responsibility,wbs', 'A1,"Pile, ""deep""",d,,,shared,T10']);
eq('responsibility list', RESPONSIBILITY, ['contractor', 'employer', 'shared']);

// ---- Exhibit C: facts from a tiny project
const mk = (id, preds, wbs, extra) => ({ id, name: id, dur: 5, preds: preds.map((p) => ({ id: p })), wbs, kind: 'Task', ...extra });
const project = {
  dataDate: 10, calendars: { wd5: { week: [1, 1, 1, 1, 1, 0, 0] }, all7: { week: [1, 1, 1, 1, 1, 1, 1] } },
  activities: [mk('A', [], 'P / S / Z / L4'), mk('B', ['A'], 'P / S / Z / L4'), mk('C', ['B'], 'P / S'), mk('D', ['C'], '')],
};
const cpm = { TF: { A: 0, B: 0, C: 0, D: 4 }, FF: { A: 0, B: 0, C: 0, D: 4 } };
const f = factsFromProject(project, cpm);
eq('facts calendars', f.calendars, [{ name: 'wd5', days: 5 }, { name: 'all7', days: 7 }]);
eq('facts critical', f.critical, { count: 3, method: 'longest path (total float 0)' });
eq('facts openEnds', f.openEnds, { noSucc: 1, noPred: 1 });
eq('facts wbs', [f.wbs.levels, f.wbs.withoutL4, f.rollup], [4, 2, { coded: 3, of: 4 }]);
eq('facts floats', f.floats, { free: true, total: true });
eq('facts timeBasis', f.timeBasis, { unit: 'day', hourOnly: 0 });
eq('facts no cpm', factsFromProject(project, null).critical, undefined);
eq('facts do not guess file/lookAhead', ['file' in f, 'lookAhead' in f], [false, false]);

// ---- pack: checks run against the facts; overrides reach the text; evidence + ticks merge
const ct01 = { agreement: { form: 'fidic-silver-2017', commencementDate: '2026-01-01' }, scheduleReq: { baselineDueDays: 42 }, exhibitC: { evidence: { 'EC-10': [{ name: 'baseline.pdf', by: 'p', at: '2026-02-01' }] }, ticks: { 'EC-10': { by: 'p', at: '2026-02-02' } }, subs: { 'S-01': { submitted: '2026-02-10' } } } };
const pack = packFor(ct01, project, cpm, '2026-02-20');
const auto = autoChecks(pack), man = manualChecks(pack), sub = submissionCalendar(pack);
eq('auto wbs fails (2 without L4)', auto.find((c) => c.id === 'EC-01').result, 'fail');
eq('auto critical passes', auto.find((c) => c.id === 'EC-05').result, 'pass');
eq('auto native open (no file fact)', auto.find((c) => c.id === 'EC-08').result, 'open');
eq('auto openEnds warn', auto.find((c) => c.id === 'EC-06').result, 'warn');
eq('override in text', man.find((c) => c.id === 'EC-10').req.includes('within 42 days'), true);
eq('manual EC-10 passes with evidence+tick', man.find((c) => c.id === 'EC-10').result, 'pass');
eq('manual EC-11 open', man.find((c) => c.id === 'EC-11').result, 'open');
eq('summary', checkSummary([...auto, ...man]), { pass: 5, warn: 2, fail: 1, open: 6, total: 14 });
// ED 2026-01-01 + 42 = 2026-02-12; submitted 2026-02-10 -> submitted
eq('submission S-01 submitted', sub.find((x) => x.id === 'S-01').status, 'submitted');
eq('submission S-01 due', sub.find((x) => x.id === 'S-01').due, '2026-02-12');
eq('no ED = no submissions', packFor({ agreement: { form: 'fidic-silver-2017' } }, project, cpm, '2026-02-20').submissions, []);
eq('no form', packFor({ agreement: { form: '' } }, project, cpm, '2026-02-20'), null);
eq('default (no override) equals exhibitCFor', exhibitCFor('reimbursable').auto.length, 9);

console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
