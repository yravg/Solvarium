import { riskState } from '../risk/runState.js';
import { projectRevisions } from '../forensics/revisions.js';

export function printSources(source){
  const {app,...data}=source;
  const project=data.project||data.cards?.[0]?.project;
  if(!app||!project||app.project!==project)return data;
  const active=app.projActive?.(), startDate=data.startISO||data.start;
  let history;
  const loadHistory=()=>{
    if(!active?.project?.cutoffs?.length||!app.projApi)return Promise.resolve({revisions:[]});
    if(!history){
      const cuts=active.project.cutoffs.filter(c=>c.cutoff_date<active.cutoff.cutoff_date||c.cutoff_date===active.cutoff.cutoff_date&&c.ver<=active.cutoff.ver)
        .sort((a,b)=>a.cutoff_date.localeCompare(b.cutoff_date)||a.ver-b.ver);
      history=projectRevisions(app.projApi,{...active.project,cutoffs:cuts.slice(-24)},active.cutoff.id,{project,startDate},startDate).then(({revs})=>{
        const revisions=revs.filter(r=>!r.tia);
        return {revisions,omitted:cuts.length-revisions.length};
      });
    }
    return history;
  };
  const riskFor=()=>{
    if(app.project!==project||app.projActive?.()?.cutoff?.id!==active?.cutoff?.id)throw Error('Reopen Print Studio for the active project version.');
    const ctx=app.analysisCtx(app.renderVals());
    if(ctx.project!==project)return undefined;
    const {inputs,register,groups}=riskState(ctx);
    return {inputs:Object.keys(inputs||{}).length?inputs:undefined,register:register?.length?register:undefined,groups:groups?.length?groups:undefined};
  };
  return {...data,loadHistory,riskFor};
}
