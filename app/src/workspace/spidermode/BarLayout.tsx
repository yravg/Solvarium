import React from 'react';

type Menu={id:string,label:string,items:any[]};
export function viewerMenus(menus:Menu[],t:(key:string)=>string){
  const extra=menus.filter(g=>g.id==='calc'||g.id==='risk');
  return menus.filter(g=>!extra.includes(g)).map(g=>{
    if(g.id==='reports')return {...g,label:t('ws.f22.m_reports')};
    if(g.id==='help')return {...g,label:t('ws.spmode.help_support')};
    if(g.id==='solvarium')return {...g,items:[...g.items,...extra.map(x=>({key:'viewer:'+x.id,label:x.label,sub:x.items}))]};
    return g;
  });
}

export function BarLayout(){
  return <style>{`
    .p6bar.spbar {max-width:100vw;box-sizing:border-box;overflow-x:auto;scrollbar-width:thin;scroll-padding-inline:4px}
    .p6bar.spbar > button.mi {display:inline-flex;flex:none;align-items:center;justify-content:center;gap:4px;line-height:normal;min-height:22px}
    .p6bar.spbar[data-viewer] {height:24px;padding-inline:2px;background:var(--surface);align-items:stretch;scrollbar-width:none}
    .p6bar.spbar[data-viewer] > button.mi:not(.solv) {font:normal 12px/18px "Segoe UI",Arial,sans-serif;color:var(--text);padding:1px 8px;letter-spacing:normal}
    .p6bar.spbar[data-viewer] > button.mi:focus-visible {outline:1px solid var(--accent);outline-offset:-2px}
    .p6bar.spbar[data-viewer] > button.mi.open {background:var(--accent-soft);color:var(--accent-ink)}
  `}</style>;
}
