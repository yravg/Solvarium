import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {tr} from '../i18n/index.js';
import {diagramActions,menuPosition} from '../analysis/gantt/diagramActions.ts';

type Target={key:string,host:HTMLElement,x:number,y:number,region:string};
function region(target:Element){
  if(target.closest('[data-testid^="gantt-panel-title-"]'))return 'title';
  if(target.closest('[data-testid^="gantt-panel-axis-"],[data-testid^="gantt-panel-axis-label-"]'))return 'axis';
  if(target.closest('[data-testid^="gantt-panel-legend-"]'))return 'legend';
  if(target.closest('[data-testid="saved-period-value"]'))return 'period';
  if(target.closest('svg path,svg rect,svg circle'))return 'series';
  return 'chart';
}

export function useDiagramMenu(list:any[],layout:string){
  const [target,setTarget]=useState<Target|null>(null);
  const box=useRef<HTMLDivElement>(null);
  const index=list.findIndex(p=>p.key===target?.key);
  const pane=list[index];
  const close=(restore=false)=>{
    setTarget(null);
    if(restore)target?.host.focus({preventScroll:true});
  };
  useEffect(()=>{setTarget(null)},[layout]);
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
  if(!target||!pane)return {bind,popup:null};
  const keys=(e:React.KeyboardEvent<HTMLDivElement>)=>{
    e.stopPropagation();
    if(e.key==='Tab'){close(true);return}
    if(e.key==='Escape'){e.preventDefault();close(true);return}
    if(!['Home','End','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
    const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
  };
  const popup=createPortal(<div ref={box} className="export-menu" role="menu" aria-label={pane.title} data-testid="diagram-context" data-pane={pane.key} data-region={target.region}
    onKeyDown={keys} onContextMenu={(e:React.MouseEvent)=>e.preventDefault()} onClick={e=>e.stopPropagation()}
    style={{position:'fixed',inset:'auto',left:0,top:0,zIndex:1000,width:'min(286px,calc(100vw - 8px))',minWidth:0,maxHeight:'calc(100vh - 8px)',overflow:'auto',boxSizing:'border-box'}}>
    <div className="menu-hd" style={{whiteSpace:'normal',overflowWrap:'anywhere'}}>{pane.title}</div>
    {diagramActions(pane,index,list.length).map(action=><button key={action.id} type="button" role="menuitem" data-testid={'diagram-'+action.id}
      className="export-item" disabled={action.disabled} onClick={()=>{if(action.id==='close'){
        const siblings=Array.from(target.host.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-diagram-pane]')||[]);
        const at=siblings.indexOf(target.host);
        const next=siblings[at+1]||siblings[at-1]||target.host.closest('[data-saved-presentation]')?.querySelector<HTMLElement>('[data-testid="gantt-pane-add"]')||document.querySelector<HTMLElement>('[data-testid="gantt-diagrams"]');
        close();
        next?.focus({preventScroll:true});
      }else close(true);
      action.run()}}>
      <span className="lb" style={{whiteSpace:'normal'}}>{tr(action.label)}</span>
    </button>)}
  </div>,document.body);
  return {bind,popup};
}
