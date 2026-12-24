import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { plotPages } from '../src/analysis/printLab/plot.js';
import { defaults } from '../src/analysis/printLab/studio.js';

const path = 'Offshore development / Topsides and marine systems / Integration, load out and commissioning';
const rows = Array.from({length: 60}, (_, i) => ({id: 'A'+i, values: {id:'A'+i, wbs:path, stage:i ? path : 'Independent package'}}));
const columns = ['id','wbs','stage'].map((key,i)=>({ key, label:['Activity ID','WBS','EPCIC WBS Stage'][i], width:24 }));
const setup = {...defaults, width:160, height:130, mode:'table', columns:columns.map(c=>c.key)};
const pages = plotPages({rows,columns},setup);
assert.ok(pages.length<=4);
for (const page of pages) {
  assert.ok(page.html.includes('W01') && page.html.includes('commissioning'));
  assert.equal(page.html.match(/Offshore development/g).length,1);
}
const html=pages.map(p=>p.html).join('');
assert.equal(html.match(/data-activity=/g).length,rows.length);
assert.ok(html.includes('Independent package'));
const full=plotPages({rows,columns},{...setup,group:'none'}).map(p=>p.html).join('');
assert.equal(full.match(/Offshore development/g).length,119);
assert.equal(rows[1].values.stage,path);
const url=new URL(process.env.UI_URL);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  await page.goto(new URL('/demo',url).href);
  const results=await page.evaluate(async()=>{
    const {renderStudio, defaults}=await import('/src/analysis/printLab/studio.js');
    const frame=document.createElement('iframe');document.body.append(frame);
    const doc=frame.contentDocument;
    const rows=Array.from({length:100},(_,i)=>({id:'A'+i,name:'Activity '+i,activity:{wbs:'Programme / Package '+(i%3),req:{}}}));
    const out=[];
    for (const font of [8,9,11]) {
      renderStudio(doc,{rows,project:{},name:'Programme'},{...defaults,font,ids:['general-wbs']});
      doc.documentElement.classList.remove('ready');
      const geometry=doc=>[...doc.querySelectorAll('.pl-content')].map(el=>[el.clientHeight,el.scrollHeight,el.lastElementChild.getBoundingClientRect().bottom-el.getBoundingClientRect().top]);
      const print=document.createElement('iframe');document.body.append(print);
      print.contentDocument.open();print.contentDocument.write('<!doctype html>'+doc.documentElement.outerHTML);print.contentDocument.close();
      out.push({preview:geometry(doc),pdf:geometry(print.contentDocument),count:doc.querySelectorAll('tbody tr').length,roots:doc.querySelectorAll('.pl-note b').length});
      print.remove();
    }
    return out;
  });
  for(const result of results){
    assert.equal(result.count,100);assert.equal(result.roots,1);
    assert.deepEqual(result.preview,result.pdf);
    assert.ok(result.pdf.every(([h,scroll,bottom])=>scroll<=h+1&&bottom<=h));
  }
  console.log('PASS: WBS continuation, original values, 100-row preview and print geometry at 8, 9 and 11 pt');
} finally { await browser.close(); }
