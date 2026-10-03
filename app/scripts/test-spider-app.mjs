// The Spider minute engine inside the app (calculation profile, edits that keep the Spider source live, the Spider columns,
// the parity card, Spider RSC levelling and what survives a reload). Pure logic only: no DOM. The screens are covered by
// scripts/test-spider-ui.mjs. Synthetic Spider JSON built here and in scripts/spider-synth.mjs (2024-01-01 is a Monday), no client data.
// The optional gate at the end runs the same checks on the owner's real exports (AIRL_SPIDER_DIR, AIRL_SPIDER_MAP) and skips without them.
//
// Usage: npm run test:spider-app
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import * as SP from '../src/io/spider.js';
import { BASE, act, link, build, sd, iso } from './spider-synth.mjs';
import { spiderFixture, SPIDER_RSC_KEYS, SPIDER_KEYS } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1, load = 100) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: String(load) });

// a small project that uses every table the levelling reads: capacity, a crew, a skill pool, Prior, ALAP, an adjusted activity, a hammock
export function rscProject() {
  return build({
    acts: [act('A', 16, { Prior: '5' }), act('B', 8), act('C', 8, { Alap: 'ALAP' }), act('D', 16, { f_Adjusted: 'Yes' }), act('H', 0, { DPH: 'Hammock' }), act('E', 8)],
    links: [link('A', 'C'), link('B', 'D'), link('C', 'E'), link('A', 'H'), link('E', 'H')],
    over: {
      resources: [res('R1', 1), res('R2', 2, { f_UseInSched: 'Yes' }), res('R3', 1, { Calen: 'RC' })],
      resourcesSkills: [{ Code: 'POOL', Name: 'Pool', ContentCodes: 'R R1  100 |R R3  100' }],
      resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 R1 R 100 |1 R2 R 100' }, { Code: 'M1', Name: 'One of pool', ContentCodes: '1 POOL P 100' }],
      assignsResourcesMults: [{ OperCode: 'D', Code: 'CRW', Number: '1' }, { OperCode: 'E', Code: 'M1', Number: '1' }],
      assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R2', 2, 50)],
    },
  });
}

// ---------------------------------------------------------------- 1. the source kept on the project is enough to level and to drag
t('reduced source: levelling and drag from project.spiderSource equal the full file', () => {
  const spj = rscProject();
  const { project } = SP.spiderToProject(spj);
  const src = project.spiderSource;
  ok(!!src, 'import keeps a Spider source');
  for (const [tbl, col] of [['activities', 'Prior'], ['activities', 'Alap'], ['activities', 'f_Adjusted'], ['resources', 'Number'], ['assigns', 'Load'], ['resourcesMults', 'ContentCodes'], ['resourcesSkills', 'ContentCodes'], ['assignsResourcesMults', 'Number']]) {
    ok((src[tbl] || []).some(r => r[col] !== undefined), `source keeps ${tbl}.${col}`);
  }
  const lv = (x) => { const net = NW.networkFromSpider(x), model = RSC.readSpiderResourceModel(x); return { net, r: RSC.solveSpiderRsc(net, model, {}) }; };
  const a = lv(spj), b = lv(src);
  ok(a.r.ok && b.r.ok, 'both level');
  eq(JSON.stringify(b.r.S), JSON.stringify(a.r.S), 'identical levelled starts');
  eq(JSON.stringify(b.r.F), JSON.stringify(a.r.F), 'identical levelled finishes');
  eq(JSON.stringify(b.r.links.map(l => [l.pred, l.succ, l.resource])), JSON.stringify(a.r.links.map(l => [l.pred, l.succ, l.resource])), 'identical generated resource dependencies');
  const da = computeSpiderDrag(a.net), db = computeSpiderDrag(b.net);
  eq(JSON.stringify(db.hours), JSON.stringify(da.hours), 'identical CPM drag in hours (f_Adjusted kept)');
});

// ---------------------------------------------------------------- optional gate: the owner's real exports
const DIR = process.env.AIRL_SPIDER_DIR;
if (!DIR) console.log('real exports: SKIP (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
else {
  const load = (key) => { const f = spiderFixture(key); return existsSync(f) ? SP.parseSpiderJSON(readFileSync(f, 'utf8')) : null; };
  for (const key of SPIDER_RSC_KEYS) {
    const spj = load(key); if (!spj) continue;
    t('real export ' + key + ': reduced source levels like the full file', () => {
      const { project } = SP.spiderToProject(spj);
      if (!project.spiderSource) { ok(true, 'too large to keep (skipped)'); return; }
      const lv = (x) => { const net = NW.networkFromSpider(x, { unit: 1000 }), model = RSC.readSpiderResourceModel(x); return RSC.solveSpiderRsc(net, model, {}); };
      const a = lv(spj), b = lv(project.spiderSource);
      ok(a.ok && b.ok && JSON.stringify(a.S) === JSON.stringify(b.S) && JSON.stringify(a.F) === JSON.stringify(b.F), 'identical levelled dates (' + a.S.length + ' activities, source ' + Math.round(JSON.stringify(project.spiderSource).length / 1024) + ' KB)');
    });
  }
}

console.log(`\n${fails ? '✗' : '✓'} spider-app suite ${fails ? 'FAILED' : 'passed'} (${passes} checks${fails ? ', ' + fails + ' failed' : ''})`);
process.exit(fails ? 1 : 0);
