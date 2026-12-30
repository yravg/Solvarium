import { workProfile } from './spiderProfiles.ts';
import { parseSeries, hex } from '../io/spiderModes.ts';
type Row = Record<string, any>
function sourceDay(value: unknown, origin: number) {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(String(value));
  if (!m) return NaN;
  const year = m[3].length === 4 ? +m[3] : Math.round((new Date(origin).getUTCFullYear() - +m[3]) / 100) * 100 + +m[3];
  const time = Date.UTC(year,+m[1]-1,+m[2],+m[4],+m[5],+m[6]);
  const date = new Date(time);
  if (date.getUTCMonth() !== +m[1]-1 || date.getUTCDate() !== +m[2] || +m[4]>23 || +m[5]>59 || +m[6]>59) return NaN;
  return (time-origin)/86400000;
}

export function sourceSpan(row: Row | undefined, origin: number) {
  if (!row) return null;
  const start=sourceDay(row.Start,origin), finish=sourceDay(row.Fin,origin);
  return start>=0 && finish>=start && finish<=36525 ? {start,finish} : null;
}

export function sourceSeries(query: Row,baseline=false) {
  if (!Array.isArray(query.raw?.series)) return [];
  const sources=query.raw.series.slice(0,200).flatMap((s:Row) => {
    if(typeof s?.text !== 'string') return [];
    const {pairs} = parseSeries(s.text);
    const [kind,code] = pairs[0] || [];
    const f = Object.fromEntries(pairs);
    if(!kind || (f.BaseType === 'Y')!==baseline) return [];
    return [{kind,code,name:f.Name?.trim() || code,color:hex(f.Color)}];
  });
  const selected=query.source==='resource' && !baseline ? query.raw.resourceSelection : null;
  if(!selected || typeof selected.code!=='string' || !selected.code)return sources;
  return [{kind:'Resource',code:selected.code,name:String(selected.name || selected.code),color:sources[0]?.color}];
}

export function earlyDates(row:Row) {
  return row.EarlyStart && row.EarlyFin ? {...row,Start:row.EarlyStart,Fin:row.EarlyFin} : row;
}

export function assignmentRows(project:Row): Row[] {
  const data:Row[] = project.ext?.SPMODES?.loads;
  if (!Array.isArray(data)) return [];
  const counts = new Map<string,number>();
  for (const row of data) counts.set(row.ResCode,(counts.get(row.ResCode) || 0)+1);
  const byCode = new Map<string,Row>((project.spiderSource?.activities || []).map((a:Row)=>[a.Code,a]));
  const totals = project.ext.SPMODES.values?.WorkLoadPlan;
  return data.map(row=>{
    const a=byCode.get(row.OperCode);
    const amount = counts.get(row.ResCode)===1 ? totals?.['res:'+row.ResCode] : undefined;
    return earlyDates({...row,Start:row.Start || a?.Start,Fin:row.Fin || a?.Fin,WorkLoadSum:row.WorkLoadSum ?? amount});
  });
}

export function spiderLoads(project:Row, query:Row, origin:number) {
  const modes = project.ext?.SPMODES;
  const inputs = sourceSeries(query);
  if(!inputs.length || !Array.isArray(modes?.loads) || !modes.loads.length) return null;
  const rows = new Map<string,Row>(project.activities.map((a:Row)=>[a.id,a]));
  const hours = query.measure === 'hours';
  const {weights}=workProfile(project,origin);
  const daily = new Map<string,number[]>();
  const events=new Map<string,Map<number,number>>();
  let end = 0;
  for(const row of assignmentRows(project)) {
    const a = rows.get(row.OperCode);
    const span = sourceSpan(row,origin);
    if(!a || !span) continue;
    const value = Number(hours ? row.WorkLoadSum : row.Number);
    if(!Number.isFinite(value)) continue;
    const changes=events.get(row.ResCode) || new Map<number,number>();
    const days=weights(a.cal,span,a.id,hours?undefined:(begin,finish)=>{
      changes.set(begin,(changes.get(begin)||0)+value);
      changes.set(finish,(changes.get(finish)||0)-value);
    });
    if(!days.length) continue;
    const points = daily.get(row.ResCode) || [];
    if(hours){
      for(const {d,share} of days)points[d]=(points[d]||0)+value*share;
    }else{
      events.set(row.ResCode,changes);
      end=Math.max(end,days[days.length-1].d+1);
    }
    daily.set(row.ResCode,points);
    end = Math.max(end,points.length);
  }
  if(!end) return null;
  const series = inputs.map(({kind,code,name,color}:Row)=>{
    const ids = kind === 'Field' ? [...daily.keys()] : kind === 'CenterRes' ? modes.resourceCentres?.[code] : [code];
    if(!Array.isArray(ids)) return null;
    const values = new Float64Array(end);
    for(const id of new Set(ids)) daily.get(id)?.forEach((n,t)=>values[t]+=n);
    if(!hours){
      const combined=new Map<number,number>();
      for(const id of new Set(ids))events.get(id)?.forEach((value,t)=>combined.set(t,(combined.get(t)||0)+value));
      let active=0;
      for(const [t,n] of [...combined].sort(([a],[b])=>a-b)){
        active+=n;
        const day=Math.floor(t);
        if(day<end)values[day]=Math.max(values[day],active);
      }
    }
    return {name,color,agg:hours?'sum':'max',pts:Array.from(values,(v,t)=>({t,v}))};
  });
  return series.includes(null) ? null : {series,unit:hours?'h':''};
}

export function comparisonKey(project:Row, query:Row) {
  const src=project.spiderSource?.project;
  const version=project.ext?.SPMODES?.baselineVersion;
  if(!src?.Code || !version)return undefined;
  const revision=query.source==='resource' ? [3,query.measure] : 2;
  return JSON.stringify([revision,src.Code,String(src.Version),String(version),project.startDate,query.source,
    query.period,!!query.cumulative,Array.isArray(query.raw?.series)?query.raw.series.slice(0,200).map((s:Row)=>s?.text):null]);
}

export function savedComparison(project:Row,query:Row) {
  const comparison=query.raw?.comparison;
  if(!Array.isArray(comparison?.pts) || query.raw.resourceSelection)return undefined;
  return comparison.key===comparisonKey(project,query)?comparison:undefined;
}

export function savedComparisonSource(project:Row,query:Row) {
  const source=query.raw?.comparisonSource;
  if(query.raw?.resourceSelection || !Array.isArray(source?.series?.pts) || !source.series.pts.length ||
    !Number.isFinite(source.day0) || !Number.isInteger(source.offset))return undefined;
  const original={...query,period:source.period,cumulative:source.cumulative};
  return source.key && source.key===comparisonKey(project,original)?source:undefined;
}
