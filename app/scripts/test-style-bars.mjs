// Style toolbars (P6 / SP / Fuse / AIRL): every button resolves to an action, ids and keys are unique, home-group filter works.
import assert from 'node:assert/strict';
import { styleBars, styleOf, STYLES } from '../src/workspace/logic/styleBars.js';
const ctx = { t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'planner', tab: 'gantt', sub: {} };
const all = [...styleBars('plan', ctx, {}, true), ...styleBars('fuse', ctx, {}, true)];
assert.deepEqual([...new Set(all.map(b => b.style))].sort(), ['fuse', 'p6', 'sp'], 'three added families');
// Fuse keeps its own toolbars (Acumen Fuse & Risk): only Fuse bars on the Fuse tab, none of them in the Maintain set of the other groups, Maintain or not
const fuse = styleBars('fuse', ctx, {}, true);
assert.ok(fuse.length >= 6 && fuse.every(b => b.style === 'fuse' && b.gid === 'fuse'), 'Fuse tab: Fuse toolbars only');
assert.deepEqual(styleBars('fuse', ctx, {}, false).map(b => b.id), fuse.map(b => b.id), 'Fuse tab: same toolbars with Maintain off');
assert.ok(!styleBars('plan', ctx, {}, true).some(b => b.style === 'fuse'), 'Maintain: the Fuse toolbars stay on the Fuse tab');
assert.ok(['sub:risk:register', 'sub:risk:results', 'sub:timecost:crash', 'sub:assurance:scorecard', 'sub:forensics:compare'].every(s => fuse.some(b => b.c.items.some(i => i.act.do === 'sub' && 'sub:' + i.act.tab + ':' + i.act.sub === s))), 'Fuse & Risk: risk register, results, acceleration, index, forensics');
assert.equal(new Set(all.map(b => b.id)).size, all.length, 'bar ids unique');
const items = all.flatMap(b => b.c.items);
assert.equal(new Set(items.map(i => i.key)).size, items.length, 'item keys unique');
assert.equal(new Set(items.map(i => i.testid)).size, items.length, 'test ids unique');
assert.ok(items.every(i => i.act && i.act.do), 'every button has an action');
assert.ok(all.filter(b => b.style === 'p6').length >= 15, 'P6 toolbars (Project, Assign, Action, Check Schedule ...)');
const sched = styleBars('schedule', ctx, {}, false);
assert.ok(sched.length && sched.every(b => b.gid === 'schedule'), 'Maintain off: home group only');
assert.equal(styleOf({ id: 'edit' }), 'p6'); assert.equal(styleOf({ id: 'risk.run' }), 'airl');
assert.equal(STYLES.length, 4);
console.log('style bars ok:', all.length, 'toolbars,', items.length, 'buttons');
