import {addDays as add,daysBetween as days} from '../../io/xlsxGantt.js';

export interface DiveRow {
  id: string;
  label: string;
  start: string;
  end: string;
  d: number;
  locked: boolean;
  lane: string;
  k?: string;
  code?: string;
  site?: string;
  line?: string;
  batch?: DiveRow;
  partial?: boolean;
  source?: string;
  idle?: number;
  reason?: string;
}

export interface DiveCycleModel {
  dive: DiveRow[];
  heavy: DiveRow[];
  lines: string[];
  lay: Record<string, string>;
  issues: string[];
  standby: number;
  error?: undefined;
}

export interface DiveCycleSolveOpts {
  optimize?: boolean;
  revisit?: boolean;
  earlySpools?: boolean;
  afterMeasure?: boolean;
  extra?: number;
  postLay?: Record<string, string | undefined>;
  review?: number;
  cleanup?: number;
  holdReview?: boolean;
}

const need=(v:unknown,m:string):void=>{if(!v)throw Error(m);};
const latest=(...ds:string[]):string=>ds.reduce((a,b)=>a>b?a:b,'');
const clean=(s:string):string=>s.trim().replace(/\s+/g,' ');
const lane=(r:Record<string,any>):string=>clean(r.a.wbs||'');
const type=(s:string):string=>/^metrology /i.test(s)?'measure':/^tie-in /i.test(s)?'tie':/^as-built survey/i.test(s)?'survey':/^transfer spool/i.test(s)?'transfer':/ PL FCG$/i.test(s)?'flood':/ PL hydro test$/i.test(s)?'test':/^standby/i.test(s)?'wait':/^outward clearance$/i.test(s)?'clear':'fixed';
const idOf=(s:string):string|undefined=>s.toUpperCase().match(/\b[A-Z0-9]+-[A-Z0-9]+-\d+\b/)?.[0];
const linked=(k?:string):boolean=>!!k&&['tie','measure'].includes(k);
const day=(d:unknown):boolean=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&add(d,0)===d;
export function readDiveCycle(rows:Record<string,any>[]):DiveCycleModel|{error:string}|null{
  const pick=(re:RegExp):DiveRow[]=>rows.filter(r=>re.test(lane(r))).map(r=>({id:r.id,label:clean(r.a.name),start:r.start,end:r.end,d:r.a.dur,locked:r.locked,lane:lane(r)})).sort((a,b)=>a.start.localeCompare(b.start));
  const dive=pick(/^DSV\b/i),fab=pick(/^Spool Fabrication\b/i),barge=pick(/^Barge Tie-In Spool/i).filter(r=>/^Transfer Spool/i.test(r.label)),heavy=pick(/^HLV\b/i);
  if(!dive.length)return null;
  try{
    need(dive.length<=240&&fab.length&&barge.length,'Check diving, fabrication and spool barge lanes.');
    for(const seq of [dive,fab,barge,heavy])need(new Set(seq.map(r=>r.lane)).size===1&&seq.every((r,i)=>!r.locked&&r.d>0&&days(r.start,r.end)+1===r.d&&(!i||seq[i-1].end<r.start)),'Use one uninterrupted calendar per vessel with no progress or overlaps.');
    const lines=dive.filter(r=>type(r.label)==='flood').map(r=>r.label.split(' ')[0].toUpperCase());
    need(lines.length>0&&new Set(lines).size===lines.length,'Check pipeline identifiers.');
    const lay:Record<string,string>={},plb=pick(/^PLB\b/i);
    for(const [i,r] of plb.entries())if(/^laydown/i.test(r.label)&&i){
      const match=lines.filter(l=>plb[i-1].label.toUpperCase().includes(l.replace('-',' TO ')));
      if(match.length===1)lay[match[0]]=r.end;
    }
    const byCode=(c:string)=>lines.filter(l=>[l.replace('-',''),l.split('-').reverse().join('')].includes(c));
    const assigned=new Set<string>(),issues:string[]=[];let transfers=0;
    for(const r of dive){
      r.k=type(r.label);
      if(linked(r.k)){
        r.code=idOf(r.label);need(r.code,'Missing spool identifier: '+r.label);
        const [c,site]=r.code!.split('-'),matches=byCode(c);need(matches.length===1&&matches[0].split('-').includes(site),'Check line mapping: '+r.code);r.site=site;r.line=matches[0];
        if(r.k==='measure'){
          const batches=fab.filter(b=>idOf(b.label)===r.code);need(batches.length===1&&!assigned.has(r.code!),'Check fabrication: '+r.code);assigned.add(r.code!);r.batch=batches[0];
        }
      }else if(r.k==='transfer'){
        const b=barge[transfers++];need(b&&b.d===r.d&&b.start===r.start,'No matching spool barge window: '+r.start);
      }else if(['flood','test'].includes(r.k))r.line=r.label.split(' ')[0].toUpperCase();
      else if(r.k==='survey'){
        r.line=/for all/i.test(r.label)?'*':(r.label.split(' ').at(-1)||'').toUpperCase();need(r.line==='*'||lines.includes(r.line),'Unknown survey scope: '+r.label);
      }else if(r.k==='wait'&&!/^standby \((spool fabrication|spool barge|HLV at [^)]*)\)$/i.test(r.label))r.k='hold';
      else if(r.k==='fixed')need(/^(mo|rig-up|transit|inward clearance|field move)$/i.test(r.label),'Map the activity before optimizing: '+r.label);
    }
    need(assigned.size===fab.length&&transfers===barge.length,'Unmatched batch or transfer.');
    for(const c of assigned)need(dive.filter(r=>r.k==='tie'&&r.code===c).length===1,'No unique tie-in for '+c);
    need(dive.filter(r=>r.k==='test').length===lines.length,'Check test count.');
    const survey=dive.filter(r=>r.k==='survey');
    for(const line of lines){
      const ties=dive.filter(r=>r.k==='tie'&&r.line===line),s=survey.filter(r=>r.line==='*'||r.line===line);
      need(ties.length&&s.length===1&&dive.filter(r=>r.k==='test'&&r.line===line).length===1,'Missing or duplicated test, tie-in or survey: '+line);
      if(s[0].start<=ties.at(-1)!.end){s[0].partial=true;issues.push(`${line}: survey ${s[0].start} precedes final tie-in completion ${ties.at(-1)!.end}.`);}
    }
    need(dive.filter(r=>r.k==='clear').length<=1&&(!dive.some(r=>r.k==='clear')||dive.at(-1)!.k==='clear'),'Check final clearance.');
    return {dive,heavy,lines,lay,issues,standby:dive.filter(r=>['hold','wait'].includes(r.k||'')).reduce((n,r)=>n+r.d,0)};
  }catch(e:any){return {error:e.message};}
}
function interfaces(model:DiveCycleModel,lift:Record<string,any>){
  const releases=new Map<string,string>(),clamps:Array<{site:string;start:string}>=[];
  for(const t of lift.results)releases.set(t.site.toUpperCase(),t.finish);
  const h=model.heavy;
  for(const [i,r] of h.entries()){
    const site=r.label.match(/clamp @([A-Z0-9]+)/i)?.[1]?.toUpperCase();if(!site)continue;
    const weld=h.slice(i+1).find(x=>/guard welding/i.test(x.label));
    const j=h.slice(0,i).reverse().find(x=>/ TS$/i.test(x.label));
    const p=lift.results.findIndex((t:any)=>t.site.toUpperCase()===j?.label.toUpperCase().replace(/ TS$/,''));
    need(weld&&p>=0,'Check riser handover: '+site);
    const next=lift.results[p+1],delta=days(j!.end,lift.results[p].finish)+(next?.hold?next.held-next.hydro:0);
    releases.set(site,add(weld!.end,delta));clamps.push({site,start:add(r.start,delta)});
  }
  return {releases,clamps};
}
export function solveDiveCycle(model:any,lift:any,{optimize=true,revisit=false,earlySpools=false,afterMeasure=false,extra=0,postLay={},review=0,cleanup=0,holdReview=false}:DiveCycleSolveOpts={}){
  need(model?.dive&&lift?.results&&[extra,review,cleanup].every(n=>Number.isInteger(n)&&n>=0&&n<=365),'Check inputs and whole-day delays.');
  const {dive,lines}=model as DiveCycleModel,{releases,clamps}=interfaces(model,lift);
  const gates:string[]=[],work:DiveRow[]=[],batches:DiveRow[]=[],blocks:DiveRow[][]=[],fixed:DiveRow[]=[],floors=new Map<string,string>();let candidates=0;
  const batchCodes=new Set(dive.filter(r=>r.batch).map(r=>r.code!));
  const measured=new Set<string>();let slot=false;
  for(const r of dive){
    if(r.k==='transfer')slot=true;
    if(r.k==='measure')measured.add(r.code!);
    if(r.k==='tie')need(slot&&(!batchCodes.has(r.code!)||measured.has(r.code!)),'Missing prior transfer or measurement for '+r.code);
    if(r.k==='flood'){
      const d=postLay[r.line!];need(!d||day(d),'Check post-lay date.');if(!d)gates.push(r.line+': post-lay ROV record required before flooding.');
      const laid=model.lay[r.line!];if(!laid)gates.push(r.line+': verify pipe laydown date.');
      if(laid&&d&&d<=laid)gates.push(r.line+': ROV date must follow laydown '+laid+'.');
      floors.set(r.id,latest(r.start,laid?add(laid,2):'',d?add(d,1):''));
    }
    if(linked(r.k)){
      const release=releases.get(r.site!),early=earlySpools&&r.k==='tie'&&!batchCodes.has(r.code!)&&release&&r.start<=release;
      if(early)gates.push(r.code+': document access before topside or riser release.');
      floors.set(r.id,release&&!early?add(release,1):r.start);
    }
    if(r.k==='wait')continue;
    if(r.k==='survey'&&r.partial){if(revisit)fixed.push({...r,k:'partial'});continue;}
    fixed.push(r);
  }
  for(const r of dive.filter(x=>x.k==='survey'&&x.partial)){
    let i=-1;for(let j=fixed.length-1;j>=0;j--)if(fixed[j].k==='tie'&&(fixed[j].line===r.line||r.line==='*')){i=j;break;}
    fixed.splice(i+1,0,{...r,id:r.id+'-final',label:r.label+(revisit?' · revisit':' · deferred')});
  }
  for(const r of fixed){if(linked(r.k)&&linked(blocks.at(-1)?.[0].k))blocks.at(-1)!.push(r);else blocks.push([r]);}
  let cursor=dive[0].start,fabFree=cursor,standby=0;
  const finished=new Map<string,string>(),tests=new Map<string,string>(),flooded=new Set<string>();
  for(const group of blocks){
    const head=group[0];let best:{at:string;free:string;seq:DiveRow[];built:DiveRow[];wait:number;changes:number;completion:number}|null=null;
    if(head.k==='clear'){
      if(cleanup){work.push({id:'clean',k:'cleanup',label:'Seabed check and debris removal allowance',start:cursor,end:add(cursor,cleanup-1),d:cleanup,locked:false,lane:head.lane,idle:0});cursor=add(cursor,cleanup);}
      if(holdReview)floors.set(head.id,add(latest(...work.filter(x=>x.k==='survey').map(x=>x.end)),review+1));
    }
    const search=(left:DiveRow[],at:string,free:string,seq:DiveRow[],built:DiveRow[],wait:number,changes:number):void=>{
      if(!left.length){candidates++;
        const completion=seq.reduce((sum,r)=>sum+days(cursor,r.end),0);
        if(!best||at<best.at||at===best.at&&(free<best.free||free===best.free&&(completion<best.completion||completion===best.completion&&changes<best.changes)))best={at,free,seq,built,wait,changes,completion};
        return;}
      for(const [i,r] of left.entries()){
        if(i&&(!optimize||group.length>7))break;
        if(r.k==='measure'&&left.slice(0,i).some(x=>x.k==='measure'))continue;
        if(r.k==='tie'&&left.some(x=>x.k==='measure'&&x.code===r.code))continue;
        if(linked(r.k)&&left.slice(0,i).some(x=>x.site===r.site&&x.line===r.line))continue;
        const fab=built.find(b=>b.code===r.code)?.end||finished.get(r.code||'');
        const floor=floors.get(r.id)||(['transfer','test','fixed','hold'].includes(r.k||'')?r.start:'');
        const start=latest(at,floor,r.k==='tie'&&fab?add(fab,1):''),end=add(start,r.d-1);
        const idle=days(at,start),reason=idle?(r.k==='clear'?'Review allowance':fab&&start===add(fab,1)?'Fabrication':r.k==='transfer'?'Barge slot':linked(r.k)&&releases.has(r.site!)?'Lift / riser':'Source or release date'):'';
        let queue=built,next=free;
        if(r.batch){const s=latest(free,afterMeasure?add(end,1):start);next=add(s,r.batch.d+extra);queue=[...built,{...r.batch,code:r.code,start:s,end:add(next,-1),source:r.batch.start}];}
        search(left.filter(x=>x!==r),add(end,1),next,[...seq,{...r,source:r.start,start,end,idle,reason}],queue,wait+idle+(r.k==='hold'?r.d:0),changes+i);
      }
    };
    search(group,cursor,fabFree,[],[],0,0);need(best,'Unresolved sequence: '+head.label);
    const chosen=best!;
    for(const r of chosen.seq){
      if(r.k==='transfer'&&r.start!==r.source)gates.push(`${r.label}: missed ${r.source}. Rebook for ${r.start} before using this trial.`);
      if(r.k==='flood')flooded.add(r.line!);
      if(r.k==='test'){need(flooded.has(r.line!),'Hydro test before flooding.');tests.set(r.line!,r.end);}
      if(r.k==='tie')need(tests.has(r.line!),'Tie-in before hydro test: '+r.code);
    }
    for(const b of chosen.built)finished.set(b.code!,b.end);
    batches.push(...chosen.built);work.push(...chosen.seq);cursor=chosen.at;fabFree=chosen.free;standby+=chosen.wait;
  }
  for(const {site,start} of clamps){const test=tests.get(lines.find(l=>l.split('-').includes(site))||'');if(test&&test>=start)gates.push(`${site}: hydro ends ${test}, not before clamp work ${start}. Revise the lift handover.`);}
  const records=lines.map(line=>{
    const tie=work.filter(x=>x.k==='tie'&&x.line===line).at(-1)!.end,s=work.find(x=>x.k==='survey'&&(x.line===line||x.line==='*'));
    need(s&&s.start>tie,'Final coverage missing after '+line);
    return {line,laid:model.lay[line],tie,survey:s!.end,review:add(s!.end,review),test:tests.get(line),flood:work.find(x=>x.line===line&&x.k==='flood')!.start};
  });
  if(!cleanup)gates.push('Confirm seabed cleanup and debris evidence before demobilization. No separate time allowed.');
  const clearance=work.find(r=>r.k==='clear')?.end||null;
  if(!clearance)gates.push('No outward clearance in this schedule. Vessel release is not modelled.');
  return {work,batches,standby,records,clearance,gates,candidates,tie:latest(...records.map(r=>r.tie)),survey:latest(...records.map(r=>r.survey)),review:latest(...records.map(r=>r.review))};
}
export function surveyRegister(plan:any,evidence:Record<string,Record<string,any>>={}){
  return (plan.records as any[]).map(r=>{
    const proof=evidence[r.line]||{};
    const missing=['rov','video','cp','approval'].filter(key=>!String(proof[key]||'').trim());
    if(!day(proof.accepted)||proof.accepted<r.survey)missing.push('acceptance date on or after final survey');
    if(!day(proof.post)||proof.post>=r.flood||!r.laid||proof.post<=r.laid)missing.push('post-lay inspection between laydown and flooding');
    return {...r,missing,status:missing.length?'Open':'References entered, verify independently'};
  });
}
