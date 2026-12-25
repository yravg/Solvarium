import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { idxToCol, colToIdx, xml, readGanttWorkbook, listSheets } from './xlsxGantt.js';
import { parseDefinedNames, patchWorkbookXml, remapNames } from './xlsxNames.js';

const need = (ok,msg) => { if (!ok) throw new Error(msg); };
const cellRef = (row,col) => idxToCol(col) + row;
const range = (r,c,end) => cellRef(r,c)+':'+cellRef(r,end);
const style = cell => Number(cell?.match(/\bs="(\d+)"/)?.[1] || 0);
const value = c => /<(v|f|is)\b/.test(c || '');
const formula = c => /<f\b/.test(c || '');
const textCell = (r,c,s,t) => `<c r="${cellRef(r,c)}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c>`;
const numCell = (r,c,s,v,f) => `<c r="${cellRef(r,c)}" s="${s}">${f?`<f>${xml(f)}</f>`:''}<v>${v}</v></c>`;
const rawRow = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
const rawCell = /<c\b([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g;
const each = (a,b,fn) => { for(let c=a;c<=b;c++) fn(c); };
const changeRef = (x,r,c) => x.replace(/\br="[A-Z]+\d+"/,`r="${cellRef(r,c)}"`);
const calcChain = 'xl/calcChain.xml';

function open(bytes, sheet) {
  const pkg=safeUnzip(bytes), tabs=listSheets(pkg), tab=tabs.find(s=>s.name===sheet);
  need(tab && pkg[tab.path], 'Reopen the original worksheet. The selected tab is missing.');
  need(!Object.keys(pkg).some(k=>/^_xmlsignatures\//i.test(k)), 'Signed workbook. Editing would invalidate the document signature.');
  const sx=strFromU8(pkg[tab.path]), wb=strFromU8(pkg['xl/workbook.xml']);
  need(!/<sheetProtection\b(?![^>]*\bsheet="(?:false|0)")/.test(sx),'Protected sheet. Use an editable template.');
  const grid=readGanttWorkbook(bytes,{sheet}), hdr=grid.dateHeader;
  const rows=new Map(), merges=new Map();
  for (const m of sx.matchAll(rawRow)) {
    const row=Number(m[1].match(/\br="(\d+)"/)?.[1]);
    const cells=new Map();
    for(const x of (m[2]||'').matchAll(rawCell)) {
      const label=x[1].match(/\br="([A-Z]+)\d+"/)?.[1];
      if(label) cells.set(colToIdx(label),x[0]);
    }
    rows.set(row,{attrs:m[1],cells,raw:m[0]});
  }
  for(const m of sx.matchAll(/<mergeCell\b[^>]*?\bref="(([A-Z]+)(\d+):([A-Z]+)(\d+))"[^>]*?\/>/g))
    merges.set(m[1],{c:colToIdx(m[2]),r:+m[3],end:colToIdx(m[4]),last:+m[5],raw:m[0]});
  const at=(r,c)=>rows.get(r)?.cells.get(c);
  const col=d=>{const c=hdr.colOfDate[d];need(c,`The date ${d} falls outside the original date header. Extend the template first.`);return c;};
  return {pkg,tabs,tab,sx,wb,grid,hdr,rows,merges,at,col};
}

function write(t, plans, names) {
  const {pkg,sx,wb,tab,rows,merges,at,hdr}=t, rendered=new Map();
  let recalc=false;
  const newMerges=[];
  for(const plan of plans) {
    const {row:r,clone,clear=[],bars=[],counter,label}=plan;
    need(!rendered.has(r) && rows.has(r) && r>=t.grid.meta.bodyStartRow,`Check destination row ${r}.`);
    const original=rows.get(r), copy=rows.get(clone || r);
    need(copy,`Missing style row ${clone}.`);
    need(!/<extLst\b/.test(original.raw) && (original.raw.match(/<c\b/g)||[]).length===original.cells.size,`Unsupported metadata on row ${r}.`);
    let attrs=original.attrs;
    if (clone) {
      attrs=attrs.replace(/\s(?:hidden|ht|customHeight|s|customFormat|outlineLevel)="[^"]*"/g,'');
      attrs+=(copy.attrs.match(/\s(?:ht|customHeight|s|customFormat|outlineLevel)="[^"]*"/g)||[]).join('');
    }
    const cells=new Map(original.cells), occupied=new Set(), cleared=new Set();
    for(const [a,b] of clear) {
      need(a>=hdr.startCol && b<=hdr.endCol && a<=b,'An edit would change the date header.');
      each(a,b,c=>{
        if(formula(cells.get(c))){ need(counter,`Formula in ${cellRef(r,c)}. Choose a different destination.`);recalc=true; }
        cells.delete(c);cleared.add(c);
      });
    }
    for(const [key,m] of merges) {
      if(m.r>r || m.last<r || !clear.some(([a,b])=>a<=m.end && b>=m.c)) continue;
      need(m.r===m.last && clear.some(([a,b])=>a<=m.c && b>=m.end),`An edit crosses merged range ${key}.`);
      merges.delete(key);
    }
    if(label!=null) {
      need(!formula(at(r,2)),`Row ${r} has a label formula.`);
      cells.set(2,textCell(r,2,style(at(clone||r,2)),label));
    }
    for(const b of bars) {
      const {c,end,from}=b, width=end-c+1;
      need(c>=hdr.startCol && end<=hdr.endCol && width>=1,'Bar outside the date range.');
      need(![...merges.values()].some(m=>m.r<=r && m.last>=r && c<=m.end && end>=m.c),`An existing merge overlaps ${range(r,c,end)}.`);
      each(c,end,k=>{
        const ref=cellRef(r,k);
        need(!occupied.has(k) && !value(cells.get(k)),`Collision at ${ref}. The existing value was not overwritten.`);
        occupied.add(k);
        const i=k-c, n=from.end-from.c+1;
        const offset=i===0?0:k===end?n-1:Math.min(i,Math.max(0,n-2));
        const source=at(from.row,from.c+offset), first=at(from.row,from.c);
        const s=b.xf ?? style(source || first);
        if(counter) {
          const v=(b.first || 1)+i;
          cells.set(k,numCell(r,k,s,v,i?cellRef(r,k-1)+'+1':null));
          if(i)recalc=true;
        } else if(!i && b.text!=null) cells.set(k,textCell(r,k,s,b.text));
        else if(!i) {
          need(first && !formula(first),`Cannot move a formula or missing bar from ${cellRef(from.row,from.c)}.`);
          cells.set(k,changeRef(first,r,k));
        } else if(!source && b.merge) cells.delete(k);
        else if(source && !value(source) && b.xf==null) cells.set(k,changeRef(source,r,k));
        else cells.set(k,`<c r="${ref}" s="${s}"/>`);
      });
      if(b.merge && width>1) newMerges.push(range(r,c,end));
    }
    if(counter) {
      const total=bars.reduce((v,b)=>v+b.end-b.c+1,0), anchor=at(clone||r,2);
      const f=anchor?.match(/<f[^>]*>([^<]+)<\/f>/)?.[1];
      const count=f?.match(/^(COUNTA?)\(\$?([A-Z]+)\$?\d+:\$?([A-Z]+)\$?\d+\)$/i);
      need(!formula(anchor)||count,`Row ${r} uses a custom total. Keep the original and review its formula.`);
      if(count)need(bars.every(b=>b.c>=colToIdx(count[2])&&b.end<=colToIdx(count[3])),`The original total on row ${r} misses some new dates.`);
      const expr=count?`${count[1]}(${count[2]}${r}:${count[3]}${r})`:null;
      if(formula(at(r,2)) || expr)recalc=true;
      if(plan.emptyTotal) cells.set(2,`<c r="B${r}" s="${style(anchor)}"/>`);
      else cells.set(2,numCell(r,2,style(anchor),total,expr));
    }
    const body=[...cells].sort(([a],[b])=>a-b).map(([,raw])=>raw).join('');
    rendered.set(r,`<row${attrs}>${body}</row>`);
  }
  let out=sx.replace(rawRow,(x,a)=>rendered.get(Number(a.match(/\br="(\d+)"/)?.[1])) || x);
  const refs=[...[...merges.values()].map(m=>m.raw),...newMerges.map(k=>`<mergeCell ref="${k}"/>`)];
  const mergeText=refs.length?`<mergeCells count="${refs.length}">${refs.join('')}</mergeCells>`:'';
  if(/<mergeCells\b/.test(out))out=out.replace(/<mergeCells\b[^>]*>[\s\S]*?<\/mergeCells>/,()=>mergeText);
  else if(refs.length)out=out.replace(/<\/(?:sheetData|sheetCalcPr|sheetProtection|protectedRanges|scenarios|autoFilter|sortState|dataConsolidate|customSheetViews)>(?![\s\S]*<\/(?:sheetCalcPr|sheetProtection|protectedRanges|scenarios|autoFilter|sortState|dataConsolidate|customSheetViews)>)/,x=>x+mergeText);
  pkg[tab.path]=strToU8(out);
  if (names?.moved || recalc) {
    const updated=names?.moved ? patchWorkbookXml(wb,names.names.map(n=>n.ref)) : wb.replace(/<calcPr\b([^>]*?)\/>/,(_,a)=>`<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/,'')} fullCalcOnLoad="1"/>`);
    pkg['xl/workbook.xml']=strToU8(updated);
    if(pkg[calcChain]) {
      delete pkg[calcChain];
      for(const k of ['[Content_Types].xml','xl/_rels/workbook.xml.rels'])pkg[k]=strToU8(strFromU8(pkg[k]).replace(/<(?:Override|Relationship)\b[^>]*(?:PartName|Target)="[^"]*calcChain\.xml"[^>]*\/>/g,''));
    }
  }
  return zipSync(pkg,{level:4,mtime:new Date(2000,0,1)});
}

export function templateCopy(bytes,src,run,spare={}) {
  need(src.layout==='gantt','This worksheet has no daily Gantt grid. Keep the original file; no simplified substitute was created.');
  need(!run.blockers.length && !src.mismatches.length && !src.unchecked.length,'Resolve date and resource checks before exporting the workbook.');
  const sheet=src.meta.sheetName, source=src.meta.asPlanned;
  const tasks=run.rows.filter(r=>source[r.id]?.row);
  need(tasks.length===src.matched && tasks.length>0,'Not every activity maps to a source cell.');
  if(!tasks.some(r=>r.moved || !r.a.req?.[source[r.id].vessel] || Object.keys(r.a.req).length!==1))return {bytes:bytes.slice(),verified:tasks.length,rows:[],locations:{}};
  const t=open(bytes,sheet), rowMap=new Map(), touched=new Set(), locations={}, spans=[], oldSpans=[], newSpans=[];
  const groups=new Map(t.grid.rows.filter(x=>x.kind==='vessel').map(x=>[x.row,x]));
  need(t.grid.meta.styleSignature===src.meta.styleSignature,'Source styles changed. Reopen the workbook.');
  for(const {id} of tasks)rowMap.set(source[id].vessel,source[id].row);
  const originalRows=new Set(rowMap.values()), added=new Map();
  for(const r of tasks) {
    const p=source[r.id], ids=Object.keys(r.a.req).filter(k=>r.a.req[k]>0);
    need(ids.length===1,'A bar with multiple assignments cannot be placed on one source row.');
    const key=ids[0], orig=groups.get(p.row)?.spans.find(s=>s.col===t.col(p.start) && s.colEnd===t.col(p.end));
    need(orig && orig.xf===p.xf && orig.label===src.base.index.get(r.id).a.name,`The source cell for ${r.id} changed. Reopen the original.`);
    if(!rowMap.has(key)) {
      const row=Number(spare[key]);
      need(Number.isInteger(row)&&!originalRows.has(row)&&![...rowMap.values()].includes(row),`Choose an empty spare row for ${key}.`);
      const hasCounter=groups.get(p.row).counter?.row===p.row+1;
      for(const n of hasCounter?[row,row+1]:[row]) {
        const cells=t.rows.get(n)?.cells;
        need(cells && n>=t.grid.meta.bodyStartRow && ![...cells.values()].some(value) && ![...t.merges.values()].some(m=>m.r<=n&&m.last>=n),`Row ${n} must be empty and free of merges or formulas.`);
      }
      added.set(row,{clone:p.row,label:run.project.resources.find(a=>a.id===key).name,hasCounter});rowMap.set(key,row);
    }
    const row=rowMap.get(key), c=t.col(r.start), end=t.col(r.end);
    const from={row:p.row,c:orig.col,end:orig.colEnd};
    if(r.moved || row!==p.row){touched.add(row);touched.add(p.row);}
    locations[r.id]=row;
    spans.push({row,c,end,from,merge:orig.merged,textExpected:orig.label,xfExpected:orig.xf,id:r.id});
    oldSpans.push({key:r.id,row:p.row,col:from.c,colEnd:from.end});newSpans.push({key:r.id,row,col:c,colEnd:end});
  }
  const names=remapNames({names:parseDefinedNames(t.wb),sheet,oldSpans,newSpans});
  need(!names.orphans.length,'A named cell would lose its activity.');
  const plans=[];
  for(const row of touched) {
    const group=groups.get(row), extra=added.get(row), bars=spans.filter(b=>b.row===row).sort((a,b)=>a.c-b.c);
    const clear=(group?.spans||[]).map(s=>[s.col,s.colEnd]);
    plans.push({row,clear,bars,...extra});
    const counter=t.grid.rows.find(a=>a.row===row+1 && a.kind==='counter')?.counter;
    if(!counter && !extra?.hasCounter)continue;
    if(counter) {
      const covered=new Set();for(const [a,b] of clear)each(a,b,k=>covered.add(k));
      need(counter.counted===covered.size && counter.runs.every(s=>{let ok=true;each(t.col(s.start),t.col(s.end),k=>{if(!covered.has(k))ok=false;});return ok;}),`Row ${row+1} counts different days from its bars. Check that counter first.`);
      for(const k of covered) {
        const raw=t.at(row+1,k), expr=raw?.match(/<f\b[^>]*>([^<]*)<\/f>/)?.[1];
        need(!formula(raw) || (expr?/^\$?[A-Z]+\$?\d+\+1$/.test(expr):/<f\b[^>]*t="shared"/.test(raw)),`Custom counter formula in ${cellRef(row+1,k)}.`);
      }
    }
    plans.push({row:row+1,clone:extra?extra.clone+1:null,clear,counter:true,bars:bars.map(b=>({...b,from:{...b.from,row:b.from.row+1},merge:false}))});
  }
  const output=write(t,plans,names), checked=readGanttWorkbook(output,{sheet});
  const actual=checked.rows.filter(x=>x.kind==='vessel').flatMap(x=>x.spans.map(s=>({...s,row:x.row})));
  need(actual.length===tasks.length,'The exported bar count differs from the source. No workbook was saved.');
  const index=new Map(actual.map(s=>[cellRef(s.row,s.col),s]));
  for(const b of spans) {
    const back=index.get(cellRef(b.row,b.c));
    need(back && back.colEnd===b.end && back.xf===b.xfExpected && back.label===b.textExpected,`The original format did not round-trip at ${cellRef(b.row,b.c)}. Check neighbouring bars.`);
  }
  return {bytes:output,verified:actual.length,rows:plans.map(p=>p.row),locations};
}
