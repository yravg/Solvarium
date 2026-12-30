import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATALOG, createStore } from '../src/projects/store.ts';
import { buildRulebookDemo } from '../src/demos/rulebookDemos.ts';
import { RULEBOOK_DEMO_KEYS } from '../src/demos/rulebookDemoCatalog.ts';
import { validateRisk } from '../src/analysis/risk/register.ts';
import { trainingDemo } from '../src/projects/demoTraining.ts';
import { DEMO_FOLDERS } from '../src/projects/demoFiles.ts';
import { INDUSTRY_SPECS, industryFiles } from '../src/demos/industry/catalog.js';
import { industryDemoBytes } from '../src/demos/industry/browser.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { importModes } from '../src/io/spiderModes.ts';
import { modesOf, modeSettings, descPaneResult } from '../src/dashboard/panes.js';
import { fieldColumns } from '../src/workspace/logic/spiderFieldList.js';
import { ganttViewHelpers } from '../src/state/ganttViewHelpers.ts';
import * as E from '../src/engine/engine.js';
const bytes = f => readFileSync(new URL('../public/uploads/' + f, import.meta.url));
const reference = importModes(JSON.parse(bytes('solvarium-demo/meupredio/meupredio.json')).layouts).modes;
assert.equal(reference.length, 32);
let checked = 0, applied = 0, charts = 0;
const gaps = new Map();
function check(p, label, startIso = '2024-07-15') {
  const modes = modesOf(p), cpm = E.solveCPM(p);
  assert.ok(cpm.ok && cpm.makespan > 0, label);
  assert.equal(new Set(modes.map(m => m.code)).size, modes.length);
  assert.equal(trainingDemo(p), p);
  for (const key of ['F32','F49','F58','F59','F64','F72','TLC']) assert.ok(p.ext[key], label + ' ' + key);
  const priced = ganttViewHelpers.gtCostPlan.call({ state: { startDate: startIso } }, p, cpm);
  const fields = new Set();
  for (const ref of reference) {
    const m = modes.find(x => x.name === ref.name);
    assert.ok(m, label + ' ' + ref.code);
    const patch = modeSettings(m);
    assert.equal(patch.layoutId, 'm:' + m.code);
    assert.equal(patch.panels.length, ref.panes.length);
    assert.ok(patch.fieldCols.length, label + ' ' + m.code);
    for (const col of patch.fieldCols) fields.add(col);
    for (const {desc} of patch.panels) {
      const r = descPaneResult(p, cpm, desc, { priced, startIso });
      if (!r.series.some(s => s.pts.some(pt => Number.isFinite(pt.v)))) {
        const key = desc.query.source + ':' + r.note;
        if (!gaps.has(key)) gaps.set(key, new Set());
        gaps.get(key).add(label.split('.')[0]);
      }
      charts++;
    }
    applied++;
  }
  const known = new Set(fieldColumns(p, [...fields], {cpm}).cols.map(r => r.id));
  for (const m of modes.filter(x => reference.some(r => r.name === x.name))) assert.ok(modeSettings(m).fieldCols.some(id => known.has(id)), label + ' ' + m.name);
  checked++;
}
const authored = new Set();
const scheduleOf = project => project.activities.map(({ id, name, dur, preds, req, cal, wbsCode }) =>
  ({ id, name, dur, preds, req, cal, wbsCode }));
function checkAuthored(project, original, label) {
  assert.ok(!project.ext.SPMODES?.trainingVersion, label + ' stays in its authored planning mode');
  assert.deepEqual(scheduleOf(project), scheduleOf(original), label + ' preserves its activity schedule');
  assert.deepEqual(project.ext.F66, original.ext.F66, label + ' preserves its authored risk settings');
  assert.deepEqual(project.ext.F187, original.ext.F187, label + ' preserves its model inventory and links');
}

for (const entry of CATALOG.filter(e => e.shelf === 'demos' || e.tutorial)) {
  const db = new Map();
  const openStore = () => createStore({ E, storage: { getItem:k=>db.get(k), setItem:(k,v)=>db.set(k,v), removeItem:k=>db.delete(k) }, fetchText:async f=>bytes(f).toString() });
  const store = openStore();
  const row = await store.createProject({ from_template: entry.key });
  const original = entry.rulebook && buildRulebookDemo(entry.rulebook, E);
  for (const c of row.cutoffs) {
    const before = [...db], v = await store.loadVersion(c.id);
    assert.deepEqual([...db], before);
    if (original) {
      authored.add(entry.key);
      checkAuthored(v.project, original, entry.key);
      const risks = store.loadRecords(c.id, 'risk');
      const activityIds = new Set(original.activities.map(a => a.id));
      assert.ok(risks.length && risks.every(r => !validateRisk(r, activityIds)), entry.key + ' stores risks on real activities');
      const reopened = openStore();
      checkAuthored((await reopened.loadVersion(c.id)).project, original, entry.key + ' after reopen');
      assert.deepEqual(reopened.loadRecords(c.id, 'risk'), risks, entry.key + ' reopens with its risk register');
      assert.deepEqual([...db], before);
    } else {
      check(v.project, entry.key, v.startDate || undefined);
    }
  }
  if (entry.key === 'demo-riv') {
    const real = await store.createProject({ project: E.datasets.construction() });
    assert.ok(!(await store.loadVersion(real.cutoffs[0].id)).project.ext?.SPMODES);
  }
}
assert.deepEqual([...authored].sort(), [...RULEBOOK_DEMO_KEYS].sort());
function file(b, name, domain) {
  const {project, meta} = readSchedule(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), name, {});
  const start = project.startDate || meta.startDate, before = E.solveCPM(project);
  const demo = trainingDemo(project, domain, start);
  assert.deepEqual(E.solveCPM(demo).S, before.S);
  check(demo, name, start);
}
for (const folder of DEMO_FOLDERS) for (const [name] of folder.files) file(bytes('demo-files/' + folder.id + '/' + name), name, 'offshore');
for (const spec of INDUSTRY_SPECS) for (const {name} of industryFiles(spec)) file(await industryDemoBytes(name), name, spec.id);
console.log({checked, applied, charts, authored: authored.size}, [...gaps].map(([k,v])=>[k,[...v].slice(0,12)]));
assert.equal(gaps.size, 0);
