import { savedHeadingLines } from '../analysis/gantt/spiderView.ts';
import React, {useState,useEffect,useRef} from 'react';
import { tr } from '../i18n/index.js';

export function SavedStartMarker({x,native}:{x:number,native:boolean}){
  return <svg data-testid="saved-start-marker" aria-hidden="true" width="11" height="6" shapeRendering="crispEdges"
    style={{position:'absolute',pointerEvents:'none',left:x-5,top:14,zIndex:4}}>
    <polygon points="5,0 6,0 6,1 7,1 7,2 8,2 8,3 9,3 9,4 10,4 10,5 11,5 11,6 0,6 0,5 1,5 1,4 2,4 2,3 3,3 3,2 4,2 4,1 5,1" fill={native?'black':'var(--gt-link)'}/>
    <path d="M5 1h1v1h1v1h1v1h1v1H2V4h1V3h1V2h1Z" fill={native?'yellow':'var(--warn)'}/>
  </svg>;
}

export function SavedDisclosure({open}:{open:boolean}) {
  const minus='linear-gradient(black,black) 0 3px/8px 1px no-repeat';
  const plus='linear-gradient(black,black) 3px 0/1px 8px no-repeat';
  return <span aria-hidden="true" style={{position:'absolute',top:'calc(50% - 3px)',left:4,width:8,height:8,background:open?minus:minus+','+plus,pointerEvents:'none'}}/>;
}

export function SavedRibbon() {
  const [expanded,setExpanded]=useState(false);
  return <>
    <style>{`
      [data-saved-presentation="sdpm"] select[data-testid="gantt-pane-mode"] {
        font:12px Arial,sans-serif!important;max-width:min(300px,100%)!important;
        min-width:0!important;height:22px;padding:0 3px;appearance:auto;
        color:black;background:white;border:1px solid #777;border-radius:0;
        box-shadow:inset 1px 1px #ddd,1px 1px white;
      }
    `}</style>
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
    style={{position:'relative',flex:'none',boxShadow:'0 -1px #000',height:total,maxHeight:typeof CSS!=='undefined' && CSS.supports('max-height','round(down, 68%, 2px)')?'round(down, 68%, 2px)':'68%',overflowX:'hidden',overflowY:'auto'}}>
    {children}
  </div>;
}

let measure:CanvasRenderingContext2D | null | undefined;

const cellWidths = [new Map<string, number>(), new Map<string, number>()];
export function savedCellSpacing(value:unknown,bold:boolean) {
  if (typeof value!=='string'||value.length<2||value.length>512||/[^ -~]/.test(value)||typeof document==='undefined')return 0;
  if(measure===undefined)measure=document.createElement('canvas').getContext('2d');
  if(!measure)return 0;
  const widths=cellWidths[bold?1:0];
  let total=0;
  for(const ch of value){
    let adjustment=widths.get(ch);
    if(adjustment===undefined){
      measure.font=(bold?'bold ':'')+'12px Arial, sans-serif';
      const width=measure.measureText(ch).width;
      adjustment=Math.round(width)-width;
      widths.set(ch,adjustment);
    }
    total+=adjustment;
  }
  return total/value.length;
}
export function savedPhaseSpacing(label:string) {
  const advance=savedCellSpacing(label,true);
  if(!label || /[^ -~]/.test(label))return advance;
  const capitals=label.match(/[A-Z]/g)?.length??0;
  return advance-0.6*capitals/label.length;
}

export function SavedNumber({text,width,bold,native}:{text:string,width:number,bold:boolean,native:boolean}){
  if(!text || typeof document==='undefined')return text;
  if(measure===undefined)measure=document.createElement('canvas').getContext('2d');
  if(!measure)return text;
  measure.font=(bold?'bold ':'')+'12px Arial, sans-serif';
  if(measure.measureText(text).width+(native?savedCellSpacing(text,bold)*text.length:0)<=width-6)return text;
  return <>
    <svg data-testid="saved-number-overflow" aria-hidden="true" width={6} height={11} style={{position:'absolute',left:0,zIndex:1}}>
      <path d="M5.5 0.5L0.5 5.5L5.5 10.5Z" fill="#ff4500" stroke="#111"/>
    </svg>
    <span style={{display:'flex',justifyContent:'flex-end',overflow:'hidden',width:'calc(100% - 4px)'}}>{text}</span>
  </>;
}

export function SavedChartScroll({scrollRef,label}:{scrollRef:{current:HTMLElement|null};label:string}){
  const track=useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    const main=scrollRef.current, rail=track.current, spacer=rail?.firstElementChild as HTMLElement|null;
    if(!main || !rail || !spacer)return;
    const follow=()=>{if(rail.scrollLeft!==main.scrollLeft)rail.scrollLeft=main.scrollLeft;};
    const move=()=>{if(main.scrollLeft!==rail.scrollLeft)main.scrollLeft=rail.scrollLeft;};
    const resize=()=>{
      spacer.style.width=Math.max(0,rail.clientWidth+main.scrollWidth-main.clientWidth)+'px';
      follow();
    };
    const observer=new ResizeObserver(resize);
    observer.observe(main);
    observer.observe(rail);
    if(main.firstElementChild)observer.observe(main.firstElementChild);
    resize();
    main.addEventListener('scroll',follow);
    rail.addEventListener('scroll',move);
    return ()=>{observer.disconnect();main.removeEventListener('scroll',follow);rail.removeEventListener('scroll',move);};
  },[scrollRef]);
  return <>
    <style>{`
      [data-testid="gantt-scroll"]:has(+ [data-saved-scroll])::-webkit-scrollbar:horizontal{height:0}
      [data-saved-scroll] > div::-webkit-scrollbar:horizontal{height:16px}
      [data-saved-scroll] > div::-webkit-scrollbar-track{background:#eee}
      [data-saved-scroll] > div::-webkit-scrollbar-thumb{background:#aaa;border-radius:0;border:3px solid #eee}
      [data-saved-scroll] > div::-webkit-scrollbar-thumb:hover{background:#777}
      [data-saved-presentation="sdpm"] [data-saved-scroll] {
        background:#efefef!important;border-top-color:white!important;
        & > :is(div,span){box-shadow:inset 1px 0 white,inset -1px 0 #999,inset 0 -1px white}
        & > div::-webkit-scrollbar-track{background:#efefef}
        & > div::-webkit-scrollbar-thumb{
          background:linear-gradient(#888,#888) 17px center / max(18px,6%) 2px no-repeat;
          border:0;min-width:36px;
        }
        & > div::-webkit-scrollbar-thumb:hover{background:#aaa;border:3px solid #eee}
        & > div::-webkit-scrollbar-button:single-button {
          display:block;width:16px;background:#aaa;clip-path:polygon(29% 50%,66% 21%,66% 79%);
        }
        & > div::-webkit-scrollbar-button:single-button:increment{clip-path:polygon(71% 50%,34% 21%,34% 79%)}
        & > div::-webkit-scrollbar-button:single-button:hover{background:#555}
        & > :is(span,div) {
          background:conic-gradient(from 51deg at 0 50%,#aaa 78deg,transparent 0) 6px center/6px 9px no-repeat,
            conic-gradient(from 231deg at 100% 50%,#aaa 78deg,transparent 0) right 6px center/6px 9px no-repeat;
        }
      }
      @media (min-width:980px) {
        body:has([data-saved-presentation="sdpm"]):has([data-testid="saved-status-toggle"][aria-expanded="false"]) .po-pill-wrap {
          bottom:2px;
        }
        body:has([data-saved-presentation="sdpm"]):has([data-testid="saved-status-toggle"][aria-expanded="false"]) .po-pill {
          height:20px;padding-block:0;max-width:165px;
          & > span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        }
        body:has([data-saved-presentation="sdpm"]):has([data-testid="saved-status-toggle"][aria-expanded="false"]) .po-pill-hide {
          width:20px;height:20px;font-size:var(--fs-xs);
        }
      }
    `}</style>
    <div ref={track} aria-label={label} data-testid="saved-chart-scroll" style={{flex:1,minWidth:0,overflowX:'auto',overflowY:'hidden'}}>
      <div style={{height:1}}/>
    </div>
  </>;
}

export function useSavedDividerHeight(enabled:boolean,scroll:{current:HTMLElement|null},body:{current:HTMLElement|null}){
  React.useLayoutEffect(()=>{
    const pane=scroll.current,content=body.current;
    if(!enabled || !pane || !content || typeof ResizeObserver==='undefined')return;
    const measure=()=>content.style.setProperty('--gt-divider-height',Math.max(pane.clientHeight,content.offsetHeight)+'px');
    const observer=new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe(content);
    measure();
    return ()=>{observer.disconnect();content.style.removeProperty('--gt-divider-height')};
  },[enabled,scroll,body]);
}

export function SavedDividerRail({split}:{split?:{l:number;lCols:number}}){
  const aligned=split && split.lCols>split.l;
  return <span data-testid="saved-divider-face" style={{
    position:'absolute',left:aligned?0:-4,width:7,background:'#dadad0',
    boxShadow:'-1px 0 #e3e3e3, inset 1px 0 white, inset -1px 0 #696969, inset -2px 0 #a0a0a0'
  }}/>;
}

export function SavedColumnEnd({width,content}:{width:number;content:number}){
  return content>0 && width-content>7 ? <span aria-hidden="true" data-testid="saved-column-end"
    style={{position:'absolute',insetBlock:0,insetInlineEnd:0,width:1,background:'#000',pointerEvents:'none'}}/> : null;
}

const headerAdvances = new Map<string, number>();
const metrics = new Map<string, TextMetrics>();
export function savedHeaderSpacing(label: string, width: number) {
  if (!label || typeof label !== 'string' || typeof document === 'undefined') return 0;
  if (measure === undefined) measure = document.createElement('canvas').getContext('2d');
  if (!measure) return 0;
  measure.font = '11px Arial, sans-serif';
  let adjustment = 0;
  for (const glyph of label) {
    let delta = headerAdvances.get(glyph);
    if (delta === undefined) {
      const measured = measure.measureText(glyph);
      metrics.set(glyph, measured);
      const width = measured.width;
      delta = Math.round(width) - width;
      headerAdvances.set(glyph, delta);
    }
    adjustment += delta;
  }
  let spacing = adjustment / label.length;
  const available = width - 6;
  for (const word of label.split(/\s+/)) {
    if (!word) continue;
    const advance = measure.measureText(word).width;
    const rounded = advance + Array.from(word).reduce((sum, glyph) => sum + (headerAdvances.get(glyph) ?? 0), 0);
    if (rounded <= available && advance + spacing * word.length > available) {
      spacing = (available - advance) / word.length;
    }
  }
  return spacing;
}

export const savedHeaderFace = {
  background:'#dadad0',
  boxShadow:'var(--sdpm-header-face-shadow, inset 0 1px #a0a0a0, inset 0 2px #696969, inset 0 3px white, inset 0 -1px #a0a0a0, inset 0 -2px white, inset 0 -3px #e3e3e3, inset 1px 0 white)'
};

export function SavedTableEdge(){
  return <div aria-hidden="true" style={{position:'absolute',insetInline:0,bottom:0,height:1,boxShadow:'0 1px #000',zIndex:29,pointerEvents:'none'}}/>;
}

export function SavedHeading({label,width}:{label:string;width:number}) {
  if (!measure || !label || typeof label!=='string' || /[^ -~]/.test(label)) return label;
  if (!Array.from(label).every(g=>metrics.has(g))) return label;
  const caps=/^[A-Z]{2,}(?:\s|$)/.test(label);
  const available=width-(caps?5:6);
  const lines=savedHeadingLines(label,available,s=>{
    const last=metrics.get(s.slice(-1));
    const overhang=last?Math.max(0,last.actualBoundingBoxRight-last.width):0;
    const upper=caps && !/[a-z]/.test(s);
    const advance=Array.from(s).reduce((total,g)=>total+Math.round(metrics.get(g)!.width*(upper && /[A-Z]/.test(g)?10/11:1)),upper?0:overhang);
    return advance+(caps && !upper?1:0);
  });
  if(lines.length===1)return label;
  const spacing=(s:string)=>Math.min(savedHeaderSpacing(s,width),(width-6.25-measure!.measureText(s).width)/Math.max(1,s.length));
  return <span style={{display:'block',maxHeight:42,overflow:'hidden',textOverflow:'clip'}}>
    {lines.map((line,i)=><span data-testid="saved-heading-line" key={i} style={{display:'block',whiteSpace:'nowrap',textOverflow:'clip',letterSpacing:spacing(line.trimEnd())}}>{line}</span>)}
  </span>;
}
