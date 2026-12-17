// W-70 / W-68: PBS + portfolio tables and users / access rights / areas of a Spider file reach the programme (F75) and the organisation (F74).
// Synthetic, hand-built tables with invented names only: users are personal data and never come from a real file into this test's output.
// W-70 is UNVERIFIED against a real export: no Spider export we hold carries a pbs table, so the pbs* shape (same as obs*) is an assumption.
// W-68 columns (Code, Name, RightCode, RightName, Notify, SendWhole, f_UseRemoteConnection, f_OpenPortfolio; areas; areasParams) are those of the shipped demo.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spiderModelExt, SPIDER_IMPORT_MAP } from '../src/io/spiderModel.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import * as AC from '../src/workspace/logic/access.js';
import * as SP from '../src/io/spider.js';

let fail = 0, pass = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const row = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const project = { name: 'Synth', activities: [], resources: [] };

console.log('— W-68 users, access rights and areas —');
const sp = {
  users: [
    row({ Code: 'ann', Name: 'Ann Example', RightCode: 'Admin', RightName: 'Administrator', Notify: 'Yes', SendWhole: 'No', f_UseRemoteConnection: 'No', f_OpenPortfolio: 'Yes', Folder: '/srv/ann', AddressIn: 'in-box', AddressOut: 'out-box' }),
    row({ Code: 'bob', Name: 'Bob Example', RightCode: 'Read', RightName: 'Reader', Notify: 'No', SendWhole: 'Yes', f_UseRemoteConnection: 'Yes', f_OpenPortfolio: 'No' }),
    row({ Code: 'ann', Name: 'Duplicate Code', RightCode: 'Read' }),
  ],
  accessRights: [row({ Code: 'Admin', Name: 'Administrator' }), row({ Code: 'Read', Name: 'Reader' })],
  accessRightsCont: [row({ RightCode: 'Read', ObjCode: 'x' })],
  areas: [row({ Code: 'ES', Name: 'Expenses - Schedule', ContentCodes: 'DurSumD <= 34|s_sum_E <= 2920000' })],
  areasParams: [row({ AreaCode: 'ES', Code: 'DurSumD', f_Cond: '<=', f_Bound: '34' }), row({ AreaCode: 'ES', Code: 's_sum_E', f_Cond: '<=', f_Bound: '2920000' })],
};
{
  const { ext, report } = spiderModelExt(sp, project), org = ext.F74 && ext.F74.org;
  check(!!org && org.users.length === 2, 'two users (the duplicate code is skipped)');
  const ann = org && org.users[0], bob = org && org.users[1];
  check(ann.id === 'ann' && ann.name === 'Ann Example' && ann.role === 'admin' && ann.spiderRight === 'Admin' && ann.rightName === 'Administrator', 'Admin right gives the admin role; right code and name kept');
  check(bob.role === 'viewer' && bob.spiderRight === 'Read', 'any other right is a viewer (least privilege)');
  check(ann.notify === true && ann.sendWhole === false && ann.remote === false && ann.openPortfolio === true && bob.notify === false && bob.sendWhole === true && bob.remote === true, 'notify, send-whole, remote and open-portfolio flags read as booleans');
  check(ann.folder === '/srv/ann' && ann.addressIn === 'in-box' && ann.addressOut === 'out-box' && !('folder' in bob) && !('addressIn' in bob), 'folder and addresses only where the table has the column');
  check(ann.email === '' && bob.email === '', 'no e-mail is invented from an address column');
  check(JSON.stringify(org.rights) === JSON.stringify([{ code: 'Admin', name: 'Administrator' }, { code: 'Read', name: 'Reader' }]), 'access rights list');
  check(JSON.stringify(org.areas) === JSON.stringify([{ code: 'ES', name: 'Expenses - Schedule', conds: [{ field: 'DurSumD', cond: '<=', bound: 34 }, { field: 's_sum_E', cond: '<=', bound: 2920000 }] }]), 'area with its two numeric conditions');
  check(org.grants.length === 0 && report.warnings.some(w => /accessRightsCont/.test(w)), 'per-node grants are not invented: the Cont rows are reported as not imported');
  check(['users', 'accessRights', 'accessRightsCont', 'areas', 'areasParams'].every(k => report.imported.includes(k) && !report.parked.includes(k)), 'the five tables are listed as imported, not parked');
  check(!/Ann|Bob|Duplicate/.test(JSON.stringify(report)), 'the import report holds no user name');
  check(AC.levelOf(org, 'ann', 'any', 'schedule') === 'write' && AC.levelOf(org, 'bob', 'any', 'schedule') === 'read' && AC.levelOf(org, 'bob', 'any', 'cost') === 'read', 'F74 logic reads the imported organisation: admin writes, viewer reads');
}
{
  const { ext, report } = spiderModelExt({ users: [row({ Code: 'x', Name: 'Xe', RightCode: 'Read' })] }, project);
  check(ext.F74.org.users[0].role === 'viewer' && report.warnings.some(w => /none has the Admin right/.test(w)), 'no Admin right among the users: kept as viewers and a warning says so');
  check(!spiderModelExt({}, project).ext.F74 && !spiderModelExt({ users: [] }, project).ext.F74, 'no users table: no organisation');
}

console.log('\n— W-70 PBS and portfolio (assumed shape, no real export) —');
const pbs = {
  pbs: [row({ Code: 'prog', Name: 'Programme P' })],
  pbsCont: [row({ StructCode: 'prog', Code: '1', Name: 'Roads', Level: 1 }), row({ StructCode: 'prog', Code: '1.1', Name: 'North', Level: 2 }), row({ StructCode: 'prog', Code: '2', Name: 'Bridges', Level: 1 })],
  pbsObjects: [row({ StructCode: 'prog', ObjCode: 'P-North', ParentCode: '1.1' }), row({ StructCode: 'prog', ObjCode: 'P-Br', ParentCode: '2' }), row({ StructCode: 'prog', ObjCode: 'P-Top', ParentCode: 'zz' })],
};
{
  const { ext, report } = spiderModelExt(pbs, project), prog = ext.F75 && ext.F75.prog;
  check(!!prog && prog.name === 'Programme P', 'programme named by the pbs head');
  check(JSON.stringify(prog.pbs) === JSON.stringify([{ id: '1', name: 'Roads', parent: null }, { id: '1.1', name: 'North', parent: '1' }, { id: '2', name: 'Bridges', parent: null }]), 'PBS nodes nest by Level');
  check(JSON.stringify(prog.members.map(m => [m.id, m.node])) === JSON.stringify([['P-North', '1.1'], ['P-Br', '2'], ['P-Top', null]]), 'projects hang under their PBS node; an unknown parent leaves the project at the top');
  check(prog.members.every(m => m.src === 'spider' && !m.version) && prog.links.length === 0 && prog.sharedLevelling === false, 'members are placeholders (no schedule file bound), no links invented');
  const rows = PF.pbsRows(prog).map(r => `${r.kind}:${r.id}:${r.depth}`).join();
  check(rows === 'member:P-Top:0,node:1:0,node:1.1:1,member:P-North:2,node:2:0,member:P-Br:1', 'F75 opens it as a tree (hand-computed order and depth)');
  const f = PF.readMember(null, prog.members[0], () => { throw new Error('no file bound'); });
  check(f.status === 'failed' && PF.dashboard(prog, Object.fromEntries(prog.members.map(m => [m.id, PF.readMember(null, m, () => { throw new Error('x'); })]))).failed === 3, 'an unbound member is a failed row the dashboard counts, never a sum');
  check(report.imported.includes('pbs') && report.warnings.some(w => /pbs.*not been seen in a real export/.test(w)), 'import reports pbs and says the shape is unverified');
  check(!spiderModelExt({ pbs: pbs.pbs }, project).ext.F75, 'a pbs head with no nodes makes no programme');
}
console.log('\n— import map —');
check(['users', 'accessRights', 'accessRightsCont', 'areas', 'areasParams', 'pbs', 'pbsCont', 'pbsObjects'].every(k => SPIDER_IMPORT_MAP[k] && SPIDER_IMPORT_MAP[k].status === 'imported'), 'the eight tables are imported in the map');
check(SPIDER_IMPORT_MAP.areasStatistics.status === 'parked' && SPIDER_IMPORT_MAP.areasStatistics.why, 'areasStatistics stays parked with its reason (calculated output)');

console.log('\n— shipped Spider demo (real columns, counts only) —');
{
  const { officialDemoFile } = await import('./fixtures.mjs');
  const f = officialDemoFile('spider/1km_road_json/1km_road_1.json');
  if (f && existsSync(f)) {
    const { project: P } = SP.spiderToProject(readFileSync(f, 'utf8')), org = P.ext && P.ext.F74 && P.ext.F74.org;
    check(org && org.users.length === 1 && org.users[0].role === 'admin' && org.users[0].openPortfolio === true && org.users[0].notify === false, 'demo: its one user is the Admin, flags read');
    check(org.areas.length === 1 && org.areas[0].conds.length === 2 && org.rights.length === 1, 'demo: one area with two conditions, one access right');
    check(!(P.ext && P.ext.F75), 'demo: no pbs table, no programme');
  } else console.log('SKIP  demo missing');
}
console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
