import { tr, useLocale } from '../../i18n/index.js';
import React,{useState,useRef,useEffect} from 'react';
import {searchBranch} from '../../projects/coordinateTeam.ts';
import {parseUpdates,scheduleUpdates} from '../../projects/coordination.js';
import {readSchedule} from '../../io/readSchedule.js';
import {isoOf} from '../../workspace/logic/projectProps.js';
import {targetOf} from '../../workspace/logic/collab.js';
import {forkProposalToF80Scenario} from './simpleProposalOps.js';
import {coordText as L} from './plannerDesk.js';
import {clashTargetId} from './simpleCollabStore.ts';
import CollabPresenceBar from './CollabPresenceBar.tsx';
import {SavedByOtherBanner,CoordCommentsPanel,CoordDecisionsPanel} from './CoordCollabPanel.tsx';
import './coordination.css';

function Chart({result:r,start,edit,onDiscuss}){
  const [query,filter]=useState(''),[pick,select]=useState(null),[days,setDays]=useState('');
  const ids=new Set(r.after.flatMap(x=>[x.a,x.b]));
  const rows=r.rows.filter(x=>`${x.band} ${x.id} ${x.name}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.group.localeCompare(b.group)||a.lo-b.lo||a.s-b.s);
  const min=Math.min(0,...r.rows.map(x=>Math.min(x.s,x.baseS))),max=Math.max(1,...r.rows.map(x=>Math.max(x.f,x.baseF)));
  const pos=(s,f)=>({left:`${100*(s-min)/(max-min)}%`,width:`${100*(f-s)/(max-min)}%`});
  const date=d=>isoOf(d,start);
  return <div className="co-chart"><div className="pd-actions"><input placeholder={L.filter} aria-label={L.filter} value={query} onChange={e=>filter(e.target.value)}/><span>{rows.length+' / '+r.rows.length}</span><span>{L.legend}</span></div>
    {pick && <form className="pd-actions" onSubmit={e=>{e.preventDefault();edit(pick,Number(days));}}><b>{pick.id+' · '+pick.name}</b><label>{L.days}<input type="number" required min="1" max="3650" value={days} onChange={e=>setDays(e.target.value)}/></label><button className="smw-btn">{L.apply}</button>{onDiscuss && <button type="button" className="smw-btn" data-testid="coord-discuss-activity" onClick={()=>onDiscuss(targetOf('activity',pick.id))}>{L.discuss}</button>}</form>}
    {!r.rows.length?<p>{L.empty}</p>:<div className="co-scroll"><div className="co-axis"><strong>{L.chart}</strong><div>{[0,1,2,3,4].map(i=><span key={i}>{date(Math.round(min+(max-min-1)*i/4))}</span>)}</div></div>
    {rows.map(x=><button type="button" className="co-lane" key={x.id} title={`${x.name} · ${x.source} · ${date(x.s)} / ${date(x.f-1)}`} aria-pressed={pick?.id===x.id} onClick={()=>{select(x);const a=r.project.activities.find(a=>a.id===x.id);setDays(String(a.status==='Active'||a.actStart!=null?a.remain??a.dur:a.dur));}}>
      <span><b>{x.id+' · '+x.band}</b><small>{x.name}</small></span><span className="co-track"><i style={pos(x.baseS,x.baseF)}/><i data-conflict={ids.has(x.id)} style={pos(x.s,x.f)}/></span>
    </button>)}</div>}
    <p>{L.exclusions}</p><details><summary>{L.missing+' · '+r.excluded.length}</summary>{r.excluded.join(', ')}</details></div>;
}
export default function Coordination({app,intent,collab,close}){
  useLocale();
  const master=app.project,start=app.state.startDate||master.startDate;
  const [text,write]=useState(''),[files,setFiles]=useState([]),[hold,protect]=useState(true),[state,set]=useState(null),[events,log]=useState([]),[tab,show]=useState('chart'),[error,fail]=useState(''),[busy,working]=useState(false),[ok,approve]=useState(false),[saved,save]=useState(false);
  const [wide,expand]=useState(false),[options,offer]=useState([]),[choice,choose]=useState(0),[form,toggle]=useState(false);
  const [commentsOpen,setCommentsOpen]=useState(Boolean(intent?.target)),[commentTarget,setCommentTarget]=useState(intent?.target||'schedule'),[decisionsOpen,setDecisionsOpen]=useState(false),[decisionNote,setDecisionNote]=useState(''),[recorded,setRecorded]=useState(false);
  const revision=useRef(null),controller=useRef(null),serial=useRef(0),picker=useRef(null);
  const invalidate=()=>{serial.current++;controller.current?.abort();offer([]);choose(0);working(false);approve(false);save(false);setRecorded(false);fail('');set(null);log([]);};
  async function run(resolve=false,change=null){
    invalidate();working(true);controller.current=new AbortController();const signal=controller.current.signal;const id=serial.current,stale=()=>id!==serial.current||app.project!==master;
    const step=async event=>{if(stale())return;log(xs=>[...xs.filter(x=>x.name!==event.name),event]);await new Promise(r=>setTimeout(r,0));};
    try{
      revision.current=JSON.stringify(master);
      const updates=text.trim()?parseUpdates(text):[],exceptions=[];
      if(files.length>12||files.reduce((s,f)=>s+f.size,0)>25000000)throw Error('Limit: 12 files, 25 MB total');
      for(const f of files){
        if(stale())return;
        if(/\.csv$/i.test(f.name))updates.push(...parseUpdates(await f.text(),f.name));
        else {const parsed=readSchedule(await f.arrayBuffer(),f.name,{});const x=scheduleUpdates(master,parsed.project,f.name);updates.push(...x.rows);exceptions.push(...x.exceptions);}
      }
      if(change){
        if(updates.some(u=>u.actual||u.addFS))throw Error('Edit progress and links in the source submission.');
        if(updates.some(u=>String(u.id)===String(change.id)&&u.source!==L.planner))throw Error(`${change.id}: edit the source submission instead`);
        const rows=updates.filter(u=>u.source===L.planner&&String(u.id)!==String(change.id));
        if(/[\n,\t"]/.test(String(change.id)))throw Error('Unsupported CSV identifier');
        rows.push(change);const revised=['ID,Days,Contractor',...rows.map(r=>[r.id,r.days,r.contractor].join(','))].join('\n');
        if(stale())return;write(revised);updates.splice(0,updates.length,...updates.filter(u=>u.source!==L.planner),...parseUpdates(revised));
      }
      if(stale())return;
      const results=await Promise.all((resolve?[hold,!hold]:[hold]).map(async protectDates=>{
        const trace=[];
        const candidate=await searchBranch(master,start,updates,{hold:protectDates,resolve,signal,onStep:async e=>{trace.push(e);await step({...e,name:(resolve?(protectDates?L.fixed:L.flex)+' · ':'')+e.name});}});
        if(stale())return;
        return {...candidate,exceptions,resolve,trace:trace.filter((e,i)=>trace.findLastIndex(t=>t.name===e.name)===i)};
      }));if(stale())return;
      const r=results[0];offer(results);log(r.trace);toggle(!updates.length&&!files.length&&/contractor/i.test(intent?.q||''));
      if(!stale()){set({...r,exceptions,resolve});show(change?'chart':resolve?'conflicts':updates.length||exceptions.length?'review':'chart');}
    }catch(e){if(!stale()){controller.current.abort();fail(e.message);}}finally{if(!stale())working(false);}
  }
  useEffect(()=>{if(intent?.target){setCommentTarget(intent.target);setCommentsOpen(true);}},[intent?.target]);
  useEffect(()=>{if(/contractor/i.test(intent?.q||''))toggle(true);run(/^(resolve|test)\b/i.test(intent?.q||''));return ()=>{serial.current++;controller.current?.abort();};},[master,start,intent]);
  const r=state,changed=r && (r.links.length||r.changes.some(x=>x.days!==x.from||x.actual||x.addFS));
  const buildDecisionRecord=(scenarioId)=>({
    id:'dec-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),
    projectKey:collab?.projectScope||master.name||'schedule',
    projectName:master.name||'',
    savedAt:new Date().toISOString(),
    savedBy:collab?.meName||'local user',
    start,
    hold:!!r.hold,
    ends:[String(r.ends[0]),String(r.ends[1]),String(r.ends[2])],
    beforeCount:r.before.length,
    afterCount:r.after.length,
    linksCount:r.links.length,
    changesCount:r.changes.length,
    exceptionsCount:r.exceptions.length,
    scenarioId,
    summary:events.map(e=>e.text).join('\n'),
    note:decisionNote.trim()||undefined,
    changes:r.changes.map(x=>({id:x.id,name:x.name,source:x.source,contractor:x.contractor,from:x.from,days:x.days})),
    links:r.links.map(x=>({pred:x.pred,succ:x.succ})),
    conflicts:r.after.map(x=>({band:x.band,a:x.a,b:x.b,start:x.start,end:x.end})),
  });
  const persistDecision=async(scenarioId)=>{if(!r||!collab)return;await collab.saveDecision(buildDecisionRecord(scenarioId));setRecorded(true);setDecisionNote('');};
  const store=()=>{if(!ok||saved||!changed||r.exceptions.length||master!==app.project)return;
    if(revision.current!==JSON.stringify(master)||start!==(app.state.startDate||master.startDate)){invalidate();fail('Master changed. Review updates again.');return;}
    try{const entry=forkProposalToF80Scenario(app,{title:`${L.title} · ${r.hold?L.fixed:L.flex} · ${r.ends[2]}`,summary:events.map(e=>e.text).join('\n'),forkSpec:{project:r.project}},{startISO:start});if(!entry?.id||!app.loadScenarios().some(x=>x.id===entry.id))throw Error(L.error);offer(list=>list.map((v,i)=>i===choice?{...v,stored:true}:v));save(true);persistDecision(entry.id);}catch(e){fail(e.message);}};
  const downloadJson=(payload,filename='Coordination.json')=>{const link=document.createElement('a');link.download=filename;link.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);};
  const download=()=>{const {project:ignored,...record}=r;downloadJson({name:master.name,start,events,alternatives:options.map(x=>({hold:x.hold,worker:!!x.worker,finish:x.ends[2],overlaps:x.after.length,links:x.links})),assumption:L.warn,...record},'Coordination.json');};
  const openDiscussion=(target)=>{setCommentTarget(target);setCommentsOpen(true);};
  const reject=r?.checks.filter(x=>x.status==='fail')||[];
  const commentCount=(collab?.commentsByTarget?.[commentTarget]||[]).length;
  const decisionCount=collab?.decisions?.length||0;
  return <section className={'pd-page co-page'+(wide&&r?' co-wide':'')} data-testid="coordination">
    <header>
      <div className="co-head-left"><h2>{L.title}</h2><CollabPresenceBar collab={collab} focus={commentTarget}/></div>
      <div className="pd-actions">
        {collab&&<button type="button" className="smw-btn" aria-pressed={commentsOpen} data-testid="coord-comments-toggle" onClick={()=>setCommentsOpen(v=>!v)}>{commentCount>0?`${L.comments} (${commentCount})`:L.comments}</button>}
        {collab&&<button type="button" className="smw-btn" aria-pressed={decisionsOpen} data-testid="coord-decisions-toggle" onClick={()=>setDecisionsOpen(v=>!v)}>{`${L.decisions} (${decisionCount})`}</button>}
        <button type="button" className="smw-btn" onClick={close}>{L.back}</button>
      </div>
    </header>
    <SavedByOtherBanner collab={collab} onRefresh={()=>run()}/>
    <p>{master.name+' · '+L.explain}</p>
    {collab&&commentsOpen&&<CoordCommentsPanel collab={collab} open={commentsOpen} onClose={()=>setCommentsOpen(false)} target={commentTarget} onTargetChange={setCommentTarget} activities={(master.activities||[]).slice(0,200)} clashes={r?.after||[]}/>}
    {collab&&decisionsOpen&&<CoordDecisionsPanel decisions={collab.decisions} hosted={collab.hosted} onRemove={id=>collab.removeDecision(id)} onExport={rec=>downloadJson(rec,`Coordination-decision-${rec.id}.json`)}/>}
    <details open={form} onToggle={e=>toggle(e.currentTarget.open)}><summary>{L.files+' · '+files.length}</summary><p>{L.hint}</p>
      <input type="file" ref={picker} aria-label={L.files} accept=".csv,.xer,.xml,.sprj" multiple onChange={e=>{invalidate();setFiles([...e.target.files]);}}/>
      <textarea aria-label={L.input} value={text} placeholder={'ID,Days,Contractor'} onChange={e=>{invalidate();write(e.target.value);}}/>
      <button className="smw-btn" onClick={()=>{invalidate();setFiles([]);write('');picker.current.value='';}}>{L.clear}</button></details>
    <div className="pd-actions"><button className="smw-btn" disabled={busy} onClick={()=>run()}>{L.check}</button><button className="smw-btn co-primary" disabled={busy} onClick={()=>run(true)}>{L.solve}</button>
      <label><input type="checkbox" checked={hold} onChange={e=>{invalidate();protect(e.target.checked);}}/>{L.hold}</label>{busy&&<button className="smw-btn" onClick={invalidate}>{L.stop}</button>}</div>
    {error&&<p role="alert">{error}</p>}
    <details className="co-log" open={busy}><summary>{L.team+' · '+events.length}</summary><div className="co-team" role="status">{events.map(e=><div key={e.name}><strong>{e.name}</strong>{e.text}</div>)}{busy&&<b>{L.running}</b>}</div></details>
    {options.length===2&&<div className="co-options">{options.map((o,i)=>{const delta=Math.round((Date.parse(o.ends[2])-Date.parse(o.ends[1]))/86400000);return <button key={i} className="smw-btn" aria-pressed={choice===i} onClick={()=>{if(i===choice)return;choose(i);set(o);log(o.trace);approve(false);save(!!o.stored);setRecorded(false);fail('');}}><b>{o.hold?L.fixed:L.flex}</b><span>{o.ends[2]+' · '+(delta>0?'+':'')+delta+' '+L.diff}</span><span>{L.conflicts+' '+o.before.length+' → '+o.after.length+' · '+o.trials+' '+L.trials}</span></button>;})}</div>}
    {r&&<><div className="co-stats">{[[L.original,r.ends[0]],[L.submitted,r.ends[1]],[L.proposed,r.ends[2]],[L.conflicts,`${r.before.length} → ${r.after.length}`],[L.reason,r.exceptions.length]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
      <p>{L.warn}</p><div className="pd-actions">{['chart','conflicts','review'].map(k=><button className="smw-btn" key={k} aria-pressed={k===tab} onClick={()=>{expand(false);show(k);}}>{L[k]}</button>)}{tab==='chart'&&<button className="smw-btn" onClick={()=>expand(!wide)}>{wide?L.shrink:L.fit}</button>}<button className="smw-btn" onClick={download}>{L.export}</button>
        {collab&&<input className="smw-input" value={decisionNote} onChange={e=>setDecisionNote(e.target.value)} placeholder={L.decisionNote} aria-label={L.decisionNote} data-testid="coord-decision-note"/>}
        {collab&&<button type="button" className="smw-btn" data-testid="coord-record-decision" onClick={()=>{persistDecision(undefined);setDecisionsOpen(true);}}>{recorded?L.recorded:L.recordDecision}</button>}
      </div>
      {changed>0&&<div className="pd-actions"><label><input type="checkbox" disabled={!!r.exceptions.length} checked={ok} onChange={e=>approve(e.target.checked)}/>{L.confirm}</label><button className="smw-btn" disabled={!ok||saved||!!r.exceptions.length} onClick={store}>{saved?L.saved:L.save}</button></div>}
      {tab==='chart'&&<Chart result={r} start={start} edit={(x,days)=>run(false,{id:x.id,days,source:L.planner,contractor:L.planner})} onDiscuss={collab?openDiscussion:null}/>}
      {tab==='conflicts'&&<><h3>{L.logic+' · '+r.links.length}</h3>{r.links.map(x=><p key={JSON.stringify(x)}>{`${x.pred} → ${x.succ}`}</p>)}{r.resolve&&!r.links.length&&r.before.length>0&&<p>{L.safe}</p>}
        <h3>{L.conflicts+' · '+r.after.length}</h3><div className="co-scroll">{r.after.map(x=><div className="co-conflict-row" key={JSON.stringify(x)}><p>{`${x.band} · ${x.a} / ${x.b} · ${isoOf(x.start,start)} → ${isoOf(x.end-1,start)}`}</p>{collab&&<button type="button" className="smw-btn sm" data-testid={'coord-discuss-clash-'+x.a+'-'+x.b} onClick={()=>openDiscussion(clashTargetId(x.band,x.a,x.b))}>{L.discuss}</button>}</div>)}</div></>}
      {tab==='review'&&<><h3>{L.review+' · '+r.changes.length}</h3>{r.changes.map(x=><p key={x.id}>{`${x.source} / ${x.contractor} · ${x.id} ${x.name} · ${x.from} → ${x.days} wd${x.actual?' · '+tr('ws.studio.actual',{date:x.actual}):""}${x.addFS?' · '+tr('ws.studio.link',{id:x.addFS}):""}`}</p>)}
        <details open={!!r.exceptions.length}><summary>{L.reason+' · '+r.exceptions.length}</summary>{r.exceptions.map((s,i)=><p key={i}>{s}</p>)}</details>
        <div className="co-scroll"><table><thead><tr>{[L.target,L.original,L.submitted,L.proposed].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{r.milestones.map(m=><tr key={m.id}><th>{m.id+' · '+m.name}</th>{m.dates.map((d,i)=><td key={i}>{d}</td>)}</tr>)}</tbody></table></div>
        <h3>{`${L.failed} · ${r.originalChecks.fail} → ${r.submittedChecks.fail} → ${reject.length}`}</h3>{reject.map(x=><p key={x.id}>{x.title+' · '+x.message}</p>)}</>}
    </>}
  </section>;
}
