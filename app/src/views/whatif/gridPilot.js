import { openMessage, trusted, parse } from '../../workspace/logic/gridcraftBridge.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { templateCopy } from '../../io/whatIfTemplate.js';
import { readBack, sourceCells, trialResult } from './agentTasks.js';
import { daysBetween, idxToCol, colToIdx } from '../../io/xlsxGantt.js';

const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
function connect(frame,signal,L) {
  return new Promise((resolve,reject)=>{
    const end=error=>{
      clearTimeout(timer);window.removeEventListener('message',onMessage);signal.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve(frame.contentWindow.gridcraft);
    };
    const cancel=()=>end(signal.reason);
    const timer=setTimeout(()=>end(new Error(L.missing)),40000);
    function onMessage(e) {
      if(!trusted(e,frame.contentWindow,location.origin))return;
      const m=parse(e.data);
      if(m?.type==='failed')end(new Error(m.error || L.missing));
      if(m?.type==='ready')end(frame.contentWindow.gridcraft?.request?null:new Error(L.missing));
    }
    window.addEventListener('message',onMessage);
    signal.addEventListener('abort',cancel,{once:true});
    frame.src='/gridcraft/index.html?host=parent&chrome=none';
  });
}

export async function driveAgent({frame,signal,control,paint,record,task,L}) {
  const {plan,letter,src,run,edits,book,copy,spare,target}=task;
  const gantt=!!copy, selected=run.index.get(plan.op.id), sheet=src.meta.sheetName;
  const gate=async()=>{
    signal.throwIfAborted();
    while(control.current.paused || document.hidden){await delay(70);signal.throwIfAborted();}
  };
  const wait=async(ms=0)=>{await gate();if(ms)await delay(ms);await gate();};
  const pace=async()=>wait(740/control.current.speed);
  const step=async text=>{await gate();record(text);};
  await step(L.start);
  const gc=await connect(frame,signal,L);
  let title,tab,warning=false;
  const cmd=async(key,args)=>{await gate();return gc.execute(key,args);};
  const inspect=async()=>{await gate();return gc.docInspect();};
  const verify=async()=>{
    const doc=await inspect();
    if(doc.title!==title || doc.sheets[doc.activeSheet]?.name!==tab)throw new Error('GridCraft switched workbook or sheet. Nothing was applied.');
    return doc;
  };
  const load=async(bytes,filename,name)=>{
    await gate();paint(null);title=filename;tab=name;
    const buf=bytes.slice();frame.contentWindow.postMessage(openMessage(title,buf),location.origin,[buf.buffer]);
    let loaded=false;
    for(let i=0;i<110;i++){
      await wait(95);
      const ui=await gc.uiInspect();
      const here=ui.documents?.[ui.activeDocument]?.title===title;
      if(ui.message?.text){
        const lines=ui.message.text.split(/\n+/).map(s=>s.trim()).filter(Boolean);
        const displayOnly=lines.length>0 && lines.every(s=>/^(?:shared strings: \d+ phonetic readings were dropped|grouped shapes are not supported and were skipped|\d+ additional import warnings\.$)/i.test(s));
        if(!here || !gantt || !displayOnly || ui.dialog || ui.message.title!=='GridCraft')throw new Error(ui.message.text);
        warning=true;await step(L.displayNotice+' '+ui.message.text);await gate();await gc.request('ui.message.dismiss',{});continue;
      }
      if(here && ui.grid){loaded=true;break;}
    }
    if(!loaded)throw new Error('The expected workbook did not open in GridCraft.');
    const d=await inspect();
    if(d.sheets[d.activeSheet]?.name!==tab)await cmd('sheet.activate',{sheet:tab});
    const opened=await verify();
    if(gantt && tab===sheet){
      const surface=await gc.uiInspect(), sh=opened.sheets[opened.activeSheet];
      const [, ,width,height]=surface.grid;
      if(sh.freeze?.some(Boolean)){
        const zoom=Math.min(sh.zoom || 100,Math.max(20,Math.floor(height/5.25)),Math.max(28,Math.floor(width/6)));
        if(zoom!==(sh.zoom || 100)){await cmd('view.zoom',{percent:zoom});await wait(160);}
      }
    }
  };
  const visit=async(cell,text,expect,write=false)=>{
    await verify();
    if(gantt && tab===sheet){
      const [,col,row]=/^([A-Z]+)(\d+)$/.exec(cell), n=colToIdx(col);
      if(n>15){
        const right=idxToCol(Math.min(16384,n+Math.min(14,Math.floor(frame.clientWidth/45))))+row;
        await cmd('edit.goTo',{reference:right,record:false});await wait(160);
      }
    }
    await cmd('edit.goTo',{reference:cell,record:false});
    await wait(160);
    let ui=await gc.uiInspect();
    for(let i=0;i<5;i++){
      await wait(55);const next=await gc.uiInspect();
      const settled=ui.scroll?.every((v,k)=>Math.abs(v-next.scroll[k])<.5) && ui.grid?.every((v,k)=>v===next.grid?.[k]);
      ui=next;if(settled)break;
    }
    if(!ui.grid || ui.editor || ui.dialog || ui.backstage || ui.message)throw new Error('GridCraft is not ready for a cell click.');
    const [x,y,w,h]=ui.grid;
    await gate();
    const point=await gc.request('ui.cell.click',{cell});
    if(!(point.x>=x && point.x<=x+w && point.y>=y && point.y<=y+h))throw new Error(`Cell ${cell} is not visible. Enlarge the pane and run again.`);
    await wait(100);
    const doc=await verify();
    if(doc.activeCell!==cell)throw new Error(`Expected ${cell}, selected ${doc.activeCell}. No write made.`);
    const [width,height]=ui.window;
    paint({x:point.x/width,y:point.y/height,px:point.x*frame.clientWidth/width,py:point.y*frame.clientHeight/height,cell,tab});
    if(write){
      if(tab!==scratch || !['B3','B4','B5'].includes(cell)||!Number.isSafeInteger(expect))throw new Error('Only numeric trial cells may be edited.');
      await wait(190/control.current.speed);
      if((await verify()).activeCell!==cell)throw new Error('Selection changed before input.');
      await cmd('cell.set',{cell,input:String(expect)});
    }
    await gate();
    const data=await gc.request('cell.get',{cell});
    const value=readBack(data,cell,expect);
    await step(`${text} · ${tab}!${cell} · ${value}`);
    await pace();return value;
  };
  const scratch='Trial '+letter;
  await step(L.opening);
  const macro=/\.xlsm$/i.test(book?.name || '');
  const ext=macro?'.xlsm':'.xlsx';
  const grid=gantt?sourceCells(copy.bytes,src):null;
  if(gantt){
    await load(copy.bytes,'Working '+letter+ext,sheet);
    const origin=grid(selected,copy.locations);
    await visit(origin.cell,L.inspect,origin.label);
    const prior=run.index.get(plan.spec.from || selected.a.preds[0]?.id);
    if(prior && src.meta.asPlanned[prior.id]?.row){
      const before=grid(prior,copy.locations);
      await visit(before.cell,L.link,before.label);
    }
  }
  await step(L.separate);
  const op=plan.spec.kind==='duration'?L.days:task.lagLabel;
  const base=getComputedStyle(frame), tint=base.getPropertyValue('--p6c-sel-bg').trim();
  const scratchBook=writeXlsx([{name:scratch,fills:{'0,0':tint,'0,1':tint,'2,1':tint},rows:[[L.agent+' '+letter,L.trial],[L.activity,selected.a.name],[op],[L.impact],[L.moved],[L.before,run.finish]]}]);
  await load(scratchBook,'Trial '+letter+'.xlsx',scratch);
  await cmd('home.columnWidth',{cols:'A:A',width:171});await cmd('home.columnWidth',{cols:'B:B',width:220});
  await cmd('home.rowHeight',{rows:'1:6',height:32});await cmd('home.bold',{range:'A1:B1',on:true});
  await cmd('home.bold',{range:'B3:B5',on:true});
  if(!gantt)await visit('B2',L.inspect,selected.a.name);
  const numeric=await visit('B3',L.writing,plan.n,true);
  await step(L.solve);
  const opWithInput={...plan.op,[plan.op.kind==='duration'?'days':'lag']:numeric};
  const result=trialResult(src,edits,{...plan,op:opWithInput},target);
  const change=daysBetween(run.finish,result.run.finish);
  await visit('B4',L.impact,change,true);
  await visit('B5',L.moved,result.moved,true);
  let verified=0;
  if(gantt){
    await step(L.result);
    const outcome=templateCopy(book.bytes,src,result.run,spare);
    const after=sourceCells(outcome.bytes,src);
    await load(outcome.bytes,'Scenario '+letter+ext,sheet);
    const bar=after(result.item,outcome.locations);
    await visit(bar.cell,L.place,bar.label);
    const follow=run.rows.find(r=>r.a.preds.some(p=>p.id===selected.id) && r.id!==result.watch.id && src.meta.asPlanned[r.id]?.row);
    if(follow){const next=after(result.run.index.get(follow.id),outcome.locations);await visit(next.cell,L.feedback,next.label);}
    if(result.watch.id!==selected.id && src.meta.asPlanned[result.watch.id]?.row){
      const focus=after(result.watch,outcome.locations);await visit(focus.cell,L.follow,focus.label);
    }
    verified=outcome.verified;
  }
  await gate();await verify();await step(`${L.confirmed} · ${result.run.finish}`);
  return {...result,verified,change,warning,name:`${L.agent} ${letter} · ${selected.id} · ${task.fieldLabel} ${plan.value}`};
}
