// AUTO-DASH step 5 (AD-20): the generative layer (src/dashboard/draftGen.js). A recorded model drafts templates; a good draft becomes a
// pending proposal, bad drafts (unknown form, made-up catalogue id, markup in a title, a gate break) are refused or repaired, the repair
// loop is bounded, and the board never changes without Accept. No model call. Node, no browser.
// Usage: node scripts/test-dash-gen-ai.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { generateTemplates, fillTemplate } from '../src/dashboard/templateGen.js';
import { checkDraft, fillDraft, draftTemplate, MAX_REPAIRS, MAX_PAGES } from '../src/dashboard/draftGen.js';
import { dashDoor } from '../src/agent/dashApp.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { boardsOf } from '../src/dashboard/board.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// the construction demo with a cost plan and a baseline (as test-dash-gen.mjs)
const P = { ...E.buildConstruction(), ext: {} }, S = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, S, { ...emptyInputs(), lumpSums }, null).per;
const baseline = E.solveCPM({ ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) });
const ctx = { priced, startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15), baseline };
const dash = { boards: { pages: [] } }, frozen = JSON.stringify(dash);
const env = { project: P, schedule: S, ctx, dash };

// a good draft: the tiles of a grammar page that passes, re-said by "the model" as plain labels
const T0 = generateTemplates()[0], src = fillTemplate(T0, P, S, ctx).page.widgets;
const GOOD = { name: 'Will the handover hold?', question: 'Will we hand over on time?', audience: 'client', kind: 'building',
  slots: src.map((w, i) => ({ catalogue: w.catalogue, form: w.form, label: T0.slots[i][0] && w.catalogue === T0.slots[i][0].catalogue ? T0.slots[i][0].title : w.title.replace(/[:\s]*[-+\d(].*$/, '') })) };
const kpiTargets = (d) => ({ ...d, slots: d.slots.map((s, i) => ({ ...s, ...(T0.slots[i] && T0.slots[i][0].key === 'slip' ? { target: 0, vs: 'vs BL' } : {}), ...(T0.slots[i] && T0.slots[i][0].key === 'dcma' ? { target: 100, vs: 'vs guidance' } : {}) })) });
const good = kpiTargets(GOOD);
const patch = (i, p) => ({ ...good, slots: good.slots.map((s, j) => (j === i ? { ...s, ...p } : s)) });
// a recorded model: answers from a list, counts its calls, keeps what it was sent
const recorded = (...answers) => { const m = async (msgs) => { m.sent.push(msgs.map(x => x.content)); return answers[Math.min(m.sent.length - 1, answers.length - 1)]; }; m.sent = []; return m; };

console.log('schema and coercion');
const g = checkDraft(JSON.stringify(good));
ok(g.ok, 'a good draft parses: ' + (g.reasons || []).join('; '));
ok(checkDraft('```json\n' + JSON.stringify(good) + '\n```').ok, 'a fenced JSON answer parses');
eq(checkDraft('not json').reasons, ['the draft is not JSON'], 'prose is refused');
ok(!checkDraft({ ...good, slots: good.slots.slice(0, 3) }).ok, 'fewer than 7 tiles is refused');
ok(checkDraft({ ...good, extra: 1 }).ok, 'unknown keys are dropped, not fatal');
ok(checkDraft({ ...good, slots: good.slots.map(s => ({ ...s, source: 'risk' })) }).draft.slots.every(s => !('source' in s)), 'a source in the draft is dropped (the catalogue row sets it)');
const bad = (d, re, m) => { const r = checkDraft(d); ok(!r.ok && r.reasons.some(x => re.test(x)), m + ': ' + JSON.stringify(r.reasons)); };
bad(patch(3, { form: 'gauge3d' }), /unknown form/, 'unknown form');
bad(patch(3, { catalogue: 'C99' }), /unknown catalogue id/, 'made-up catalogue id');
bad(patch(0, { label: 'Finish <script>alert(1)</script>' }), /markup or script/, 'script in a title');
bad(patch(1, { label: '<img src=x onerror=alert(1)>' }), /markup or script/, 'HTML in a title');
bad({ ...good, name: 'Page javascript:alert(1)' }, /name holds markup/, 'script in the page name');
bad(patch(2, { period: 'fortnight' }), /unknown period/, 'unknown period');
bad({ ...good, audience: 'ceo' }, /unknown audience/, 'unknown audience');

console.log('fill and gate');
const f = fillDraft(g.draft, P, S, ctx);
eq(f.reasons, [], 'the good draft passes the gate');
ok(f.gate.pass && f.page.widgets.length === good.slots.length, 'every tile is on the page');
ok(f.page.widgets.every(w => /\d/.test(w.title)), 'titles carry the computed value');
eq(f.page.gen.source, 'Drafted by Skedy', 'the page says who drafted it');
const pie = fillDraft(checkDraft(patch(3, { catalogue: 'C37', form: 'pie' })).draft, P, S, ctx);
ok(pie.reasons.some(r => /R3/.test(r)), 'a draft that breaks a gate rule (pie of many parts) names the rule: ' + pie.reasons.join('; '));
const order = fillDraft(checkDraft({ ...good, slots: [...good.slots].reverse() }).draft, P, S, ctx);
ok(order.reasons.some(r => /R12/.test(r)), 'action before status is refused (R12)');

console.log('the draft loop (recorded model, no model call)');
let m = recorded(JSON.stringify(good));
let r = await draftTemplate(env, 'Will we hand over on time?', m);
ok(r.ok && r.tries === 1 && m.sent.length === 1, 'a good draft is accepted on the first try');
const p = r.reply.proposal;
ok(p && p.status === 'pending' && /Nothing changes before Accept/.test(r.reply.text), 'the result is a pending proposal');
eq(p.dash.before, dash, 'the proposal is taken against the board as it is');
eq(boardsOf(p.dash.after).pages.length, 1, 'Accept would add one page');
eq(JSON.stringify(dash), frozen, 'the board is untouched before Accept');
ok(/Will we hand over on time/.test(m.sent[0][0]) && /C38/.test(m.sent[0][0]), 'the prompt holds the question and the catalogue');

m = recorded(JSON.stringify(patch(3, { form: 'radar3d' })), JSON.stringify(good));
r = await draftTemplate(env, 'q', m);
ok(r.ok && r.tries === 2, 'a bad draft is repaired in one try');
ok(/unknown form/.test(m.sent[1].at(-1)) && /refused/.test(m.sent[1].at(-1)), 'the repair try gets the reasons');

m = recorded(JSON.stringify(patch(0, { label: '<b>x</b>' })));
r = await draftTemplate(env, 'q', m);
eq([r.ok, r.tries, m.sent.length], [false, 1 + MAX_REPAIRS, 1 + MAX_REPAIRS], 'the repair loop stops after ' + MAX_REPAIRS + ' repair');
ok(r.reply.warn && /markup or script/.test(r.reply.text) && !r.reply.proposal, 'the user sees the reasons, no proposal');
m = recorded('nope');
r = await draftTemplate(env, 'q', m, 3);
eq(m.sent.length, 4, 'the bound is the argument: 1 + 3 tries');
r = await draftTemplate(env, 'q', async () => { throw new Error('offline'); });
ok(!r.ok && /did not answer: offline/.test(r.reply.text), 'a model error is shown, not thrown');
eq(JSON.stringify(dash), frozen, 'no path wrote to the board');

console.log('MAX_PAGES and the chat door');
const full = { boards: { pages: Array.from({ length: MAX_PAGES }, (_, i) => ({ id: 'p' + i, title: 'P' + i, widgets: [] })) } };
r = await draftTemplate({ ...env, dash: full }, 'q', recorded(JSON.stringify(good)));
ok(!r.ok && !r.reply.proposal && /20 pages/.test(r.reply.text), 'a full board gets a refusal, no proposal');
m = recorded(JSON.stringify(good));
let d = await dashDoor(env, 'make me a dashboard on crane clashes and hoist waits', { model: m });
ok(m.sent.length === 1 && d.reply.proposal && /drafted by Skedy/.test(d.reply.proposal.summary), 'no template matches: the door drafts with the provider');
m = recorded(JSON.stringify(good));
d = await dashDoor(env, 'make me a dashboard for the client', { model: m });
ok(m.sent.length === 0 && /proposed by Skedy for the client/.test(d.reply.proposal.summary), 'plain "a dashboard for the client" is the auto dashboard, no model call');
const known = [{ kind: 'dash', record: { audience: 'pm' } }];
d = await dashDoor(env, 'make me a dashboard on crane clashes and hoist waits', { lessons: known });
ok(d.reply.proposal && /proposed by Skedy/.test(d.reply.proposal.summary), 'no provider: the auto dashboard answers');
d = await dashDoor(env, 'make me a dashboard', {});
const say = d.reply.refs || [];
ok(!d.reply.proposal && /Who reads it\?/.test(d.reply.text) && say.length === 4 && say.every(r => r.kind === 'say' && /^Make me a dashboard for the /.test(r.text)), 'A04: no audience known = a choice card, no silent planner');
ok(/Planner \(default\)/.test(say[0].label) && /for the planner$/.test(say[0].text) && !d.remember, 'planner stays the preselected first choice');
d = await dashDoor(env, 'make me a dashboard for the pm', {});
ok(d.reply.proposal && d.remember === 'pm', 'the answer is remembered (no audience was known)');
d = await dashDoor(env, 'make me a dashboard for the pm', { lessons: known });
ok(d.reply.proposal && !d.remember, 'a known audience is not written again');
d = await dashDoor(env, 'make me a dashboard', { lessons: known });
ok(d.reply.proposal && /as last time/.test(d.reply.text), 'a remembered audience: no question');
d = await dashDoor(env, 'make an executive summary dashboard', { model: m });
ok(m.sent.length === 0 && /Executive/i.test(d.reply.proposal.summary), 'a named template keeps the template path');
eq(JSON.stringify(dash), frozen, 'the door never writes the board');

console.log('test-dash-gen-ai: ' + n + ' checks passed');
