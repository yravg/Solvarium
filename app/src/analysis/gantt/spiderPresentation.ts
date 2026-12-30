import { getPanels } from '../../workspace/logic/panels.js';

type App = Record<string, any>;
type Panels = ReturnType<typeof getPanels>;

function selectionKey(app:App){
  const ref=app._custom?.proj;
  return ref && 'solv.spiderPresentation.v1.'+JSON.stringify([ref.id,ref.cutoffId,ref.code,app.project?.spiderSource?.project?.Code]);
}

export function leavePresentation(app:App,panels:Panels=getPanels()){
  panels.previewMode(null);
  if(app._savedSimple){
    app._savedSimple=false;
    app.setState((s:App)=>({simple:{...s.simple,on:true}}));
  }
}

export function enterPresentation(app:App,restore=false,panels:Panels=getPanels()){
  const key=selectionKey(app);
  if(key){
    try{
      if(restore && sessionStorage.getItem(key)==='manual')return;
      sessionStorage.removeItem(key);
    }catch{}
  }
  if(app.simpleOn?.()){
    app._savedSimple=true;
    app.setState((s:App)=>({simple:{...s.simple,on:false}}));
  }
  panels.previewMode('spider',()=>{
    app._savedSimple=false;
    if(key)try{sessionStorage.setItem(key,'manual')}catch{}
  });
}
