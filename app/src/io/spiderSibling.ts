import {comparisonKey} from '../dashboard/spiderLoads.ts';
import {savedSchedule} from '../analysis/gantt/spiderView.ts';
import { solveCPM } from '../engine/engine.js';
import { evaluateQuery } from '../dashboard/query.js';

export function attachSibling(project:any, sibling:any) {
  const source=project.spiderSource?.project, other=sibling.spiderSource?.project;
  const modes=project.ext?.SPMODES;
  if (!source?.Code || source.Code!==other?.Code || String(other.Version)!==modes?.baselineVersion) return false;
  const schedule=savedSchedule(sibling,solveCPM(sibling),Date.parse(sibling.startDate));
  const offset=Math.round((Date.parse(sibling.startDate)-Date.parse(project.startDate))/86400000);
  if (!Number.isFinite(offset)) return false;
  for(const mode of modes.modes) for(const {query} of mode.panes){
    if(!query.baseline || !query.raw || !['resource','material'].includes(query.source)) continue;
    delete query.raw.comparison;
    delete query.raw.comparisonSource;
    const ids=query.ids?.map((code:string)=>query.source==='material'
      ? sibling.ext?.F59?.materials?.find((m:any)=>m.code===code)?.id : code);
    if(!ids?.length || ids.some((id:string)=>!id)) continue;
    const key=comparisonKey(project,query);
    const result=evaluateQuery(sibling,schedule,{...query,ids,baseline:null,raw:{...query.raw,stepped:false}},{
      startIso:sibling.startDate,
      capturePeriodSource:(series:any,day0:number)=>{
        if(key && series?.pts?.length)query.raw.comparisonSource={key,period:query.period,cumulative:query.cumulative,series,day0,offset};
      }
    });
    const series=result.series?.[0];
    if(series?.pts?.length) query.raw.comparison={key,name:series.name,pts:series.pts.map((pt:any)=>({...pt,t:pt.t+offset}))};
  }
  return true;
}

export async function loadSibling(app:any,project:any,folder:string,files:string[],load:()=>void) {
  const version=project.ext?.SPMODES?.baselineVersion;
  const code=project.spiderSource?.project?.Code;
  const name=files.find(f=>f===code+'.'+version+'.sprj');
  if(!name || !version || !code) return load();
  const response=await fetch('/api/store/private-demos?'+new URLSearchParams({folder,file:name}),{cache:'no-store'});
  if(!response.ok) return load();
  const file=new File([await response.blob()],name);
  return app.importFile(file,{onSpiderSibling:(sibling:any)=>{
    attachSibling(project,sibling);
    load();
  }});
}
