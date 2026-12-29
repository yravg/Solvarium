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
  const resources=new Map<string,string>((src?.resources || []).map((r:Row)=>[r.Code,r.Calen]));
  const assigned=new Map<string,Set<string>>();
  for(const row of project.ext?.SPMODES?.loads || []){
    const cal=resources.get(row.ResCode);
    if(!cal || !week.has(cal))continue;
    if(!assigned.has(row.OperCode))assigned.set(row.OperCode,new Set());
    assigned.get(row.OperCode)!.add(cal);
  }
  const weights=(id:string,span:Span,activity?:string,interval?:(from:number,to:number)=>void)=>{
    const cal=project.calendars?.[id];
    const days:{d:number;share:number}[]=[];
    let sum=0;
    if(!(span.start>=0 && span.finish>=span.start && span.finish<=36525))return days;
    for(let d=Math.floor(span.start);d<Math.ceil(span.finish);d++){
      if(!(cal?.isWork?.[d] ?? cal?.week?.[(d+cal.day0)%7] ?? true))continue;
      let work=slots(id,d);
      const hasShifts=work.length>0;
      for(const code of activity && assigned.get(activity) || []){
        if(code===id || !hasShifts)continue;
        const resource=project.calendars?.[code];
        if(resource && !(resource.isWork?.[d] ?? resource.week?.[(d+resource.day0)%7] ?? true)){work=[];break}
        const available=slots(code,d);
        work=work.flatMap(([s,f])=>available.map(([a,b])=>[Math.max(s,a),Math.min(f,b)]).filter(([a,b])=>a<b));
      }
      const start=Math.round((span.start-d)*86400), end=Math.round((span.finish-d)*86400);
      let share=hasShifts?0:1;
      if(hasShifts){
        for(const [s,f] of work){
          const from=Math.max(start,s),to=Math.min(end,f);
          if(to<=from)continue;
          share+=to-from;
          interval?.(d+from/86400,d+to/86400);
        }
      }else if(span.finish>span.start)interval?.(Math.max(d,span.start),Math.min(d+1,span.finish));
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
  const fixed=project.ext.SPMODES.values?.['m_fix_'+code];
  let found=false;
  for(const a of project.activities){
    if(!Object.hasOwn(plan,a.id))continue;
    const amount=Number(plan[a.id])*sign;
    if(!Number.isFinite(amount))continue;
    const start=schedule.S[a.id],finish=schedule.F[a.id];
    const fractions=weights(a.cal,{start,finish},a.id);
    if(!fractions.length && start>=0 && start<end)fractions.push({d:Math.floor(start),share:1});
    if(!fractions.length)continue;
    found=true;
    const quantity=Number(fixed?.[a.id] || 0);
    const once=Number.isFinite(quantity) && quantity!==Number(plan[a.id]) ? sign*quantity : 0;
    const last=fractions[fractions.length-1].d;
    if(last<end)points[last]+=once;
    for(const {d,share} of fractions)if(d<end)points[d]+=(amount-once)*share;
  }
  return found ? Array.from(points,(v,t)=>({t,v})) : null;
}
