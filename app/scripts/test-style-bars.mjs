// Style toolbars (P6 / SP / Fuse / AIRL): every button resolves to an action, ids and keys are unique, home-group filter works.
import assert from 'node:assert/strict';
import { styleBars, styleOf, STYLES } from '../src/workspace/logic/styleBars.js';
const ctx = { t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'planner', tab: 'gantt', sub: {} };
const all = [...styleBars('plan', ctx, {}, true), ...['projects', 'assurance', 'risk', 'timecost', 'dash', 'forensics'].flatMap(tab => styleBars('fuse', { ...ctx, tab }, {}, true))].filter((b, i, a) => a.findIndex(x => x.id === b.id) === i);
assert.deepEqual([...new Set(all.map(b => b.style))].sort(), ['fuse', 'p6', 'sp'], 'three added families');
// Fuse keeps its own toolbars (Acumen Fuse & Risk): only Fuse bars on the Fuse tab, none of them in the Maintain set of the other groups, Maintain or not
const fuse = ['projects', 'assurance', 'risk', 'timecost', 'dash', 'forensics'].flatMap(tab => styleBars('fuse', { ...ctx, tab }, {}, true)).filter((b, i, a) => a.findIndex(x => x.id === b.id) === i);
assert.ok(fuse.length >= 6 && fuse.every(b => b.style === 'fuse' && b.gid === 'fuse'), 'Fuse tab: Fuse toolbars only');
assert.ok(!styleBars('plan', ctx, {}, true).some(b => b.style === 'fuse'), 'Maintain: the Fuse toolbars stay on the Fuse tab');
assert.ok(['sub:risk:register', 'sub:risk:results', 'sub:timecost:crash', 'sub:assurance:scorecard', 'sub:forensics:compare'].every(s => fuse.some(b => b.c.items.some(i => i.act.do === 'sub' && 'sub:' + i.act.tab + ':' + i.act.sub === s))), 'Fuse & Risk: risk register, results, acceleration, index, forensics');
assert.equal(new Set(all.map(b => b.id)).size, all.length, 'bar ids unique');
const items = all.flatMap(b => b.c.items);
assert.equal(new Set(items.map(i => i.key)).size, items.length, 'item keys unique');
assert.equal(new Set(items.map(i => i.testid)).size, items.length, 'test ids unique');
assert.ok(items.every(i => i.act && i.act.do), 'every button has an action');
assert.ok(all.filter(b => b.style === 'p6').length >= 15, 'P6 toolbars (Project, Assign, Action, Check Schedule ...)');
// Acumen Fuse: the ribbon follows the open workflow step (Fuse Project on every step, then the step's own toolbars)
const step = (tab, sub) => styleBars('fuse', { ...ctx, tab, sub: { [tab]: sub } }, {}, true).map(b => b.c.id);
assert.deepEqual(step('projects'), ['project', 'filter'], 'S1 // Projects');
assert.deepEqual(step('assurance', 'ribbon'), ['project', 'analysis', 'filter'], 'S2 // Diagnostics');
assert.deepEqual(step('risk', 'inputs'), ['project', 'risk'], 'S3 // Risk');
assert.deepEqual(step('timecost', 'crash'), ['project', 'accel'], 'S4 // Acceleration');
assert.deepEqual(step('dash'), ['project', 'report'], 'S5 // Dashboard');
assert.deepEqual(step('forensics', 'compare'), ['project', 'forensics'], 'Forensics');
assert.deepEqual(step('data'), ['project', 'filter'], 'Fields');
assert.ok(['projects', 'assurance', 'risk', 'timecost', 'dash', 'forensics', 'data'].every(t => styleBars('fuse', { ...ctx, tab: t }, {}, false).length === step(t).length), 'per step with Maintain off too');
const sched = styleBars('schedule', ctx, {}, false);
assert.ok(sched.length && sched.every(b => b.gid === 'schedule'), 'Maintain off: home group only');
assert.equal(styleOf({ id: 'edit' }), 'p6'); assert.equal(styleOf({ id: 'risk.run' }), 'airl');
assert.equal(STYLES.length, 4);
console.log('style bars ok:', all.length, 'toolbars,', items.length, 'buttons');
