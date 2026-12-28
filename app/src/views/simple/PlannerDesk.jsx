import React, { useState, useLayoutEffect, useRef, useImperativeHandle, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { text as T, paths } from './plannerDesk.js';
import { buildInboxItems, inboxStats } from './simpleCollabStore.ts';
import CollabInbox from './CollabInbox.tsx';
import SolvariumDriveDrawer from './SolvariumDriveDrawer.tsx';
import { WATCHDOG_LOG_EVENT, loadLocalTriggerStore } from './triggerStore.ts';
import { resolveActiveOrg } from './workflowStore.ts';
import './planner-desk.css';

const Coordination=React.lazy(()=>import('./Coordination.jsx'));
const Comparison = React.lazy(()=>import('./DemoScenarios.jsx'));
const PlannerWorkflows = React.lazy(()=>import('./PlannerWorkflows.jsx'));
function Icon({name}) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export default function PlannerDesk({api,app,scope,active,openKind,picker,hideAi,hideRep,hideRes,health,msgs,busy,chatCollapsed,setChatCollapsed,play,onRunDrivePrompt,collab,onApplyProposal}) {
  const [intent,route]=useState(null);
  const mount=useRef(null), [host,setHost]=useState(null), [panel,show]=useState(''), [request,ask]=useState(null);
  const [driveOpen,setDriveOpen]=useState(false);
  const [driveLaunch,setDriveLaunch]=useState(null);
  const [watchdogLogs,setWatchdogLogs]=useState(()=>loadLocalTriggerStore(scope).logs);
  const project=app.project;
  const activeOrg=resolveActiveOrg(app);
  useLayoutEffect(()=>{setHost(mount.current.closest('.smw-root').querySelector('.smw-body'));},[]);
  useLayoutEffect(()=>{show('');},[active,picker]);
  useLayoutEffect(()=>{ask(null);show('');setDriveOpen(false);},[project]);
  React.useEffect(()=>{
    setWatchdogLogs(loadLocalTriggerStore(scope).logs);
    const onWatchdog=()=>setWatchdogLogs(loadLocalTriggerStore(scope).logs);
    window.addEventListener(WATCHDOG_LOG_EVENT,onWatchdog);
    return ()=>window.removeEventListener(WATCHDOG_LOG_EVENT,onWatchdog);
  },[scope]);
  React.useEffect(()=>{
    const mq=window.matchMedia('(max-width:768px)');
    const compact=()=>{if(mq.matches)setChatCollapsed(true);};
    compact();mq.addEventListener('change',compact);return ()=>mq.removeEventListener('change',compact);
  },[setChatCollapsed]);
  React.useEffect(()=>{
    if(!collab?.setFocus) return;
    if(panel==='coord') collab.setFocus('schedule');
    else if(panel) collab.setFocus(panel);
    else collab.setFocus(active||'schedule');
  },[panel,active,collab]);
  const open=(key,q,extra)=>{
    if(key!=='chat' && window.matchMedia('(max-width:768px)').matches)setChatCollapsed(true);
    if(key==='chat'){setChatCollapsed(false);show('');return;}
    if(key==='work'){show('');return;}
    if(key==='coord'){route({q:q||'',target:extra?.target||null});show('coord');return;}
    if(key==='canvas'||key==='compare') {
      if(q || !request || request.project!==project) ask({q:q || T.prompt,project});
      show(key);return;
    }
    if(key==='inbox'||key==='workflows'){show(key);return;}
    if(key==='drive'){setDriveOpen(true);return;}
    show('');openKind(key);
  };
  useImperativeHandle(api,()=>({open}));
  const queue=useMemo(()=>buildInboxItems({project,health,msgs:hideAi?[]:msgs,feed:collab?.feed,watchdogs:watchdogLogs}),[project,health,hideAi,msgs,collab?.feed,watchdogLogs]);
  const stats=useMemo(()=>inboxStats(queue,collab?.acks||{}),[queue,collab?.acks]);
  const handleRunDriveItem=async payload=>{
    if(!payload||!payload.item) return;
    setDriveOpen(false);
    if(payload.item.source==='blueprint' && payload.item.blueprintId) {
      setDriveLaunch({bpId:payload.item.blueprintId,note:payload.renderedPrompt,runNow:true,seq:Date.now()});
      show('workflows');
      return;
    }
    if(!hideAi) setChatCollapsed(false);
    if(onRunDrivePrompt) {
      await onRunDrivePrompt(payload.renderedPrompt);
      return;
    }
    if(play) await play('pb-brief');
  };
  const main=host?.querySelector('.smw-main');
  if(!main) return <span hidden ref={mount}/>;
  const keys=['work','inbox','workflows','drive','coord','canvas','compare','gantt',...(hideRep?[]:['reports'])];
  const selected=driveOpen ? 'drive' : (panel || (['gantt','reports'].includes(active)?active:'work'));
  const nav=(key,rail)=> <button type="button" key={key} data-testid={'desk-'+(rail?'rail-':'tab-')+key} aria-current={selected===key?'page':undefined} onClick={()=>open(key)}>
    {rail && <Icon name={key}/>}<span>{T[key]}</span>{key==='inbox' && stats.openCount>0 && <small>{stats.openCount}</small>}
  </button>;
  const review=r=>{
    if(r.to==='coord' && r.target) {open('coord','',{target:r.target});return;}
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
        {panel==='coord' && <React.Suspense fallback={<p>{T.coord}</p>}><Coordination app={app} intent={intent} collab={collab} close={()=>show('')}/></React.Suspense>}
        {panel==='workflows' && <React.Suspense fallback={<p>{T.workflows}</p>}><PlannerWorkflows app={app} scope={scope} project={project} health={health} hideAi={hideAi} hideRep={hideRep} hideRes={hideRes} busy={busy} onOpenStep={open} onRunPlaybook={play} onOpenDrive={()=>setDriveOpen(true)} driveLaunch={driveLaunch} onBack={()=>show('')} onRevealChat={()=>setChatCollapsed(false)}/></React.Suspense>}
        {!comparing && panel!=='coord' && panel!=='workflows' && collab && <CollabInbox project={project} health={health} msgs={hideAi?[]:msgs} watchdogs={watchdogLogs} collab={collab} onBack={()=>show('')} onReviewItem={review} onApproveProposal={onApplyProposal}/>}
      </div>}
    </>,main)}
    {driveOpen && <SolvariumDriveDrawer open={driveOpen} scope={scope} org={activeOrg} projectName={project?.name || ''} onClose={()=>setDriveOpen(false)} onRunItem={handleRunDriveItem}/>}
    {chat && comparing && request && createPortal(<div className="sk-echo">{request.q}<br/><b>{T.summary}</b></div>,chat)}
  </>;
}
