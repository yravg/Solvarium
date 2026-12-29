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
    style={{position:'relative',flex:'none',height:total,maxHeight:'68%',overflowX:'hidden',overflowY:'auto'}}>
    {children}
  </div>;
}
