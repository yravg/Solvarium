import { startSimulation } from '../../analysis/risk/mcPool.js';
import { addDays } from '../xlsxGantt.js';
import { need } from './model.js';

export async function verifyRisk(project,risk,day0){
  const {cfg,opts,curve,costCurve,tracked}=risk;
  need(opts.startDate===day0 && Number.isSafeInteger(opts.iterations) && opts.iterations>0 && opts.iterations<=100000 && opts.iterations*project.activities.length<=100000000 && Number.isSafeInteger(opts.seed),'The simulation exceeds the replay limits or is missing its seed.');
  need(Array.isArray(curve) && curve.length===21 && (!costCurve || costCurve.length===21),'Missing risk comparison data.');
  const run=await new Promise((resolve,reject)=>startSimulation({project,cfg,opts},{onDone:resolve,onError:e=>reject(new Error(String(e)))}));
  const fail='The simulated results differ from the saved run. Open its original project version and rerun it.';
  need(run.ok && !run.cancelled && run.tracked[0]===tracked && run.iterations===opts.iterations && !!run.hasCost===!!costCurve,fail);
  const dates=run.finish[0].slice().sort((a,b)=>a-b),cost=run.hasCost?run.cost.slice().sort((a,b)=>a-b):null;
  const match=(a,x)=>x.every((v,i)=>v===a[Math.ceil(a.length*Math.max(.001,i/20))-1]);
  need(match(dates,curve) && (!cost || match(cost,costCurve)),fail);
  const point=i=>addDays(day0,Math.max(0,Math.floor(curve[i]-1)));
  return {p10:point(2),p50:point(10),p80:point(16),p90:point(18),days:curve,iterations:opts.iterations,seed:opts.seed,tracked,mode:cfg.mode,cost:costCurve};
}
