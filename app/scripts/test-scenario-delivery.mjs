import assert from 'node:assert/strict';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { buildConstruction, airl, solveCPM, makeOrder } from '../src/engine/engine.js';
import { studySource, forecast } from '../src/workspace/logic/whatIfFile.js';
import { decodeSlvDocument } from '../src/io/slvFormat.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { readXerArchive } from '../src/io/xerArchive.js';
import { buildPack, rebuildPack } from '../src/io/scenarioDelivery/pack.js';
const day0='2027-01-04', project=buildConstruction(), a=project.activities.find(x=>x.dur>1);
const src=studySource({project,meta:{day0}});
const edits=[{kind:'duration',id:a.id,days:a.dur-1}], run=forecast(src,edits);
const spec={title:'Crew sequence',day0,base:{project},cases:[{name:'Earlier start',project:run.project,res:run.res}]};
const out=await buildPack(spec);
const twice=await buildPack(structuredClone(spec));
const eq=(one,two)=>assert.ok(Buffer.from(one).equals(Buffer.from(two)),'same package bytes');
eq(out.bytes,twice.bytes);
const parts=safeUnzip(out.bytes);
for(const key of ['review.html','review.pdf','brief.txt','case.json','dates.xlsx','manifest.json','01/plan.slv','01/plan.xer']) assert.ok(parts[key]?.length,key);
for(const input of [out.bytes,parts['case.json']])eq(out.bytes,(await rebuildPack(input)).bytes);
const decoded=decodeSlvDocument(parts['01/plan.slv']);assert.equal(decoded.meta.day0,day0);assert.deepEqual(solveCPM(decoded.project).S,run.res.S);
assert.match(strFromU8(parts['review.html']),/Earlier start/);assert.match(strFromU8(parts['brief.txt']),/Notes:/);
assert.match(strFromU8(parts['review.pdf'].subarray(0,8)),/^%PDF/);
const bad=structuredClone(spec);bad.cases[0].res.F[a.id]++;await assert.rejects(buildPack(bad),/dates|match/i);
const edit=JSON.parse(strFromU8(parts['case.json']));edit.input.title='Another plan';await assert.rejects(rebuildPack(new TextEncoder().encode(JSON.stringify(edit))),/changed|match/i);
parts['review.html'][2]^=1;await assert.rejects(rebuildPack(zipSync(parts)),/changed|match/i);
const order=makeOrder(project,'LST'), res=airl(project,order);
const level=await buildPack({...spec,cases:[{name:'Levelled',project,mode:'airl',order,res}]});eq(level.bytes,(await rebuildPack(level.bytes)).bytes);
console.log('PASS: paired CPM, AIRL, case and ZIP replay, changed dates, tampering, SLV round-trip and standard outputs');

const {makeCalendar}=await import('../src/engine/engine.js');
const {readSchedule}=await import('../src/io/readSchedule.js');
const {projectToGanttWorkbook,readGanttWorkbook}=await import('../src/io/xlsxGantt.js');
const {boardSpec,threeSpec,simplePlan,solutionSpec,fromEntries}=await import('../src/views/whatif/deliverySources.js');
const {runRecoveryLab,runSimpleTia}=await import('../src/workspace/logic/simpleWhatIf.js');
const {compare}=await import('../src/projects/demoRisk.js');
const {findSolutions}=await import('../src/agent/workflow/explore.js');
const {simulate}=await import('../src/analysis/risk/mc.js');
const zones=['Asia/Jakarta','America/Los_Angeles','Pacific/Kiritimati'],env=process.env.TZ;
try{for(const zone of zones){process.env.TZ=zone;eq(out.bytes,(await buildPack(spec)).bytes);}}finally{if(env==null)delete process.env.TZ;else process.env.TZ=env;}
const horizon=180,cal='c',activities=[{id:'START',name:'Origin',dur:0,cal,req:{},preds:[]}];
for(const [i,id] of ['A','B','C'].entries())activities.push({id,name:'Load '+id,wbs:'Pier',dur:5,cal,req:{Pier:1},preds:[{id:activities[i].id,type:'FS',lag:i===0?10:2}]});
const p={name:'Berth trial',horizon,defaultCal:cal,calendars:{c:makeCalendar(cal,'Every day',[1,1,1,1,1,1,1],0,horizon)},resources:[{id:'Pier',name:'Pier',cap:1,rate:0}],activities};
const book={name:'Berth.xlsx',bytes:projectToGanttWorkbook(p,solveCPM(p),{day0,dateStart:day0,dateEnd:'2027-02-18'})};
const original=book.bytes.slice(),baseline=studySource(readSchedule(book.bytes,book.name));
const id=baseline.base.rows.find(x=>x.a.dur).id;
const scenarios=[6,7].map((lag,i)=>{const ops=[{kind:'link',id,from:'START',type:'FS',lag}];return {name:i?'Alternative B':'First release',...forecast(baseline,ops),edits:ops};});
const lab={title:'Berth handover',day0:baseline.day0,src:baseline,book,base:baseline.base,cases:scenarios,reviewed:true,target:id,deadline:'2027-02-01'};
const pack=await buildPack(lab);
for(const [i,c] of scenarios.entries()){
  const dir='0'+(i+1)+'/';const v=readGanttWorkbook(pack.files[dir+'original-layout.xlsx']);
  assert.equal(v.rows.find(g=>g.kind==='vessel').spans[0].start,c.index.get(id).start);
  const deck=strFromU8(pack.files[dir+'review.html']);assert.ok(deck.includes(c.name));assert.ok(!deck.includes(scenarios[1-i].name));assert.ok(pack.files[dir+'review.pdf'] && pack.files[dir+'brief.txt']);
}
eq(original,book.bytes);eq(pack.bytes,(await rebuildPack(pack.files['case.json'])).bytes);eq(pack.bytes,(await rebuildPack(pack.bytes)).bytes);
await assert.rejects(buildPack({...lab,reviewed:false}),/Review assumptions/);
await assert.rejects(buildPack({...lab,src:{...baseline},cases:[{...scenarios[0],edits:[{kind:'duration',id,days:-8}]}]}),/whole number/);
const injected='</script><script>window.untrusted=1</script>';
const escaped=await buildPack({...spec,title:injected});assert.ok(!escaped.html.includes(injected));
const stale={...spec,day0:'2027-02-31'};await assert.rejects(buildPack(stale),/valid/);
const cfg={inputs:{A2:{o:3,ml:5,p:10,dist:'tri'}},mode:'pre'},opts={startDate:day0,hours:true,iterations:200,seed:1228};
const mc=simulate(project,cfg,opts),sorted=mc.finish[0].slice().sort((a,b)=>a-b);
const curve=Array.from({length:21},(_,i)=>sorted[Math.ceil(sorted.length*Math.max(.001,i/20))-1]);
const risk={kind:'monteCarlo',cfg,opts,tracked:mc.tracked[0],curve};
const riskCase={title:'Risk',base:{project},day0,cases:[{name:'Seeded run',project,risk}]};
const sols=findSolutions(project,{},{n:2}),cpm=solveCPM(project);
const examples=[riskCase,boardSpec('Board',day0,compare(project,day0,'compare #A2')),await threeSpec(project,day0,{opt:'Early',exp:'Likely',pes:'Late'}),
  await solutionSpec(project,day0,[{name:'Second',sol:sols[1]}],{name:'First',sol:sols[0]}),simplePlan(project,cpm,day0,runRecoveryLab(project,cpm,null,{targetId:'A2',levers:{crash:true},crashDays:1})),
  simplePlan(project,cpm,day0,runSimpleTia(project,cpm,null,{id:'E1',name:'Event',dur:3,linkToIds:['A2']},day0)),
  fromEntries({project,day0ISO:()=>day0},['A','B'].map(name=>({project,name,plan:{S:cpm.ES,F:cpm.EF,makespan:cpm.makespan}})))];
for(const example of examples){const replay=await buildPack(example);eq(replay.bytes,(await rebuildPack(replay.files['case.json'])).bytes);}
risk.curve[16]++;await assert.rejects(buildPack(riskCase),/differ/);
console.log('PASS: three zones, original layout, per-case privacy, invalid inputs, seeded risk, board, three-point, optimiser, recovery, TIA and early-date comparison');

const {crashSpec}=await import('../src/io/scenarioDelivery/cost.js');
const {emptyInputs,priceProject}=await import('../src/analysis/timecost/costs.js');
const {crashModel}=await import('../src/analysis/timecost/crash.js');
const {scenarioRecord}=await import('../src/analysis/timecost/model.js');
const priced={...p,dataDate:0,activities:[...p.activities,{id:'E',name:'Complete',cal,req:{},dur:0,preds:[{id:'C',type:'FS',lag:0}]}]};
const costs=emptyInputs();costs.indirectEndMilestone='E';costs.money.indirectRateWeek=210;
costs.crashOptions=[{optionId:'A',act:'A',mode:'LINEAR',daysSaved:2,totalCost:4}];costs.crashLimitPct=40;
costs.lumpSums=['A','B','C'].map(act=>({act,amount:50}));
const n=solveCPM(priced),price=priceProject(priced,n,costs,null);
const model=crashModel(priced,costs,{normalDirect:price.direct,coverage:price.coverage.state});
const state=model.manual(model.start(),'A',1);assert.equal(state.cuts.A,1);
const scenario=scenarioRecord({id:'s1',name:'Sequence',createdAt:day0,inputs:costs,state}),mo={project:priced,cpm:n,day0};
const shortened=await buildPack(crashSpec(mo,[scenario],'Reference'));assert.equal(shortened.model.plans[0].delta,-1);
eq(shortened.bytes,(await rebuildPack(shortened.bytes)).bytes);
scenario.result.now.total+=2;assert.throws(()=>crashSpec(mo,[scenario],'Reference'),/cost or sequence changed/);
assert.ok(strFromU8(pack.files['02/brief.txt']).includes('02/  Alternative B'));
assert.ok(pack.pages.some(p=>p.title.includes('watched activity finish')));
const three=await buildPack(examples[2]);assert.ok(three.files['03/review.pdf'] && three.files['02/review.html']);
console.log('PASS: time-cost cuts and prices, changed cost refusal, watched date summary and all three risk cases');
const {restylePack}=await import('../src/io/scenarioDelivery/pack.js');
const themes=['classic','modern','minimal','midnight'];
const content=deck=>deck.pages.map(p=>p.items.filter(v=>v.k==='text').map(v=>v.v));
const seen=new Set();
for(const template of themes){
  const themed=await restylePack(three,template);
  assert.equal(themed.id,three.id);assert.equal(themed.template,template);assert.deepEqual(content(themed),content(three));
  assert.equal(themed.brief,three.brief);eq(themed.files['dates.xlsx'],three.files['dates.xlsx']);
  assert.ok(!Buffer.from(themed.files['03/review.pdf']).equals(Buffer.from(three.files['03/review.pdf'])));
  assert.ok(strFromU8(themed.files['01/review.html']).includes(themed.pages[0].items[0].col));
  eq(themed.bytes,(await rebuildPack(themed.bytes)).bytes);seen.add(themed.pages[0].items[0].col);
  if(template==='classic')assert.match(strFromU8(themed.files['review.pdf']),/Times-Bold/);
}
assert.equal(seen.size,4);eq(out.bytes,(await restylePack(await restylePack(out,'classic'),'original')).bytes);
await assert.rejects(restylePack(out,'__proto__'),/Unsupported/);
console.log('PASS: four additional styles, stable content, per-case output and exact replay');
const {scheduleRows,chart,reportHtml}=await import('../src/io/scenarioDelivery/plannerChart.js');
const {design,stylePage}=await import('../public/assets/reviewThemes.js');
const sampleRows=Array.from({length:25},(_,i)=>({id:'Test'+i,name:'Row <'+i+'>',start:'2028-02-29',end:'2028-02-29'}));
assert.throws(()=>scheduleRows([{...sampleRows[0],end:'2027-02-29'}]),/Invalid/);
assert.throws(()=>scheduleRows([sampleRows[0],sampleRows[0]]),/duplicate/);
for(const n of [1,24,25]){
  const html=reportHtml([{name:'A',rows:sampleRows.slice(0,n)}],'classic','Source');
  assert.equal(html.match(/<section>/g).length,Math.ceil(n/24));assert.equal(html.match(/<td>Test/g).length,n);assert.doesNotMatch(html,/Row </);
}
const plotted=chart({title:'One day',rows:sampleRows,section:'Schedule',source:'Test',template:'modern'});
assert.equal(plotted.lines.length,12);assert.equal(plotted.items.filter(t=>t.v==='29 Feb 28').length,25);
assert.equal(stylePage(plotted,'midnight').items[0].col,'#091728');
assert.equal(JSON.parse(strFromU8(out.files['design-tokens.json'])).version,design.version);
assert.match(strFromU8(out.files['schedule.html']),/A3 landscape/);
console.log('PASS: versioned tokens, dense slide, dates, A3 pagination and escaped register');

assert.equal(readXerArchive(out.bytes),null);
const xer = parts['01/plan.xer'];
const names = ['Reference/Plan.xer','Option/Plan.XER'];
const inputs = {[names[0]]:xer,[names[1]]:xer};
const archive = readXerArchive(zipSync({...inputs,'notes.txt':strToU8('Notes'),'__MACOSX/._Plan.xer':strToU8('Metadata')}));
assert.deepEqual(archive.map(x=>x.name),names);
for(const entry of archive) assert.equal(studySource(readSchedule(entry.bytes,entry.name)).day0,day0);
assert.equal(readXerArchive(zipSync({...inputs,'case.json':strToU8('not a valid case')})),null,'never bypass pack verification');
assert.throws(()=>readXerArchive(zipSync({'notes.txt':strToU8('Notes')})),/no XER/i);
assert.throws(()=>readXerArchive(zipSync({'../Plan.xer':xer})),/path/i);
const twenty=Object.fromEntries(Array.from({length:20},(_,i)=>[i+'.xer',xer]));
assert.equal(readXerArchive(zipSync({...twenty,'__MACOSX/._Plan.xer':xer})).length,20);
assert.throws(()=>readXerArchive(zipSync({...twenty,'extra.xer':xer})),/20/);
const missingCase={...parts};delete missingCase['case.json'];
assert.equal(readXerArchive(zipSync(missingCase)),null,'incomplete Solvarium packs still go through pack verification');
assert.throws(()=>readXerArchive(zipSync({'large.xer':new Uint8Array(51*1024*1024)})),e=>e.code==='zip_bomb');
assert.throws(()=>readXerArchive(strToU8('not a ZIP')),/valid ZIP/i);
console.log('PASS: separate XER paths and dates, archive guards, and scenario pack routing.');
