import assert from 'node:assert/strict';
import { importModes } from '../src/io/spiderModes.ts';
import { spiderCosts } from '../src/dashboard/spiderCosts.ts';
import { savedPlans, structurePaths } from '../src/io/spiderViewSource.ts';
import { savedColumns, savedFilter, spiderView } from '../src/state/spiderView.ts';
import { trainingDemo } from '../src/projects/demoTraining.ts';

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
mode.gantt.condition = condition;
const state = spiderView(mode,project);
assert.deepEqual(state.focus?.ids,['a']);
assert.equal(state.ppd,20);
assert.equal(state.paneW,141);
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
