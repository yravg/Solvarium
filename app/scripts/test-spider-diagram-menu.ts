import assert from 'node:assert/strict';
import {diagramActions,diagramOrder,menuPosition,timeStripActions} from '../src/analysis/gantt/diagramActions.ts';

const log:string[]=[];
const panes=['one','two','three'].map(key=>({
  key,
  title:key,
  onSettings:()=>log.push(key+':settings'),
  onParameters:()=>log.push(key+':parameters'),
  onRecalculate:()=>log.push(key+':recalculate'),
  onPrint:()=>log.push(key+':print'),
  onPlace:()=>log.push(key+':place'),
  onClose:()=>log.push(key+':delete'),
  onDeleteAll:()=>log.push(key+':deleteAll')
}));

for(const pane of panes){
  const acts=diagramActions(pane);
  assert.deepEqual(acts.map(a=>a.id),['settings','parameters','recalculate','print','place','delete','deleteAll']);
  assert.deepEqual(acts.filter(a=>a.sepBefore).map(a=>a.id),['recalculate','delete']);
  assert.ok(acts.every(a=>!a.disabled));
  for(const a of acts)a.run();
}
assert.deepEqual(log,[
  'one:settings','one:parameters','one:recalculate','one:print','one:place','one:delete','one:deleteAll',
  'two:settings','two:parameters','two:recalculate','two:print','two:place','two:delete','two:deleteAll',
  'three:settings','three:parameters','three:recalculate','three:print','three:place','three:delete','three:deleteAll'
]);

const partial=diagramActions({key:'ro',title:'ReadOnly',onClose:()=>{}});
assert.deepEqual(partial.map(a=>[a.id,a.disabled]),[
  ['settings',true],['parameters',true],['recalculate',true],['print',true],['place',true],['delete',false],['deleteAll',true]
]);

const timeLog:string[]=[];
const timeActs=timeStripActions({onSettings:()=>timeLog.push('settings'),onZoom:(z)=>timeLog.push('zoom:'+z)});
assert.deepEqual(timeActs.map(a=>a.id),['settings','whole','fromDD','year','quarter','month','week','day','hour']);
assert.equal(timeActs[0].bold,true);
assert.deepEqual(timeActs.filter(a=>a.sepBefore).map(a=>a.id),['year']);
for(const a of timeActs)a.run();
assert.deepEqual(timeLog,['settings','zoom:whole','zoom:fromDD','zoom:year','zoom:quarter','zoom:month','zoom:week','zoom:day','zoom:hour']);

assert.deepEqual(menuPosition(391,800,286,145,390,844),{left:100,top:695});

const app={_custom:{proj:{id:1,cutoffId:3,code:'TEST'}}};
const entries=panes.map(p=>({desc:{id:p.key}}));
const original={panels:entries,layoutId:'m:test',diagrams:true};
const storage=new Map<string,string>();
Object.defineProperty(globalThis,'sessionStorage',{value:{getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v)}});
diagramOrder(app,{...original,panels:[entries[2],entries[0]]});
assert.deepEqual(diagramOrder(app,original,true).panels,[entries[2],entries[0]]);
assert.equal(entries.length,3);
diagramOrder(app,{...original,panels:[entries[1],'workload',entries[2]]});
assert.deepEqual(diagramOrder(app,original,true).panels,[entries[1],'workload',entries[2]]);
diagramOrder(app,{...original,panelHs:{'d:one':20,'d:two':600},panelOpts:{'d:one':{title:'Renamed',period:'week',cumulative:false},'d:two':{showGraphs:false}}});
const restored=diagramOrder(app,original,true);
assert.deepEqual(restored.panelHs,{'d:one':20,'d:two':600});
assert.deepEqual(restored.panelOpts,{'d:one':{title:'Renamed',period:'week',cumulative:false},'d:two':{showGraphs:false}});
assert.equal(diagramOrder(app,{...original,layoutId:'m:other'},true).panelOpts,undefined);
for(const panels of [['unknown'],['cost','cost'],['cost','workload','material','eva','scurve']]){
  diagramOrder(app,{...original,panels});
  assert.equal(diagramOrder(app,original,true),original);
}
diagramOrder(app,{...original,panels:[entries[2]]});
app._custom.proj.cutoffId++;
assert.equal(diagramOrder(app,original,true),original);
console.log('Scoped Spider diagram menu, time strip menu, bounds, ordering, source immutability and cutoff isolation passed');
