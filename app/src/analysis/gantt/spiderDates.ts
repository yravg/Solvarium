import { workProfile } from '../../dashboard/spiderProfiles.ts';
import { sourceSpan } from '../../dashboard/spiderLoads.ts';

type Row=Record<string,any>;
function stamp(origin:number,seconds:number) {
  const iso=new Date(origin+Math.round(seconds)*1000).toISOString();
  return iso.slice(5,7)+'/'+iso.slice(8,10)+'/'+iso.slice(2,4)+'  '+iso.slice(11,19);
}

export function constrainedDates(project:Row,origin:number) {
  const dates = new Map<string,{Start:string,Fin:string}>();
  const src=project.spiderSource;
  if (!Number.isFinite(origin) || !Array.isArray(src?.days) || !Array.isArray(src.calendars)) return dates;
  const {slots}=workProfile(project,origin);
  for(const a of src.activities || []) {
    if(a.Start || a.Fin || !a.StartDir || !(Number(a.DurPlan)>0))continue;
    const bound=sourceSpan({Start:a.StartDir,Fin:a.StartDir},origin);
    const cal=project.calendars?.[a.Calen];
    if(!bound || !cal?.isWork)continue;
    const from=Math.floor(bound.start);
    let left=Math.round(+a.DurPlan*3600),first:number|undefined;
    for(let d=from;d<Math.min(cal.isWork.length,from+3660) && left>0;d++) {
      if(!cal.isWork[d])continue;
      for(const [begin,end] of slots(a.Calen,d)) {
        const start=Math.max(Math.round(bound.start*86400),d*86400+begin);
        const available=d*86400+end-start;
        if(available<=0)continue;
        first??=start;
        if(available>=left){
          dates.set(a.Code,{Start:stamp(origin,first),Fin:stamp(origin,start+left)});
          left=0;
          break;
        }
        left-=available;
      }
    }
  }
  return dates;
}

export function startPositions(rows:Row[] | undefined,origin:number,ppd:number) {
  const positions=new Map<string,number>();
  if(!Array.isArray(rows))return positions;
  for(const {Code,StartDir} of rows) {
    if(!StartDir || !Code)continue;
    const span=sourceSpan({Start:StartDir,Fin:StartDir},origin);
    if(span)positions.set(Code,span.start*ppd);
  }
  return positions;
}

export function savedSummary(activities:Row[],schedule:Row,ppd:number,bar:Row | null,label:string,constraints?:Map<string,number>) {
  if(!bar)return null;
  const spans=activities.flatMap(a=>{
    const left=schedule.S[a.id]*ppd,right=schedule.F[a.id]*ppd;
    return Number.isFinite(left) && right>=left && right<=bar.x+bar.w+1 && left>=bar.x-1
      ? [{left,right:Math.max(left+2,right)}] : [];
  }).sort((a,b)=>a.left-b.left);
  const blocks:{left:number,right:number}[]=[];
  for(const span of spans){
    const last=blocks.at(-1);
    if(last && last.right+4>=span.left)last.right=Math.max(last.right,span.right);
    else blocks.push(span);
  }
  const markers=Array.from(new Set(activities.flatMap(a=>{
    const x=constraints?.get(a.id);
    return x == null ? [] : [x];
  })));
  for(const block of blocks)block.right=Math.max(block.right,block.left+4);
  return {label,x:Math.max(bar.x+bar.w+5,(blocks.at(-1)?.right ?? 0)+2),blocks,markers};
}

export function savedLabel(left:number) {
  return 'position:absolute;left:'+left.toFixed(1)+'px;top:2px;line-height:15px;font:12px Arial,sans-serif;color:#000;white-space:nowrap;pointer-events:none;z-index:3;';
}

export function phaseMembers(activities:Row[],paths:Row) {
  const members=new Map<string,Row[]>();
  for(const a of activities){
    const path=paths[a.id];
    if(typeof path!=='string'||path.length>4096)continue;
    let key='';
    for(const part of path.split(' / ')){
      key=key?key+' / '+part:part;
      const list=members.get(key);
      if(list)list.push(a);else members.set(key,[a]);
    }
  }
  return members;
}

export function originalBars(rows:Row[] | undefined,origin:number,ppd:number) {
  const bars=new Map<string,string>();
  if(!Array.isArray(rows) || !(ppd>0))return bars;
  for(const row of rows){
    const span=sourceSpan(row,origin);
    if(!span || span.finish===span.start || !row.Code)continue;
    const x=(span.start*ppd).toFixed(1);
    const w=Math.max(2,(span.finish-span.start)*ppd).toFixed(1);
    bars.set(row.Code,'position:absolute;left:'+x+'px;width:'+w+'px;top:11px;height:7px;background:#9f9f9f;border-top:1px solid #777;box-sizing:border-box;');
  }
  return bars;
}

export function comparisonBar(start:unknown,finish:unknown,origin:number,ppd:number,milestone=false){
  const span=sourceSpan({Start:start,Fin:finish},origin);
  if(!span || !Number.isFinite(ppd) || ppd<=0)return;
  if(span.finish===span.start){
    if(!milestone)return;
    return 'position:absolute;left:'+(span.start*ppd-4).toFixed(1)+'px;top:3px;width:8px;height:8px;background:#ffebca;border:1px solid #505050;box-sizing:border-box;transform:rotate(45deg);pointer-events:none;';
  }
  const x=(span.start*ppd).toFixed(1);
  const w=Math.max(2,(span.finish-span.start)*ppd).toFixed(1);
  return 'position:absolute;left:'+x+'px;width:'+w+'px;top:3px;height:3px;background:#ffebca;border-top:1px solid #808080;border-left:1px solid #808080;box-sizing:border-box;';
}
