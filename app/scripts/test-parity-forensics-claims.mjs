import assert from 'node:assert/strict';
import { addBaselineCopy } from '../src/analysis/baselines/baselines.js';
import { withBaselineRevision } from '../src/analysis/forensics/baselineRevision.ts';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { impact, tiaRun } from '../src/analysis/forensics/tia.js';
import { computeWindowAttribution } from '../src/analysis/forensics/windowAttribution.ts';
import { computeForensicDrag } from '../src/analysis/forensics/dragAnalysis.ts';
import { buildClaimsPackData, claimsPackHtml } from '../src/analysis/forensics/claimsPack.ts';

const startDate = '2024-07-15';
const act = (id, dur, ...ids) => ({ id, name: 'Activity '+id, dur, cal:'Site', req:{}, preds:ids.map(id=>({id,type:'FS',lag:0})) });
const project = { name:'Claims test', key:'custom', unit:'d', horizon:180, defaultCal:'Site', calendars:{Site:E.makeCalendar('Site','Site',[1,1,1,1,1,1,1],0,180)}, resources:[], dayCost:500, currency:'USD', dataDate:4,
  activities:[{...act('A',4),status:'Complete',actStart:0,actFinish:4},act('B',10,'A'),act('C',7,'A'),act('M',0,'B','C'),act('Z',2,'M')] };
const plan = {...project,dataDate:0,activities:[act('A',4),act('B',7,'A'),...project.activities.slice(2)]};
const revisions = [plan,project].map((project,i)=>({project,label:'Update '+(i+1),startDate}));
const events = ['employer','contractor'].map((tag,i)=>({id:'EV'+i,title:'Hold '+i,date:'2024-07-19',from:i?'2024-07-17':'2024-07-16',to:i?'2024-07-19':'2024-07-18',tag,via:'B',source:'',
  fragnet:{acts:[{id:'D'+i,name:'Delay '+i,dur:3}],links:[],ties:[{from:'A',to:'D'+i,type:'FS',lag:1},{from:'D'+i,to:'B',type:'FS',lag:1}]}}));
export async function seed(){
  const data = new Map();
  const store=createStore({E,storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)},fetchText:async()=>''});
  const row=await store.createProject({project:plan,name:project.name,code:'CLM',startDate,cutoff_date:startDate});
  const v=await store.saveVersion(row.cutoffs[0].id,{project,startDate,cutoff_date:'2024-07-19'});
  store.setSession(row.id,v.id);
  for(const ev of events) store.saveRecord(v.id,'tia-event',ev,{carry:true});
  return Object.fromEntries(data);
}
const before=JSON.stringify(project);
const snapshot=addBaselineCopy(plan);
const current={...project,ext:snapshot.project.ext};
const pair=withBaselineRevision([{...revisions[1],project:current}],current,startDate);
assert.equal(pair.length,2);
assert.equal(computeWindowAttribution(pair,events).totals.totalDelayWd,3);
for(const [type,delta] of [['FS',5],['SS',2],['FF',0]]){
  const ev=structuredClone(events[0]); ev.fragnet.ties[1].type=type;
  const result=impact(revisions[1],ev,['M']);
  assert.equal(result.finish.days,delta,type);
  assert.equal(result.rows[0].days,delta);
}
const drag=computeForensicDrag(project).rows.find(r=>r.id==='B');
assert.deepEqual([drag.dragWd,drag.dragCost],[3,1500]);
const attr=computeWindowAttribution(revisions,events).totals;
assert.deepEqual([attr.totalDelayWd,attr.employerWd,attr.contractorWd,attr.concurrentWd,attr.compensableWd],[3,3,3,2,1]);
assert.equal(computeWindowAttribution(revisions,[events[0],{...events[1],from:'2024-07-19'}]).totals.concurrentWindows,0);
const pack=buildClaimsPackData({projectName:'<test>',project,revisions,events,tiaRun:tiaRun(revisions,events,['M'])});
assert.equal(pack.summary.totalObservedDelayWd,3);
assert.doesNotMatch(claimsPackHtml(pack),/<test>|NaN|undefined/);
assert.equal(JSON.stringify(project),before);
console.log('FS/SS/FF, milestone, drag, windows, claims and immutability passed');
const middle={...revisions[0],label:'Midpoint',project:{...plan,dataDate:2}};
const split=computeWindowAttribution([revisions[0],middle,revisions[1]],events);
assert.equal(split.totals.employerWd,3);
assert.equal(split.totals.concurrentWd,2);
const neutral={...events[0],id:'EV2',tag:'neutral'};
assert.equal(computeWindowAttribution(revisions,[...events,neutral]).totals.netEotWd,3);
const register={milestones:[{id:'M',act:'M',name:'Handover',contract:'2024-07-28',claims:[
  {ev:'EV0',claimed:3,awarded:2,notice:'N1'},
  {ev:'EV1',claimed:2,awarded:1,notice:'N2',status:'time-barred'}
]}]};
const claim=buildClaimsPackData({projectName:'Claims test',project,revisions,events,register});
assert.deepEqual([claim.summary.eotClaimedWd,claim.summary.eotAwardedWd,claim.summary.eotExcludedCount],[5,2,1]);
assert.match(claimsPackHtml(claim),/time-barred/);
console.log('Split windows, neutral overlap and excluded awards passed');
