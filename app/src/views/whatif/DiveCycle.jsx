import React,{useState} from 'react';
import {solveDiveCycle,surveyRegister} from '../../workspace/logic/diveCycle.js';
import {downloadFile} from '../../util/download.js';
import {D} from './diveLabels.js';

function Grid({cols,rows}){
  return <div className="wi-wide"><table><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v??'·'}</td>)}</tr>)}</tbody></table></div>;
}
export default function DiveCycle({model,lift}){
  const [opts,set]=useState({optimize:true}),[evidence,record]=useState({});
  if(!model)return null;
  if(model.error)return <p>{D.title}: {model.error}</p>;
  const args={...opts,postLay:Object.fromEntries(model.lines.map(l=>[l,evidence[l]?.post]))};
  let plan,base;
  try{base=solveDiveCycle(model,lift,{...args,optimize:false});plan=opts.optimize?solveDiveCycle(model,lift,args):base;}catch(e){return <div><p>{e.message}</p><button onClick={()=>{set({optimize:true});record({});}}>{D.reset}</button></div>;}
  const rows=surveyRegister(plan,evidence),issues=[...model.issues,...plan.gates];
  const chart=k=>model.dive.filter(x=>x.k===k).at(-1)?.end||D.not;
  const date=k=>k==='post'||k==='accepted';
  const save=()=>downloadFile('dive-review.json',JSON.stringify({status:D.status,options:args,evidence,register:rows,issues,lift,plan,source:model},null,2),'application/json',{audit:false,stamp:false});
  return <div className="dc-review" data-testid="dive-cycle"><small>{D.status}</small><h2>{D.title}</h2>
    <div className="lc-controls">{['optimize','earlySpools','afterMeasure','revisit','holdReview'].map(k=><label key={k}><input type="checkbox" checked={!!opts[k]} onChange={e=>set({...opts,[k]:e.target.checked})}/>{D[k]}</label>)}</div>
    <div className="lc-controls">{['extra','review','cleanup'].map(k=><label key={k}>{D[k]}<input type="number" min="0" max="365" value={opts[k]||0} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=365)set({...opts,[k]:n});}}/></label>)}<button onClick={()=>set({optimize:true})}>{D.reset}</button></div>
    <div className="lc-metrics" aria-live="polite">{['tie','survey','clearance','standby'].map(k=>{const v=z=>k==='standby'?z.standby+D.days:z[k]||D.not;return <div key={k}>{D[k]}<strong>{v(plan)}</strong><small>{D.chart}: {k==='standby'?v(model):chart(k==='clearance'?'clear':k)}<br/>{D.order}: {v(base)}</small></div>;})}</div>
    <h3>{D.coverage}</h3><p>{D.note}</p><Grid cols={D.fields} rows={rows.map(r=>[r.line,r.laid,r.flood,r.test,r.tie,r.survey,r.review,r.status])}/>
    {!!issues.length&&<div className="lc-alert"><b>{D.exceptions}</b><ul>{issues.map((s,i)=><li key={i}>{s}</li>)}</ul></div>}
    <h3>{D.records} · {D.open}: {rows.filter(r=>r.missing.length).length} / {rows.length}</h3><p>{D.pending}</p>
    {rows.map(r=><details key={r.line}><summary>{r.line} · {r.status}</summary><div className="dc-inputs">{['post','rov','video','cp','approval','accepted'].map(k=><label key={k}>{D[k]}<input type={date(k)?'date':'text'} maxLength={160} value={evidence[r.line]?.[k]||''} onChange={e=>record({...evidence,[r.line]:{...evidence[r.line],[k]:e.target.value}})}/></label>)}</div><p>{r.missing.join(' · ')}</p></details>)}
    {[[D.changes,plan.work],[D.batches,plan.batches]].map(([title,list])=><details key={title}><summary>{title} · {list.length}</summary><Grid cols={D.columns} rows={list.map(r=>[r.label,r.source,r.start,r.end,r.idle?r.idle+D.days:null,r.reason])}/></details>)}
    <details><summary>{D.methods}</summary><p>{D.scope}</p><p>{D.basis}</p></details><button type="button" className="wi-primary" onClick={save}>{D.save}</button>
  </div>;
}
