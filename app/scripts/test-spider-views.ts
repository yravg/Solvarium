import assert from 'node:assert/strict';
import { importModes } from '../src/io/spiderModes.ts';
import { spiderCosts } from '../src/dashboard/spiderCosts.ts';
import { departmentMembers, savedProfiles, savedPlans, structurePaths, structureOnly } from '../src/io/spiderViewSource.ts';
import { savedHeadingLines, materialRollup, savedObjectCells, emptyBands, objectRows, spiderCell, spiderProjectCode, savedSchedule, sourceSpan, savedSplit, savedColumns, savedFilter, savedTree, savedBeginFraction, savedLeadDays, savedSpiderActive, spiderView } from '../src/analysis/gantt/spiderView.ts';
import { trainingDemo } from '../src/projects/demoTraining.ts';

const profileTags=savedProfiles([[0x7000,0x5401,0],[0x7000,0x6401,1250],[0x3f00,1,20]],{materials:[{Code:'wood'}],costs:[{Code:'labour'}]});
assert.deepEqual(profileTags,[['m_prf_wood','0;1250']]);
assert.equal(spiderCell(...profileTags[0] as [string,string]),'0.00 ; 1 250.00');
assert.deepEqual(savedProfiles([[0x3f00,0x5401,25]],{costs:[{Code:'labour'}]}),[]);
const start=Date.UTC(2022,0,1);
const dated={Code:'a',Start:'01/02/22  06:00:00',Fin:'01/03/22  18:00:00',DurPlanD:'2'};
assert.deepEqual(sourceSpan(dated,start),{start:1.25,finish:2.75});
assert.equal(sourceSpan({...dated,Fin:'02/31/22  09:00:00'},start),null);
const live={S:{a:0},F:{a:2},makespan:2};
const input={activities:[{id:'a',dur:2}],spiderSource:{activities:[dated]}};
assert.equal(savedSchedule(input,live,start).S.a,1.25);
assert.equal(savedSchedule(input,live,start,true).F.a,3);
assert.equal(live.S.a,0);
assert.equal(savedSchedule({...input,activities:[{id:'a',dur:4}]},live,start).S.a,0);
const row = (name: string, data: number[]) => ({
  tags: [[2, 5, name] as [number, number, string]], blob: new Uint8Array(new Uint32Array(data).buffer)
});
const tree = [row('Plant', [0,0,4,1]), row('East', [0,4,0,0])];
assert.deepEqual(structurePaths(tree, ['a']), {a:'Plant / East'});
assert.equal(structurePaths([row('Loop', [0,4,0,4,0])], ['a']), null);
const condition = 'DPH != "Milestone" AND Contains(Name; "rack") OR Contains(Code; "bay")';
const test = savedFilter(condition)!;
assert.ok(test({name:'Rack',dph:'Duration'}));
assert.ok(!test({name:'Rack',dph:'Milestone'}));
assert.ok(test({name:'Other',code:'BAY'}));
assert.equal(savedFilter('unsupported() OR Name = "y"'), null);
const Source = '<Project><GantAct><Columns2>Name 155 -1 Code 73 -1</Columns2><SplitPos0>141</SplitPos0><ScaleUnit>4320</ScaleUnit><CurStruct>alt</CurStruct><Filter>F</Filter><CollapsedGroups><Group>g</Group></CollapsedGroups></GantAct></Project>';
const result = importModes(['GanttRes|GanttMat','GanttAct|GanttMat','GanttAct|GanttRes','GanttAct|GanttRes|GanttMat'].map((f_DoNotShowInTables,i)=>({Name:'Mode '+i,Source,f_DoNotShowInTables})));
assert.deepEqual(result.modes.map(m=>m.gantt.view), ['act','res','mat','table']);
const project = {activities:[{id:'a',name:'Rack'},{id:'b',name:'Other'}],ext:{SPMODES:result},spiderSource:{activities:[],wbsCont:[{Code:'g',Name:'Plant',Level:1}]}};
assert.equal(trainingDemo(project),project);
const mode = result.modes[0];
for (const [visualStyle, links, linksCollapsed, groupInsight] of [
  [0, false, false, 'off'],
  [0x80000000, true, false, 'off'],
  [0x40000000, true, true, 'off'],
  [0xc0000000, true, true, 'off'],
  [0xc0008000, true, true, 'critical'],
] as const) {
  const layout = spiderView({...mode, gantt: {...mode.gantt, visualStyle}}, project);
  assert.deepEqual([layout.links, layout.linksCollapsed, layout.groupInsight], [links, linksCollapsed, groupInsight]);
}
mode.gantt.condition = condition;
assert.equal(spiderView(mode,project).focus?.label,'F');
mode.gantt.filterName = 'Work packages';
const state = spiderView(mode,project);
assert.equal(state.focus?.label,'Work packages');
assert.deepEqual(state.focus?.ids,['a']);
assert.equal(state.ppd,20);
assert.equal(state.paneW,141);
const divided=spiderView({...mode,gantt:{...mode.gantt,bound:1,splitEnd:201}},project);
const panes=savedSplit(divided,savedColumns(divided,null),{tableW:228});
assert.deepEqual([panes.paneL,panes.paneR,panes.leftCols,panes.rightCols,panes.paneW],[141,60,155,73,201]);
assert.equal(savedSplit(state,savedColumns(state,null),{two:false}).two,false);
assert.deepEqual(state.collapsed,{Plant:true});
assert.deepEqual(savedColumns(state,null)?.map(c=>[c.field,c.w]),[['Name',155],['Code',73]]);
assert.equal(state.diagrams,false);
console.log('Spider view source, structure, filter and state passed');

const record = (code:string, data:number[], tags:[number,number,number][] = []) => ({
  tags:[[1,5,code] as [number,number,string],...tags], blob:row('',data).blob
});
const centre = record('net',[0,0,0x15003,4,0]);
centre.blob = centre.blob.slice(2);
const plans = savedPlans([
  {kind:126, records:[centre]},
  {kind:130, records:[record('part',[0,0x13f02,0])]},
  {kind:111, records:[record('a',[],[[0x5003,0x1001,-8],[0x3f02,0x1001,4],[0x3f02,0x1801,12]])]}
]);
const chart = spiderCosts({...project,ext:{SPMODES:{plans}}},{S:{a:0},F:{a:2},makespan:2},{raw:{series:[]},ids:['part','net'],split:'component'});
assert.deepEqual(chart?.series.map((s:any)=>s.pts.at(-1).v),[4,-8]);
const column = savedColumns({...state,spiderFields:['UF']},{cols:[{id:'UF'}],text:()=> '—'},{ext:{SPMODES:{values:{UF:{a:'Value'}}}}});
assert.equal(column?.[0].text({id:'a'}),'Value');

const structure = 'struct_main';
const wbsCont = ['0','2','1','1.2','1.1'].map(BSC=>({Code:'P'+BSC,BSC,Name:'Repeated',StructCode:structure}));
const wbsObjects = ['1.1','1.2'].map(n=>({ObjCode:'A'+n,ParentCode:'P'+n,StructCode:structure}));
const main=savedTree({wbsCont,wbsObjects},structure)!;
assert.deepEqual(main.order,['0','0 / 1','0 / 1 / 1.1','0 / 1 / 1.2','0 / 2']);
materialRollup(main,'m_pln_wood',{'A1.1':3,'A1.2':-5,unrelated:500});
assert.equal(main.groups['0'].m_pln_wood,-2);
assert.equal(main.groups['0 / 1 / 1.1'].m_pln_wood,3);
assert.equal(main.groups['0 / 2'].m_pln_wood,undefined);
assert.equal(main.numbers['A1.1'],'1.1.1');
assert.equal(savedTree({wbsCont,wbsObjects},'other'),null);
assert.equal(savedLeadDays({layoutId:'m:abc',rangeFrom:'2025-01-01'},Date.UTC(2025,1,1)),31);
assert.equal(savedSpiderActive({tab:'gantt',gantt:state}),true);
assert.equal(savedSpiderActive({tab:'data',gantt:state}),false);
const empty={project:{Code:'Demo'},wbsCont,layouts:[{Source}],calendars:[{}],_decoder:{errors:['an activities dictionary was found but no activities table was read']}};
assert.ok(structureOnly(empty));
assert.ok(!structureOnly({...empty,wbsObjects}));
assert.ok(!structureOnly({...empty,_decoder:{errors:['truncated']}}));
for (const Version of ['123','1234']) {
  const project = {spiderSource:{project:{Code:'EXAMPLE.001',Version}}};
  const code = spiderProjectCode(project,'EXAMPLE.001.' + Version);
  assert.ok(code.length <= 14 && code.endsWith('-' + Version));
  assert.equal(spiderProjectCode(project,'custom-name'),'custom-name');
}
import { assignmentRows, spiderLoads } from '../src/dashboard/spiderLoads.ts';
assert.equal(spiderCell('Code','003'),'003');
assert.equal(spiderCell('VolPlan','12345.67'),'12 345.67');
assert.equal(spiderCell('UF','0',['UF']),'0.00');
assert.equal(spiderCell('Fin','02/10/25  16:00:00'),'02/10/25 16:00');
const loads = spiderLoads({
  activities:[{id:'X',cal:'std'}],calendars:{std:{isWork:[1,0,1]}},
  ext:{SPMODES:{resourceCentres:{team:['R','S']},loads:['R','S'].map(ResCode=>({
    ResCode,OperCode:'X',WorkLoadSum:16,Number:1,Start:'01/01/22  08:00:00',Fin:'01/03/22  16:00:00'
  }))}}
},{measure:'hours',raw:{series:[{text:'P CenterRes:team,Field:WorkLoadSum,Name:Crew,Color:255'},{text:'P Resource:S,Field:WorkLoadSum,Name:Person,Color:0'}]}},start);
assert.deepEqual(loads?.series.map(s=>s?.pts.map(p=>p.v)),[[16,0,16],[8,0,8]]);
assert.deepEqual(loads?.series.map(s=>s?.color),['#ff0000','#000000']);
const objProject = {...input, spiderSource:{...input.spiderSource,resources:[{Code:'R',Number:3,NumPlan:2}],wbsCont:[{...dated,BSC:'0'}]},
  ext:{SPMODES:{loads:[{OperCode:'a',ResCode:'R',Number:2}],values:{WorkLoadPlan:{'res:R':24}}}}};
const objects=objectRows([{key:'R',open:true},{key:'ra_R_a',isChild:true,aid:'a'}],objProject,
  {view:'res',panels:[{desc:{query:{owner:{type:'obs',id:'root'}}}}]},start,10);
assert.equal(objects.length,3);
assert.equal(objects[0].savedValues.WorkLoadPlan,24);
assert.equal(objects[2].segs[0].x,12.5);
assert.equal(objectRows([{kind:'mat',segs:[{}]}],objProject,{view:'mat'},start,10)[0].segs.length,0);
const resourceQuery = {source:'resource',measure:'units',raw:{diag:{Style1:1048576},series:[{text:'P Resource:R,Field:Number,Color:0'}]}};
const missing = spiderLoads(objProject,{...resourceQuery,measure:'hours'},start);
assert.equal(missing?.series[0]?.pts.reduce((sum,p)=>sum+p.v,0),24);
assert.equal(objProject.ext.SPMODES.loads[0].Number,2);
import { savedCapacity, savedBars, savedPhaseEndpoint, savedLink } from '../src/analysis/gantt/spiderBars.ts';
const limit = savedCapacity(objProject,resourceQuery);
assert.deepEqual(limit,{limit:3,background:true});
const sample = {x:10,y:6,w:8,h:100,gap:1,key:'k',color:'blue',value:5};
assert.deepEqual(savedBars([sample],resourceQuery,limit,112,0,5).map(r=>[r.color,r.x,r.w,r.y,r.h]),
  [['#00ff00',9,10,46,60],['blue',9,10,46,60],['#ff0000',9,10,6,40]]);
assert.equal(savedBars([{...sample,value:-5}],{...resourceQuery,source:'material'},null,112,-5,5)[0].color,'#ff0000');
assert.deepEqual(savedBars([sample],undefined,null,112,0,5),[sample]);
const original={OperCode:'a',ResCode:'R',Start:dated.Start,Fin:dated.Fin,EarlyStart:'01/04/22  08:00:00',EarlyFin:'01/05/22  16:00:00'};
assert.equal(assignmentRows({ext:{SPMODES:{loads:[original]}}})[0].Start,original.EarlyStart);
assert.equal(original.Start,dated.Start);
assert.equal(assignmentRows({ext:{SPMODES:{loads:[{...original,EarlyFin:null}]}}})[0].Start,dated.Start);
const outline = savedTree({wbsCont,wbsObjects:[],activities:[]},structure)!;
assert.deepEqual(outline.order,main.order);
assert.equal(emptyBands(outline.order).nodes.get('0 / 1 / 1.1')?.parent,'0 / 1');
import { constrainedDates, savedSummary, startPositions } from '../src/analysis/gantt/spiderDates.ts';
const constraint = {spiderSource:{calendars:[{Code:'work',WeekCode:'week'}],days:[
  {WeekCode:'week',DayNumber:2,Start:'8:00',Fin:'12:00'},{WeekCode:'week',DayNumber:2,Start:'13:00',Fin:'17:00'}],
  activities:[{Code:'A',Calen:'work',StartDir:'01/01/22  08:00:00',DurPlan:'0.96'},{Code:'B',Calen:'work',StartDir:'01/03/22  11:00:00',DurPlan:'2'}]},
  calendars:{work:{isWork:[0,0,1]}}};
assert.deepEqual(constrainedDates(constraint,start).get('A'),{Start:'01/03/22  08:00:00',Fin:'01/03/22  08:57:36'});
assert.equal(constrainedDates(constraint,start).get('B')?.Fin,'01/03/22  14:00:00');
assert.equal(spiderCell('f_PredOpers','A FS; B SS; C FS(2d)'),'A; B SS; C FS(2d)');
assert.deepEqual(savedSummary([{id:'A'},{id:'B'}],{S:{A:1,B:2},F:{A:3,B:4}},10,{x:10,w:30},'Phase')?.blocks,[{left:10,right:40}]);
import {alternateBands} from '../src/analysis/gantt/spiderView.ts';
const alt=alternateBands([{id:'b'},{id:'a'},{id:'c'}],{a:'Site',b:'Site / Block',c:'Site'});
assert.deepEqual(alt.numbers,{a:'1',c:'2',b:'3.1'});
assert.equal(alt.groups.Site.BSC,'0');
import {defaultColumnView} from '../src/analysis/gantt/spiderDefaults.ts';
const defProject={spiderSource:{},ext:{SPMODES:{modes:[mode]}}};
const defaults=defaultColumnView({view:'act',spiderDefaults:true},defProject);
assert.equal(defaults.spiderBound,15);
assert.equal(savedColumns(defaults,null)?.length,47);
assert.equal(defaults.colW.name,300);
assert.equal(defaultColumnView({view:'act',spiderDefaults:true,layoutId:'b:critical'},defProject).spiderFields,undefined);
assert.equal(defaultColumnView({view:'act',spiderDefaults:true},{}).spiderFields,undefined);
import {dateDecoder} from '../src/io/spiderDateFields.ts';
import {materialProfile,workProfile} from '../src/dashboard/spiderProfiles.ts';
const profileProject={...constraint,startDate:'2022-01-01',defaultCal:'work',activities:[{id:'a',cal:'work'}],ext:{SPMODES:{materialPlans:{m:{a:-50}}}}};
const decode=dateDecoder(profileProject);
const monday=(hour:number)=>Date.UTC(2022,0,3,hour)/1000;
const fields=decode([[42,2564,monday(14)],[42,2052,monday(11)],[140,2052,monday(10)],[43,2052,monday(16)],[141,2052,monday(14)]]);
assert.deepEqual(fields,{Start:'01/03/22  10:00:00',Start_COMP:'01/03/22  11:00:00',Start_DIFF:'-0.375',Fin:'01/03/22  14:00:00',Fin_COMP:'01/03/22  16:00:00'});
assert.deepEqual(decode([[42,2564,monday(8)],[140,2052,4294967295]]),{});
assert.equal(spiderCell('Start_DIFF','-0.625'),'-0.62');
assert.equal(spiderCell('Fin_DIFF','-0.375'),'-0.38');
const spanInput={S:{a:2+10/24},F:{a:2+14/24},makespan:3};
assert.equal(materialProfile(profileProject,spanInput,{raw:{diag:{Style:0}}},start,'m')?.[2].v,-50);
assert.equal(materialProfile(profileProject,spanInput,{raw:{diag:{Style:1024}}},start,'m')?.[2].v,50);
assert.equal(materialProfile(profileProject,spanInput,{},start,'m'),null);
assert.deepEqual(workProfile({...constraint,calendars:{work:{isWork:[0,0,1,0,0,0,0,0,0,1]}}},start).weights('work',{start:2+14/24,finish:9+9/24}),[{d:2,share:0.75},{d:9,share:0.25}]);
import {comparisonLabel} from '../src/analysis/gantt/spiderView.ts';
assert.equal(comparisonLabel('Start_COMP',{Start:'Start'}),'BASELINE - Start');
assert.equal(comparisonLabel('Fin_DIFF',{Fin:'Finish'}),'DIFFERENCE - Finish');
assert.equal(comparisonLabel('Other_DIFF',{}),undefined);
assert.equal(spiderCell('z_pln_Materials','12345.125'),'12 345.12');
assert.equal(spiderCell('Prior','23000'),'23 000.00');
import {calendarWeeks,savedTiers,savedStepEnd} from '../src/analysis/gantt/spiderAxis.ts';
const friday=Date.UTC(2021,0,1);
assert.deepEqual(calendarWeeks(friday,12),[{t0:0,t1:3},{t0:3,t1:10},{t0:10,t1:12}]);
assert.equal(savedStepEnd(Date.UTC(2024,1,1),0,'month'),29);
assert.equal(savedStepEnd(Date.UTC(2024,1,1),0,'week'),4);
assert.equal(savedStepEnd(Date.UTC(2024,1,1),4,'week'),11);
assert.equal(savedTiers(friday,366,0.5,()=>true).bottom[0].label,'J');
assert.equal(savedTiers(friday,366,2,()=>true).bottom[1].label,'Feb');
assert.deepEqual(savedTiers(friday,60,3,()=>true).bottom.slice(0,6).map(v=>v.label),['1','2','3','4','5','1']);
assert.equal(spiderCell('LocStart',63),'63.00');
assert.equal(spiderCell('LocFin',0),'0.00');
const begin=savedBeginFraction({layoutId:'m:x',rangeFrom:'2022-01-01',spiderBegin:start/1000+72000});
assert.equal(begin,5/6);
assert.equal(savedTiers(start,30,18,()=>true,begin).bottom[1].x,3);
assert.equal(savedSummary([{id:'a'}],{S:{a:1},F:{a:2}},9,{x:9,w:9},'test',new Map([['a',9]]))?.markers[0],9);
assert.equal(savedTiers(friday,30,20,i=>i===0).bottom[1].bg,'holiday');
const shared=workProfile({spiderSource:{...constraint.spiderSource,resources:[{Code:'r',Calen:'other'}],
  calendars:[...constraint.spiderSource.calendars,{Code:'other',WeekCode:'early'}],
  days:[...constraint.spiderSource.days,{WeekCode:'early',DayNumber:2,Start:'8:00',Fin:'16:00'}]},
  calendars:{work:{isWork:[0,0,1,0,0,0,0,0,0,1]}},ext:{SPMODES:{loads:[{OperCode:'a',ResCode:'r'}]}}},start);
assert.deepEqual(shared.weights('work',{start:2+14/24,finish:9+9/24},'a'),[{d:2,share:2/3},{d:9,share:1/3}]);
import {savedTicks,savedPeriodLabels} from '../src/analysis/gantt/spiderAxis.ts';
assert.deepEqual(savedTicks(-19001,14001,200).map(t=>t.label),['14 001.00','10 000.00','5 000.00','0.00','-5 000.00','-10 000.00','-15 000.00','-19 001.00']);
const planned={activities:[{id:'a'}],ext:{SPMODES:{materialPlans:{m:{a:17}},values:{m_fix_m:{a:9}}}}};
assert.deepEqual(materialProfile(planned,{S:{a:0},F:{a:2},makespan:2},{raw:{diag:{Style:0}}},start,'m'),[{t:0,v:4},{t:1,v:13}]);
const peak=spiderLoads({activities:[{id:'a'},{id:'b'}],ext:{SPMODES:{loads:[
  {OperCode:'a',ResCode:'r',Number:4,Start:'01/03/22 08:00:00',Fin:'01/03/22 11:00:00'},
  {OperCode:'b',ResCode:'r',Number:7,Start:'01/03/22 11:00:00',Fin:'01/03/22 17:00:00'}]}}},
  {measure:'units',raw:{series:[{text:'P Resource:r,Field:Number,Name:Team,Color:0'}]}},start);
assert.equal(peak?.series[0]?.pts[2].v,7);
const projected={...input,startDate:'2022-01-01',ext:{SPMODES:{values:{CostPlan:{a:'55'}}}}};
const curves=spiderCosts(projected,{S:{a:0},F:{a:1},makespan:4},{alap:true,raw:{diag:{},series:[{text:'P Field:CostTotal,Name:Early'},{text:'P Field:CostTotal,Name:Late,Alap:Y'}]}});
assert.deepEqual(curves?.series.map((s:any)=>s.pts.at(-1).v),[55,55]);
assert.equal(savedSchedule({...input,activities:[{id:'a',dur:1,spider:{planD:1}}]},live,start).S.a,1.25);
const dept={kind:118,records:[{tags:[[1,5,'crew'],[482,5,'0']] as [number,number,unknown][],blob:new Uint8Array([0,0,0,0,4,0,0,0,1,0,0,0])}]};
assert.deepEqual(departmentMembers([dept],'crew',['R','T']),['T']);
assert.equal(departmentMembers([dept],'crew',['R']),undefined);
assert.equal(departmentMembers([dept,dept],'crew',['R','T']),undefined);
assert.deepEqual(savedObjectCells({kind:'mat',code:'oak',cells:{consR:''}},[{field:'f_pln_Consum'}],{ext:{SPMODES:{values:{f_pln_Consum:{'mat:oak':4}}}}},String),['4.00']);

assert.deepEqual(savedPeriodLabels([0.025,0.9750000000000001,1200].map(value=>({...sample,value}))).map(b=>b.text),['0.03','0.97','1 200.00']);

import {sourceSeries as savedSeries} from '../src/dashboard/spiderLoads.ts';
const paired={raw:{series:[{text:'P Resource:r,Name:Crew,Color:255'},{text:'P Resource:r,Name:Crew [Baseline],BaseType:Y,Color:16711680'}]}};
assert.equal(savedSeries(paired).length,1);
assert.deepEqual(savedSeries(paired,true),[{kind:'Resource',code:'r',name:'Crew [Baseline]',color:'#0000ff'}]);
import {overloadPath} from '../src/analysis/gantt/spiderBars.ts';
assert.equal(overloadPath([{t:0,v:1},{t:1,v:1},{t:1,v:5},{t:3,v:5},{t:3,v:0}],3,2,112,0,5),'M2.0,46.0L2.0,6.0L6.0,6.0L6.0,46.0');
assert.equal(overloadPath([{t:0,v:1},{t:1,v:2}],3,2,112,0,5),'');
import {evaluateQuery} from '../src/dashboard/query.js';
const pairedPlan=evaluateQuery({...planned,ext:{...planned.ext,F59:{materials:[{id:'M',code:'m',name:'Sample'}]}}},{S:{a:0},F:{a:2},makespan:2},
  {source:'material',ids:['M'],period:'month',cumulative:true,baseline:'baseline',raw:{diag:{Style:0},series:[{text:'P Material:m,Name:Sample'},{text:'P Material:m,Name:Prior,BaseType:Y'}],comparison:{pts:[{t:0,v:12}]}}});
assert.deepEqual(pairedPlan.series.map(s=>[s.name,s.pts.at(-1).v]),[['Sample',17],['Prior',12]]);
import {comparisonKey,savedComparison} from '../src/dashboard/spiderLoads.ts';
import {attachSibling} from '../src/io/spiderSibling.ts';
import {makeCalendar} from '../src/engine/engine.js';
import {buildGanttLowerPanes} from '../src/workspace/logic/ganttViewModel.js';
const baseProject={spiderSource:{project:{Code:'X',Version:'2'}},ext:{SPMODES:{baselineVersion:'1'}}};
const baseQuery={...paired,source:'resource',period:'week'};
const withBase={...baseQuery,raw:{...paired.raw,comparison:{key:comparisonKey(baseProject,baseQuery),pts:[{t:3,v:6}]}}};
assert.equal(savedComparison(baseProject,JSON.parse(JSON.stringify(withBase))).pts[0].v,6);
assert.equal(savedComparison(baseProject,{...withBase,period:'month'}),undefined);
assert.equal(savedComparison(baseProject,{raw:{comparison:{pts:[]}}}),undefined);
assert.equal(savedComparison({...baseProject,ext:{SPMODES:{baselineVersion:'0'}}},withBase),undefined);
const sameNameResources=[{id:'R',name:'Crew'},{id:'S',name:'Crew'},{id:'T',name:'Crew outside department'}];
const scopedResources={
  ...baseProject,resources:sameNameResources,startDate:'2022-01-01',
  activities:[{id:'a'},{id:'b'},{id:'c'}],
  spiderSource:{...baseProject.spiderSource,resources:sameNameResources.map(({id})=>({Code:id}))},
  ext:{SPMODES:{...baseProject.ext.SPMODES,loads:[
    {OperCode:'a',ResCode:'R',Number:2,Start:'01/03/22 08:00:00',Fin:'01/03/22 17:00:00'},
    {OperCode:'b',ResCode:'S',Number:7,Start:'01/03/22 08:00:00',Fin:'01/03/22 17:00:00'},
    {OperCode:'c',ResCode:'T',Number:40,Start:'01/12/22 08:00:00',Fin:'01/12/22 17:00:00'}
  ]}}
};
const datedSchedule={S:{a:2,b:2,c:11},F:{a:3,b:3,c:12},makespan:12};
const nativeResourceQuery={...resourceQuery,period:'week',owner:{type:'obs',id:'dept'},raw:{...resourceQuery.raw,resourceMembers:['R','S']}};
const originalResource={desc:{id:'resource',title:'Resource',form:'histogram',query:nativeResourceQuery,options:{}}};
const resourcePanes=(panelOpts={})=>buildGanttLowerPanes({
  paneKeys:[originalResource],panelDefs:{},descCtx:{viewSchedule:datedSchedule,day0:start,startIso:'2022-01-01'},
  p:scopedResources,bl:datedSchedule,gs:{panelH:100,panelOpts},ppd:8,fmtDate:String,onToggle:()=>{},onMove:()=>{},onPlace:()=>{}
});
const selectedResource=resourcePanes({'d:resource':{resource:'S'}})[0];
assert.deepEqual(selectedResource.desc.query.raw.series,nativeResourceQuery.raw.series);
assert.deepEqual(selectedResource.desc.query.raw.resourceMembers,['R','S']);
const resourceResult=evaluateQuery(scopedResources,datedSchedule,selectedResource.desc.query,{day0:start});
assert.equal(resourceResult.note,undefined);
assert.deepEqual(resourceResult.series[0].pts,[{t:0,v:0},{t:2,v:7}]);
assert.equal(resourcePanes()[0].vmax,2);
const materialProject={...baseProject,...planned, startDate:'2022-01-01',spiderSource:baseProject.spiderSource,ext:{...planned.ext,
  SPMODES:{...planned.ext.SPMODES,baselineVersion:'1'},F59:{materials:[{id:'M',code:'m',name:'Water'}]}}};
const materialQuery={source:'material',ids:['M'],period:'day',cumulative:true,baseline:'baseline',owner:{type:'phase',id:'phase'},
  raw:{diag:{Style:0},members:['a'],stepped:true,series:[{text:'P Material:m,Name:Current'},{text:'P Material:m,Name:Reference,BaseType:Y'}]}};
const materialReference={key:comparisonKey(materialProject,materialQuery),pts:[{t:0,v:2},{t:1,v:5}]};
const materialEntry={desc:{id:'material',title:'Water',query:{...materialQuery,raw:{...materialQuery.raw,comparison:materialReference}},form:'line',options:{}}};
const versionPanes=(version?:string,entry=materialEntry)=>buildGanttLowerPanes({
  paneKeys:[entry],panelDefs:{},descCtx:{viewSchedule:live,day0:start,startIso:'2022-01-01'},
  p:materialProject,bl:live,gs:{panelH:100,panelOpts:{'d:material':{version}}},ppd:8,fmtDate:String,onToggle:()=>{},onMove:()=>{},onPlace:()=>{}
});
assert.equal(versionPanes()[0].paths.length,2);
for(const version of ['baseline','compared']){
  const pane=versionPanes(version)[0];
  assert.ok(pane.versions[version]);
  assert.equal(pane.note,'');
  assert.deepEqual(pane.desc.query.raw.members,['a']);
  assert.deepEqual(pane.legend.map(s=>s.name),['Reference']);
  assert.deepEqual(evaluateQuery(materialProject,live,pane.desc.query,{day0:start}).series[0].pts,
    [{t:0,v:2},{t:1,v:2},{t:1,v:5},{t:2,v:5}]);
}
const unavailable=versionPanes('compared',{desc:{...materialEntry.desc,query:{...materialQuery,raw:{...materialQuery.raw,comparison:{...materialReference,key:'wrong version'}}}}})[0];
assert.equal(unavailable.versions.compared,false);
assert.equal(unavailable.paths.length,0);
assert.equal(unavailable.note,'No baseline schedule given');
const siblingQuery={...materialQuery,ids:['m'],period:'week'};
const siblingProject=structuredClone(materialProject);
siblingProject.ext.SPMODES.modes=[{panes:[{query:siblingQuery}]}];
const sibling={...materialProject,activities:[{id:'a',dur:2,preds:[]}],resources:[],defaultCal:'c',
  calendars:{c:makeCalendar('c','Daily',Array(7).fill(true),6,60)},spiderSource:{project:{Code:'X',Version:'1'}}};
assert.equal(attachSibling(siblingProject,sibling),true);
const reopenedSibling=JSON.parse(JSON.stringify(siblingProject));
const storedQuery=reopenedSibling.ext.SPMODES.modes[0].panes[0].query;
assert.ok(storedQuery.raw.comparisonSource);
const siblingPts=(project,period:string)=>evaluateQuery(project,live,{
  ...storedQuery,period,raw:{...storedQuery.raw,comparisonOnly:true}
},{day0:start,includePeriodSeries:true});
assert.deepEqual(siblingPts(reopenedSibling,'week').periodSeries[0].pts,storedQuery.raw.comparison.pts);
const monthlyReference=siblingPts(reopenedSibling,'month');
assert.equal(monthlyReference.note,undefined);
assert.deepEqual(monthlyReference.periodSeries[0].pts,[{t:0,v:17}]);
assert.equal(monthlyReference.series[0].pts.length,2);
assert.deepEqual(siblingPts(reopenedSibling,'week').periodSeries[0].pts,storedQuery.raw.comparison.pts);
reopenedSibling.ext.SPMODES.baselineVersion='unavailable';
assert.equal(siblingPts(reopenedSibling,'month').note,'No baseline schedule given');
const equalReference={...materialEntry.desc.query,raw:{...materialEntry.desc.query.raw,comparisonOnly:true,
  comparison:{...materialReference,pts:[{t:0,v:2},{t:1,v:2}]}}};
const equalPeriods=evaluateQuery(materialProject,live,equalReference,{day0:start,includePeriodSeries:true});
assert.deepEqual(equalPeriods.periodSeries[0].pts,[{t:0,v:2},{t:1,v:2}]);
assert.equal(equalPeriods.series[0].pts.at(-1).t,2);
assert.deepEqual(savedTicks(0,91,100).map(t=>t.v),[91,80,60,40,20,0]);
assert.deepEqual(savedTicks(0,3700,136).map(t=>t.v),[3700,3000,2000,1000,0]);
import {assignmentOrder} from '../src/io/spiderViewSource.ts';
const resources=[{Code:'A'},{Code:'B'}],assigned=[{ResCode:'A'},{ResCode:'B'},{ResCode:'A'}];
const second=row('B',[0,4,1]);
assert.deepEqual(assignmentOrder([row('A',[0,8,2,0]),second],resources,assigned),[2,0,1]);
for(const invalid of [[0,8,0,0],[0,4,2],[0,8,0,1],[0,8,0,99],[0,8,0]]){
  assert.equal(assignmentOrder([row('A',invalid),second],resources,assigned),undefined);
}
import {phaseMembers} from '../src/analysis/gantt/spiderDates.ts';
const allPhases=phaseMembers([{id:'A'},{id:'B'},{id:'C'}],{A:'1 / X',B:'1 / Y',C:'11'});
assert.deepEqual(allPhases.get('1')?.map(a=>a.id),['A','B']);
assert.deepEqual(allPhases.get('1 / Y')?.map(a=>a.id),['B']);
import {savedExceptions} from '../src/analysis/gantt/spiderView.ts';
const special=importModes([{Name:'Mode 77',Source:'<GantAct><Exceptions><Exception><Code>Break</Code></Exception></Exceptions></GantAct>'}]).modes[0];
const calendarProject={spiderSource:{excepts:[{Code:'Break',Start:'01/02/22  00:00:00',Fin:'01/04/22  00:00:00',Color:'255'}]}};
assert.deepEqual(savedExceptions(calendarProject,special.gantt.exceptions,start,4),[{key:'Break',x:4,w:8,color:'#ff0000'}]);
assert.deepEqual(savedExceptions(calendarProject,[],start,4),[]);
import {capacityLine} from '../src/analysis/gantt/spiderBars.ts';
const capacityBands=savedBars([0,2,4].map((t,i)=>({...sample,x:1+i*10,value:0,t})),resourceQuery,{limit:3,background:true,calendar:[1,0,0,0,1]},112,0,5);
assert.deepEqual(capacityBands.map(r=>r.h),[60,0,60]);
assert.equal(capacityLine(capacityBands),'M0,46H10V106H20V46H30');
import {originalBars} from '../src/analysis/gantt/spiderDates.ts';
const originalDates=[{Code:'first',Start:'01/02/22  12:00:00',Fin:'01/05/22  00:00:00'},{Code:'second',StartDir:'01/01/22  08:00:00'}];
const prior=originalBars(originalDates,Date.UTC(2022,0,1),10);
assert.equal(prior.size,1);
assert.match(prior.get('first')!,/left:15.0px;width:25.0px/);
assert.equal(originalDates[0].Start,'01/02/22  12:00:00');
const spring=savedTiers(Date.UTC(2022,2,31),90,3,()=>true,20/24);
assert.deepEqual(spring.bottom.slice(0,10).map(t=>t.label),['1','2','3','4','1','2','3','4','5','1']);
const tinyGap={S:{a:1,b:2.3},F:{a:2,b:3}};
assert.equal(savedSummary([{id:'a'},{id:'b'}],tinyGap,10,{x:10,w:20},'Phase')?.blocks.length,1);
assert.equal(savedSummary([{id:'a'},{id:'b'}],tinyGap,20,{x:20,w:40},'Phase')?.blocks.length,2);
assert.deepEqual(savedColumns({layoutId:'m:compare',spiderFields:['Start','Start_DIFF','Fin_DIFF']},null)?.map(c=>c.just),['flex-start','flex-end','flex-end']);
assert.deepEqual(savedTicks(0,535000,200).map(t=>t.v),[535000,400000,300000,200000,100000,0]);
assert.equal(savedTicks(0,510000,200)[1].v,450000);
assert.equal(savedTicks(-535000,0,200)[1].v,-100000);

const positions=startPositions(constraint.spiderSource.activities,start,9);
assert.equal(positions.get('A'),3);
assert.deepEqual(savedSummary([{id:'A'}],{S:{A:2},F:{A:3}},9,{x:18,w:9},'test',positions)?.markers,[3]);
assert.deepEqual(savedTicks(0,0.96,86).map(t=>t.label),['0.96','0.80','0.60','0.40','0.20','0.00']);
assert.deepEqual(savedTicks(0,0.41,86).map(t=>t.label),['0.41','0.20','0.00']);
assert.deepEqual(savedTicks(0,1,86).map(t=>t.label),['1.00','0.50','0.00']);
let folds:Record<string,boolean>={'existing':true};
const deptRows=()=>objectRows([{key:'R',open:true},{key:'ra_R_a',isChild:true,aid:'a'}],objProject,
  {view:'res',resFold:folds,panels:[{desc:{query:{owner:{type:'obs',id:'root'}}}}]},start,10,next=>{folds=next});
deptRows()[0].onToggle();
assert.equal(deptRows().length,1);
deptRows()[0].onToggle();
assert.deepEqual(folds,{existing:true});
assert.equal(deptRows().length,3);
assert.equal(savedColumns({layoutId:'m:totals',spiderFields:['z_pln_group']},null)?.[0].just,'flex-end');
const restored=defaultColumnView({view:'act',spiderDefaults:true},{spiderSource:{wbsCont,wbsObjects},ext:{SPMODES:{modes:[mode],groupFields:{P0:{Level:'1',DurPlanD:'12'}}}}});
assert.deepEqual(restored.spiderOrder,main.order);
assert.equal(restored.spiderGroups['0'].DurPlanD,'12');
assert.equal(restored.spiderGroups['0'].Level,'1');
assert.equal(restored.spiderPaths['A1.1'],'0 / 1 / 1.1');
assert.equal(Object.hasOwn(wbsCont[0],'DurPlanD'),false);
import {paneShapes} from '../src/analysis/gantt/diagrams.js';
const periods=paneShapes('histogram',[{color:'blue',pts:Array.from({length:250},(_,t)=>({t,v:1}))}],1.9720624486442069,112,[0,2]);
const adjacent=savedBars(periods.bars,resourceQuery,null,112,0,2);
assert.equal(adjacent.filter((r,i)=>i && Math.round(adjacent[i-1].x+adjacent[i-1].w)!==Math.round(r.x)).length,0);
const leapFebruary=Date.UTC(2024,1,1);
const monthBars=paneShapes('histogram',[{color:'blue',pts:[{t:0,v:8},{t:29,v:8}]}],2,112,[0,10],
  t=>savedStepEnd(leapFebruary,t,'month')).bars;
assert.deepEqual(monthBars.map(bar=>[bar.periodX,bar.periodW]),[[0,58],[58,62]]);
assert.deepEqual(monthBars.map(bar=>bar.closingEdge),[undefined,120]);
assert.equal(spiderCell('DurPlan','1234.5'),'1 234.50');
import {projectStroke,savedAxisWidth,savedPlot} from '../src/analysis/gantt/spiderAxis.ts';
const strokePlot=savedPlot(500,false,true);
const cleanStroke=projectStroke('M0.0,6.0 L15.2,6.0 L15.2,480.0 L76.4,480.0',strokePlot.strokeY);
assert.deepEqual(Array.from(cleanStroke.matchAll(/[ML]([\d.]+),/g),m=>m[1]),['0.0','15.2','15.2','76.4']);
const strokeHeights=Array.from(cleanStroke.matchAll(/,([\d.]+)/g),m=>strokePlot.y(Number(m[1])));
assert.ok(strokeHeights.every(y=>Math.abs(y-Math.floor(y)-0.5)<0.001));
for(const digits of [true,false]){
  const plot=savedPlot(150,digits,true);
  assert.ok(Math.abs(plot.y(digits?20:6)-(digits?18:8))<1e-8);
  assert.ok(Math.abs(plot.y(144)-140)<1e-8);
  assert.equal(savedPlot(150,digits,false).y(144),144);
  assert.equal(savedPlot(150,digits,false).barOffset,0);
  for (const point of [20,35.6,46.3,82,144]) {
    assert.equal(Math.round(plot.y(point+plot.barOffset)),Math.ceil(plot.y(point)-1e-8));
  }
  for(const point of [6,20,38.9,96,144]){
    assert.ok(Math.abs(plot.y(plot.grid(point))-Math.round(plot.y(point))-0.5)<1e-8);
    assert.ok(Math.abs(plot.y(plot.tick(point))-Math.ceil(plot.y(point)-1e-8)-0.5)<1e-8);
    assert.equal(savedPlot(150,digits,false).tick(point),point);
    assert.equal(savedPlot(150,digits,false).grid(point),point);
  }
}
import {comparisonBar} from '../src/analysis/gantt/spiderDates.ts';
const reference=Date.UTC(2022,0,1);
assert.match(comparisonBar('01/03/22 12:00:00','01/07/22 00:00:00',reference,10)!,/left:25.0px;width:35.0px;top:3px/);
assert.match(comparisonBar('01/03/22 12:00:00','01/07/22 00:00:00',reference,10)!,/border-left:1px solid #808080;box-sizing:border-box/);
assert.equal(comparisonBar(undefined,'01/07/22 00:00:00',reference,10),undefined);
assert.equal(comparisonBar('01/03/22 12:00:00','01/03/22 12:00:00',reference,10),undefined);
assert.match(comparisonBar('01/03/22 12:00:00','01/03/22 12:00:00',reference,10,true)!,/left:21.0px;top:3px;.*rotate\(45deg\)/);
assert.equal(comparisonBar(undefined,undefined,reference,10,true),undefined);
const compressed = { S:{a:0,b:7}, F:{a:0,b:8} };
assert.deepEqual(savedSummary([{id:'a'},{id:'b'}],compressed,1,{x:0,w:8},'Short')?.blocks,
  [{left:0,right:4},{left:7,right:11}]);
assert.deepEqual(compressed,{ S:{a:0,b:7}, F:{a:0,b:8} });

const collapsedPhase={top:19,geo:{bar:{x:0,w:100}}};
const endpoint=savedPhaseEndpoint('b',compressed,10,collapsedPhase,'phase');
assert.deepEqual(endpoint,{S:70,F:80,y:29,g:'phase'});
assert.deepEqual(savedPhaseEndpoint('missing',compressed,10,collapsedPhase,'phase'),{S:0,F:100,y:29,g:'phase'});
assert.equal(savedLink('FS',{S:25,F:70,y:10},endpoint),'M70.0,14.0 L70.0,19.0 V24.0');
assert.equal(savedLink('FF',endpoint,{S:0,F:80,y:10}),'M80.0,25.0 L80.0,20.0 V15.0');

assert.equal(savedTicks(-535000,0,200)[1].label,'- 100 000.00');
assert.equal(savedAxisWidth(savedTicks(-535000,0,200),false),96);
assert.equal(savedAxisWidth(savedTicks(0,91,100),false),58);
assert.equal(savedAxisWidth(savedTicks(0,91,100),true),11);

const objectComparison={spiderGroups:{'0':{Start_COMP:dated.Start, Fin_COMP:dated.Fin}}};
const materialBars=objectRows([{kind:'root'},{kind:'mat'}],objProject,{...objectComparison,view:'mat'},start,10);
const resourceBars=objectRows([{key:'R',open:true},{key:'ra_R_a',isChild:true,aid:'a'}],objProject,
  {...objectComparison,view:'res',panels:[{desc:{query:{owner:{type:'obs',id:'root'}}}}]},start,10);
for (const rows of [resourceBars,materialBars]){
  assert.match(rows[0].compareStyle,/left:12.5px;width:15.0px/);
  assert.equal(rows[0].segs[0].color,'#0000b0');
  assert.equal(rows[1].compareStyle,undefined);
}
assert.equal(resourceBars[2].segs[0].color,'#8cff8c');

const advances=(s:string)=>Number(s.endsWith('r'))+Array.from(s).reduce((n,c)=>n+('il'.includes(c)?2:' ,t'.includes(c)?3:c==='r'?4:/[A-Z]/.test(c)?8:6),0);
assert.deepEqual(savedHeadingLines('Calendar',16,advances),['Cal','en','da','r']);
assert.deepEqual(savedHeadingLines('Duration, Days',37,advances),['Duratio','n, ','Days']);
assert.deepEqual(savedHeadingLines('Name',150,advances),['Name']);
const capsWidth=(s:string)=>Array.from(s).reduce((n,c)=>n+(c==='I'||c===' '?3:c==='F'?6:c==='-'?4:7),0);
assert.deepEqual(savedHeadingLines('COMPRESS',38,capsWidth),['COMPR','ESS']);
assert.deepEqual(savedHeadingLines('COMPRESS',42,capsWidth),['COMPRE','SS']);

const signedPlot=savedPlot(100,false,true);
const signedScale=signedPlot.project(-7,3)!;
assert.equal(signedPlot.project(2,2),null);
assert.equal(signedPlot.project(-Infinity,1),null);
assert.equal(savedPlot(100,false,false).project(0,3),null);
assert.equal(Math.round(signedPlot.y(signedScale(-7)+signedPlot.barOffset)),90);
assert.equal(Math.round(signedPlot.y(signedScale(0)+signedPlot.barOffset)),33);
const barSource={...sample,baseValue:0,value:3.1};
const rawBefore=JSON.stringify(barSource);
const projectedBar=savedBars([barSource],resourceQuery,null,100,0,10)[0];
assert.equal(Math.round(signedPlot.y(projectedBar.y+signedPlot.barOffset)),65);
assert.equal(JSON.stringify(barSource),rawBefore);
const earlyShift={activities:[{id:'first',cal:'normal'},{id:'second',cal:'normal'}],
  spiderSource:{resources:[{Code:'extra',Calen:'short'}],
    calendars:[{Code:'normal',WeekCode:'A'},{Code:'short',WeekCode:'B'}],
    days:[2,3].flatMap(DayNumber=>[{WeekCode:'A',DayNumber,Start:'8:00',Fin:'17:00'},{WeekCode:'B',DayNumber,Start:'8:00',Fin:'15:00'}])},
  ext:{SPMODES:{loads:[
    {OperCode:'first',ResCode:'extra',Number:1,Start:'01/03/22 08:00:00',Fin:'01/04/22 17:00:00'},
    {OperCode:'first',ResCode:'R',Number:2,Start:'01/03/22 08:00:00',Fin:'01/04/22 17:00:00'},
    {OperCode:'second',ResCode:'R',Number:5,Start:'01/03/22 15:00:00',Fin:'01/04/22 17:00:00'}
  ]}}};
assert.deepEqual(spiderLoads(earlyShift,resourceQuery,start)?.series[0]?.pts.slice(2).map(p=>p.v),[5,7]);
const edgeAt=(peak:number)=>Math.round(signedPlot.y(signedPlot.project(0,peak)!(peak)+signedPlot.barOffset));
assert.equal(edgeAt(3),9);
assert.equal(edgeAt(4),8);
for (const period of ['day','week','month']) {
  const cumulativeCost={...resourceQuery,source:'cost',cumulative:true,period};
  for(const peak of [3,4,0.1+0.2,124.001]){
    const [middle,top]=savedBars([0.5,1].map(r=>({...barSource,value:r*peak})),cumulativeCost,null,100,0,peak);
    assert.equal(Math.round(signedPlot.y(top.y+signedPlot.barOffset)),8);
    assert.equal(Math.round(signedPlot.y(middle.y+signedPlot.barOffset)),49);
    assert.equal(top.value,peak);
  }
}

const withDigits=savedPlot(150,true,true);
const excess=savedBars([{...sample,value:60}],resourceQuery,{limit:40,background:true},136,0,60,14).at(-1)!;
assert.equal(Math.round(withDigits.y(excess.y+14+withDigits.barOffset)),19);
const contour=(boundary:number)=>withDigits.y(+capacityLine([{capacity:true,x:0,y:boundary,w:3}],150,14).split(',')[1].split('H')[0]);
assert.equal(contour(20),19.5);
assert.equal(contour(144),140.5);
assert.equal(contour(20+124/3),59.5);
const previous=JSON.parse(withBase.raw.comparison.key!);
previous[0]=2;
assert.equal(savedComparison(baseProject,{...withBase,raw:{...withBase.raw,comparison:{...withBase.raw.comparison,key:JSON.stringify(previous)}}}),undefined);
assert.equal(savedComparison(baseProject,{...withBase,measure:'hours'}),undefined);

import {savedCostSteps} from '../src/analysis/gantt/spiderBars.ts';
const pairedCosts={source:'cost',alap:true,cumulative:true,raw:{diag:{},stepped:true}};
const levels=(vs:number[])=>({pts:vs.map((v,i)=>({t:Math.ceil(i/2)*7,v}))});
const earlyLate=[levels([0,0,8,8,8,8,10,10,10,10]),levels([0,0,0,0,4,4,10,10,10,10])];
assert.deepEqual(savedCostSteps(earlyLate,pairedCosts),earlyLate.map(s=>s.pts.slice(2,8)));
assert.equal(earlyLate[0].pts.length,10);
assert.equal(savedCostSteps(earlyLate,{...pairedCosts,alap:false}),null);
assert.equal(savedCostSteps(earlyLate,{...pairedCosts,raw:{stepped:true}}),null);
assert.equal(savedCostSteps([levels([0,0]),levels([0,0])],pairedCosts),null);
assert.equal(savedCostSteps([levels([0,0]),levels([0,0,5])],pairedCosts),null);

const assignedProject={...objProject,ext:{SPMODES:{...objProject.ext.SPMODES,values:{
  Start_COMP:{a:'01/03/22 12:00:00'},Fin_COMP:{a:'01/07/22 00:00:00'}
}}}};
const assignedRows=objectRows([{key:'R',open:true},{key:'ra_R_a',isChild:true,aid:'a'}],assignedProject,
  {...objectComparison,view:'res',panels:[{desc:{query:{owner:{type:'obs',id:'root'}}}}]},reference,10);
assert.equal(assignedRows[1].compareStyle,undefined);
assert.equal(resourceBars[2].compareStyle,undefined);
assert.match(assignedRows[2].compareStyle,/left:25.0px;width:35.0px;top:3px/);
assert.equal(assignedRows[2].segs[0].x,12.5);

// All-zero saved diagram axis (Mode 115) and Mode 047 small-plot ticks at equal height (h=100, strip=14 -> 86)
assert.deepEqual(savedTicks(0,0,200).map(t=>t.label),['0.00']);
assert.deepEqual(savedTicks(0,0.50,86).map(t=>t.label),['0.50','0.20','0.00']);
assert.deepEqual(savedTicks(0,0.53,86).map(t=>t.label),['0.53','0.40','0.20','0.00']);
assert.deepEqual(savedTicks(0,0.42,86).map(t=>t.label),['0.42','0.20','0.00']);
assert.deepEqual(savedTicks(0,0.95,86).map(t=>t.label),['0.95','0.80','0.60','0.40','0.20','0.00']);
assert.deepEqual(savedTicks(0,1.90,86).map(t=>t.label),['1.90','1.50','1.00','0.50','0.00']);

// Mixed-range per-series cumulative cost curves: full-span series spans week 1..end while mid-span series leaves leading blank weeks and drops trailing excess weeks
import {bucketSeries} from '../src/dashboard/query.js';
import {modesOf} from '../src/dashboard/panes.js';
const mixedStart='2022-04-04', mixedDay0=Date.parse(mixedStart+'T00:00:00Z');
const mixedProject={
  startDate:mixedStart,
  defaultCal:'c',
  calendars:{c:{week:[true,true,true,true,true,true,true],day0:1}},
  activities:[
    {id:'full',cal:'c',dur:28},
    {id:'mid',cal:'c',dur:5},
    {id:'offset',cal:'c',dur:5}
  ],
  ext:{SPMODES:{plans:[
    {code:'TOT',centre:true,name:'Total',amounts:{full:280,mid:70}},
    {code:'DIR',centre:true,name:'Direct',amounts:{mid:70}},
    {code:'ZERO',centre:true,name:'Zero',amounts:{}},
    {code:'NET',centre:true,name:'Net zero',amounts:{mid:70,offset:-70}}
  ]}}
};
const mixedSched={S:{full:0,mid:16,offset:16},F:{full:28,mid:21,offset:21},makespan:28};
const mixedIds=['TOT','DIR','ZERO','NET'];
const mixedQuery={raw:{diag:{Style:'66',f_DiagramShape:'Histogram'},series:mixedIds.map(id=>({text:'P CenterCost:'+id}))},ids:mixedIds,split:'costCentre',cumulative:true};
const mixedRes=spiderCosts(mixedProject,mixedSched,mixedQuery);
assert.ok(mixedRes && mixedRes.series.length===4);
const defaultShape=spiderCosts(mixedProject,mixedSched,{...mixedQuery,raw:{...mixedQuery.raw,diag:{Style:'66'}}});
assert.deepEqual(defaultShape,mixedRes);
const totBuckets=bucketSeries(mixedRes.series[0],'week',true,mixedDay0,true);
const dirBuckets=bucketSeries(mixedRes.series[1],'week',true,mixedDay0,true);
const zeroBuckets=bucketSeries(mixedRes.series[2],'week',true,mixedDay0,true);
assert.deepEqual(totBuckets.pts.map(p=>p.t),[0,7,14,21]);
assert.deepEqual(dirBuckets.pts.map(p=>p.t),[14]);
assert.equal(dirBuckets.pts[0].v,70);
assert.deepEqual(zeroBuckets.pts,[]);
assert.deepEqual(bucketSeries(mixedRes.series[3],'week',true,mixedDay0,true).pts,[{t:14,v:0}]);
for(const query of [{...mixedQuery,raw:{...mixedQuery.raw,stepped:true}},
                   {...mixedQuery,raw:{...mixedQuery.raw,diag:{...mixedQuery.raw.diag,f_DiagramShape:'Line'}}},
                   {...mixedQuery,cumulative:false}]){
  const result=spiderCosts(mixedProject,mixedSched,query)!;
  const points=bucketSeries(result.series[1],'week',query.cumulative,mixedDay0,true).pts;
  assert.deepEqual(points.map(p=>p.t),[0,7,14,21,28]);
  assert.deepEqual(points.map(p=>p.v),query.cumulative?[0,0,70,70,70]:[0,0,70,0,0]);
}

const costDiag=(name:string,id:string,components=false)=>'<Diag><ObjName>'+name+'</ObjName><Style>66</Style><DurPlan>1</DurPlan>'+
  '<f_DiagramShape></f_DiagramShape><Graph><Source>P CenterCost:'+id+',Name:'+name+'</Source></Graph>'+
  (components?'<SubGraph><Source>P CenterCost:TOT,Name:Total</Source></SubGraph>':'')+'</Diag>';
const importedCostModes=importModes([{Name:'Mixed cost diagrams',Source:
  '<GantAct><Diags>'+costDiag('Histogram','DIR')+costDiag('Stepped line','DIR',true)+
  costDiag('Net zero histogram','NET')+'</Diags></GantAct>'
}]).modes;
const mixedImport={...mixedProject,ext:{SPMODES:{...mixedProject.ext.SPMODES,modes:importedCostModes}}};
for(const data of [mixedImport,JSON.parse(JSON.stringify(mixedImport))]){
  const opened=modesOf(data)[0];
  assert.deepEqual(opened.panes.map(desc=>[desc.form,Object.hasOwn(desc.query.raw,'stepped'),Object.hasOwn(desc.query.raw.diag,'f_DiagramShape'),desc.query.raw.diag.f_DiagramShape]),[
    ['histogram',false,true,''],['line',false,true,''],['histogram',false,true,'']
  ]);
  const panes=spiderView(opened,data).panels;
  assert.deepEqual(panes.map(({desc})=>[desc.form,desc.query.raw.stepped,desc.query.raw.diag.f_DiagramShape]),[
    ['histogram',undefined,''],['line',true,''],['histogram',undefined,'']
  ]);
  const charts=panes.map(({desc})=>evaluateQuery(data,mixedSched,desc.query,{startIso:mixedStart}));
  assert.deepEqual(charts[0].series[0].pts,[{t:14,v:70}]);
  assert.deepEqual(charts[2].series[0].pts,[{t:14,v:0}]);
  assert.deepEqual(charts[1].series[0].pts[0],{t:0,v:0});
  assert.deepEqual(charts[1].series[0].pts.at(-1),{t:35,v:70});
}

const explicitProfiles=Object.fromEntries(savedProfiles([
  [0x3f00,0x5401,50],[0x3f00,0x6401,20],
  [0x3f01,0x5401,999],[0x3f01,0x6401,0]
],{costs:[{Code:'included'},{Code:'outside'}]}).map(([key,pair])=>[key,{full:pair}]));
const accrualProject={...mixedProject,activities:[mixedProject.activities[0]],ext:{SPMODES:{
  values:explicitProfiles,
  plans:[{code:'TOT',centre:true,name:'Total',components:['included'],amounts:{full:140}}]
}}};
const accrualQuery={...mixedQuery,ids:['TOT'],raw:{...mixedQuery.raw,series:[{text:'P CenterCost:TOT'}]}};
const accrualSchedule={S:{full:0},F:{full:14},makespan:14};
const accrued=spiderCosts(accrualProject,accrualSchedule,accrualQuery)!;
assert.equal(accrued.explicitAccrual,true);
assert.deepEqual(bucketSeries(accrued.series[0],'week',true,mixedDay0,true).pts,[{t:0,v:85},{t:7,v:140}]);
const older=spiderCosts({...accrualProject,ext:{SPMODES:{...accrualProject.ext.SPMODES,values:{}}}},accrualSchedule,accrualQuery)!;
assert.deepEqual(bucketSeries(older.series[0],'week',true,mixedDay0,true).pts,[{t:0,v:70},{t:7,v:140}]);
assert.equal(savedPeriodLabels([{...sample,value:12.294999999999998}],2,true)[0].text,'12.29');
