import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { importModes } from '../src/io/spiderModes.ts';

const url = new URL('/',process.env.UI_URL);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const source = process.env.SPIDER_VIEW_FILE ? fs.readFileSync(process.env.SPIDER_VIEW_FILE) : null;
const fixtures = ['Code 81 -1 Name 155 -1','Name 195 -1'].map((cols,i)=>({
  Name:'Mode '+i, Source:'<Project><GantAct><Columns2>'+cols+'</Columns2><ScaleUnit>'+(i+1)*3600+'</ScaleUnit><SplitPos0>165</SplitPos0><CurStruct>struct_main</CurStruct></GantAct></Project>'
}));
const layouts = source ? sprjToSpiderJSON(source).layouts : fixtures;
const expected = layouts.filter((r:any)=>['GanttAct','GanttRes','GanttMat'].some(k=>!String(r.f_DoNotShowInTables).split('|').includes(k)));
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:2040,height:1000}});
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    return u.origin===url.origin && !u.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.evaluate(async ({data,modes})=>{
    const a=(window as any).__wsApp;
    if(data){
      const {readSchedule}=await import('/src/io/readSchedule.js');
      const {project,meta}=readSchedule(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),'fixture.sprj');
      const row=await a.projApi.createProject({project,startDate:meta.day0});
      await a.projLoad();
      if(!await a.projOpen(row)) throw Error('Project open failed');
    }else{
      a.project.ext={...a.project.ext,SPMODES:modes};
    }
    a.setState({tab:'gantt',menu:null,tour:-1,importPanel:false});
  },{data:source?.toString('base64'),modes:importModes(fixtures)});
  const picker=page.getByTestId('gantt-pane-mode');
  await picker.waitFor();
  const options=await picker.locator('option[value^="m:"]').evaluateAll(nodes=>nodes.map(o=>[(o as HTMLOptionElement).value,o.textContent]));
  assert.equal(options.length,expected.length);
  let first='',panes=0;
  for(const [i,[id,name]] of [...options,options[0]].entries()){
    const def=expected[i%expected.length];
    assert.ok(name===def.Name.trim(),'File label mismatch at '+i);
    const xml=(k:string)=>def.Source.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1] || '';
    const widths=xml('Columns2').trim().split(/\s+/).filter((_:string,i:number)=>i%3===1).map(Number);
    await picker.selectOption(id!,{force:true});
    await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,id);
    const state=await page.evaluate(()=>{
      const g=(window as any).__wsApp.state.gantt;
      const count=(selector:string)=>document.querySelectorAll(selector).length;
      return {view:g.view,ppd:g.ppd,split:g.paneW,rows:count('[data-gt-table][data-aid]'),groups:count('[data-gkey]'),
        bars:count('[data-gt-chart][data-aid] .gt-bar, [data-gt-chart][data-aid] [data-bar]'),
        res:count('[data-testid="gantt-res-row"]'),mat:count('[data-testid="gantt-mat-mat"]'),
        titles:Array.from(document.querySelectorAll('[data-testid^="gt-head-"]'),el=>el.getAttribute('title')),
        widths:Array.from(document.querySelectorAll('[data-testid^="gt-head-"]'),el=>el.getBoundingClientRect().width),
        charts:count('[data-testid^="gantt-panel-d:"]'),drawn:count('[data-testid^="gantt-panel-d:"] svg path,[data-testid^="gantt-panel-d:"] svg rect'),
        group:document.querySelectorAll('[data-gkey]')[1]?.getAttribute('data-gkey')};
    });
    assert.deepEqual(state.widths,widths);
    assert.ok(state.titles.join(' ')===xml('Columns2').trim().split(/\s+/).filter((_:string,i:number)=>i%3===0).join(' '));
    if(state.charts)assert.ok(state.drawn>=state.charts);
    assert.equal(state.split,+xml('SplitPos0'));
    assert.equal(state.ppd,86400/+xml('ScaleUnit'));
    assert.equal(state.charts,+xml('DiagsNum'));
    const excluded=String(def.f_DoNotShowInTables).split('|');
    const view=!excluded.includes('GanttAct')?'act':!excluded.includes('GanttRes')?'res':'mat';
    assert.equal(state.view,view);
    assert.ok(view==='act' ? state.rows && state.bars || state.groups : state[view]);
    if(!i){first=JSON.stringify(state);assert.ok(state.bars);}
    if(i===options.length)assert.ok(JSON.stringify(state)===first,'Return to first layout');
    else panes+=state.charts;
    console.log(i,view,state.rows,state.groups,state.res,state.mat,state.charts,state.drawn);
  }
  const builtin=await picker.locator('optgroup option:not([value^="m:"])').first().getAttribute('value');
  await picker.selectOption(builtin!,{force:true});
  await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,builtin);
  await picker.selectOption('',{force:true});
  assert.ok(await page.evaluate(()=>{const g=(window as any).__wsApp.state.gantt;return g.view==='act' && !g.layoutId && !g.spiderFields && !g.focus && !g.paneW;}));
  assert.equal(errors.length,0);
  console.log('Passed',expected.length,'modes and',panes,'panes, return, built-in and Standard');
}finally{await browser.close();}
