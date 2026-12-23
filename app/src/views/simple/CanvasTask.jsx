import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { actions, taskText as T, runLinkedTask } from './canvasTask.js';
import './canvasTask.css';

export default function CanvasTask({source,task,start,close,submit}) {
  const ref=useRef(null),field=useRef(null),[text,set]=useState(task?.body||''),[error,fail]=useState(''),[busy,wait]=useState(false);
  const parent=source.r,read=task?.r;
  useLayoutEffect(()=>{const dialog=ref.current;dialog.showModal();field.current?.focus();return ()=>dialog.close();},[]);
  const act=async run=>{
    if(!text.trim())return fail(T.empty);
    if(!run)return submit(text.trim(),null);
    wait(true);fail('');
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
    if(!ref.current?.open)return;
    try{submit(text.trim(),runLinkedTask(parent,text,start));}catch(e){fail(e.message);wait(false);}
  };
  return createPortal(<dialog ref={ref} className="ct-dialog" aria-labelledby="ct-heading" data-testid="linked-composer" onCancel={close}>
    <header><h2 id="ct-heading">{read?read.title:task?T.edit:T.heading}</h2><button type="button" aria-label={T.close} onClick={close}>×</button></header>
    <div className="ct-origin"><small>{T.from}</small><b>{source.label}</b><span>{T.finish} · {parent.end}</span></div>
    {read?<><p>{task.body}</p><div className="ct-detail">{read.detail}</div></>:<>
      <label htmlFor="ct-input">{T.question}</label>
      <textarea ref={field} id="ct-input" data-testid="linked-input" maxLength={500} value={text} disabled={busy} placeholder={T.hint} onChange={e=>{set(e.target.value);fail('');}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();act(true);}}}/>
      <div className="ct-options">{actions.map(a=><button type="button" key={a} disabled={busy} onClick={()=>{set(a);fail('');field.current?.focus();}}>{a}</button>)}</div>
      <small>{T.help}{parent.driver!=null?' · #'+parent.driver:''}</small>{error&&<p role="alert">{error}</p>}
    </>}
    <footer><button type="button" onClick={close}>{read?T.done:T.cancel}</button>{!read&&<><button type="button" data-testid="linked-queue" disabled={busy} onClick={()=>act(false)}>{T.add}</button><button type="button" className="ct-run" data-testid="linked-run" disabled={busy} onClick={()=>act(true)}>{busy?T.running:T.run}</button></>}</footer>
  </dialog>,document.body);
}
