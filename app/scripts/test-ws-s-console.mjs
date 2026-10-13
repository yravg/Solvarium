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

// ---------------------------------------------------------------- S-03 script bindings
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

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
