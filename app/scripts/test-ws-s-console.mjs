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

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
