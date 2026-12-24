import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { plotPages } from '../src/analysis/printLab/plot.js';

const columns = ['id','name','dur','start','finish','tf','status','wbs','calendar','preds','cost','extra'].map((key,i) => ({ key, label:['Activity ID','Activity name','Duration (d)','Start','Finish','TF (d)'][i] || key, width:[24,64,20,23,23,14][i] || 35 }));
const rows = Array.from({ length:38 }, (_,i) => {
  const id = `A${100+i}`, name = i === 0 ? 'Pour concrete <script>alert(1)</script> & "inspect" foundation before releasing temporary access' : 'Assembly ' + i;
  const start = i === 0 ? '2028-02-05' : '2028-02-12', finish = i === 0 ? '2028-02-10' : '2028-02-23';
  const values = { id,name,start,finish,dur:5,tf:0,status:'In progress',wbs:i < 20 ? 'Level A' : 'Level B',calendar:'Standard',pct:'45%',extra:'Last field' };
  return { id,name,start,finish,values,critical:i%2===0,milestone:i===2,baseStart:'2028-02-03',baseFinish:'2028-02-10',activity:{ preds:i ? [{id:`A${99+i}`,type:['FS','SS','FF','SF'][i%4]}] : [] } };
});
const ctx = { columns, rows, dataDate:'2028-02-09', startISO:'2028-02-01' };
const o = { width:276,height:155,mode:'both',columns:columns.slice(0,6).map(c=>c.key),from:'2028-02-01',to:'2028-02-29',wide:1,scale:'auto',font:9,grid:true,group:'wbs',breakGroup:false,baseline:true,progress:true,links:true,critical:true,labels:true,dataLine:true };
const pages = plotPages(ctx,o);
assert.ok(pages.length > 1);
const html = pages.map(p=>p.html).join('');
assert.equal((html.match(/data-activity=/g)||[]).length,rows.length);
assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'));
for (const kind of ['critical','milestone','progress','baseline','activity','link','data-date','group']) assert.ok(html.includes(`data-kind="${kind}"`),kind);
const wide = plotPages(ctx,{...o,wide:3});
assert.equal(wide.length,pages.length*3);
assert.ok(wide[2].label.includes('2028-02-29'));
assert.ok(wide[0].html.includes('data-kind="data-date"') && !wide[1].html.includes('data-kind="data-date"'));
assert.ok(wide.slice(0,3).every(p=>p.html.includes('A100')));
const all = columns.map(c=>c.key);
const extra = plotPages(ctx,{...o,columns:all});
assert.ok(extra.some(p=>p.label.startsWith('Activity table') && p.html.includes('Last field')));
const plain = plotPages(ctx,{...o,baseline:false,critical:false,progress:false,links:false,labels:false,dataLine:false,group:'none'});
assert.doesNotMatch(plain[0].html,/data-kind="(baseline|progress|critical|link|data-date|group)"/);
const separate = plotPages({...ctx,rows:[rows[0],rows.at(-1)]},{...o,breakGroup:true});
assert.equal(separate.length,2);
const tiny = { ...o, width:134,height:112,font:12,columns:all };
const browser = await chromium.launch({ headless:true });
try {
  const page = await browser.newPage();
  await page.emulateMedia({ media:'print' });
  let tested = 0;
  for (const settings of [o,tiny,{...tiny,mode:'table',wide:4},{...tiny,mode:'chart',scale:'day'}, {...o,font:7,mode:'chart',scale:'month',to:'2029-01-31'}, {...o,scale:'quarter',to:'2040-02-01'}, {...o,scale:'week',wide:3}]) {
    const fragments = plotPages(ctx,settings);
    await page.setContent('<style>body{margin:0}</style>'+fragments.map(p=>`<div style="width:${settings.width}mm;height:${settings.height}mm">${p.html}</div>`).join(''));
    const failures = await page.evaluate(() => {
      const errors = [];
      for (const svg of document.querySelectorAll('svg')) {
        const parent = svg.parentElement, box = parent.getBoundingClientRect(), actual = svg.getBoundingClientRect();
        if (Math.abs(box.width-actual.width)>.05 || Math.abs(box.height-actual.height)>.05 || parent.scrollHeight>parent.clientHeight || parent.scrollWidth>parent.clientWidth) errors.push('wrong page size');
        for (const el of svg.querySelectorAll('text,rect,polygon,path')) {
          const b = el.getBoundingClientRect();
          if (b.left<box.left-.5 || b.top<box.top-.5 || b.right>box.right+.5 || b.bottom>box.bottom+.5) errors.push(el.outerHTML);
        }
      }
      return errors.slice(0,3);
    });
    assert.deepEqual(failures,[],settings.mode+': '+JSON.stringify(failures));
    tested += fragments.length;
  }
  console.log(`Print plot: ${tested} Chromium sheets verified`);
} finally { await browser.close(); }
