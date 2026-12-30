import React from 'react';
import { createRoot } from 'react-dom/client';
import { ProjectsDialogs } from '../src/projects/ProjectsTab.tsx';

const host=document.body.appendChild(document.createElement('div'));
const root=createRoot(host);
const cutoff={id:'c',label:'Update 1',cutoff_date:'2026-04-01',ver:1};
export function show(kind:string,name:string) {
  const record=(value:string)=>{host.dataset.answer=value};
  const pv={
    parentFor:kind==='parent'?{code:'PLAN-02',projectName:name,shared:99,total:99,ratio:1,next:'Update 2'}:null,
    chooseParent:record,
    tourFor:kind==='tour'?{code:'SAMPLE',name}:null,onTour:record,
    newUpdateFor:kind==='update'?{project:{cutoffs:[cutoff]},cutoff}:null,
    deleteFor:kind==='delete'?{name,code:'TEST'}:null,
    propsOpen:kind==='properties',activeCutoff:cutoff
  };
  root.render(<ProjectsDialogs key={kind+name} pv={pv}/>);
  return host;
}
