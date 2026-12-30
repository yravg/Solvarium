import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import { chromium } from 'playwright';
import { sprjAccess, sprjToSpiderJSON } from '../src/io/sprj.js';
import { importModes } from '../src/io/spiderModes.ts';
import { pdfToText } from '../src/io/pdfText.ts';

const url = new URL('/',process.env.UI_URL);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const source = process.env.SPIDER_VIEW_FILE ? fs.readFileSync(process.env.SPIDER_VIEW_FILE) : null;
if (source && sprjAccess(source)) throw Error('Use the normal interactive login for protected files');
const fixtures = ['Code 81 -1 Name 155 -1','COMPRESSION 43 -1 Name 195 -1','Code 81 -1 Name 120 -1'].map((cols,i)=>({
  Name:'Mode '+i, Source:'<Project><GantAct><VisObjStyle>'+(i===1?0:i===2?0x40000000:0x80000000)+'</VisObjStyle><Columns2>'+cols+'</Columns2><ScaleUnit>'+(i+1)*3600+'</ScaleUnit><SplitPos0>165</SplitPos0>'+(i===1?'':'<SplitPos1>'+(i===2?173:302)+'</SplitPos1><ColBound>1</ColBound>')+'<CurStruct>struct_main</CurStruct></GantAct></Project>'
}));
const layouts = source ? sprjToSpiderJSON(source).layouts : fixtures;
const expected = layouts.filter((r:any)=>['GanttAct','GanttRes','GanttMat'].some(k=>!String(r.f_DoNotShowInTables).split('|').includes(k)));
const downloads=await mkdtemp(join(tmpdir(),'solv-diagram-download-'));
const browser = await chromium.launch({executablePath:process.env.CHROME,downloadsPath:downloads});
try {
  const page = await browser.newPage({viewport:{width:2040,height:960},deviceScaleFactor:Number(process.env.SPIDER_TEST_DPR || '1')});
  const errors:string[] = [];
  page.on('console',m=>{if(/same key|duplicate key/i.test(m.text()))errors.push(m.text())});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    return u.origin===url.origin && !u.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.getByTestId('planner-checklist-min').click();
  await page.mouse.move(0,0);
  await page.evaluate(async ({data,modes})=>{
    const {engineApi}=await import('/src/engine/engineApi.js');
    if(!await engineApi.load())throw Error('Engine WASM did not initialize');
    const a=(window as any).__wsApp;
    if(data){
      const {readSchedule}=await import('/src/io/readSchedule.js');
      const {project,meta}=readSchedule(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),'fixture.sprj');
      a.finishImport('SPJ','fixture.sprj',project,meta,null,{toProject:true});
      if(!await a._filing) throw Error('Project filing failed');
    }else{
      const project=structuredClone(a.project);
      const duplicate=project.activities.find((a:any)=>a.preds?.length);
      duplicate.name="Long synthetic row name ".repeat(8);
      duplicate.preds.push({...duplicate.preds[0]});
      project.spiderSource={project:{Code:'fixture'},activities:[{Code:duplicate.id,StartDir:'01/01/26  08:00:00'}],fileRows:{
        costCenters:[{Code:'expense',Name:'Expenses'}],activitiesCenters:[{CentCode:'expense',OperCode:duplicate.id,Total:120}]}};
      project.ext={...project.ext,SPMODES:modes};
      a.finishImport('SPJ','fixture.sprj',project,{warnings:[]},null,{preview:true});
      if(!await a._filing) throw Error('Local view filing failed');
    }
    a.setState({tab:'gantt',menu:null,tour:-1,importPanel:false});
  },{data:source?.toString('base64'),modes:importModes(fixtures)});
  const picker=page.getByTestId('gantt-pane-mode');
  const details=page.getByTestId('bp-panel');
  const hadDetails=await details.isVisible();
  await picker.waitFor();
  const options=await picker.locator('option[value^="m:"]').evaluateAll(nodes=>nodes.map(o=>[(o as HTMLOptionElement).value,o.textContent]));
  assert.equal(options.length,expected.length);
  let first='',panes=0,matched=0;
  for(const [i,[id,name]] of [...options,options[0]].entries()){
    const def=expected[i%expected.length];
    assert.ok(name===def.Name.trim(),'File label mismatch at '+i);
    const xml=(k:string)=>def.Source.match(new RegExp('<'+k+'>(.*?)</'+k+'>'))?.[1] || '';
    const widths=xml('Columns2').trim().split(/\s+/).filter((_:string,i:number)=>i%3===1).map(Number);
    await picker.selectOption(id!,{force:true});
    await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,id);
    if(!source && i===1){
      const lines=await page.getByTestId('saved-heading-line').evaluateAll(nodes=>nodes.map(e=>[e.textContent,e.scrollWidth<=e.clientWidth,getComputedStyle(e).textOverflow]));
      assert.ok(lines.length>1 && lines.every(([,fits,clip])=>fits && clip==='clip'));
      assert.equal(lines.map(([text])=>text).join(''),'COMPRESSION');
    }
    if(!source && i===0){
      const marker=page.getByTestId('saved-start-marker').first();
      assert.equal(await marker.count(),1);
      const geometry=()=>marker.evaluate(el=>{
        const rect=el.getBoundingClientRect(),row=el.closest('[data-gt-chart]')!.getBoundingClientRect();
        return [rect.width,rect.height,rect.bottom-row.bottom,getComputedStyle(el.querySelector('path')!).fill];
      });
      assert.deepEqual(await geometry(),[11,6,1,'rgb(255, 255, 0)']);
      const pixels=await marker.evaluate(async el=>{
        const image=new Image();
        image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(el).replace(/ style="[^"]*"/, ''));
        await image.decode();
        const canvas=document.createElement('canvas');
        const ctx=canvas.getContext('2d')!;
        ctx.drawImage(image,0,0);
        const rgba=ctx.getImageData(0,0,11,6).data;
        return Array.from({length:6},(_,y)=>Array.from({length:11},(_,x)=>{
          const i=(y*11+x)*4;
          if(!rgba[i+3])return '.';
          if(rgba[i+3]!==255||rgba[i+2]!==0)return '?';
          return rgba[i]===255&&rgba[i+1]===255?'Y':rgba[i]===0&&rgba[i+1]===0?'#':'?';
        }).join(''));
      });
      assert.deepEqual(pixels,['.....#.....','....#Y#....','...#YYY#...','..#YYYYY#..','.#YYYYYYY#.','###########']);
      const clipped=await page.locator('[data-testid="gt-cell-name"]').evaluateAll(nodes=>nodes.some(cell=>{
        const inner=cell.firstElementChild;
        if(!inner||inner.scrollWidth<=inner.clientWidth)return false;
        return getComputedStyle(inner).textOverflow==='clip'&&getComputedStyle(inner).overflow==='hidden'
          &&cell.getBoundingClientRect().right-inner.getBoundingClientRect().right>=3&&cell.title===inner.textContent;
      }));
      assert.ok(clipped,'Long names must stop before the saved column divider and retain the full title');
      const rules=await page.getByTestId('gantt-chart-bg').evaluate(bg=>{
        const table=bg.parentElement!.querySelector('[role=gridcell][data-gt-table]')!;
        return [getComputedStyle(table).borderTop, getComputedStyle(bg).backgroundPositionY,
          table.getBoundingClientRect().top-bg.getBoundingClientRect().top];
      });
      assert.deepEqual(rules,['1px solid rgb(204, 204, 204)','52px',51]);
    }
    if(Number(xml('ColBound'))>0 && Number(xml('SplitPos1'))>Number(xml('SplitPos0'))){
      const rail=page.getByTestId('saved-chart-scroll'), main=page.getByTestId('gantt-scroll');
      assert.equal(await rail.evaluate(e=>e.parentElement!.offsetHeight),18);
      if(!source && i===0){
        const pill=page.getByTestId('planner-checklist-pill');
        await pill.waitFor({state:'visible'});
        const railBox=await rail.boundingBox(), pillBox=await pill.boundingBox();
        assert.ok(railBox && pillBox && pillBox.y>=railBox.y+railBox.height,'Checklist covers saved chart scroll');
        assert.match(await rail.evaluate(e=>getComputedStyle(e,'::-webkit-scrollbar-thumb').backgroundSize),/2px$/);
        const distance=await rail.evaluate(e=>e.scrollWidth-e.clientWidth);
        assert.ok(distance>0);
        await rail.evaluate(e=>e.scrollLeft=e.scrollWidth);
        await page.waitForFunction(x=>document.querySelector('[data-testid=gantt-scroll]')!.scrollLeft===x,distance);
        await main.evaluate(e=>e.scrollLeft=0);
        await page.waitForFunction(()=>document.querySelector('[data-testid=saved-chart-scroll]')!.scrollLeft===0);
      }
      if(!source){
        const heads=page.locator('[data-testid^="gt-head-"]');
        assert.equal(await heads.nth(1).evaluate(el=>getComputedStyle(el).visibility),i===2?'hidden':'visible');
        assert.equal(await heads.first().evaluate(el=>getComputedStyle(el).visibility),'visible');
      }
      const sides=await page.evaluate(()=>{
        const box=(id:string)=>document.querySelector('[data-testid="'+id+'"]')!.getBoundingClientRect();
        const left=box('gantt-table-scroll-l'),right=box('gantt-table-scroll');
        const separator=box('gantt-splitter-l');
        const faces=Array.from(document.querySelectorAll('[data-testid="saved-divider-face"]'),e=>e.getBoundingClientRect());
        if(faces.length!==2 || faces.some((face,j)=>face.width!==7 || Math.abs(face.right-[left,right][j].right)>0.5))throw Error('Divider face off boundary');
        const pane=document.querySelector('[data-testid="gantt-scroll"]')!;
        const height=Math.max(pane.clientHeight,pane.firstElementChild!.getBoundingClientRect().height);
        if(Math.abs(height-separator.height)>1 || Math.abs(height-box('gantt-splitter').height)>1)throw Error('Short divider');
        const header=document.querySelector('[data-testid^="gt-head-"]')!.getBoundingClientRect();
        return [left.left-header.left,separator.left+3-left.right,right.left-left.right,right.right-box('gantt-chart-bg').left];
      });
      assert.ok(sides.every(x=>Math.abs(x)<1),'Divider alignment '+sides);
    }
    if(!source){
      const rendered=await page.locator('path[marker-end="url(#garrSaved)"]').count();
      if(i===1)assert.equal(rendered,0);
      else assert.ok(rendered>0);
    }
    const state=await page.evaluate(()=>{
      const g=(window as any).__wsApp.state.gantt;
      const count=(selector:string)=>document.querySelectorAll(selector).length;
      return {view:g.view,ppd:g.ppd,split:g.paneL || g.paneW,splitEnd:g.spiderBound ? g.paneL+g.paneW : null,rows:count('[data-gt-table][data-aid]'),groups:count('[data-gkey]'),
        bars:count('[data-gt-chart][data-aid] .gt-bar, [data-gt-chart][data-aid] [data-bar]'),
        res:count('[data-testid="gantt-res-row"]'),mat:count('[data-testid="gantt-mat-mat"]'),
        titles:Array.from(document.querySelectorAll('[data-testid^="gt-head-"]'),el=>el.getAttribute('title')),
        widths:Array.from(document.querySelectorAll('[data-testid^="gt-head-"]'),el=>el.getBoundingClientRect().width),
        charts:count('[data-testid^="gantt-panel-d:"]'),drawn:count('[data-testid^="gantt-panel-d:"] svg path,[data-testid^="gantt-panel-d:"] svg rect'),
        group:document.querySelectorAll('[data-gkey]')[1]?.getAttribute('data-gkey')};
    });
    const checks=await page.evaluate(()=>{
      const a=(window as any).__wsApp, fields=a.state.gantt.spiderFields || [], values=a.project.ext.SPMODES.values;
      let matched=0,blank=0;
      for(const row of document.querySelectorAll<HTMLElement>('[data-gt-table][data-aid]')){
        for(const field of fields){
          const expected=values?.[field]?.[row.dataset.aid!];
          if(expected==null || !/^(UF|RS|c_|m_|s_pln_)/.test(field)) continue;
          const cell=row.querySelector('[data-testid="gt-cell-sp_f:'+CSS.escape(field)+'"]')?.textContent?.trim();
          if(!cell || ['—','–','#ERR'].includes(cell)) blank++;
          if(cell===String(expected)) matched++;
        }
      }
      const legends=document.querySelectorAll('[data-testid^="gantt-panel-legend-item-"]').length;
      const fallback=document.body.innerText.includes("Cost components are not in this model yet");
      return {matched,blank,legends,fallback};
    });
    assert.equal(checks.blank,0,'Missing source cells in mode '+i);
    if(i<options.length) matched+=checks.matched;
    if(source && id==='m:037'){
      assert.equal(checks.fallback,false);
      assert.equal(checks.legends,5);
    }
    assert.deepEqual(state.widths,widths);
    assert.ok(state.titles.join(' ')===xml('Columns2').trim().split(/\s+/).filter((_:string,i:number)=>i%3===0).join(' '));
    if(state.charts)assert.ok(state.drawn>=state.charts);
    assert.equal(state.split,+xml('SplitPos0'));
    if(state.splitEnd)assert.equal(state.splitEnd,+xml('SplitPos1'));
    assert.equal(state.ppd,86400/+xml('ScaleUnit'));
    assert.equal(state.charts,+xml('DiagsNum'));
    const excluded=String(def.f_DoNotShowInTables).split('|');
    const view=!excluded.includes('GanttAct')?'act':!excluded.includes('GanttRes')?'res':'mat';
    assert.equal(state.view,view);
    assert.equal(await details.isVisible(),false);
    assert.ok(view==='act' ? state.rows && state.bars || state.groups : state[view]);
    if(!i){first=JSON.stringify(state);assert.ok(state.bars);}
    if(i===options.length)assert.ok(JSON.stringify(state)===first,'Return to first layout');
    else panes+=state.charts;
    console.log(i,view,state.rows,state.groups,state.res,state.mat,state.charts,state.drawn);
  }
  {
    console.log('Matched cells',matched);
    if (!source) {
      const edge=page.getByTestId('saved-column-end').first();
      assert.equal(await edge.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
      for(const [index,delta] of [105,20].entries()){
        const rail=page.getByTestId('saved-divider-face').nth(index);
        const pos=await rail.boundingBox();
        assert.ok(pos);
        await page.mouse.move(pos.x+2,pos.y+16);
        await page.mouse.down();
        await page.mouse.move(pos.x+2-delta,pos.y+16,{steps:5});
        await page.mouse.up();
        await page.waitForFunction(({index,x})=>Math.abs(document.querySelectorAll('[data-testid=saved-divider-face]')[index].getBoundingClientRect().x-x)<1,
          {index,x:pos.x-delta},{timeout:3000});
      }
      await picker.selectOption(options[1][0]!,{force:true});
    }
    const selected=options.find(([id])=>id==='m:050')?.[0] || options[0][0]!;
    const snapshot=()=>page.evaluate(()=>{
      const a=(window as any).__wsApp;
      return JSON.stringify([a.project.spiderSource.project.Code,a.state.gantt.layoutId,
        ...Array.from(document.querySelectorAll('[data-testid^="gt-head-"], [data-gt-table][data-aid], [data-testid^="gantt-panel-legend-item-"]'),e=>e.textContent),
        ...Array.from(document.querySelectorAll('[data-testid^="gantt-panel-bar-"]'),e=>e.getAttribute('height'))]);
    });
    await picker.selectOption(selected,{force:true});
    await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,selected);
    const before=await snapshot();
    await page.reload();
    await picker.waitFor({timeout:12000});
    await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,selected,{timeout:8000});
    assert.ok(await snapshot()===before,'Reload changed rendered source, rows or diagrams');
    await page.evaluate(async()=>{
      const {engineApi}=await import('/src/engine/engineApi.js');
      if(!await engineApi.load())throw Error('Engine WASM did not initialize after reload');
      const a=(window as any).__wsApp;
      const row=a.projActive().project;
      const demo=await a.projApi.createProject({from_template:'demo-meupredio'});
      await a.projLoad();
      if(!await a.projOpen(demo)) throw Error('Demo open failed');
      await new Promise(resolve=>a.setState({},resolve));
      if(a.state.gantt.layoutId) throw Error('Leaked layout');
      if(!await a.projOpen(row)) throw Error('Reopen failed');
    });
    await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,selected);
    assert.ok(await snapshot()===before,'Reopening changed rendered source, rows or diagrams');
    console.log('Reload, separate demo, project reopen passed');
  }
  if(!source){
    const byId=(key:string)=>page.getByTestId(key);
    await page.locator('[data-saved-presentation="sdpm"]').waitFor();
    const status=byId('saved-status-toggle');
    await status.waitFor({state:'visible'});
    await status.click();
    assert.ok(await byId('ws-sb-settings').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await status.getAttribute('aria-expanded'),'false');
    assert.ok(await status.evaluate(el=>document.activeElement===el));
    const glyphs=()=>page.locator('[data-testid^="gt-cell-"]').evaluateAll(nodes=>nodes.flatMap(node=>{
      const text=node.textContent??'',style=getComputedStyle(node);
      if(!/^[ -~]{2,512}$/.test(text))return [];
      const ctx=document.createElement('canvas').getContext('2d')!;
      ctx.font=style.fontWeight+' 12px Arial, sans-serif';
      const widths=Array.from(text,ch=>ctx.measureText(ch).width);
      return [{kerning:style.fontKerning,error:Math.abs(widths.reduce((sum,w)=>sum+w-Math.round(w),0)+(parseFloat(style.letterSpacing)||0)*text.length)}];
    }));
    const nativeCells=await glyphs();
    assert.ok(nativeCells.length>0&&nativeCells.every(cell=>cell.kerning==='none'&&cell.error<0.01));
    const menu=byId('diagram-context');
    await byId('gantt-pane-add').click();
    for(const name of ['workload','cost'])await byId('gantt-diagrams-kind-'+name).click();
    await page.keyboard.press('Escape');
    const caps=()=>page.locator('[data-saved-panel] path[stroke-width="3"][fill="none"]').evaluateAll(els=>els.map(el=>getComputedStyle(el).strokeLinecap));
    const ends=await caps();
    assert.ok(ends.length>0&&ends.every(cap=>cap==='round'),JSON.stringify(ends));
    const pane=byId('gantt-panel-workload');
    await pane.focus();
    await page.keyboard.press('Shift+F10');
    await menu.waitFor({timeout:2400});
    assert.equal(await menu.getAttribute('data-pane'),'workload');
    assert.deepEqual(
      await menu.locator('[role="menuitem"]').evaluateAll(els=>els.map(el=>el.getAttribute('data-testid'))),
      ['diagram-settings','diagram-parameters','diagram-recalculate','diagram-print','diagram-place','diagram-delete','diagram-deleteAll']
    );
    assert.equal(await menu.locator('[role="separator"]').count(),2);
    await page.keyboard.press('Escape');
    assert.ok(await pane.evaluate(el=>document.activeElement===el));
    await pane.locator('svg').last().click({button:'right'});
    assert.equal(await menu.getAttribute('data-pane'),'workload');
    await byId('diagram-settings').click();
    const settingsModal=byId('diagram-modal-settings');
    await settingsModal.waitFor({timeout:2400});
    assert.equal(await settingsModal.getAttribute('data-pane'),'workload');
    const height=byId('diagram-settings-height');
    assert.deepEqual((await settingsModal.locator('button').allTextContents()).slice(-3),['Apply','OK','Cancel']);
    assert.equal(await height.getAttribute('min'),'20');
    assert.equal(await height.getAttribute('max'),'600');
    const sibling=byId('gantt-panel-cost');
    const originalSiblingHeight=(await sibling.boundingBox())!.height;
    for(const invalid of ['19','601','20.5','']){
      await height.fill(invalid);
      assert.ok(await byId('diagram-settings-ok').isDisabled());
      assert.ok(await byId('diagram-settings-apply').isDisabled());
    }
    await height.fill('20');
    await byId('diagram-settings-apply').click();
    assert.ok(await settingsModal.isVisible());
    assert.equal(Math.round((await pane.boundingBox())!.height),20);
    await height.fill('600');
    assert.ok(await byId('diagram-settings-ok').isEnabled());
    await byId('diagram-settings-cancel').click();
    assert.equal(Math.round((await pane.boundingBox())!.height),20);
    assert.equal((await sibling.boundingBox())!.height,originalSiblingHeight);
    const openPaneMenu=async(p=pane)=>{
      await p.focus();
      await page.keyboard.press('Shift+F10');
      await menu.waitFor({timeout:2400});
    };
    await openPaneMenu();
    await byId('diagram-settings').click();
    await byId('diagram-settings-height').fill('124');
    await byId('diagram-color-0').fill('#123456');
    await byId('diagram-settings-line-width').selectOption('5');
    await byId('diagram-settings-availability').uncheck();
    await byId('diagram-settings-ok').click();
    await settingsModal.waitFor({state:'detached',timeout:2200});
    assert.equal(Math.round((await pane.boundingBox())!.height),124);
    assert.equal(await pane.locator('svg[role="img"] path[stroke-width="5"][stroke="#123456"]').count(),1);
    await openPaneMenu();
    await byId('diagram-parameters').click();
    assert.equal(await byId('diagram-modal-parameters').getAttribute('data-pane'),'workload');
    const metric=byId('diagram-params-mode');
    await metric.selectOption('hours');
    await byId('diagram-params-apply').click();
    assert.ok(await byId('diagram-modal-parameters').isVisible());
    await metric.selectOption('units');
    await byId('diagram-params-cancel').click();
    await openPaneMenu();
    await byId('diagram-parameters').click();
    assert.equal(await metric.inputValue(),'hours');
    await metric.selectOption('units');
    await byId('diagram-params-ok').click();
    await openPaneMenu();
    await byId('diagram-settings').click();
    await byId('diagram-section-data').click();
    await byId('diagram-data-start').fill('2026-02-02');
    await byId('diagram-data-finish').fill('2026-01-01');
    assert.ok(await byId('diagram-settings-ok').isDisabled());
    await byId('diagram-settings-cancel').click();
    const activeMode=await picker.inputValue();
    const otherMode=options.find(([id])=>id!==activeMode)?.[0];
    assert.ok(otherMode);
    await picker.selectOption(otherMode,{force:true});
    await picker.selectOption(activeMode,{force:true});
    await pane.waitFor();
    assert.equal(Math.round((await pane.boundingBox())!.height),124);
    await openPaneMenu();
    await byId('diagram-recalculate').click();
    await menu.waitFor({state:'detached'});
    assert.equal((await sibling.boundingBox())!.height,originalSiblingHeight);
    await openPaneMenu();
    await byId('diagram-print').click();
    assert.equal(await byId('diagram-modal-print').getAttribute('data-pane'),'workload');
    assert.equal(await byId('diagram-print-cancel').textContent(),'Cancel');
    const plot=pane.locator('svg[role="img"]');
    const plotPaths=await plot.locator('path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d')));
    assert.ok(plotPaths.length>0);
    await page.evaluate(()=>{
      const open=window.open.bind(window);
      window.open=(...args)=>{
        const preview=open(...args);
        if(preview)preview.print=()=>{preview.document.documentElement.dataset.printInvoked='true';};
        return preview;
      };
    });
    const opened=page.waitForEvent('popup');
    await byId('diagram-print-run').click();
    const preview=await opened;
    try{
      await preview.locator('[data-print-invoked="true"]').waitFor();
      const printed=preview.locator('svg[role="img"]');
      assert.equal(await preview.locator('h1').textContent(),await plot.getAttribute('aria-label'));
      assert.deepEqual(await printed.locator('path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d'))),plotPaths);
      await preview.emulateMedia({media:'print'});
      assert.ok(await printed.isVisible());
      const pdf=await preview.pdf({path:join(downloads,'diagram-preview.pdf'),preferCSSPageSize:true,printBackground:true});
      const rendered=await pdfToText(new Uint8Array(pdf));
      assert.equal(rendered.pages,1);
      assert.ok(rendered.text.includes((await plot.getAttribute('aria-label'))!));
    }finally{await preview.close();}
    const downloadSession=await page.context().newCDPSession(page);
    await downloadSession.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await page.evaluate(()=>{window.open=(()=>null) as typeof window.open});
    await byId('diagram-print-run').click();
    let svgFile='';
    for(let attempt=0;attempt<50&&!svgFile;attempt++){
      const name=(await readdir(downloads)).find(file=>file.endsWith('.svg'));
      if(name)svgFile=join(downloads,name);
      else await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(svgFile,'Aside must write an SVG into the empty download folder');
    assert.ok(fs.statSync(svgFile).size>200);
    const reopened=await browser.newPage();
    try{
      await reopened.goto(pathToFileURL(svgFile).href);
      assert.equal(await reopened.locator('parsererror').count(),0);
      const savedPlot=reopened.locator('svg[role="img"]');
      assert.equal(await savedPlot.getAttribute('aria-label'),await plot.getAttribute('aria-label'));
      assert.deepEqual(await savedPlot.locator('path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d'))),plotPaths);
      assert.ok(await savedPlot.isVisible());
    }finally{await reopened.close()}
    await page.keyboard.press('Escape');
    const placed=()=>page.evaluate(()=>((window as any).__wsApp.project.ext.DASH?.boards?.pages?.[0]?.widgets || []).map((w:any)=>w.id));
    const widgetsBefore=await placed();
    await openPaneMenu();
    await byId('diagram-place').click();
    assert.deepEqual((await placed()).slice(widgetsBefore.length),['gantt-workload']);
    await pane.focus();
    await page.keyboard.press('Shift+F10');
    await menu.waitFor({timeout:2400});
    await byId('diagram-delete').click();
    await pane.waitFor({state:'detached',timeout:2200});
    assert.ok(await byId('gantt-panel-cost').evaluate(el=>document.activeElement===el));
    const scale=byId('gantt-scale');
    await scale.click({button:'right',position:{x:40,y:12}});
    const scaleMenu=byId('gantt-scale-menu');
    await scaleMenu.waitFor({timeout:2400});
    assert.deepEqual(
      await scaleMenu.locator('[role="menuitem"]').evaluateAll(els=>els.map(el=>el.getAttribute('data-testid'))),
      ['gantt-scale-settings','gantt-scale-whole','gantt-scale-fromDD','gantt-scale-year','gantt-scale-quarter','gantt-scale-month','gantt-scale-week','gantt-scale-day','gantt-scale-hour']
    );
    const readScale=()=>scale.evaluate(el=>el.style.width);
    const initialScale=await readScale();
    await byId('gantt-scale-week').click();
    await scaleMenu.waitFor({state:'detached',timeout:2200});
    await scale.focus();
    await page.keyboard.press('Shift+F10');
    await byId('gantt-scale-hour').click();
    assert.notEqual(await readScale(),initialScale);
    await page.keyboard.press('Shift+F10');
    await byId('gantt-scale-settings').click();
    assert.equal(await byId('gantt-tab-time').getAttribute('aria-selected'),'true');
    await byId('gantt-settings').locator('.gt-set-head button').click();
    const paneIds=()=>page.locator('[data-diagram-pane]').evaluateAll(els=>els.map(el=>el.getAttribute('data-diagram-pane')));
    await byId('hdr-mode').click();
    await byId('mode-solvarium').click();
    await page.locator('[data-saved-presentation="tokens"]').waitFor({timeout:3000});
    assert.equal(await byId('saved-status-toggle').count(),0);
    assert.ok(await byId('ws-sb-settings').isVisible());
    assert.ok((await caps()).every(cap=>cap==='butt'));
    assert.notEqual(await page.getByTestId('saved-start-marker').first().evaluate(el=>getComputedStyle(el.querySelector('path')!).fill),'rgb(255, 255, 0)');
    assert.ok((await glyphs()).some(cell=>cell.kerning!=='none'));
    assert.deepEqual((await paneIds()).slice(-1),['cost']);
    await byId('gantt-panel-cost').click({button:'right'});
    await menu.waitFor({timeout:2400});
    assert.equal(await menu.getAttribute('data-pane'),'cost');
    assert.ok(await byId('diagram-parameters').isDisabled());
    await byId('diagram-deleteAll').click();
    await byId('gantt-panel-cost').waitFor({state:'detached'});
    assert.deepEqual(await paneIds(),[]);
  }
  const builtin=await picker.locator('optgroup option:not([value^="m:"])').first().getAttribute('value');
  await picker.selectOption(builtin!,{force:true});
  await page.waitForFunction(id=>(window as any).__wsApp.state.gantt.layoutId===id,builtin);
  await picker.selectOption('',{force:true});
  assert.ok(await page.evaluate(()=>{const g=(window as any).__wsApp.state.gantt;return g.view==='act' && !g.layoutId && !g.spiderFields && !g.focus && !g.paneW;}));
  if(hadDetails) await details.waitFor({state:'visible'});
  assert.equal(await page.getByTestId("gantt-saved-ribbon").count(),0);
  const headers=page.locator('[data-testid^=gt-head-]');
  assert.equal(await headers.count(),47);
  if(!source){
    const standardPane=page.getByTestId('gantt-panel-eva');
    const standardCurve=standardPane.locator('path[fill="none"][stroke="var(--gt-tl-act)"]');
    if(!await standardPane.count()){
      await page.getByTestId('gantt-pane-add').click();
      await page.getByTestId('gantt-diagrams-kind-eva').click();
      await page.keyboard.press('Escape');
    }
    await standardCurve.waitFor();
    const originalPath=await standardCurve.getAttribute('d');
    await page.getByTestId('hdr-mode').click();
    await page.getByTestId('mode-p6').click();
    const classic=page.getByTestId('rb-p6-chrome-classic');
    await classic.click();
    assert.equal(await classic.getAttribute('aria-pressed'),'true');
    await standardCurve.waitFor();
    assert.equal(await standardCurve.getAttribute('d'),originalPath);
    await page.getByTestId('gantt-panel-close-eva').click();
  }
  await picker.selectOption('',{force:true});
  assert.equal(await headers.count(),47);
  await page.reload();
  await picker.waitFor({timeout:12000});
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid^=gt-head-]').length===47,null,{timeout:8000});
  if(!source){
    await page.evaluate(()=>{
      const a=(window as any).__wsApp, saved=a.project.ext.SPMODES;
      saved.plans=[{code:'monthly',centre:true,name:'Monthly cost',amounts:Object.fromEntries(a.project.activities.map(activity=>[activity.id,100]))}];
      const pane={id:'monthly',title:'Monthly cost',form:'histogram',options:{height:140},query:{
        source:'cost',period:'month',split:'costCentre',ids:['monthly'],cumulative:false,
        raw:{diag:{Style:'0',sf_ShowDigits:'0'},series:[{text:'P CenterCost:monthly,Color:255'}]}
      }};
      const cumulative={...pane,id:'monthly-cumulative',query:{...pane.query,cumulative:true}};
      saved.modes.push({...saved.modes[0],code:'monthly-fixture',name:'Monthly fixture',panes:[pane,cumulative]});
      a.gtApplyMode('monthly-fixture');
    });
    const monthly=page.getByTestId('gantt-panel-d:monthly');
    await monthly.waitFor();
    if(!await page.locator('[data-saved-presentation="sdpm"]').count()){
      await page.getByTestId('hdr-mode').click();
      await page.getByTestId('mode-spider').click();
    }
    for(const selector of ['[data-testid^="gantt-panel-title-"]', '[data-testid^="gantt-panel-legend-item-"]', '[data-testid^="gantt-panel-axis-label-"]']){
      assert.equal(await monthly.locator(selector).first().evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 0)',selector);
    }
    assert.equal(await monthly.locator('[data-testid="saved-period-value"] text').first().evaluate(el=>getComputedStyle(el).fill),'rgb(0, 0, 0)');
    const rendering=await page.screenshot({scale:'device'});
    const bands=await monthly.evaluate(async (el,data)=>{
      const header=document.querySelector('[data-testid^="gt-head-"]')!.getBoundingClientRect();
      const scale=document.querySelector('[data-testid="gantt-scale"]')!.getBoundingClientRect();
      const legend=el.querySelector('[data-testid^="gantt-panel-legend-"]')!.getBoundingClientRect();
      const panel=el.getBoundingClientRect();
      const image=new Image();
      image.src='data:image/png;base64,'+data;
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d')!;
      ctx.drawImage(image,0,0);
      const read=(x:number,y:number)=>[...ctx.getImageData(Math.floor(x*devicePixelRatio),Math.floor(y*devicePixelRatio),1,1).data].slice(0,3);
      return {
        header:[-2,-1,0,1].map(d=>read(header.left+5,scale.bottom+d+0.5)),
        axis:[-12,-11,-10].map(d=>read(legend.right+d+0.5,panel.top+panel.height/2+6)),
      };
    },rendering.toString('base64'));
    assert.deepEqual(bands.header,[[227,227,227],[255,255,255],[160,160,160],[105,105,105]]);
    assert.deepEqual(bands.axis,[[255,255,255],[0,0,0],[255,255,255]]);
    const grid=monthly.getByTestId('saved-month-close');
    await grid.waitFor({state:'attached',timeout:5000}).catch(async error=>{
      const info=await page.evaluate(()=>{
        const a=(window as any).__wsApp;
        return [a.state.gantt.layoutId,a.state.gantt.panels,document.querySelector('[data-saved-presentation]')?.getAttribute('data-saved-presentation'),
          document.querySelector('[data-testid="gantt-panel-d:monthly"]')?.textContent];
      });
      throw new Error('Monthly terminal grid did not render '+JSON.stringify(info),{cause:error});
    });
    const last=monthly.getByTestId('gantt-panel-bar-d:monthly').last();
    await page.evaluate(()=>{
      const a=(window as any).__wsApp;
      const origin=Date.parse(a.state.startDate || a.project.startDate);
      const date=(day:number)=>{
        const [year,month,dayOfMonth]=new Date(origin+day*86400000).toISOString().slice(0,10).split('-');
        return month+'/'+dayOfMonth+'/'+year+' 00:00:00';
      };
      return new Promise(resolve=>a.setState(state=>({gantt:{...state.gantt,spiderGroups:{...state.gantt.spiderGroups,0:{Start:date(0),Fin:date(20)}}}}),resolve));
    });
    const rangeMarker=monthly.getByTestId('saved-panel-bound').first();
    await rangeMarker.waitFor({state:'attached'});
    assert.ok(await rangeMarker.evaluate(el=>{
      const chart=el.ownerSVGElement!;
      const firstBar=chart.querySelector('[data-testid="gantt-panel-bar-d:monthly"]')!;
      return !!(el.compareDocumentPosition(firstBar)&Node.DOCUMENT_POSITION_FOLLOWING);
    }),'The saved range marker belongs below native bar fill');
    const cumulative=page.getByTestId('gantt-panel-d:monthly-cumulative');
    assert.equal(await cumulative.getByTestId('saved-month-close').count(),0);
    assert.doesNotMatch(await cumulative.getByTestId('gantt-panel-bar-d:monthly-cumulative').last().getAttribute('style') || '',/--saved-month-end/);
    assert.match(await last.getAttribute('style') || '',/--saved-month-end/);
    const paint=await last.evaluate(el=>{
      const grid=el.ownerSVGElement!.querySelector('[data-testid="saved-month-close"]')!.getBoundingClientRect();
      return {gap:(grid.left-el.getBoundingClientRect().right)*devicePixelRatio,aligned:grid.left*devicePixelRatio};
    });
    assert.ok(Math.abs(paint.gap-1)<0.05);
    assert.ok(Math.abs(paint.aligned-Math.round(paint.aligned))<0.05);
    const prior=monthly.getByTestId('gantt-panel-bar-d:monthly').nth(-2);
    assert.doesNotMatch(await prior.getAttribute('style') || '',/--saved-month-end/);
    const value=monthly.getByTestId('saved-period-value').last();
    assert.equal(Number(await value.getAttribute('width')),Number(await last.getAttribute('width')));
    for(const [height,zoom] of [[960,'saved'],[1000,'saved'],[1000,'day']] as const){
      await page.setViewportSize({width:2040,height});
      if(zoom==='day'){
        await page.getByTestId('gantt-scale').focus();
        await page.keyboard.press('Shift+F10');
        await page.getByTestId('gantt-scale-day').click();
      }
      await last.scrollIntoViewIfNeeded();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const pixels=await page.screenshot({scale:'device'});
      const colors=await last.evaluate(async (el,data)=>{
        const chart=el.ownerSVGElement!;
        const grid=chart.querySelector('[data-testid="saved-month-close"]')!.getBoundingClientRect();
        const rect=el.getBoundingClientRect();
        const x=Math.round(grid.left*devicePixelRatio),y=Math.floor((rect.top+rect.height/2)*devicePixelRatio);
        const image=new Image();
        image.src='data:image/png;base64,'+data;
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=3;canvas.height=1;
        const ctx=canvas.getContext('2d')!;
        ctx.drawImage(image,x-2,y,3,1,0,0,3,1);
        const rgba=ctx.getImageData(0,0,3,1).data;
        return [0,4,8].map(i=>Array.from(rgba.slice(i,i+3)));
      },pixels.toString('base64'));
      assert.deepEqual(colors,[[255,0,0],[255,255,255],[204,204,204]],'Monthly paint at '+height+'px, zoom '+zoom);
    }
    const discard=page.getByTestId('draft-recovery-discard');
    if(await discard.isVisible())await discard.click();
    const title=page.getByTestId('gantt-panel-title-d:monthly');
    const params=page.getByTestId('diagram-modal-parameters');
    await title.dblclick({position:{x:12,y:9}});
    assert.equal(await params.getAttribute('data-pane'),'d:monthly');
    assert.equal(await params.getByTestId('diagram-print-run').count(),0);
    const parameterPeriod=page.getByTestId('diagram-params-period');
    const cumulativeMode=page.getByTestId('diagram-params-cumulative');
    assert.equal(await cumulativeMode.inputValue(),'');
    await parameterPeriod.selectOption('week');
    await cumulativeMode.selectOption('true');
    await page.getByTestId('diagram-template-new').click();
    await page.getByTestId('diagram-template-name').fill('Weekly report');
    await page.getByTestId('diagram-template-save').click();
    await params.getByRole('status').getByText('Report template saved').waitFor();
    const template=page.getByTestId('diagram-template-select');
    const templateId=await template.locator('option').last().getAttribute('value');
    assert.ok(templateId);
    await page.getByTestId('diagram-params-cancel').click();
    await title.dblclick({position:{x:12,y:9}});
    assert.equal(await parameterPeriod.inputValue(),'month');
    await template.selectOption(templateId);
    assert.equal(await parameterPeriod.inputValue(),'week');
    assert.equal(await cumulativeMode.inputValue(),'true');
    await cumulativeMode.selectOption('false');
    await page.getByTestId('diagram-template-existing').click();
    await page.getByTestId('diagram-template-save').click();
    await params.getByRole('status').getByText('Report template saved').waitFor();
    await page.getByTestId('diagram-params-cancel').click();
    await title.dblclick({position:{x:12,y:9}});
    assert.equal(await parameterPeriod.inputValue(),'month');
    await template.selectOption(templateId);
    assert.equal(await cumulativeMode.inputValue(),'false');
    await page.getByTestId('diagram-params-cancel').click();
    await page.evaluate(()=>{(window as any).__wsApp.wsOpen('F47',{tab:'print'});});
    const preview=page.getByTestId('f47-preview');
    const diagrams=preview.locator('svg [data-print-diagram]');
    await preview.waitFor();
    assert.equal(await diagrams.count(),0);
    await page.getByTestId('f47-fit-actual').check();
    await page.getByTestId('hwd-pm-scale').fill('50');
    await page.getByTestId('f47-zoom').selectOption('100');
    await page.getByTestId('hwd-pm-diag-print').check();
    assert.ok(await page.getByTestId('hwd-pm-diag-visible').isChecked());
    assert.equal(await page.getByTestId('hwd-pm-diag-pages').inputValue(),'every');
    assert.deepEqual(await diagrams.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-print-diagram'))),['Monthly cost','Monthly cost']);
    assert.ok(await diagrams.first().locator('rect').count()>1);
    assert.ok(await diagrams.last().locator('rect').count()>1);
    await page.getByTestId('f47-name').fill('Monthly print');
    await page.getByTestId('f47-save').click();
    await page.getByTestId('f47-msg').getByText(/Monthly print/).waitFor();
    await page.getByTestId('hwd-pm-diag-print').uncheck();
    assert.equal(await diagrams.count(),0);
    const printTemplates=page.getByTestId('f47-print-template');
    await printTemplates.selectOption({label:'Monthly print'});
    assert.ok(await page.getByTestId('hwd-pm-diag-print').isChecked());
    assert.equal(await page.getByTestId('hwd-pm-scale').inputValue(),'50');
    const output=await page.evaluate(()=>{
      const print=HTMLIFrameElement.prototype;
      const prop=Object.getOwnPropertyDescriptor(print,'contentWindow')!;
      Object.defineProperty(print,'contentWindow',{...prop,get(){
        const target=prop.get!.call(this);
        if(target && this.getAttribute('aria-hidden')==='true') target.print=()=>{
          window.dispatchEvent(new CustomEvent('capture-gantt-print',{detail:target.document.documentElement.outerHTML}));
        };
        return target;
      }});
      const result=new Promise<string>(resolve=>window.addEventListener('capture-gantt-print',event=>{
        Object.defineProperty(print,'contentWindow',prop);
        resolve((event as CustomEvent<string>).detail);
      },{once:true}));
      document.querySelector<HTMLButtonElement>('[data-testid="f47-print"]')!.click();
      return result;
    });
    const printPreview=await browser.newPage();
    try{
      await printPreview.setContent(output);
      const first=printPreview.locator('.pg').first().locator('[data-print-diagram]');
      assert.deepEqual(await first.evaluateAll(nodes=>nodes.map(node=>node.innerHTML)),await diagrams.evaluateAll(nodes=>nodes.map(node=>node.innerHTML)));
      const rendered=await pdfToText(new Uint8Array(await printPreview.pdf({preferCSSPageSize:true,printBackground:true})));
      assert.ok(rendered.text.includes('Monthly cost'));
    } finally { await printPreview.close(); }
    await page.evaluate(()=>{(window as any).__wsApp.wsClose('F47');});
    await preview.waitFor({state:'detached'});
    for(const theme of ['p6','solvarium']){
      await page.getByTestId('hdr-mode').click();
      await page.getByTestId('mode-'+theme).click();
      await grid.waitFor({state:'detached'});
      const scope=page.locator('[data-saved-presentation="tokens"]');
      await scope.waitFor();
      assert.equal(await title.evaluate(el=>getComputedStyle(el).color),await monthly.evaluate(el=>getComputedStyle(el.parentElement!).color));
      assert.equal(await scope.locator('[data-saved-header]').evaluate(el=>getComputedStyle(el,'::after').content),'none');
      assert.equal(Number(await last.getAttribute('width')),Number(await value.getAttribute('width')));
    }
  }
  assert.equal(errors.length,0);
  console.log('Passed',expected.length,'modes and',panes,'panes, return, built-in and Standard');
}finally{await browser.close();await rm(downloads,{recursive:true,force:true});}
