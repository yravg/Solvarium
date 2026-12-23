import assert from 'node:assert/strict';
import {buildSample} from '../src/projects/samples.js';
import {solveCPM} from '../src/engine/engine.js';
import {coordinate,consolidate,parseUpdates,scheduleUpdates,locations,conflicts} from '../src/projects/coordination.js';
const p=buildSample('road',{enrich:true}),start='2024-07-15',base=JSON.stringify(p);
const one=parseUpdates('ID,Days,Contractor\nM030,20,Utilities','u.csv'),two=parseUpdates('ID,Days,Contractor\nS1E,11,Civil','c.csv');
assert.equal(parseUpdates('ID,Days\n001,2')[0].id,'001');
for(const csv of ['','ID,Days','ID,Days\nx,-1','id,days\nx,2,extra','id,duration\nx,2'])assert.throws(()=>parseUpdates(csv));
for(const data of [[...one,...one],[{id:'M030',days:0}],[{id:'???',days:2}],[{id:'H020',days:2}]])assert.throws(()=>consolidate(p,data));
const draft=structuredClone(p);draft.activities.find(a=>a.id==='M030').dur=20;
const imp=scheduleUpdates(p,draft,'vendor.xer');assert.equal(imp.rows.length,1);assert.equal(imp.exceptions.length,0);
draft.activities.find(a=>a.id==='M030').preds=[];assert.equal(scheduleUpdates(p,draft,'vendor.xer').exceptions.length,1);
const active=structuredClone(p),a=active.activities.find(x=>x.id==='M030');a.status='Active';a.actStart=2;a.remain=5;
const updated=consolidate(active,one).project.activities.find(x=>x.id===a.id);assert.equal(updated.remain,20);assert.equal(updated.dur,a.dur);assert.equal(updated.actStart,2);a.status='Complete';assert.throws(()=>consolidate(active,one));
const loc=locations({activities:['Segment 1','Segment 1','Segment 2','Unknown'].map((name,id)=>({id,name,dur:2}))});assert.deepEqual(loc.excluded,[3]);
assert.equal(conflicts(loc,{S:[0,1,0],F:[2,3,2]}).pairs.length,1);assert.equal(conflicts(loc,{S:[0,2,0],F:[2,4,2]}).pairs.length,0);
const result=await coordinate(p,start,[...one,...two],{resolve:true});assert.ok(result.before.length>result.after.length);assert.equal(result.ends[1],result.ends[2]);assert.notEqual(result.ends[0],result.ends[1]);assert.ok(result.milestones.every(m=>m.dates[2]<=m.dates[1]));assert.equal(JSON.stringify(p),base);assert.ok(solveCPM(result.project).ok);assert.equal(result.links.length,new Set(result.links.map(x=>JSON.stringify(x))).size);
await assert.rejects(coordinate(p,start,[],{cancel:()=>true}));
for(const k of ['road','datacentre','harbour','hospital','offshore','tower','refinery','software']){
 const sample=buildSample(k,{enrich:true}),before=JSON.stringify(sample);
 const r=await coordinate(sample,sample.startDate||start,[],{resolve:true});assert.ok(r.trials<=96);assert.ok(r.after.length<=r.before.length);assert.ok(r.milestones.every(m=>m.dates[2]<=m.dates[1]));assert.equal(JSON.stringify(sample),before);
 console.log(k,r.rows.length,r.before.length,r.after.length,r.links.length,r.ends[2]);
}
