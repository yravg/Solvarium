// Plans, billing, legal and webhooks (Phase 3, M13-M14). Usage: node scripts/test-billing.mjs
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { PLANS, planFor, isUnlimited, BUYABLE } from '../src/billing/plans.js';
import { FREE_PLAN } from '../src/analysis/reports/plan.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const three = async (api) => { const r = []; for (let i = 0; i < 3; i++) { try { r.push(await api.createProject({ from_template: 'blank' })); } catch (e) { r.push(e); } } return r; };

console.log('plans (T-13-01)');
{
  ok(PLANS.free.activeLimit === FREE_PLAN.activeLimit && PLANS.free.archivesPerWeek === FREE_PLAN.archivesPerWeek, 'free plan reuses the F46 rules: 2 active, 2 archives a week');
  ok(isUnlimited(PLANS.pro) && isUnlimited(null) && !isUnlimited(PLANS.free), 'pro and the local build are unlimited; free is not');
  ok(planFor('nope') === PLANS.free && BUYABLE.join() === 'pro' && PLANS.team.available === false, 'unknown tier falls back to free; only pro is on sale; team later (D4)');
  const free = createStore({ E, storage: mem(), plan: planFor('free'), fetchText: async () => '' });
  const rf = await three(free);
  ok(rf.filter(x => x instanceof Error).length === 1 && /2 active projects/.test(rf[2].message), 'free: third project refused → ' + (rf[2].message || 'allowed'));
  ok(free.planStatus().limit === 2, 'free account shows 2 active projects');
  const pro = createStore({ E, storage: mem(), plan: planFor('pro'), fetchText: async () => '' });
  const rp = await three(pro);
  const s = pro.planStatus();
  ok(rp.every(x => !(x instanceof Error)) && s.used === 3 && s.limit === Infinity && s.readOnlyIds.length === 0, 'pro: three projects, none read-only, limit unlimited');
}

console.log('offline single-file build shows no plan UI (T-14-05)');
{
  globalThis.window = { __AIRL_EMBED__: {} }; // what build-singlefile.mjs sets before the bundle runs
  const off = await import('../src/analysis/context.js?offline');
  delete globalThis.window;
  const on = await import('../src/analysis/context.js');
  ok(off.OFFLINE_BUILD && !off.AREAS.projects.subs.some(x => x.key === 'limits'), 'offline: no Plan & limits screen (slot counter, limit messages)');
  ok(!on.OFFLINE_BUILD && on.AREAS.projects.subs.some(x => x.key === 'limits'), 'web build keeps Plan & limits');
  const local = createStore({ E, storage: mem(), fetchText: async () => '' }); // App.jsx creates the store without a plan
  const r = [...await three(local), ...await three(local)].slice(0, 5);
  ok(r.every(x => !(x instanceof Error)) && local.planStatus().enforced === false, 'offline store imports a third, fourth and fifth project without refusal');
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall billing checks passed');
