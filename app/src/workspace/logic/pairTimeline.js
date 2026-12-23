import {actStartDay,actFinishDay} from '../../util/finishDay.js';
import {isoOf} from './projectProps.js';
export const pairLabels={title:'Scenario overlay',diff:'Changed only',filter:'Activity ID or name',prev:'Previous',next:'Next',empty:'No matching activities'};
export function pairTimeline(pair,plans,origin){
  const rows=new Map();let min=Infinity,max=-Infinity;
  pair.forEach(({project},i)=>{
    const start=project.startDate||origin,cp=plans[i];
    const offset=Number.isFinite(Date.parse(start))&&Number.isFinite(Date.parse(origin))?Math.round((Date.parse(start)-Date.parse(origin))/86400000):0;
    for(const a of project.activities){
      const s=actStartDay(a,cp.S?.[a.id]),f=actFinishDay(a,cp.F?.[a.id]);
      if(!Number.isFinite(s)||!Number.isFinite(f))continue;
      if(!rows.has(a.id))rows.set(a.id,{id:a.id,name:a.name,bars:[null,null]});
      const left=offset+s,right=offset+f;
      rows.get(a.id).bars[i]={left,right,ms:a.dur===0,label:[s,f].map(d=>isoOf(d,start)||`D${d}`).join(' / ')};
      min=Math.min(min,left);max=Math.max(max,right);
    }
  });
  const span=Math.max(1,max-min+1);
  const data=Array.from(rows.values(),r=>{const [a,b]=r.bars;return {...r,moved:!a||!b||a.left!==b.left||a.right!==b.right||a.ms!==b.ms};});
  return {data,min,span,ticks:!data.length?[]:Array.from({length:5},(_,i)=>{const d=Math.round(min+i*(span-1)/4);return isoOf(d,origin)||`D${d}`;})};
}
