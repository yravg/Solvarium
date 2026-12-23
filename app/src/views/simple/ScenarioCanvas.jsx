import CanvasTask from './CanvasTask.jsx';
import { taskRecord, restoreTasks, taskText as C } from './canvasTask.js';
import React, { useRef, useState, useLayoutEffect } from 'react';
import { text as T } from './plannerDesk.js';

const width=252, height=246, gap=36;
const limit=z=>Math.min(2.5,Math.max(.12,z));
const initial={positions:{},extra:[],view:null};
function load(key) {
  try {
    const b=JSON.parse(sessionStorage.getItem(key));
    if(b?.positions && Array.isArray(b.extra) && b.extra.every(e=>typeof e?.id==='string' && typeof e.body==='string')) return b;
  } catch { return initial; }
  return initial;
}
const probability=r=>r.probability==null?(r.done===r.total?T.closed:T.missing):(r.probability*100).toFixed(1)+'%';
function position(i,n) {return {x:i*(width+gap),y:i===0 && n>1?44:0};}
export default function ScenarioCanvas({print,startDate,scope,result,fork,saved,toggle,ask,prompt}) {
  const [narrow,compact]=useState(()=>window.matchMedia('(max-width:720px)').matches);
  const key='solv.plannerCanvas.v1:'+scope;
  const [board,set]=useState(()=>load(key)),[failed,fail]=useState(false);
  const viewport=useRef(null),drag=useRef(null), arrange=useRef(false);
  const {cards}=result;
  const roots=cards.map((r,i)=>({id:'live'+i,r,...(narrow?{x:0,y:i*(height+gap)}:position(i,cards.length))}));
  const [editing,edit]=useState(null),focusTask=useRef(null);
  const branchKey=React.useMemo(()=>JSON.stringify([prompt,startDate,cards.map(r=>[r.title,r.driver,r.end,r.run,r.total,r.target,r.dataDate])]),[cards,prompt,startDate]);
  const tasks=board.branches?.[branchKey]||initial.extra;
  const linked=React.useMemo(()=>restoreTasks(tasks,roots),[tasks,cards,narrow]);
  const nodes=[...roots,...board.extra,...linked].map((n,i)=>({...n,...board.positions[n.id],label:String(i+1).padStart(2,'0')+' · '+(n.r?.title||C.todo)}));
  const lookup=id=>nodes.find(n=>n.id===id);
  const persist=items=>update({branches:{...board.branches,[branchKey]:items}});
  const submit=(body,r)=>{
    const {source,task}=editing;
    const id=task?.id||'task-'+Date.now();
    let x=source.x,y=source.y+height+64;
    if(task){x=task.x;y=task.y;}
    else while(nodes.some(n=>Math.abs(n.x-x)<width+16 && Math.abs(n.y-y)<height+36)){
      x+=width+gap;
    }
    const next=taskRecord(id,source.id,body,r,x,y);
    focusTask.current=id;arrange.current=true;edit(null);
    persist(task?tasks.map(t=>t.id===id?next:t):[...tasks,next]);
  };
  const view=board.view || {x:24,y:64,z:1};
  const update=patch=>set(prev=>({...prev,...patch}));
  const fit=(focus=null)=>{
    const el=viewport.current;
    const left=Math.min(...nodes.map(n=>n.x)),top=Math.min(...nodes.map(n=>n.y));
    const w=Math.max(...nodes.map(n=>n.x))-left+width,h=Math.max(...nodes.map(n=>n.y))-top+height;
    const z=limit(Math.min(1.15,(el.clientWidth-64)/w,(el.clientHeight-72)/h));
    if(focus && z<.78){
      const scale=limit(Math.min(1,(el.clientWidth-32)/width,(el.clientHeight-44)/(height+36)));
      update({view:{z:scale,x:el.clientWidth/2-(focus.x+width/2)*scale,y:el.clientHeight/2-(focus.y+height/2+12)*scale}});
    }else update({view:{z,x:(el.clientWidth-w*z)/2-left*z,y:(el.clientHeight-h*z)/2-top*z}});
  };
  useLayoutEffect(()=>{
    const mq=window.matchMedia('(max-width:720px)');
    const resize=()=>{arrange.current=true;compact(mq.matches);};
    mq.addEventListener('change',resize);return ()=>mq.removeEventListener('change',resize);
  },[]);
  useLayoutEffect(()=>{if(!board.view || arrange.current){arrange.current=false;fit(lookup(focusTask.current));focusTask.current=null;}},[board.extra.length,narrow,tasks]);
  useLayoutEffect(()=>{
    const el=viewport.current;
    let w=el.clientWidth;
    const resizer=new ResizeObserver(()=>{if(w!==el.clientWidth && el.clientWidth>0){w=el.clientWidth;fit();}});
    resizer.observe(el);return ()=>resizer.disconnect();
  },[board.positions,board.extra,cards,narrow]);
  useLayoutEffect(()=>{
    if(!drag.current)try { sessionStorage.setItem(key,JSON.stringify(board)); } catch {fail(true);}
  },[board,key]);
  function zoom(factor,x=viewport.current.clientWidth/2,y=viewport.current.clientHeight/2) {
    const z=limit(view.z*factor);
    update({view:{z,x:x-(x-view.x)*z/view.z,y:y-(y-view.y)*z/view.z}});
  }
  useLayoutEffect(()=>{
    const el=viewport.current;
    const wheel=e=>{e.preventDefault();const b=el.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0018),e.clientX-b.left,e.clientY-b.top);};
    el.addEventListener('wheel',wheel,{passive:false});return ()=>el.removeEventListener('wheel',wheel);
  },[view]);
  function start(e,node) {
    if(e.button!==0 || drag.current) return;
    e.preventDefault();e.stopPropagation();viewport.current.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,sx:e.clientX,sy:e.clientY,view,node};
  }
  function move(e) {
    const d=drag.current;if(!d || d.id!==e.pointerId)return;
    const dx=e.clientX-d.sx,dy=e.clientY-d.sy,n=d.node;
    if(n) update({positions:{...board.positions,[n.id]:{x:n.x+dx/d.view.z,y:n.y+dy/d.view.z}}});
    else update({view:{...d.view,x:d.view.x+dx,y:d.view.y+dy}});
  }
  function end(e) { if(drag.current?.id===e.pointerId){drag.current=null;update({});} }
  function add(n) {
    const id='item-'+Date.now(), el=viewport.current;
    const x=(el.clientWidth/2-view.x)/view.z-width/2, y=(el.clientHeight/2-view.y)/view.z-70;
    const item=n?{id,x:n.x,y:Math.max(...nodes.filter(v=>Math.abs(v.x-n.x)<width).map(v=>v.y))+height+gap,title:n.r.title,body:[prompt,n.r.name,n.r.end+' · '+probability(n.r),n.r.p80?'P80 '+n.r.p80:'',T.target+' '+n.r.target].filter(Boolean).join('\n')}:{id,x,y,body:''};
    arrange.current=!!n;
    update({extra:[...board.extra,item]});
  }
  function remove(id){const positions={...board.positions};delete positions[id];update({positions,extra:board.extra.filter(n=>n.id!==id)});}
  const driver=cards[1]?.driver;
  const openTask=n=>edit({source:n});
  return <section className="pd-canvas" aria-label={T.canvasLabel}>
    <div className="pd-tools"><b>{T.canvas}</b><button onClick={()=>add()} data-testid="canvas-note">{T.note}</button><button onClick={toggle}>{T.details}</button>{print('canvas-print')}
      {driver && <button onClick={()=>ask(`Compare scenarios #${driver} 10 days delay vs 5 days recovery`)}>{T.refine}</button>}
      <span className="pd-space"/><button aria-label={T.zoomOut} onClick={()=>zoom(.8)}>−</button><output>{Math.round(view.z*100)}%</output><button aria-label={T.zoomIn} onClick={()=>zoom(1.25)}>+</button><button onClick={()=>fit()} data-testid="canvas-fit">{T.fit}</button>
    </div>
    <div ref={viewport} className="pd-viewport" tabIndex={0} data-testid="canvas-viewport" aria-label={T.guide}
      style={{backgroundPosition:`${view.x}px ${view.y}px`,backgroundSize:`${Math.max(10,24*view.z)}px ${Math.max(10,24*view.z)}px`}}
      onPointerDown={e=>start(e,null)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onKeyDown={e=>{if(e.target!==e.currentTarget)return;const dir={ArrowRight:[-50,0],ArrowLeft:[50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[e.key];if(dir){e.preventDefault();update({view:{...view,x:view.x+dir[0],y:view.y+dir[1]}});}if(e.key==='+'||e.key==='-')zoom(e.key==='+'?1.25:.8);if(e.key==='0')fit();}}>
      <div className="pd-plane" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.z})`}} data-testid="canvas-plane">
        <svg className="pd-links" width="1" height="1">{nodes.slice(1,cards.length).map(n=><path key={n.id} d={narrow?`M${nodes[0].x} ${nodes[0].y+32} h-18 V${n.y+32} H${n.x}`:`M${nodes[0].x+width/2} ${nodes[0].y} v-38 H${n.x+width/2} V${n.y}`} />)}{linked.map(t=>{const a=lookup(t.parent),b=lookup(t.id),x=a.x+width/2,y=a.y+height,u=b.x+width/2,v=b.y;return <path key={t.id} data-parent={a.id} data-child={b.id} d={`M${x} ${y} C${x} ${y+38} ${u} ${v-38} ${u} ${v}`}/>;})}</svg>
        {nodes.map(({r,...n},i)=><article key={n.id} data-testid={'canvas-'+n.id} className={'pd-node '+(editing?.source.id===n.id?'is-source ':'')+(n.parent?'is-linked':r?'is-live':n.title?'is-pin':'is-note')} style={{left:n.x,top:n.y,width,minHeight:r?height:148}} onPointerDown={e=>e.stopPropagation()}>
          <header data-testid={'drag-'+n.id} onPointerDown={e=>start(e,n)}><span>{r||n.parent?String(i+1).padStart(2,'0'):n.title?T.archived:T.label}</span><b>{r?.title || n.title || (n.parent?C.pending:T.note)}</b></header>
          {r&&<button type="button" className="ct-plus" data-testid={'plus-'+n.id} aria-label={C.new+' '+n.label} title={C.new+' '+n.label} onClick={()=>openTask(lookup(n.id))}>+</button>}
          {n.parent?<>
            <div className="ct-parent">{C.source} {lookup(n.parent).label}</div>
            {r&&<><strong>{r.end}</strong><div>{r.day>lookup(n.parent).r.day?'+':''}{r.day-lookup(n.parent).r.day} d {C.parent}</div></>}
            <p className="ct-summary" title={n.body}>{r?.detail||n.body}</p>
            <div className="ct-buttons"><button data-testid={'open-'+n.id} onClick={()=>edit({source:lookup(n.parent),task:lookup(n.id)})}>{r?C.review:C.open}</button>
              {r?.changed&&<><button disabled={!!saved[n.id]} onClick={()=>fork({...r,taskId:n.id,taskLabel:n.label,taskBody:n.body})}>{saved[n.id]||T.save}</button>{print('print-'+n.id,[lookup(n.parent).r,r])}</>}
              {!linked.some(t=>t.parent===n.id)&&<button onClick={()=>persist(tasks.filter(t=>t.id!==n.id))}>{C.remove}</button>}
            </div></>:
          r?<><strong>{r.end}</strong><div>{T.finish} · {r.day-cards[0].day>0?'+':''}{r.day-cards[0].day} d</div><h3>{probability(r)} {r.probability!=null && <small>{T.onTime}</small>}</h3>{r.probability!=null && <progress max={1} value={r.probability}/>}
            <p>{r.p80?'P80 '+r.p80+' · '+(r.driver || T.current):result.version}</p>
            <div className="pd-actions"><button onClick={()=>add({...n,r})}>{T.pin}</button>{i>0 && <button disabled={!!saved[r.title]} onClick={()=>fork(r)}>{saved[r.title] || T.save}</button>}</div></>:
            <>{n.title?<p>{n.body}</p>:<textarea aria-label={T.label} maxLength={800} value={n.body} onChange={e=>update({extra:board.extra.map(a=>a.id===n.id?{...a,body:e.target.value}:a)})}/>}
            <button onClick={()=>remove(n.id)}>{n.title?T.unpin:T.remove}</button></>}
        </article>)}
      </div>
    </div>
    {editing&&<CanvasTask {...editing} start={startDate} close={()=>edit(null)} submit={submit}/>}
    <footer>{failed?T.error:T.local} · {T.guide} <b>{result.version || result.name} · {T.target} {cards[0].target}</b></footer>
  </section>;
}
