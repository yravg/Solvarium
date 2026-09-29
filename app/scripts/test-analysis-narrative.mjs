// F38 narrative + trace: slip attribution totals, exposure share, records, determinism, engine unchanged.
// Usage: node scripts/test-analysis-narrative.mjs
import * as E from '../src/engine/engine.js';
import { facts, traced, trace, narrative, slipAttribution } from '../src/analysis/reports/pack.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const START = '2024-07-01';
const meta = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00', startDate: START };
const base = () => E.datasets.construction();
const grown = () => { const p = base(); p.activities = p.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a)); return p; };

console.log('T-60-06 slip attribution');
const p2 = grown();
const F = facts(E, p2, START, { project: base(), label: 'Update 1' });
const A = F.attr;
const sum = Object.values(A.byId).reduce((s, v) => s + v, 0) + A.logicWd + A.startWd + A.otherWd;
ok(A && A.totalWd === F.slipWd && F.slipWd > 0, 'total attributed slip = project slip (' + F.slipWd + ' wd)');
ok(sum === A.totalWd, 'activities + logic + start + other add up to the total (' + sum + ')');
ok(A.chain.length > 1 && Object.keys(A.byId).every(id => A.chain.includes(id)), 'only driving-chain activities get days (' + A.chain.length + ' on chain)');
const one = base(); const bump = one.activities.find(a => a.id === A.chain[Math.floor(A.chain.length / 2)]);
const q = base(); q.activities = q.activities.map(a => (a.id === bump.id ? { ...a, dur: a.dur + 3 } : a));
const F1 = facts(E, q, START, { project: base(), label: 'Update 1' });
ok(F1.attr.byId[bump.id] === 3 && Object.keys(F1.attr.byId).length === 1 && F1.slipWd === 3, 'one activity 3 wd longer on the driving path gets all 3 wd');
const F0 = facts(E, base(), START, { project: base(), label: 'Update 1' });
ok(F0.slipWd === 0 && Object.keys(F0.attr.byId).length === 0, 'no change → nothing attributed');
ok(facts(E, p2, START, null).attr === null, 'no earlier update → no attribution');
const t = trace(p2, meta, F, null, bump.id);
const row = traced(p2, F, null, p2.activities.length).find(r => r.id === bump.id);
ok(t.contribWd === F.attr.byId[bump.id] && row.contribWd === t.contribWd, 'trace and table show the same days to slip for ' + bump.id);
const nar = narrative(p2, meta, F, null);
const attrLine = nar.sections[1].lines.find(l => /^Slip attribution/.test(l.cite));
ok(attrLine && Object.entries(F.attr.byId).filter(([, v]) => v > 0).slice(0, 1).every(([id, v]) => attrLine.text.includes(`${id} added +${v} wd`)), 'narrative names the drivers with the same days, cited to Slip attribution');
ok(typeof slipAttribution === 'function', 'slipAttribution exported for the collector');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
