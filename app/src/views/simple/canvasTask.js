import { assess, remaining } from '../../projects/demoRisk.js';
import { solveCPM } from '../../engine/engine.js';

export const actions=['Delay by 5 days','Recover 3 days','Review finish risk','Show critical activities','Review milestones'];
export const taskText={heading:'New linked task',edit:'Linked task',from:'Start from',question:'What should Skedy do?',hint:'Try “Recover 2 days” or “Delay #ID by 5 days”.',help:'Local schedule tools · Working days · Original plan stays unchanged',add:'Add task',run:'Run with Skedy',running:'Calculating…',cancel:'Cancel',remove:'Remove task',open:'Open task',pending:'To do',new:'Add task from',source:'From',parent:'vs parent',review:'Review result',done:'Done',branch:'Linked scenario',unknown:'Choose a schedule action below, or save this as a task for later.',invalid:'Enter 1 to 365 whole working days.',missing:'Choose an unfinished activity using #ID.',short:'Recovery must leave at least one working day.',empty:'Enter a task first.',moved:'milestones move vs parent',critical:'unfinished critical activities',risk:'Finish risk',milestones:'Milestone review',path:'Critical activities',schedule:'Schedule review',none:'None',current:'Current CPM',todo:'Task',activity:'Activity',automatic:'Automatic · lowest float',change:'Change',finish:'Finish',target:'Target',print:'Print comparison',close:'Close'};
const T=taskText;
export function runLinkedTask(parent,raw,start) {
  const query=raw.trim(), project=parent.project;
  const input=query.replace(/#([^\s,;]+)/g,'').replace(/[?.!]+$/,'').trim().replace(/\s+/g,' ');
  const ids=[...query.matchAll(/#([^\s,;]+)/g)].map(m=>m[1].replace(/[.:?!]+$/,''));
  const match=input.match(/^(?:(?:please|what if|can you|could you|what if we) )?(delay|slip|recover|recovery|crash)(?: by)? (\d+)(?: (?:working )?(?:days?|wd|d))?$/i);
  const cpm=solveCPM(project);
  if(!cpm.ok) throw Error(T.missing);
  const open=project.activities.filter(a=>remaining(a)>0 && a.kind!=='WBS');
  if(match){
    const days=Number(match[2]);
    if(days<1 || days>365)throw Error(T.invalid);
    if(ids.length>1)throw Error(T.missing);
    const id=ids[0]??parent.driver;
    const driver=id!=null?open.find(a=>String(a.id).toLowerCase()===String(id).toLowerCase()):open.sort((a,b)=>cpm.TF[a.id]-cpm.TF[b.id] || remaining(b)-remaining(a))[0];
    if(!driver)throw Error(T.missing);
    const delta=/delay|slip/i.test(match[1])?days:-days;
    if(remaining(driver)+delta<1)throw Error(T.short);
    const field=driver.status==='Active'?'remain':'dur';
    const next={...project,activities:project.activities.map(a=>a!==driver?a:{...a,[field]:remaining(a)+delta})};
    const result=assess(next,start,parent.target);
    return {...result,project:next,driver:driver.id,name:driver.name,title:delta>0?`Delay +${days} wd`:`Recovery -${days} wd`,detail:`${driver.id} · ${driver.name}\n${remaining(driver)} → ${remaining(driver)+delta} wd`,changed:true};
  }
  if(ids.length)throw Error(T.unknown);
  const review=()=>({project,...assess(project,start,parent.target),driver:parent.driver});
  if(/^(?:show |review |check |what is the |what are the )?(?:the )?critical (?:path|activities|tasks)$/i.test(input)){
    const list=open.filter(a=>cpm.critical.has(a.id));
    return {...review(),title:T.path,detail:`${list.length} ${T.critical}\n`+list.map(a=>`${a.id} · ${a.name}`).join('\n')};
  }
  if(/^(?:show |review |check )?(?:the )?milestones?(?: dates)?$/i.test(input)){
    const data=review();
    return {...data,title:T.milestones,detail:data.milestones.map(m=>`${m.date} · ${m.id} · ${m.name}`).join('\n')||T.none};
  }
  if(/^(?:(?:show|review|check|assess|analyse|analyze) )?(?:the )?(?:finish risk|risk|schedule risk|schedule|plan|p80|finish date)$/i.test(input)){
    const data=review();
    return {...data,title:/schedule$|plan$/i.test(input)?T.schedule:T.risk,detail:[data.p80&&`P50 ${data.p50} · P80 ${data.p80}`,data.review.action,data.review.reason].filter(Boolean).join('\n')};
  }
  throw Error(T.unknown);
}

export function taskRecord(id,parent,body,r,x,y) {
  if(!r)return {id,parent,body,x,y};
  const {project,source,run,milestones,...summary}=r;
  const a=r.changed && project.activities.find(v=>v.id===r.driver);
  return {id,parent,body,x,y,summary,days:a?remaining(a):null};
}
export function restoreTasks(items,roots) {
  const byId=new Map(roots.map(n=>[n.id,n])),out=[];
  for(const t of items){
    const parent=byId.get(t?.parent);
    if(!parent?.r || typeof t.body!=='string' || !Number.isFinite(t.x) || !Number.isFinite(t.y) || byId.has(t.id))continue;
    const n={...t};
    if(t.summary){
      let project=parent.r.project;
      if(t.summary.changed)project={...project,activities:project.activities.map(a=>a.id!==t.summary.driver?a:{...a,[a.status==='Active'?'remain':'dur']:t.days})};
      n.r={...t.summary,project};
    }
    byId.set(t.id,n);out.push(n);
  }
  return out;
}
