import { reportHtml } from './plannerChart.js';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../safeZip.js';
import { addDays } from '../xlsxGantt.js';
import { templateCopy } from '../whatIfTemplate.js';
import { encodeSlvDocument, decodeSlvDocument } from '../slvFormat.js';
import { projectToXER, parseXER } from '../xer.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { compareGrid, need, record, replay, solve, stable, version } from './model.js';
import { stylePage, templateFor, design } from '../../../public/assets/reviewThemes.js';
import { pagesFor, briefFor } from './pages.js';
import { presentation } from './presentation.js';
import { reviewPdf } from './pdf.js';

const zip=files=>zipSync(files,{level:5,mtime:new Date(2000,0,1)});
const binary=v=>typeof v==='string'?strToU8(v):v;
export const maxBytes=96*1024*1024;
export async function digest(bytes){
  need(globalThis.crypto?.subtle,'Use the secure desk or local viewer to verify a case.');
  const value=await globalThis.crypto.subtle.digest('SHA-256',binary(bytes));
  return Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('');
}
const hashFiles=async files=>Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key,bytes])=>[key,{bytes:bytes.length,sha256:await digest(bytes)}])));
const native=(plan,day0)=>{
  const {p,s,res}=plan;
  const extra={extensions:{scenarioPlan:{version,mode:s.mode,order:s.order,level:s.level,day0,S:res.S,F:res.F}}};
  const bytes=encodeSlvDocument(p,extra,{portable:true}).bytes;
  const read=decodeSlvDocument(bytes);
  need(read.meta.day0===day0,'The native start date changed.');
  const r=solve(read.project,s,day0).res;
  compareGrid(read.project,r,{name:plan.name,span:res.makespan,shown:p.activities.map(a=>[a.id,res.S[a.id],res.F[a.id]])});
  return bytes;
};
function exchange({p,res,cpm},day0){
  const text=projectToXER(p,res,{start:day0,cpm,portable:true,keepDates:res.mode==='airl'||res.mode==='spider-rsc'}).replace(/^(ERMHDR\t[^\t]+\t)[^\t]+/,(_,prefix)=>prefix+day0);
  const tasks=parseXER(text).tables.TASK?.rows || [];
  const index=new Map(tasks.map(row=>[row.task_code,row]));
  need(index.size===p.activities.length && p.activities.every(a=>{
    const t=index.get(a.id);
    return t && t.early_start_date.slice(0,10)===addDays(day0,res.S[a.id]) && t.early_end_date.slice(0,10)===addDays(day0,Math.max(0,res.F[a.id]-(a.dur>0?1:0)));
  }),'The XER date check failed. No schedule was released.');
  return strToU8(text);
}
const table=(name,rows)=>({name,rows,fills:Object.fromEntries(rows[0].map((_,i)=>['0,'+i,'#C7ECE1'])),page:'A4'});
function register({base,plans,notes,day0,target,deadline}){
  const summary=[['Plan','Calculation','Start origin','Finish','Finish change (days)','Moved','Added','Removed','Watch ID','Watch finish','Deadline','Margin (days)','Findings']];
  const rows=[['Plan','ID','Activity','Reference start','Reference finish','Start','Finish','Start change (days)','Finish change (days)','Working duration','CPM critical','Resources','Input changes']];
  const checks=[['Plan','Type','Detail'],...notes.map(n=>['All','Basis',n])];
  for(const x of [base,...plans]){
    summary.push([x.name,x.engine,day0,x.finish,x.delta,x.changed.length,x.rows.filter(r=>!r.old && x!==base).length,x.removed.length,target,x.index.get(target)?.end,deadline,x.margin,x.findings.length]);
    for(const r of x.rows)rows.push([x.name,r.id,r.name,r.old?.start,r.old?.end,r.start,r.end,r.old?r.startDelta:null,r.old?r.delta:null,r.dur,r.critical?'Yes':'No',Object.keys(r.a.req || {}).join(', '),r.changes]);
    for(const r of x.removed)rows.push([x.name,r.id,r.name,r.start,r.end,null,null,null,null,null,null,null,'Removed']);
    for(const c of x.changes)checks.push([x.name,'Change',c]);
    for(const c of x.findings)checks.push([x.name,'Review',c]);
    if(x.s.note)checks.push([x.name,'Case note',x.s.note]);
  }
  return writeXlsx([table('Comparison',summary),table('Activity dates',rows),table('Basis and checks',checks)]);
}
async function render(input,glyphs,template='original',layout=design.version){
  need(layout===design.version||layout===null,'Unsupported layout version.');
  need(templateFor(template),'Unsupported presentation template.');
  const slides=(m,key)=>pagesFor(m,key,layout?template:null).map((p,i)=>p.template?p:stylePage(p,template,i));
  const model=await replay(input),{plans,src,day0}=model;
  const id=await digest(stable(input)),files={},lab=input.lab;
  const source=lab?.workbook?Uint8Array.from(atob(lab.workbook),c=>c.charCodeAt(0)):null;
  if(source)need(['xlsx','xlsm'].includes(lab.ext) && source.length<=50*1024*1024,'Invalid source workbook.');
  let size=0;
  const add=(k,b)=>{files[k]=binary(b);size+=files[k].length;need(size<=225*1024*1024,'This pack is too large. Deliver fewer cases at once.');};
  for(const [i,p] of plans.entries()){
    const dir=String(i+1).padStart(2,'0')+'/';
    add(dir+'plan.slv',native(p,day0));
    add(dir+'plan.xer',exchange(p,day0));
    if(source){
      const copy=templateCopy(source,src,p.labRun,p.s.spare);
      add(dir+'original-layout.'+lab.ext,copy.bytes);
      p.verified=copy.verified;
    }
  }
  const captured={};
  if(plans.length>1)for(const [i,plan] of plans.entries()){
    const dir=String(i+1).padStart(2,'0')+'/';
    const single={...model,position:i,plans:[plan]},deck=slides(single,id),text=briefFor(single,deck,id);
    const copy=reviewPdf(deck,glyphs);
    Object.assign(captured,copy.glyphs);
    add(dir+'review.html',presentation(deck,model.title,text));add(dir+'review.pdf',copy.bytes);add(dir+'brief.txt',text);
  }
  const pages=slides(model,id),brief=briefFor(model,pages,id);
  const pdf=reviewPdf(pages,glyphs);
  const html=presentation(pages,model.title,brief);
  add('review.html',html);add('review.pdf',pdf.bytes);add('brief.txt',brief);add('dates.xlsx',register(model));
  if(layout){
    add('schedule.html',reportHtml(plans,template,model.title+'   /   '+id.slice(0,12)+'   /   Model dates, not approval'));
    add('design-tokens.json',JSON.stringify(design,null,2));
  }
  const expected=await hashFiles(files);
  const payload={input,...(layout?{layout}:{}),...(template==='original'?{}:{template}),glyphs:{...captured,...pdf.glyphs},expected};
  const checksum=await digest(stable(payload));
  add('case.json',stable({...payload,checksum}));
  need(files['case.json'].length<=maxBytes,'The saved inputs exceed the replay limit. Select fewer cases.');
  add('manifest.json',JSON.stringify({version,id,algorithm:'SHA-256',files:{...expected,'case.json':{bytes:files['case.json'].length,sha256:await digest(files['case.json'])}}},null,2));
  const bytes=zip(files);
  need(bytes.length<=maxBytes,'The ZIP exceeds the replay limit. Select fewer cases.');
  return {id,bytes,files,html,brief,pages,model,source,template};
}
export const buildPack=spec=>render(record(spec),undefined,spec.template);
export const restylePack=(result,template)=>render(result.model.input,undefined,template);
export async function rebuildPack(value){
  const bytes=value instanceof Uint8Array?value:new Uint8Array(value);
  need(bytes.length>0 && bytes.length<=maxBytes,'Select a valid case.json or scenario ZIP up to 96 MB.');
  const archive=bytes[0]===80 && bytes[1]===75;
  const raw=archive?safeUnzip(bytes,{filter:f=>f.name==='case.json',maxEntryMB:96,maxMB:96})['case.json']:bytes;
  need(raw,'No case.json in this ZIP. Use a complete scenario pack.');
  let saved;
  try{saved=JSON.parse(strFromU8(raw));}catch{throw new Error('This is not a valid saved case.');}
  need(saved?.input?.version===version,'Use a supported Solvarium case.json or scenario ZIP.');
  const {checksum,...payload}=saved;
  need(checksum===await digest(stable(payload)),'Saved inputs changed. Check the original case.');
  const out=await render(saved.input,saved.glyphs,saved.template,saved.layout??null);
  need(await digest(raw)===await digest(out.files['case.json']),'A calculation or output changed. This build does not match the saved case.');
  if(archive)need(await digest(bytes)===await digest(out.bytes),'Package bytes changed. Rebuild from a trusted case.json instead.');
  return out;
}
