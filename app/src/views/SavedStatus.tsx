import React, {useRef, useState} from 'react';
import {tr} from '../i18n/index.js';

type Props={
  filter:string; links:string; selected:number; activity:boolean; attention:string;
  children:React.ReactNode;
};

export function SavedStatus({filter,links,selected,activity,attention,children}:Props) {
  const [expanded,setExpanded]=useState(false);
  const button=useRef<HTMLButtonElement>(null);
  const title=tr('ws.sb.aria');
  const segment:React.CSSProperties={flex:'none',paddingInline:7,boxSizing:'border-box',height:21,lineHeight:'21px',
    boxShadow:'inset 1px 0 #666,inset 2px 0 white',overflow:'hidden',textOverflow:'ellipsis'};
  return <div data-testid="saved-status" onKeyDown={event=>{
    if(expanded && event.key==='Escape' && !event.nativeEvent?.defaultPrevented){
      event.stopPropagation();setExpanded(false);button.current?.focus();
    }
  }} style={{display:'flex',alignItems:'center',height:24,flex:'none',minWidth:0,font:'12px Arial,sans-serif',
    background:'#efefef',color:'#000',whiteSpace:'nowrap',boxShadow:'inset 0 1px white'}}>
    <button ref={button} type="button" title={attention||title} aria-label={attention?title+' — '+attention:title}
      aria-expanded={expanded} data-testid="saved-status-toggle" onClick={()=>setExpanded(!expanded)}
      style={{flex:'0 0 31px',height:'100%',border:0,padding:0,background:'transparent',cursor:'pointer',color:attention?'var(--bad)':'inherit'}}>
      {attention?'!':expanded?'‹':'…'}
    </button>
    <div hidden={!expanded} style={{minWidth:0,flex:1}}>{children}</div>
    {!expanded && <div style={{display:'flex',minWidth:0,alignItems:'center',overflowX:'auto',scrollbarWidth:'none'}}>
      <span data-testid="saved-status-filter" title={filter} style={{...segment,width:405}}>
        <span style={{color:filter?'#f00':'inherit'}}>{tr('ws.sb.filter')} - </span>{filter}
      </span>
      <span data-testid="saved-status-count" style={{...segment,width:175}}>{tr('ws.f09.n_selected',{n:selected})}</span>
      <span data-testid="saved-status-links" title={links} style={{...segment,width:155}}>
        {activity?tr('ws.sb.link_filter',{n:links}).replace(/:\s*/, ' - '):''}
      </span>
      {activity && <span style={{...segment,width:2,padding:0}}/>}
    </div>}
  </div>;
}
