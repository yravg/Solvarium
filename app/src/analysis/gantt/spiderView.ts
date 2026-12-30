import { comparisonBar, constrainedDates } from './spiderDates.ts';
import { assignmentRows, earlyDates, sourceSpan } from '../../dashboard/spiderLoads.ts';
export { sourceSpan } from '../../dashboard/spiderLoads.ts';
import { DEFAULT_SETTINGS } from './settings.js';
import { modeSettings } from '../../dashboard/panes.js';
import { hex, type SpiderGanttConfig } from '../../io/spiderModes.ts';

type Row = Record<string, any>;
const keyOf = (f: string) => f === 'Name' ? 'name' : f === 'Code' ? 'id' : 'sp_f:' + f;

export function savedFilter(source: string) {
  if (typeof source !== 'string' || !source || source.length > 2048) return null;
  const groups = source.trim().split(/\s+OR\s+/i).map(group => group.split(/\s+AND\s+/i).map(term => {
    const eq = /^(DPH|Code|Name)\s*(!=|=)\s*"([^"]*)"$/i.exec(term);
    const contains = /^Contains\s*\(\s*(Code|Name)\s*;\s*"([^"]*)"\s*\)$/i.exec(term);
    if (!eq && !contains) return null;
    const field = (eq || contains)![1].toLowerCase();
    const value = (eq ? eq[3] : contains![2]).toUpperCase();
    return (a: Row) => {
      const text = String(a[field] ?? '').toUpperCase();
      return contains ? text.includes(value) : eq![2] === '=' ? text === value : text !== value;
    };
  }));
  if (groups.some(group => group.includes(null))) return null;
  return (row: Row) => groups.some(group => group.every(test => test!(row)));
}

export function materialRollup(tree:Row,field:string,amounts:Row) {
  const totals=new Map<string,number>();
  for(const [id,amount] of Object.entries(amounts)){
    const path=tree.paths[id];
    if(typeof path!=='string' || !Number.isFinite(+amount))continue;
    let key='';
    for(const part of path.split(' / ')){
      key=key ? key+' / '+part : part;
      if(tree.groups[key])totals.set(key,(totals.get(key)||0)+Number(amount));
    }
  }
  for(const [key,value] of totals)if(tree.groups[key][field]==null)tree.groups[key]={...tree.groups[key],[field]:value};
}

export function projectTree(project: Row, structure: string) {
  const tree = savedTree(project.spiderSource,structure);
  if (tree && project.ext?.SPMODES?.groupFields) {
    for (const [key,row] of Object.entries(tree.groups)) {
      tree.groups[key]=earlyDates({...row,...project.ext.SPMODES.groupFields[row.Code]});
    }
  }
  return tree;
}

export function spiderView(mode: Row, project: Row) {
  const g: SpiderGanttConfig = mode.gantt;
  const tree = projectTree(project,g.structure || '');
  const alternate = !tree && g.paths ? alternateBands(project.activities,g.paths) : null;
  const phases = new Map<string, string>(), stack: { level: number; name: string }[] = [];
  for (const row of project.spiderSource?.wbsCont || []) {
    const level = Number(row.Level) || 1;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    stack.push({ level, name: row.Name || row.Code });
    phases.set(row.Code, stack.map(x => x.name).join(' / '));
  }
  const queryPhases = new Map(phases);
  if(tree) for(const [code,path] of tree.keys) phases.set(code,path);
  const closed = new Set(Array.isArray(g.collapsed) ? g.collapsed : []);
  const open = Array.isArray(g.expanded) ? new Set(g.expanded) : null;
  const collapsed = Object.fromEntries([...phases].filter(([code]) => open ? !open.has(code) : closed.has(code)).map(([, path]) => [path, true]));
  const patch = modeSettings({ ...mode, panes: mode.panes.map((pane: Row) => {
    let q = pane.query;
    if (q.raw?.series?.length > 1 && q.source === 'resource') pane = {...pane,form:'line'};
    if (q.raw?.series && (pane.form === 'line' || pane.form === 'banana')) {
      q = {...q,raw:{...q.raw,stepped:true}};
      pane = {...pane,query:q};
    }
    const key = q.owner?.type === 'phase' && tree?.keys.get(q.owner.id);
    if (key) {
      const members = Object.entries(tree!.paths).filter(([,path])=>path===key || path.startsWith(key+' / ')).map(([id])=>id);
      q = {...q,raw:{...q.raw,members}};
    }
    if (q.source === 'material' && Array.isArray(q.ids)) {
      const ids = q.ids.map((id: string) => project.ext?.F59?.materials?.find((m: Row) => m.code === id)?.id || id);
      const owner = q.owner?.type === 'phase' && queryPhases.has(q.owner.id)
        ? {...q.owner,id:queryPhases.get(q.owner.id)} : q.owner;
      return { ...pane, query: { ...q, ids, owner } };
    }
    if (q.owner?.type !== 'phase' || !queryPhases.has(q.owner.id)) return pane;
    return { ...pane, query: { ...q, owner: { ...q.owner, id: queryPhases.get(q.owner.id) } } };
  }) });
  const cols = (Array.isArray(g.columns) ? g.columns : []).filter(c => typeof c?.field === 'string' && /^\S{1,100}$/.test(c.field)).slice(0, 200);
  if(tree)for(const c of cols)if(c.field.startsWith('m_pln_'))materialRollup(tree,c.field,project.ext?.SPMODES?.values?.[c.field] || {});
  const widths = Object.fromEntries(cols.map(c => [keyOf(c.field), Math.min(4096, Math.max(1, Number(c.width) || 90))]));
  const filter = savedFilter(g.condition || '');
  let focus = null;
  if (filter) {
    const source = new Map<string,string>((project.spiderSource?.activities || []).map((a: Row) => [String(a.Code), a.DPH]));
    focus = { label: g.filterName || g.filters?.[0], ids: project.activities.filter((a: Row) => filter({ code: a.id, name: a.name, dph: source.get(String(a.id)) })).map((a: Row) => a.id) };
  }
  const unit = Number(g.scale?.unit);
  const view = g.view === 'res' || g.view === 'mat' ? g.view : 'act';
  const bound = Number(g.bound), end = Number(g.splitEnd), start = Number(g.split);
  const split = Number.isInteger(bound) && bound > 0 && bound <= cols.length && start > 0 && end > start && end <= 16384;
  const right=cols.slice(bound), lastDate=Math.max(right.findIndex(c=>c.field==='Start'),right.findIndex(c=>c.field==='Fin'));
  const tableX=view==='mat' && split && lastDate>=0 ? Math.max(0,right.slice(0,lastDate+1).reduce((x,c)=>x+widths[keyOf(c.field)],0)-(end-start)+5) : 0;
  return { ...DEFAULT_SETTINGS, tableX, spiderBound: split ? bound : null, paneL: split ? start : null, ...patch, view,
    ...(view==='act' && g.visualStyle!=null ? {
      links: !!(g.visualStyle & 0xc0000000),
      linksCollapsed: !!(g.visualStyle & 0x40000000),
      groupInsight: g.visualStyle & 0x8000 ? 'critical' : 'off',
    } : {}),
    spiderExceptions:g.exceptions || [], spiderBegin: Number(g.scale?.begin) || null, diagrams: !!patch.panels.length, focus, asgShow: false,
    ppd: unit > 0 && Number.isFinite(unit) ? 86400 / unit : null, paneW: split ? end-start : Number(g.split) > 0 ? Number(g.split) : null,
    resFold: view === 'mat' ? Object.fromEntries((project.ext?.F59?.materials || []).map((m:Row)=>['m:'+m.id,true])) : {},
    rowsPerCell: Number(g.lines) || 1, collapsed, expandLevel: !open && !g.collapsed && Number(g.detail) > 0 ? Number(g.detail) : null,
    wbs: true, colW: widths, spiderCols: [], spiderFields: cols.map(c => c.field), spiderPaths: g.paths || tree?.paths, spiderGroups: tree?.groups ?? alternate?.groups, spiderOrder: tree?.order ?? alternate?.order, spiderNumbers: tree?.numbers ?? alternate?.numbers, spiderRank: tree?.rank,
    sortKey: g.sort && patch.fieldCols.includes(g.sort) ? 'f:' + g.sort : null };
}

export function savedGroup(gt: Row, structure: string, id: string) {
  const paths = gt.spiderPaths;
  const path = paths && structure === 'wbs' && Object.hasOwn(paths, id) && paths[id];
  return typeof path === 'string' && path.length <= 4096 ? path : '';
}

export function comparisonLabel(field:string,labels:Row={}) {
  const parts=/^(Start|Fin)_(COMP|DIFF)$/.exec(field);
  if(!parts || !labels[parts[1]])return;
  return (parts[2]==='COMP'?'BASELINE':'DIFFERENCE')+' - '+labels[parts[1]];
}

export function savedColumns(gt: Row, fields: Row | null, project?: Row) {
  if ((!gt.spiderDefaults && !gt.layoutId?.startsWith?.('m:')) || !Array.isArray(gt.spiderFields) || !gt.spiderFields.length) return null;
  const byId = new Map<string, Row>(fields?.cols.map((r: Row) => [r.id, r]));
  const source = project?.ext?.SPMODES?.values;
  const constrained = project && gt.spiderFields.some((f:string)=>f==='Start'||f==='Fin')
    ? constrainedDates(project,Date.parse(project.startDate+'T00:00:00Z')) : null;
  return gt.spiderFields.map((field: string) => {
    const k = keyOf(field), r = byId.get(field);
    return { k, key: k, field, wrap: true, w: gt.colW?.[k] || 90, just: r?.field?.num || field==='LocStart' || field==='LocFin' || /^(Level|Start_DIFF|Fin_DIFF|Number|NumPlan|WorkLoadPlan|f_(pln|act)_(Consum|Supply))$/.test(field) || project?.ext?.SPMODES?.numericFields?.includes(field) || /^[cmsz]_(fix|vol|pln|prf|tim)_/.test(field) ? 'flex-end' : 'flex-start',
      label: project?.ext?.SPMODES?.viewLabels?.[gt.view]?.[field] || project?.ext?.SPMODES?.labels?.[field] || comparisonLabel(field,project?.ext?.SPMODES?.labels) || r?.name || field, title: field, sortKey: r ? 'f:' + field : undefined,
      text: (a: Row) => field === 'Code' ? a.id : field === 'Name' ? a.name : field === 'BSC' && savedGroup(gt, gt.structure, a.id) ? gt.spiderNumbers?.[a.id] ?? gt.spiderPaths[a.id] : spiderCell(field,savedValue(r && fields!.text(r, a), (field==='Start'||field==='Fin' ? constrained?.get(a.id)?.[field] : undefined) ?? source?.[field]?.[a.id] ?? (source?.[field] && ['f_Critical','f_FreeReservD','ReservD','f_DRAGD','DurPlanD','DurPlan','WorkLoadPlan'].includes(field) ? '' : undefined)),project?.ext?.SPMODES?.numericFields) };
  });
}

export function savedObjectCells(row: Row, cols: Row[], project: Row, fmt: (day: number) => string) {
  const resource = project.spiderSource?.resources?.find((r: Row) => r.Code === row.key);
  const raw = row.raw || {};
  const values: Row = { Level: row.kind ? row.lvl : row.savedRoot ? 1 : '', Code: row.code ?? row.aid ?? row.key, Name: row.name, Unit: raw.unit,
    f_pln_Supply: row.cells?.supR, f_pln_Consum: row.cells?.consR, f_act_Consum: row.cells?.consA, f_act_Supply: row.cells?.supA,
    Start: raw.S == null ? '' : fmt(raw.S), Fin: raw.F == null ? '' : fmt(Math.max(raw.S, raw.F - 1)) };
  const key = row.kind ? 'mat:' + row.code : 'res:' + row.key;
  const source = project.ext?.SPMODES?.values;
  return cols.map(c => spiderCell(c.field,row.savedValues?.[c.field] ?? (row.kind==='mat' ? source?.[c.field]?.[key] : undefined) ?? values[c.field] ?? resource?.[c.field] ?? source?.[c.field]?.[key] ?? ''));
}

export function fileLocalView(kind: string, project: Row, opts?: Row) {
  return kind === 'SPJ' && opts?.preview && opts.toProject === undefined && !opts.toVersion && !opts.asRef
    && project.ext?.SPMODES?.modes?.length && typeof document !== 'undefined'
    && document.documentElement.dataset.store === 'local' && !/^\/demo(?:\/|$)/.test(location.pathname);
}

export function sessionMode(app: Row, code?: string | null): string | null {
  const ref = app._custom?.proj;
  if (!ref || !app.project?.ext?.SPMODES?.modes?.length) return null;
  const key = 'solv.spiderView.v1.' + JSON.stringify([ref.id, ref.cutoffId, ref.code, app.project.spiderSource?.project?.Code]);
  try {
    if (code === undefined) return sessionStorage.getItem(key);
    if (code !== null) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
  } catch { return null; }
  return null;
}

function savedValue(display: unknown, original: unknown): string {
  const value = String(display ?? '');
  return original != null ? String(original) : value;
}

export function savedSpiderActive(state: Row) {
  return state.tab === 'gantt' && state.gantt?.layoutId?.startsWith?.('m:') && Array.isArray(state.gantt.spiderFields);
}

export function savedBeginFraction(gt:Row) {
  const seconds=Number(gt.spiderBegin);
  if(!Number.isFinite(seconds) || seconds<=0 || seconds>253402300799 || !gt.layoutId?.startsWith?.('m:'))return 0;
  return new Date(seconds*1000).toISOString().slice(0,10)===gt.rangeFrom ? (seconds%86400)/86400 : 0;
}

export function savedLeadDays(gt: Row, day0: number) {
  if (!gt.layoutId?.startsWith?.('m:') || !gt.rangeFrom) return 0;
  const days = Math.round((day0 - Date.parse(gt.rangeFrom + 'T00:00:00Z')) / 86400000);
  return Number.isFinite(days) && days > 0 && days <= 36525 ? days : 0;
}

export function savedTree(source: Row, structure: string) {
  if (structure !== 'struct_main' || !source?.wbsCont?.length || !Array.isArray(source.wbsObjects)) return null;
  const nodes: Row[] = (source.wbsCont || []).filter((r:Row)=>r.StructCode===structure && /^\d+(\.\d+)*$/.test(r.BSC));
  const keys = new Map<string,string>();
  const groups = new Map<string,Row>();
  const paths = new Map<string,string>();
  const numbers = new Map<string,string>();
  const positions = new Map<string,number>();
  const rank = new Map<string,number>();
  const byNumber = new Map<string,string>();
  nodes.sort((a,b)=>a.BSC.localeCompare(b.BSC,'en',{numeric:true}));
  for(const row of nodes) {
    const parent = row.BSC.includes('.') ? row.BSC.slice(0,row.BSC.lastIndexOf('.')) : '0';
    const key = row.BSC==='0' ? '0' : byNumber.get(parent)+' / '+row.BSC;
    if ((row.BSC!=='0' && !byNumber.has(parent)) || byNumber.has(row.BSC)) return null;
    keys.set(row.Code,key);
    groups.set(key,row);
    byNumber.set(row.BSC,key);
  }
  for(const row of source.wbsObjects) {
    if(row.StructCode!==structure) continue;
    const key=keys.get(row.ParentCode);
    if(!key) return null;
    const index=(positions.get(key)||0)+1;
    positions.set(key,index);
    rank.set(row.ObjCode,rank.size);
    paths.set(row.ObjCode,key);
    numbers.set(row.ObjCode,(key==='0'?'':groups.get(key)!.BSC+'.')+index);
  }
  return paths.size || (groups.size && !source.activities?.length) ? {rank:Object.fromEntries(rank),paths:Object.fromEntries(paths),numbers:Object.fromEntries(numbers),groups:Object.fromEntries(groups),order:[...groups.keys()],keys} : null;
}

export function emptyBands(keys:string[]) {
  const order = keys.filter(k=>typeof k==='string' && /^0(?: \/ \d+(?:\.\d+)*)*$/.test(k));
  const nodes = new Map(order.map(key=>{
    const parts=key.split(' / ');
    return [key,{key,level:parts.length,parent:parts.slice(0,-1).join(' / '),own:[],all:[]}];
  }));
  return {order,nodes};
}

export function savedSplit(gt: Row, cols: Row[] | null, base: Row) {
  const n=gt.spiderBound;
  if (!cols || !Number.isInteger(n) || n<=0 || n>cols.length) return base;
  const leftCols=cols.slice(0,n).reduce((w,c)=>w+c.w,0), rightCols=base.tableW-leftCols;
  const paneL=gt.paneL || leftCols, paneR=gt.paneW || rightCols;
  return {...base, two:true, leftCols,rightCols,paneL,paneR,paneW:paneL+paneR,
    tableXL:Math.max(0,Math.min(gt.tableXL || 0,leftCols-paneL)),
    tableX:Math.max(0,Math.min(gt.tableX || 0,rightCols-paneR))};
}


export function savedSchedule(project: Row, current: Row, origin: number, wholeDays=false) {
  const rows: Row[] = project.spiderSource?.activities;
  if (!Array.isArray(rows) || !rows.length) return current;
  const byCode = new Map(rows.map(r=>[r.Code,r]));
  const constrained=constrainedDates(project,origin);
  const S={...current.S}, F={...current.F};
  let makespan=0;
  for(const a of project.activities) {
    const row=byCode.get(a.id);
    const span=sourceSpan(constrained.get(a.id) ?? project.ext?.SPMODES?.viewDates?.[a.id] ?? row,origin);
    if (span && (!row?.DurPlanD || a.spider?.planD===a.dur || Math.abs(Number(row.DurPlanD)-a.dur)<0.0001)) {
      S[a.id]=wholeDays ? Math.floor(span.start) : span.start;
      F[a.id]=wholeDays ? Math.ceil(span.finish) : span.finish;
    }
    if (Number.isFinite(F[a.id])) makespan=Math.max(makespan,F[a.id]);
  }
  return {...current,S,F,makespan:Math.max(current.makespan || 0,Math.ceil(makespan))};
}

export function spiderProjectCode(project: Row, base: string) {
  const source = project.spiderSource?.project;
  const version = String(source?.Version ?? '');
  if (!source?.Code || !/^\d{1,12}$/.test(version) || base !== source.Code + '.' + version || base.length <= 14) return base;
  const prefix = String(source.Code).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!prefix) return base;
  return prefix.slice(0, 13 - version.length) + '-' + version;
}

export function spiderCell(field:string, value:unknown, numeric:string[] = []):string {
  if(value == null || value === '') return '';
  const text = String(value);
  if(/^[cm]_prf_/.test(field) && /^-?\d+(?:\.\d+)?;-?\d+(?:\.\d+)?$/.test(text))return text.split(';').map(v=>spiderCell('m_fix_',v)).join(' ; ');
  if(field==='f_PredOpers'||field==='f_SuccOpers')return text.replace(/ FS(?=;|$)/g,'');
  const stamp = /^(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}:\d{2}):\d{2}$/.exec(text);
  if(stamp) return stamp[1]+' '+stamp[2];
  if(!/^-?\d+(?:\.\d+)?$/.test(text)) return text;
  if(!numeric.includes(field) && !/^(?:[cmsz]_(?:pln|fix|tim|vol)_|DurPlanD?$|Prior$|Start_DIFF$|Fin_DIFF$|VolPlan$|f_(?:pln|act)_(?:Consum|Supply)$|LocStart$|LocFin$|ReservD$|f_FreeReservD$|f_DRAGD$|WorkLoadSum$|WorkLoadPlan$|CostTotal$)/.test(field)) return text;
  const number = Number(text);
  const hundredths = Math.abs(number)*100;
  const rounded = hundredths%2===0.5 ? Math.sign(number)*Math.floor(hundredths)/100 : number;
  return Number.isFinite(number) ? rounded.toFixed(2).replace(/\B(?=(\d{3})+\.)/g,' ') : text;
}

export function spiderBand(level:number) {
  const bg = ['#f8edc9','#ccffcc','#e1e1ff','#ddffff','#dfecf1'][Math.min(4,Math.max(0,level-1))];
  const bar = ['#0000b0','#00d200','#0000ff','#00d9d9','#a4a4ff'][Math.min(4,Math.max(0,level-1))];
  return {bg,bar,ink:'#0000ff'};
}

export function objectRows(rows:Row[], project:Row, gt:Row, origin:number, ppd:number, setFold?:(next:Row)=>void) {
  const root = {...project.spiderSource?.wbsCont?.find((n:Row)=>n.BSC==='0')};
  Object.assign(root,earlyDates(project.ext?.SPMODES?.groupFields?.[root.Code] || {}));
  let finish = sourceSpan(root,origin)?.finish ?? -1;
  for(const activity of project.spiderSource?.activities || []) {
    const span = sourceSpan(activity,origin);
    if(!root.EarlyFin && span && span.finish>finish) {
      root.Fin=activity.Fin;
      finish=span.finish;
    }
  }
  const dates = (r:Row) => ({Start:r?.Start,Fin:r?.Fin});
  const seg = (row:Row, color:string) => {
    const span = sourceSpan(row,origin);
    return span ? [{x:span.start*ppd,w:Math.max(2,(span.finish-span.start)*ppd),color}] : [];
  };
  const group = gt.spiderGroups?.['0'];
  const compareStyle = comparisonBar(group?.Start_COMP, group?.Fin_COMP, origin, ppd);
  if (gt.view === 'mat') return rows.map(r=>({...r,h:19,
    compareStyle:r.kind==='root'?compareStyle:undefined,
    savedValues:r.kind==='root'?{...dates(root),...project.ext?.SPMODES?.materialRoot}:r.kind==='mat'?{Start:'',Fin:''}:{},
    segs:r.kind==='root'?seg(root,'#0000b0'):r.kind==='mat'?[]:r.segs}));
  const summary = gt.panels?.find((p:Row)=>p.desc?.query?.owner?.type==='obs')?.desc?.query;
  const members=Array.isArray(summary?.raw?.resourceMembers) ? new Set(summary.raw.resourceMembers) : null;
  const assignments=assignmentRows(project);
  const comparison=project.ext?.SPMODES?.values;
  const order=project.ext?.SPMODES?.assignmentOrder;
  const valid=Array.isArray(order) && order.length===assignments.length && new Set(order).size===order.length && order.every(i=>Number.isInteger(i) && assignments[i]);
  const loads = (valid ? order.map(i=>assignments[i]) : assignments).filter(r=>!members || members.has(r.ResCode));
  if (!loads.length && !members) return rows;
  const activities = new Map<string,Row>(project.activities.map((a:Row)=>[a.id,a]));
  const available:Row[]=project.spiderSource.resources || [];
  const byCode=new Map(available.map(r=>[r.Code,r]));
  const source=members ? Array.from(members).flatMap(id=>byCode.get(id) ? [byCode.get(id)!] : []) : available;
  const out:Row[] = [];
  if(summary?.owner?.id) {
    const name = /^Department "([^"]+)"/.exec(summary.raw?.diag?.ObjName || '')?.[1];
    const total = (rs:Row[],k:string)=>rs.reduce((n,r)=>n+(Number(r[k])||0),0);
    const foldKey='obs:'+summary.owner.id,open=!gt.resFold?.[foldKey];
    const onToggle=()=>{
      const next={...gt.resFold};
      if(open)next[foldKey]=true;
      else delete next[foldKey];
      setFold?.(next);
    };
    out.push({key:'obs-root',level:1,expandable:!!setFold,foldKey,open,onToggle,h:19,code:summary.owner.id,name:name || summary.owner.id,
      savedValues:{...dates(root),NumPlan:total(source,'NumPlan'),Number:total(source,'Number'),WorkLoadPlan:total(loads,'WorkLoadSum')},
      segs:seg(root,'#0000b0'),savedRoot:true,compareStyle});
    if(!open && setFold)return out;
  }
  const kids = new Map(rows.filter(r=>r.isChild).map(r=>[r.key,r]));
  const parents = new Map(rows.filter(r=>!r.isDept && !r.isChild).map(r=>[r.key,r]));
  for(const res of source) {
    const r = parents.get(res.Code);
    if(!r) continue;
    const items = loads.filter(x=>x.ResCode===r.key && activities.has(x.OperCode))
      .map(x=>({x,span:sourceSpan(x,origin)})).filter(a=>a.span)
      .sort((a,b)=>a.span!.start-b.span!.start);
    const last = items.reduce((a,b)=>a.span!.finish>b.span!.finish?a:b,items[0]);
    out.push({...r,h:19,level:2,parentKey:summary?.owner?.id?'obs-root':r.parentKey,savedValues:{Start:items[0]?.x.Start,Fin:last?.x.Fin},
      savedSpan:items.length>1 ? {left:items[0].span!.start*ppd,width:(last.span!.finish-items[0].span!.start)*ppd}:null,
      segs:items.flatMap(({x})=>seg(x,'#0000ff'))});
    if(!r.open) continue;
    for(const {x} of items) {
      const key = 'ra_'+r.key+'_'+x.OperCode;
      const child = kids.get(key);
      if(!child) continue;
      out.push({...child,rowBg:"#ffffe1",h:19,level:3,name:activities.get(x.OperCode)?.name,
        savedValues:{...dates(x),Number:x.Number,NumPlan:x.NumPlan ?? x.Number,WorkLoadPlan:x.WorkLoadSum},
        compareStyle:comparisonBar(comparison?.Start_COMP?.[x.OperCode],comparison?.Fin_COMP?.[x.OperCode],origin,ppd),
        segs:seg(x,'#8cff8c')});
    }
  }
  return out.length ? out : rows;
}

export function alternateBands(activities:Row[],paths:Record<string,string>) {
  const nodes=new Map<string,{name:string,children:string[],items:string[]}>();
  const roots:string[]=[];
  for(const {id} of activities || []) {
    const path=Object.hasOwn(paths,id) && paths[id];
    if(typeof path!=='string'||!path||path.length>4096)continue;
    const parts=path.split(' / ');
    if(parts.length>100)continue;
    let parent='';
    for(const name of parts) {
      const key=parent?parent+' / '+name:name;
      if(!nodes.has(key)){
        nodes.set(key,{name,children:[],items:[]});
        (parent ? nodes.get(parent)!.children : roots).push(key);
      }
      parent=key;
    }
    nodes.get(parent)!.items.push(id);
  }
  const groups=new Map<string,Row>(),numbers=new Map<string,string>();
  function assign(key:string,bsc:string){
    const node=nodes.get(key)!;
    groups.set(key,{Name:node.name,BSC:bsc});
    const prefix=bsc==='0'?'':bsc+'.';
    node.items.forEach((id,i)=>numbers.set(id,prefix+(i+1)));
    node.children.forEach((child,i)=>assign(child,prefix+(node.items.length+i+1)));
  }
  roots.forEach((root,i)=>assign(root,String(i)));
  return {groups:Object.fromEntries(groups),order:[...groups.keys()],numbers:Object.fromEntries(numbers)};
}

export function savedExceptions(project:Row,codes:unknown,origin:number,ppd:number){
  const rows=project.spiderSource?.excepts;
  if(!Array.isArray(rows)||!Array.isArray(codes)||!codes.length)return [];
  const selected=new Set(codes);
  return rows.flatMap((row:Row)=>{
    if(!selected.has(row?.Code))return [];
    const span=sourceSpan(row,origin);
    if(!span || span.finish<=span.start)return [];
    return [{key:row.Code,x:span.start*ppd,w:(span.finish-span.start)*ppd,color:hex(row.Color) || '#bfbfbf'}];
  });
}

export function savedHeadingLines(label:string, available:number, measure:(s:string)=>number) {
  const words=label.match(/\S+\s*|\s+/gu) ?? [];
  if (available<1 || !words.some(w=>measure(w.trimEnd())>available)) return [label];
  const lines:string[]=[];
  let line='';
  for (const word of words) {
    if (line && measure(line+word.trimEnd())>available) {lines.push(line);line='';}
    for (const glyph of word) {
      if (line && glyph.trim() && measure(line+glyph)>available) {lines.push(line);line='';}
      line+=glyph;
    }
  }
  if (line) lines.push(line);
  return lines;
}
