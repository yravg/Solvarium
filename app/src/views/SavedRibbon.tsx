import React, {useState,useEffect,useRef} from 'react';
import { tr } from '../i18n/index.js';

export function SavedRibbon() {
  const [expanded,setExpanded]=useState(false);
  return <>
    {!expanded && <style>{`
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) > .gtop .gt-island > .rb-row,
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) > .wq-toprow,
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) [data-testid="gantt-foot"],
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) [data-testid="gantt-calc-bar"] {
        display: none !important;
      }
    `}</style>}
    <button type="button" className="btn" data-testid="gantt-saved-ribbon" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {tr('ws.rb.seg_ribbon')} <span aria-hidden="true">{expanded?'▴':'▾'}</span>
    </button>
  </>;
}

interface StackProps {
  scrollRef: {current:HTMLElement | null};
  total:number;
  children?:React.ReactNode;
}
export function SavedPaneStack({scrollRef,total,children}:StackProps) {
  const stack=useRef<HTMLDivElement | null>(null);
  useEffect(()=>{
    const main=scrollRef.current, strip=stack.current;
    if(!main || !strip)return;
    const sync=()=>{ strip.scrollLeft=main.scrollLeft; };
    sync();
    main.addEventListener('scroll',sync,{passive:true});
    return ()=>main.removeEventListener('scroll',sync);
  },[scrollRef]);
  return <div data-testid="saved-pane-stack" ref={stack}
    style={{position:'relative',flex:'none',height:total,maxHeight:typeof CSS!=='undefined' && CSS.supports('max-height','round(down, 68%, 2px)')?'round(down, 68%, 2px)':'68%',overflowX:'hidden',overflowY:'auto'}}>
    {children}
  </div>;
}

let measure:CanvasRenderingContext2D | null | undefined;
export function SavedNumber({text,width,bold}:{text:string,width:number,bold:boolean}){
  if(!text || typeof document==='undefined')return text;
  if(measure===undefined)measure=document.createElement('canvas').getContext('2d');
  if(!measure)return text;
  measure.font=(bold?'bold ':'')+'12px Arial, sans-serif';
  if(measure.measureText(text).width<=width-6)return text;
  return <>
    <svg data-testid="saved-number-overflow" aria-hidden="true" width={6} height={11} style={{position:'absolute',left:0,zIndex:1}}>
      <path d="M5.5 0.5L0.5 5.5L5.5 10.5Z" fill="#ff4500" stroke="#111"/>
    </svg>
    <span style={{display:'flex',justifyContent:'flex-end',overflow:'hidden',width:'calc(100% - 4px)'}}>{text}</span>
  </>;
}
