import React,{useEffect,useRef,useState} from 'react';
import { Select } from '../../design/ui/index.jsx';
import { addDays } from '../../io/xlsxGantt.js';
import { labels,pretty,signed } from './labels.js';
import { agentLabels } from './agentLabels.js';
import { planTrial,trialFields } from './agentTasks.js';
import { driveAgent } from './gridPilot.js';
import './agents.css';

const code=i=>'ABC'[i];
const fieldName=(spec,T)=>spec && T[spec.kind]+(spec.from?` · ${spec.from} ${spec.type}`:'');
const draft=(src,run,id,i,key)=>{
  const fields=trialFields(src,run,id),spec=fields.find(f=>f.key===key) || fields[0];
  const offset=i+1, current=spec?.value;
  let value=current-offset;
  if(spec?.kind==='release')value=addDays(current,-offset)>=src.day0?addDays(current,-offset):addDays(current,offset);
  else if(value<(spec?.kind==='duration'?1:0))value=current+offset;
  return {id,field:spec?.key,value:spec?value:''};
};
function Cursor({point,title}) {
  if(!point)return null;
  return <div className="wa-cursor" data-testid="wi-cursor" data-cell={point.cell} data-sheet={point.tab} aria-hidden="true" data-left={point.x>.69} data-up={point.y>.78} style={{left:point.px,top:point.py}}>
    <svg width="23" height="26" viewBox="0 0 23 26"><path d="M1 1 20 14 11 15 6 23Z" fill="currentColor" stroke="var(--surface)" strokeWidth="1.8" strokeLinejoin="round"/></svg>
    <b>{title} · {point.cell}</b>
  </div>;
}
function Screen({job,control,settled,onEnd,paused,preview}) {
  const L=agentLabels(),T=labels(),frame=useRef(null);
  const [point,paint]=useState(null),[log,append]=useState([]);
  useEffect(()=>{
    const controller=new AbortController(),signal=controller.signal;
    const record=text=>{if(!signal.aborted)append(history=>[...history,text]);};
    driveAgent({frame:frame.current,signal,control,paint,record,task:job,L}).then(result=>{
      if(!signal.aborted)onEnd({result});
    }).catch(e=>{if(!signal.aborted)onEnd({error:e.message || L.missing});});
    return ()=>controller.abort();
  },[job]);
  const result=settled?.result, error=settled?.error;
  const status=error?'failed':result?'done':paused?'paused':'active';
  return <>
    <div className="wa-feed" data-state={status} role="status"><strong><i/>{L[status]}</strong><span title={log.at(-1)}>{log.at(-1)}</span></div>
    <div className="wa-screen">
      <iframe title={`${T.grid} · ${L.agent} ${job.letter}`} tabIndex={-1} inert="" ref={frame} referrerPolicy="same-origin" data-testid={'wi-agent-frame-'+job.letter}/>
      {!error && <Cursor point={point} title={`${L.agent} ${job.letter}`}/>}
    </div>
    {error && <div className="wi-alert" role="alert">{error}</div>}
    {!settled && <div className="wa-out wa-standby"><small>{L.before} · {pretty(job.run.finish,true)}</small><small>{L.review}</small></div>}
    {result && <div className="wa-out" data-testid={'wi-result-'+job.letter}>
      <div><small>{L.finish}</small><b>{pretty(result.run.finish,true)}</b></div>
      <div><small>{L.impact}</small><b className={result.change<0?'wi-early':result.change>0?'wi-late':''}>{signed(result.change)}</b></div>
      <div><small>{L.moved}</small><b>{result.moved}</b></div>
      <button disabled={!settled.canPreview} onClick={()=>preview(result)}>{L.use}</button>
      <small>{result.warning?L.displayNotice+' ':''}{result.verified?`${result.verified} ${T.placed} · `:''}{job.target ? `${T.watch} ${result.watch.id} · ${pretty(result.watch.end,true)}` : L.review}</small>
    </div>}
    <details className="wa-log"><summary>{L.step} · {log.length}</summary><ol>{log.map((line,i)=><li key={i}>{line}</li>)}</ol></details>
  </>;
}

export default function LiveAgents({src,run,edits,book,copy,spare,target,selected,see,keepTrials,preview}) {
  const L=agentLabels(), T=labels(), control=useRef({speed:1,paused:false}), token=useRef(0);
  const eligible=run.rows.filter(r=>!r.locked && (r.a.dur || r.a.preds.length));
  const first=eligible.find(r=>r.id===selected)?.id || eligible[0]?.id;
  const max=book?.bytes.length>8000000 || run.rows.length>4000?1:3;
  const [inputs,change]=useState(()=>first?[0,1].slice(0,max).map(i=>draft(src,run,first,i)):[]);
  const [batch,start]=useState(null),[results,settle]=useState({}),[paused,pause]=useState(false),[note,report]=useState(''),[busy,wait]=useState(false);
  const [pace,speed]=useState(1);
  useEffect(()=>()=>{token.current++;},[]);
  const edit=(i,value)=>{report('');change(inputs.map((s,k)=>i===k?value:s));};
  const complete=Object.values(results).length, finished=batch && complete===batch.length;
  const good=(batch || []).map(job=>results[job.letter]?.result).filter(Boolean);
  const reset=()=>{token.current++;start(null);settle({});pause(false);control.current.paused=false;report(finished?'':L.stopped);wait(false);};
  const launch=async()=>{
    const ticket=++token.current;report('');wait(true);
    try{
      if(copy?.error)throw new Error(copy.error);
      if(src.mismatches.length || src.unchecked.length)throw new Error(T.protect);
      const jobs=inputs.map((input,i)=>{
        const plan=planTrial(src,run,input);
        return {plan,letter:code(i),fieldLabel:fieldName(plan.spec,T),lagLabel:T.lag,src,run,edits,book,copy,spare,target};
      });
      if(new Set(jobs.map(j=>JSON.stringify(j.plan.op))).size!==jobs.length)throw new Error(L.same);
      const res=await fetch('/gridcraft/gridcraft.build.json',{cache:'no-store',redirect:'error'}).catch(()=>null);
      const stamp=res?.ok ? await res.json().catch(()=>null) : null;
      if(stamp?.app!=='gridcraft' || !/^[a-f0-9]{40}$/.test(stamp.commit))throw new Error(L.missing);
      if(ticket===token.current)start(jobs);
    }catch(e){if(ticket===token.current)report(e.message);}
    finally{if(ticket===token.current)wait(false);}
  };
  const toggle=()=>{control.current.paused=!paused;pause(!paused);};
  return <section className="wa" data-testid="wi-agents-panel">
    <div className="wa-controls">
      <div className="wa-heading"><h2>{L.agents}</h2><small>{T.grid} · {L.before} {pretty(run.finish,true)}</small></div>
      {!batch && inputs.length<max && first && <button disabled={busy} data-testid="wi-add-agent" onClick={()=>change([...inputs,draft(src,run,first,inputs.length)])}>{L.add}</button>}
      <Select aria-label={L.speed} value={pace} onChange={e=>{control.current.speed=Number(e.target.value);speed(control.current.speed);}}>{[.5,1,2].map((n,i)=><option key={n} value={n}>{[L.slower,L.normal,L.fast][i]}</option>)}</Select>
      {!batch?<button disabled={busy || !first} data-testid="wi-agents-run" className="wi-primary" onClick={launch}>{busy?T.loading:`${L.begin} · ${inputs.length}`}</button>:<>
        {!finished && <button onClick={toggle} data-testid="wi-agents-pause">{paused?L.resume:L.pause}</button>}
        <button data-testid="wi-agents-stop" onClick={reset}>{finished?L.retry:L.stop}</button>
        {finished && good.length>0 && <button className="wi-primary" data-testid="wi-agents-keep" onClick={()=>keepTrials(good)}>{L.compare} · {good.length}</button>}
      </>}
    </div>
    <div className="wa-hint" role="status"><span>{finished ? L.review : batch?`${good.length} / ${batch.length} ${L.complete} · ${L.stoppedOnExit}`:L.explain}</span><span>{max===1?L.limit:copy?L.scoped:L.scratch}</span></div>
    {note && <div className="wi-alert" role="alert">{note}</div>}
    {!first && <p>{L.noTasks}</p>}
    <div className="wa-panels" data-count={inputs.length}>
      {inputs.map((s,i)=>{
        const row=run.index.get(s.id), fields=trialFields(src,run,s.id), f=fields.find(v=>v.key===s.field), letter=code(i);
        const job=batch?.[i];
        return <article className="wa-panel" data-testid={'wi-agent-'+letter} key={letter}>
          <div className="wa-id"><b>{letter}</b>{job?<strong title={row.a.name}>{row.id} · {row.a.name}</strong>:<>
            <Select data-testid={'wi-job-'+letter} aria-label={`${L.activity} ${letter}`} value={s.id} disabled={busy} onChange={e=>edit(i,draft(src,run,e.target.value,i))}>
              {eligible.map(r=><option value={r.id} key={r.id}>{r.id} · {r.a.name}</option>)}
            </Select>
            {inputs.length>1 && <button aria-label={`${L.remove} ${letter}`} disabled={busy} onClick={()=>change(inputs.filter((_,k)=>i!==k))}>×</button>}
          </>}</div>
          {job?<><div className="wa-change">{job.fieldLabel}<span>{job.plan.spec.value} → <b>{job.plan.value}</b></span></div>
            <Screen {...{job,control,paused,preview}} settled={results[letter] && {...results[letter],canPreview:finished}} onEnd={v=>settle(prev=>({...prev,[letter]:v}))}/></>:
            <><div className="wa-inputs">
              <label>{L.variable}<Select data-testid={'wi-field-'+letter} disabled={busy} value={s.field} onChange={e=>edit(i,draft(src,run,s.id,i,e.target.value))}>{fields.map(v=><option key={v.key} value={v.key}>{fieldName(v,T)}</option>)}</Select></label>
              <label>{L.next}<input data-testid={'wi-value-'+letter} required disabled={busy} type={f?.kind==='release'?'date':'number'} step="1" min={f?.kind==='duration'?1:f?.kind==='release'?src.day0:undefined} value={s.value} onChange={e=>edit(i,{...s,value:e.target.value})}/></label>
            </div>
            <div className="wa-summary"><small>{L.now} · {f?.value}</small><small>{pretty(row.start,true)} → {pretty(row.end,true)}</small></div>
            <div className="wa-plan"><strong>{row.a.name}</strong><ol>{[copy?L.inspect:L.separate,L.writing,L.solve,copy?L.place:L.feedback].map(text=><li key={text}>{text}</li>)}</ol>
              {f?.kind==='release' && <p>{L.dateNote}</p>}<button onClick={()=>see(copy?'layout':'edit')}>{copy?T.layout:T.edit}</button></div></>}
        </article>;
      })}
    </div>
  </section>;
}
