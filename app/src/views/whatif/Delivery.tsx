// @ts-nocheck
import { templates, templateFor, stylePage } from '../../../public/assets/reviewThemes.js';
import { Select } from '../../design/ui/index.jsx';
import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { preloadIoWasm } from '../../engine/ioWasmBridge.ts';
import { downloadFile } from '../../util/download.ts';
import { deliveryLabels } from './deliveryLabels.ts';
import './delivery.css';
import ReviewLinks from './ReviewLinks.tsx';

const mime={json:'application/json',html:'text/html;charset=utf-8',pdf:'application/pdf',txt:'text/plain;charset=utf-8',zip:'application/zip'};
const stem=s=>String(s).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/^\.+/,'').trim().slice(0,92) || 'Solvarium';
const viewItem=(v,i)=>{
  if(v.k==='box')return <rect key={i} x={v.x} y={v.y} width={v.w} height={v.h} fill={v.col}/>;
  if(v.k==='line')return <line key={i} x1={v.x} x2={v.X} y1={v.y} y2={v.Y} stroke={v.col} strokeWidth={v.w} strokeLinecap="round"/>;
  return <text key={i} x={v.x} y={v.y} fill={v.col} fontSize={v.size} fontFamily={v.font==='mono'?'Courier New,monospace':v.font==='serif'?'Times New Roman,serif':'Arial,sans-serif'} fontWeight={v.font==='bold'||v.font==='serif'?700:400}>{v.v}</text>;
};
const prefKey='solv.presentation.template.v1';
function preferred(){try{return templateFor(localStorage.getItem(prefKey))?.id;}catch{return undefined;}}
function Thumbnail({theme}){
  const c=theme.cover||theme.body,id=theme.id;
  return <svg viewBox="0 0 144 72" aria-hidden="true"><rect width="144" height="72" fill={c.paper}/>
    {id==='classic'&&<rect x="4" y="4" width="136" height="64" fill="none" stroke={c.accent}/>}
    {id==='modern'&&<rect width="5" height="72" fill={c.accent}/>}
    {id==='midnight'&&<rect width="144" height="3" fill={c.accent}/>}
    <rect x="12" y="12" width="25" height="3" fill={c.accent}/><rect x="12" y="22" width="84" height={id==='minimal'?3:6} fill={c.ink}/>
    <rect x="12" y="33" width="53" height="2" fill={c.muted}/><rect x="12" y="47" width="36" height="9" fill={c.ink}/>
    {[0,1,2].map(i=><rect key={i} x={74+i*15} y={43+i*6} width="27" height="4" fill={i===1?c.ref:c.gain}/>)}</svg>;
}
function Review({result:initial,replay,resume,close}){
  const [result,update]=useState(initial),[pending,wait]=useState(''),[error,fail]=useState(''),[keep,savePref]=useState(()=>preferred()===initial.template);
  function remember(checked,id){
    try{if(checked)localStorage.setItem(prefKey,id);else localStorage.removeItem(prefKey);savePref(checked);}
    catch{savePref(false);fail(L.storage);}
  }
  async function choose(id){
    if(pending||id===result.template)return;
    fail('');wait(id);
    try{
      const {restylePack}=await import('../../io/scenarioDelivery/pack.ts');
      const next=id===initial.template?initial:await restylePack(initial,id);
      update(next);if(keep)remember(true,id);
    }catch(e){fail(e.message||L.error);}finally{wait('');}
  }
  const L=deliveryLabels(),[index,go]=useState(0),{pages,model,files}=result;
  const p=pending?stylePage(initial.pages[index],pending,index):pages[index],one=model.plans[0],prefix=stem(model.title)+(model.plans.length===1?' - '+stem(one.name):'');
  const save=k=>downloadFile(prefix+(k?` - ${k}`:'.zip'),k?files[k]:result.bytes,mime[k?k.split('.').pop():'zip'],{audit:false,stamp:false});
  const warnings=model.plans.reduce((v,x)=>v+x.findings.length,0);
  return <><div className="sd-heading"><div><small role="status" data-testid="sd-verified">{pending?L.building:replay&&result===initial?L.match:replay?L.copyStyle:L.ready}</small><h2>{model.title}</h2></div><button type="button" onClick={close} data-testid="sd-close">{L.cancel}</button></div>
    <div className="sd-content"><div className="sd-preview"><div className="sd-stylehead"><b>{L.style}</b><label><input type="checkbox" checked={keep} disabled={!!pending} onChange={e=>remember(e.target.checked,result.template)}/>{L.remember}</label></div>
      <div className="sd-styles" role="group" aria-label={L.style}>{templates.map(t=><button key={t.id} type="button" data-testid={'sd-theme-'+t.id} aria-disabled={!!pending} aria-pressed={(pending||result.template)===t.id} title={L.uses[t.id]} onClick={()=>choose(t.id)}><Thumbnail theme={t}/><span>{L.names[t.id]}</span></button>)}</div>
      {error&&<p role="alert">{error}</p>}<svg role="img" aria-label={p.title} viewBox="0 0 1440 810" data-testid="sd-slide">{p.items.map(viewItem)}</svg>
      <div className="sd-nav"><button type="button" disabled={!index} onClick={()=>go(index-1)} aria-label={L.prev}>{'‹'}</button>
        <Select aria-label={L.list} value={index} onChange={e=>go(Number(e.target.value))}>{pages.map((a,i)=><option key={i} value={i}>{`${i+1}. ${a.title}`}</option>)}</Select>
        <span>{`${index+1} / ${pages.length}`}</span><button type="button" aria-label={L.next} onClick={()=>go(index+1)}>{'›'}</button></div>
      <details><summary>{L.notes}</summary><p>{p.note}</p></details></div>
      <aside inert={pending?'':undefined} aria-busy={!!pending}><small>{`${model.plans.length} ${model.plans.length===1?L.single:L.cases} · ${pages.length} ${L.slides}`}</small><h3>{model.plans.length===1?one.name:model.base.name}</h3>
        <div className="sd-list">{model.plans.map((v,i)=><div key={i}><span>{model.plans.length>1?String(i+1).padStart(2,'0')+' / '+v.name:v.engine}</span><b>{v.finish}</b></div>)}</div>
        {!!warnings && <p className="sd-warning">{`${L.checks}: ${warnings}. ${L.draft}`}</p>}
        <ReviewLinks key={result.template} title={model.title} pages={pages}/>
        <div className="sd-downloads">{[['review.html',L.html],['review.pdf',L.pdf],['brief.txt',L.brief]].map(([k,label])=><button type="button" key={k} data-testid={'sd-'+k.split('.').pop()} onClick={()=>save(k)}>{label}</button>)}</div>
        {files['schedule.html']&&<div className="sd-downloads"><button type="button" data-testid="sd-report" onClick={()=>save('schedule.html')}>{L.report}</button><button type="button" data-testid="sd-tokens" onClick={()=>save('design-tokens.json')}>{L.tokens}</button></div>}
        <button type="button" className="sd-primary" data-testid="sd-pack" onClick={()=>save()}>{L.pack}</button><p>{L.formats}</p>
        <p>{L.private}{result.source?' '+L.original:''}</p><small title={result.id}>{L.id+'  '+result.id.slice(0,16)}</small>
        {replay && resume && model.src && <button type="button" data-testid="sd-resume" onClick={async ()=>{if((await resume(result))!==false)close();}}>{L.resume}</button>}
      </aside></div></>;
}
export default function Delivery({make,test='scenario-delivery',disabled=false,review,again=false,resume,request,openArchive,primary=false,count,label}: Record<string, any>){
  const L=deliveryLabels(),modal=useRef(null),input=useRef(null),seq=useRef(0);
  const [state,set]=useState(null);
  const close=()=>{++seq.current;modal.current?.close();set(null);};
  async function open(file){
    if(!file && review){review();return;}
    const token=++seq.current;set({busy:true});
    try{
      const {buildPack,rebuildPack,maxBytes}=await import('../../io/scenarioDelivery/pack.ts');
      if(file && file.size>maxBytes)throw new Error(L.wrong);
      if(file) await preloadIoWasm();
      const spec=file?null:await make();
      if(token!==seq.current)return;
      const bytes=file?await file.arrayBuffer():null;
      if(token!==seq.current)return;
      if(file && /\.zip$/i.test(file.name) && openArchive && openArchive(new Uint8Array(bytes),file.name)){
        if(token===seq.current)close();
        return;
      }
      if(token!==seq.current)return;
      const result=file?await rebuildPack(bytes):await buildPack({...spec,template:spec.template||preferred()});
      if(token===seq.current)set({result});
    }catch(e){if(token===seq.current)set({error:e.message || L.error});}
  }
  React.useLayoutEffect(()=>{if(state && modal.current && !modal.current.open)modal.current.showModal();},[state]);
  useEffect(()=>{if(request?.file)open(request.file);},[request]);
  useEffect(()=>()=>{seq.current++;},[]);
  return <>{again && <input type="file" accept=".zip,.json" hidden ref={input} data-testid="sd-input" onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)open(file);}}/>}
    <button type="button" data-testid={test} className={'sd-launch'+(primary?' sd-primary':'')} disabled={disabled || !!state} title={again?L.note:review?L.checksFirst:L.formats} onClick={()=>again?input.current.click():open()}>{label || (again?L.again:L.open)}{count?' · '+count:''}</button>
    {state && createPortal(<dialog ref={modal} className="sd-dialog" aria-label={L.open} data-testid="sd-dialog" onCancel={e=>{e.preventDefault();close();}}>
      {state.result?<Review result={state.result} replay={again} resume={resume} close={close}/>:<div className="sd-heading"><div>{state.error?<><h2>{L.error}</h2><p role="alert">{state.error}</p></>:<p role="status">{L.building}</p>}</div><button type="button" onClick={close} data-testid="sd-close">{L.cancel}</button></div>}
    </dialog>,document.body)}</>;
}
