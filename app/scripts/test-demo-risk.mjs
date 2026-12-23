import {actStartDay} from '../src/util/finishDay.js';
import {readSchedule} from '../src/io/readSchedule.js';
import {actualCostSeries} from '../src/workspace/logic/ganttPanes.js';
import {compare} from '../src/projects/demoRisk.js';
import * as E from '../src/engine/engine.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const p=E.datasets.construction(), initial=JSON.stringify(p);
const run=()=>compare(p,'2024-07-15','Compare scenarios: 6 days delay vs 2 days recovery');
const cards=run(); assert.deepEqual(cards,run()); assert.equal(JSON.stringify(p),initial);
assert.equal(cards[1].title,'Delay +6 wd');assert.equal(cards[2].title,'Recovery -2 wd');
assert.ok(cards.every(c=>c.p80>=c.p50 && c.probability>=0 && c.probability<=1));
assert.equal(actualCostSeries({ext:{F34:{archive:[{finish:'2020-01-02',rows:[{actualCost:85}]}]}}},'2020-02-01')[0].v,85);
const plan=E.solveCPM(p);
const stress=compare(p,'2024-07-15','Compare scenarios: 12 working days delay vs 2 wd recovery');
assert.equal(stress[1].title,'Delay +12 wd');assert.equal(stress[2].title,'Recovery -2 wd');
for(const c of stress){
 const cp=E.solveCPM(c.project);
 assert.ok(c.milestones.length>0);
 for(const m of c.milestones) assert.equal(m.day,actStartDay(c.project.activities.find(a=>a.id===m.id),cp.S[m.id]));
}
assert.equal(compare(p,'2024-07-15',`Compare scenarios #${stress[1].driver}: 12 working days delay`)[1].driver,stress[1].driver);
const closed={...p,activities:p.activities.map(a=>({...a,status:'Complete',actStart:plan.S[a.id],actFinish:plan.F[a.id]}))};
const done=compare(closed,'2024-07-15','Compare scenarios');
assert.equal(done.length,1);assert.equal(done[0].probability,undefined);assert.equal(done[0].review.action,'Review closeout');
const dir=process.env.SPRJ_DIR;
if(dir){let files=0,points=0,observed=0,trials=0;
for(const name of fs.readdirSync(dir).filter(n=>/^1km.*\.sprj$/i.test(n))){
 const b=fs.readFileSync(dir+'/'+name), {project}=readSchedule(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),name,{}), h=project.ext.spiderRiskHistory;
 files++;trials+=h.trials;points+=h.trends.reduce((s,r)=>s+r.points.length,0);
 if(actualCostSeries(project,project.startDate))observed++;
 assert.equal(h.trials,10000);assert.ok(h.p80>=h.p50);
 if(name==='1km_road.005.sprj') assert.deepEqual(h.trends.find(r=>r.code==='B').points.map(p=>p.value),[79.83,80.04,24.93,36.08,45.04]);
 const results=compare(project,project.startDate,'Compare scenarios');assert.ok(results[0].p80,name);
}
console.log({files,points,observed,trials});assert.deepEqual([files,points,trials],[29,467,290000]);}
