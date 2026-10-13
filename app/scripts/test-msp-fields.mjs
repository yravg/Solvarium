// W-34 / W-35: MS Project XML ExtendedAttribute (user fields) and OutlineCode (activity codes) are read into F49 and the activity codes,
// the Gantt Export menu offers P6 XML and MS Project XML, and the XER export carries the straightforward P6 fields the importer reads.
// Hand-built files with invented names; nothing from a real file. ASSUMED (see the "ASSUMED" comments in io/mspxml.js): MSP FieldName gives the
// user field type, an outline code value that is not in the code's value list is skipped and counted.
import { mspxmlToTables, mspxmlToProject, writeMSPXML } from '../src/io/mspxml.js';
import { parseXER, writeXER, xerToProject, projectToXER } from '../src/io/xer.js';
import { ioActions } from '../src/state/io.js';
import * as E from '../src/engine/engine.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const same = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) console.log('   got ', JSON.stringify(a), '\n   want', JSON.stringify(b)); check(ok, msg); };
const rows = (px, n) => (px.tables[n] && px.tables[n].rows) || [];

const wd = (d, on) => '<WeekDay><DayType>' + d + '</DayType><DayWorking>' + on + '</DayWorking>' + (on ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : '') + '</WeekDay>';
const ea = (id, v) => '<ExtendedAttribute><FieldID>' + id + '</FieldID><Value>' + v + '</Value></ExtendedAttribute>';
const task = (uid, name, ext = '', extra = '') => '<Task><UID>' + uid + '</UID><ID>' + uid + '</ID><Name>' + name + '</Name><Type>0</Type><IsNull>0</IsNull><WBS>' + name + '</WBS><OutlineNumber>1.' + uid + '</OutlineNumber><OutlineLevel>2</OutlineLevel><Start>2026-01-05T08:00:00</Start><Finish>2026-01-07T17:00:00</Finish><Duration>PT24H0M0S</Duration><Milestone>0</Milestone><Summary>0</Summary><PercentComplete>0</PercentComplete>' + extra + ext + '</Task>';
const ZONE = '188743731', QTY = '188743767', REVIEW = '188743734', COST = '188743740', T3 = '188743745', DEPT = '188744000';
const MSP = '<?xml version="1.0" encoding="UTF-8"?><Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>Synth</Name><StartDate>2026-01-05T08:00:00</StartDate><CalendarUID>1</CalendarUID><MinutesPerDay>480</MinutesPerDay>'
  + '<Calendars><Calendar><UID>1</UID><Name>Std</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>' + wd(1, 0) + [2, 3, 4, 5, 6].map(d => wd(d, 1)).join('') + wd(7, 0) + '</WeekDays></Calendar></Calendars>'
  + '<ExtendedAttributes>'
  + '<ExtendedAttribute><FieldID>' + ZONE + '</FieldID><FieldName>Text1</FieldName><Alias>Zone</Alias></ExtendedAttribute>'
  + '<ExtendedAttribute><FieldID>' + QTY + '</FieldID><FieldName>Number1</FieldName><Alias>Qty</Alias></ExtendedAttribute>'
  + '<ExtendedAttribute><FieldID>' + REVIEW + '</FieldID><FieldName>Start1</FieldName><Alias>Review</Alias></ExtendedAttribute>'
  + '<ExtendedAttribute><FieldID>' + COST + '</FieldID><FieldName>Text2</FieldName><Alias>Cost</Alias></ExtendedAttribute>'
  + '<ExtendedAttribute><FieldID>' + T3 + '</FieldID><FieldName>Text3</FieldName></ExtendedAttribute>'
  + '</ExtendedAttributes>'
  + '<OutlineCodes><OutlineCode><FieldID>' + DEPT + '</FieldID><FieldName>Outline Code1</FieldName><Alias>Dept</Alias><Values>'
  + '<Value><ValueID>1</ValueID><Description>Civil</Description></Value><Value><ValueID>2</ValueID><Description>Mech</Description></Value><Value><ValueID>3</ValueID><ParentValueID>2</ParentValueID><Description>Pumps</Description></Value>'
  + '</Values></OutlineCode></OutlineCodes>'
  + '<Tasks><Task><UID>0</UID><ID>0</ID><Name>Synth</Name><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>'
  + '<Task><UID>1</UID><ID>1</ID><Name>Phase</Name><WBS>P</WBS><OutlineNumber>1</OutlineNumber><OutlineLevel>1</OutlineLevel><Summary>1</Summary>' + ea(ZONE, 'Phase zone') + '</Task>'
  + task(2, 'A', ea(ZONE, 'North') + ea(QTY, '12.5') + ea(REVIEW, '2026-01-09T08:00:00') + ea(COST, 'x1') + ea(DEPT, '1'))
  + task(3, 'B', ea(ZONE, 'South') + ea(QTY, '7') + ea(DEPT, '3'), '<PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>')
  + task(4, 'C', ea(DEPT, '9'), '<PredecessorLink><PredecessorUID>3</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>')
  + '</Tasks>'
  + '<Resources><Resource><UID>1</UID><ID>1</ID><Name>Crane</Name><Type>1</Type><Initials>CR</Initials><MaxUnits>2</MaxUnits></Resource><Resource><UID>2</UID><ID>2</ID><Name>Cement</Name><Type>0</Type><Initials>CE</Initials><MaxUnits>1</MaxUnits></Resource></Resources>'
  + '<Assignments><Assignment><UID>1</UID><TaskUID>2</TaskUID><ResourceUID>1</ResourceUID><Units>1</Units></Assignment><Assignment><UID>2</UID><TaskUID>3</TaskUID><ResourceUID>2</ResourceUID><Units>1</Units></Assignment></Assignments>'
  + '</Project>';

console.log('— W-35 ExtendedAttribute and OutlineCode into XER-shaped tables —');
const { px, unmapped } = mspxmlToTables(MSP);
const ut = rows(px, 'UDFTYPE'), uv = rows(px, 'UDFVALUE');
same(ut.map(r => [r.udf_type_label, r.table_name, r.logical_data_type]), [['Zone', 'TASK', 'FT_TEXT'], ['Qty', 'TASK', 'FT_FLOAT'], ['Review', 'TASK', 'FT_START_DATE'], ['Cost', 'TASK', 'FT_TEXT'], ['Text3', 'TASK', 'FT_TEXT']], 'user fields: Alias (else FieldName) is the label, FieldName gives the type');
const val = (task, label) => { const t = ut.find(r => r.udf_type_label === label), v = uv.find(r => r.fk_id === String(task) && r.udf_type_id === t.udf_type_id); return v && (v.udf_text || v.udf_number || v.udf_date); };
same([val(2, 'Zone'), val(2, 'Qty'), val(2, 'Review'), val(2, 'Cost'), val(3, 'Zone'), val(3, 'Qty'), val(4, 'Zone')], ['North', '12.5', '2026-01-09 08:00', 'x1', 'South', '7', undefined], 'values sit on the leaf tasks (number, date and text columns)');
check(!uv.some(r => r.fk_id === '1'), 'a value on a summary task is not an activity value');
check(unmapped.some(u => /1 extended attribute value.*summary/.test(u)), 'the summary-task value is named in the not-mapped list: ' + unmapped.filter(u => /extended/.test(u)).join(' | '));
const at = rows(px, 'ACTVTYPE'), ac = rows(px, 'ACTVCODE'), ta = rows(px, 'TASKACTV');
same(at.map(r => [r.actv_code_type, r.actv_code_type_scope]), [['Dept', 'AS_Global']], 'outline code Dept is one global activity code type');
same(ac.map(r => r.short_name), ['Civil', 'Mech', 'Pumps'], 'its three values');
check(ac[2].parent_actv_code_id === ac[1].actv_code_id && ac[0].parent_actv_code_id === '', 'ParentValueID gives the parent code');
const codeOf = (task) => { const r = ta.find(x => x.task_id === String(task)); return r && ac.find(c => c.actv_code_id === r.actv_code_id).short_name; };
same([codeOf(2), codeOf(3), codeOf(4)], ['Civil', 'Pumps', undefined], 'assignments by ValueID; an unknown ValueID (9) assigns nothing');
check(unmapped.some(u => /1 outline code value.*not in/.test(u)), 'the unknown outline code value is counted: ' + unmapped.filter(u => /outline/.test(u)).join(' | '));
check(ut.length > 0 && mspxmlToTables(MSP.replace(/<ExtendedAttributes>[\s\S]*<\/OutlineCodes>/, '')).px.tables.UDFTYPE === undefined, 'a file without them gets no UDF / code tables');

console.log('— F49 and activity codes in the project —');
const { project } = mspxmlToProject(MSP);
const f49 = project.ext && project.ext.F49;
same(f49 && f49.fields.map(f => [f.code, f.name, f.type]), [['Zone', 'Zone', 'text'], ['Qty', 'Qty', 'number'], ['Review', 'Review', 'date'], ['Cost_', 'Cost', 'text'], ['Text3', 'Text3', 'text']], 'F49 fields: code is the label made safe, a standard name (Cost) gets "_"');
same(f49 && f49.values, { A: { Zone: 'North', Qty: 12.5, Review: '2026-01-09', Cost_: 'x1' }, B: { Zone: 'South', Qty: 7 } }, 'F49 values per activity (number as number, date as a day)');
check(f49 && !f49.fields.some(f => f.type === 'enum'), 'ASSUMED: no lookup tables read, so no enum field');
check(!mspxmlToProject(MSP.replace(/<ExtendedAttributes>[\s\S]*<\/ExtendedAttributes>/, '')).project.ext?.F49, 'no ExtendedAttribute, no F49');

console.log('— the import wizard keeps codes with the other carried data —');
const IW = await import('../src/workspace/logic/importWizard.js');
const enc = (s) => new TextEncoder().encode(s);
const A = IW.analyze({ files: [{ name: 'plan.xml', bytes: enc(MSP) }] });
check(A.ok, 'reads (' + A.error + ')');
const ud = A.ok && A.project.ext.F16;
same(ud && [ud.source, ud.values.A.Zone, ud.values.A.Qty, Object.keys(ud.uids).length], ['MSP', 'North', '12.5', 3], 'F16: user field values and the UIDs');
same(ud && [ud.codeTypes.map(t => [t.name, t.values]), ud.codes], [[['Dept', ['Civil', 'Mech', 'Pumps']]], { A: { Dept: 'Civil' }, B: { Dept: 'Pumps' } }], 'F16: code type with its values, codes per activity (the inspector Codes tab reads these)');
check(A.ok && A.carried.some(c => /UDFTYPE/.test(c.text)) && A.carried.some(c => /ACTVTYPE/.test(c.text)), 'the carried list names the user field and code tables');
check(A.ok && A.project.ext.F49 && A.project.ext.F49.fields.length === 5, 'F49 rides along on the wizard project');

console.log('— round trip on the XER text and on MS Project XML —');
const back = parseXER(writeXER(px));
same(['UDFTYPE', 'UDFVALUE', 'ACTVTYPE', 'ACTVCODE', 'TASKACTV'].map(n => rows(back, n)), ['UDFTYPE', 'UDFVALUE', 'ACTVTYPE', 'ACTVCODE', 'TASKACTV'].map(n => rows(px, n)), 'tables survive writeXER / parseXER');
const ub = IW.xerUserData(back, { 2: 'A', 3: 'B', 4: 'C' });
same(ub && [ub.values.A, ub.codes], [ud.values.A, ud.codes], 'xerUserData reads the same values and codes from the written XER');
const rep = { warnings: [] }, out = writeMSPXML(px, { report: rep });
const again = mspxmlToTables(out).px;
same([rows(again, 'TASK').map(t => t.task_code), rows(again, 'TASKPRED').length], [rows(px, 'TASK').map(t => t.task_code), 2], 'MS Project XML written from the tables still reads back the schedule');
// W-35 write-back. ASSUMED (no real MS Project file with custom fields here): FieldIDs follow the numbering of MS Project's field enumeration for Text1-10, Start1-10, Finish1-10,
// Number1-5 and Outline Code1-10; a task's outline code value is the ValueID. What does not fit a slot is named in the msp-udf warning.
const wrote = mspxmlToTables(out).px, wut = rows(wrote, 'UDFTYPE'), wuv = rows(wrote, 'UDFVALUE');
same(wut.map(r => [r.udf_type_label, r.logical_data_type]), ut.filter(r => r.udf_type_label !== 'Text3').map(r => [r.udf_type_label, r.logical_data_type]), 'MS Project XML written from the tables carries the user fields: label and type read back (Text3 has no value on any activity, so it is not written)');
const wval = (task, label) => { const t = wut.find(r => r.udf_type_label === label), v = wuv.find(r => r.fk_id === String(task) && r.udf_type_id === t.udf_type_id); return v && (v.udf_text || v.udf_number || v.udf_date); };
same([wval(2, 'Zone'), wval(2, 'Qty'), wval(2, 'Review'), wval(2, 'Cost'), wval(3, 'Zone'), wval(4, 'Zone')], [val(2, 'Zone'), val(2, 'Qty'), val(2, 'Review'), val(2, 'Cost'), val(3, 'Zone'), val(4, 'Zone')], 'text, number and date values come back on the same activities');
same([rows(wrote, 'ACTVTYPE').map(r => r.actv_code_type), rows(wrote, 'ACTVCODE').map(r => r.short_name)], [['Dept'], ['Civil', 'Mech', 'Pumps']], 'outline code Dept and its three values are written');
const wac = rows(wrote, 'ACTVCODE'), wta = rows(wrote, 'TASKACTV');
check(wac[2].parent_actv_code_id === wac[1].actv_code_id && wta.length === 2 && wta.every(r => r.actv_code_id), 'the value tree and the two assigned codes come back');
check(!rep.warnings.some(w => w.code === 'msp-udf'), 'nothing is lost, so no msp-udf warning: ' + JSON.stringify(rep.warnings.find(w => w.code === 'msp-udf')));
check(/<OutlineCodes>[\s\S]*<ExtendedAttributes>[\s\S]*<Calendars>/.test(out) && /<ExtendedAttribute><FieldID>188743731<\/FieldID><FieldName>Text1<\/FieldName><Alias>Zone<\/Alias>/.test(out), 'definitions come before the calendars in schema order (OutlineCodes, ExtendedAttributes) with the Text1 slot');
{ // more fields than MS Project has slots: the extra ones are named, never silently dropped
  const many = JSON.parse(JSON.stringify(px)), base = many.tables.UDFTYPE.rows[0];
  for (let k = 0; k < 11; k++) { const id = 9500 + k; many.tables.UDFTYPE.rows.push({ ...base, udf_type_id: id, udf_type_name: 'Extra' + k, udf_type_label: 'Extra' + k, logical_data_type: 'FT_TEXT' }); many.tables.UDFVALUE.rows.push({ udf_type_id: id, fk_id: '2', proj_id: '1', udf_date: '', udf_number: '', udf_text: 'v' + k, udf_code_id: '' }); }
  const r2 = { warnings: [] }, o2 = writeMSPXML(many, { report: r2 }), w2 = r2.warnings.find(w => w.code === 'msp-udf');
  check(w2 && w2.ids.length > 0 && w2.ids.every(x => /^(Extra|Cost|Text3)/.test(x) || x === 'Zone' || x === 'Qty') && !w2.ids.includes('Dept'), 'text fields past the 10 Text slots are named in msp-udf: ' + JSON.stringify(w2));
  check(mspxmlToTables(o2).px.tables.UDFTYPE.rows.filter(r => r.logical_data_type === 'FT_TEXT').length === 10, 'ten Text slots are written');
}
{ // a P6 style code: Value is the short code, Description the name; both come back
  const p6 = JSON.parse(JSON.stringify(px)); p6.tables.ACTVCODE.rows[0].short_name = 'CIV'; p6.tables.ACTVCODE.rows[0].actv_code_name = 'Civil works';
  const back6 = mspxmlToTables(writeMSPXML(p6)).px;
  same([rows(back6, 'ACTVCODE')[0].short_name, rows(back6, 'ACTVCODE')[0].actv_code_name], ['CIV', 'Civil works'], 'an outline code value keeps its short code (Value) and its name (Description)');
}

console.log('— W-34 the Gantt Export menu —');
const calls = [];
const items = ioActions.exportMenuItems.call({ openXerDialog: (...a) => calls.push(a) });
const key = (k) => items.find(i => i.key === k);
check(key('xer') && key('p6xml') && key('msp'), 'menu has the P6 .xer, P6 XML and MS Project XML entries: ' + items.map(i => i.key).join());
key('p6xml').onClick(); key('msp').onClick();
same(calls, [[undefined, undefined, 'xml'], [undefined, undefined, 'msp']], 'the XML entries open the Export to P6 dialog on their format');

console.log('— XER export fields (audit against what the importer reads) —');
// source: the hand-built MSP tables plus P6-only fields, as a P6 file would hold them
const src = parseXER(writeXER(px));
for (const r of rows(src, 'TASK')) Object.assign(r, { duration_type: 'DT_FixedUnits', complete_pct_type: 'CP_Phys', priority_type: 'PT_High' });
src.tables.TASK.fields.push('duration_type', 'complete_pct_type', 'priority_type');
src.tables.TASKRSRC.fields.push('act_reg_qty', 'act_reg_cost');
for (const r of rows(src, 'TASKRSRC')) Object.assign(r, { act_reg_qty: r.task_id === '2' ? '6' : '0', act_reg_cost: '0' });
for (const r of rows(src, 'TASK')) if (r.task_id === '2') Object.assign(r, { status_code: 'TK_Active', act_start_date: '2026-01-05 08:00', phys_complete_pct: '50', remain_drtn_hr_cnt: '12' });
const srcText = writeXER(src);
const { project: p6, meta } = xerToProject(srcText, { targetIsBaseline: true });
const res = E.solveCPM(p6);
const out2 = parseXER(projectToXER(p6, res, { cpm: res, start: '2026-01-05', source: srcText, taskIdMap: meta.taskIdMap }));
const byCode = Object.fromEntries(rows(out2, 'TASK').map(t => [t.task_code, t]));
same(['A', 'B', 'C'].map(c => [byCode[c].duration_type, byCode[c].complete_pct_type, byCode[c].priority_type]), [['DT_FixedUnits', 'CP_Phys', 'PT_High'], ['DT_FixedUnits', 'CP_Phys', 'PT_High'], ['DT_FixedUnits', 'CP_Phys', 'PT_High']], 'TASK duration_type, complete_pct_type and priority_type come back from the source file');
const rs = Object.fromEntries(rows(out2, 'RSRC').map(r => [r.rsrc_short_name, r]));
same([rs.CR.rsrc_type, rs.CE.rsrc_type, rs.CR.def_qty_per_hr, rs.CE.def_qty_per_hr], ['RT_Labor', 'RT_Mat', '2', '1'], 'RSRC rsrc_type (the import kept it) and def_qty_per_hr (= the capacity)');
{ // a default the day grid cannot hold (0.5, or one that differs from the rate-table maximum) stays as the source has it; the planner's own capacity change is written
  const s2 = parseXER(srcText), rr = Object.fromEntries(rows(s2, 'RSRC').map(r => [r.rsrc_short_name, r]));
  rr.CR.def_qty_per_hr = '0.5'; rr.CE.def_qty_per_hr = '4';
  s2.tables.RSRCRATE = { fields: ['rsrc_id', 'max_qty_per_hr'], rows: [{ rsrc_id: rr.CE.rsrc_id, max_qty_per_hr: '8' }] };
  const t2 = writeXER(s2), q = xerToProject(t2, { targetIsBaseline: true }), r2 = E.solveCPM(q.project);
  const defs = (project) => Object.fromEntries(rows(parseXER(projectToXER(project, r2, { cpm: r2, start: '2026-01-05', source: t2, taskIdMap: q.meta.taskIdMap })), 'RSRC').map(r => [r.rsrc_short_name, r.def_qty_per_hr]));
  same(defs(q.project), { CE: '4', CR: '0.5' }, 'RSRC def_qty_per_hr: the source default is kept (0.5 is not rounded to 1, 4 is not replaced by the rate maximum 8)');
  same(defs({ ...q.project, resources: q.project.resources.map(r => r.id === 'CR' ? { ...r, cap: 3 } : r) }), { CE: '4', CR: '3' }, 'RSRC def_qty_per_hr: a capacity the planner changed is written');
}
const tr = rows(out2, 'TASKRSRC').find(r => r.task_id === byCode.A.task_id);
same([tr.act_reg_qty, tr.remain_qty, tr.target_qty], ['6', '12', '24'], 'TASKRSRC: actual quantity back, remaining quantity = rate x remaining hours, target unchanged');
const trB = rows(out2, 'TASKRSRC').find(r => r.task_id === byCode.B.task_id);
same([trB.remain_qty, trB.act_reg_qty], [trB.target_qty, '0'], 'a not started assignment keeps remaining = target');
// the MS Project writer now gets a capacity and a material type from the XER export
const mspOut = writeMSPXML(out2);
check(/<Resource><UID>\d+<\/UID><ID>\d+<\/ID><Name>Crane<\/Name><Type>1<\/Type><Initials>CR<\/Initials><MaxUnits>2<\/MaxUnits>/.test(mspOut) && /<Name>Cement<\/Name><Type>0<\/Type>/.test(mspOut), 'MS Project XML from that export keeps the crane capacity and the material type');

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
