// Verifies 100% Solvarium feature coverage across Enrico's MeuPredio training project,
// Riverside Depot (DEMO-RIV), the 5-period Corridor/Bridge series, all 8 industry demos,
// all 8 sample projects, and all 5 clean-room P6 XER files.
// Usage: npm run test:demo-feature-coverage
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { spiderToProject } from '../src/io/spider.js';
import { decodeSlvDocument, SLV_DOMAINS } from '../src/io/slvFormat.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { createStore, catalogEntry } from '../src/projects/store.ts';
import { buildSample, SAMPLE_BUILDERS } from '../src/projects/samples.ts';
import { DEMO_FOLDERS } from '../src/projects/demoFiles.ts';
import { INDUSTRY_SPECS, buildIndustryProject } from '../src/demos/industry/index.ts';

const UPLOADS = fileURLToPath(new URL('../public/uploads/', import.meta.url));
let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const fetchText = async (rel) => readFileSync(join(UPLOADS, rel), 'utf8');

console.log('1. MeuPredio (Enrico training project: .sprj + .json + .slv + DEMO-MEUPREDIO)');
{
  const sprjPath = join(UPLOADS, 'solvarium-demo/meupredio/MeuPredio2022-07.1000.sprj');
  const jsonPath = join(UPLOADS, 'solvarium-demo/meupredio/meupredio.json');
  const slvPath = join(UPLOADS, 'solvarium-demo/meupredio/meupredio.slv');
  ok(existsSync(sprjPath) && existsSync(jsonPath) && existsSync(slvPath), 'MeuPredio .sprj, .json, and .slv all shipped');

  const sp = sprjToSpiderJSON(readFileSync(sprjPath), { name: 'MeuPredio2022-07.1000.sprj' });
  ok(sp._decoder.errors.length === 0 && sp.activities.length >= 90 && sp.links.length >= 85, `MeuPredio .sprj decodes losslessly (${sp.activities.length} acts, ${sp.links.length} links, 0 errors)`);

  const { project: fromSprj } = spiderToProject(sp, {});
  const cpmSprj = E.solveCPM(fromSprj);
  ok(cpmSprj.ok && cpmSprj.makespan > 0, `MeuPredio .sprj solves CPM cleanly (makespan ${cpmSprj.makespan} d)`);
  ok((fromSprj.ext?.F59?.materials?.length || 0) >= 10, `MeuPredio F59 materials preserved (${fromSprj.ext?.F59?.materials?.length || 0})`);
  ok((fromSprj.ext?.F32?.components?.length || 0) >= 5 && (fromSprj.ext?.F58?.centres?.length || 0) >= 4, 'MeuPredio F32 costs & F58 cost centres preserved');
  ok((fromSprj.ext?.F64?.tranches?.length || 0) >= 8, `MeuPredio F64 funding tranches extracted (${fromSprj.ext?.F64?.tranches?.length || 0})`);
  ok((fromSprj.ext?.F49?.fields?.length || 0) >= 6, `MeuPredio F49 user fields preserved (${fromSprj.ext?.F49?.fields?.length || 0})`);

  const slvRes = decodeSlvDocument(readFileSync(slvPath));
  ok(slvRes.ok && SLV_DOMAINS.every((d) => slvRes.doc[d] != null), `meupredio.slv round-trips all ${SLV_DOMAINS.length} SLV1 domains`);

  const entry = catalogEntry('demo-meupredio');
  ok(entry && entry.code === 'DEMO-MEUPREDIO' && entry.shelf === 'demos', 'DEMO-MEUPREDIO registered prominently on Demos shelf');
  const store = createStore({ E, storage: memStorage(), fetchText });
  const row = await store.createProject({ from_template: 'demo-meupredio' });
  const loaded = await store.loadVersion(row.cutoffs[0].id);
  const cpm = E.solveCPM(loaded.project);
  ok(cpm.ok && cpm.makespan > 0, `DEMO-MEUPREDIO catalog clone opens & solves CPM (${cpm.makespan} d)`);
  ok(!!loaded.project.ext?.F72 && !!loaded.project.ext?.TLC && (loaded.project.ext?.F64?.tranches?.length || 0) >= 8, 'DEMO-MEUPREDIO carries F72 Time x Location, TLC chart, and F64 funding tranches');
}

console.log('2. Riverside Depot (DEMO-RIV) & Corridor 5-Update Series (.json + .slv)');
{
  const store = createStore({ E, storage: memStorage(), fetchText });
  const riv = await store.createProject({ from_template: 'demo-riv' });
  const { project: p } = await store.loadVersion(riv.cutoffs[0].id);
  const cpm = E.solveCPM(p);
  ok(cpm.ok && cpm.makespan === 129, `DEMO-RIV keeps exact CPM makespan (${cpm.makespan} d)`);
  ok(Object.keys(p.calendars || {}).length >= 2, 'DEMO-RIV carries multi-calendar + holiday exceptions');
  ok(!!p.ext?.F32?.components?.length && !!p.ext?.F58?.centres?.length && !!p.ext?.F59?.materials?.length && !!p.ext?.F64?.tranches?.length, 'DEMO-RIV carries F32, F58, F59, and F64');
  ok(!!p.ext?.F49?.fields?.length && !!p.ext?.F72 && !!p.ext?.TLC && !!p.ext?.F21?.structures?.length && !!p.ext?.F76, 'DEMO-RIV carries F49 UDFs, F72/TLC, F21 OBS/MBS/RBS, and F76 alerts');
  ok(!!p.dictionaries?.roles?.length && !!p.dictionaries?.epsPath?.length && !!p.risk?.threePoint && !!p.forensics?.tiaFragnets?.length, 'DEMO-RIV carries F213/F214 dictionaries/EPS, 3-point risk, and TIA fragnet');

  const bridgeWorkCwdRates = [];
  for (const v of [1, 2, 3, 4, 5]) {
    const raw = readFileSync(join(UPLOADS, `solvarium-demo/corridor_${v}.json`), 'utf8');
    const { project: cp } = spiderToProject(raw, {});
    const cc = E.solveCPM(cp);
    ok(cc.ok && (cp.ext?.F64?.tranches?.length || 0) >= 4 && (cp.ext?.F49?.fields?.length || 0) >= 5 && !!cp.ext?.F72, `corridor_${v}.json solves CPM & carries F64/F49/F72`);
    const exportData = JSON.parse(raw);
    const fixed = exportData.activitiesCosts.find(row => row.OperCode === 'PRE-CWD' && row.CostCode === 'sbc');
    bridgeWorkCwdRates.push(Number(fixed?.Fix));
    const completed = new Set(exportData.activities.filter(row => row.FactFin).map(row => row.Code));
    ok(exportData.activitiesCosts.filter(row => row.CostCode === 'sbc' && row.Fix != null && completed.has(row.OperCode)).every(row => Number(row.Fix) === 0), `corridor_${v}.json carries no remaining fixed subcontract rate for completed work`);
  }
  ok(bridgeWorkCwdRates.join(',') === '420000,20000,0,0,0', 'PRE-CWD keeps only the remaining fixed rate across the five updates');
  const brSlv = decodeSlvDocument(readFileSync(join(UPLOADS, 'solvarium-demo/corridor_5.slv')));
  ok(brSlv.ok && SLV_DOMAINS.every((d) => brSlv.doc[d] != null), 'corridor_5.slv round-trips all 10 SLV1 domains');
  const nativeFixed = brSlv.doc?.extensions?.F32?.entries?.find(row => row.kind === 'activity' && row.obj === 'PRE-CWD' && row.comp === 'sp_sbc');
  ok(nativeFixed?.fix === 0, 'corridor_5.slv retains the matching zero remaining fixed rate');
}

console.log('3. All 8 industry specs (full Spider-Project depth)');
for (const spec of INDUSTRY_SPECS) {
  const sp = buildIndustryProject(spec, { version: 5, scenario: 'base' });
  const { project } = spiderToProject(sp, {});
  const cpm = E.solveCPM(project);
  const hasStockSupply = (sp.activitiesMaterials || []).some((m) => Number(m.Fix) < 0);
  const hasMultiCal = (sp.calendars || []).length >= 2 && (sp.excepts || []).length >= 2;
  const hasVarLoad = (sp.assigns || []).some((a) => a.Variable === 'Yes');
  const hasStrict = (sp.links || []).some((l) => l.Severity === 'Strict');
  const okAll = cpm.ok && hasStockSupply && hasMultiCal && hasVarLoad && hasStrict
    && (project.ext?.F32?.components?.length || 0) >= 7
    && (project.ext?.F58?.centres?.length || 0) >= 2
    && (project.ext?.F59?.materials?.length || 0) >= 3
    && (project.ext?.F64?.tranches?.length || 0) >= 4
    && (project.ext?.F49?.fields?.length || 0) >= 5
    && !!project.ext?.F72
    && (project.ext?.F34?.archive?.length || 0) >= 1
    && (sp.monteCarlo || []).length >= 100;
  ok(okAll, `industry/${spec.id}: CPM + multi-cal + stock supply + var load + strict links + F32/F58/F59/F64/F49/F72/F34 + MC`);
}

console.log('4. All 8 sample projects & 5 clean-room P6 XER files');
for (const key of Object.keys(SAMPLE_BUILDERS)) {
  const p = buildSample(key, { enrich: true });
  const cpm = E.solveCPM(p);
  const okAll = cpm.ok
    && Object.keys(p.calendars || {}).length >= 2
    && (p.ext?.F32?.components?.length || 0) >= 4
    && (p.ext?.F58?.centres?.length || 0) >= 2
    && (p.ext?.F59?.materials?.length || 0) >= 3
    && (p.ext?.F64?.tranches?.length || 0) >= 4
    && (p.ext?.F49?.fields?.length || 0) >= 5
    && !!p.ext?.F72 && !!p.ext?.TLC
    && (p.ext?.F21?.structures?.length || 0) >= 3
    && !!p.dictionaries?.epsPath?.length
    && !!p.forensics?.tiaFragnets?.length;
  ok(okAll, `sample/${key}: CPM + multi-cal + F32/F58/F59/F64/F49/F72/TLC/F21 + EPS + TIA`);
}

for (const folder of DEMO_FOLDERS) {
  for (const [name] of folder.files) {
    const buf = readFileSync(join(UPLOADS, 'demo-files', folder.id, name));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    const r = await readSchedule(ab, name, {});
    const cpm = E.solveCPM(r.project);
    ok(cpm.ok && r.project.activities.length >= 50, `xer/${name}: imports & solves CPM (${r.project.activities.length} acts)`);
  }
}

console.log('5. FPSO Atlantico Sul full-lifecycle EPCIC demo (DEMO-FPSO: 6 updates + .slv + .xer + records)');
{
  const fpsoEntry = catalogEntry('demo-fpso');
  ok(fpsoEntry && fpsoEntry.code === 'DEMO-FPSO' && fpsoEntry.shelf === 'demos', 'DEMO-FPSO registered prominently on Demos shelf');
  const fpsoSlv = decodeSlvDocument(readFileSync(join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic.slv')));
  ok(fpsoSlv.ok && SLV_DOMAINS.every((d) => fpsoSlv.doc[d] != null), 'fpso_epcic.slv round-trips all 10 SLV1 domains');
  const store = createStore({ E, storage: memStorage(), fetchText });
  const row = await store.createProject({ from_template: 'demo-fpso' });
  ok(row.cutoffs.length === 6, 'DEMO-FPSO opens with all 6 beginning-to-end EPCIC cutoffs');
  const active = await store.loadVersion(row.cutoffs[4].id);
  const cpm = E.solveCPM(active.project);
  ok(cpm.ok && !!active.project.ext?.F72 && !!active.project.ext?.TLC && (active.project.ext?.F64?.tranches?.length || 0) === 8, 'DEMO-FPSO carries F72/TLC Time x Location & 8 F64 tranches');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
