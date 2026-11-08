// Local probe (C4, not CI): Skedy's principal-planner review on the owner's real schedules. Paths come only from the gitignored
// scripts/fixtures.local.json key "skedy-real": [{ path, industry?, versions?: [path, ...] }] (absolute paths, never in a tracked file).
// Per file: DCMA summary, the industry pack's planner checks that apply to a schedule someone else built (concepts, sequences,
// milestones, logic), and the update cycle when `versions` lists statused versions (oldest first, baseline first).
// Prints counts and pack concept names only; activity names of the real schedule are printed only with --names (screen only).
//   node scripts/probe-skedy-real.mjs [--names]
import { existsSync, readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { spiderToProject } from '../src/io/spider.js';
import { runHealth, dcmaSummary } from '../src/agent/dcma.js';
import { plannerReview } from '../src/agent/plannerChecks.js';
import { packById, detectIndustry } from '../src/agent/industry/index.js';
import { updateCycle } from '../src/agent/update/periodUpdate.js';

const LOCAL = new URL('./fixtures.local.json', import.meta.url);
const list = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8'))['skedy-real'] || [] : [];
if (!list.length) { console.log('SKIP  probe-skedy-real: no "skedy-real" entries in scripts/fixtures.local.json'); process.exit(0); }
const names = process.argv.includes('--names');

const load = (p) => {
  const text = readFileSync(p, /\.xer$/i.test(p) ? 'latin1' : 'utf8');
  return (/\.xer$/i.test(p) ? xerToProject(text) : spiderToProject(text)).project;
};

for (const [i, f] of list.entries()) {
  const tag = 'real-' + (i + 1);
  if (!f.path || !existsSync(f.path)) { console.log(`SKIP  ${tag}: file missing`); continue; }
  const project = load(f.path);
  const cpm = E.solveCPM(project);
  const pack = packById(f.industry) || packById(detectIndustry(project.name || ''));
  console.log(`\n${tag}: ${project.activities.length} activities, makespan ${cpm.makespan} wd, industry ${pack ? pack.id : 'not detected'}`);
  const health = runHealth(project, cpm);
  const s = dcmaSummary(health);
  console.log(`  DCMA: ${typeof s === 'string' ? s : JSON.stringify(s)}`);
  for (const h of health.filter(x => x.status === 'fail')) console.log(`    FAIL ${h.no || h.code} ${h.title}: ${h.message}`);
  if (pack) {
    // A real schedule has its own vessels and critical path: check only what a pack can say about any schedule of the industry.
    const planner = { concepts: pack.concepts, sequences: pack.sequences, milestones: pack.milestones, vessels: [], exclusive: [], critical: [] };
    const r = plannerReview(planner, { spec: {}, project }, { workdays: pack.calendar.workdays });
    for (const c of r.checks.filter(c => !['calendar', 'vessels', 'exclusive', 'critical', 'justInTime'].includes(c.id))) {
      console.log(`  ${c.pass ? 'PASS' : 'FAIL'} ${c.id} ${c.value ?? ''}${names ? '  ' + (c.detail || '') : ''}`);
    }
    const hit = Object.entries(pack.concepts).map(([k, re]) => [k, project.activities.filter(a => re.test(a.name || '')).length]);
    console.log('  concepts matched: ' + hit.map(([k, n]) => `${k} ${n}`).join(', '));
  }
  if (Array.isArray(f.versions) && f.versions.length > 1) {
    const vs = f.versions.filter(existsSync).map(load);
    for (const [k, p] of updateCycle(vs).entries()) console.log(`  period ${k + 1}: ${p.narrative[0] || ''}`);
  }
}
