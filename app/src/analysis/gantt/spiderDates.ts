import { sourceSpan } from '../../dashboard/spiderLoads.ts';

type Row=Record<string,any>;
const minute=(value:string)=>{
  const match=/^(\d{1,2}):(\d\d)$/.exec(value);
  return match && +match[2]<60 ? +match[1]*60 + +match[2] : NaN;
};

function stamp(origin:number,seconds:number) {
  const iso=new Date(origin+Math.round(seconds)*1000).toISOString();
  return iso.slice(5,7)+'/'+iso.slice(8,10)+'/'+iso.slice(2,4)+'  '+iso.slice(11,19);
}

export function constrainedDates(project:Row,origin:number) {
  const dates = new Map<string,{Start:string,Fin:string}>();
  const src=project.spiderSource;
  if (!Number.isFinite(origin) || !Array.isArray(src?.days) || !Array.isArray(src.calendars)) return dates;
  const weeks=new Map(src.calendars.map((c:Row)=>[c.Code,c.WeekCode]));
  const shifts=new Map<string,number[][]>();
  for(const row of src.days) {
    const key=row.WeekCode+':'+row.DayNumber;
    const start=minute(row.Start),finish=minute(row.Fin);
    if(!(start>=0 && finish>start && finish<=1440))continue;
    if(!shifts.has(key))shifts.set(key,[]);
    shifts.get(key)!.push([start*60,finish*60]);
  }
  for(const list of shifts.values())list.sort((a,b)=>a[0]-b[0]);
  for(const a of src.activities || []) {
    if(a.Start || a.Fin || !a.StartDir || !(Number(a.DurPlan)>0))continue;
    const bound=sourceSpan({Start:a.StartDir,Fin:a.StartDir},origin);
    const cal=project.calendars?.[a.Calen], week=weeks.get(a.Calen);
    if(!bound || !week || !cal?.isWork)continue;
    const from=Math.floor(bound.start);
    let left=Math.round(+a.DurPlan*3600),first:number|undefined;
    for(let d=from;d<Math.min(cal.isWork.length,from+3660) && left>0;d++) {
      if(!cal.isWork[d])continue;
      const day=new Date(origin+d*86400000).getUTCDay()+1;
      for(const [begin,end] of shifts.get(week+':'+day) || []) {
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

export function savedSummary(activities:Row[],schedule:Row,ppd:number,bar:Row | null,label:string) {
  if(!bar)return null;
  const spans=activities.flatMap(a=>{
    const left=schedule.S[a.id]*ppd,right=schedule.F[a.id]*ppd;
    return Number.isFinite(left) && right>=left && right<=bar.x+bar.w+1 && left>=bar.x-1
      ? [{left,right:Math.max(left+2,right)}] : [];
  }).sort((a,b)=>a.left-b.left);
  const blocks:{left:number,right:number}[]=[];
  for(const span of spans){
    const last=blocks.at(-1);
    if(last && last.right>=span.left)last.right=Math.max(last.right,span.right);
    else blocks.push(span);
  }
  return {label,x:bar.x+bar.w+5,blocks};
}

export function savedLabel(left:number) {
  return 'position:absolute;left:'+left.toFixed(1)+'px;top:2px;line-height:15px;font:12px Arial,sans-serif;color:var(--text);white-space:nowrap;pointer-events:none;z-index:3;';
}
