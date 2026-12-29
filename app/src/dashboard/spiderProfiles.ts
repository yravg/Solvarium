type Row=Record<string,any>;
type Span={start:number;finish:number};
const seconds=(v:string)=>{
  const m=/^(\d{1,2}):(\d\d)$/.exec(v);
  return m && +m[2]<60 ? (+m[1]*60 + +m[2])*60 : NaN;
};

export function workProfile(project:Row,origin:number) {
  const src=project.spiderSource;
  const week=new Map<string,string>((src?.calendars||[]).map((r:Row)=>[r.Code,r.WeekCode]));
  const shifts=new Map<string,number[][]>();
  for(const r of src?.days||[]){
    const key=r.WeekCode+':'+r.DayNumber;
    const s=seconds(r.Start),f=seconds(r.Fin);
    if(!(s>=0 && s<f && f<=86400))continue;
    if(!shifts.has(key))shifts.set(key,[]);
    shifts.get(key)!.push([s,f]);
  }
  for(const list of shifts.values())list.sort((a,b)=>a[0]-b[0]);
  const day0=new Date(origin).getUTCDay();
  const slots=(id:string,d:number)=>shifts.get(week.get(id)+':'+((day0+d)%7+1)) || [];
  const weights=(id:string,span:Span)=>{
    const cal=project.calendars?.[id];
    const days:{d:number;share:number}[]=[];
    let sum=0;
    if(!(span.start>=0 && span.finish>=span.start && span.finish<=36525))return days;
    for(let d=Math.floor(span.start);d<Math.ceil(span.finish);d++){
      if(!(cal?.isWork?.[d] ?? cal?.week?.[(d+cal.day0)%7] ?? true))continue;
      const work=slots(id,d);
      const start=Math.round((span.start-d)*86400), end=Math.round((span.finish-d)*86400);
      const share=work.length?work.reduce((n,[s,f])=>n+Math.max(0,Math.min(end,f)-Math.max(start,s)),0):1;
      if(share>0){days.push({d,share});sum+=share}
    }
    for(const day of days)day.share/=sum;
    return days;
  };
  return {slots,weights};
}

export function materialProfile(project:Row,schedule:Row,query:Row,origin:number,code:string) {
  const plans=project.ext?.SPMODES?.materialPlans;
  if(!plans || !Object.hasOwn(plans,code) || query.measure || !query.raw?.diag)return null;
  const plan=plans[code];
  const end=Math.ceil(schedule.makespan);
  if(!plan || !(end>0 && end<=36525))return null;
  const points=new Float64Array(end);
  const {weights}=workProfile(project,origin);
  const sign=(Number(query.raw.diag.Style)&1024)?-1:1;
  let found=false;
  for(const a of project.activities){
    if(!Object.hasOwn(plan,a.id))continue;
    const amount=Number(plan[a.id])*sign;
    if(!Number.isFinite(amount))continue;
    const start=schedule.S[a.id],finish=schedule.F[a.id];
    const fractions=weights(a.cal,{start,finish});
    if(!fractions.length && start>=0 && start<end)fractions.push({d:Math.floor(start),share:1});
    if(!fractions.length)continue;
    found=true;
    for(const {d,share} of fractions)if(d<end)points[d]+=amount*share;
  }
  return found ? Array.from(points,(v,t)=>({t,v})) : null;
}
