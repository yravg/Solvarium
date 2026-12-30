import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from '../i18n/index.js';
import {diagramActions,menuPosition,timeStripActions} from '../analysis/gantt/diagramActions.ts';
import type {ContextMenuAction} from '../analysis/gantt/diagramActions.ts';
import {printHtml,printPage} from '../analysis/forensics/print.ts';

type Target={key:string,host:HTMLElement,x:number,y:number,region:string};
type ModalState={kind:'settings'|'parameters'|'print',key:string,host:HTMLElement}|null;

function region(target:Element){
  if(target.closest('[data-testid^="gantt-panel-title-"]'))return 'title';
  if(target.closest('[data-testid^="gantt-panel-axis-"],[data-testid^="gantt-panel-axis-label-"]'))return 'axis';
  if(target.closest('[data-testid^="gantt-panel-legend-"]'))return 'legend';
  if(target.closest('[data-testid="saved-period-value"]'))return 'period';
  if(target.closest('svg path,svg rect,svg circle'))return 'series';
  return 'chart';
}

function menuKeys(e:React.KeyboardEvent<HTMLDivElement>,onClose:()=>void){
  e.stopPropagation();
  if(e.key==='Tab'){onClose();return}
  if(e.key==='Escape'){e.preventDefault();onClose();return}
  if(!['Home','End','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
  if(!buttons.length)return;
  const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
}

function popupStyle(native:boolean):React.CSSProperties{
  if(!native)return {position:'fixed',inset:'auto',left:0,top:0,zIndex:1000,width:'min(220px,calc(100vw - 8px))',minWidth:168,maxHeight:'calc(100vh - 8px)',overflow:'auto',boxSizing:'border-box'};
  return {position:'fixed',inset:'auto',left:0,top:0,zIndex:1000,minWidth:156,maxWidth:'calc(100vw - 8px)',maxHeight:'calc(100vh - 8px)',overflow:'auto',boxSizing:'border-box',background:'var(--sdpm-menu-bg, #ffffff)',color:'var(--sdpm-menu-ink, #111111)',border:'1px solid var(--sdpm-menu-border, #a0a0a0)',borderRadius:2,boxShadow:'0 3px 10px rgba(0,0,0,0.22)',padding:'3px 0',fontFamily:'Arial, sans-serif',fontSize:12};
}

function itemStyle(native:boolean,bold?:boolean):React.CSSProperties|undefined{
  if(!native)return bold?{fontWeight:700}:undefined;
  return {display:'flex',alignItems:'center',width:'100%',textAlign:'start',padding:'4px 20px 4px 22px',border:'none',background:'transparent',color:'inherit',fontFamily:'Arial, sans-serif',fontSize:12,fontWeight:bold?700:400,lineHeight:1.35,cursor:'pointer',borderRadius:0};
}

function sepStyle(native:boolean):React.CSSProperties{
  return native
    ? {height:1,background:'var(--sdpm-menu-sep, #d8d8d8)',margin:'3px 4px'}
    : {height:1,background:'var(--line)',margin:'4px 6px'};
}

function renderMenuItems(items:ContextMenuAction[],prefix:string,native:boolean,onPick:(a:ContextMenuAction)=>void){
  return items.map(action=><React.Fragment key={action.id}>
    {action.sepBefore?<div role="separator" data-testid={prefix+'sep-'+action.id} style={sepStyle(native)}/>:null}
    <button type="button" role="menuitem" data-testid={prefix+action.id} className={native?undefined:'export-item'}
      disabled={action.disabled} style={itemStyle(native,action.bold)} onClick={()=>onPick(action)}>
      <span className="lb" style={{whiteSpace:'normal',fontWeight:action.bold?700:undefined}}>{tr(action.label)}</span>
    </button>
  </React.Fragment>);
}

function escapeHtml(s:string){
  return s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]||c));
}

function DiagramDialog({modal,pane,native,onClose,onSaveSettings,onSaveParams}:{
  modal:NonNullable<ModalState>,
  pane:any,
  native:boolean,
  onClose:()=>void,
  onSaveSettings:(patch:{title?:string,height?:number,showGraphs?:boolean,showValues?:boolean,showScale?:boolean})=>void,
  onSaveParams:(patch:{period?:string,cumulative?:boolean,histBucket?:string,histMode?:string})=>void
}){
  const [title,setTitle]=useState(String(pane.title||''));
  const [height,setHeight]=useState(String(Math.round(pane.h||100)));
  const [showGraphs,setShowGraphs]=useState(pane.opts?.showGraphs!==false);
  const [showValues,setShowValues]=useState(pane.opts?.showValues!==false);
  const [showScale,setShowScale]=useState(pane.opts?.showScale!==false);
  const [period,setPeriod]=useState(String(pane.desc?.query?.period||pane.histBucket||'week'));
  const [cumulative,setCumulative]=useState(!!pane.desc?.query?.cumulative);
  const [histMode,setHistMode]=useState(String(pane.histMode||'units'));
  const dialogRef=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    dialogRef.current?.querySelector<HTMLElement>('input,select,button')?.focus({preventScroll:true});
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();onClose()}};
    document.addEventListener('keydown',onKey,true);
    return ()=>document.removeEventListener('keydown',onKey,true);
  },[onClose]);

  const applySettings=()=>{
    const n=Number(height);
    onSaveSettings({
      title:title.trim()||pane.title,
      height:Number.isFinite(n)?Math.max(40,Math.min(600,Math.round(n))):pane.h,
      showGraphs,showValues,showScale
    });
  };
  const applyParams=()=>{
    if(pane.desc)onSaveParams({period,cumulative});
    else onSaveParams({histBucket:period,histMode});
  };

  const svgMarkup=()=>{
    const svg=modal.host.querySelector('svg[role="img"]');
    if(!svg)return '';
    const clone=svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    return clone.outerHTML;
  };
  const doPrint=()=>{
    const svg=svgMarkup();
    printHtml(printPage(pane.title,`<h1>${escapeHtml(pane.title)}</h1><div style="border:1px solid #ccc;padding:8px;overflow:auto">${svg}</div>`,pane.title));
  };
  const doDownloadSvg=()=>{
    const svg=svgMarkup();
    if(!svg)return;
    const blob=new Blob([svg],{type:'image/svg+xml'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=String(pane.title||pane.key).replace(/[^\w.-]+/g,'_')+'.svg';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };

  const cardStyle:React.CSSProperties=native
    ? {background:'var(--sdpm-dlg-bg, #f0f0f0)',color:'var(--sdpm-dlg-ink, #111111)',border:'1px solid var(--sdpm-dlg-border, #707070)',borderRadius:2,boxShadow:'0 8px 28px rgba(0,0,0,0.28)',width:'min(440px,calc(100vw - 24px))',maxHeight:'calc(100vh - 24px)',overflow:'auto',padding:14,fontFamily:'Arial, sans-serif',fontSize:12}
    : {background:'var(--panel)',color:'var(--text)',border:'1px solid var(--line-2)',borderRadius:8,boxShadow:'var(--shadow-pop)',width:'min(440px,calc(100vw - 24px))',maxHeight:'calc(100vh - 24px)',overflow:'auto',padding:16,fontSize:12};

  const heading=modal.kind==='settings'?tr('ws.panes.menu_settings'):modal.kind==='parameters'?tr('ws.panes.menu_parameters'):tr('ws.panes.menu_print');

  return createPortal(
    <div data-testid={'diagram-modal-'+modal.kind} data-pane={pane.key} role="dialog" aria-modal="true" aria-label={heading+' — '+pane.title}
      onClick={e=>{if(e.target===e.currentTarget)onClose()}}
      style={{position:'fixed',inset:0,zIndex:1050,background:'rgba(0,0,0,0.28)',display:'flex',alignItems:'center',justifyContent:'center',padding:12}}>
      <div ref={dialogRef} style={cardStyle} onClick={e=>e.stopPropagation()}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:12,borderBottom:'1px solid var(--line)',paddingBottom:8}}>
          <strong style={{fontSize:13}}>{heading}: {pane.title}</strong>
          <button type="button" className="btn sm ghost" data-testid="diagram-modal-close" aria-label={tr('ws.close')} onClick={onClose}>✕</button>
        </div>

        {modal.kind==='settings' && <div style={{display:'grid',gap:10}}>
          <label style={{display:'grid',gap:4}}>
            <span>{tr('gs.f.name')}</span>
            <input data-testid="diagram-settings-name" type="text" value={title} onChange={e=>setTitle(e.target.value)} style={{padding:'5px 8px',border:'1px solid var(--line-2)',borderRadius:4,background:'var(--surface)',color:'var(--text)'}}/>
          </label>
          <label style={{display:'grid',gap:4}}>
            <span>{tr('gs.panelH')} (40–600)</span>
            <input data-testid="diagram-settings-height" type="number" min={40} max={600} step={4} value={height} onChange={e=>setHeight(e.target.value)} style={{padding:'5px 8px',border:'1px solid var(--line-2)',borderRadius:4,background:'var(--surface)',color:'var(--text)',width:110}}/>
          </label>
          <label style={{display:'flex',alignItems:'center',gap:8}}>
            <input data-testid="diagram-settings-graphs" type="checkbox" checked={showGraphs} onChange={e=>setShowGraphs(e.target.checked)}/>
            <span>{tr('ws.panes.diagrams')}</span>
          </label>
          {pane.hasPeriods && <label style={{display:'flex',alignItems:'center',gap:8}}>
            <input data-testid="diagram-settings-values" type="checkbox" checked={showValues} onChange={e=>setShowValues(e.target.checked)}/>
            <span>{tr('gs.tab.labels')}</span>
          </label>}
          <label style={{display:'flex',alignItems:'center',gap:8}}>
            <input data-testid="diagram-settings-scale" type="checkbox" checked={showScale} onChange={e=>setShowScale(e.target.checked)}/>
            <span>{tr('gs.tab.time')}</span>
          </label>
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:8}}>
            <button type="button" className="btn sm" data-testid="diagram-settings-apply" onClick={applySettings}>{tr('ws.apply')}</button>
            <button type="button" className="btn sm primary" data-testid="diagram-settings-ok" onClick={()=>{applySettings();onClose()}}>{tr('ws.ok')}</button>
            <button type="button" className="btn sm ghost" data-testid="diagram-settings-cancel" onClick={onClose}>{tr('ws.cancel')}</button>
          </div>
        </div>}

        {modal.kind==='parameters' && <div style={{display:'grid',gap:10}}>
          <div style={{fontSize:11,color:'var(--muted)'}}>
            {(pane.legend||[]).map((l:any,i:number)=><div key={i} style={{display:'flex',alignItems:'center',gap:6,marginBottom:2}}>
              <span style={{width:10,height:10,background:l.color,border:'1px solid var(--line-2)',display:'inline-block'}}/>
              <span>{l.name}</span>
            </div>)}
          </div>
          <label style={{display:'grid',gap:4}}>
            <span>{tr('gs.histBucket')}</span>
            <select data-testid="diagram-params-period" value={period} onChange={e=>setPeriod(e.target.value)} style={{padding:'5px 8px',border:'1px solid var(--line-2)',borderRadius:4,background:'var(--surface)',color:'var(--text)'}}>
              <option value="day">{tr('gs.hb.day')}</option>
              <option value="week">{tr('gs.hb.week')}</option>
              <option value="month">{tr('gs.hb.month')}</option>
            </select>
          </label>
          {pane.desc ? <label style={{display:'flex',alignItems:'center',gap:8}}>
            <input data-testid="diagram-params-cumulative" type="checkbox" checked={cumulative} onChange={e=>setCumulative(e.target.checked)}/>
            <span>{tr('gs.pn.scurve')}</span>
          </label> : <label style={{display:'grid',gap:4}}>
            <span>{tr('gs.histMode')}</span>
            <select data-testid="diagram-params-mode" value={histMode} onChange={e=>setHistMode(e.target.value)} style={{padding:'5px 8px',border:'1px solid var(--line-2)',borderRadius:4,background:'var(--surface)',color:'var(--text)'}}>
              <option value="units">{tr('gs.hm.units')}</option>
              <option value="hours">{tr('gs.hm.hours')}</option>
            </select>
          </label>}
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:8}}>
            <button type="button" className="btn sm" data-testid="diagram-params-apply" onClick={applyParams}>{tr('ws.apply')}</button>
            <button type="button" className="btn sm primary" data-testid="diagram-params-ok" onClick={()=>{applyParams();onClose()}}>{tr('ws.ok')}</button>
            <button type="button" className="btn sm ghost" data-testid="diagram-params-cancel" onClick={onClose}>{tr('ws.cancel')}</button>
          </div>
        </div>}

        {modal.kind==='print' && <div style={{display:'grid',gap:10}}>
          <div style={{fontSize:11,color:'var(--muted)'}}>{pane.title} · {Math.round(pane.h||0)} px</div>
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:4}}>
            <button type="button" className="btn sm" data-testid="diagram-print-svg" onClick={doDownloadSvg}>{tr('gs.exportSvg')}</button>
            <button type="button" className="btn sm primary" data-testid="diagram-print-run" onClick={doPrint}>{tr('ws.panes.menu_print')}</button>
            <button type="button" className="btn sm ghost" data-testid="diagram-print-cancel" onClick={onClose}>{tr('ws.cancel')}</button>
          </div>
        </div>}
      </div>
    </div>,
    document.body
  );
}

export function useDiagramMenu(list:any[],layout:string,native=false,handlers?:{
  onSettingsSave?:(key:string,patch:any)=>void,
  onParamsSave?:(key:string,patch:any)=>void,
  onRecalculate?:(key:string)=>void,
  onDeleteAll?:()=>void
}){
  const [target,setTarget]=useState<Target|null>(null);
  const [modal,setModal]=useState<ModalState>(null);
  const box=useRef<HTMLDivElement>(null);
  const index=list.findIndex(p=>p.key===target?.key);
  const pane=list[index];
  const modalPane=modal?list.find(p=>p.key===modal.key):null;

  const close=(restore=false)=>{
    const host=target?.host;
    setTarget(null);
    if(restore)host?.focus({preventScroll:true});
  };
  useEffect(()=>{setTarget(null);setModal(null)},[layout]);
  useLayoutEffect(()=>{
    if(!target || !box.current || !pane)return;
    const menu=box.current;
    const pos=menuPosition(target.x,target.y,menu.offsetWidth,menu.offsetHeight,innerWidth,innerHeight);
    menu.style.left=pos.left+'px';
    menu.style.top=pos.top+'px';
    menu.querySelector<HTMLButtonElement>('button:enabled')?.focus({preventScroll:true});
    const outside=(e:Event)=>{if(!menu.contains(e.target as Node))setTarget(null)};
    const dismiss=()=>setTarget(null);
    const anchor=target.host.getBoundingClientRect();
    const moved=()=>{
      const current=target.host.getBoundingClientRect();
      if(current.x!==anchor.x||current.y!==anchor.y)dismiss();
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('scroll',moved,true);
    window.addEventListener('resize',dismiss);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('scroll',moved,true);
      window.removeEventListener('resize',dismiss);
    };
  },[target,index]);

  const bind=(key:string,title:string)=>{
    const open=(e:React.MouseEvent<HTMLElement>|React.KeyboardEvent<HTMLElement>)=>{
      if('defaultPrevented' in e && e.defaultPrevented)return;
      e.stopPropagation();
      e.preventDefault();
      const host=e.currentTarget,r=host.getBoundingClientRect();
      const mouse='clientX' in e && (e.clientX||e.clientY);
      setTarget({host,key,region:region(e.target as Element),x:mouse?e.clientX??0:Math.max(8,r.left+16),y:mouse?e.clientY??0:Math.max(8,r.top+16)});
    };
    return {'data-diagram-pane':key,tabIndex:0,role:'group','aria-label':title,'aria-haspopup':'menu' as const,onContextMenu:open,
      onKeyDown:(e:React.KeyboardEvent<HTMLElement>)=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))open(e)}};
  };

  const modalNode=modal&&modalPane?<DiagramDialog
    modal={modal}
    pane={modalPane}
    native={native}
    onClose={()=>{const h=modal.host;setModal(null);h.focus({preventScroll:true})}}
    onSaveSettings={patch=>handlers?.onSettingsSave?.(modalPane.key,patch)}
    onSaveParams={patch=>handlers?.onParamsSave?.(modalPane.key,patch)}
  />:null;

  if(!target||!pane)return {bind,popup:modalNode};

  const scoped={
    ...pane,
    onSettings:()=>setModal({kind:'settings',key:pane.key,host:target.host}),
    onParameters:()=>setModal({kind:'parameters',key:pane.key,host:target.host}),
    onRecalculate:handlers?.onRecalculate?()=>handlers.onRecalculate!(pane.key):pane.onRecalculate,
    onPrint:()=>setModal({kind:'print',key:pane.key,host:target.host}),
    onDeleteAll:handlers?.onDeleteAll||pane.onDeleteAll
  };
  const actions=diagramActions(scoped,index,list.length);

  const popup=createPortal(<div ref={box} className={native?undefined:'export-menu'} role="menu" aria-label={pane.title} data-testid="diagram-context" data-pane={pane.key} data-region={target.region}
    onKeyDown={e=>menuKeys(e,()=>close(true))} onContextMenu={(e:React.MouseEvent)=>e.preventDefault()} onClick={e=>e.stopPropagation()}
    style={popupStyle(native)}>
    {renderMenuItems(actions,'diagram-',native,action=>{
      if(action.id==='delete'||action.id==='deleteAll'){
        const siblings=Array.from(target.host.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-diagram-pane]')||[]);
        const at=siblings.indexOf(target.host);
        const fallback=target.host.closest('[data-saved-presentation]')?.querySelector<HTMLElement>('[data-testid="gantt-pane-add"]')||document.querySelector<HTMLElement>('[data-testid="gantt-diagrams"]');
        const next=action.id==='delete'?(siblings[at+1]||siblings[at-1]||fallback):fallback;
        close();
        next?.focus({preventScroll:true});
      }else if(action.id==='settings'||action.id==='parameters'||action.id==='print'){
        close();
      }else{
        close(true);
      }
      action.run();
    })}
  </div>,document.body);

  return {bind,popup:<>{popup}{modalNode}</>};
}

export function TimeStripMenu({menu,native,onClose,onSettings,onZoom}:{
  menu:{x:number,y:number},
  native:boolean,
  onClose:()=>void,
  onSettings:()=>void,
  onZoom:(preset:string)=>void
}){
  const box=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el=box.current;
    if(!el)return;
    const pos=menuPosition(menu.x,menu.y,el.offsetWidth,el.offsetHeight,innerWidth,innerHeight);
    el.style.left=pos.left+'px';
    el.style.top=pos.top+'px';
    el.querySelector<HTMLButtonElement>('button:enabled')?.focus({preventScroll:true});
    const outside=(e:Event)=>{if(!el.contains(e.target as Node))onClose()};
    document.addEventListener('pointerdown',outside,true);
    window.addEventListener('resize',onClose);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('resize',onClose);
    };
  },[menu.x,menu.y,onClose]);

  const actions=timeStripActions({onSettings,onZoom});
  return createPortal(
    <div ref={box} className={native?undefined:'export-menu'} role="menu" aria-label={tr('gs.tab.time')} data-testid="gantt-scale-menu"
      onKeyDown={e=>menuKeys(e,()=>{onClose();document.querySelector<HTMLElement>('[data-testid="gantt-scale"]')?.focus({preventScroll:true})})}
      onContextMenu={(e:React.MouseEvent)=>e.preventDefault()} onClick={e=>e.stopPropagation()} style={popupStyle(native)}>
      {renderMenuItems(actions,'gantt-scale-',native,action=>{onClose();action.run()})}
    </div>,
    document.body
  );
}
