import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const R='/home/user/dev/Solvarium/yravgSolvarium/app/', S=process.argv[2];
const i18n=R+'src/i18n/';
const en=(await import(i18n+'en.js')).default; const T={...en};
for(const f of readdirSync(i18n+'ws')){ try{ const m=(await import(i18n+'ws/'+f)).default; if(m&&m.en) Object.assign(T,m.en);}catch{} }
const tr=(k,v)=>{ let s=T[k]; if(s==null) return k; if(typeof s!=='string') return String(s); return v? s.replace(/\{(\w+)\}/g,(m,p)=>p in v?v[p]:m):s; };
const HN=await import(R+'src/workspace/logic/headerNav.js');
const RB=await import(R+'src/workspace/logic/ribbon.js');
const SB=await import(R+'src/workspace/logic/styleBars.js');
const MB=await import(R+'src/workspace/logic/menuBar.js');
const MO=await import(R+'src/workspace/logic/modes.js');
const { AREAS }=await import(R+'src/analysis/context.js');
const { CATEGORIES }=await import(R+'src/workspace/registry.js');
const { loadFeatures }=await import(R+'scripts/lib-workspace.mjs');
const feats=(await loadFeatures()).map(x=>x.d); const features=new Map(feats.map(f=>[f.id,f]));
const ctxBase={ t:tr, features, nameOf:id=>features.get(id)?features.get(id).name:id, role:'admin', tab:'gantt', canUndo:true, canRedo:true, windows:[], panels:{}, now:Date.UTC(2026,10,14), fillCell:true, focusKey:'k' };
const ALLT=[...HN.MAIN_TABS,...HN.LAB_TABS];
const tabLabel=k=>tr('ws.tab.'+k);
const tabsMap=Object.fromEntries(ALLT.map(k=>[k,{label:tabLabel(k),onClick:()=>{}}]));
// sources
const ctxLines=readFileSync(R+'src/analysis/context.js','utf8').split('\n');
function subSrc(tab,key){ let start=ctxLines.findIndex(l=>l.startsWith('  '+tab+': {')); if(start<0) return null; for(let i=start;i<ctxLines.length;i++){ if(ctxLines[i].includes("s('"+key+"'")) return 'app/src/analysis/context.js:'+(i+1); if(i>start && /^  [a-z]+: \{/.test(ctxLines[i])) break;} return null; }
const hnLines=readFileSync(R+'src/workspace/logic/headerNav.js','utf8').split('\n');
const gLine=id=>{ const i=hnLines.findIndex(l=>l.includes("{ id: '"+id+"'")); return i<0?null:i+1; };
// act -> opens
const GANTT=new Set(['gantt-view','gantt-style','gantt-zoom','gantt-links','gantt-dd','gantt-opts','gantt-columns','group-dialog','gantt-panel']);
const CMD_TAB={ 'open-storage':'projects','main-window':'projects',costs:'timecost',peaks:'gantt','edit-cell':'data',filter:'gantt','critical-path':'gantt','filter-invert':'gantt',sort:'gantt' };
function opens(act){
  if(!act) return {opens:null,tab:undefined};
  switch(act.do){
    case 'open': return {opens:'window:'+act.id+(act.props?' '+JSON.stringify(act.props):''),win:act.id,tab:null};
    case 'tab': return {opens:'tab:'+act.tab,tab:act.tab};
    case 'sub': return {opens:'subscreen:'+act.tab+'/'+act.sub,tab:act.tab};
    case 'acumen': return {opens:'subscreen:risk/acumen'+(act.view?' ('+act.view+')':''),tab:'risk'};
    case 'home': case 'new-project': return {opens:'tab:projects'+(act.do==='new-project'?' (+new project dialog)':''),tab:'projects'};
    case 'cmd': { const t=CMD_TAB[act.id]||(/^wbs-level-/.test(act.id)?'gantt':null); return {opens:'command:'+act.id+(t?' (lands on tab:'+t+')':''),tab:t}; }
    case 'calc': return {opens:'command:calc-'+act.cmd,tab:null};
    default: if(GANTT.has(act.do)) return {opens:'command:'+act.do+(act.view?':'+act.view:act.style?':'+act.style:'')+' (lands on tab:gantt)',tab:'gantt'}; return {opens:'command:'+act.do+(act.k?':'+act.k:act.sec?':'+act.sec:act.what?':'+act.what:''),tab:null};
  }
}
const grpOfTab=t=>t?(HN.groupOf(t)||(t==='home'?'home':null)):null;
function itemOut(it, sourceGid){
  const o=opens(it.act); const lab=it.label||(it.special==='undo'?tr('ws.bar.undo'):it.special==='redo'?tr('ws.bar.redo'):it.special==='save'?tr('ws.bar.save'):it.special==='dock'?tr('ws.bar.dock'):null);
  const out={ key:it.key, label: lab==null?null:String(lab), opens:o.opens, targetGroup: o.opens? grpOfTab(o.tab) : null };
  if(it.onClick && !it.act){ out.opens=(it.key.startsWith('tab:')?it.key:'onClick'); const tk=it.key.startsWith('tab:')?it.key.slice(4):null; out.targetGroup=grpOfTab(tk); }
  if(it.special) out.opens='command:'+it.special;
  if(it.rows&&!it.act&&!it.onClick){ out.opens='menu:'+it.rows.filter(r=>!r.type).length+' rows'; out.targetGroup=null; }
  if(it.disabled) out.disabled=true; if(it.locked) out.locked=it.locked;
  if(it.sub&&!it.rows) it={...it,rows:it.sub};
  if(it.rows) out.rows=it.rows.filter(r=>!r.type&&(r.key||r.label)).map(r=>itemOut(r,sourceGid)).concat([]);
  return out;
}
const dedupeKey=(c)=>c.id;
const groups=[];
const winReach=new Map(); const addReach=(id,gid,via)=>{ if(!winReach.has(id)) winReach.set(id,new Map()); const m=winReach.get(id); if(!m.has(gid)) m.set(gid,new Set()); m.get(gid).add(via); };
const collectWin=(o,gid,via)=>{ if(!o) return; if(o.opens&&o.opens.startsWith('window:')) addReach(o.opens.slice(7).split(' ')[0],gid,via); (o.rows||[]).forEach(r=>collectWin(r,gid,via)); };
const allGroups=[...HN.GROUPS.map(g=>g.id), RB.CONTEXT_GROUP];
for(const gid of allGroups){
  const g=HN.GROUPS.find(x=>x.id===gid)||{id:gid,tabs:[]};
  const tabsOut=g.tabs.map(k=>{ const a=AREAS[k]; return { key:k, label:tabLabel(k), subScreens: a? a.subs.map(s=>({key:s.key,label:tr('shell.sub_'+k+'_'+s.key),source:subSrc(k,s.key)})):[] }; });
  const clusters=new Map(); // id -> {cluster, items(Map key->item)}
  const FUSE_CTX=[['projects'],['assurance','fuse'],['assurance','cleanse'],['assurance','benchmark'],['assurance','metrics'],['risk'],['timecost'],['dash'],['forensics'],['data']];
  const ctxTabs = gid==='fuse'? FUSE_CTX : (g.tabs.length? g.tabs : ['gantt']).map(t=>[t]);
  let featRows=null;
  for(const [t,sb] of ctxTabs){
    const ctx={...ctxBase,tab:t,sub:sb?{[t]:sb}:{}};
    const model=RB.ribbonModel(gid,ctx,tabsMap);
    if(model.featItem && !featRows) featRows=model.featItem.rows;
    for(const c of model){
      const cid=c.id==='subs'? 'subs:'+t : c.id;
      if(!clusters.has(cid)) clusters.set(cid,{cluster: c.id==='subs'? c.label+' ('+tabLabel(t)+')' : c.label, items:new Map()});
      for(const it of c.items) if(!clusters.get(cid).items.has(it.key)) clusters.get(cid).items.set(it.key,it);
    }
    // style bars (P6 / SP / Fuse / AIRL): home-group toolbars
    for(const b of SB.styleBars(gid,{...ctx},tabsMap,false)){
      const cid='style:'+b.id;
      if(!clusters.has(cid)) clusters.set(cid,{cluster:'['+SB.styleOf(b)+' style] '+b.c.label+(gid==='fuse'?' ('+b.id+')':''), items:new Map()});
      for(const it of b.c.items) if(!clusters.get(cid).items.has(it.key)) clusters.get(cid).items.set(it.key,it);
    }
    if(model.flow){ for(const s of model.flow.steps){ const cid='flow:'+s.id; if(!clusters.has(cid)) clusters.set(cid,{cluster:'Model step '+s.n+': '+tr('ws.model.s_'+s.id),items:new Map()}); s.views.forEach(v=>clusters.get(cid).items.set(v.key,v)); } const cid='flow:tools'; clusters.set(cid,{cluster:'Model tools',items:new Map(model.flow.tools.map(v=>[v.key,v]))}); }
  }
  if(gid==='fuse'){ // Assure flow strip
    const strip=RB.fuseStrip({...ctxBase,tab:'projects',sub:{}},tabsMap); const fl=RB.assureFlow(strip);
    const cid='assureflow'; clusters.set(cid,{cluster:'Assure steps (strip under the ribbon)',items:new Map(fl.steps.flatMap(s=>s.views.map(v=>[v.key,{...v,label:v.label.replace(/^S\d \/\/ /,'')+' (step '+s.n+' '+tr('ws.as.s_'+s.id)+')'}])))});
    clusters.set('assuretools',{cluster:'Assure tools (strip)',items:new Map(fl.tools.map(v=>[v.key,v]))});
  }
  if(gid==='mode'){
    const items=new Map(); for(const m of MO.MODES){ items.set('mode:'+m.id,{key:'mode:'+m.id,label:tr(m.label),act:{do:'set-mode',k:m.id}}); for(const a of m.actions) items.set('mode:'+m.id+':'+a.key,{key:'mode:'+m.id+':'+a.key,label:tr(m.label)+' > '+tr(a.label),act:a.act}); }
    clusters.set('modebody',{cluster:'Mode body (modes.js)',items});
  }
  const ribbon=[...clusters.values()].filter(c=>c.items.size).map(c=>({cluster:c.cluster, items:[...c.items.values()].map(it=>{ const o=itemOut(it,gid); collectWin(o,gid,c.cluster); return o; })}));
  if(featRows){ const items=[{key:'feat',label:tr('ws.rb.features'),opens:'menu:features',targetGroup:null,rows:featRows.filter(r=>r.key).map(r=>itemOut(r,gid))}]; items[0].rows.forEach(r=>collectWin(r,gid,'Features menu')); ribbon.push({cluster:'Features submenu',items}); }
  groups.push({id:gid,label:tr('ws.hdr.g_'+gid),headerLine:gLine(gid),hint:tr('ws.hdr.h_'+gid),tabs:tabsOut,ribbon});
}
// windows
const catName=Object.fromEntries(CATEGORIES.map(c=>[c.id,c.name]));
const windows=feats.map(f=>{ const m=winReach.get(f.id)||new Map(); const via={}; for(const [g,s] of m) via[g]=[...s]; const direct=[...m.entries()].filter(([g,s])=>[...s].some(x=>x!=='Features menu')).map(([g])=>g); return {id:f.id,title:f.name,category:catName[f.category]||f.category,reachableFrom:[...m.keys()],reachableFromDirect:direct,via}; });
// counts
let ribbonItems=0, menuRows=0; const cnt=(o)=>{ ribbonItems++; (o.rows||[]).forEach(r=>{menuRows++; }); };
for(const g of groups) for(const c of g.ribbon) c.items.forEach(cnt);
const base=groups.flatMap(g=>g.ribbon.filter(c=>!/^\[/.test(c.cluster)&&c.cluster!=='Features submenu').flatMap(c=>c.items)).length;
const counts={ groups:HN.GROUPS.length, groupsIncludingContextual:groups.length, tabs:groups.reduce((n,g)=>n+g.tabs.length,0), subScreens:groups.reduce((n,g)=>n+g.tabs.reduce((m,t)=>m+t.subScreens.length,0),0), ribbonItems, ribbonItemsExcludingStyleBarsAndFeaturesMenu:base, menuRows, windows:windows.length };
writeFileSync(S+'/nav-inventory.json',JSON.stringify({groups,windows,counts},null,1));
console.log(counts);
