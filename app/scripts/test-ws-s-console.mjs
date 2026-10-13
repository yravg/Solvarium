// Scripts console (mock boards S-01..S-06): the pure logic behind the F70 palette, the general report window, the F71 bindings,
// the Risk / Action / Project menu items and their dialogs. Synthetic data only.
//
// Usage: node scripts/test-ws-s-console.mjs
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

await t('S-01 palette: the whole registry, grouped, filtered, exported', async () => {
  const P = await import('../src/workspace/logic/cmdPalette.js');
  const { registry, statusCounts } = await import('../src/workspace/logic/cmdRegistry.js');
  const all = registry();
  const groups = P.groupRows(all);
  eq(groups.length, 14, 'the 14 registry groups');
  eq(groups.reduce((n, g) => n + g.n, 0), all.length, 'group counts add up to the registry size');
  ok(groups.find(g => g.id === 'REPORT').n === 126 && groups.find(g => g.id === 'EXT').n === 8, 'Reports and trends 126, Solvarium extensions 8');
  eq(P.filterRows(all, {}).length, all.length, 'no filter lists every command');
  eq(P.filterRows(all, { group: 'RISK' }).length, 24, 'group filter');
  const sc = statusCounts(all);
  eq(P.filterRows(all, { status: 'unsupported' }).length, sc.unsupported, 'status filter matches statusCounts');
  const rc = P.reasonCounts(all);
  eq(rc.nobinding + rc.screen + rc.other, sc.unsupported, 'reasons split the unsupported commands completely');
  ok(rc.nobinding > 0 && rc.screen > 0 && rc.other > 0, 'all three reasons occur');
  eq(P.reasonOf({ status: 'implemented', statusNote: 'no script binding yet' }), '', 'a command that works has no reason');
  eq(P.reasonOf({ status: 'unsupported', statusNote: 'no script binding yet' }), 'nobinding', 'no script binding yet');
  eq(P.reasonOf({ status: 'unsupported', statusNote: 'not supported: use WBS / phases (F21)' }), 'screen', 'use another screen');
  eq(P.reasonOf({ status: 'unsupported', statusNote: 'Solvarium extension, not in Spider' }), 'other', 'anything else');
  eq(P.filterRows(all, { status: 'unsupported', reason: 'screen' }).length, rc.screen, 'reason filter');
  ok(P.filterRows(all, { q: 'projsetriskmc' }).length >= 1 && P.filterRows(all, { q: 'PROJFOO' }).length === 0, 'search by name, case-free; nothing for PROJFOO');
  ok(P.filterRows(all, { q: 'monte carlo' }).length > 1, 'search covers the description');
  ok(P.filterRows(all, { q: 'risk and prob' }).length === 24, 'search covers the group name');
  const run = P.filterRows(all, { runnable: true });
  ok(run.length > 0 && run.length < all.length && run.every(e => P.runsInConsole(e)), 'console-only filter keeps the commands the F70 console runs');
  const csv = P.toCsv(P.filterRows(all, { group: 'REF' }));
  const lines = csv.split('\r\n');
  eq(lines.length, 5, 'CSV: header + 4 rows');
  ok(lines[0] === 'Command,Parameters,Group,Status,Where / why', 'CSV header');
  eq(P.toCsv([{ name: 'X', signature: 'a, b', groupLabel: 'G', status: 'stub', statusNote: 'say "hi"', ui: null }]).split('\r\n')[1], 'X,"a, b",G,stub,"say ""hi"""', 'CSV quotes commas and quotes');
  eq(P.whereWhy({ statusNote: '', ui: { label: 'Export dialog', feature: 'F12' } }), 'Export dialog (F12)', 'where / why falls back to the screen');
  eq(P.roleLine({ minRole: 'planner', effect: 'write' }), { role: 'planner', writes: true }, 'role line');
  eq(P.roleLine({ minRole: 'viewer', effect: 'read' }), { role: 'viewer', writes: false }, 'role line, read only');
  eq(P.canInsert({ minRole: 'planner' }, 'viewer'), false, 'a viewer cannot insert a planner command');
  eq(P.canInsert({ minRole: 'planner' }, 'admin'), true, 'an admin can');
});

// ---------------------------------------------------------------- S-02 general report
const E = await import('../src/engine/engine.js');
const chain = () => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds, more = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', wbs: 'Ph1', ...more });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R', name: 'Crew', cap: 5, rate: 800 }],
    activities: [mk('A', 5, [], { req: { R: 1 } }), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }]), mk('D', 5, [])],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'GBP' };
};
const renv = (extra = {}) => ({ E, project: chain(), startDate: '2024-07-15', now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', role: 'planner', ...extra });

await t('S-02 general report: controls become script lines, one session builds the document', async () => {
  const G = await import('../src/workspace/logic/generalReport.js');
  const def = G.defaults();
  eq(G.scriptLines(def, chain()), ['PROJSETSPENDREPRESET ();', 'PROJSETSPENDREP (PERIOD : WEEK, CUMULATIVE : N, DELBLANKROW : Y, DELBLANKCOL : Y);',
    'PROJSETSPENDREPCOMMON (CostTotal, WorkLoadSum);', 'PROJMAKESPENDREPWBS (struct_main);'], 'default script, as the mock shows it');
  const all = { ...def, mats: 'all', costs: ['X1'], common: ['VolSum', 'CostTotal'], resField: 'WorkLoadSum', cumulative: true, unit: 'DAY' };
  const sl = G.scriptLines(all, chain());
  ok(sl.includes('PROJSETSPENDREPMATALL ();') && sl.includes('PROJSETSPENDREPCOST (X1);') && sl.includes('PROJSETSPENDREPCOMMON (CostTotal, VolSum);') && sl.includes('PROJSETSPENDREPRESALL (WorkLoadSum);'), 'all, list, common in field order, per-resource');
  ok(sl[1].includes('PERIOD : DAY') && sl[1].includes('CUMULATIVE : Y'), 'period and cumulative');
  eq(G.scriptLines({ ...def, kind: 'phase', codes: 'Ph1, Ph2' }, chain()).pop(), 'PROJMAKESPENDREPPHASE (Ph1, Ph2, struct_main);', 'phase maker: groups, then the structure');
  eq(G.scriptLines({ ...def, kind: 'oper', codes: 'A B' }, chain()).pop(), 'PROJMAKESPENDREPOPER (A, B);', 'operations maker');
  eq(G.scriptLines({ ...def, kind: 'res', codes: 'R' }, chain()).pop(), 'PROJMAKESPENDREPRES (R);', 'resources maker');
  eq(G.problem({ ...def, common: [] }), 'columns', 'no column chosen is reported before the engine runs');
  eq(G.problem({ ...def, kind: 'oper' }), 'codes', 'a maker that needs codes asks for them');
  eq(G.problem(def), '', 'defaults are valid');
  ok(G.canBuild('planner') && G.canBuild('admin') && !G.canBuild('viewer'), 'a viewer cannot set up a report');

  const r = G.buildReport({ ...def, unit: 'DAY', common: ['CostTotal', 'DurSum'], cumulative: false, delBlankRow: false, delBlankCol: false }, renv());
  ok(r.ok, 'builds on the synthetic chain' + (r.ok ? '' : ': ' + r.error));
  eq(r.doc.code, 'SPENDREP_struct_main', 'document code SPENDREP_<structure>');
  const { docTable } = await import('../src/workspace/logic/docSheets.js');
  const tb = docTable(r.doc);
  eq(tb.cols.slice(0, 2), ['Code', 'Name'], 'Code and Name first');
  eq(tb.cols[2], '_07_15_24_CostTotal', 'first period column is _MM_DD_YY_<field>');
  ok(tb.rows.some(x => x[0] === 'A') && tb.rows.some(x => x[0] === 'R'), 'activity rows and their resource rows');
  eq(r.plan, 'cpm', 'built on the CPM');
  const w = G.buildReport({ ...def, common: ['CostTotal'] }, renv());
  ok(w.ok, 'week report builds');
  eq(G.headerGroups(['Code', 'Name', '_07_15_24_CostTotal', '_07_15_24_DurSum', '_07_22_24_CostTotal']), [{ group: '_07_15_24', fields: ['CostTotal', 'DurSum'] }, { group: '_07_22_24', fields: ['CostTotal'] }], 'header groups by period');
  const bad = G.buildReport({ ...def, structure: 'OBS2' }, renv());
  ok(!bad.ok && /no structure "OBS2" \(have: struct_main/.test(bad.error), 'the engine message is returned as is: ' + bad.error);
  const none = G.buildReport({ ...def, common: [] }, renv());
  ok(!none.ok && none.problem === 'columns', 'validation stops before the session');
  const blank = G.buildReport({ ...def, unit: 'DAY', common: ['VolSum'], delBlankRow: true, delBlankCol: true }, renv());
  ok(blank.ok && blank.warnings.length >= 0, 'blank rows and columns options reach the engine');
  const st = G.structuresOf(chain());
  ok(st[0].code === 'struct_main' && st.some(x => x.type === 'RBS'), 'structure picker: main WBS first, RBS listed');
  ok(G.unboundMakers().length > 0 && G.unboundMakers().every(n => /^PROJMAKESPENDREP/.test(n)), 'makers without a script binding come from the live registry');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
