import { tr, useLocale } from '../../i18n/index.js';
import { Select } from '../../design/ui';
import {printSources} from '../../analysis/printLab/printSources.js';
import {paletteChoices,scheduleSkin} from '../../analysis/printLab/skin.js';
import {getPanels} from '../../workspace/logic/panels.js';
import React,{useState,useMemo,useRef,useLayoutEffect,useEffect} from 'react';
import {createPortal} from 'react-dom';
import {groups,library,defaults,formats,studioContext,dimensions,renderStudio,pageRange,standard} from '../../analysis/printLab/studio.js';
import './printStudio.css';

const L={print:'Print / Save PDF',close:'Close',paper:'Page setup',data:'Columns',content:'Schedule',format:'Title block',save:'Save preset',reset:'Reset',load:'Saved presets',remove:'Delete',fit:'Fit page',prev:'Previous sheet',next:'Next sheet',scope:'Print scope',all:'All fields',clear:'Clear',select:'Template',name:'Preset name',range:'Sheets',add:'Add to pack',pack:'Report pack',done:'Done',loading:'Preparing sheets…',error:'Unable to read the schedule.',logo:'Company logo · PNG / JPEG',noLogo:'Remove logo',template:'Templates',saved:'Saved on this device',search:'Search fields',prevField:'Move up',nextField:'Move down',width:'Width in mm',go:'Preview',setup:'Settings',file:'Profile',standard:'Standard',filter:'Activity filter',selection:'Selected columns',resetWidth:'Reset widths',details:'Report contents',noResults:'No templates found',noData:'No baseline dates available',zoom:'Zoom',scenario:'Scenario',allDeep:'All deep analyses',allGeneral:'All general reports'};
const storage='solv.printStudio.presets.v1';
const profiles=()=>{try{const v=JSON.parse(localStorage.getItem(storage));return Array.isArray(v)?v:[];}catch{return [];}};
const tabs=[L.template,L.paper,L.content,L.data,L.format];
const presets={Standard:standard,Progress:['id','name','status','pct','actualStart','actualFinish','remain','baseStart','baseFinish','finishVar'],Logic:['id','name','preds','succs','constraint','constraintDate','calendar','tf'],Resources:['id','name','resources','units','qty','unit','cost','actualCost'],Dates:['id','name','es','ef','ls','lf','tf','ff']};
function Appearance({o,change,inherit}){
  const selected=scheduleSkin(o.theme,o.skin);
  return <div className="ps-appearance">
    <h3>{tr('ws.studio.gantt')}</h3>
    <div className="ps-skins">{['classic','modern'].map(k=><button key={k} aria-pressed={o.skin===k} data-testid={'studio-skin-'+k} onClick={()=>change({skin:k})}>{k==='classic'?tr('ws.studio.classic'):tr('ws.studio.modern')}</button>)}</div>
    <div className="ps-palettes">{paletteChoices.map(([key,label])=>{
      const p=scheduleSkin(key,o.skin);
      return <button key={key} data-testid={'studio-theme-'+key} title={label} aria-label={label} aria-pressed={key===selected.id} onClick={()=>change({theme:key})}>
        <svg width="100%" height="32" viewBox="0 0 64 36" preserveAspectRatio="none" aria-hidden="true">
          <rect width="64" height="36" fill={p.paper}/><rect width="64" height="8" fill={p.header}/><rect y="8" width="64" height="6" fill={p.band}/>
          <path d="M24 0V36M0 24H64" stroke={p.grid}/><path d="M3 19H18M3 30H14" stroke={p.ink} strokeWidth="2"/>
          <rect x="28" y="17" width="18" height="4" rx={p.radius} fill={p.normal}/><rect x="42" y="28" width="17" height="4" rx={p.radius} fill={p.critical}/>
        </svg>
      </button>;
    })}</div>
    <div className="ps-current"><span>{paletteChoices.find(([id])=>id===selected.id)[1]}</span><button onClick={()=>change(inherit)} data-testid="studio-match-view">{tr('ws.studio.match')}</button></div>
  </div>;
}
function Settings({o,change,ctx,tab,pick,inherit}){
  const pageModes={all:'Every sheet',first:'First only',last:'Last only',none:tr('ws.studio.none')};
  const [search,find]=useState(''),[fields,seek]=useState(''),[fileError,setError]=useState('');
  const input=(label,key,type='text',attrs={})=><label key={key}>{label}<input type={type} data-testid={'studio-'+key} value={o[key]} onBlur={e=>{if(type==='number'&&(e.target.value===''||+e.target.value<attrs.min))change({[key]:attrs.min});}} onChange={e=>change({[key]:type==='number'?(e.target.value===''?'':Math.min(attrs.max,Number(e.target.value))):e.target.value})} {...attrs}/></label>;
  const select=(label,key,choices)=><label key={key}>{label}<Select aria-label={label} data-testid={'studio-'+key} value={o[key]} onChange={e=>change({[key]:e.target.value})}>{Object.entries(choices).map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select></label>;
  const toggle=(label,key)=><label key={key} className="ps-toggle"><input type="checkbox" data-testid={'studio-'+key} checked={o[key]} onChange={()=>change({[key]:!o[key]})}/>{label}</label>;
  const buttons=(map,fn)=><div className="ps-wrap">{Object.entries(map).map(([label,value])=><button key={label} onClick={()=>fn(value)}>{label}</button>)}</div>;
  const available=ctx.columns,selected=o.columns.map(k=>available.find(c=>c.key===k)).filter(Boolean);
  const move=(i,k)=>{const cols=selected.map(c=>c.key);[cols[i],cols[k]]=[cols[k],cols[i]];change({columns:cols});};
  const addLogo=e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!['image/png','image/jpeg'].includes(file.type)||file.size>350000)return setError('Use a PNG or JPEG up to 350 KB.');
    const reader=new FileReader();reader.onload=()=>{setError('');change({logo:reader.result});};reader.readAsDataURL(file);
  };
  const matches=t=>(t.title+' '+(t.description||'')+' '+t.group).toLowerCase().includes(search.trim().toLowerCase());
  if(tab===L.template)return <>
    {library.find(t=>t.id===o.ids[0])?.mode&&<Appearance {...{o,change,inherit}}/>}
    {ctx.cards?.length>0&&select(L.scenario,'scenario',Object.fromEntries(ctx.cards.map((c,i)=>[i,c.title])))}
    <input type="search" placeholder={tr('ws.studio.find')} aria-label={tr('ws.studio.find')} value={search} onChange={e=>find(e.target.value)}/>
    <div className="ps-wrap"><button onClick={()=>pick(groups[1][1].map(t=>t.id))}>{L.allDeep}</button><button onClick={()=>pick(groups[2][1].map(t=>t.id))}>{L.allGeneral}</button></div>
    <h3>{tr('ws.studio.packs')}<span>{groups.slice(3).reduce((n,g)=>n+g[1].length,0)}</span></h3>
    <div className="ps-books">{groups.slice(3).map(([title,items])=>{
      const key=items[0].id.split('-')[0];
      return <button key={key} data-testid={'studio-pack-'+key} aria-pressed={o.ids.length===items.length&&items.every(t=>o.ids.includes(t.id))} onClick={()=>pick(items.map(t=>t.id))}><span>{title.replace(' style','')}</span><b>{items.length}</b></button>;
    })}<button data-testid="studio-specialists" onClick={()=>pick(groups.slice(3).flatMap(g=>g[1].map(t=>t.id)))}>{tr('ws.studio.reports')}</button></div>
    {groups.map(([title,items])=>{
      const list=items.filter(t=>matches({...t,group:title}));
      return list.length?<div key={title}><h3>{title}<span>{list.length}</span></h3>{list.map(t=><div key={t.id} className="ps-choice" data-on={o.ids.includes(t.id)}>
        <button data-testid={'template-'+t.id} title={t.description||t.title} onClick={()=>pick([t.id])}>{t.title}</button>
        {t.build&&<input type="checkbox" title={L.add} aria-label={L.add+' · '+t.title} checked={o.ids.includes(t.id)} onChange={()=>{const ids=o.ids.filter(k=>library.find(v=>v.id===k)?.build);if(!ids.includes(t.id))pick([...ids,t.id]);else if(ids.length>1)pick(ids.filter(k=>k!==t.id));}}/>}
      </div>)}</div>:null;
    })}
    {!library.some(matches)&&<p>{L.noResults}</p>}
  </>;
  if(tab===L.paper)return <>
    {library.find(t=>t.id===o.ids[0])?.mode&&<Appearance {...{o,change,inherit}}/>}
    <div className="ps-grid">{select('Paper','paper',Object.fromEntries(Object.keys(formats).map(k=>[k,k])))}{select('Orientation','orientation',{landscape:tr('ws.studio.landscape'),portrait:tr('ws.studio.portrait')})}</div>
    <h3>{tr('ws.studio.margins')}</h3><div className="ps-grid">{['top','right','bottom','left'].map(k=>input(k[0].toUpperCase()+k.slice(1),k,'number',{min:0,max:50}))}</div>
    {input('Text size · pt','font','number',{min:7,max:12})}
    {library.find(t=>t.id===o.ids[0])?.mode&&<>{select('Schedule scaling','scaling',{percent:tr('ws.studio.adjust'),fit:tr('ws.studio.fit')})}
    {o.scaling==='fit'?input('Maximum sheets down per column set','tall','number',{min:1,max:1000}):input('Scale · %','percent','number',{min:50,max:150})}</>}{toggle('Print grid lines','grid')}
    <p>{tr('ws.studio.advice')}</p>
  </>;
  if(tab===L.format)return <>
    {input('Report title override','title','text',{maxLength:90})}{input('Header','header','text',{maxLength:160})}{select('Show header','headerOn',pageModes)}
    {input('Footer','footer','text',{maxLength:160})}{select('Show footer','footerOn',pageModes)}
    <p>{'{project} · {version} · {start} · {datadate} · {date} · {page} · {pages}'}</p>
    {input('Revision','revision','text',{maxLength:18})}{input('Checked by','checked','text',{maxLength:40})}{input('Approved by','approved','text',{maxLength:40})}
    <label>{L.logo}<input type="file" accept="image/png,image/jpeg" onChange={addLogo}/></label>{fileError&&<p role="alert">{fileError}</p>}{o.logo&&<button onClick={()=>change({logo:''})}>{L.noLogo}</button>}
  </>;
  if(tab===L.content)return <>
    {select(L.filter,'filter',{all:tr('ws.studio.all'),...(ctx.visible?{visible:`Current view (${ctx.visible.length})`}:{}),...(ctx.selected?.length?{selected:`Selection (${ctx.selected.length})`}:{}),critical:tr('ws.studio.critical'),open:tr('ws.studio.unfinished'),milestones:tr('ws.studio.milestones'),lookahead:tr('ws.studio.lookahead'),window:tr('ws.studio.intersect')})}
    {input('ID, activity or WBS contains','query')}
    <div className="ps-grid">{select('Group by','group',{none:tr('ws.studio.none'),wbs:'WBS',calendar:tr('ws.studio.calendar'),status:tr('ws.studio.status')})}{select('Sort by','sort',{source:tr('ws.studio.source'),id:'ID',name:tr('ws.studio.activity'),start:tr('ws.studio.start'),finish:tr('ws.studio.finish'),tf:tr('ws.studio.float')})}</div>
    {o.group!=='none'&&toggle('New page per group','breakGroup')}
    {o.ids[0]!=='register'&&o.ids[0]!=='logic'&&<><h3>{tr('ws.studio.timescale')}</h3><div className="ps-grid">{input(tr('ws.studio.start'),'from','date')}{input(tr('ws.studio.finish'),'to','date')}</div>
      <div className="ps-grid">{select('Interval','scale',{auto:tr('ws.studio.auto'),day:tr('ws.studio.day'),week:tr('ws.studio.week'),month:tr('ws.studio.month'),quarter:tr('ws.studio.quarter')})}{input('Sheets wide','wide','number',{min:1,max:12})}</div>
      <h3>{tr('ws.studio.layers')}</h3>{[['Critical activities','critical'],['Progress','progress'],['Data date','dataLine'],['Relationships','links'],['Bar labels','labels']].map(([label,key])=>toggle(label,key))}
      {ctx.rows.some(r=>r.baseFinish)?toggle(ctx.reference?tr('ws.studio.compare',{name:ctx.reference}):tr('ws.studio.baseline'),'baseline'):<p>{L.noData}</p>}
    </>}
  </>;
  const matching=available.filter(c=>!o.columns.includes(c.key)&&(c.group+' '+c.label).toLowerCase().includes(fields.toLowerCase()));
  return <>{buttons({...presets,[L.all]:available.map(c=>c.key),[L.clear]:[]},keys=>change({columns:keys.filter(k=>available.some(c=>c.key===k))}))}
    <h3>{L.selection}<span>{selected.length+' / '+available.length}</span></h3>
    {selected.map((c,i)=><div key={c.key} className="ps-column"><span title={c.label}>{c.label}</span><input type="number" title={L.width} aria-label={L.width+' '+c.label} min="9" max="150" value={o.widths[c.key]??c.width} onBlur={e=>{if(+e.target.value<9)change({widths:{...o.widths,[c.key]:9}});}} onChange={e=>change({widths:{...o.widths,[c.key]:e.target.value===''?'':Math.min(150,+e.target.value)}})}/><button aria-label={L.prevField+' '+c.label} disabled={!i} onClick={()=>move(i,i-1)}>↑</button><button aria-label={L.nextField+' '+c.label} disabled={i===selected.length-1} onClick={()=>move(i,i+1)}>↓</button><button aria-label={tr('ws.studio.remove',{name:c.label})} onClick={()=>change({columns:o.columns.filter(k=>k!==c.key)})}>×</button></div>)}
    <button onClick={()=>change({widths:{}})}>{L.resetWidth}</button><input type="search" aria-label={L.search} placeholder={L.search} value={fields} onChange={e=>seek(e.target.value)}/>
    {fields&&!matching.length&&<p role="status">{tr('ws.studio.empty')}</p>}
    {matching.map(c=><button className="ps-add" key={c.key} onClick={()=>change({columns:[...o.columns,c.key]})}>{'+ '+c.label}<small>{c.group}</small></button>)}
  </>;
}
function Studio({source,close,initial}){
  const dialog=useRef(null),frame=useRef(null);
  const inherit=useMemo(()=>{
    const hdr=getPanels().get('header');
    const style=scheduleSkin(source.theme||hdr.ganttTheme,source.skin||hdr.p6Skin);
    return {theme:style.id,skin:style.skin};
  },[source]);
  const defaultSetup=()=>({...defaults,...source.setup,...inherit,filter:source.visible?'visible':'all',ids:[initial==='general'?groups[2][1][0].id:'combined'],scenario:source.cards?.length>1?1:0});
  const [o,set]=useState(defaultSetup),[tab,show]=useState(L.template),[pages,assign]=useState([]),[error,fail]=useState(''),[index,go]=useState(0),[zoom,magnify]=useState(0),[range,limit]=useState(''),[busy,wait]=useState(true);
  const [saved,store]=useState(profiles),[preset,name]=useState(''),[message,notify]=useState(''),[compact,fold]=useState(false);
  const ctx=useMemo(()=>{try{return studioContext(source,+o.scenario);}catch(e){return {error:e.message};}},[source,o.scenario]);
  const current=library.find(t=>t.id===o.ids[0]),schedule=!!current?.mode;
  const change=patch=>{set(prev=>({...prev,...patch}));wait(true);notify('');limit('');};
  const pick=ids=>{const t=library.find(r=>r.id===ids[0]);change(t.mode?{ids,columns:t.columns,filter:['critical','milestones','lookahead'].includes(t.id)?t.id:source.visible?'visible':'all',labels:t.mode==='chart',baseline:true}:{ids});};
  const rangeList=useMemo(()=>pageRange(range,pages.length),[range,pages]);
  const save=remove=>{
    const key=preset.trim();if(!key)return notify('Enter a preset name.');
    const next=saved.filter(v=>v.name!==key);
    if(!remove)next.push({name:key,settings:{...o,scenario:0}});
    try{localStorage.setItem(storage,JSON.stringify(next));store(next);notify(remove?'Preset deleted.':L.saved);if(remove)name('');}catch{notify('Preset could not be stored. Check available browser storage.');}
  };
  useLayoutEffect(()=>{const el=dialog.current;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    let cancelled=false;
    const timer=setTimeout(async()=>{
      try{
        if(ctx.error)throw Error(ctx.error);
        if(['top','right','bottom','left','font','percent','wide','tall'].some(k=>o[k]==='')||o.font<7||o.percent<50||o.wide<1||o.tall<1)throw Error('Enter a value within the print setting limits.');
        if(o.ids.some(id=>id.startsWith('trend-'))&&source.loadHistory&&!ctx.revisions){
          const history=await source.loadHistory();
          if(cancelled)return;
          Object.assign(ctx,history);
        }
        if(o.ids.some(id=>id.startsWith('risk-'))&&source.riskFor&&!ctx.risk&&(!ctx.cards?.length||ctx.project===ctx.cards[0]?.project))ctx.risk=source.riskFor();
        const result=renderStudio(frame.current.contentDocument,ctx,o);assign(result);go(0);fail('');
      }catch(e){if(!cancelled){assign([]);fail(e.message||L.error);}}finally{if(!cancelled)wait(false);}
    },110);return ()=>{cancelled=true;clearTimeout(timer);};
  },[ctx,o]);
  useLayoutEffect(()=>{
    if(!pages.length)return;
    const el=frame.current,doc=el.contentDocument,{w,h}=dimensions(o);
    const included=new Set(rangeList);
    for(const [i,p] of pages.entries()){
      p.el.classList.toggle('active',i===index);p.el.classList.toggle('excluded',!included.has(i+1));p.el.classList.toggle('last',rangeList.at(-1)===i+1);
    }
    const resize=()=>doc.documentElement.style.setProperty('--fit',String(zoom||Math.max(.05,Math.min((el.clientWidth-30)/w,(el.clientHeight-30)/h)*25.4/96)));
    resize();el.contentWindow.scrollTo(0,0);const observer=new ResizeObserver(resize);observer.observe(el);return ()=>observer.disconnect();
  },[pages,index,zoom,rangeList]);
  const load=e=>{const p=saved.find(s=>s.name===e.target.value);name(e.target.value);if(p){change({...defaults,...inherit,...p.settings,scenario:o.scenario});show(L.template);}};
  return createPortal(<dialog ref={dialog} className="ps-dialog" data-testid="print-studio" aria-label={tr('ws.studio.title')} onCancel={close} onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key==='p'){e.preventDefault();dialog.current.querySelector('[data-testid=studio-print]').click();}}}>
    <header><div><b>{tr('ws.studio.title')}</b><small>{ctx.name}</small></div><button className="ps-fold" onClick={()=>fold(!compact)}>{compact?L.setup:L.go}</button>
      <button className="ps-primary" data-testid="studio-print" disabled={busy||!rangeList.length||!!error} onClick={()=>frame.current.contentWindow.print()}>{L.print+' · '+rangeList.length}</button><button onClick={close} data-testid="studio-close">{L.close}</button></header>
    <div className={'ps-body'+(compact?' ps-compact':'')}>
      <aside><div className="ps-presets"><Select aria-label={L.load} value={saved.some(v=>v.name===preset)?preset:''} onChange={load}><option value="">{L.load}</option>{saved.map(v=><option key={v.name}>{v.name}</option>)}</Select><button onClick={()=>{set(defaultSetup());name('');limit('');show(L.template);notify('');wait(true);}}>{L.reset}</button></div>
        <nav>{tabs.map(t=><button key={t} aria-pressed={tab===t} disabled={(!schedule&&[L.data,L.content].includes(t))||(current?.mode==='chart'&&t===L.data)} onClick={()=>show(t)}>{t}</button>)}</nav>
        <div className="ps-settings" key={tab}>{!ctx.error&&<Settings {...{ctx,o,tab,change,pick,inherit}}/>}</div>
        <div className="ps-save"><input placeholder={L.name} aria-label={L.name} value={preset} maxLength={50} onChange={e=>name(e.target.value)}/><button onClick={()=>save(false)}>{L.save}</button>{saved.some(v=>v.name===preset)&&<button onClick={()=>save(true)}>{L.remove}</button>}{message&&<small role="status">{message}</small>}</div>
      </aside>
      <section className="ps-preview"><div className="ps-meta"><div><b>{o.ids.length>1?L.pack+' · '+o.ids.length:current?.title}</b><small>{o.ids.length>1?pages[index]?.report.title:current?.description||[ctx.version,ctx.dataDate].filter(Boolean).join(' · ')}</small></div><span>{o.paper+' · '+o.orientation}</span></div>
        <div className="ps-stage"><iframe ref={frame} title={L.go} data-testid="studio-frame" style={{visibility:error?'hidden':'visible'}}/>{(error||busy)&&<div className="ps-warning" role={busy?'status':'alert'}>{busy?L.loading:error}</div>}</div>
        <footer><button aria-label={L.prev} disabled={!index} onClick={()=>go(index-1)}>‹</button><Select data-testid="studio-sheet" aria-label={L.range} value={index} onChange={e=>go(+e.target.value)}>{pages.map((p,i)=><option value={i} key={i}>{`${i+1} / ${pages.length} · ${p.label}`}</option>)}</Select><button aria-label={L.next} disabled={index>=pages.length-1} onClick={()=>go(index+1)}>›</button>
          <Select aria-label={L.zoom} value={zoom} onChange={e=>magnify(+e.target.value)}>{[0,.5,.75,1,1.25,1.5,2].map(n=><option value={n} key={n}>{n?100*n+'%':L.fit}</option>)}</Select>
          <label>{L.range}<input placeholder="1-3, 5" aria-label={tr('ws.studio.range')} data-testid="studio-range" value={range} aria-invalid={!!range&&!rangeList.length} onChange={e=>limit(e.target.value)}/></label></footer>
      </section>
    </div>
  </dialog>,document.body);
}
export default function PrintStudio({source,initial,testId='open-print-studio'}){
  useLocale();
  const [active,open]=useState(null);
  return <><button type="button" className="smw-btn sm ps-launch" data-testid={testId} onClick={()=>{try{open(printSources(typeof source==='function'?source():source));}catch{open({});}}}>{tr('ws.studio.title')}</button>{active&&<Studio source={active} initial={initial} close={()=>open(null)}/>}</>;
}
