import {workProfile} from './spiderProfiles.ts';
import {sourceSpan,sourceSeries} from './spiderLoads.ts';
import { sCurve } from '../analysis/timecost/playback.ts';
import { wasmAccruedCostCurve } from '../engine/analysisWasmBridge.ts';

type Plan = { code: string; centre: boolean; materials?:string[]; components?:string[]; name: string; amounts: Record<string, number> };

export function spiderCosts(project: any, schedule: any, query: any) {
  const origin=Date.parse(project.startDate+'T00:00:00Z');
  const inputs=sourceSeries(query);
  const savedValues=project.ext?.SPMODES?.values;
  const profile=Number.isFinite(origin) && query.raw?.diag && schedule.makespan>0 && schedule.makespan<=36525 ? workProfile(project,origin) : null;
  const source=new Map<string,any>((project.spiderSource?.activities||[]).map((x:any)=>[x.Code,x]));
  const diag=query.raw?.diag;
  const compactHistogram = query.cumulative && !query.alap && diag && !query.raw?.stepped &&
    /^histogram$/i.test(diag.f_DiagramShape || 'Histogram');
  const rows=project.spiderSource?.fileRows;
  const materials=new Map<string,any[]>(), rates=new Map<string,any[]>();
  for(const row of rows?.activitiesMaterials||[]){
    if(!materials.has(row.OperCode))materials.set(row.OperCode,[]);
    materials.get(row.OperCode)!.push(row);
  }
  for(const row of rows?.materialsCosts||[]){
    if(!rates.has(row.MatCode))rates.set(row.MatCode,[]);
    rates.get(row.MatCode)!.push(row);
  }
  let explicitAccrual=false;
  const curve=(values:Record<string,number>,late=false,plan?:Plan,parent?:Plan,sign=1)=>{
    const allowed=parent?.materials && new Set(parent.materials);
    const included=plan?.materials && new Set(plan.materials);
    const daily=new Float64Array(Math.ceil(schedule.makespan)+1);
    const profileByComponent=new Map<string,Record<string,string>>();
    const components=plan?.centre?plan.components:plan?[plan.code]:undefined;
    for(const code of components || []){
      const amounts=savedValues?.['c_prf_'+code];
      if(amounts)profileByComponent.set(code,amounts);
    }
    let first=daily.length,last=-1;
    let hasAccrual=false;
    const add=(day:number,value:number)=>{
      const index=Math.min(day,daily.length-1);
      if(index<0 || value===0)return;
      daily[index]+=value;
      first=Math.min(first,index);
      last=Math.max(last,index);
    };
    for(const a of project.activities){
      let value=Number(values[a.id]);
      if(!Number.isFinite(value)||!value)continue;
      let startCost=0,finishCost=0;
      const explicit=new Set<string>();
      for(const [code,amounts] of profileByComponent){
        const pair=amounts[a.id];
        if(typeof pair!=='string' || !pair.includes(';'))continue;
        const [start,finish]=pair.split(';').map(Number);
        if(!Number.isFinite(start) || !Number.isFinite(finish))continue;
        hasAccrual=true;
        explicit.add(code);
        startCost+=start;
        finishCost+=finish;
      }
      for(const m of materials.get(a.id)||[]){
        for(const rate of rates.get(m.MatCode)||[]){
          if(plan && !plan.centre && plan.code!==rate.CostCode)continue;
          const price=Number(rate.Fix);
          if(!Number.isFinite(price) || !Number.isFinite(+m.Plan))continue;
          if(allowed && (!allowed.has(m.MatCode) || +m.Plan<0 && Number(parent?.amounts[a.id]??0)===0)){value-=price*Number(m.Plan);continue}
          if(included && !included.has(m.MatCode))continue;
          if(!explicit.has(rate.CostCode) && m.Fix && +m.Fix!==+m.Plan && Number.isFinite(+m.Fix))finishCost+=price*Number(m.Fix);
        }
      }
      const row={...source.get(a.id),...project.ext?.SPMODES?.viewDates?.[a.id]};
      const span=(late && sourceSpan({Start:row?.AlapStart,Fin:row?.AlapFin},origin)) || {start:schedule.S[a.id],finish:schedule.F[a.id]};
      const fractions=profile?.weights(a.cal,span,a.id) ?? [];
      if(!fractions.length && Number.isFinite(span.start))fractions.push({d:Math.floor(span.start),share:1});
      if(fractions.length){
        add(fractions[0].d,sign*startCost);
        add(fractions[fractions.length-1].d,sign*finishCost);
      }
      const spread=sign*(value-startCost-finishCost);
      for(const {d,share} of fractions)add(d,spread*share);
    }
    explicitAccrual ||= hasAccrual;
    const from=compactHistogram?first:0;
    const rows=daily.subarray(from,compactHistogram?last+1:daily.length);
    let sum=0;
    return hasAccrual
      ? Array.from(wasmAccruedCostCurve(rows),(v,i)=>({t:from+i,v}))
      : Array.from(rows,(v,i)=>({t:from+i,v:sum+=v}));
  };
  const totals=savedValues?.CostPlan;
  if(profile && query.alap && totals && inputs.length===2 && inputs.every((s:any)=>s.kind==='Field' && s.code==='CostTotal')){
    return {series:inputs.map((s:any,i:number)=>({name:s.name,color:s.color,agg:'cum',pts:curve(totals,i===1)})),unit:''};
  }
  const plans: Plan[] = project.ext?.SPMODES?.plans;
  if (!plans?.length || !query.raw?.series || !query.ids?.length || !['costCentre','component'].includes(query.split)) return null;
  const selected = query.ids.map((id: string) => plans.find(p => p.code === id));
  if (selected.some((p?: Plan) => !p)) return null;
  let parent:Plan|undefined;
  const series = selected.map((plan:Plan,i:number) => {
    const {name,amounts,centre}=plan;
    if(!query.raw.series[i]?.sub)parent=centre?plan:undefined;
    const sign = (Number(query.raw.diag?.Style) & 1024) ? -1 : 1;
    if(profile)return {name,pts:curve(amounts,false,plan,query.raw.series[i]?.sub?parent:undefined,sign),agg:'cum',alignPeriods:compactHistogram};
    const per = Object.fromEntries(Object.entries(amounts).map(([id, td]) => [id, { td: sign * td }]));
    return { name, ...(centre && query.split === 'component' ? { dash: '4 3' } : {}), pts: sCurve(project, schedule, per, 0, Math.ceil(schedule.makespan)), agg: 'cum' };
  });
  return { series, unit: '', explicitAccrual };
}
