import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {fmt,tr,useLocale} from '../i18n/index.ts';
import paneLabels from '../i18n/ws/panes.json' with {type:'json'};
import {escapeHtml} from '../util/html.ts';
import {downloadFile} from '../util/download.ts';
import {diagramActions,menuPosition,timeStripActions} from '../analysis/gantt/diagramActions.ts';
import type {ContextMenuAction,DiagramOptions} from '../analysis/gantt/diagramActions.ts';
import {printHtml,printPage} from '../analysis/forensics/print.ts';
import DiagramReportTemplate from './DiagramReportTemplate.tsx';
import type {ReportTemplateControls} from './DiagramReportTemplate.tsx';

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
  if(e.key==='Tab'){e.preventDefault();onClose();return}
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
  return {display:'flex',alignItems:'center',width:'100%',textAlign:'start',padding:'4px 20px 4px 22px',border:'none',color:'inherit',fontFamily:'Arial, sans-serif',fontSize:12,fontWeight:bold?700:400,lineHeight:1.35,borderRadius:0};
}

function sepStyle(native:boolean):React.CSSProperties{
  return native
    ? {height:1,background:'var(--sdpm-menu-sep, #d8d8d8)',margin:'3px 4px'}
    : {height:1,background:'var(--line)',margin:'4px 6px'};
}

function renderMenuItems(items:ContextMenuAction[],prefix:string,native:boolean,onPick:(a:ContextMenuAction)=>void){
  return items.map(action=><React.Fragment key={action.id}>
    {action.sepBefore?<div role="separator" data-testid={prefix+'sep-'+action.id} style={sepStyle(native)}/>:null}
    <button type="button" role="menuitem" tabIndex={-1} data-testid={prefix+action.id} className="export-item"
      disabled={action.disabled} style={itemStyle(native,action.bold)} onClick={()=>onPick(action)}>
      <span className="lb" style={{whiteSpace:'normal',fontWeight:action.bold?700:undefined}}>{tr(action.label)}</span>
    </button>
  </React.Fragment>);
}

const minHeight=20, maxHeight=600;
type PanePatch=DiagramOptions & {height?:number};
type PaneLabels=Record<string,Record<string,string>>;
type Section='settings'|'parameters'|'data';

function DiagramDialog({modal,pane,native,onClose,onSave,reportTemplates}:{
  modal:NonNullable<ModalState>,
  pane:any,
  native:boolean,
  onClose:()=>void,
  onSave:(patch:PanePatch)=>void
  reportTemplates?:ReportTemplateControls
}){
  const locale=useLocale(), tables:PaneLabels=paneLabels;
  const label=(id:string)=>{
    const key='ws.panes.dialog_'+id;
    return tables[locale]?.[key] ?? tables.en[key];
  };
  const [section,setSection]=useState<Section>(modal.kind==='parameters'?'parameters':'settings');
  const [draft,setDraft]=useState<PanePatch>({});
  const [height,setHeight]=useState(String(Math.round(pane.fullHeight??pane.h)));
  const opts:DiagramOptions={...pane.opts,...draft};
  const update=(patch:PanePatch)=>setDraft(prev=>({...prev,...patch}));
  const period=opts.period || pane.desc?.query?.period || 'day';
  const histogramMode=opts.histMode || (pane.histMode==='hours'?'hours':'units');
  const version=opts.version || (pane.versions?.layout?'layout':'current');
  const resources:{id:string;name:string;code?:string}[]=pane.resources || [];
  const resourceName=(r:{id:string;name:string})=>resources.filter(candidate=>candidate.name===r.name).length>1 ? r.name+' ('+r.id+')' : r.name || r.id;
  const width=opts.lineWidth;
  const fields={display:'grid',gap:4};
  const checkField={display:'flex',alignItems:'center',gap:8};
  const fieldStyle={padding:'5px 8px',border:'1px solid var(--line-2)',borderRadius:4,background:'var(--surface)',color:'var(--text)'};
  const sections:Section[]=pane.canSetParams?['settings','parameters','data']:['settings'];
  const sectionName=(item:Section)=>item==='parameters'?tr('ws.panes.menu_parameters'):label(item==='settings'?'diagram':'data');
  const dialogRef=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    (dialogRef.current?.querySelector<HTMLElement>('input,select') || dialogRef.current?.querySelector<HTMLElement>('button'))?.focus({preventScroll:true});
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.stopPropagation();e.preventDefault();onClose();return}
      if(e.key!=='Tab')return;
      const items=Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('input:enabled,select:enabled,button:enabled') || []);
      const at=items.indexOf(document.activeElement as HTMLElement);
      if(at===-1 || (e.shiftKey?at===0:at===items.length-1)){
        e.preventDefault();
        items[e.shiftKey?items.length-1:0]?.focus();
      }
    };
    document.addEventListener('keydown',onKey,true);
    return ()=>document.removeEventListener('keydown',onKey,true);
  },[onClose]);

  const heightValue=Number(height);
  const validHeight=Number.isInteger(heightValue) && heightValue>=minHeight && heightValue<=maxHeight;
  const validRange=!opts.from || !opts.to || opts.from<=opts.to;
  const submit=(close:boolean)=>{
    if(!validHeight || !validRange)return;
    onSave(draft);
    if(close)onClose();
  };
  const setHeightInput=(value:string)=>{
    setHeight(value);
    update({height:Number(value)});
  };

  const svgMarkup=()=>{
    const svg=modal.host.querySelector<SVGSVGElement>('svg[role="img"]');
    if(!svg)return '';
    const clone=svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const original=[svg,...Array.from(svg.querySelectorAll<SVGElement>('*'))];
    [clone,...Array.from(clone.querySelectorAll<SVGElement>('*'))].forEach((el,i)=>{
      const source=original[i], computed=getComputedStyle(source);
      for(const attr of ['stroke','fill']){
        if(source.getAttribute(attr)?.includes('var('))el.setAttribute(attr,computed.getPropertyValue(attr));
      }
      if(source.style.width.includes('var(--saved-month-end')){
        el.setAttribute('width',computed.width);
        el.style.removeProperty('width');
      }
    });
    return clone.outerHTML;
  };
  const doPrint=()=>{
    const svg=svgMarkup();
    const printed=printHtml(printPage(pane.title,`<h1>${escapeHtml(pane.title)}</h1><style>svg[role=img]{width:100%;height:auto;margin:0!important}</style>${svg}`,pane.title));
    if(!printed)doDownloadSvg();
  };
  const doDownloadSvg=()=>{
    const svg=svgMarkup();
    if(!svg)return;
    const name=String(pane.title||pane.key).replace(/[^\w.-]+/g,'_')+'.svg';
    downloadFile(name,svg,'image/svg+xml',{stamp:false});
  };

  const cardStyle:React.CSSProperties=native
    ? {background:'var(--sdpm-dlg-bg, #f0f0f0)',color:'var(--sdpm-dlg-ink, #111111)',border:'1px solid var(--sdpm-dlg-border, #707070)',borderRadius:2,boxShadow:'0 8px 28px rgba(0,0,0,0.28)',width:'min(440px,calc(100vw - 24px))',maxHeight:'calc(100vh - 24px)',overflow:'auto',padding:14,fontFamily:'Arial, sans-serif',fontSize:12}
    : {background:'var(--panel)',color:'var(--text)',border:'1px solid var(--line-2)',borderRadius:8,boxShadow:'var(--shadow-pop)',width:'min(440px,calc(100vw - 24px))',maxHeight:'calc(100vh - 24px)',overflow:'auto',padding:16,fontSize:12};

  const heading=modal.kind==='settings'?tr('ws.panes.menu_settings'):modal.kind==='parameters'?tr('ws.panes.menu_parameters'):tr('ws.panes.menu_print');

  return createPortal(
    <div data-gantt-menu-scope data-testid={'diagram-modal-'+modal.kind} data-pane={pane.key} role="dialog" aria-modal="true" aria-label={heading+' — '+pane.title}
      onClick={e=>{if(e.target===e.currentTarget)onClose()}}
      style={{position:'fixed',inset:0,zIndex:1050,background:'rgba(0,0,0,0.28)',display:'flex',alignItems:'center',justifyContent:'center',padding:12}}>
      <div ref={dialogRef} style={cardStyle} onClick={e=>e.stopPropagation()}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:12,borderBottom:'1px solid var(--line)',paddingBottom:8}}>
          <strong style={{fontSize:13}}>{heading}: {pane.title}</strong>
          <button type="button" className="btn sm ghost" data-testid="diagram-modal-close" aria-label={tr('ws.close')} onClick={onClose}>✕</button>
        </div>

        {modal.kind!=='print' && <>
          {sections.length>1 && <div style={{display:'flex',flexWrap:'wrap',gap:4,marginBottom:12}}>
            {sections.map(item=><button type="button" key={item} className={'btn sm '+(section===item?'primary':'ghost')}
              data-testid={'diagram-section-'+item} aria-pressed={section===item} onClick={()=>setSection(item)}>{sectionName(item)}</button>)}
          </div>}
          {section==='settings' && <div style={{display:'grid',gap:10}}>
            <label style={fields}>
              <span>{tr('gs.f.name')}</span>
              <input data-testid="diagram-settings-name" type="text" value={opts.title??pane.title} onChange={e=>update({title:e.target.value})} maxLength={120} style={fieldStyle}/>
            </label>
            <label style={fields}>
              <span>{tr('gs.panelH')}</span>
              <input data-testid="diagram-settings-height" type="number" min={minHeight} max={maxHeight} step={1}
                aria-invalid={!validHeight} aria-describedby={validHeight?undefined:'diagram-height-error'} value={height}
                onChange={e=>setHeightInput(e.target.value)} style={{...fieldStyle,width:110}}/>
            </label>
            {!validHeight && <small id="diagram-height-error" role="alert">{fmt(label('height_error'),{min:minHeight,max:maxHeight})}</small>}
            {!!pane.legend?.length && <div style={{display:'grid',gap:4}}>
              {pane.legend.map((series:{name:string;color:string},i:number)=><label key={i} style={checkField}>
                <input type="color" data-testid={'diagram-color-'+i} value={/^#[0-9a-f]{6}$/i.test(opts.seriesColors?.[series.name] || series.color) ? opts.seriesColors?.[series.name] || series.color : '#000000'}
                  onChange={e=>update({seriesColors:{...opts.seriesColors,[series.name]:e.target.value}})}/>
                <span>{series.name}</span>
              </label>)}
            </div>}
            {pane.hasLine && <label style={fields}>
              <span>{label('line_width')}</span>
              <select data-testid="diagram-settings-line-width" value={width&&width>=3?width:''} style={fieldStyle}
                onChange={e=>update({lineWidth:Number(e.target.value) || 0})}>
                <option value="">{label('default')}</option>
                {[3,4,5].map(value=><option key={value} value={value}>{value}</option>)}
              </select>
            </label>}
            <label style={checkField}>
              <input data-testid="diagram-settings-graphs" type="checkbox" checked={opts.showGraphs!==false} onChange={e=>update({showGraphs:e.target.checked})}/>
              <span>{label('graphs')}</span>
            </label>
            {pane.hasPeriods && <label style={checkField}>
              <input data-testid="diagram-settings-values" type="checkbox" checked={opts.showValues ?? pane.showValues} onChange={e=>update({showValues:e.target.checked})}/>
              <span>{label('values')}</span>
            </label>}
            <label style={checkField}>
              <input data-testid="diagram-settings-scale" type="checkbox" checked={opts.showScale!==false} onChange={e=>update({showScale:e.target.checked})}/>
              <span>{label('scale')}</span>
            </label>
            {pane.resourcePane && <>
              <label style={checkField}>
                <input data-testid="diagram-settings-availability" type="checkbox" disabled={!pane.canShowAvailability} checked={opts.showAvailability ?? pane.showAvailability} onChange={e=>update({showAvailability:e.target.checked})}/>
                <span>{label('availability')}</span>
              </label>
              <label style={checkField}>
                <input data-testid="diagram-settings-overload" type="checkbox" disabled={!pane.canShowOverload} checked={opts.showOverload ?? pane.showOverload} onChange={e=>update({showOverload:e.target.checked})}/>
                <span>{label('overload')}</span>
              </label>
            </>}
          </div>}
          {section==='parameters' && <div style={{display:'grid',gap:10}}>
            {pane.versions && <label style={fields}>
              <span>{label('version')}</span>
              <select data-testid="diagram-params-version" style={fieldStyle} value={version} onChange={e=>update({version:e.target.value})}>
                {pane.versions.layout && <option value="layout">{label('layout_version')}</option>}
                <option value="current">{label('current')}</option>
                <option value="baseline" disabled={!pane.versions.baseline || (draft.resource!==undefined && draft.resource!==pane.opts?.resource)}>{label('baseline')}</option>
                <option value="compared" disabled={!pane.versions.compared || (draft.resource!==undefined && draft.resource!==pane.opts?.resource)}>{label('compared')}</option>
              </select>
            </label>}
            {pane.resourcePane && <>
              <label style={fields}>
                <span>{label('resource')}</span>
                <select data-testid="diagram-params-resource" style={fieldStyle} value={opts.resource || ''} onChange={e=>update({resource:e.target.value,...(pane.versions?{version:'current'}:{})})}>
                  <option value="">{label('saved_resources')}</option>
                  {resources.map(r=><option key={r.id} value={r.id}>{resourceName(r)}</option>)}
                </select>
              </label>
              <label style={fields}>
                <span>{tr('gs.histMode')}</span>
                <select data-testid="diagram-params-mode" value={histogramMode} style={fieldStyle} onChange={e=>update({histMode:e.target.value})}>
                  <option value="units">{tr('gs.hm.units')}</option>
                  <option value="hours">{tr('gs.hm.hours')}</option>
                </select>
              </label>
            </>}
            {pane.desc && <label style={fields}>
              <span>{tr('gs.histBucket')}</span>
              <select data-testid="diagram-params-period" value={period} style={fieldStyle} onChange={e=>update({period:e.target.value})}>
                <option value="day">{tr('gs.hb.day')}</option>
                <option value="week">{tr('gs.hb.week')}</option>
                <option value="month">{tr('gs.hb.month')}</option>
                <option value="project">{tr('gs.z.whole')}</option>
              </select>
            </label>}
            {pane.desc && (native ? <label style={fields}>
              <span>{label('cumulative')}</span>
              <select data-testid="diagram-params-cumulative" style={fieldStyle} value={opts.cumulative == null ? '' : String(opts.cumulative)}
                onChange={e=>update({cumulative:e.target.value===''?undefined:e.target.value==='true'})}>
                <option value="">{label('use_template')}</option>
                <option value="true">{label('yes')}</option>
                <option value="false">{label('no')}</option>
              </select>
            </label> : <label style={checkField}>
              <input data-testid="diagram-params-cumulative" type="checkbox" checked={opts.cumulative ?? !!pane.desc.query.cumulative} onChange={e=>update({cumulative:e.target.checked})}/>
              <span>{label('cumulative')}</span>
            </label>)}
          </div>}
          {reportTemplates && section!=='settings' && <DiagramReportTemplate label={label} controls={reportTemplates}
            options={{...opts,period,cumulative:opts.cumulative ?? !!pane.desc?.query?.cumulative,
              ...(pane.resourcePane?{histMode:histogramMode}:{}),version}} valid={validRange} onUse={update}/>}
          {section==='data' && <div style={{display:'grid',gap:10}}>
            <label style={fields}><span>{label('from')}</span><input type="date" data-testid="diagram-data-start" style={fieldStyle} value={opts.from || ''} onChange={e=>update({from:e.target.value})}/></label>
            <label style={fields}><span>{label('to')}</span><input type="date" data-testid="diagram-data-finish" style={fieldStyle} value={opts.to || ''} onChange={e=>update({to:e.target.value})}/></label>
            {!validRange && <small role="alert">{label('range_error')}</small>}
            <label style={fields}>
              <span>{label('decimals')}</span>
              <select data-testid="diagram-data-decimals" style={fieldStyle} value={opts.decimals!=null&&opts.decimals>=0?opts.decimals:''} onChange={e=>update({decimals:e.target.value===''?-1:Number(e.target.value)})}>
                <option value="">{label('default')}</option>
                {[0,1,2,3,4,5,6].map(value=><option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </div>}
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:12}}>
            {(['apply','ok','cancel'] as const).map(action=><button type="button" key={action} className={'btn sm '+(action==='ok'?'primary':'ghost')}
              data-testid={'diagram-'+(modal.kind==='settings'?'settings':'params')+'-'+action}
              disabled={action!=='cancel' && (!validHeight || !validRange)}
              onClick={()=>action==='cancel'?onClose():submit(action==='ok')}>{label(action)}</button>)}
          </div>
        </>}

        {modal.kind==='print' && <div style={{display:'grid',gap:10}}>
          <div style={{fontSize:11,color:'var(--muted)'}}>{pane.title} · {Math.round(pane.h||0)} px</div>
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:4}}>
            <button type="button" className="btn sm" data-testid="diagram-print-svg" onClick={doDownloadSvg}>{tr('gs.exportSvg')}</button>
            <button type="button" className="btn sm primary" data-testid="diagram-print-run" onClick={doPrint}>{tr('ws.panes.menu_print')}</button>
            <button type="button" className="btn sm ghost" data-testid="diagram-print-cancel" onClick={onClose}>{label('cancel')}</button>
          </div>
        </div>}
      </div>
    </div>,
    document.body
  );
}

export function useDiagramMenu(list:any[],scope:string,native:boolean,handlers:{
  save:(key:string,patch:PanePatch)=>void,
  reportTemplates?:(source:string)=>ReportTemplateControls,
  recalculate:()=>void,
  deleteAll:()=>void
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
  const closeModal=useCallback(()=>{
    setModal(null);
    modal?.host.focus({preventScroll:true});
  },[modal]);
  useLayoutEffect(()=>{setTarget(null);setModal(null)},[scope]);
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
      onDoubleClick:(e:React.MouseEvent<HTMLElement>)=>{
        const node=e.target as Element;
        if(!native || node.closest('button') || region(node)!=='title' || !list.some(item=>item.key===key && item.canSetParams))return;
        e.stopPropagation();
        setTarget(null);
        setModal({kind:'parameters',key,host:e.currentTarget});
      },
      onKeyDown:(e:React.KeyboardEvent<HTMLElement>)=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))open(e)}};
  };

  const modalNode=modal&&modalPane?<DiagramDialog
    modal={modal}
    pane={modalPane}
    native={native}
    onClose={closeModal}
    onSave={patch=>handlers.save(modalPane.key,patch)}
    reportTemplates={native && modal.kind!=='print' && modalPane.desc ? handlers.reportTemplates?.(modalPane.desc.query.source) : undefined}
  />:null;

  if(!target||!pane)return {bind,popup:modalNode};

  const scoped={
    ...pane,
    onSettings:()=>setModal({kind:'settings',key:pane.key,host:target.host}),
    onParameters:pane.canSetParams?()=>setModal({kind:'parameters',key:pane.key,host:target.host}):undefined,
    onRecalculate:handlers.recalculate,
    onPrint:()=>setModal({kind:'print',key:pane.key,host:target.host}),
    onDeleteAll:handlers.deleteAll
  };
  const actions=diagramActions(scoped);

  const popup=createPortal(<div ref={box} data-gantt-menu-scope className={native?undefined:'export-menu'} role="menu" aria-label={pane.title} data-testid="diagram-context" data-pane={pane.key} data-region={target.region}
    onKeyDown={e=>menuKeys(e,()=>close(true))} onContextMenu={(e:React.MouseEvent)=>e.preventDefault()} onClick={e=>e.stopPropagation()}
    style={popupStyle(native)}>
    {renderMenuItems(actions,'diagram-',native,action=>{
      if(action.id==='delete'||action.id==='deleteAll'){
        const siblings=Array.from(target.host.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-diagram-pane]')||[]);
        const at=siblings.indexOf(target.host);
        const fallback=document.querySelector<HTMLElement>('[data-testid="gantt-diagrams"], [data-testid="gantt-scale"]');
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
    <div ref={box} data-gantt-menu-scope className={native?undefined:'export-menu'} role="menu" aria-label={tr('gs.tab.time')} data-testid="gantt-scale-menu"
      onKeyDown={e=>menuKeys(e,()=>{onClose();document.querySelector<HTMLElement>('[data-testid="gantt-scale"]')?.focus({preventScroll:true})})}
      onContextMenu={(e:React.MouseEvent)=>e.preventDefault()} onClick={e=>e.stopPropagation()} style={popupStyle(native)}>
      {renderMenuItems(actions,'gantt-scale-',native,action=>{
        onClose();
        document.querySelector<HTMLElement>('[data-testid="gantt-scale"]')?.focus({preventScroll:true});
        action.run();
      })}
    </div>,
    document.body
  );
}
