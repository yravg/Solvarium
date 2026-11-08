// P4 (docs/roadmap/skedy-principal-planner.md): local live-model probe of the schedule builder on the three
// synthetic offshore briefs (src/agent/samples/offshoreScenarios.js). Each brief runs twice: sample data
// (chat = null) and the connected Claude login (app/claudeCli.mjs, the owner's own sign-in). Both are scored
// with scoreBuild against the brief's reference, and with plannerChecks.plannerReview when that module exists
// (P2; imported dynamically so this probe runs before it lands).
//
// Not a CI suite and not in package.json: it needs the owner's sign-in and makes one model call per brief.
//   node scripts/probe-skedy-offshore-model.mjs [--model sonnet] [--only <scenario id>] [--out <file.json>] [--seed 1]
//
// --out refuses a path inside the repo unless it is under app/.probe/ (gitignored). The model reply is never written.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec, generate } from '../src/agent/scheduleBuilder.js';
import { scoreBuild } from '../src/agent/builderScore.js';
import { OFFSHORE_SCENARIOS, TODAY, scenarioById } from '../src/agent/samples/offshoreScenarios.js';
import { claudeChat, claudeStatus } from '../claudeCli.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(APP, '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : fallback; };
const model = opt('--model', 'sonnet');
const only = opt('--only', null);
const seed = Number(opt('--seed', '1'));
const out = opt('--out', null);

const inside = (base, p) => { const r = relative(base, p); return !!r && !r.startsWith('..') && !isAbsolute(r); };
if (out && inside(ROOT, resolve(out)) && !inside(join(APP, '.probe'), resolve(out))) {
  console.error('--out: write under app/.probe/ (gitignored) or outside the repo; the model reply is never written');
  process.exit(2);
}
if (!Number.isFinite(seed)) { console.error('--seed: a number'); process.exit(2); }
const scenarios = only ? [scenarioById(only)].filter(Boolean) : OFFSHORE_SCENARIOS;
if (only && !scenarios.length) {
  console.error('--only: unknown scenario "' + only + '". ids: ' + OFFSHORE_SCENARIOS.map(s => s.id).join(', '));
  process.exit(2);
}

// P2 may not be on this branch yet: the planner column is "n/a" without it.
let plannerReview = null;
try { const m = await import('../src/agent/plannerChecks.js'); if (typeof m.plannerReview === 'function') plannerReview = m.plannerReview; } catch { /* P2 not landed */ }

const schedule = scheduleApi({ E });
const problemsText = (ps) => (ps && ps.length ? ps.map(p => p.kind + (p.id && p.id !== '—' ? ':' + p.id : '')).join(',') : '-');
const plannerNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : v && Number.isFinite(v.score) ? v.score : null);

function row(scenario, reference, source, res, seconds) {
  const acts = res.project ? res.project.activities.length : (res.spec && res.spec.activities ? res.spec.activities.length : 0);
  let scored = null, planner = null;
  if (res.spec && res.project) {
    try { scored = scoreBuild(reference, { spec: res.spec, project: res.project }); } catch { scored = null; }
    if (plannerReview) { try { planner = plannerNum(plannerReview(scenario.planner, { spec: res.spec, project: res.project, dates: res.dates })); } catch { planner = null; } }
  }
  return {
    scenario: scenario.id, source, activities: acts,
    makespan: scored ? scored.got.makespan : null,
    score: scored ? scored.score : null,
    parts: scored ? scored.parts : null,
    planner, problems: problemsText(res.problems), seconds: +seconds.toFixed(1),
    names: ((res.spec && res.spec.activities) || []).slice(0, 12).map(a => a.name || a.id),
  };
}

const W = [14, 8, 4, 8, 5, 6, 5, 8, 5, 5, 5, 7, 28, 6];
const line = (c) => c.map((v, i) => String(v ?? '-').padEnd(W[i])).join(' ');
const HEAD = ['scenario', 'source', 'acts', 'makespan', 'score', 'phases', 'count', 'openEnds', 'cpm', 'seqs', 'dcma', 'planner', 'problems', 'time'];
const partsCells = (p) => (p ? [p.phases, p.count, p.openEnds, p.cpm, p.sequences, p.dcma].map(v => v.toFixed(2)) : ['-', '-', '-', '-', '-', '-']);
const rowLine = (r) => line([r.scenario, r.source, r.activities, r.makespan, r.score, ...partsCells(r.parts), r.planner == null ? 'n/a' : r.planner, r.problems, r.seconds + 's']);

const refs = new Map();
for (const s of scenarios) {
  const chk = checkSpec(schedule, s.reference, { ...s.answers, lang: 'en' }, TODAY);
  const ref = { spec: s.reference, project: chk.project };
  refs.set(s.id, ref);
  const makespan = chk.project ? E.solveCPM(chk.project).makespan : '-';
  console.log(`reference ${s.id}: ${chk.project ? chk.project.activities.length : 0} activities, ${makespan} wd` +
    (chk.problems.length ? '; problems: ' + problemsText(chk.problems) : '; no problems'));
}

console.log('\n' + line(HEAD));
const rows = [];
const writeOut = () => {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), JSON.stringify({ model, seed, rows }, null, 2));
  console.log('\nwrote ' + resolve(out));
};
for (const s of scenarios) {
  const t = Date.now();
  const res = await generate({ schedule, answers: s.answers, lang: 'en', chat: null, seed, today: TODAY });
  const r = row(s, refs.get(s.id), 'sample', res, (Date.now() - t) / 1000);
  rows.push(r);
  console.log(rowLine(r));
}

const status = await claudeStatus();
if (!status.ok) {
  console.log('\nNo live model: ' + status.detail);
  if (out) writeOut();
  process.exit(0);
}

console.log('\nmodel ' + model + (status.account ? ' (' + status.account + ')' : '') + ', timeout 180 s per call\n' + line(HEAD));
for (const s of scenarios) {
  const t = Date.now();
  try {
    const res = await generate({
      schedule, answers: s.answers, lang: 'en', modelId: model, seed, today: TODAY,
      chat: (system, messages) => claudeChat(model, system, messages, { timeout: 180000 }),
    });
    const r = row(s, refs.get(s.id), model, res, (Date.now() - t) / 1000);
    rows.push(r);
    console.log(rowLine(r));
    if (r.names.length) console.log('  ' + r.names.join(' | '));
  } catch (e) {
    const err = String((e && e.message) || e).slice(0, 160);
    rows.push({ scenario: s.id, source: model, error: err });
    console.log(s.id + ' ' + model + ': error: ' + err);
  }
}
if (out) writeOut();
