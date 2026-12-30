import {dateDecoder} from './spiderDateFields.ts';
import {defaultSpiderColumns} from '../analysis/gantt/spiderDefaults.ts';
import { sprjLayout } from './sprj.js';

type RecordRow = { tags: [number, number, unknown][]; blob: Uint8Array };
type Table = { kind: number; records: RecordRow[] };
const tag = (r: RecordRow, n: number) => String(r.tags.find(([id, type]) => id === n && type === 5)?.[2] ?? '');

function indices(blob: Uint8Array, offset: number) {
  const data = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  if (offset + 4 > blob.length) return [];
  const bytes = data.getUint32(offset, true);
  if (bytes % 4 || offset + 4 + bytes > blob.length) return [];
  return Array.from({ length: bytes / 4 }, (_, i) => data.getUint32(offset + 4 + i * 4, true));
}

export function assignmentOrder(records: RecordRow[], resources: {Code:string}[], assignments: {ResCode:string}[]) {
  if(records.length!==resources.length)return undefined;
  const order:number[]=[];
  const seen=new Set<number>();
  for(const [i,record] of records.entries()){
    for(const index of indices(record.blob,4)){
      if(seen.has(index) || !assignments[index] || assignments[index].ResCode!==resources[i].Code)return undefined;
      seen.add(index);
      order.push(index);
    }
  }
  return order.length===assignments.length?order:undefined;
}

export function structurePaths(records: RecordRow[], codes: string[]) {
  const parents = new Map<number, number>(), members = new Map<number, number>();
  for (const [i, row] of records.entries()) {
    const ids = indices(row.blob, 4);
    for (const id of ids) {
      if (id >= codes.length || members.has(id)) return null;
      members.set(id, i);
    }
    for (const child of indices(row.blob, 8 + ids.length * 4)) {
      if (child >= records.length || parents.has(child)) return null;
      parents.set(child, i);
    }
  }
  if (!members.size) return null;
  const paths = new Map<number, string>();
  for (const node of members.values()) {
    if (paths.has(node)) continue;
    const parts: string[] = [];
    for (let i: number | undefined = node; i !== undefined; i = parents.get(i)) {
      if (parts.length >= 100) return null;
      parts.unshift(tag(records[i], 2) || tag(records[i], 1));
    }
    paths.set(node, parts.join(' / '));
  }
  return Object.fromEntries(Array.from(members, ([id, node]) => [codes[id], paths.get(node)]));
}

export function departmentMembers(tables:Table[],owner:string,codes:string[]) {
  if(!owner || !codes.length)return;
  const matches=tables.filter(t=>t.kind===118 && t.records.length===1).flatMap(t=>{
    const row=t.records[0];
    if(tag(row,1)!==owner || tag(row,482)!=='0')return [];
    const ids=indices(row.blob,4);
    if(!ids.length || new Set(ids).size!==ids.length || ids.some(i=>!codes[i]))return [];
    return [ids.map(i=>codes[i])];
  });
  return matches.length===1 ? matches[0] : undefined;
}

export function savedProfiles(tags:RecordRow['tags'],json:any) {
  const pairs=new Map<string,[number?,number?]>();
  for(const [key,type,value] of tags){
    if((type!==0x5401 && type!==0x6401) || typeof value!=='number' || !Number.isFinite(value))continue;
    const material=key>=0x7000 && key<0x7100;
    if(!material && (key<0x3f00 || key>=0x4000))continue;
    const code=material ? json.materials?.[key-0x7000]?.Code : json.costs?.[key-0x3f00]?.Code;
    if(!code)continue;
    const field=(material?'m_prf_':'c_prf_')+code;
    const pair=pairs.get(field) || [];
    pair[type===0x5401?0:1]=value;
    pairs.set(field,pair);
  }
  return [...pairs].flatMap(([field,[start,end]])=>start!=null && end!=null ? [[field,start+';'+end]] : []);
}

export function attachViewSource(bytes: Uint8Array, json: any, project: any) {
  const imported = project.ext?.SPMODES;
  if (!imported?.modes?.length) return;
  const wanted = new Set(defaultSpiderColumns.map(c=>c.field));
  for (const mode of imported.modes) for (const col of mode.gantt.columns) wanted.add(col.field);
  const hasCostPanes=imported.modes.some((mode:any)=>mode.panes.some((pane:any)=>pane.query.source==='cost'));
  const values = new Map<string, Map<string, string>>();
  const put = (field: string, id: string, value: unknown, usedByPanes=false) => {
    if ((!wanted.has(field) && !usedByPanes) || value == null || value === '') return;
    if (!values.has(field)) values.set(field, new Map());
    values.get(field)!.set(id, String(value));
  };
  for (const [table, prefix, key] of [['activitiesCosts','c','CostCode'], ['activitiesMaterials','m','MatCode'], ['activitiesCenters','s','CentCode']]) {
    for (const row of json[table] || []) {
      for (const [mod, prop] of [['pln','Plan'],['fix','Fix'],['tim','Hour'],['vol','PerVolume']]) {
        put(prefix + '_' + mod + '_' + row[key], row.OperCode, row[prop]);
      }
    }
  }
  for (const row of json.activities || []) {
    for (const field of Object.keys(row)) if (field !== 'Code' && field !== 'Name') put(field,row.Code,row[field]);
  }
  for (const row of json.userFieldsValues || []) if (row.ObjType === 'O') put(row.Code, row.ObjCode, row.Value);
  for (const [table, prefix] of [['resources','res'],['materials','mat']]) {
    for (const row of json[table] || []) for (const field of Object.keys(row)) put(field, prefix + ':' + row.Code, row[field]);
  }
  const layout = sprjLayout(bytes);
  const decodeDates=dateDecoder(project);
  const viewDates=new Map<string,Record<string,string>>();
  const labels = new Map<string,string>();
  imported.numericFields = layout.entries.filter((e:any)=>e.typ===257 && wanted.has(e.code)).map((e:any)=>e.code);
  const custom = new Map<string,string>();
  for (const entry of layout.entries) {
    if (!wanted.has(entry.code)) continue;
    if (entry.caption && !labels.has(entry.code)) labels.set(entry.code,entry.caption);
    if (entry.typ === 257 || entry.typ === 261) custom.set(entry.tag + '/' + entry.typ,entry.code);
  }
  for (const record of (layout.tables as Table[]).find(t=>t.kind===111)?.records || []) {
    const id=tag(record,1);
    if(id)for(const [field,pair] of savedProfiles(record.tags,json))put(field,id,pair,hasCostPanes && field.startsWith('c_prf_'));
    const stamps=decodeDates(record.tags);
    if(id && stamps.Start && stamps.Fin){
      viewDates.set(id,stamps);
      for(const [field,value] of Object.entries(stamps))put(field,id,value);
    }
    for (const [key,type,value] of record.tags) {
      const field=custom.get(key+'/'+type);
      if (id && field) put(field,id,value);
    }
  }
  if(viewDates.size)imported.viewDates=Object.fromEntries(viewDates);
  const descriptors = new Map([['pln','Remaining'],['fix','Fixed'],['tim','Per hour'],['vol','Per volume unit'],['prf','Profile']]);
  const dictionaries = [['c',json.costs],['s',json.costCenters],['m',json.materials]] as const;
  for(const [prefix,items] of dictionaries) for(const item of items || []) {
    for(const [suffix,label] of descriptors) {
      const field=prefix+'_'+suffix+'_'+item.Code;
      if(wanted.has(field) && item.Name && !labels.has(field)) labels.set(field,item.Name+' ['+label+']');
    }
  }
  const groups = new Map<string,Record<string,string>>();
  for (const row of json.wbsCont || []) {
    if(row.StructCode!=='struct_main') continue;
    groups.set(row.Code,Object.fromEntries(Object.entries(row).filter(([field,v])=>(wanted.has(field) || field==="EarlyStart" || field==="EarlyFin") && v!=null).map(([field,v])=>[field,String(v)])));
  }
  for (const record of (layout.tables as Table[]).find(t=>t.kind===118)?.records || []) {
    const group=groups.get(tag(record,1));
    if(!group) continue;
    Object.assign(group,decodeDates(record.tags));
    for (const [key,type,value] of record.tags) {
      const field=custom.get(key+'/'+type);
      if(field && field!=='__proto__' && value!=null) group[field]=String(value);
    }
  }
  const root=Array.from(groups.values()).find(group=>group.BSC==='0');
  const centresByMember=new Map<string,string[]>();
  for(const record of (layout.tables as Table[]).find(t=>t.kind===125)?.records || []){
    const field='z_pln_'+tag(record,1), name=tag(record,2);
    if(!wanted.has(field) || !name)continue;
    labels.set(field,name+' [Remaining]');
    const total=record.tags.find(([k,t])=>k===145 && t===4097)?.[2];
    if(root && typeof total==='number' && Number.isFinite(total))root[field]=String(total);
    const members=record.tags.find(([k,t])=>k===160 && t===2053)?.[2];
    if(typeof members!=='string')continue;
    for(const code of new Set(members.split('|')))centresByMember.set(code,[...(centresByMember.get(code)||[]),field]);
  }
  for(const row of json.activitiesMaterials || []){
    if(!row.OperCode || !(Number(row.Plan)>0))continue;
    for(const field of centresByMember.get(row.MatCode)||[])put(field,row.OperCode,Number(values.get(field)?.get(row.OperCode)||0)+Number(row.Plan));
  }
  const materialCodes = new Set<string>();
  for (const mode of imported.modes) for (const pane of mode.panes) {
    if(pane.query.source==='material')for(const id of pane.query.ids || [])materialCodes.add(id);
  }
  const materials = new Map<string,Map<string,number>>();
  for(const row of json.activitiesMaterials || []){
    if(!materialCodes.has(row.MatCode) || !row.OperCode || row.Plan==null || !Number.isFinite(+row.Plan))continue;
    if(!materials.has(row.MatCode))materials.set(row.MatCode,new Map());
    const plan=materials.get(row.MatCode)!;
    plan.set(row.OperCode,(plan.get(row.OperCode)||0)+Number(row.Plan));
  }
  if(materials.size)imported.materialPlans=Object.fromEntries([...materials].map(([code,plan])=>[code,Object.fromEntries(plan)]));
  const materialRoot=json.mbsCont?.find((r:any)=>r.BSC==='0');
  if(materialRoot?.Code) imported.materialRoot={Code:materialRoot.Code,Name:materialRoot.Name};
  imported.groupFields=Object.fromEntries(groups);
  imported.labels = Object.fromEntries(labels);
  imported.viewLabels=Object.fromEntries([['res',113],['mat',112]].map(([view,kind])=>{
    const dict=layout.tables.find((table:any)=>table.kind===kind)?.dict||[];
    return [view,Object.fromEntries(dict.filter((field:any)=>field.caption && wanted.has(field.code)).map((field:any)=>[field.code,field.caption]))];
  }));
  imported.values = Object.fromEntries([...values].map(([field, map]) => [field, Object.fromEntries(map)]));
  if (!imported.modes.some((m: any) => m.gantt.filters.length || m.gantt.structure && m.gantt.structure !== 'struct_main' || m.panes.length)) return;
  const tables: Table[] = layout.tables;
  const baseline = layout.project?.tags?.find(([key, type]: number[]) => key === 330 && type === 3)?.[2];
  if (baseline && imported.modes.some((m:any)=>m.panes.some((p:any)=>p.query.baseline))) imported.baselineVersion=String(baseline);
  const costComponents=new Map<string,Set<string>>();
  for(const {CentCode,ObjCode,ObjType} of json.costCentersCont || []){
    if(ObjType!=='C' || !CentCode || !ObjCode)continue;
    if(!costComponents.has(CentCode))costComponents.set(CentCode,new Set());
    costComponents.get(CentCode)!.add(ObjCode);
  }
  const plans = savedPlans(tables, groups, wanted, (json.materials||[]).map((x:any)=>x.Code)).map(plan=>{
    const components=plan.centre && costComponents.get(plan.code);
    return components?{...plan,components:[...components]}:plan;
  });
  if (plans.length) imported.plans = plans;
  for (const plan of plans) {
    const field = 's_pln_' + plan.code;
    if (plan.centre && wanted.has(field) && !values.has(field)) imported.values[field] = plan.amounts;
  }
  const codes = json.activities.map((a: any) => String(a.Code));
  const filters = tables.find(t => t.kind === 139)?.records ?? [];
  const paths = new Map();
  const centres = new Map<string, string[]>();
  for (const { CentCode, ObjCode } of json.resCentersCont || []) {
    if (!centres.has(CentCode)) centres.set(CentCode, []);
    centres.get(CentCode)!.push(ObjCode);
  }
  if (json.assigns?.length && imported.modes.some((m:any)=>m.panes.some((p:any)=>p.query.source === 'resource'))) {
    imported.resourceCentres = Object.fromEntries(centres);
    imported.assignmentOrder=assignmentOrder(tables.find(t=>t.kind===113)?.records || [],json.resources || [],json.assigns);
    imported.loads = json.assigns.map(({OperCode,ResCode,Number,NumPlan,WorkLoadSum,Start,Fin,EarlyStart,EarlyFin}:any)=>
      ({OperCode,ResCode,Number,NumPlan,WorkLoadSum,Start,Fin,EarlyStart,EarlyFin}));
  }
  for (const mode of imported.modes) {
    const g = mode.gantt;
    for (const { query } of mode.panes) {
      if(query.source==='resource' && query.owner?.type==='obs'){
        const resources=departmentMembers(tables,query.owner.id,(json.resources || []).map((r:any)=>r.Code));
        if(resources)query.raw={...query.raw,resourceMembers:resources};
      }
      if (query.source === 'resource' && query.ids && query.raw.series.some((s: any) => /^P CenterRes:/.test(s.text))) {
        query.ids = [...new Set(query.ids.flatMap((id: string) => centres.get(id) || [id]))];
      }
    }
    const filter = g.filters[0] && filters.find(row => tag(row, 1) === g.filters[0]);
    if (filter) {
      g.condition = tag(filter, 23);
      g.filterName = tag(filter, 2) || g.filters[0];
    }
    if (!g.structure || g.structure === 'struct_main') continue;
    if (!paths.has(g.structure)) {
      const header = new TextEncoder().encode(g.structure);
      if (header.length > 255) continue;
      const tree = tables.find(t => {
        if (t.kind !== 118 || !t.records.length) return false;
        const blob = t.records.at(-1)!.blob;
        for (let i = 0; i + 6 + header.length <= blob.length; i++) {
          if (blob[i] === 1 && !blob[i+1] && blob[i+2] === 5 && !blob[i+3] && blob[i+4] === header.length && !blob[i+5] &&
              header.every((b, j) => blob[i+6+j] === b)) return true;
        }
        return false;
      });
      paths.set(g.structure, tree && structurePaths(tree.records, codes));
    }
    if (paths.get(g.structure)) g.paths = paths.get(g.structure);
  }
}

export function savedPlans(tables: Table[], groups?: Map<string,Record<string,string>>, wanted?: Set<string>, materials?: string[]) {
  const entries = new Map<number, {code:string; centre:boolean; name:string; materials?:string[]; amounts:Map<string, number>}>();
  for (const table of tables) {
    if (table.kind !== 126 && table.kind !== 130) continue;
    for (const row of table.records) {
      const code = tag(row, 1), { blob } = row;
      const data = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
      for (let i = 4; code && i + 4 <= blob.length; i += 2) {
        const key = data.getUint16(i, true);
        if (table.kind === 130 ? i !== 4 || key >> 8 !== 0x3f :
            key >> 8 !== 0x50 || data.getUint16(i+2,true) !== 1 || i+8 > blob.length || i+8+data.getUint32(i+4,true) !== blob.length) continue;
        const members=table.kind===126 && materials && i>=8 ? indices(blob,4).map(index=>materials[index]) : undefined;
        entries.set(key, {code, centre:table.kind === 126, name:tag(row,2) || code, amounts:new Map(),...(members?.every(Boolean)?{materials:members}:{})});
        break;
      }
    }
  }
  for (const row of tables.find(t => t.kind === 111)?.records || []) {
    const id = tag(row,1);
    for (const [key,type,value] of row.tags) {
      if (id && type === 0x1001 && typeof value === 'number' && Number.isFinite(value)) entries.get(key)?.amounts.set(id,value);
    }
  }
  if(groups && wanted) for (const row of tables.find(t=>t.kind===118)?.records || []) {
    const group=groups.get(tag(row,1));
    if(!group) continue;
    for(const [key,type,value] of row.tags) {
      const plan=entries.get(key);
      if(!plan || type!==0x1001 || typeof value!=='number' || !Number.isFinite(value)) continue;
      const field=(plan.centre?'s_pln_':'c_pln_')+plan.code;
      if(wanted.has(field)) group[field]=String(value);
    }
  }
  return [...entries.values()].filter(p => p.amounts.size).map(p => ({...p, amounts:Object.fromEntries(p.amounts)}));
}

export function structureOnly(json: any) {
  return !!json.project?.Code && !!json.wbsCont?.length && !!json.layouts?.length && !!json.calendars?.length &&
    !json.activities?.length && !json.wbsObjects?.length && !json.links?.length && !json.assignments?.length &&
    !!json._decoder?.errors?.length && json._decoder.errors.every((s:string) => s.startsWith('an activities dictionary was found but no activities table was read'));
}
