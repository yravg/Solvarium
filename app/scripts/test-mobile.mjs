// FEAT-10 phone-width read-only view: the digest model (workspace/logic/digest.js), the Digest tab and phone CSS of the published page
// (publish.js, opened on #view=digest), and the in-app /#tab=mobile view (views/MobileDigest.tsx). Usage: npm run test:mobile
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { digestModel, baselineDays } from '../src/workspace/logic/digest.ts';
import * as PB from '../src/workspace/logic/publish.js';
import en from '../src/i18n/en.ts';
import id from '../src/i18n/id.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

// a small chain with two milestones
const P = { name: 'Jacket', calendars: {}, resources: [], dataDate: 0, activities: [
  { id: 'A', name: 'Fabricate', dur: 10, preds: [], req: {} },
  { id: 'M1', name: 'Load-out', dur: 0, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {} },
  { id: 'B', name: 'Sail', dur: 5, preds: [{ id: 'M1', type: 'FS', lag: 0 }], req: {} },
  { id: 'M2', name: 'Installed', dur: 0, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {} },
  { id: 'C', name: 'Docs', dur: 2, preds: [], req: {} }],
  ext: { F76: { alerts: [{ id: 'x', title: 'Crane late', status: 'open' }, { id: 'y', title: 'Old', status: 'resolved' }] } } };
const cpm = { ES: { A: 0, M1: 10, B: 10, M2: 15, C: 0 }, EF: { A: 10, M1: 10, B: 15, M2: 15, C: 2 }, TF: { A: 0, M1: 0, B: 0, M2: 0, C: 13 }, critical: new Set(['A', 'M1', 'B', 'M2']) };
const dg = digestModel({ project: P, cpm, startISO: '2024-07-15', baseline: { M1: 8, M2: 12, A: 8, B: 12, C: 2 } });
const k = Object.fromEntries(dg.kpis.map(x => [x.key, x]));
eq(k.finish.value, '2024-07-29', 'forecast finish = last working day of the plan');
eq([k.slip.value, k.slip.tone], ['+3 d', 'bad'], 'finish against the baseline: +3 d, red');
eq([k.alerts.value, k.critical.value], ['1', '4'], 'one open alert (resolved ones left out), four critical');
eq(dg.milestones.map(m => [m.id, m.date, m.delta, m.arrow]), [['M1', '2024-07-24', 2, '▲'], ['M2', '2024-07-29', 3, '▲']], 'next milestones with their move and an arrow; a milestone reads the last working day before it (util/finishDay.js UX-04)');
eq(dg.milestones[dg.milestones.length - 1].date, k.finish.value, 'WF-T20 (WORK-15): the closing milestone and the forecast finish read the same day (the phone digest showed 20 Nov against 21 Nov)');
eq(dg.critical.map(c => c.id), ['A', 'M1', 'B', 'M2'], 'critical path in start order');
eq(dg.alerts.map(a => a.title), ['Crane late'], 'open alerts listed');
eq(digestModel({ project: P, cpm, startISO: '2024-07-15' }).kpis.find(x => x.key === 'slip').value, 'no baseline', 'without a baseline it says so');
const demo = E.buildConstruction(), bd = baselineDays(E, demo);
ok(bd && Object.keys(bd).length === demo.activities.length, 'baselineDays reads a stored baseline version through the engine');

// the published page: Digest tab first, phone CSS, #view=digest opens a tab
const page = PB.viewerHtml({ project: P, cpm, res: null, startISO: '2024-07-15', stamp: 'day grid', versionLabel: 'Update 2' }, { scope: 'pack', baselineDays: { M1: 8, M2: 12 } });
ok(/data-t="digest" aria-selected="true"/.test(page), 'the pack page opens on the Digest tab');
ok(page.includes('<section id="digest" class="dg">') && page.includes('M1 Load-out') && page.includes('+2 d') && page.includes('Crane late'), 'digest section: milestones with move, alerts');
ok(/<section id="gantt" hidden>/.test(page), 'the Gantt tab is behind the digest');
ok(/@media \(max-width:640px\)\{.*\.tiles\{grid-template-columns:repeat\(2/.test(page), 'a phone media query: tiles in two columns');
ok(/section table\{display:block;overflow-x:auto/.test(page), 'tables scroll sideways on a phone');
ok(page.includes('[#&]view=(') && page.includes('show(m[1])'), '#view=<tab> on the link opens that tab');
ok(/<meta name="viewport" content="width=device-width,initial-scale=1">/.test(page), 'viewport meta');
const g = PB.viewerHtml({ project: P, cpm, res: null, startISO: '2024-07-15', stamp: '' }, { scope: 'gantt' });
ok(!g.includes('id="digest"') && /<section id="gantt">/.test(g), 'Gantt-only page unchanged');

// in-app phone view
ok(src('state/viewUrl.ts').includes("'mobile'"), '/#tab=mobile is an accepted tab');
const app = src('App.jsx');
ok(app.includes("import('./views/MobileDigest.tsx')") && app.includes("this.state.tab === 'mobile'"), 'App renders the lazy phone view instead of the desktop shell');
const mv = src('views/MobileDigest.tsx');
ok(mv.includes('digestModel(') && mv.includes('data-testid="mobile-digest"') && !/commit\(|agentDecide|onAccept/.test(mv), 'the phone view renders the digest and edits nothing (no commit, no Accept)');
// WF-T20 (WORK-15): one question box; the only input is the question, it goes to the chat (agentSend) and the first agent reply after it shows
ok((mv.match(/onChange=/g) || []).length === 1 && /onChange=\{\(?e(?:: [^)]+)?\)? => setQ\(e\.target\.value\)\}/.test(mv) && /app\.agentSend\(t\)/.test(mv) && /msgs\.slice\(from\)\.find\(\(?m(?:: [^)]+)?\)? => m\.role === 'agent'\)/.test(mv), 'phone ask box: the question input only, sent to agentSend, the reply read after it');
ok(/reply\.proposal \? '\\n\\n' \+ tr\('mobile\.ask_proposal'\)/.test(mv) && /aria-label=\{tr\('mobile\.ask'\)\}/.test(mv) && /aria-live="polite"/.test(mv), 'phone ask box: a proposal says Accept is in the full app; labelled input; the reply is announced');
for (const key of ['mobile.ask', 'mobile.ask_ph', 'mobile.ask_btn', 'mobile.asking', 'mobile.ask_proposal', 'mobile.readonly', 'mobile.milestones', 'mobile.critical', 'mobile.alerts', 'mobile.k_finish', 'mobile.k_slip', 'mobile.k_done', 'mobile.k_critical', 'mobile.k_alerts', 'mobile.k_lookahead'])
  ok(en[key] && id[key] && en[key] !== id[key], key + ' in EN and ID');
console.log('mobile: ' + n + ' checks passed');
