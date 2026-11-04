// AUTO-DASH AD-03 / AD-12 / AD-21 / step 7 (src/dashboard/autoDash.js): gallery filters + gate, fix-all, profile with lessons, the auto
// dashboard proposal (reason per tile, nothing before Accept), the 3-project save rule. Node, no browser, no model call.
// Usage: node scripts/test-dash-auto.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { galleryOf, fixAll, profileOf, autoDash, formsDropped, draftPasses, recordPass, canSave, NEED_PASSES } from '../src/dashboard/autoDash.js';
import { gatePage } from '../src/dashboard/gate.js';
import { boardsOf } from '../src/dashboard/board.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const P = { ...E.buildConstruction(), ext: {} }, S = E.solveCPM(P);
const baseline = E.solveCPM({ ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) });
const ctx = { startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15), baseline };
const dash = { boards: { pages: [] } }, frozen = JSON.stringify(dash), env = { project: P, schedule: S, ctx, dash };

console.log('gallery');
ok(galleryOf(P, S, ctx, { question: 'Q01' }).length === 20, 'one question = 4 audiences x 5 kinds');
const one = galleryOf(P, S, ctx, { question: 'Q01', audience: 'client', kind: 'building' });
ok(one.length === 1 && one[0].spec.id === 'Q01-client-building' && one[0].gate.pass, 'all three filters = one card, gated on this project');

console.log('fix-all');
const good = one[0].page, ws = good.widgets;
const broken = { ...good, widgets: ws.map((w, i) => (i === 0 ? { ...w, layout: { ...w.layout, y: 99 } } : i === 3 ? { ...w, format: { tile: { shadow: 'lg' }, axes: { y: { min: 5 } } } } : w)).concat({ ...ws[0], id: 'dup' }) };
const g0 = gatePage(broken, P, S, ctx);
ok(!g0.pass && g0.failures.some(f => f.rule === 'R12') && g0.failures.some(f => f.rule === 'duplicate'), 'the broken page fails (order, duplicate)');
const fx = fixAll(broken, P, S, ctx);
ok(fx.gate.pass, 'fix-all gives a passing page: ' + JSON.stringify(fx.gate.failures));
ok(fx.fixed.includes('duplicate') && fx.fixed.includes('R12'), 'fix-all names what it fixed');
ok(JSON.stringify(broken.widgets.map(w => w.id)).includes('dup'), 'the input page is not mutated');

const ch = ws.filter(w => !['kpi', 'kpispark', 'bullet', 'table', 'chips', 'notes'].includes(w.form)).pop(); // the last chart: relayout keeps it beside the added one
const twoScales = { ...good, widgets: ws.map(w => (w.id === ch.id ? { ...w, format: { axes: { y: { min: 0, max: 1e6 } } } } : w)).concat({ ...ch, id: 'side', query: { ...ch.query, top: 3 }, layout: { ...ch.layout, x: (ch.layout.x + 6) % 12 } }) };
const sc = gatePage(twoScales, P, S, ctx).failures.filter(f => f.rule === 'R8' && f.scale);
ok(sc.length === 2 && sc[0].scale.max === sc[1].scale.max, 'R8: both side-by-side charts fail with one shared scale: ' + JSON.stringify(sc.map(f => f.scale)));
const fs8 = fixAll(twoScales, P, S, ctx), ax = fs8.page.widgets.filter(w => w.id === ch.id || w.id === 'side').map(w => JSON.stringify(w.format.axes.y));
ok(fs8.fixed.includes('R8') && !fs8.gate.failures.some(f => f.rule === 'R8') && ax.length === 2 && ax[0] === ax[1], 'fix-all applies the shared scale: ' + ax.join(' / '));

console.log('profile and lessons');
const pr = profileOf(P, ctx, [{ kind: 'dash', record: { audience: 'client', avoid: ['pie'] } }, { kind: 'analysis', record: {} }]);
ok(pr.baseline && pr.audience === 'client' && pr.avoid[0] === 'pie' && pr.kind === 'building', 'profile reads baseline, remembered audience, avoided forms');
ok(profileOf(P, {}, []).tier === 0 && !profileOf(P, {}, []).baseline, 'no baseline = tier D0');

console.log('auto dashboard');
const r = autoDash(env, { lessons: [{ kind: 'dash', record: { audience: 'client' } }] });
ok(r.ok && r.reply.proposal.status === 'pending' && /Nothing changes before Accept/.test(r.reply.text), 'a pending proposal');
ok(/as last time \(memory\)/.test(r.reply.text), 'the remembered audience is said');
const d = r.reply.proposal.dash, pg = boardsOf(d.after).pages[0];
ok(d.reasons.length === pg.widgets.length && d.reasons.every(x => / - \S/.test(x)), 'a reason per tile');
ok(gatePage(pg, P, S, ctx).pass && d.auto.audience === 'client', 'the proposed page passes the gate');
ok(JSON.stringify(dash) === frozen, 'the board is untouched before Accept');
ok(autoDash(env, { audience: 'executive' }).reply.proposal.dash.auto.audience === 'executive', 'a named audience wins');
ok(autoDash({ ...env, ctx: {} }, {}).ok, 'tier D0 still gets a page (fallback tiles)');

console.log('avoid-form lessons (A04 "you removed the pie twice")');
const auto0 = boardsOf(d.after).pages[0], f0 = auto0.widgets[3].form, b1 = { boards: { pages: [auto0] } };
const gone = { boards: { pages: [{ ...auto0, widgets: auto0.widgets.filter((w, i) => i !== 3) }] } };
const swapped = { boards: { pages: [{ ...auto0, widgets: auto0.widgets.map((w, i) => (i === 3 ? { ...w, form: 'table' } : w)) }] } };
ok(JSON.stringify(formsDropped(b1, gone)) === JSON.stringify([f0]) && JSON.stringify(formsDropped(b1, swapped)) === JSON.stringify([f0]), 'a removed or switched-away form is seen');
ok(!formsDropped(b1, b1).length && !formsDropped(null, b1).length && !formsDropped({ boards: { pages: [auto0, { ...auto0, id: 'x' }] } }, b1).length, 'no change, a new board or a removed page = no form lesson');
const once = [{ kind: 'dash', record: { dropped: f0 } }], twice = [...once, { kind: 'dash', record: { dropped: f0 } }];
ok(!profileOf(P, ctx, once).avoid.includes(f0) && profileOf(P, ctx, twice).avoid.includes(f0), 'twice removed = avoided, once is not');
const ra = autoDash(env, { audience: 'planner', lessons: twice }), formsA = boardsOf(ra.reply.proposal.dash.after).pages[0].widgets.map(w => w.form);
ok(ra.ok && !formsA.includes(f0) && new RegExp('no ' + f0 + '.*twice').test(ra.reply.text), 'autoDash honours the lesson and says so: ' + f0);

console.log('stress-run lessons (step 6, dash:<catalogue>:<cause> rows of the lessons store)');
const stress = [{ key: 'dash:C49:no-baseline', project: 'Dashboards', request: 'Finish bridge (C49)', impact: 'needs a baseline: without one it always falls back' },
  { key: 'dash:C29:no-risk-run', project: 'Dashboards', request: 'P80 (C29)', impact: 'needs a Monte Carlo run: without one it always falls back' }];
const noBl = profileOf(P, {}, stress), withBl = profileOf(P, ctx, stress);
ok(noBl.known.map(k => k.catalogue).join() === 'C49,C29' && withBl.known.map(k => k.catalogue).join() === 'C29', 'the profile keeps the stress lessons whose cause holds on this project (a baseline clears no-baseline)');
const rs = autoDash({ ...env, ctx: {} }, { audience: 'planner', lessons: stress });
ok(rs.ok && /Lesson \(stress run\): Finish bridge \(C49\) needs a baseline/.test(rs.reply.text), 'autoDash names the stress lesson for the tile it could not use');
ok(!/stress run/.test(autoDash(env, { audience: 'planner', lessons: stress }).reply.text.split('\n').filter(l => /C49/.test(l)).join()), 'with a baseline the C49 lesson is not said');

console.log('AD-21 save after 3 passes');
const mem = new Map(), st = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ok(!canSave(draftPasses(st, pg)).ok && /0 of 3/.test(canSave([]).why), 'save is off with the reason');
recordPass(st, pg, 'A', { pass: true }); recordPass(st, pg, 'A', { pass: true }); recordPass(st, pg, 'B', { pass: false });
ok(draftPasses(st, pg).length === 1, 'a project counts once, a fail does not count');
recordPass(st, pg, 'B', { pass: true }); recordPass(st, pg, 'C', { pass: true });
ok(draftPasses(st, pg).length === NEED_PASSES && canSave(draftPasses(st, pg)).ok, 'three projects: save is on');

console.log('test-dash-auto: ' + n + ' checks passed');
