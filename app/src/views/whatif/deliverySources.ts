// @ts-nocheck
import { deliveryLabels } from './deliveryLabels.ts';

export const modeOf=r=>r?.mode==='spider-rsc'?'spider':r?.mode==='airl'?'airl':'cpm';
function entry(app,s){
  const res=s.res || s.plan,mode=s.plan?'early':s.used || s.mode || modeOf(res);
  let project=s.project.calendars?s.project:{...s.project,calendars:app.project.calendars},level;
  if(mode==='spider'){
    const live=app.project,c=app.calcState().level;
    level={field:c.field,direction:c.direction,variant:c.variant};
    if(!project.spiderSource)project=app.spiderSyncEdit({...project,spiderSource:live.spiderSource,spiderFp:live.spiderFp,spiderFpR:live.spiderFpR});
  }
  return {name:s.name,project,res,mode,level,order:s.order,note:[s.note,s.simop].filter(Boolean).join(' / ')};
}
export function fromEntries(app,entries,base=0){
  const plans=entries.map(s=>entry(app,s));
  return {title:app.project.name || deliveryLabels().saved,day0:app.day0ISO?.() || app.state.startDate || app.project.startDate,base:plans[base],cases:plans.filter((_,i)=>i!==base)};
}
export async function savedPlans(app?: any,list?: any,planOf?: any){
  const active=app.activeScenarioId,reference=active && app._scenarioBase || {project:app.project,order:app.order};
  const items=[{...reference,name:deliveryLabels().reference},...list];
  const {planForAsync,scenarioEngine}=await import('../../workspace/logic/scenarioPlan.ts');
  const engine=scenarioEngine(app),live=app.project;
  const entries=[];
  for(const s of items){
    const p=planOf && s!==items[0]?planOf(s.project):await planForAsync(app,s.project,{engine,order:s.order});
    if(app.project!==live)throw new Error(deliveryLabels().riskFail);
    entries.push({...s,used:p.used,res:p.res});
  }
  return fromEntries(app,entries);
}
export function simplePlan(project,base,start,option,params){
  return {title:project.name || deliveryLabels().saved,day0:start,base:{name:deliveryLabels().reference,project,res:base,mode:modeOf(base)},cases:[{name:option.eventName || deliveryLabels().recovery+' · '+option.targetId,project:option.nextProject,res:option.nextCpm,mode:modeOf(option.nextCpm),options:params,note:option.affected?.map(a=>a.change).join(' / ') || option.linkedToIds?.join(', ')}]};
}
export function boardSpec(title,day0,cards){
  const card=r=>({name:r.title,project:r.project,expectedFinish:r.day,...(r.p50?{risk:{kind:'demo',iterations:250,seed:7123,target:r.target,p50:r.p50,p80:r.p80,end:r.end,probability:r.probability}}:{})});
  return {title,day0,base:card(cards[0]),cases:(cards.length>1?cards.slice(1):cards).map(card)};
}
export async function solutionSpec(project,day0,choices,ref){
  const {solutionProject}=await import('../../agent/workflow/explore.js');
  const convert=({name,levers,sol,source,starts})=>({name,levers,project:solutionProject(source || project,levers || {},sol),mode:'airl',order:sol.order,expectedFinish:sol.calendarDays,options:{crews:sol.crews,holds:sol.holds,starts}});
  return {title:project.name || deliveryLabels().saved,day0,base:ref?convert(ref):{name:deliveryLabels().reference,project},cases:choices.map(convert)};
}
export async function optimizedSpec(r,plans,settings,tgt){
  const plan=plans.find(p=>p.id===r.planId) || plans[0];
  let source=plan.project;
  if(r.type==='targeted'){
    const {accelEdits}=await import('../../analysis/timecost/accel.ts');
    const after=new Map(accelEdits(source,Object.entries(tgt?.cuts || {}).map(([id,take])=>({id,take}))).map(e=>[e.activityId,e.after]));
    source={...source,activities:source.activities.map(a=>after.has(a.id)?{...a,dur:after.get(a.id)}:a)};
  }
  return solutionSpec(plan.project,plan.startDate,[{source,name:r.scenarioName+' · '+r.n,levers:settings.find(s=>s.id===r.scenarioId)?.levers,sol:r.sol,starts:r.S}]);
}
export async function threeSpec(project,day0,names){
  const {variantProject,evaluate}=await import('../../workspace/logic/riskScenarios.js');
  const item=slot=>{const p=variantProject(project,slot);return {name:names[slot],project:p,res:evaluate(p,project).res};};
  return {title:project.name || deliveryLabels().risk,day0,base:{...item('exp'),name:deliveryLabels().reference},cases:['opt','exp','pes'].map(item)};
}
