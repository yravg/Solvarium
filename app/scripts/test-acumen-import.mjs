import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { readRiskOutputs, readAfwTree } from '../src/io/afw.js';
import { importAcumen, quantile, projectImport } from '../src/io/acumenImport.js';
const side = Buffer.alloc(73);
for (const [i, v] of [[0,3],[12,44],[24,57],[36,65],[44,1],[56,1],[57,1],[65,1]]) side.writeUInt32LE(v,i);
assert.equal(quantile([[300,1],[100,2],[200,1]],.5),100);
assert.equal(quantile([], .8), null);
assert.equal((await importAcumen('trial.riskoutputs',side)).critical[0],1);
for (const [i,v] of [[0,5],[12,0],[24,45],[36,88],[48,2],[52,4],[56,2],[57,0],[61,99],[65,2]]) { const b=Buffer.from(side); b.writeUInt32LE(v,i); assert.throws(()=>readRiskOutputs(b)); }
for(const b of [Buffer.alloc(0),Buffer.from('not a workbook'),gzipSync('junk'),Buffer.from([2,0,0,0,0,0,0])]) await assert.rejects(importAcumen('invalid.afw',b));
assert.throws(()=>readAfwTree(new Uint8Array([2,0,0,0,0,1,0])));
const a={Id:'A',Description:'Test',RemainingDuration:600,DurationUncertainty:{Type:0,Min:540,Mode:600,Max:780,UseUncertainty:true},ExistancePct:1};
const p=projectImport({root:{Projects:[{ActivityList:[a],RiskAnalysisResults:{Finish:{Table:[[100,2],[200,1]]},},RiskAnalysis:{Outputs:{IterationsRun:3}}}]},objs:new Map()},0);
assert.equal(p.unc.rows[0].maxPct,1.3);assert.equal(p.p80,200);assert.equal(p.iterations,3);
const projectWith = changes => projectImport({root:{Projects:[{ActivityList:[a], ...changes}]},objs:new Map()},0);
assert.throws(()=>projectWith({ActivityList:[a,a]}), /duplicate/);
const event={Id:'R',Type:0,DistributionType:0,IsEnabled:true};
const bad=projectWith({RiskRegister:{Events:[event],ActivityEvents:[{Activity:a,Event:event}]}});
assert(bad.registerSkipped>0 && !bad.uncSkipped);
assert(projectWith({RiskRegister:{Events:[{...event,DistributionType:9}]}}).registerSkipped>0);
const xml='<MetricLibrary version="1"><Group name="A"><Metric name="A" weight="1" formula="COUNT" highlight="true"><PrimaryFilter/></Metric></Group></MetricLibrary>';
assert.equal((await importAcumen('a.xml',Buffer.from(xml),'metrics')).groups[0].name,'A');
await assert.rejects(importAcumen('a.xml',Buffer.from('<unknown/>'),'metrics'));
const dir=process.env.ACUMEN_ARCHIVE;
if(dir){let stats={},fail=0;for(const f of fs.readdirSync(dir,{recursive:true}).sort().filter(f=>/\.(afw|riskoutputs|uncertaintytemplate|eventtemplate)$/i.test(f))){const ext=path.extname(f);try{const x=await importAcumen(path.basename(f),fs.readFileSync(path.join(dir,f)));if(ext==='.afw'){assert(x.projects.length);for(const p of x.projects){assert(p.rows.length);assert(p.rows.every(r=>typeof r.id==='string'));if(p.iterations&&p.finish.length)assert.equal(p.finish.reduce((s,v)=>s+v[1],0),p.iterations);if(p.register)assert(p.register.links.every(l=>p.rows.some(a=>a.id===l.act)));} console.log('AFW',x.groups.length,x.projects.map(p=>[p.rows.length,p.iterations,p.register?.events.length,p.unc?.rows.length,p.skipped]));}else if(ext==='.riskoutputs'){assert(x.iterations>0&&x.critical.length===x.activities);assert(x.critical.every(n=>n<=x.iterations));}stats[ext]=(stats[ext]||0)+1;}catch(e){fail++;console.log('REFUSED',ext,e.message.slice(0,120));}}console.log(stats,{fail});if(fail)process.exitCode=1;}
console.log('Acumen import checks complete');
