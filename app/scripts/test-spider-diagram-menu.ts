import assert from 'node:assert/strict';
import {diagramActions,diagramOrder,menuPosition} from '../src/analysis/gantt/diagramActions.ts';
const log:string[]=[];
const panes=['one','two','three'].map(key=>({key,title:key,onMove:(d:number)=>log.push(key+d),onClose:()=>log.push(key+'close'),onPlace:()=>log.push(key+'place')}));
for(const [i,pane] of panes.entries()){
  const acts=diagramActions(pane,i,3);
  assert.equal(acts[0].disabled,i===0);
  assert.equal(acts[1].disabled,i===2);
  for(const a of acts)if(!a.disabled)a.run();
}
assert.deepEqual(log,['one1','oneplace','oneclose','two-1','two1','twoplace','twoclose','three-1','threeplace','threeclose']);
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
for(const panels of [['unknown'],['cost','cost'],['cost','workload','material','eva','scurve']]){
  diagramOrder(app,{...original,panels});
  assert.equal(diagramOrder(app,original,true),original);
}
diagramOrder(app,{...original,panels:[entries[2]]});
app._custom.proj.cutoffId++;
assert.equal(diagramOrder(app,original,true),original);
console.log('Scoped pane actions, bounds, ordering, source immutability and cutoff isolation passed');
