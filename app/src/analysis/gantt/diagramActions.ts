import {MAX_PANES,paneKey} from './diagrams.js';
import {normalizeSettings,PANELS} from './settings.js';

export type DiagramPaneCallbacks={
  key:string,
  title:string,
  onSettings?:()=>void,
  onParameters?:()=>void,
  onRecalculate?:()=>void,
  onPrint?:()=>void,
  onPlace?:()=>void,
  onClose?:()=>void,
  onDeleteAll?:()=>void
};

export type DiagramOptions = {
  title?:string,
  showGraphs?:boolean,
  showValues?:boolean,
  showScale?:boolean,
  showAvailability?:boolean,
  showOverload?:boolean,
  lineWidth?:number,
  seriesColors?:Record<string,string>,
  period?:string,
  from?:string,
  to?:string,
  decimals?:number,
  cumulative?:boolean,
  histMode?:string,
  resource?:string,
  version?:string
};

export type ContextMenuAction={
  id:string,
  label:string,
  disabled:boolean,
  sepBefore?:boolean,
  bold?:boolean,
  run:()=>void
};

export function diagramActions(pane:DiagramPaneCallbacks):ContextMenuAction[]{
  return [
    {id:'settings',label:'ws.panes.menu_settings',disabled:!pane.onSettings,run:()=>pane.onSettings?.()},
    {id:'parameters',label:'ws.panes.menu_parameters',disabled:!pane.onParameters,run:()=>pane.onParameters?.()},
    {id:'recalculate',label:'ws.panes.menu_recalculate',sepBefore:true,disabled:!pane.onRecalculate,run:()=>pane.onRecalculate?.()},
    {id:'print',label:'ws.panes.menu_print',disabled:!pane.onPrint,run:()=>pane.onPrint?.()},
    {id:'place',label:'ws.panes.menu_place',disabled:!pane.onPlace,run:()=>pane.onPlace?.()},
    {id:'delete',label:'ws.panes.menu_delete',sepBefore:true,disabled:!pane.onClose,run:()=>pane.onClose?.()},
    {id:'deleteAll',label:'ws.panes.menu_delete_all',disabled:!pane.onDeleteAll,run:()=>pane.onDeleteAll?.()}
  ];
}

export type TimeStripApi={
  onSettings?:()=>void,
  onZoom?:(preset:string)=>void
};

export function timeStripActions(api:TimeStripApi):ContextMenuAction[]{
  return [
    {id:'settings',label:'ws.panes.menu_settings',bold:true,disabled:!api.onSettings,run:()=>api.onSettings?.()},
    {id:'whole',label:'gs.z.whole',disabled:!api.onZoom,run:()=>api.onZoom?.('whole')},
    {id:'fromDD',label:'ws.panes.time_from_dd',disabled:!api.onZoom,run:()=>api.onZoom?.('fromDD')},
    {id:'year',label:'gs.z.year',sepBefore:true,disabled:!api.onZoom,run:()=>api.onZoom?.('year')},
    {id:'quarter',label:'gs.z.quarter',disabled:!api.onZoom,run:()=>api.onZoom?.('quarter')},
    {id:'month',label:'gs.z.month',disabled:!api.onZoom,run:()=>api.onZoom?.('month')},
    {id:'week',label:'gs.z.week',disabled:!api.onZoom,run:()=>api.onZoom?.('week')},
    {id:'day',label:'gs.z.day',disabled:!api.onZoom,run:()=>api.onZoom?.('day')},
    {id:'hour',label:'gs.z.hour',disabled:!api.onZoom,run:()=>api.onZoom?.('hour')}
  ];
}

export function menuPosition(x:number,y:number,w:number,h:number,viewportW:number,viewportH:number){
  return {left:Math.max(4,Math.min(x,viewportW-w-4)),top:Math.max(4,Math.min(y,viewportH-h-4))};
}

type Entry=string|{desc:{id:string}};


export function diagramOrder(app:any,view:any,restore=false){
  const ref=app._custom?.proj;
  if(!ref || !view.layoutId?.startsWith('m:') || !Array.isArray(view.panels))return view;
  const key='solv.diagramOrder.v1.'+JSON.stringify([ref.id,ref.cutoffId,ref.code,view.layoutId]);
  try{
    if(!restore){
      sessionStorage.setItem(key,JSON.stringify({
        order:view.panels.map(paneKey),shown:view.diagrams!==false,panelHs:view.panelHs,panelOpts:view.panelOpts
      }));
      return view;
    }
    const saved=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!Array.isArray(saved?.order)||typeof saved.shown!=='boolean')return view;
    const items=new Map<string,Entry>(view.panels.map((p:Entry)=>[paneKey(p),p]));
    for(const id of PANELS)items.set(id,id);
    if(saved.order.filter((id:string)=>PANELS.includes(id)).length>MAX_PANES)return view;
    if(new Set(saved.order).size!==saved.order.length||!saved.order.every((k:string)=>items.has(k)))return view;
    const paneSettings=normalizeSettings({panelHs:saved.panelHs,panelOpts:saved.panelOpts});
    const known=(values:Record<string,unknown>)=>Object.fromEntries(Object.entries(values).filter(([k])=>items.has(k)));
    return {...view,panels:saved.order.map((k:string)=>items.get(k)),diagrams:saved.shown,
      panelHs:{...view.panelHs,...known(paneSettings.panelHs)},panelOpts:{...view.panelOpts,...known(paneSettings.panelOpts)}};
  }catch{return view}
}
