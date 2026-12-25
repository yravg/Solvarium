import { priceProject } from '../../analysis/timecost/costs.js';
import { crashModel } from '../../analysis/timecost/crash.js';
import { replay,tcResult } from '../../analysis/timecost/model.js';
import { need,stable } from './model.js';

export function repeatCuts(project,cpm,setup){
  const {inputs,ops,softened,result}=setup;
  need(Array.isArray(ops) && ops.length<=1000 && ops.length*project.activities.length<=4000000 && ops.every(o=>o.type==='manual' || o.type==='auto'),'Invalid time-cost steps.');
  const price=priceProject(project,cpm,inputs,null);
  const model=crashModel(project,inputs,{normalDirect:price.direct,coverage:price.coverage.state});
  const state=replay(model,ops,softened);
  need(state.m.ok && state.log.length===ops.length+1 && result && stable(tcResult(state))===stable(result),'Time, cost or sequence changed. Open the source version and run the scenario again.');
  return state;
}
export function crashSpec(mo,scenarios,reference){
  return {title:mo.project.name || mo.name,day0:mo.day0,base:{name:reference,project:mo.project,res:mo.cpm},cases:scenarios.map(sc=>{
    const crash={inputs:sc.inputs,ops:sc.ops,softened:sc.softened,result:sc.result};
    const state=repeatCuts(mo.project,mo.cpm,crash);
    return {name:sc.name,project:state.m.p,res:state.m.res,options:{cuts:state.cuts,crash}};
  })};
}
