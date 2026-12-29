import {MAX_PANES,paneKey} from './diagrams.js';
import {PANELS} from './settings.js';
type Pane={key:string,title:string,onMove?:(d:number)=>void,onClose?:()=>void,onPlace?:()=>void};
export function diagramActions(pane:Pane,index:number,length:number){
  return [
    {id:'up',label:'ws.f07.pane_up',disabled:index<=0||!pane.onMove,run:()=>pane.onMove?.(-1)},
    {id:'down',label:'ws.f07.pane_down',disabled:index>=length-1||!pane.onMove,run:()=>pane.onMove?.(1)},
    {id:'place',label:'ws.panes.place_one',disabled:!pane.onPlace,run:()=>pane.onPlace?.()},
    {id:'close',label:'ws.f07.pane_close',disabled:!pane.onClose,run:()=>pane.onClose?.()}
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
      sessionStorage.setItem(key,JSON.stringify({order:view.panels.map(paneKey),shown:view.diagrams!==false}));
      return view;
    }
    const saved=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!Array.isArray(saved?.order)||typeof saved.shown!=='boolean')return view;
    const items=new Map<string,Entry>(view.panels.map((p:Entry)=>[paneKey(p),p]));
    for(const id of PANELS)items.set(id,id);
    if(saved.order.filter((id:string)=>PANELS.includes(id)).length>MAX_PANES)return view;
    if(new Set(saved.order).size!==saved.order.length||!saved.order.every((k:string)=>items.has(k)))return view;
    return {...view,panels:saved.order.map((k:string)=>items.get(k)),diagrams:saved.shown};
  }catch{return view}
}
