// Style toolbars (P6 / SP / Fuse / AIRL): every button resolves to an action, ids and keys are unique, home-group filter works.
import assert from 'node:assert/strict';
import { styleBars, styleOf, STYLES } from '../src/workspace/logic/styleBars.js';
import { fuseStrip } from '../src/workspace/logic/ribbon.js';
import { runAct } from '../src/workspace/shell/barActions.js';
const ctx = { t: (k) => k, features: new Map(), nameOf: (id) => id, role: 'planner', tab: 'gantt', sub: {} };
// ADR 0009 / NAV-004: no Fuse tab; the Fuse style toolbars show while Guided review is on (ctx.guided), on top of the open group's own
const fuseOnly = (bars) => bars.filter(b => b.style === 'fuse');
const fuseAt = (tab, sub, extra) => fuseOnly(styleBars('analyse', { ...ctx, guided: true, tab, sub: sub ? { [tab]: sub } : {}, ...extra }, {}, true));
const all = [...styleBars('plan', ctx, {}, true), ...[['projects'], ['assurance', 'fuse'], ['assurance', 'cleanse'], ['assurance', 'benchmark'], ['assurance', 'metrics'], ['risk', 'acumen'], ['timecost', 'crash'], ['dash'], ['forensics', 'compare'], ['data']].flatMap(([t, s]) => fuseAt(t, s))].filter((b, i, a) => a.findIndex(x => x.id === b.id) === i);
assert.deepEqual([...new Set(all.map(b => b.style))].sort(), ['airl', 'fuse', 'p6', 'sp'], 'the families');
// Fuse keeps its own toolbars (Acumen Fuse & Risk): they show only with Guided review on, Maintain or not
const fuse = [['projects'], ['assurance', 'fuse'], ['assurance', 'cleanse'], ['assurance', 'benchmark'], ['assurance', 'metrics'], ['risk', 'acumen'], ['timecost', 'crash'], ['dash'], ['forensics', 'compare'], ['data']].flatMap(([t, s]) => fuseAt(t, s)).filter((b, i, a) => a.findIndex(x => x.id === b.id) === i);
assert.ok(fuse.length >= 6 && fuse.every(b => b.style === 'fuse' && b.gid === 'fuse' && b.id.startsWith('fuse.')), 'Guided review: the Fuse toolbars keep gid and id fuse.* (saved toolbar prefs)');
assert.ok(!styleBars('plan', ctx, {}, true).some(b => b.style === 'fuse') && !styleBars('analyse', { ...ctx, tab: 'assurance', sub: { assurance: 'fuse' } }, {}, false).some(b => b.style === 'fuse'), 'without Guided review no Fuse toolbar shows, Maintain or not');
assert.ok(styleBars('plan', { ...ctx, guided: true, tab: 'projects' }, {}, false).some(b => b.style === 'fuse' && b.c.id === 's1-data'), 'Guided review on a Plan tool screen: the S1 Fuse toolbars show beside the Plan ones');
assert.ok(['sub:assurance:fuse', 'sub:timecost:crash', 'sub:assurance:scorecard', 'sub:forensics:compare'].every(s => fuse.some(b => b.c.items.some(i => i.act.do === 'sub' && 'sub:' + i.act.tab + ':' + i.act.sub === s))), 'Fuse: ribbon analyzer, acceleration, index, forensics');
// S3 // Risk groups open Risk > Acumen Risk on its views (Acumen 8.11 help: Views, Analysis, Templates, Risk Register, Import / Publish)
const acr = fuseAt('risk', 'acumen').flatMap(b => b.c.items.map(i => i.act)).filter(a => a.do === 'acumen').map(a => a.view);
assert.deepEqual(acr, ['exposure', 'drivers', 'register', 'run', 'uncertainty', 'matrix', 'mitigation', 'briefing'], 'S3 // Risk: run + every Acumen Risk view');
assert.ok(fuseAt('risk', 'acumen', { acrView: 'drivers' })[1].c.items.find(i => i.label === 'Drivers').on, 'the open view is pressed');
// captions are the Acumen group names; every button names its Acumen command in the tooltip
assert.deepEqual(fuseAt('projects').map(b => b.c.label), ['Application Menu', 'Get External Data From', 'Import', 'Activities', 'Scenario Generation', 'Editing', 'Publish'], 'S1 // Projects groups');
assert.equal(new Set(all.map(b => b.id)).size, all.length, 'bar ids unique');
const items = all.flatMap(b => b.c.items);
assert.equal(new Set(items.map(i => i.key)).size, items.length, 'item keys unique');
assert.equal(new Set(items.map(i => i.testid)).size, items.length, 'test ids unique');
assert.ok(items.every(i => (i.act && i.act.do) || (i.disabled && i.reason)), 'every button has an action, or is disabled and says why');
assert.ok(all.filter(b => b.style === 'p6').length >= 15, 'P6 toolbars (Project, Assign, Action, Check Schedule ...)');
// Acumen Fuse: the ribbon follows the open Acumen tab (the application menu on every tab, then that tab's groups; any other screen = S1)
const step = (tab, sub) => fuseAt(tab, sub).map(b => b.c.id);
assert.deepEqual(step('projects'), ['file', 's1-data', 's1-import', 's1-act', 's1-scen', 's1-edit', 's1-pub'], 'S1 // Projects');
assert.deepEqual(step('gantt'), step('projects'), 'another screen: S1 // Projects');
assert.deepEqual(step('assurance', 'fuse'), ['file', 's2-ribbons', 's2-analyze', 's2-logic', 's2-pub'], 'S2 // Diagnostics');
assert.deepEqual(step('assurance', 'quality'), step('assurance', 'fuse'), 'S2 // Diagnostics on the other quality screens');
assert.deepEqual(step('assurance', 'cleanse'), ['file', 's2l-checks', 's2l-analysis', 's2l-pub'], 'S2 // Logic');
assert.deepEqual(step('assurance', 'benchmark'), ['file', 's2b-lib'], 'S2 // Benchmarking');
assert.deepEqual(step('risk', 'acumen'), ['file', 's3-views', 's3-analysis', 's3-templates', 's3-register', 's3-pub'], 'S3 // Risk');
assert.deepEqual(step('timecost', 'crash'), ['file', 's4-accel'], 'S4 // Acceleration');
assert.deepEqual(step('dash'), ['file', 's5-settings', 's5-pub'], 'S5 // Dashboard');
assert.deepEqual(step('forensics', 'compare'), ['file', 'fo-create', 'fo-gantt', 'fo-pub'], 'Forensics');
assert.deepEqual(step('assurance', 'metrics'), ['file', 'me-metrics', 'me-calc'], 'Metrics');
assert.deepEqual(step('data'), ['file', 'fi-source'], 'Fields');
assert.ok([['projects'], ['assurance', 'fuse'], ['assurance', 'cleanse'], ['assurance', 'benchmark'], ['assurance', 'metrics'], ['risk', 'acumen'], ['timecost', 'crash'], ['dash'], ['forensics', 'compare'], ['data']].every(([t, s]) => fuseOnly(styleBars('analyse', { ...ctx, guided: true, tab: t, sub: s ? { [t]: s } : {} }, {}, false)).length === step(t, s).length), 'per tab with Maintain off too');
const sched = styleBars('schedule', ctx, {}, false);
assert.ok(sched.length && sched.every(b => b.gid === 'schedule'), 'Maintain off: home group only');
assert.equal(styleOf({ id: 'edit' }), 'airl'); assert.equal(styleOf({ id: 'risk.run' }), 'airl');
assert.equal(STYLES.length, 4);
// the Fuse strip: each Acumen workflow step opens its screen (S2 // Diagnostics = the Fuse ribbon analyzer, S3 // Risk = the Acumen Risk workspace)
const strip = Object.fromEntries(fuseStrip({ ...ctx, tab: 'gantt' }, {}).map(i => [i.label, i.key]));
assert.deepEqual(strip, { 'S1 // Projects': 'tab:projects', 'S2 // Diagnostics': 'sub:assurance:fuse', 'S2 // Logic': 'sub:assurance:cleanse', 'S2 // Benchmarking': 'sub:assurance:benchmark',
  'S3 // Risk': 'sub:risk:acumen', 'S4 // Acceleration': 'sub:timecost:crash', 'S5 // Dashboard': 'tab:dash', Forensics: 'sub:forensics:compare', Metrics: 'sub:assurance:metrics', Fields: 'tab:data' }, 'Fuse strip steps');
// an Acumen Risk button: Risk > Acumen Risk on its view, keeping the session bag; Run asks the workspace to run
const app = { state: { tab: 'gantt', sub: { risk: 'inputs' }, an: { risk: { inputs: 1, acumen: { acKey: 'k', track: 'M1' } } } }, setState(f) { Object.assign(this.state, typeof f === 'function' ? f(this.state) : f); } };
runAct(app, { do: 'acumen', view: 'drivers' });
assert.deepEqual([app.state.tab, app.state.sub.risk, app.state.an.risk.acumen, app.state.an.risk.inputs], ['risk', 'acumen', { acKey: 'k', track: 'M1', view: 'drivers' }, 1], 'acumen act: tab, sub, view');
runAct(app, { do: 'acumen', view: 'run' });
assert.ok(app.state.an.risk.acumen.runReq > 0 && app.state.an.risk.acumen.view === 'drivers', 'acumen run act: a run request, the view stays');
console.log('style bars ok:', all.length, 'toolbars,', items.length, 'buttons');
