import React, { useState, useLayoutEffect, useRef, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import { text as T, paths, flows, inbox } from './plannerDesk.js';
import './planner-desk.css';

const Coordination=React.lazy(()=>import('./Coordination.jsx'));
const Comparison = React.lazy(()=>import('./DemoScenarios.jsx'));
function Icon({name}) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export default function PlannerDesk({api,app,scope,active,openKind,picker,hideAi,hideRep,hideRes,health,msgs,busy,chatCollapsed,setChatCollapsed,play}) {
  const [intent,route]=useState(null);
  const mount=useRef(null), [host,setHost]=useState(null), [panel,show]=useState(''), [request,ask]=useState(null);
  const [seen,mark]=useState([]), [reviewed,filter]=useState(false);
  const project=app.project;
  useLayoutEffect(()=>{setHost(mount.current.closest('.smw-root').querySelector('.smw-body'));},[]);
  useLayoutEffect(()=>{show('');},[active,picker]);
  useLayoutEffect(()=>{ask(null);mark([]);show('');},[project]);
  React.useEffect(()=>{
    const mq=window.matchMedia('(max-width:768px)');
    const compact=()=>{if(mq.matches)setChatCollapsed(true);};
    compact();mq.addEventListener('change',compact);return ()=>mq.removeEventListener('change',compact);
  },[setChatCollapsed]);
  const open=(key,q)=>{
    if(key!=='chat' && window.matchMedia('(max-width:768px)').matches)setChatCollapsed(true);
    if(key==='chat'){setChatCollapsed(false);show('');return;}
    if(key==='work'){show('');return;}
    if(key==='coord'){route({q:q||''});show('coord');return;}
    if(key==='canvas'||key==='compare') {
      if(q || !request || request.project!==project) ask({q:q || T.prompt,project});
      show(key);return;
    }
    if(key==='inbox'||key==='workflows'){show(key);return;}
    show('');openKind(key);
  };
  useImperativeHandle(api,()=>({open}));
  const main=host?.querySelector('.smw-main');
  if(!main) return <span hidden ref={mount}/>;
  const queue=inbox(project,health,hideAi?[]:msgs), pending=queue.filter(r=>!seen.includes(r.id));
  const keys=['work','inbox','workflows','coord','canvas','compare','gantt',...(hideRep?[]:['reports'])];
  const selected=panel || (['gantt','reports'].includes(active)?active:'work');
  const nav=(key,rail)=> <button type="button" key={key} data-testid={'desk-'+(rail?'rail-':'tab-')+key} aria-current={selected===key?'page':undefined} onClick={()=>open(key)}>
    {rail && <Icon name={key}/>}<span>{T[key]}</span>{key==='inbox' && pending.length>0 && <small>{pending.length}</small>}
  </button>;
  const review=r=>{
    if(r.to.startsWith('F')) {show('');app.simpleSet(false);app.wsOpen(r.to,r.props);return;}
    open(r.to);
  };
  const comparing=panel==='canvas'||panel==='compare';
  const chat=host.querySelector('.smw-chat:not(.collapsed)');
  return <><span hidden ref={mount}/>
    {createPortal(<nav className="pd-rail" aria-label={T.rail}>{keys.map(k=>nav(k,true))}
      {!hideAi && <button type="button" aria-pressed={!chatCollapsed} data-testid="desk-chat" onClick={()=>setChatCollapsed(!chatCollapsed)}><Icon name="chat"/>{T.chat}</button>}
    </nav>,host)}
    {createPortal(<><nav className="pd-tabs" aria-label={T.tabs}>{keys.map(k=>nav(k,false))}</nav>
      {panel && <div className="pd-content" data-testid={'desk-view-'+panel}>
        {comparing && request?.project===project && <React.Suspense fallback={<p>{T.compare}</p>}><Comparison app={app} request={request} scope={scope} canvas={panel==='canvas'} toggle={()=>open('compare')} close={()=>show('')} ask={q=>open(panel,q)}/></React.Suspense>}
        {panel==='coord' && <React.Suspense fallback={<p>{T.coord}</p>}><Coordination app={app} intent={intent} close={()=>show('')}/></React.Suspense>}
        {!comparing && panel!=='coord' && <section className="pd-page">
          <header><h2>{T[panel]}</h2><button className="smw-btn" onClick={()=>show('')}>{T.back}</button></header>
          <p>{project?.name}</p>
          {panel==='inbox'? <>
            <div className="pd-actions"><button className="smw-btn" aria-pressed={!reviewed} onClick={()=>filter(false)}>{T.actions} ({pending.length})</button><button className="smw-btn" aria-pressed={reviewed} onClick={()=>filter(true)}>{T.reviewed} ({queue.length-pending.length})</button></div>
            <p>{T.explanation}</p>
            {queue.filter(r=>seen.includes(r.id)===reviewed).map(r=><article key={r.id} data-testid="desk-item"><div><small>{r.kind}</small><h3>{r.title}</h3><p>{r.detail}</p></div><div className="pd-actions"><button className="smw-btn" onClick={()=>review(r)}>{T.review}</button><button className="smw-btn" onClick={()=>mark(v=>reviewed?v.filter(k=>k!==r.id):[...v,r.id])}>{reviewed?T.restore:T.mark}</button></div></article>)}
            {(reviewed?pending.length===queue.length:!pending.length) && <p>{T.none}</p>}
          </> : <div className="pd-flows">{flows.filter(([id])=>!(hideRep&&id==='reports'||hideRes&&id==='res'||hideAi&&id.startsWith('pb-'))).map(([id,title,hint],i)=>{
            const isChat=id.startsWith('pb-');
            return <article key={id}><small>{String(i+1).padStart(2,'0')}</small><h3>{title}</h3><p>{hint}</p><button className="smw-btn" data-testid={'desk-flow-'+id} disabled={isChat&&busy} onClick={()=>{if(isChat){setChatCollapsed(false);play(id);}else open(id);}}>{isChat?T.run:T.launch}</button></article>;
          })}</div>}
        </section>}
      </div>}
    </>,main)}
    {chat && comparing && request && createPortal(<div className="sk-echo">{request.q}<br/><b>{T.summary}</b></div>,chat)}
  </>;
}
