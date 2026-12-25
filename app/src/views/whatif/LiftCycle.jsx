import DiveCycle from './DiveCycle.jsx';
import React,{useState} from 'react';
import {solveLiftCycle} from '../../workspace/logic/liftCycle.js';
import './liftCycle.css';

import {L} from './liftLabels.js';
export default function LiftCycle({model,dive,initial={}}){
  const [opts,set]=useState(initial);
  if(!model)return null;
  if(model.error)return <section className="lc-panel"><h2>{L.title}</h2><p>{model.error}</p></section>;
  const {mc={},early=false,handover={},delay=0}=opts;
  const change=patch=>set({...opts,...patch});
  const trial=solveLiftCycle(model,opts),loads=trial.results.flatMap(t=>t.loads),hasHold=model.trips.some(t=>t.hydro);
  const toggle=(key,label,on)=><label><input type="checkbox" checked={on} onChange={e=>change({[key]:e.target.checked})}/>{label}</label>;
  const head=cols=><thead><tr>{cols.map(s=><th key={s}>{s}</th>)}</tr></thead>;
  return <section className="lc-panel" data-testid="lift-cycle">
    <small>{L.rank}</small><h2>{L.title} · {model.vessel}</h2><p>{L.scope}</p>
    <div className="lc-controls">{toggle('early',L.early,early)}{model.trips.filter(t=>t.hold).map(t=><label key={t.id}>{L.release} · {t.hold.activity}<input type="date" value={handover[t.id]||t.hold.release} onChange={e=>change({handover:{...handover,[t.id]:e.target.value}})}/></label>)}<label>{L.delay}<input type="number" min="0" max="365" value={delay} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=365)change({delay:n});}}/></label><button type="button" onClick={()=>set(initial)}>{L.again}</button></div>
    <div className="lc-metrics" aria-live="polite">{[[L.standby,model.standby+L.d,trial.standby+L.d],[L.end,model.end,trial.end]].map(([k,b,v])=><div key={k}>{k}<strong>{v}</strong><small>{L.source}: {b}</small></div>)}</div>
    {!!model.issues.length&&<div className="lc-alert"><b>{L.warning}</b>{model.issues.map(x=><p key={x}>{x}</p>)}</div>}
    {trial.overlaps.length>0&&<div className="lc-alert" role="status">{trial.overlaps.map((x,i)=><p key={i}>{x}</p>)}</div>}<h3>{L.inputs}</h3><p>{L.missing}: {loads.filter(l=>!l.mc).length} / {loads.length}</p>
    <div className="wi-wide"><table>{head([L.site,L.barge,L.mc,L.source,L.trial,L.driver,L.mob])}<tbody>{trial.results.map(t=>t.loads.map((l,i)=><tr key={l.id}><td>{t.site}{i?' · '+L.transfer:''}</td><td>{t.barge}</td><td><input type="date" aria-label={`${L.mc} ${t.site} ${i+1}`} value={l.mc} onChange={e=>change({mc:{...mc,[l.id]:e.target.value}})}/></td><td>{l.source}</td><td><b>{l.start}</b></td><td>{l.driver}</td><td>{!i&&t.mob||'·'}</td></tr>))}</tbody></table></div>
    <h3>{L.output}</h3><div className="wi-wide"><table>{head([L.site,L.arrival,L.ready,L.lift,L.hydro,L.idle,L.wait])}<tbody>{trial.results.map(t=><tr key={t.id}>{[t.site,t.arrival,t.ready,t.lift,t.held+L.d,t.idle+L.d,t.bargeWait+L.d].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
    <h3>{L.check}</h3>{hasHold&&<p>{L.hold}</p>}<p>{L.confirm}</p><details><summary>{L.method}</summary><p>{L.basis} {L.days}</p></details>
    <DiveCycle model={dive} lift={trial}/>
  </section>;
}
