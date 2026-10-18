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

await t('S-02 general report: date range, plan / actual, DEPT / PROJ / MAT makers, USERFIELDS behind its switch', async () => {
  const G = await import('../src/workspace/logic/generalReport.js');
  const ST = await import('../src/workspace/logic/structures.js');
  const { docTable } = await import('../src/workspace/logic/docSheets.js');
  const def = G.defaults();
  eq([def.plan, def.actual, def.range, def.from, def.to], [true, true, false, '', ''], 'plan and actual on, no date range by default');
  eq(G.KINDS, ['struct', 'phase', 'dept', 'oper', 'proj', 'mat', 'res'], 'the makers bound in the engine are offered');
  eq([G.KEPT, def.userFields], [[], false], 'nothing is kept any more; USERFIELDS is a switch, off by default');
  eq(G.scriptLines({ ...def, plan: true, actual: true, range: false, from: '2024-07-17', to: '2024-07-18' }, chain())[1], 'PROJSETSPENDREP (PERIOD : WEEK, CUMULATIVE : N, DELBLANKROW : Y, DELBLANKCOL : Y);', 'options at their defaults leave the script unchanged (the dates are ignored while the range is off)');
  eq(G.scriptLines({ ...def, range: true, from: '2024-07-17', to: '2024-07-18', actual: false }, chain())[1],
    'PROJSETSPENDREP (PERIOD : WEEK, FROMTO : Y, DATEFROM : 2024-07-17, DATETO : 2024-07-18, CUMULATIVE : N, ACTUAL : N, DELBLANKROW : Y, DELBLANKCOL : Y);', 'range and actual reach the script in the engine order');
  eq(G.scriptLines({ ...def, range: true, from: '2024-07-17', plan: false }, chain())[1], 'PROJSETSPENDREP (PERIOD : WEEK, FROMTO : Y, DATEFROM : 2024-07-17, CUMULATIVE : N, PLAN : N, DELBLANKROW : Y, DELBLANKCOL : Y);', 'one bound only: the other is left out');
  eq(G.scriptLines({ ...def, kind: 'dept', codes: 'OBS1', structure: 'struct_obs1' }, chain()).pop(), 'PROJMAKESPENDREPDEPT (OBS1, struct_obs1);', 'departments maker: codes, then the OBS');
  eq(G.scriptLines({ ...def, kind: 'proj', codes: 'P' }, chain()).pop(), 'PROJMAKESPENDREPPROJ (P);', 'projects maker');
  eq(G.scriptLines({ ...def, kind: 'mat', codes: 'M1 M2' }, chain()).pop(), 'PROJMAKESPENDREPMAT (M1, M2);', 'materials maker');
  eq(G.problem({ ...def, range: true }), 'range', 'a range with no date');
  eq(G.problem({ ...def, range: true, from: '2024-07-20', to: '2024-07-18' }), 'range', 'a range that ends before it starts');
  eq(G.problem({ ...def, range: true, to: '2024-07-18' }), '', 'one bound is enough');
  eq(G.problem({ ...def, plan: false, actual: false }), 'plan_actual', 'plan and actual both off');
  eq(G.problem({ ...def, kind: 'proj' }), 'codes', 'projects need a code');
  eq(G.problem({ ...def, kind: 'mat', codes: 'M1' }), 'mat_cols', 'a materials report needs a material column');
  eq(G.problem({ ...def, kind: 'mat', codes: 'M1', mats: 'all' }), '', 'a materials report with material columns is valid');
  eq(G.problem({ ...def, kind: 'dept', codes: 'OBS1' }, chain()), 'obs', 'departments need an OBS structure in the project');
  eq(G.structuresOf(chain(), 'dept'), [], 'no OBS, nothing to pick for departments');
  let p = ST.addStructure(chain(), { name: 'Org', type: 'OBS' }).project;
  p = ST.addNode(p, 'struct_obs1', { name: 'Team 1' }).project;
  p = ST.assignMember(ST.assignMember(p, 'struct_obs1', 'A', 'OBS1').project, 'struct_obs1', 'B', 'OBS1').project;
  eq(G.structuresOf(p, 'dept').map(s => s.code), ['struct_obs1'], 'departments follow the OBS structures only');
  eq(G.problem({ ...def, kind: 'dept', codes: 'OBS1' }, p), '', 'with an OBS the departments report is valid');
  const rows = (d, project) => { const r = G.buildReport({ unit: 'DAY', ...d }, renv({ project })); return { r, tab: r.ok ? docTable(r.doc) : null }; };
  const dept = rows({ ...def, kind: 'dept', codes: 'OBS1', structure: 'struct_obs1', common: ['DurSum'] }, p);
  ok(dept.r.ok && dept.tab.rows.map(x => x[0])[0] === 'OBS1', 'departments report builds through the session' + (dept.r.ok ? '' : ': ' + dept.r.error));
  const pj = rows({ ...def, kind: 'proj', codes: p.key, common: ['DurSum'] }, p);
  ok(pj.r.ok && pj.tab.rows[0][0] === p.key, 'projects report builds for the open project' + (pj.r.ok ? '' : ': ' + pj.r.error));
  ok(!rows({ ...def, kind: 'proj', codes: 'ZZ' }, p).r.ok, 'a project that is not open is the engine error, shown as is');
  const all = rows({ ...def, common: ['DurSum'], unit: 'DAY' }, p), cut = rows({ ...def, common: ['DurSum'], unit: 'DAY', range: true, from: '2024-07-17', to: '2024-07-18' }, p);
  eq(cut.tab.cols.slice(2), ['_07_17_24_DurSum', '_07_18_24_DurSum'], 'the date range keeps only its days');
  ok(all.tab.cols.length > cut.tab.cols.length, 'the report without a range has more columns');
  const only = rows({ ...def, common: ['DurSum'], unit: 'DAY', plan: false }, { ...p, dataDate: 5, activities: p.activities.map(a => (a.id === 'A' ? { ...a, status: 'Complete', actStart: 0, actFinish: 5 } : a)) });
  ok(only.r.ok && only.tab.cols.slice(2).every(c => /^_07_(1[5-9])_24/.test(c)), 'plan off: only the days before the data date');
  // ASSUMED: USERFIELDS has no Spider evidence on how user fields spread over periods, so the window never sends it
  ok(!G.scriptLines({ ...def, kind: 'struct' }, chain()).join('\n').includes('USERFIELDS'), 'the window never sends USERFIELDS');
  ok(G.unboundMakers().every(n => !/^PROJMAKESPENDREP(DEPT|PROJ|MAT)$/.test(n)), 'the three new makers are no longer listed as unbound');
});

// ---------------------------------------------------------------- S-03 script bindings
await t('S-02 general report: row kinds, period header, period estimate, saved result', async () => {
  const G = await import('../src/workspace/logic/generalReport.js');
  const r = G.buildReport({ ...G.defaults(), unit: 'DAY', common: ['CostTotal'], delBlankRow: false, delBlankCol: false }, renv());
  const { docTable } = await import('../src/workspace/logic/docSheets.js');
  const tb = docTable(r.doc), kinds = G.rowKinds(chain(), tb.rows);
  eq(kinds.length, tb.rows.length, 'one kind per row');
  ok(tb.rows.every((x, i) => (x[0] === 'R') === (kinds[i] === 'res') && (['A', 'B', 'C', 'D'].includes(x[0])) === (kinds[i] === 'act')), 'activity rows are act, the resource under an activity is res');
  ok(kinds.some(k => k === 'node'), 'a group row is a node: ' + kinds.join());
  eq(G.rowKinds(chain(), [['A', 'x'], ['R', 'y'], ['Ph1', 'z'], ['R', 'w']]), ['act', 'res', 'node', 'node'], 'a resource code counts as a resource row only right under an activity that uses it');
  eq(G.periodLabel('_01_19_26'), '19 JAN 26', 'period header reads like the mock: day, month, year');
  eq(G.periodLabel('Other'), 'Other', 'any other group name is left as it is');
  eq(G.periodCount('WEEK', '2024-07-15', 14), 2, 'two weeks of plan = 2 periods');
  eq(G.periodCount('DAY', '2024-07-15', 5), 5, 'five days = 5 periods');
  eq(G.periodCount('WEEK', '2024-07-15', undefined), null, 'no plan length: no estimate, the window drops the number');
  const docs = [{ code: 'X1' }, { code: 'SPENDREP_struct_main' }, { code: 'SPENDREP_old' }];
  eq((G.savedReport(docs) || {}).code, 'SPENDREP_struct_main', 'the saved result document is the first SPENDREP_ one');
  eq(G.savedReport([{ code: 'X1' }]), null, 'none saved: null');
});

await t('S-03 bindings: model, role rules, loop guard, matching, dispatcher', async () => {
  const B = await import('../src/workspace/logic/scriptBindings.js');
  const lib = [{ id: 'check', name: 'check_floats', text: 'PROJCALCSCHED ();' }, { id: 'recalc', name: 'recalc_and_report', text: 'SM_SETDUR (A, 7);\nPROJCALCSCHED ();' }, { id: 'rates', name: 'load_rates', text: 'SM_SETDUR (B, 5);' }];
  const mk = (p) => B.newBinding({ name: 'b', script: 'check', ...p });
  const codes = (b, o = {}) => B.validate(b, { scripts: lib, bindings: [], role: 'admin', ...o }).map(x => x.code);
  eq(B.scriptFacts('PROJCALCSCHED ();').writes, false, 'a calculation runs on a copy: read-only');
  eq(B.scriptFacts('SM_SETDUR (A, 7);').writes, true, 'a duration edit writes');
  eq(B.scriptFacts('NOTACOMMAND ();').writes, true, 'an unknown command counts as writing');
  eq(B.scriptFacts('this is ( not a script').writes, true, 'a script that does not parse counts as writing');
  eq(codes(mk({})), [], 'a read-only script after calc is fine');
  eq(codes(mk({ script: '' })), ['script'], 'pick a script first');
  eq(codes(mk({ script: 'gone' })), ['script_missing'], 'a deleted script is reported');
  eq(codes(mk({ script: 'recalc' })), ['loop'], 'a writing script after plan calculated would loop');
  eq(B.validate(mk({ script: 'recalc' }), { scripts: lib, bindings: [], role: 'admin' })[0].path, ['b', 'b'], 'the loop names its path, ending where it began');
  eq(codes(mk({ script: 'recalc', trigger: 'win_open', where: 'window:F37' })), [], 'a writing script on a window event does not loop');
  eq(codes(mk({ script: 'rates', trigger: 'baseline_after' })), [], 'baseline events are not caused by any script');
  const a = mk({ id: 'a', name: 'A', script: 'rates', trigger: 'calc_before' }), b2 = mk({ id: 'b', name: 'B', script: 'rates', trigger: 'calc_after' });
  ok(B.findLoop(a, [b2], lib) !== null, 'two bindings that write on calc events fire each other: loop found');
  eq(B.findLoop(mk({ id: 'c', script: 'check' }), [b2], lib), null, 'a read-only candidate is no loop');
  eq(codes(mk({ script: 'recalc', enabled: false })), [], 'a disabled binding is not checked for loops (it never fires)');
  eq(codes(mk({ mode: 'silent' })), [], 'silent is fine for a read-only script, admin');
  eq(codes(mk({ mode: 'silent' }), { role: 'planner' }), ['silent_role'], 'silent is admin only');
  eq(codes(mk({ mode: 'silent', script: 'rates', trigger: 'win_open' })), ['silent_write'], 'silent is off for a script that writes');
  eq(codes(mk({}), { role: 'viewer' }), ['role_edit'], 'a viewer cannot edit bindings');
  eq(codes(mk({ trigger: 'menu', where: 'reports', arg: 'Monthly pack' }), { role: 'planner' }), ['role_admin'], 'a menu item needs admin');
  eq(codes(mk({ trigger: 'menu', where: 'reports', arg: '' })), ['menu_label'], 'a menu item needs a label');
  eq(codes(mk({ trigger: 'menu', where: 'nowhere', arg: 'x' })), ['where'], 'a menu item needs one of the menu groups');
  eq(codes(mk({ trigger: 'key', arg: 'R' })), ['key_combo'], 'a key needs Ctrl or Alt');
  eq(codes(mk({ trigger: 'key', arg: 'ctrl + shift + r' })), [], 'a key combo is normalised before it is checked');
  eq(codes(mk({ trigger: 'win_open', where: 'F37' })), ['where'], 'a window is written window:Fnn');
  eq(B.normCombo('ctrl+shift+r'), 'Ctrl+Shift+R', 'combo order is fixed');
  eq(B.comboOf({ ctrlKey: true, shiftKey: true, key: 'r' }), 'Ctrl+Shift+R', 'a keydown event gives the same form');
  eq(B.rowState(mk({}), lib), 'on', 'row state on'); eq(B.rowState(mk({ enabled: false }), lib), 'off', 'row state off'); eq(B.rowState(mk({ script: 'x' }), lib), 'missing', 'row state script missing');

  const list = [mk({ id: '1', trigger: 'calc_after' }), mk({ id: '2', trigger: 'win_open', where: 'window:F37' }), mk({ id: '3', trigger: 'win_open' }), mk({ id: '4', trigger: 'calc_after', enabled: false }),
    mk({ id: '5', trigger: 'key', arg: 'Ctrl+Shift+R' }), mk({ id: '6', trigger: 'menu', where: 'reports', arg: 'Monthly pack' }), mk({ id: '7', trigger: 'calc_after', where: 'project:Bridge' })];
  const ids = (ev) => B.matching(list, ev).map(x => x.id);
  eq(ids({ trigger: 'calc_after', project: 'Bridge' }), ['1', '7'], 'calc: any plan and the named project; the disabled one never fires');
  eq(ids({ trigger: 'calc_after', project: 'Other' }), ['1'], 'calc on another project');
  eq(ids({ trigger: 'win_open', window: 'F37' }), ['2', '3'], 'window opened: the named window and any window');
  eq(ids({ trigger: 'win_open', window: 'F12' }), ['3'], 'another window');
  eq(ids({ trigger: 'key', key: 'ctrl+shift+r', window: 'F10' }), ['5'], 'key combo');
  eq(ids({ trigger: 'menu', menu: 'reports', label: 'Monthly pack' }), ['6'], 'menu item');

  const guard = B.createGuard(), seen = [];
  const out = B.fire({ trigger: 'calc_after', project: 'Bridge' }, { bindings: list, guard, run: (x) => { seen.push(x.id); const inner = B.fire({ trigger: 'calc_after', project: 'Bridge' }, { bindings: list, guard, run: () => { seen.push('inner'); return {}; } }); seen.push(inner[0].status); return { exit: 0 }; } });
  eq(seen, ['1', 'busy', '7', 'busy'], 'an event raised while a binding runs is dropped (the guard is always on)');
  ok(out.length === 2 && out.every(r => r.status === 'ran') && guard.busy === false, 'both ran, the guard is released');
  const failing = B.fire({ trigger: 'calc_after' }, { bindings: [mk({ id: 'x' })], guard, run: () => { throw new Error('boom'); } });
  ok(failing[0].status === 'error' && failing[0].message === 'boom' && guard.busy === false, 'a failing run is reported and the guard is released');
});

await t('S-03 bindings: a run is a proposal on a copy', async () => {
  const B = await import('../src/workspace/logic/scriptBindings.js');
  const P = chain(), env = { E, project: P, startDate: '2024-07-15', now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', role: 'planner' };
  const w = B.runProposal(B.newBinding({}), { id: 'w', text: 'SM_SETDUR (A, 9);' }, env);
  ok(w.exit === 0 && w.changed === 1 && w.rows[0].id === 'A' && w.rows[0].after === 9, 'a duration edit comes back as one proposed row: ' + JSON.stringify(w.rows));
  eq(P.activities.find(a => a.id === 'A').dur, 5, 'the open project is untouched');
  const r = B.runProposal(B.newBinding({}), { id: 'r', text: 'PROJCALCSCHED ();' }, env);
  ok(r.exit === 0 && r.changed === 0, 'a read-only script proposes nothing');
  const bad = B.runProposal(B.newBinding({}), { id: 'b', text: 'SM_SETDUR (NOPE, 9);' }, env);
  ok(bad.exit === 2 && /NOPE/.test(bad.message), 'a failed run: exit 2 and the engine message: ' + bad.message);
  const ev = B.runProposal(B.newBinding({}), { id: 'e', text: 'PROJCALCSCHED ();' }, { ...env, macros: { X: '1' } }, { trigger: 'win_open', window: 'F37' });
  eq(ev.exit, 0, 'event macros are passed to the session');
});

await t('S-03 bindings: bound menu items and the key / event hooks', async () => {
  const { buildMenuBar } = await import('../src/workspace/logic/menuBar.js');
  const base = { t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'admin', windows: [], panels: {}, tab: 'gantt' };
  const item = (bar, g, key) => bar.find(x => x.id === g).items.find(i => i.key === key);
  const bound = [{ id: 'q1', where: 'reports', arg: 'Monthly pack' }, { id: 'q2', where: 'reports', arg: 'Weekly pack' }, { id: 'q3', where: 'risk', arg: 'Risk pack' }];
  const bar = buildMenuBar({ ...base, bound });
  const rep = bar.find(x => x.id === 'reports').items;
  ok(rep[rep.length - 2].key === 'bind:q1' && rep[rep.length - 1].key === 'bind:q2' && rep[rep.length - 2].sep === true && !rep[rep.length - 1].sep, 'bound items close their own menu; the first one is set off by a separator');
  ok(item(bar, 'risk', 'bind:q3').label === 'Risk pack' && item(bar, 'risk', 'bind:q3').act.do === 'binding' && item(bar, 'risk', 'bind:q3').act.menu === 'risk', 'a bound item runs the binding action with its menu and label');
  ok(item(buildMenuBar({ ...base, role: 'viewer', bound }), 'risk', 'bind:q3').disabled === true, 'a viewer sees a bound item off, with the reason');
  eq(buildMenuBar(base).map(g => g.items.length), buildMenuBar({ ...base, bound: [] }).map(g => g.items.length), 'no bound items: the menu bar is unchanged');
  const { wsWindowActions: W } = await import('../src/state/wsWindows.js');
  const app = { project: { ext: { F71: { bindings: [{ id: 'k', trigger: 'key', arg: 'Ctrl+Alt+K', enabled: true }, { id: 'off', trigger: 'key', arg: 'Ctrl+Alt+L', enabled: false }] } }, activities: [] }, state: { ws: null }, calls: [], wsBind(ev) { this.calls.push(ev); } };
  let stopped = 0;
  const key = (k, mods = {}) => W.wsBindKey.call(app, { key: k, ctrlKey: true, altKey: true, preventDefault() { stopped++; }, ...mods });
  ok(key('k') === true && stopped === 1 && app.calls[0].trigger === 'key' && app.calls[0].key === 'Ctrl+Alt+K', 'a bound key combination is taken and raised as an event');
  ok(key('l') === false && key('k', { altKey: false }) === false && W.wsBind.call({ project: { ext: {} } }, { trigger: 'win_open' }) === null, 'a disabled binding, another combination, or a project without bindings: nothing happens');
});

await t('S-04 risk results: state, set values, import, delete, set to version', async () => {
  const RM = await import('../src/workspace/logic/riskMenu.js');
  const R = await import('../src/workspace/logic/riskResults.js');
  const S = await import('../src/workspace/logic/riskScenarios.js');
  const p0 = chain();
  eq(RM.riskState(p0), { runs: 0, trends: 0, opt: false, pes: false, scen: false, impact: 0, stored: 0 }, 'a fresh project stores no risk result');
  eq(RM.riskState(null).stored, 0, 'no project: nothing stored');
  const run = (extra = {}) => ({ at: '2026-01-14T10:00:00.000Z', iterations: 1000, p: { 10: 11, 50: 13, 80: 15, 90: 17 }, cost: { 50: 4100, 80: 4300 },
    inputs: { settings: {}, inputs: { A: { o: 4, ml: 5, p: 9, dist: 'tri' }, B: { o: 3, ml: 4, p: 6, dist: 'tri' } } }, ...extra });
  const pr = { ...p0, ext: { F66: { runs: [run(), run({ iterations: 500 })], trends: [] }, F63: { fixed: { x: 1 }, trends: [] } } };
  eq(RM.riskState(pr), { runs: 2, trends: 0, opt: false, pes: false, scen: false, impact: 1, stored: 2 }, 'two runs and fixed targets count as two stored result sets');
  // set project values from Monte Carlo
  eq(R.percentilesOf(run()), [50, 80, 90], 'P50 / P80 / P90 offered when the run has them');
  eq(R.percentilesOf(run({ p: { 50: 13 } })), [50], 'only the percentiles the run holds');
  const m = R.valuesModel(pr, run(), 80, '2024-07-15');
  eq(m.rows.map(r => [r.key, r.now, r.mc, r.change]), [['finish', '2024-07-26', '2024-07-29', 3], ['duration', 12, 15, 3], ['cost', 4000, 4300, 300]], 'Now vs From MC: finish date, duration (working days), cost');
  ok(Math.abs(m.rows[2].pct - 7.5) < 1e-9 && m.refused === null, 'cost change in percent; a finish after the data date is not refused');
  eq(R.valuesModel({ ...pr, dataDate: 20 }, run(), 80, '2024-07-15').refused, 'before_dd', 'a Monte Carlo finish before the data date is refused');
  eq(R.valuesModel(pr, run(), 90, '2024-07-15').rows[2].mc, null, 'a percentile without a stored cost shows no cost');
  const a = R.applyValues(pr, run(), 80);
  eq(a.changed.map(c => [c.id, c.from, c.to]), [['A', 5, 7], ['B', 4, 5]], 'durations at P80 of the run inputs (triangular 4-5-9 and 3-4-6)');
  ok(a.snapshot === true && a.project.activities.find(x => x.id === 'C').dur === 3, 'the run snapshot is used; activities without an input stay');
  eq(R.applyValues(pr, run(), 50).changed.map(c => [c.id, c.to]), [['A', 6]], 'P50 moves only A (B already at 4)');
  ok(R.applyValues(pr, { p: { 80: 15 } }, 80).snapshot === false, 'a run stored without inputs falls back to the setup as it is');
  // per-field ticks (board S-04): Apply counts the ticked fields; durations carry finish and duration, cost needs the durations
  eq([R.applyCount({ finish: true, duration: true }, 'dur', 2), R.applyCount({ finish: true, duration: true }, 'durcost', 2), R.applyCount({ finish: true, duration: false }, 'dur', 2), R.applyCount({ finish: false, duration: false }, 'durcost', 2), R.applyCount({ finish: true, duration: true }, 'durcost', 0)], [2, 3, 1, 0, 0], 'Apply counts: finish + duration = 2, cost adds 1, nothing ticked = 0, nothing to change = 0');
  eq(R.afterWd(a.project), 15, 'afterWd is the engine duration of the edited plan (7 + 5 + 3)');
  // import three scenarios
  const file = (o, ml, p) => JSON.stringify({ scenarios: [{ name: 'Scenario A (opt.)', durations: o }, { name: 'Scenario B (base)', durations: ml }, { name: 'Scenario C (pess.)', durations: p }] });
  const good = R.parseScenarios(file({ A: 4, B: 3 }, {}, { A: 7, B: 6 }), pr, '2024-07-15');
  ok(good.ok && good.rows.map(r => r.slot).join() === 'opt,exp,pes', 'three scenarios map to the three slots in file order');
  eq(good.rows.map(r => r.finish), ['2024-07-24', '2024-07-26', '2024-07-30'], 'the Finish column is the CPM finish of each scenario');
  eq(R.parseScenarios('{{', pr, '').error, 'json', 'not JSON');
  eq(R.parseScenarios('{}', pr, '').error, 'shape', 'no scenarios list');
  const two = R.parseScenarios(JSON.stringify({ scenarios: [{ durations: {} }, { durations: {} }] }), pr, '');
  ok(two.error === 'count' && two.n === 2, 'the file holds 2 scenarios, 3 are needed');
  const ord = R.parseScenarios(file({ A: 9 }, {}, {}), pr, '');
  ok(ord.error === 'order' && ord.id === 'A', 'an optimistic duration above the most likely one is refused with the activity');
  const unk = R.parseScenarios(file({ A: 4, ZZ: 1 }, { A: 6 }, { A: 7 }), pr, '');
  ok(unk.ok && unk.unknown === 1 && unk.mlDiff === 1, 'unknown ids are counted and skipped; a different most likely scenario is noted');
  const slot = R.parseScenarios(JSON.stringify({ scenarios: [{ slot: 'pes', durations: { A: 7 } }, { slot: 'opt', durations: { A: 4 } }, { slot: 'exp', durations: {} }] }), pr, '');
  eq(slot.rows.map(r => [r.slot, r.durs.A]), [['opt', 4], ['exp', undefined], ['pes', 7]], 'when every scenario names its slot, the slot wins over the order');
  const imp = R.applyImport(pr, good, false);
  ok(imp.ok && imp.n === 4, 'import writes the optimistic and pessimistic durations that differ from the plan');
  eq([S.scenOf(imp.project).opt.durs, S.scenOf(imp.project).pes.durs], [{ A: 4, B: 3 }, { A: 7, B: 6 }], 'stored in ext.F60');
  eq(S.threeVersions(imp.project).opt.wd, 10, 'the three-scenario evaluation sees them (optimistic 10 wd)');
  eq(R.applyImport(imp.project, good, false).error, 'exists', 'an existing set is kept and the import refused without Replace');
  const again = R.applyImport(imp.project, R.parseScenarios(file({ A: 3 }, {}, {}), imp.project, ''), true);
  eq([S.scenOf(again.project).opt.durs, S.scenOf(again.project).pes.durs], [{ A: 3 }, {}], 'Replace clears the old set first');
  eq(RM.riskState(imp.project).scen, true, 'a stored set makes Export and the set-to-version items available');
  // export three scenarios (JSON, the import format; Excel and HTML are not offered)
  const xp = R.exportScenarios(imp.project, { dates: true, costs: true, loads: true }, '2024-07-15', { opt: 'Opt', exp: 'ML', pes: 'Pes' });
  eq(xp.file.scenarios.map(x => [x.slot, x.name]), [['opt', 'Opt'], ['exp', 'ML'], ['pes', 'Pes']], 'the file holds the three scenarios in order, each with its slot and name');
  eq(xp.file.scenarios.map(x => x.durations), [{ A: 4, B: 3, C: 3, D: 5 }, { A: 5, B: 4, C: 3, D: 5 }, { A: 7, B: 6, C: 3, D: 5 }], 'durations of every open activity in each version');
  eq(xp.file.scenarios.map(x => x.finish), ['2024-07-24', '2024-07-26', '2024-07-30'], 'dates: the CPM finish of each version (same as the import table)');
  ok(xp.file.scenarios.every(x => x.cost && x.cost.total > 0) && JSON.stringify(xp.file.scenarios.map(x => x.loads.R)) === '[4,5,7]', 'costs and loads are added when ticked');
  const bare = R.exportScenarios(imp.project, {}, '2024-07-15');
  ok(bare.file.scenarios.every(x => x.finish === undefined && x.cost === undefined && x.loads === undefined) && /\.json$/.test(bare.name), 'nothing ticked: durations only; the name is a .json');
  const back = R.parseScenarios(xp.text, imp.project, '2024-07-15');
  ok(back.ok && back.rows.map(r => r.slot).join() === 'opt,exp,pes' && back.unknown === 0 && back.mlDiff === 0, 'the exported file imports again as it is');
  eq(back.rows.map(r => r.finish), xp.file.scenarios.map(x => x.finish), 'round trip: the Finish column equals the exported finish');
  const done = { ...imp.project, activities: imp.project.activities.map(x => (x.id === 'C' ? { ...x, status: 'Complete' } : x)) };
  ok(R.exportScenarios(done, {}, '').file.scenarios.every(x => !('C' in x.durations)), 'finished work is history: not exported');
  // set the project to a version
  const so = R.setToVersion(imp.project, 'opt');
  eq(so.changed.map(c => [c.id, c.from, c.to]), [['A', 5, 4], ['B', 4, 3]], 'set to optimistic writes the optimistic durations');
  const act = { ...imp.project, activities: imp.project.activities.map(x => (x.id === 'A' ? { ...x, status: 'Active' } : x)) };
  eq(R.setToVersion(act, 'opt').changed.map(c => c.id), ['B'], 'an in-progress activity keeps its duration');
  eq(R.setToVersion(pr, 'pes').changed, [], 'no stored version: nothing to write');
  // delete
  eq(R.deleteModel(pr).map(r => [r.key, r.n]), [['mc', 2], ['scen', 0], ['impact', 1]], 'three result sets with their counts; scenario results are computed live, none stored');
  const d1 = R.applyDelete(pr, ['mc']);
  ok(d1.ext.F66.runs.length === 0 && d1.ext.F63.fixed && RM.riskState(d1).stored === 1, 'Monte Carlo runs go, the fixed targets stay');
  const d2 = R.applyDelete(pr, ['impact', 'mc']);
  ok(d2.ext.F63.fixed === null && d2.ext.F66.runs.length === 0 && RM.riskState(d2).stored === 0, 'both go');
  ok(pr.ext.F66.runs.length === 2 && pr.ext.F63.fixed, 'the project given is not mutated');
  eq(S.scenOf(R.applyDelete(imp.project, ['mc', 'impact'])).opt.durs, { A: 4, B: 3 }, 'the optimistic and pessimistic inputs stay');
});

await t('S-04 risk menu: three submenus, notes under the items, the reasons', async () => {
  const { buildMenuBar } = await import('../src/workspace/logic/menuBar.js');
  const RM = await import('../src/workspace/logic/riskMenu.js');
  const feats = new Map(['F36', 'F43', 'F60', 'F61', 'F63', 'F66'].map(id => [id, { id, minRole: 'viewer' }]));
  const base = { t: (k, v) => k + (v ? JSON.stringify(v) : ''), features: feats, nameOf: (id) => id, role: 'planner', windows: [], panels: {}, tab: 'gantt' };
  const risk = (ctx) => buildMenuBar({ ...base, ...ctx }).find(g => g.id === 'risk').items;
  const top = risk({});
  eq(top.map(i => i.key), ['tab:risk', 'sub:risk.weather', 'f:F43', 'rk:scen', 'rk:mc', 'rk:impact', 'f:F63', 'f:F61', 'rk:delall'], 'Risk view, Weather windows (AUD2-D6), Analyze risks, three submenus, targets, switches, delete');
  ok(top.filter(i => i.sub).length === 3 && top.every(i => i.act), 'three entries carry a submenu; every entry keeps an act (the menu consumers read it)');
  const sub = (key) => top.find(i => i.key === key).sub;
  eq(sub('rk:scen').map(i => i.key), ['f:F60', 'rk:import', 'rk:export', 'rk:setopt', 'rk:setpes'], 'Three scenarios: window, import, export, set optimistic, set pessimistic');
  eq(sub('rk:mc').map(i => i.key), ['f:F66', 'rk:setvals', 'rk:delmc'], 'Monte Carlo: window, set values, delete runs');
  eq(sub('rk:impact').map(i => i.key), ['rk:imp', 'rk:cmp', 'rk:delimp'], 'Risk impact: impact by risk, compare with baseline, delete impact results');
  const by = (key) => top.concat(...top.filter(i => i.sub).map(i => i.sub)).find(i => i.key === key);
  ok(by('rk:export').disabled && by('rk:export').reason === 'ws.s4.n_export_off' && by('rk:export').note === by('rk:export').reason, 'Export is off with its reason printed under it: needs a calculated scenario set');
  ok(by('rk:setvals').disabled && by('rk:setvals').reason === 'ws.s4.n_setvals_off', 'Set values is off with no Monte Carlo run');
  ok(by('rk:delimp').disabled && by('rk:delall').disabled && by('rk:delall').reason === 'ws.s4.n_delall_off', 'Delete is off when nothing is stored');
  ok(by('rk:import').act.props.dlg === 'import' && !by('rk:import').disabled, 'Import opens F98 on the import dialog');
  eq(by('rk:imp').act, { do: 'open', id: 'F43', props: { tab: 'analyze' } }, 'Impact by risk opens the F43 analyze tab');
  const pr = { runs: 3, trends: 0, opt: true, pes: true, scen: true, impact: 1, stored: 2 };
  const on = (key) => { const t2 = risk({ risk: pr }); return t2.concat(...t2.filter(i => i.sub).map(i => i.sub)).find(i => i.key === key); };
  ok(!on('rk:export').disabled && !on('rk:setopt').disabled && !on('rk:setvals').disabled && !on('rk:delall').disabled && !on('rk:delimp').disabled, 'with stored results the items are on');
  eq(on('rk:delmc').note, 'ws.s4.n_delmc{"n":3}', 'the delete note counts the stored runs');
  eq([on('rk:setvals').act.props.dlg, on('rk:delmc').act.props, on('rk:delimp').act.props, on('rk:delall').act.props], ['setvalues', { dlg: 'delete', only: 'mc' }, { dlg: 'delete', only: 'impact' }, { dlg: 'delete' }], 'each item opens its dialog');
  eq(on('rk:setpes').act, { do: 'risk-set', which: 'pes' }, 'set to pessimistic runs the risk-set action');
  const v = (key) => { const t2 = risk({ risk: pr, role: 'viewer' }); return t2.concat(...t2.filter(i => i.sub).map(i => i.sub)).find(i => i.key === key); };
  ok(['rk:import', 'rk:setvals', 'rk:setopt', 'rk:delmc', 'rk:delall'].every(k => v(k).disabled && v(k).reason === 'ws.s4.n_viewer') && !v('rk:export').disabled && !v('f:F66').disabled, 'a viewer cannot write (import, set values, set version, delete); export and the windows stay');
  eq(buildMenuBar({ ...base, risk: undefined }).find(g => g.id === 'risk').items.length, 9, 'a context without risk state still builds the menu');
  const fl = (items) => items.flatMap(i => [i, ...(i.sub || [])]);
  ok(fl(top).filter(i => /^f:F(43|60|63|66)$/.test(i.key)).length === 4, 'the four risk windows are still in the menu (edition gating reads them)');
  eq(RM.hasOverrides({ durs: {}, rates: {}, vols: {}, add: [], remove: [], dayCost: null }), false, 'an empty version is not a stored one');
});

await t('S-05 script model: commands, stops, role needed, file limit', async () => {
  const S = await import('../src/workspace/logic/scriptRun.js');
  const m0 = S.scriptModel('');
  eq([m0.count, m0.unsupported.length, m0.needs, m0.writes], [0, 0, 'viewer', false], 'an empty script has no commands and needs viewer');
  const mw = S.scriptModel('PROJDELRISK ();\n');
  ok(mw.count === 1 && mw.writes && S.canRun('planner', mw.needs) && !S.canRun('viewer', mw.needs), 'a writing command needs more than viewer');
  const mu = S.scriptModel('PROJDELRISK ();\nPROJFOO ();\n');
  eq([mu.count, mu.unknown], [2, 1], 'a command outside the registry is counted as unknown');
  const un = S.scriptModel('CREATEPORTFOLIOFILE ();\n');
  ok(un.unsupported.length === 1 && un.unsupported[0].name === 'CREATEPORTFOLIOFILE' && un.unsupported[0].line === 1 && un.unsupported[0].note, 'an unsupported command is named with its line and reason');
  ok(mu.stops.length === 1 && mu.stops[0].name === 'PROJFOO' && mu.stops[0].line === 2 && mu.stops[0].note === '', 'an unknown command is a stop of the run too (the check counts it as not implemented)');
  eq(un.stops.length, 1, 'an unsupported command is a stop');
  eq(S.stopOf([{ status: 'ok', line: 1 }, { status: 'error', line: 4, command: 'X', message: 'X is not a command (line 4)' }]), { line: 4, cmd: 'X', msg: 'X is not a command (line 4)' }, 'the stop notice names the line and the unknown command');
  eq(S.stopOf([{ status: 'error', line: 2, message: 'PROJDELRISK: bad argument.' }]).cmd, '', 'a stop that is not an unknown command carries its message');
  eq([S.stopOf([{ status: 'error', line: 0, message: 'stopped' }]), S.stopOf([{ status: 'ok', line: 1 }]), S.stopOf(null)], [null, null, null], 'a stop by the user, a clean run and no log have no stop notice');
  const bad = S.scriptModel('PROJDELRISK (;\n');
  ok(bad.problems.length > 0 || bad.parseErrors > 0, 'a parse problem is reported before the run');
  const seed = S.seedScripts('me');
  eq(seed.length, 2, 'two seed scripts, as F71 offered before');
  const rows = S.libraryRows({ project: [], user: seed, runs: { [seed[0].id]: { at: '2024-05-01T00:00:00Z', exit: 1 } }, fav: seed[1].id }, 'viewer');
  eq(rows.map(r => [r.fav, r.lastExit]), [[false, 1], [true, null]], 'library rows carry the favourite and the last run');
  ok(rows.every(r => r.canRun === S.canRun('viewer', r.needs)), 'canRun follows the role');
  const mk = (size, text, fail) => ({ size, name: 'a.spd', text: async () => { if (fail) throw new Error('x'); return text; } });
  eq((await S.readCheck(mk(S.FILE_LIMIT + 1, ''))).error, 'large', 'a file over 256 KB is refused');
  eq((await S.readCheck(mk(10, 'a\u0000b'))).error, 'read', 'a binary file is refused');
  eq((await S.readCheck(mk(10, 'x', true))).error, 'read', 'an unreadable file is refused');
  const good = await S.readCheck(mk(2048, '﻿RUN();'));
  ok(good.ok && good.text === 'RUN();' && good.kb === 2, 'a text file is read, BOM dropped, size in KB');
  eq((await S.readCheck(null)).ok, false, 'no file is not ok');
  const mem = new Map(), api = { role: () => 'planner', ext: () => ({ scripts: [] }), app: {}, prefs: () => ({ get: (k, d) => (mem.has(k) ? mem.get(k) : d), set: (k, v) => mem.set(k, v) }) };
  const st0 = S.scriptState(api);
  eq([st0.n, st0.fav], [2, null], 'the menu state sees the two seed scripts and no favourite');
  mem.set('fav', seed[0].id); mem.set('scripts', seed);
  eq(S.scriptState(api).fav.name, seed[0].name, 'the favourite is read from the same store F71 writes');
});

await t('S-05 Action menu: Script submenu, reasons, roles', async () => {
  const { buildMenuBar } = await import('../src/workspace/logic/menuBar.js');
  const feats = new Map(['F71'].map(id => [id, { id, minRole: 'viewer' }]));
  const base = { t: (k, v) => k + (v ? JSON.stringify(v) : ''), features: feats, nameOf: (id) => id, role: 'planner', windows: [], panels: {}, tab: 'gantt' };
  const sc = (ctx) => buildMenuBar({ ...base, ...ctx }).find(g => g.id === 'action').items.find(i => i.key === 'as:script');
  const s = sc({ script: { n: 2, fav: { id: 'u1', name: 'Nightly', needs: 'planner', canRun: true }, pick: true } });
  ok(s && s.act.do === 'submenu', 'Action has a Script entry with a submenu');
  eq(s.sub.map(i => i.key), ['as:new', 'as:file', 'as:proj', 'as:fav', 'f:F71'], 'New, from file, from project, run favourite, editor');
  const by = (x, k) => x.sub.find(i => i.key === k);
  eq(by(s, 'as:fav').label, 'ws.s5.m_fav{"name":"Nightly"}', 'the favourite is named in the item');
  ok(by(s, 'as:fav').hint === 'F10' && !by(s, 'as:fav').disabled, 'the favourite item shows F10');
  eq(by(s, 'as:file').act, { do: 'open', id: 'F100', props: { dlg: 'file' } }, 'from file opens F100');
  eq(by(s, 'as:proj').act, { do: 'open', id: 'F100', props: { dlg: 'project' } }, 'from project opens F100');
  eq(by(s, 'as:new').act, { do: 'script', what: 'new' }, 'New script asks the shell to open an empty script');
  eq(by(s, 'f:F71').label, 'ws.s5.m_editor', 'the editor entry is relabelled Open Script editor');
  const none = sc({ script: { n: 0, fav: null, pick: false } });
  ok(by(none, 'as:fav').disabled && by(none, 'as:fav').reason === 'ws.s5.n_fav_off' && by(none, 'as:fav').note === by(none, 'as:fav').reason, 'no favourite: off with the reason under it');
  ok(by(none, 'as:proj').disabled && by(none, 'as:proj').reason === 'ws.s5.n_proj_off', 'empty library: from project is off');
  ok(by(none, 'as:file').disabled && by(none, 'as:file').reason === 'ws.s5.n_file_off', 'no file picker: from file is off');
  const lo = sc({ role: 'viewer', script: { n: 1, fav: { id: 'u1', name: 'N', needs: 'planner', canRun: false }, pick: true } });
  ok(by(lo, 'as:new').disabled && by(lo, 'as:new').reason === 'ws.s5.n_new_off', 'a viewer cannot make a new script');
  ok(by(lo, 'as:fav').disabled && by(lo, 'as:fav').reason === 'ws.s5.n_fav_role{"r":"planner"}', 'a favourite above the role is off, naming the role');
  ok(!by(lo, 'as:proj').disabled, 'a viewer can still open the library to read-only scripts');
  ok(buildMenuBar({ ...base, script: undefined }).find(g => g.id === 'action').items.some(i => i.key === 'as:script'), 'a context without script state still builds the menu');
});

await t('S-06 notifications: days, people, log, nothing sent', async () => {
  const PM = await import('../src/workspace/logic/projectMenu.js');
  const AC = await import('../src/workspace/logic/access.js');
  eq([PM.checkDays('14').ok, PM.checkDays(' 90 ').n, PM.checkDays('1').n], [true, 90, 1], 'days 1 to 90 pass, spaces trimmed');
  eq(PM.checkDays('400'), { ok: false, error: 'range', typed: '400' }, '400 is out of range and says what was typed');
  eq([PM.checkDays('0').error, PM.checkDays('91').error, PM.checkDays('-3').error], ['range', 'range', 'range'], '0, 91 and a negative number are out of range');
  eq([PM.checkDays('').error, PM.checkDays('2.5').error, PM.checkDays('abc').error], ['whole', 'whole', 'whole'], 'empty, a fraction and text are not whole days');
  eq(PM.defaultSubject(14, 'Bridge'), 'Your tasks for the next 14 days: Bridge', 'default subject, as the mock shows it');
  const act = (id, name, wbs) => ({ id, name, wbs, dur: 3 });
  const project = { name: 'Bridge', dataDate: 0, activities: [act('A1', 'Pier cap formwork', 'Piers'), act('A2', 'Girder erection', 'Piers'), act('A3', 'Embankment fill', 'Earth'), act('A4', 'Later work', 'Earth')] };
  const cpm = { S: { A1: 1, A2: 4, A3: 6, A4: 40 }, F: { A1: 4, A2: 7, A3: 9, A4: 43 } };
  const org = AC.newOrg('Test');
  org.users = [{ id: 'u1', name: 'M. Rossi', email: 'm.rossi@example.com', role: 'planner' }, { id: 'u2', name: 'Crew B', email: '', role: 'viewer' }, { id: 'u3', name: 'K. Ito', email: 'k.ito@example.com', role: 'viewer' }];
  org.grants = [{ user: 'u3', node: 'Earth', group: '*', level: 'none' }];
  const fmt = (d) => 'd' + d, rows = PM.notifyRows({ org, project, cpm, days: 14, fmt, intro: 'Intro' });
  eq(rows.map(r => [r.name, r.tasks, r.off]), [['M. Rossi', 3, false], ['Crew B', 3, true], ['K. Ito', 2, false]], 'one row per person; only activities starting in the 14 days count (A4 starts on day 40)');
  eq(rows[0].first, 'A1 Pier cap formwork', 'first task is the earliest start');
  eq(rows[1].reason, 'no e-mail address', 'a person with no address is kept, off, with the reason');
  ok(rows[0].message.startsWith('Intro\n\n- d1: A1 Pier cap formwork starts'), 'the message is the exact notice text');
  eq(PM.notifyRows({ org, project, cpm, days: 2, fmt }).map(r => r.name), ['M. Rossi', 'Crew B', 'K. Ito'], 'a 2-day period still lists the people who start on day 1');
  eq(PM.notifyRows({ org, project, cpm, days: 5, fmt }).find(r => r.name === 'M. Rossi').tasks, 2, 'a shorter period counts fewer tasks');
  eq(PM.notifyRows({ org: null, project, cpm, days: 14, fmt }), [], 'no organisation: no rows');
  eq(PM.notifyRows({ org, project: { ...project, activities: [] }, cpm, days: 14, fmt }), [], 'no activity in the period: no rows (the dialog shows the empty state)');
  const picked = { u1: true, u2: false, u3: true };
  const lg = PM.logNotices(org, rows, { picked, subject: 'S', by: 'u1' });
  ok(lg.ok && lg.logged === 2 && lg.skipped.length === 1 && lg.skipped[0].name === 'Crew B', 'two notices logged, the row with no address is reported as skipped');
  ok(lg.org.mail.length === 2 && lg.org.mail.every(m => m.delivered === false), 'each is one mail-log row, none delivered (no mail contract)');
  ok(lg.org.audit.some(a => /not sent: no mail contract/.test(a.detail)), 'the audit says "not sent: no mail contract"');
  eq(org.mail.length, 0, 'the organisation given is not changed');
  const un = PM.logNotices(org, rows, { picked: { u1: false, u3: false }, subject: 'S', by: 'u1' });
  ok(un.ok && un.logged === 0 && un.org.mail.length === 0, 'nothing ticked logs nothing');
  const bad = PM.logNotices(org, rows, { picked, subject: 'S', by: 'u3' });
  ok(!bad.ok && /planner or admin/.test(bad.error), 'a viewer of the organisation cannot log');
  ok(!PM.logNotices(org, rows, { picked, subject: '  ', by: 'u1' }).ok, 'an empty subject is refused');
  const txt = PM.noticesText(rows, picked, 'S');
  ok(txt.includes('To: M. Rossi <m.rossi@example.com>') && txt.includes('To: K. Ito') && !txt.includes('Crew B'), 'Copy all: ticked notices only');
  eq(PM.menuState({ ext: () => ({ org }) }).people, 2, 'the menu counts people with a valid address');
  eq(PM.menuState({ ext: () => ({}) }).people, 0, 'no organisation: nobody');
});

await t('S-06 standard books: keep, replace, nothing to do', async () => {
  const PM = await import('../src/workspace/logic/projectMenu.js');
  const NB = await import('../src/workspace/logic/normBooks.js');
  const project = { resources: [{ id: 'R1', rate: 10 }], calendars: {} };
  const p0 = PM.bookPlan(project, []);
  eq([p0.todo, p0.existing, p0.none], [['STD-PROD', 'STD-COST'], 0, false], 'no books: both are created');
  ok(p0.create.every(b => b.rows.length === 0 && NB.validateBook(b).length === 0), 'new books are empty and pass the F48 gate');
  eq(p0.create.map(b => b.kind), ['productivity', 'unitcost'], 'productivity and unit cost only');
  const cost = { ...p0.create[1], rows: [{ key: 'R1', value: 5, unit: 'per day' }] };
  const p1 = PM.bookPlan(project, [cost]);
  eq([p1.todo, p1.existing], [['STD-PROD'], 1], 'keep: the existing unit cost book is not touched');
  eq(PM.applyBooks([cost], p1).map(b => b.code).sort(), ['STD-COST', 'STD-PROD'], 'applying adds the missing one');
  eq(PM.applyBooks([cost], p1).find(b => b.code === 'STD-COST').rows.length, 1, 'keep leaves the norms of the existing book');
  const both = PM.bookPlan(project, [cost, p0.create[0]]);
  ok(both.none && both.todo.length === 0, 'both exist, keep: nothing to create (the button is off)');
  const rp = PM.bookPlan(project, [cost, p0.create[0]], { mode: 'replace' });
  eq([rp.todo.length, rp.lost, rp.none], [2, 1, false], 'replace: both are rebuilt and the one norm that is lost is counted');
  eq(PM.applyBooks([cost, p0.create[0]], rp).find(b => b.code === 'STD-COST').rows.length, 0, 'replace empties the existing book');
  eq(PM.bookPlan(project, [], { want: ['unitcost'] }).todo, ['STD-COST'], 'untick productivity: only unit cost');
  ok(PM.bookPlan(project, [], { want: [] }).none, 'nothing ticked: nothing to create');
  eq(PM.applyBooks([{ code: 'MINE', rows: [] }], p0).map(b => b.code), ['MINE', 'STD-PROD', 'STD-COST'], 'other books are never touched');
});

await t('S-06 Project menu: two items after Export, reasons', async () => {
  const { buildMenuBar } = await import('../src/workspace/logic/menuBar.js');
  const feats = new Map(['F05', 'F23', 'F16', 'F12'].map(id => [id, { id, minRole: 'viewer' }]));
  const base = { t: (k, v) => k + (v ? JSON.stringify(v) : ''), features: feats, nameOf: (id) => id, role: 'planner', windows: [], panels: {}, tab: 'gantt' };
  const pj = (ctx) => buildMenuBar({ ...base, ...ctx }).find(g => g.id === 'project').items;
  const on = pj({ proj: { people: 2 } }), keys = on.map(i => i.key);
  eq(keys.slice(keys.indexOf('f:F12')), ['f:F12', 'pj:notify', 'pj:books', 'close'], 'the two items sit after Export and before Close project');
  ok(on.find(i => i.key === 'pj:notify').sep && !on.find(i => i.key === 'pj:books').sep, 'a separator starts the new group');
  eq(on.find(i => i.key === 'pj:notify').act, { do: 'open', id: 'F101', props: { dlg: 'notify' } }, 'Send notifications opens F101');
  eq(on.find(i => i.key === 'pj:books').act, { do: 'open', id: 'F101', props: { dlg: 'books' } }, 'Create standard reference books opens F101');
  const off = pj({ proj: { people: 0 } }).find(i => i.key === 'pj:notify');
  ok(off.disabled && off.reason === 'ws.s6.n_notify_off' && off.note === off.reason, 'nobody has an address: Send notifications is off, the reason is under the item');
  ok(!pj({ proj: { people: 0 } }).find(i => i.key === 'pj:books').disabled, 'Create books is never off in the menu (the dialog says why)');
  ok(!pj({}).find(i => i.key === 'pj:notify').disabled, 'a context without project state still builds the menu');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
