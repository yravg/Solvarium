import { solveCPM, airl, makeCalendar, makeOrder, auditSchedule } from '../../engine/engine.js';
import { validateProject, issueText } from '../../engine/validate.js';
import { actStartDay, actFinishDay, finishDayOf } from '../../util/finishDay.js';
import { addDays, daysBetween } from '../xlsxGantt.js';
import { studySource, forecast, describeEdit } from '../../workspace/logic/whatIfFile.js';
import { runSpiderLevel, levelledForApp } from '../../analysis/parity/spiderLevel.js';

export const version='Solvarium.review/1';
export const need=(ok,message)=>{if(!ok)throw new Error(message);};
const keyOK=k=>!['__proto__','constructor','prototype'].includes(k);
export function stable(value) {
  return JSON.stringify(value,(k,v)=>{
    need(keyOK(k),'Invalid record key.');
    if(typeof v==='number')need(Number.isFinite(v),'A case contains a non-finite number.');
    if(ArrayBuffer.isView(v) || v instanceof Set)return Array.from(v);
    if(v instanceof Map)return Object.fromEntries(v);
    if(!v || typeof v!=='object' || Array.isArray(v))return v;
    return Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]]));
  });
}
const date=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && addDays(d,0)===d;
const fields=(p,keys)=>Object.fromEntries(keys.split(' ').filter(k=>p[k]!==undefined).map(k=>[k,p[k]]));
const compact=p=>({
  ...fields(p,'key name unit horizon defaultCal resources activities dayCost deadlineWd penaltyPerDay currency dataDate startDate hoursPerDay lagCalendar progressMode schedulingOptions scheduleOptions constraints wbs codes costAccounts'),
  calendars:Object.fromEntries(Object.entries(p.calendars).map(([id,c])=>[id,fields(c,'id name week day0 horizon exceptions workExceptions hoursPerDay')]))
});
const grid=(p,r)=>p.activities.map(a=>[a.id,r.S[a.id],r.F[a.id]]);
const capture=(s,lab)=>{
  const {project:p,res,mode='cpm'}=s;
  need(p && (!res || res.ok!==false),'Run the plan before exporting.');
  return {...fields(s,'name note edits spare levers level risk options expectedFinish targetDate'),mode,
    ...(lab?{}:{project:compact(p)}),
    ...(mode==='spider' || s.risk?.opts?.spiderRsc?{spiderSource:p.spiderSource}:{}),
    ...(mode==='airl'?{order:res?.order?.length?res.order:s.order || makeOrder(p,'LST')}:{}),
    ...(res?{shown:grid(p,res),span:res.makespan}:{})};
};
export function record(spec) {
  const {src,book}=spec;
  const input={version,solver:'day-grid/1',...fields(spec,'title day0 target deadline source notes'),
    base:capture(spec.base),cases:spec.cases.map(s=>capture(s,src))};
  if(src){
    input.lab={kind:src.kind,layout:src.layout,meta:fields(src.meta,'day0 asPlanned sheetName p6Dates styleSignature subDay warnings'),reviewed:!!spec.reviewed};
    if(book && src.layout==='gantt'){
      const view=book.bytes instanceof Uint8Array?book.bytes:new Uint8Array(book.bytes);
      need(view.length && view.length<=50*1024*1024,'Missing or oversized workbook.');
      input.lab.workbook=btoa(Array.from({length:Math.ceil(view.length/32768)},(_,i)=>String.fromCharCode(...view.subarray(i*32768,(i+1)*32768))).join(''));
      input.lab.ext=/\.xlsm$/i.test(book.name)?'xlsm':'xlsx';
    }
  }
  return JSON.parse(stable(input));
}
function limits(p) {
  const H=p.horizon;
  need(Array.isArray(p.activities) && p.activities.length>0 && p.activities.length<=35000 && Array.isArray(p.resources) && Number.isInteger(H) && H>0 && H<=50000 && (p.resources.length+Object.keys(p.calendars).length)*H<=16000000,'Schedule exceeds the replay limits.');
  need([...p.activities,...p.resources].every(a=>typeof a?.id==='string' && a.id && !(a.id in Object.prototype) && !/[\t\n\r]/.test(a.id)),'Check activity and resource IDs before delivery.');
}
function inflate(s,day0){
  const p=s.project;limits(p);
  let horizonTotal=0;
  const calendars=Object.fromEntries(Object.entries(p.calendars).map(([id,c])=>{
    horizonTotal+=c.horizon;
    need(Array.isArray(c.week) && c.week.length===7 && Number.isInteger(c.day0) && c.day0>=0 && c.day0<7 && Number.isInteger(c.horizon) && c.horizon>0 && c.horizon<=50000 && horizonTotal<=3000000,'A calendar cannot be replayed.');
    return [id,{...c,...makeCalendar(c.id,c.name,c.week,c.day0,c.horizon,{nonWorkDays:c.exceptions,workDays:c.workExceptions})}];
  }));
  return {...p,startDate:day0,calendars,...(s.spiderSource?{spiderSource:s.spiderSource}:{})};
}
export function solve(p,s,day0){
  const checks=validateProject(p);
  need(checks.ok,issueText(checks.errors));
  const cpm=solveCPM(p);need(cpm.ok,cpm.error || 'Unable to solve the critical path.');
  let r=cpm;
  if(s.mode==='early')r={...cpm,S:cpm.ES,F:cpm.EF};
  else if(s.mode==='airl'){
    need(Array.isArray(s.order) && s.order.length===p.activities.length && new Set(s.order).size===p.activities.length,'Missing priority order.');
    r=airl(p,s.order);
  }else if(s.mode==='spider'){
    const run=runSpiderLevel(p,s.level || {});need(run.ok,'Resource leveling could not reproduce this plan.');
    r=levelledForApp(p,run,{day0:Date.parse(day0)});
  }else need(s.mode==='cpm','Unsupported calculation profile.');
  need(r.ok && r.makespan<p.horizon,'The plan could not be replayed within its calendar.');
  need(p.activities.every(a=>r.F[a.id]<=p.calendars[a.cal || p.defaultCal]?.horizon),'The placement extends beyond the working calendar.');
  const audit=auditSchedule(p,r);
  return {res:r,cpm,findings:[...checks.warnings.map(w=>w.message),...audit.problems,...(r.violations || []).map(w=>w.msg || w.kind || 'Constraint violation')],links:audit.checkedLinks};
}
export function compareGrid(p,r,s) {
  if(s.shown)need(s.span===r.makespan && stable(grid(p,r))===stable(s.shown),`Recalculated dates do not match ${s.name || 'the displayed plan'}. Recalculate before sharing.`);
  if(s.options?.starts)need(p.activities.every(a=>s.options.starts[a.id]===r.S[a.id]),'The selected activity placements changed. Recalculate the solution.');
  if(s.expectedFinish!=null)need(s.expectedFinish===r.makespan,'The selected solution changed. Run it again.');
}
const kind={cpm:'CPM',early:'CPM early dates',airl:'AIRL',spider:'Resource-constrained'};
const byMagnitude=(a,b)=>Math.abs(b.delta)-Math.abs(a.delta) || Math.abs(b.startDelta)-Math.abs(a.startDelta);
function result(s,p,day0,labRun,base){
  const {res:r,cpm,findings,links}=solve(p,s,day0);
  compareGrid(p,r,s);
  const rows=p.activities.map(a=>{
    const id=a.id,S=r.S[id],F=r.F[id],old=base?.index.get(id);
    need(Number.isInteger(S) && Number.isInteger(F) && S>=0 && F>=S && F<=p.horizon,'Invalid placement for '+id+'.');
    const start=addDays(day0,labRun?S:actStartDay(a,S)),end=addDays(day0,labRun?Math.max(S,F-1):actFinishDay(a,F));
    const delta=old?daysBetween(old.end,end):0,startDelta=old?daysBetween(old.start,start):0;
    const differences=[];
    if(old){
      if(old.dur!==a.dur)differences.push(`Duration ${old.dur} to ${a.dur} wd`);
      if(old.a.remain!==a.remain)differences.push(`Remaining ${old.a.remain??old.dur} to ${a.remain??a.dur} wd`);
      if(old.a.cal!==a.cal)differences.push(`Calendar ${old.a.cal || 'default'} to ${a.cal || 'default'}`);
      for(const [k,label] of [['preds','Logic'],['req','Resources'],['cstr','Constraint'],['status','Progress']])if(stable(old.a[k])!==stable(a[k]))differences.push(label);
    }else if(base)differences.push('Added');
    return {a,id,name:String(a.name || id),dur:a.dur,old,start,end,delta,startDelta,critical:cpm.critical.has(id),changes:differences.join(' / '),moved:!!(delta || startDelta)};
  });
  const index=new Map(rows.map(row=>[row.id,row]));
  const finish=labRun?.finish || addDays(day0,finishDayOf(r.makespan));
  const changed=rows.filter(x=>x.moved).sort(byMagnitude);
  const removed=base?base.rows.filter(x=>!index.has(x.id)):[];
  const changes=(s.edits || []).map(describeEdit);
  if(!changes.length)for(const row of rows)if(row.changes)changes.push(row.id+' · '+row.changes);
  for(const row of removed)changes.push(row.id+' · Removed');
  return {p,s,res:r,cpm,labRun,name:String(s.name || p.name || 'Schedule'),engine:kind[s.mode],finish,rows,index,changed,removed,changes,findings,links,
    delta:base?daysBetween(base.finish,finish):0};
}
export async function replay(input){
  const {version:v,solver,day0,lab,cases,title,deadline,target}=input;
  need(v===version && solver==='day-grid/1','This case requires a different Solvarium replay version.');
  need(date(day0) && (!deadline || date(deadline)),'Set a valid project start and review date.');
  need(typeof title==='string' && Array.isArray(cases) && cases.length>0 && cases.length<=24,'Select between 1 and 24 scenarios.');
  const baseProject=inflate(input.base,day0);
  let cells=0,activities=0;
  for(const s of [input.base,...cases]){
    const p=s.project || baseProject;limits(p);
    activities+=p.activities.length;cells+=p.horizon*(p.resources.length+Object.keys(p.calendars).length);
    need(activities<=95000 && cells<=24000000 && (!s.edits || (s.edits.length<=500 && s.edits.length*p.activities.length<=4000000)),'Select fewer scenarios for one delivery.');
  }
  const src=lab?studySource({project:baseProject,layout:lab.layout,kind:lab.kind,meta:{...lab.meta,day0}}):null;
  const base=result(input.base,baseProject,day0,src?.base);
  const plans=[];
  for(const s of cases){
    const run=src?forecast(src,s.edits):null;
    if(src){
      need(s.mode==='cpm' && !run.blockers.length && !src.mismatches.length,'Resolve conflicts and source dates in Checks before exporting.');
      need(lab.reviewed || !(src.notes.length || run.warnings.length || s.edits.some(op=>op.kind!=='duration')),'Review assumptions in Checks before exporting.');
    }
    const plan=result(s,run?.project || inflate(s,day0),day0,run,base);
    if(s.options?.crash){
      const {repeatCuts}=await import('./cost.js');
      const state=repeatCuts(base.p,base.cpm,s.options.crash);
      need(stable(state.cuts)===stable(s.options.cuts) && stable(grid(state.m.p,state.m.res))===stable(grid(plan.p,plan.res)),'Crash results differ. Recalculate the schedule.');
      plan.cost=s.options.crash.result;
    }
    if(s.risk?.kind==='monteCarlo'){
      const {verifyRisk}=await import('./risk.js');
      plan.risk=await verifyRisk(plan.p,s.risk,day0);
    }
    if(s.risk?.kind==='demo'){
      need(s.risk.seed===7123 && s.risk.iterations===250,'Unsupported comparison run.');
      const {assess}=await import('../../projects/demoRisk.js');
      const assessed=assess(plan.p,day0,s.risk.target);
      for(const k of ['end','probability','p50','p80'])need(assessed[k]===s.risk[k],'The risk replay no longer matches.');
      plan.risk=s.risk;
    }
    if(target)need(plan.index.has(target),'The watched activity is missing.');
    plan.focus=target?plan.index.get(target):null;
    plan.margin=deadline?daysBetween(plan.focus?.end || plan.finish,deadline):null;
    plans.push(plan);
  }
  const notes=[...(input.notes || []),...(src?.notes || [])];
  return {input,title,day0,src,base,plans,deadline,target,notes};
}
