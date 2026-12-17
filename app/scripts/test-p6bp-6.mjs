// P6 status bar segments, P6 XML activity codes and UDFs, and the WBS responsible manager (wave W6).
// No browser. Usage: node scripts/test-p6bp-6.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import strings from '../src/i18n/ws/p6bp6.json' with { type: 'json' };
import { PRIORITY, barContext, p6Segments } from '../src/workspace/p6bp/statusBar.js';
import { analyze } from '../src/workspace/logic/importWizard.js';
import { codeRows } from '../src/workspace/logic/inspectorDetail.js';
import { p6xmlToTables } from '../src/io/p6xml.js';
import { xerToProject, projectToXER, parseXER } from '../src/io/xer.js';
import * as G from '../src/workspace/p6bp/generalStatus.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const tr = (k) => strings.en[k] || k;
const ids = (ctx) => p6Segments(ctx, tr).map(s => s.id);
const text = (ctx, id) => (p6Segments(ctx, tr).find(s => s.id === id) || {}).text || '';

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same keys');
eq(PRIORITY[0], 'date', 'the data date outranks every new segment');
ok(strings.en['ws.p6bp6.shared'] === 'Shared' && strings.id['ws.p6bp6.exclusive'] === 'Exclusive', 'access captions stay English');

const full = { portfolio: 'all', access: 'shared', baseline: 'Plan', user: 'Pat', store: 'local', edition: 'Open', width: 1024 };
eq(ids(full), ['access', 'baseline', 'user'], 'at 1024 the lowest segments drop first');
ok(!ids(full).includes('date'), 'the helper does not paint the date');
eq(ids({ ...full, width: 2000 }), ['portfolio', 'access', 'baseline', 'user', 'db'], 'a wide bar shows every segment');
eq(ids({ portfolio: 'all', user: null, store: 'local', edition: 'Open', width: 1024 }), ['portfolio', 'user', 'db'], 'the usual bar keeps portfolio, user and database');
eq(ids({ ...full, width: 700 }), [], 'a bar with no room keeps only the date');

eq(ids({ ...full, portfolio: null, width: 2000 }).includes('portfolio'), false, 'no portfolio context hides the segment');
ok(text({ portfolio: 'all', width: 2000 }, 'portfolio').includes('All Projects'), 'an unnamed portfolio reads All Projects');
ok(text({ portfolio: 'North', width: 2000 }, 'portfolio').includes('North'), 'a named portfolio shows its name');
eq(ids({ access: null, width: 2000 }).includes('access'), false, 'an unknown access mode is hidden');
ok(text({ access: 'shared', width: 2000 }, 'access').endsWith('Shared'), 'a shared project reads Shared');
ok(text({ access: 'exclusive', width: 2000 }, 'access').endsWith('Exclusive'), 'an exclusive project reads Exclusive');
ok(text({ user: null, width: 2000 }, 'user').endsWith('You'), 'no signed-in name reads You');
ok(text({ user: 'Pat', width: 2000 }, 'user').endsWith('Pat'), 'a signed-in name is shown');
ok(text({ store: 'remote', edition: 'Open', width: 2000 }, 'db').includes('server') && text({ store: 'remote', edition: 'Open', width: 2000 }, 'db').includes('Open'), 'a server store names the edition');
ok(text({ store: 'local', edition: 'Open', width: 2000 }, 'db').includes('local'), 'a local store reads local');
eq(ids({ baseline: null, width: 2000 }).includes('baseline'), false, 'no compared baseline hides the segment');
ok(text({ baseline: 'Plan A', width: 2000 }, 'baseline').includes('Plan A'), 'the compared baseline shows its name');

const ctx = barContext({
  project: { share: 'Shared', ext: { F23: { baseline: { code: 'SYN', version: '2' } } } },
  state: { projRows: [{}] },
  scenarios: [{ id: 'sc1', name: 'Alt' }],
}, { user: 'Pat', store: 'local', edition: 'Open', width: 2000 });
eq([ctx.access, ctx.portfolio, ctx.baseline, ctx.user], ['shared', 'all', 'SYN 2', 'Pat'], 'the shell context reads share, portfolio and the baseline');
eq(barContext({ project: { ext: { F23: { baseline: { code: 'SYN', version: '2' } } } }, state: { gantt: { showCompared: false } } }).baseline, null, 'compare off hides the baseline');
eq(barContext({ state: { gantt: { compareKey: 'sc1' } }, scenarios: [{ id: 'sc1', name: 'Alt' }] }).baseline, 'Alt', 'a scenario compare shows that scenario');
eq(barContext({ _live: true }).access, 'shared', 'a live project reads Shared');
eq(barContext({}).portfolio, null, 'no projects means no portfolio segment');

const shell = readFileSync(new URL('../src/workspace/ShellChrome.jsx', import.meta.url), 'utf8');
ok(shell.includes('data-testid="ws-sb-date"') && shell.includes('p6Segments('), 'the status bar keeps the date and paints the helper');

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects version="19.12">
  <Calendar><ObjectId>7</ObjectId><Name>Std</Name><Type>Global</Type><IsDefault>1</IsDefault><HoursPerDay>8</HoursPerDay></Calendar>
  <ActivityCodeType><ObjectId>100</ObjectId><Name>Area</Name><Scope>Global</Scope>
    <ActivityCode><ObjectId>200</ObjectId><CodeValue>N</CodeValue><Description>North</Description></ActivityCode>
    <ActivityCode><ObjectId>201</ObjectId><CodeValue>S</CodeValue><Description>South</Description></ActivityCode>
  </ActivityCodeType>
  <UDFType><ObjectId>300</ObjectId><Title>Zone</Title><SubjectArea>Activity</SubjectArea><DataType>Text</DataType></UDFType>
  <UDFType><ObjectId>301</ObjectId><Title>Site</Title><SubjectArea>Project</SubjectArea><DataType>Text</DataType></UDFType>
  <Project><ObjectId>1</ObjectId><Id>XP</Id><Name>X</Name>
    <DataDate>2024-10-14T08:00:00</DataDate><PlannedStartDate>2024-10-14T08:00:00</PlannedStartDate>
    <ActivityDefaultCalendarObjectId>7</ActivityDefaultCalendarObjectId>
    <Activity><ObjectId>10</ObjectId><Id>A</Id><Name>Dig</Name><Type>Task Dependent</Type><Status>Not Started</Status>
      <CalendarObjectId>7</CalendarObjectId><PlannedDuration>40</PlannedDuration><RemainingDuration>40</RemainingDuration>
    </Activity>
  </Project>
  <ActivityCodeAssignment><ActivityObjectId>10</ActivityObjectId><ActivityCodeObjectId>200</ActivityCodeObjectId></ActivityCodeAssignment>
  <UDFValue><UDFTypeObjectId>300</UDFTypeObjectId><ForeignObjectId>10</ForeignObjectId><Text>Pier</Text></UDFValue>
  <UDFValue><UDFTypeObjectId>301</UDFTypeObjectId><ForeignObjectId>1</ForeignObjectId><Text>Yard</Text></UDFValue>
</APIBusinessObjects>`;
const mapped = p6xmlToTables(xml);
eq(mapped.px.tables.ACTVCODE.rows.find(r => r.actv_code_id === '200').actv_code_name, 'North', 'a code description is kept');
ok(!(mapped.unmapped || []).some(u => /ActivityCode|UDFValue/.test(u)), 'codes and UDF values are mapped');
const A = analyze({ files: [{ name: 'syn.xml', bytes: new TextEncoder().encode(xml) }] });
ok(A.ok, A.error || 'the synthetic P6 XML imports');
eq(codeRows(A.project, 'A').find(r => r.type === 'Area'), { type: 'Area', value: 'N', options: ['N', 'S'] }, 'the code shows through codeRows');
eq(A.project.ext.F16.values.A, { Zone: 'Pier' }, 'the activity UDF value shows through the UDF rows');
eq(A.project.ext.F16.userFields.map(u => u.label), ['Zone'], 'a project UDF is not an activity field');

const xer = [
  'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt', '%R\t1\tY\tStd\t8',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tSYN\t1\t2024-10-14 08:00\t2024-10-14 08:00\tY',
  '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id\tobs_id',
  '%R\t10\t1\tY\tSYN\tSyn\t\t',
  '%R\t20\t1\tN\tCIV\tCivil\t10\t5',
  '%T\tOBS', '%F\tobs_id\tobs_name', '%R\t5\tSite lead',
  '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt',
  '%R\t10\t1\t20\t1\tA\tDig\tTT_Task\tTK_NotStart\t40\t40',
  '%E',
].join('\r\n');
const imp = xerToProject(xer);
const act = imp.project.activities[0];
eq(imp.project.wbsObs.CIV, 'Site lead', 'import keeps the OBS name on the WBS path');
eq(imp.project.wbsObsId.CIV, '5', 'import keeps the obs id');
eq(G.responsibleManager(imp.project, act), 'Site lead', 'General shows the responsible manager');
eq(G.responsibleManager({ ...imp.project, wbsObs: undefined }, act), '', 'without an OBS name the current value stays empty');
const back = projectToXER(imp.project, null, { start: imp.meta.day0, source: xer, taskIdMap: imp.meta.taskIdMap });
eq(parseXER(back).tables.PROJWBS.rows.find(w => w.wbs_short_name === 'CIV').obs_id, '5', 'export writes obs_id back');
const again = xerToProject(back);
eq(G.responsibleManager(again.project, again.project.activities[0]), 'Site lead', 'a round trip keeps the manager');
const stored = projectToXER(imp.project, null, { start: imp.meta.day0 });
eq(parseXER(stored).tables.PROJWBS.rows.find(w => w.wbs_short_name === 'CIV').obs_id, '5', 'a saved project still writes the stored obs id');

console.log(n + ' passed');
