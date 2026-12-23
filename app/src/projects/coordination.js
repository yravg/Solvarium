import { solveCPM } from '../engine/engine.js';
import { deriveChart } from '../analysis/tlchart/derive.js';
import { actStartDay } from '../util/finishDay.js';
import { runHealth, dcmaCounts, dcmaCoreFindings } from '../agent/dcma.js';
import { isoOf, dayOf } from '../workspace/logic/projectProps.js';
import { finish } from './demoRisk.js';

const key=id=>String(id).trim();
const locked=a=>a.dur<=0 || a.actFinish!=null || a.status==='Complete' || a.hammock || ['LOE','WBS','hammock'].includes(a.kind);
const active=a=>a.status==='Active' || a.actStart!=null;
const field=a=>active(a)?'remain':'dur';
const duration=a=>a[field(a)]??a.dur;
export function parseUpdates(text,source='Planner') {
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>s.trim());
  if(!lines.length) throw Error(`${source}: empty update`);
  const cells=s=>s.split(/[,\t]/).map(x=>x.trim().replace(/^"([^"]*)"$/,'$1'));
  const names=cells(lines[0]).map(x=>x.toLowerCase());
  const extended=names.join()==='id,days,contractor,actualstart,addfs';
  if(!extended && (!/^(id|activity id)$/.test(names[0]) || !['days','remaining','remaining days'].includes(names[1]) || names.length>3 || (names[2] && names[2]!=='contractor')))throw Error(`${source}: use ID,Days,Contractor`);
  if(lines.length===1)throw Error(`${source}: no rows`);
  return lines.slice(1).map((s,i)=>{
    const row=cells(s);if(row.length!==names.length || !row[0] || !/^\d+$/.test(row[1]))throw Error(`${source}: check row ${i+2}`);
    return {id:row[0],days:Number(row[1]),source,contractor:row[2]||source,...(extended?{actual:row[3],addFS:row[4]}:{})};
  });
}
export function scheduleUpdates(master,incoming,source){
  const byId=new Map(master.activities.map(a=>[key(a.id),a]));
  const rows=[],exceptions=[];
  if(!incoming?.activities?.length)throw Error(`${source}: no activities`);
  const logic=a=>JSON.stringify((a.preds||[]).map(p=>JSON.stringify([key(p.id),p.type||'FS',p.lag||0])).sort());
  const seen=new Set();
  for(const a of incoming.activities){
    if(seen.has(key(a.id)))throw Error(source+': duplicate submission '+a.id);
    seen.add(key(a.id));
    const b=byId.get(key(a.id));
    const reason=!b?'unknown ID':a.name!==b.name?'name mismatch':a.status!==b.status || (a.actStart??null)!==(b.actStart??null) || (a.actFinish??null)!==(b.actFinish??null)?'progress differs '+JSON.stringify([b.status,b.actStart,b.actFinish])+' → '+JSON.stringify([a.status,a.actStart,a.actFinish]):logic(a)!==logic(b)?'logic differs '+logic(b)+' → '+logic(a):a.cal!==b.cal?'calendar differs':null;
    if(reason){exceptions.push(`${source} · ${a.id}: ${reason}`);continue;}
    if(duration(a)!==duration(b))rows.push({source,contractor:source,id:a.id,days:duration(a)});
  }
  return {rows,exceptions};
}
export function consolidate(master,rows,start=master.startDate){
  const byId=new Map(master.activities.map(a=>[key(a.id),a]));
  if(byId.size!==master.activities.length)throw Error('Duplicate activity IDs in master');
  const patch=new Map(),changes=[];
  for(const r of rows){
    const a=byId.get(key(r.id));
    if(!a || locked(a))throw Error(`${r.source}: ${r.id} is unknown or protected`);
    if(!Number.isInteger(r.days)||r.days<1||r.days>3650)throw Error(`${r.id}: expected 1 to 3650 working days`);
    if(patch.has(a.id))throw Error(`${r.id}: duplicate submission from ${patch.get(a.id).source} and ${r.source}`);
    const next={...a};
    if(r.actual){
      const d=dayOf(r.actual,start);
      if(active(a)||r.addFS||!/^\d{4}-\d{2}-\d{2}$/.test(r.actual)||!Number.isInteger(d)||d<0||isoOf(d,start)!==r.actual||!Number.isInteger(master.dataDate)||d>=master.dataDate)throw Error(r.id+': expected a new actual start before the master data date');
      Object.assign(next,{status:'Active',actStart:d});
    }
    if(r.addFS){
      const pred=byId.get(key(r.addFS));
      if(!pred||pred===a||active(a)||(a.preds||[]).some(p=>key(p.id)===key(pred.id)))throw Error(r.id+': invalid or existing predecessor');
      next.preds=[...(a.preds||[]),{id:pred.id,type:'FS',lag:0}];
    }
    next[field(next)]=r.days;
    patch.set(a.id,{source:r.source,next});changes.push({...r,id:a.id,name:a.name,from:duration(a),field:field(next)});
  }
  const project={...master,activities:master.activities.map(a=>patch.get(a.id)?.next??a)};
  if(rows.some(r=>r.addFS||r.actual))solve(project);
  return {changes,project};
}
function solve(project){const cp=solveCPM(project);if(!cp.ok)throw Error(cp.error||'Invalid network');return cp;}
export function locations(p){
  const chart=deriveChart({...p,activities:p.activities.map(a=>({...a,codes:Array.isArray(a.codes)?a.codes:[]}))},{userData:p.ext?.F49});
  const byId=new Map((chart.mapping||[]).map(m=>[m.id,m]));
  const mapped=[],excluded=[];
  for(const a of p.activities){
    if(locked(a))continue;
    const m=byId.get(a.id),match=/\b(hall|segment|platform|zone|level|floor|pier|span|block|bay|section)\s*(\d+)\b/i.exec(a.name||'');
    const useName=match && m?.source!=='udf' && m?.source!=='code';
    if(!m&&!useName){excluded.push(a.id);continue;}
    const lo=useName?+match[2]:Math.min(m.xs,m.xf),hi=useName?lo+1:Math.max(m.xs,m.xf);
    const space=useName?match[1].toLowerCase():m.source==='udf'?'location':m.token.toLowerCase().replace(/\d.*/,'').trim();
    const group=[space,m?.group||''].join(':');
    mapped.push({id:a.id,name:a.name,lo,hi,group,source:useName?'name':m.source,band:`${m?.group||''} ${space} ${lo}${useName?'':' to '+hi}`.trim()});
  }
  return {mapped,excluded};
}
export function conflicts(map,cp){
  const rows=map.mapped.map(m=>({...m,s:cp.S[m.id],f:cp.F[m.id]})).sort((a,b)=>a.s-b.s);
  const pairs=[];
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length && rows[j].s<rows[i].f;j++){
    const a=rows[i],b=rows[j];if(a.group!==b.group || b.f<=a.s || a.f<=a.s || b.f<=b.s)continue;
    const lo=Math.max(a.lo,b.lo),hi=Math.min(a.hi,b.hi);
    if(lo>hi || (lo===hi && a.lo!==a.hi && b.lo!==b.hi))continue;
    pairs.push({a:a.id,b:b.id,band:a.band,start:b.s,end:Math.min(a.f,b.f)});
    if(pairs.length>5000)throw Error('More than 5,000 overlaps. Review a smaller package.');
  }
  return {rows,pairs};
}
function score(p,map){const cp=solve(p);return {p,cp,...conflicts(map,cp)};}
const marks=p=>p.activities.filter(a=>a.dur===0 && a.kind!=='LOE');
export async function coordinate(master,start,updates=[],opts={}){
  if(!start||!master.activities.length||master.activities.length>1200)throw Error('Use a dated network of 1 to 1,200 activities');
  const progress=async(name,text)=>{if(opts.cancel?.())throw Error('Cancelled');await opts.onStep?.({name,text});};
  const original=solve(master),{project,changes}=consolidate(master,updates,start);
  await progress('Schedule editor',`${updates.length} submitted · ${changes.filter(r=>r.from!==r.days).length} duration changes`);
  const map=locations(project),initial=score(project,map),milestones=marks(project);
  const health=(p,c)=>dcmaCoreFindings(runHealth(p,c));
  const flags=health(project,initial.cp);
  await progress('Assurance',`${dcmaCounts(flags).fail} failed checks · ${milestones.length} milestones`);
  await progress('Location analyst',`${map.mapped.length} mapped · ${map.excluded.length} unmapped · ${initial.pairs.length} potential overlaps`);
  let best=initial,trials=0;const links=[];
  const deadline=opts.hold!==false,limit=opts.resolve?96:0;
  const byId=new Map(project.activities.map(a=>[a.id,a]));
  while(best.pairs.length && trials<limit){
    let win=null;
    for(const {a,b} of best.pairs){
      for(const [pred,succ] of [[a,b],[b,a]]){
        if(trials>=limit || active(byId.get(succ)))continue;
        const to=best.p.activities.find(x=>x.id===succ);
        if(to.preds.some(x=>x.id===pred && x.type==='FS' && x.lag>=0))continue;
        const p={...best.p,activities:best.p.activities.map(x=>x!==to?x:{...x,preds:[...x.preds,{id:pred,type:'FS',lag:0}]})};
        trials++;if(trials%8===0)await progress('Sequence search',`${trials} tested · ${best.pairs.length} remaining`);
        const cp=solveCPM(p);if(!cp.ok || cp.F[pred]>cp.S[succ])continue;
        if(deadline && (cp.makespan>initial.cp.makespan || milestones.some(m=>cp.S[m.id]>initial.cp.S[m.id])))continue;
        const candidate={p,cp,...conflicts(map,cp),pred,succ};
        if(candidate.pairs.length>=best.pairs.length)continue;
        if(!win || candidate.pairs.length<win.pairs.length || (candidate.pairs.length===win.pairs.length && cp.makespan<win.cp.makespan))win=candidate;
      }
      if(win || trials>=limit)break;
    }
    if(!win)break;
    links.push({pred:win.pred,succ:win.succ});best=win;
  }
  const dates=m=>[original,initial.cp,best.cp].map(c=>isoOf(actStartDay(m,c.S[m.id]),start));
  const ends=[original,initial.cp,best.cp].map(c=>finish(start,c.makespan));
  await progress('Schedule analyst',`${trials} sequences tested · ${links.length} links proposed · ${best.pairs.length} remaining`);
  const checks=health(best.p,best.cp);
  await progress('Report writer',`Finish ${ends[0]} → ${ends[2]} · ${dcmaCounts(checks).fail} failed checks`);
  return {changes,links,trials,ends,hold:deadline,checks,originalChecks:dcmaCounts(health(master,original)),submittedChecks:dcmaCounts(flags),excluded:map.excluded,rows:best.rows.map(r=>({...r,baseS:original.S[r.id],baseF:original.F[r.id]})),before:initial.pairs,after:best.pairs,milestones:milestones.map(m=>({id:m.id,name:m.name,dates:dates(m)})),project:best.p};
}
