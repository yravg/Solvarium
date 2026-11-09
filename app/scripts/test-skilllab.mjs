// Skill Lab logic (chat shell CH15-CH17, CHS-300..333): skills from the 14 presets plus custom ones, status, filters, new skill from a
// preset / blank / a chat (consent), drafts and versions, golden cases, rule-path evals with checks and a trace, the score change between two
// versions, the promotion gate (not below Production, at or above the agent-wide floor), promote, rollback, diffs and settings.
// Hand-computed expectations on the Riverside Depot demo (E.buildConstruction). Run: node scripts/test-skilllab.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { PRESETS } from '../src/agent/presets.js';
import * as L from '../src/agent/skillLab.js';
import { createMemory } from '../src/agent/memory/store.js';
import { fillSkill, rulesRoute, checkCase, runSkillEval, compareRuns, suggestEdit, movedCases, parses } from '../src/agent/skillEval.js';

let fail = 0, pass = 0;
const ok = (c, m, got) => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && got !== undefined ? '  → ' + JSON.stringify(got) : ''}`); };
const throws = (fn, msg) => { try { fn(); return false; } catch (e) { return !msg || e.message === msg; } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const p = E.buildConstruction();
const SUPER = ['A14', 'A15', 'A16', 'A17'];
const T0 = 1762700000000;

console.log('— store —');
{
  const s = mem();
  ok(L.loadLab(s).v === 1 && Object.keys(L.loadLab(s).skills).length === 0, 'missing document reads as empty');
  s.setItem(L.STORE_KEY, '{bad json');
  ok(L.loadLab(s).runs.length === 0, 'broken document reads as empty');
  ok(L.saveLab({ setItem() { throw new Error('quota'); } }, L.emptyDoc()) === false, 'full storage: save returns false, no throw');
  const d = L.newBlank(L.emptyDoc(), { name: 'Pour check' }, T0).doc;
  ok(L.saveLab(s, d) && L.loadLab(s).skills.sk1.name === 'Pour check', 'save then load keeps a custom skill');
}

console.log('— list, status, filter (CHS-301, 302, 305) —');
let doc = L.emptyDoc();
{
  const all = L.allSkills(doc);
  ok(all.length === 14 && all.every(x => x.kind === 'builtin') && all.map(x => x.id).join() === PRESETS.map(x => x.id).join(), '14 built-in skills in preset order');
  const r = L.skillRow(all[0]);
  ok(r.name === 'Delay impact' && r.status === 'needs-eval' && r.version.n === 1 && !r.version.draft && r.pct === null && r.trained === null, 'a built-in with no golden case: Needs eval, Production v1, no pass rate', r);
  ok(L.offeredSkills(doc).length === 14 && L.offeredSkills(doc)[0].prompt === 'Delay {wbs} by 10 days', 'Home offers the 14 Production versions');
  const rows = all.map(L.skillRow);
  ok(L.filterRows(rows, { q: 'DELAY' }).map(x => x.id).join() === 'delay', 'search is case-insensitive over name and purpose', L.filterRows(rows, { q: 'DELAY' }).map(x => x.id));
  ok(L.filterRows(rows, { q: 'monte' }).map(x => x.id).join() === 'weather-risk-mc', 'search finds a word of the purpose');
  ok(L.filterRows(rows, { status: 'production' }).length === 0 && L.filterRows(rows, { status: 'needs-eval' }).length === 14, 'status filter');
  ok(L.filterRows(rows, { kind: 'custom' }).length === 0 && L.filterRows(rows, { kind: 'all' }).length === 14, 'kind filter');
}

console.log('— new skill (CHS-303) —');
{
  const r = L.newFromPreset(doc, 'delay', {}, T0);
  doc = r.doc;
  ok(r.skill.id === 'sk1' && r.skill.kind === 'custom' && r.skill.draft === 1 && r.skill.production === null && r.skill.versions[0].prompt === 'Delay {wbs} by 10 days' && r.skill.from.id === 'delay', 'from a preset: draft v1 with the preset prompt', r.skill);
  ok(L.getSkill(doc, 'delay').versions[0].prompt === 'Delay {wbs} by 10 days' && !doc.skills.delay, 'the built-in is not touched');
  ok(L.skillStatus(r.skill) === 'needs-eval' && L.offeredSkills(doc).length === 14, 'no case yet: Needs eval; not offered on Home');
  ok(throws(() => L.newFromPreset(doc, 'nope'), 'unknown preset') && throws(() => L.newBlank(doc, { name: '  ' }), 'name'), 'unknown preset and empty name are refused');
  const sess = { id: 's9', title: '', turns: [{ role: 'user', text: 'Delay #A4 by 2 days' }, { role: 'agent', text: 'Proposal ready' }, { role: 'user', text: 'Show critical path' }] };
  ok(throws(() => L.newFromChat(doc, sess, {}), 'consent') && throws(() => L.newFromChat(doc, sess, { consent: 'yes' }), 'consent'), 'from a chat: refused without consent === true');
  const u = L.chatUse(sess);
  ok(u.messages.length === 2 && u.prompt === 'Delay #A4 by 2 days' && u.steps.length === 1 && u.steps[0].title === 'Show critical path', 'chat use lists only the user messages', u);
  const c = L.newFromChat(doc, sess, { consent: true }, T0 + 1);
  ok(c.skill.id === 'sk2' && c.skill.versions[0].prompt === 'Delay #A4 by 2 days' && c.skill.from.kind === 'chat' && c.skill.from.id === 's9', 'from a chat with consent');
  const dup = L.duplicateSkill(c.doc, 'sk2', T0 + 2);
  ok(dup.skill.id === 'sk3' && dup.skill.name.endsWith('(copy)') && dup.skill.versions[0].prompt === 'Delay #A4 by 2 days', 'duplicate copies the current version');
  ok(throws(() => L.deleteSkill(dup.doc, 'delay'), 'builtin'), 'a built-in cannot be deleted');
  ok(!L.deleteSkill(dup.doc, 'sk3').skills.sk3 && !!L.deleteSkill(dup.doc, 'sk3').skills.sk2, 'delete removes one custom skill');
}

console.log('— tools (CHS-311, 312) —');
{
  const rows = L.toolRows(['read', 'edit', 'commit']);
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  ok(by.read.tier === 'T0' && by.read.allowed && by.read.on, 'read: T0, allowed, on');
  ok(by.edit.tier === 'T1' && by.edit.allowed && by.edit.on, 'edit: T1 (a proposal), allowed');
  ok(by.commit.tier === 'T2' && !by.commit.allowed && !by.commit.on && by.send_email.tier === 'T3' && !by.send_email.allowed, 'commit and send are shown, never allowed for a skill');
  ok(L.cleanTools(['commit', 'edit', 'zzz', 'read', 'read']).join() === 'read,edit', 'save keeps known allowed tools once, in list order');
  ok(L.proposesEdits({ tools: ['read', 'edit'] }) && !L.proposesEdits({ tools: ['read', 'cpm'] }), 'a skill with an edit tool keeps the proposal switch locked on');
}

console.log('— fill and the rule path (CHS-313, 318) —');
{
  ok(fillSkill('Delay {wbs} by 10 days', p, { wbs: 'Superstructure' }) === 'Delay #Superstructure by 10 days', 'a case value fills {wbs}');
  ok(fillSkill('Delay {wbs} by {pct} days', p, {}) === fillPreset0('Delay {wbs} by 10 days'), 'no case value: the preset default, {pct} = 10');
  ok(fillSkill('Why is the start of {actName} late?', p, { actName: 'Pour' }, 'please') === 'Why is the start of Pour late? please', 'actName and the extra question');
  const q = rulesRoute(p, 'Show critical path');
  ok(q.route === 'query' && q.kind === 'critical' && q.steps.length === 1 && q.steps[0].id === 'match_query' && q.steps[0].hit, 'a question stops at matchQuery, one trace step', q);
  const e = rulesRoute(p, 'Delay #Superstructure by 10 days');
  ok(e.route === 'edit' && e.kind === 'delay_start' && e.value === 10 && e.ids.join() === SUPER.join() && e.steps.map(s => s.id).join() === 'match_query,edit_intent', 'an edit: proposal on A14-A17, two trace steps', e);
  const s = rulesRoute(p, 'Add inspection activity 5 days after #Superstructure activities');
  ok(s.route === 'struct' && s.kind === 'add_multi' && s.steps.length === 3, 'an insert goes to the structural parser', s);
  const n = rulesRoute(p, 'hello there');
  ok(n.route === 'none' && n.steps.every(x => !x.hit), 'nothing parses: route none');
  ok(PRESETS.every(x => parses(p, fillSkill(x.text, p, {}))), 'all 14 presets parse on the demo (the Skills readiness check)');
  let t = 0; const clock = () => (t += 5);
  ok(rulesRoute(p, 'Show critical path', clock).steps[0].ms === 5, 'step time comes from the clock');
}
function fillPreset0(text) { return fillSkill(text, p, {}); }

console.log('— cases, eval, checks (CHS-314, 315, 319) —');
{
  doc = L.addCase(doc, 'sk1', { name: 'Superstructure', vars: { wbs: 'Superstructure' }, expect: { route: 'edit', kind: 'delay_start', value: 10, ids: SUPER } }, T0).doc;
  doc = L.addCase(doc, 'sk1', { name: 'Default scope', vars: {}, ask: '', expect: { route: 'edit', kind: 'delay_start' } }, T0 + 1).doc;
  ok(throws(() => L.addCase(doc, 'sk1', { expect: { route: 'maybe' } }), 'expect'), 'a case needs a known route');
  const sk = L.getSkill(doc, 'sk1');
  ok(sk.cases.length === 2 && L.skillStatus(sk) === 'draft', 'with golden cases the open draft shows Draft');
  const c1 = checkCase(sk.cases[0], { route: 'edit', kind: 'delay_start', value: 5, ids: SUPER, summary: 's' });
  ok(c1.map(k => k.id).join() === 'route,kind,value,scope,proposal' && c1.find(k => k.id === 'value').pass === false && c1.find(k => k.id === 'value').why.vals.got === 5, 'checks: route, kind, value, scope, proposal; the value check fails with got 5', c1);
  const run1 = await runSkillEval(sk, 1, p, { at: T0 + 10 });
  ok(run1.version === 1 && run1.total === 2 && run1.pass === 2 && run1.results[0].text === 'Delay #Superstructure by 10 days', 'v1 passes both cases', run1.results.map(r => r.checks.filter(k => !k.pass)));
  doc = L.recordEval(doc, 'sk1', run1);
  ok(L.skillRow(L.getSkill(doc, 'sk1')).pct === 100, 'the list row shows the latest draft run when there is no Production');
  const bdoc = L.addCase(doc, 'sk1', { name: 'From the benchmark', text: 'Extend #A7 by 3 days', expect: { route: 'edit', kind: 'add_duration_days', value: 3, ids: ['A7'] }, from: 'benchmark' }, T0 + 2).doc;
  const brun = await runSkillEval(L.getSkill(bdoc, 'sk1'), 1, p, { at: T0 + 11 });
  ok(brun.total === 3 && brun.results[2].text === 'Extend #A7 by 3 days' && brun.results[2].pass && L.getSkill(bdoc, 'sk1').cases[2].from === 'benchmark', 'a benchmark case keeps its own request text (CHS-413)', brun.results[2]);
}

console.log('— gate, promote (CHS-329) —');
const ratchet = JSON.parse(fs.readFileSync(new URL('../src/agent/versions/ratchet.json', import.meta.url), 'utf8'));
const floor = L.agentFloor(ratchet);
{
  const rw = ratchet.REALWORLD_CASES, br = ratchet.BROAD_CASES;
  const lowest = Math.min(100 * rw.pass / rw.total, 100 * br.pass / br.total, 100 * ratchet.EVAL_CASES.pass / ratchet.EVAL_CASES.total, 100 * ratchet.DASH_CASES.pass / ratchet.DASH_CASES.total);
  ok(floor && Math.abs(floor.pct - lowest) < 1e-9, 'floor = the lowest rule-parser set in ratchet.json', floor);
  ok(L.agentFloor({ EVAL_CASES: { pass: 3, total: 4 }, BROAD_CASES: { pass: 1, total: 2 }, BUILDER: { pass: 1, total: 10 } }).pct === 50, 'floor: 3/4 and 1/2 give 50; the builder set does not count');
  const sk = L.getSkill(doc, 'sk1');
  const g0 = L.promotionGate({ skill: sk, draftRun: L.latestEval(sk, 1), prodRun: null, floor, reviewed: false });
  ok(!g0.ok && g0.steps.map(s => s.id + ':' + s.ok).join() === 'cases:true,prod:true,floor:true,misses:true,review:false', 'gate: no Production, 100 % over the floor, waits for the review', g0.steps);
  const g1 = L.promotionGate({ skill: sk, draftRun: L.latestEval(sk, 1), prodRun: null, floor, reviewed: true });
  ok(g1.ok, 'gate green after the review');
  ok(throws(() => L.promote(doc, 'sk1', g0), 'gate'), 'promote refuses a gate that is not green');
  doc = L.promote(doc, 'sk1', g1);
  const s2 = L.getSkill(doc, 'sk1');
  ok(s2.production === 1 && s2.draft === null && L.skillStatus(s2) === 'production' && L.offeredSkills(doc).some(x => x.id === 'sk1'), 'promoted: Production v1, now offered on Home');
}

console.log('— draft v2, side by side, score change (CHS-316, 317, 332, 333) —');
{
  doc = L.saveDraft(doc, 'sk1', { prompt: 'Delay {wbs} by 5 days' }, T0 + 20);
  let sk = L.getSkill(doc, 'sk1');
  ok(sk.draft === 2 && sk.production === 1 && sk.versions.length === 2 && L.versionOf(sk, 1).prompt === 'Delay {wbs} by 10 days', 'saving with no draft starts v2 from Production');
  doc = L.saveDraft(doc, 'sk1', { steps: [{ title: 'Find pours', detail: 'in {wbs}', mode: 'read' }, { title: 'Propose', mode: 'accept' }, { title: '' }] }, T0 + 21);
  sk = L.getSkill(doc, 'sk1');
  ok(sk.versions.length === 2 && L.versionOf(sk, 2).steps.length === 2 && L.versionOf(sk, 2).steps[1].mode === 'accept' && L.versionOf(sk, 2).prompt === 'Delay {wbs} by 5 days', 'saving again changes the open draft in place; an untitled step is dropped');
  const run2 = await runSkillEval(sk, 2, p, { at: T0 + 30 });
  ok(run2.pass === 1 && !run2.results[0].pass && run2.results[1].pass, 'v2: the 10-day case now misses', run2.results.map(r => r.pass));
  const cmp = compareRuns(L.latestEval(sk, 1), run2, sk.cases);
  ok(cmp.before.pct === 100 && cmp.after.pct === 50 && cmp.delta === -50 && cmp.newMiss.join() === sk.cases[0].id && cmp.fixed.length === 0 && cmp.stripB.join('') === 'np' && cmp.stripA.join('') === 'pp', 'score change: 100 → 50, one new miss', cmp);
  const pc = Object.fromEntries(cmp.perCheck.map(x => [x.id, x]));
  ok(pc.value.a === 1 && pc.value.b === 0 && pc.value.total === 1 && pc.route.a === 2 && pc.route.b === 2, 'per check: value 1 → 0 of 1, route 2 → 2', cmp.perCheck);
  ok(movedCases(cmp, sk.cases).length === 1 && movedCases(cmp, sk.cases)[0].fixed === false, 'moved cases: one new miss');
  ok(suggestEdit(run2.results[0]).key === 'sug_value' && suggestEdit(run2.results[0]).vals.got === 5 && suggestEdit(run2.results[1]) === null, 'suggested edit from the first failed check');
  doc = L.recordEval(doc, 'sk1', run2);
  sk = L.getSkill(doc, 'sk1');
  const g = L.promotionGate({ skill: sk, draftRun: run2, prodRun: L.latestEval(sk, 1), floor, reviewed: true });
  ok(!g.ok && !g.steps.find(s => s.id === 'prod').ok && !g.steps.find(s => s.id === 'misses').ok && g.steps.find(s => s.id === 'misses').newMiss.length === 1 && g.steps.find(s => s.id === 'floor').ok === false, 'gate: 50 % is below Production 100 % and the floor; a new miss blocks', g.steps);
  const ch = L.versionChanges(L.versionOf(sk, 1), L.versionOf(sk, 2));
  ok(ch.map(c => c.part + (c.step || '')).join() === 'prompt,step1,step2' && ch[0].diff.map(d => d.op).join('') === '-+', 'version changes: the prompt line and two new steps', ch);
  ok(L.skillRow(sk).version.draft && L.skillRow(sk).pct === 100, 'list row: draft v2 shown, pass rate of Production v1');
}

console.log('— rollback (CHS-330) —');
{
  doc = L.saveDraft(doc, 'sk1', { prompt: 'Delay {wbs} by 10 days' }, T0 + 40);
  let sk = L.getSkill(doc, 'sk1');
  const run = await runSkillEval(sk, 2, p, { at: T0 + 41 });
  doc = L.recordEval(doc, 'sk1', run);
  sk = L.getSkill(doc, 'sk1');
  const g = L.promotionGate({ skill: sk, draftRun: run, prodRun: L.latestEval(sk, 1), floor, reviewed: true });
  ok(g.ok, 'v2 back at 100 %: gate green');
  doc = L.promote(doc, 'sk1', g);
  ok(throws(() => L.rollback(doc, 'sk1', 2), 'version') && throws(() => L.rollback(doc, 'sk1', 9), 'version'), 'no rollback to the Production version itself or to a missing one');
  doc = L.rollback(doc, 'sk1', 1, T0 + 50);
  sk = L.getSkill(doc, 'sk1');
  ok(sk.production === 3 && sk.versions.length === 3 && L.versionOf(sk, 3).note === 'rollback to v1' && L.versionOf(sk, 3).steps.length === 0 && L.versionOf(sk, 2).steps.length === 2, 'rollback makes v3 from v1; history kept');
  ok(L.discardDraft(doc, 'sk1') === doc, 'discard with no draft changes nothing');
}

console.log('— diffs —');
{
  ok(L.lineDiff('a\nb\nc', 'a\nx\nc').map(d => d.op + d.text).join('|') === ' a|-b|+x| c', 'line diff');
  ok(L.wordDiff('a b c d', 'a x y d').map(d => d.op + d.text).join('|') === ' a|-b c|+x y| d', 'word diff joins runs');
  ok(L.versionText({ prompt: 'P', steps: [{ title: 'S', detail: 'd', mode: 'read' }], tools: ['read'] }) === 'P\nStep 1  S: d [read]\nTools: read', 'version text');
}

console.log('— settings and runs (CHS-320, 322, 325, 326, 331) —');
{
  ok(L.emptyDoc().settings.useChats === false && L.emptyDoc().settings.shareText === false && L.emptyDoc().settings.jev === false, 'chats as examples, Jev and text sharing start off');
  ok(L.setSetting(doc, 'retentionMonths', 500).settings.retentionMonths === 120 && L.setSetting(doc, 'retentionMonths', 'x').settings.retentionMonths === 12, 'retention is clamped 1 to 120 months');
  ok(L.setSetting(doc, 'jev', 'yes').settings.jev === false && L.setSetting(doc, 'jev', true).settings.jev === true, 'a switch is on only for true');
  ok(throws(() => L.setSetting(doc, 'autoApply', true), 'setting'), 'there is no auto-apply setting to turn on');
  let d = doc; for (let i = 0; i < 60; i++) d = L.recordRun(d, { id: 'r' + i });
  ok(d.runs.length === 50 && d.runs[0].id === 'r10', 'runs list keeps the last 50');
}

console.log('— memory screen (CHS-324, 325) —');
{
  let clock = T0;
  const m = createMemory({ storage: mem(), seed: false, now: () => clock });
  const cls = { type: 'construction', size: 's', cal: '5d', eng: 'airl' };
  const a = m.recordOutcome({ cls, message: 'Delay #A4 by 2 days', edit: { op: 'delay_start', value: 2, summary: 'delay A4' }, outcome: 'accepted', when: T0 - 400 * 86400000 });
  const b = m.recordOutcome({ cls, message: 'Extend #A7 by 3 days', edit: { op: 'add_duration_days', value: 3, summary: 'extend A7' }, outcome: 'accepted', when: T0 });
  ok(!!a && !!b, 'two records stored', [a, b]);
  const rows = L.memoryRows(m.exportMemory());
  ok(rows.length === 2 && rows[0].q === 'Extend #A7 by 3 days' && rows[0].op === 'add_duration_days' && rows[0].summary === 'extend A7' && rows[1].outcome === 'accepted', 'rows newest first with request, edit and outcome', rows);
  ok(L.memoryRows('nope').length === 0, 'a bad export text gives no rows');
  ok(L.retentionCutoff(12, T0) === T0 - 360 * 86400000, 'retention 12 months = 360 days before now');
  ok(m.prune(L.retentionCutoff(12, T0)) === 1 && L.memoryRows(m.exportMemory()).map(r => r.id).join() === b.id, 'prune drops the record older than 12 months');
  ok(m.forget([b.id, 'mzz']) === 1 && m.memoryStats().learned === 0, 'forget by id');
  m.recordOutcome({ cls, message: 'x y', edit: { op: 'delay_start' }, outcome: 'rejected', when: T0 });
  ok(m.forgetAll() === 1 && m.memoryStats().learned === 0, 'forget all');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
