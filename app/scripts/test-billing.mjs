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

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall billing checks passed');
