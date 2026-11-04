// AUTO-DASH step 6 (AD-30): the stress runner (stress-dash.mjs) on the in-repo public datasets: the construction demo, j30 and j12051_2.
// Zero crashes; the construction demo (baseline + cost) passes every template; a pure-logic file is recorded, not hidden.
// The AIRL_P6_DIR run is `node scripts/stress-dash.mjs` (local report); here it SKIPs when the folder is missing, as in CI.
// Usage: node scripts/test-dash-stress.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { generateTemplates } from '../src/dashboard/templateGen.js';
import { stressOne, summarise, lessonsOf, hashOf } from './stress-dash.mjs';
import { P6_DIR } from './fixtures.mjs';
import { DASH_LESSONS, addDashLessons } from '../src/dashboard/stressLessons.js';
import { createLessons } from '../src/agent/brain.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T = generateTemplates();

// construction demo with an 80 % baseline and resource costs (the test-dash-gen.mjs set-up, built here by stressCtx)
const P = { ...E.buildConstruction(), ext: {} };
const blS = E.solveCPM({ ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) });
P.activities = P.activities.map(a => ({ ...a, blStart: blS.S[a.id], blFinish: blS.F[a.id] }));
const sm = (f) => E.buildFromSMText(readFileSync(new URL('../public/uploads/' + f, import.meta.url), 'utf8'), f);
const sets = [{ label: 'construction', project: P, meta: { day0: Date.UTC(2024, 6, 15) } }, { label: 'j30', project: sm('j30.sm/j301_1.sm') }, { label: 'j12051_2', project: sm('j12051_2.sm') }];

const R = sets.map(d => stressOne(d, T));
for (const r of R) {
  const s = summarise([r]);
  console.log(r.file + ': D' + r.profile.tier + ' baseline ' + r.profile.baseline + ', pass ' + s.passRate + ' % (tier-fit ' + s.tierFitPassRate + ' % of ' + s.tierFitRuns + '), fallback ' + s.fallbackRate + ' %, ' + s.msPerTile + ' ms per tile');
  ok(r.crashes.length === 0, r.file + ': zero crashes' + (r.crashes[0] ? '\n' + r.crashes[0].stack : ''));
  ok(r.templates.length === 300, r.file + ': all 300 templates ran');
}
const [c] = R, sc = summarise([c]);
ok(c.profile.baseline === 'imported' && c.profile.cost && c.profile.tier === 2, 'construction: imported baseline + cost plan = D2');
ok(sc.passRate === 100, 'construction: every template passes the gate (' + sc.passRate + ' %)');
ok(R.slice(1).every(r => r.profile.tier === 0 && r.profile.baseline === 'none'), 'PSPLIB files: no baseline, D0');
ok(R.slice(1).every(r => r.templates.every(t => t.pass || t.rules.length)), 'a failing template names its rule');

console.log('D1 (baseline, no resources or cost): no page fails the gate (R12 kept: fallbacks switch to D0/D1 KPIs)');
const D1 = { ...P, resources: [], activities: P.activities.map(a => ({ ...a, req: {} })) }, r1 = stressOne({ label: 'd1', project: D1, meta: {} }, T), s1 = summarise([r1]);
ok(r1.profile.tier === 1 && r1.crashes.length === 0, 'construction without resources = D1, zero crashes');
ok(s1.passRate === 100, 'D1: every template passes the gate (' + s1.passRate + ' %, failing ' + r1.templates.filter(t => !t.pass).length + ')');
const D0 = { ...D1, activities: D1.activities.map(({ blStart, blFinish, ...a }) => a) }, s0 = summarise([stressOne({ label: 'd0', project: D0, meta: {} }, T)]);
ok(s0.crashes === 0 && s0.passRate === 100, 'D0 (logic only, no baseline): every template passes the gate (' + s0.passRate + ' %)');

console.log('report helpers');
ok(/^[0-9a-f]{10}$/.test(hashOf('any name.xer')) && hashOf('a') !== hashOf('b'), 'file names become 10-hex hashes');
const L = lessonsOf(R);
ok(L.some(([p, cat]) => p === 'cost, no baseline' && cat === 'C49'), 'lessons: without a baseline the finish bridge (needs a baseline) always falls back');
ok(!L.some(([p, cat]) => p === 'cost, baseline' && cat === 'C49'), 'lessons: with a baseline the finish bridge fills');

console.log('stress lessons reach the lessons store (AD-40)');
const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
const store = createLessons(mem());
addDashLessons(store); addDashLessons(store);
ok(store.list().length === DASH_LESSONS.length && DASH_LESSONS.length > 0, 'added once (idempotent), ' + DASH_LESSONS.length + ' lessons');
ok(store.list().every(l => /^dash:/.test(l.key) && l.request && l.impact), 'every lesson has a dash: key, a request and an impact');
for (const cat of new Set(L.map(([, c]) => c))) ok(DASH_LESSONS.some(l => l.key.startsWith('dash:' + cat + ':')), 'stress lesson ' + cat + ' is in DASH_LESSONS');

if (!existsSync(P6_DIR)) console.log('SKIP  AIRL_P6_DIR missing: the local stress run (node scripts/stress-dash.mjs) is not part of this suite');
else console.log('info  AIRL_P6_DIR present: run node scripts/stress-dash.mjs for the local report');
console.log('\n' + n + ' checks passed');
