// PlanLab cluster SKILLS / KB / AGENT (SKL-001..006, SKL-010..012, KB-001..006, AST-008..011, AGT-005, AGT-020, AGT-021, ENG-017).
// Sandbox: real worker_threads worker running skillWorkerCore.js (the browser worker file is a 3-line wrapper of the same handler).
//
// Usage: npm run test:pl-skills
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { runSkill } from '../src/workspace/logic/skillSandbox.ts';
import { scanSkillCode, SCHEDULE_API } from '../src/workspace/logic/skillWorkerCore.ts';
import { priceSchedule, ENGINES } from '../src/workspace/logic/skillEngines.ts';
import { nodeSkillWorker } from './lib-skill-worker.mjs';
import * as W from '../src/workspace/logic/wiki.ts';
import * as K from '../src/workspace/logic/skills.ts';
import * as R from '../src/workspace/logic/routines.ts';
import { runResearch, planExperiments, hardChecks } from '../src/workspace/logic/researchLoop.ts';
import { makeQuestionCard, answerCard, defaultChoice, setFeedback } from '../src/agent/agentCards.ts';
import { keyOutputs } from '../src/agent/keyOutputs.ts';
import { kbReply, settleConflict } from '../src/agent/kbChat.ts';
import { loeLoading, hasLoadedLOE } from '../src/workspace/logic/loeLoading.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok ' + m); };
const spawn = nodeSkillWorker;
const run = (code, o = {}) => runSkill({ code, project: o.project || E.buildConstruction(), config: o.config || {}, budgetMs: o.budgetMs || 3000 }, o.hooks, { spawn, graceMs: o.graceMs ?? 400 });

// ---------------------------------------------------------------- AST-008 / SKL-002 / AGT-001: the sandbox
{
  const r = await run('const a = ctx.schedule.read(); const c = ctx.schedule.cpm(); return { n: a.activities.length, wd: c.makespanWd, crit: c.critical.length > 0 };').promise;
  const p = E.buildConstruction(), cpm = E.solveCPM(p);
  ok(r.ok && r.status === 'done' && r.result.n === p.activities.length && r.result.wd === cpm.makespanWd && r.result.crit, 'typed schedule API: read and cpm equal the engine (AGT-001)');
  ok(['read', 'cpm', 'airl', 'propose', 'commit'].every(k => SCHEDULE_API[k] && SCHEDULE_API[k].args), 'the schedule API is typed (name, args, returns)');
}
{
  const net = await run('try { await fetch("http://example.invalid/"); return "reached"; } catch (e) { return "blocked: " + e.message; }').promise;
  ok(net.ok && /^blocked/.test(net.result), 'no network: fetch is gone inside the sandbox');
  const dom = await run('return [typeof document, typeof window, typeof localStorage, typeof XMLHttpRequest, typeof WebSocket, typeof process].join(",")').promise;
  ok(dom.result === 'undefined,undefined,undefined,undefined,undefined,undefined', 'no DOM, storage, XHR, WebSocket or process in the sandbox');
  for (const bad of ['return import("node:fs")', 'return eval("1")', 'return (()=>{}).constructor("return 1")()', 'return globalThis.fetch', 'self.postMessage(1)']) {
    ok(!scanSkillCode(bad).ok, 'code scan rejects: ' + bad.slice(0, 40));
  }
  ok((await run('return import("node:fs")').promise).status === 'error', 'a rejected skill never starts');
}
{ // anytime + wall-clock: a skill that never returns is cut at the budget and keeps its best report
  const t0 = Date.now();
  const r = await run('let i = 0; while (true) { i++; if (i % 200000 === 0) ctx.report({ best: i }); }', { budgetMs: 300, graceMs: 200 }).promise;
  ok(r.status === 'budget' && r.ok && r.result && r.result.best > 0, 'budget cut returns the best reported result (anytime), status budget');
  ok(Date.now() - t0 < 2500, 'the wall-clock budget ended a never-returning skill within ' + (Date.now() - t0) + ' ms');
  const none = await run('while (true) {}', { budgetMs: 150, graceMs: 100 }).promise;
  ok(!none.ok && /no result/.test(none.error), 'a skill with no result before the budget is a visible error, not a silent empty');
  let reportReady;
  const reported = new Promise(resolve => { reportReady = resolve; });
  const h = run('let i = 0; while (true) { i++; if (i % 100000 === 0) ctx.report({ i }); }', {
    budgetMs: 5000,
    hooks: { onBest: reportReady },
  });
  const best = await Promise.race([reported, h.promise.then(() => null)]);
  const c0 = Date.now(); h.cancel(); const c = await h.promise;
  ok(best && c.status === 'cancelled' && c.ok && c.result.i >= best.i && Date.now() - c0 < 1000, 'cancel returns the best so far within 1 s');
  const crash = await run('ctx.report({ best: 1 }); throw new Error("late failure")').promise;
  ok(crash.status === 'error' && crash.result && crash.result.best === 1 && /late failure/.test(crash.error), 'a late crash keeps the best so far and says why');
}
{ // propose / commit never write the schedule
  const r = await run('ctx.schedule.propose({ label: "x", edits: [{ id: "A2", field: "dur", after: 9 }] }); ctx.schedule.commit({ label: "y", edits: [] }); try { ctx.schedule.propose({}); } catch (e) { ctx.log(e.message); } return 1;').promise;
  ok(r.proposals.length === 1 && r.commitRequests.length === 1 && /label/.test(r.logs[0]), 'propose and commit are requests to the host; a bad change set is a TypeError');
}

// ---------------------------------------------------------------- SKL-003 / 004 / 005: engines, config-only facts, change set + breakdown + caveats
{
  const p = E.buildConstruction();
  const cfg = { seed: 5, maxEvals: 150, runningCostPerDay: 1000, hire: [{ label: 'Piling rig hire', ids: ['A7', 'A8'], ratePerDay: 100 }], softCaps: { LAB: { cap: 6, perUnitDay: 50, label: 'Labour' } }, deadlineWd: 60, delayPerDay: 500 };
  const r = await run('return ctx.engines.sequence_annealer({});', { config: cfg, budgetMs: 8000, graceMs: 2000 }).promise;
  ok(r.ok && r.result.engine === 'sequence_annealer' && r.result.changeSet.kind === 'priority-order', 'sequence_annealer runs inside the sandbox and returns a change set');
  const replay = E.airl(p, r.result.order);
  ok(replay.makespanWd === r.result.changeSet.makespanWd, 'the best order replays identically through plain airl(project, order)');
  const pr = priceSchedule(p, replay, cfg);
  ok(JSON.stringify(pr.items) === JSON.stringify(r.result.breakdown.items) && pr.total === r.result.breakdown.total, 'cost breakdown equals priceSchedule on the replayed schedule');
  ok(r.result.breakdown.items.some(i => i.key === 'running') && r.result.breakdown.items.some(i => i.key.startsWith('hire:')), 'breakdown names running costs and hire (all from config)');
  const first = priceSchedule(p, E.airl(p, E.makeOrder(p, 'LST', 5)), cfg).total;
  ok(r.result.breakdown.total <= first, 'annealing never ends worse than its starting rule (' + r.result.breakdown.total + ' <= ' + first + ')');
  ok(r.result.caveats.length >= 2 && r.result.caveats.some(c => /Underconverged|stopped on/.test(c)), 'result carries a "Reading the run" caveats list');
  const r2 = await run('return ctx.engines.sequence_annealer({});', { config: cfg, budgetMs: 8000, graceMs: 2000 }).promise;
  ok(JSON.stringify(r2.result.order) === JSON.stringify(r.result.order), 'same config, seed and maxEvals give the same order (deterministic)');
  const rc = await run('return ctx.engines.sequence_annealer({ runningCostPerDay: 0, hire: [], softCaps: {}, deadlineWd: null });', { config: cfg, budgetMs: 8000, graceMs: 2000 }).promise;
  ok(rc.result.breakdown.items.length === 0, 'with an empty config nothing is priced: no project facts hide inside the engine');
  const a = await run('return ctx.engines.airl_optimize({});', { config: { seed: 3, maxEvals: 60 }, budgetMs: 8000, graceMs: 2000 }).promise;
  const base = E.airl(p, E.makeOrder(p, 'LST', 3));
  ok(a.ok && a.result.changeSet.makespanWd <= base.makespanWd && E.airl(p, a.result.order).makespanWd === a.result.changeSet.makespanWd, 'airl_optimize: no worse than LST and replays identically');
  ok(Object.keys(ENGINES).join() === 'airl_optimize,sequence_annealer' && ENGINES.airl_optimize.what && ENGINES.sequence_annealer.config.includes('hire'), 'the engine library lists both engines with their config keys');
}

// ---------------------------------------------------------------- KB-001: wiki pages, tree, history, comments, personal space
const T = (m) => '2026-10-04T0' + m + ':00:00Z', human = { type: 'human', name: 'Rina' }, agentActor = { type: 'agent', name: 'Skedy' };
{
  const w = W.newWiki(T(1));
  ok(W.tree(w, 'workspace').map(x => x.page.title).join('|') === 'Agent instructions|Skills|How this wiki works with the agent' && W.tree(w, 'personal').length === 2, 'wiki starts with instructions, Skills and a personal space (My skills)');
  const pg = W.addPage(w, { space: 'workspace', title: 'Piling notes', body: 'Piles are 12 m.' }, human, T(2));
  W.editPage(w, pg.id, { body: 'Piles are 14 m.' }, human, T(3));
  W.editPage(w, pg.id, { body: 'Piles are 15 m.' }, human, T(4));
  ok(pg.rev === 3 && W.pageHistory(w, pg.id).map(h => h.rev).join() === '3,2,1' && W.pageHistory(w, pg.id)[2].body === 'Piles are 12 m.', 'history keeps every revision');
  W.restoreRevision(w, pg.id, 1, human, T(5));
  ok(pg.body === 'Piles are 12 m.' && pg.rev === 4, 'restore is a new revision (history stays linear)');
  const child = W.addPage(w, { space: 'workspace', title: 'Pile caps', parent: pg.id }, human, T(5));
  ok(W.tree(w, 'workspace').find(x => x.page.id === pg.id).children[0].page.id === child.id, 'tree nests child pages');
  W.addComment(w, pg.id, 'Check with the geotech report', human, T(5));
  ok(W.commentsOf(w, pg.id).length === 1 && W.search(w, 'piles 12').length === 1 && W.search(w, 'zzz').length === 0, 'comments and search');
  assert.throws(() => W.addPage(w, { title: ' ' }, human, T(1))); assert.throws(() => W.addPage(w, { title: 'x', parent: 'nope' }, human, T(1))); n += 2;
  ok(W.deletePage(w, pg.id) === 2 && !W.getPage(w, child.id), 'deleting a page deletes its children');
  const mem = {}; const st = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  W.saveWiki(w, st); ok(W.loadWiki(st).pages.length === w.pages.length && W.loadWiki({ getItem: () => 'not json', setItem() {} }).pages.length === 5, 'persistence round trip; corrupt storage starts fresh');
}

// ---------------------------------------------------------------- KB-002..006: facts with citations, conflicts, errata, spec links, agent answers
{
  const w = W.newWiki(T(1));
  const specA = W.ingestDocument(w, { name: 'Spec 03 30 00', revision: 'B', kind: 'upload', text: 'Pile length: 12 m\nConcrete grade: C32/40\nnot a fact line\nCover to rebar: 50 mm' }, T(1));
  const specC = W.ingestDocument(w, { name: 'Spec 03 30 00', revision: 'C', kind: 'upload', text: 'Pile length: 14 m\nConcrete grade: C32/40' }, T(2));
  const mins = W.ingestDocument(w, { name: 'Site meeting 12', revision: '1', kind: 'minutes', meeting: 'Site meeting 12 on 2026-09-30', text: '[00:12:30] Foreman: Piling rig arrives: 14 October\n[00:20:01] PM: Concrete grade: C35/45' }, T(2));
  ok(specA.length === 3 && specA[0].cite.doc === 'Spec 03 30 00' && specA[0].cite.revision === 'B' && specA[0].cite.loc === 'line 1', 'facts carry document, revision and line (KB-002)');
  ok(mins[0].cite.timestamp === '00:12:30' && /Site meeting 12/.test(mins[0].cite.meeting), 'minutes facts carry meeting and timestamp');
  ok(W.ingestDocument(w, { name: 'Spec 03 30 00', revision: 'B', text: 'Pile length: 12 m' }, T(3)).length === 0, 're-ingesting the same revision adds nothing');
  const cf = W.conflicts(w);
  ok(cf.map(c => c.key).sort().join() === 'concrete grade,pile length', 'conflicts: pile length (12 vs 14 m) and concrete grade (C32/40 vs C35/45) (KB-003)');
  const pile = cf.find(c => c.key === 'pile length');
  ok(pile.versions.length === 2 && pile.versions.every(v => v.label && v.cite) && /12 m or 14 m/.test(pile.question), 'every version kept and labelled, with the settling question');
  ok(!pile.decision, 'no winner is picked automatically');
  assert.throws(() => W.decideConflict(w, 'pile length', pile.versions[0].factId, agentActor, T(3)), /person/); n++;
  W.decideConflict(w, 'pile length', pile.versions[1].factId, human, T(3));
  ok(W.conflicts(w).find(c => c.key === 'pile length').versions.length === 2 && W.conflicts(w).find(c => c.key === 'pile length').decision.by === 'Rina', 'a person settles it; both versions stay on record');
  const a1 = W.kbAnswer(w, 'What is the cover to rebar?');
  ok(a1.kind === 'answer' && /50 mm \[1\]/.test(a1.text) && a1.sources[0].cite === 'Spec 03 30 00 rev B, line 4', 'agent answer cites document, revision and line (KB-005)');
  const a2 = W.kbAnswer(w, 'What concrete grade do we use?');
  ok(a2.kind === 'question' && a2.card.options.length === 3 && /not settled/.test(a2.text) && a2.sources.length === 3, 'conflicting sources: the agent asks (question card), never picks');
  const a3 = W.kbAnswer(w, 'What is the pile length?');
  ok(a3.kind === 'answer' && /14 m/.test(a3.text) && /settled by Rina/.test(a3.text), 'a settled conflict answers with the decision and says so');
  ok(W.kbAnswer(w, 'How many cranes?') === null, 'no knowledge base fact: no answer');
  const cover = specA[2];
  const er = W.correctFact(w, cover.id, '40 mm', human, T(4), 'typo in rev B');
  ok(cover.value === '40 mm' && er.wrong === '50 mm' && W.searchErrata(w, '50 m').length === 1 && W.searchErrata(w, '50 m')[0].right === '40 mm', 'errata index finds the correction by the WRONG string (KB-004)');
  W.addErratum(w, { wrong: 'Concreet', right: 'Concrete' }, human, T(4));
  ok(W.searchErrata(w, 'concreet').length === 1 && W.searchErrata(w, '').length === 0, 'free-standing erratum, case-insensitive search');
  const proj = E.buildConstruction();
  const l1 = W.linkSpec(w, { factId: specA[0].id, activityId: 'A7', note: 'pile length drives piling duration' }, proj);
  ok(l1 && W.specsFor(w, 'A7')[0].fact.label === 'Pile length' && W.linkSpec(w, { factId: specA[0].id, activityId: 'A7' }, proj) === null, 'a specification fact is linked to an activity once (KB-006)');
  assert.throws(() => W.linkSpec(w, { factId: specA[0].id, activityId: 'ZZZ' }, proj), /not in the open project/); n++;
  ok(W.unlinkSpec(w, l1.id) && W.specsFor(w, 'A7').length === 0, 'unlink');
}

// ---------------------------------------------------------------- SKL-001, 004, 006, 010, 011, 012: skills as wiki pages
{
  const w = W.newWiki(T(1));
  const ex = K.seedExampleSkill(w, T(1));
  ok(ex.kind === 'skill' && K.validateSkill(ex).length === 0, 'the library ships an example skill page with all five sections and code (SKL-001)');
  ok(K.seedExampleSkill(w, T(1)) === null, 'seeding twice adds nothing');
  ok(K.validateSkill({ body: '## When to use\nx', skill: { code: '' } }).length >= 5, 'a page missing sections or code is invalid');
  const pick = K.matchChat(w, 'what is the cheapest order to do this work in');
  ok(pick && pick.page.id === ex.id, 'a chat message matching "When to use" selects the skill');
  ok(K.matchChat(w, 'level the schedule') === null && K.matchChat(w, 'what is the weather') === null, '"Not for" and unrelated messages select nothing');
  ok(/^Skill page "Sequence optimiser \(example\)"/.test(K.agentReads(ex)) && /Scoring: A candidate order is scored/.test(K.agentReads(ex)), 'the agent reads the page (all sections) before acting');
  const proj = E.buildConstruction();
  const r = await runSkill({ code: ex.skill.code, project: proj, config: { ...ex.skill.config, maxEvals: 40 }, budgetMs: 5000 }, {}, { spawn, graceMs: 2000 }).promise;
  ok(r.ok && r.result.changeSet && r.result.breakdown && r.result.caveats.length, 'the shipped example skill runs in the sandbox: change set, cost breakdown, caveats (SKL-005)');
  ok(K.lintHardCoded('const a = ctx.config.piles; return ctx.engines.sequence_annealer({});', proj).length === 0 && K.lintHardCoded('const ids = ["A7", "A8"]; return 1', proj).map(f => f.id).join() === 'A7,A8', 'lint flags activity ids written into skill code (SKL-004)');
  K.saveSkillVersion(w, ex.id, { config: { ...ex.skill.config, runningCostPerDay: 2000 } }, human, T(2));
  ok(ex.skill.version === 2 && ex.skill.versions.length === 2 && ex.skill.versions[0].config.runningCostPerDay === 1000 && ex.skill.versions[1].config.runningCostPerDay === 2000, 'saving a skill keeps every version (SKL-011)');
  assert.throws(() => K.saveSkillVersion(w, ex.id, { code: ' ' }, human, T(2))); n++;
  K.shareSkill(w, ex.id, ['project-a']);
  ok(K.skills(w, { projectId: 'project-a' }).length === 1 && K.skills(w, { projectId: 'project-b' }).length === 0, 'a skill shared with project A is visible there and not in B');
  K.shareSkill(w, ex.id, ['workspace']); ok(K.skills(w, { projectId: 'project-b' }).length === 1, 'shared with the workspace: visible everywhere');
  const run1 = K.logRun(w, ex.id, { status: r.status, ms: r.elapsedMs, budgetMs: 5000, total: r.result.breakdown.total, engine: r.result.engine, project: 'p1' }, T(3));
  ok(run1.version === 2 && ex.skill.runs.length === 1 && run1.total === r.result.breakdown.total, 'runs are logged with skill version, status, time and cost');
  const before = w.pages.length;
  const prop = K.createSkill(w, { title: 'Agent idea', code: 'return 1', sections: Object.fromEntries(K.SECTIONS.map(k => [k, 'x ' + k])) }, agentActor, T(3));
  ok(prop.pending && w.pages.length === before && !K.skills(w).some(p => p.title === 'Agent idea') && w.pending.length === 1, 'an agent-proposed skill is held pending, not in the library (SKL-012)');
  assert.throws(() => K.approveSkill(w, prop.pending.id, agentActor, T(4)), /person/); n++;
  const pg = K.approveSkill(w, prop.pending.id, human, T(4));
  ok(K.skills(w).some(p => p.id === pg.id) && w.pending.length === 0, 'after a person approves it, the skill is saved');
  const p2 = K.createSkill(w, { title: 'Rejected idea', code: 'return 1', sections: Object.fromEntries(K.SECTIONS.map(k => [k, 'y'])) }, agentActor, T(4));
  ok(K.rejectSkill(w, p2.pending.id) && w.pending.length === 0, 'reject discards a pending skill');
  K.createSkill(w, { title: 'My private check', space: 'personal', code: 'const c = ctx.schedule.cpm(); ctx.schedule.commit({ label: "x", edits: [] }); return c;', sections: Object.fromEntries(K.SECTIONS.map(k => [k, 'z'])) }, human, T(5));
  ok(K.skills(w, { space: 'personal' }).length === 1 && K.skills(w, { space: 'workspace' }).every(p => p.space === 'workspace'), 'workspace Skills and personal My Skills are separate scopes (SKL-006)');
  assert.throws(() => K.shareSkill(w, K.skills(w, { space: 'personal' })[0].id, ['workspace']), /personal/); n++;
  const audit = K.capabilityAudit(w), mine = audit.find(a => a.title === 'My private check'), exa = audit.find(a => a.id === ex.id);
  ok(mine.scope === 'My Skills' && mine.commitRequests && mine.reads && !mine.network && exa.engines.join() === 'sequence_annealer' && exa.proposes, 'capability audit reads what each skill can do from its code');
  ok(K.matchTrigger({ skill: { trigger: { kind: 'schedule-update' } } }, { kind: 'schedule-update' }) && !K.matchTrigger({ skill: { trigger: { kind: 'schedule-update' } } }, { kind: 'email' }), 'trigger: schedule update (SKL-010)');
  ok(K.matchTrigger({ skill: { trigger: { kind: 'email', from: 'client@' } } }, { kind: 'email', from: 'Client@Example.com' }) && !K.matchTrigger({ skill: { trigger: { kind: 'email', from: 'client@' } } }, { kind: 'email', from: 'x@y.z' }), 'trigger: email from a sender');
  const cad = { skill: { trigger: { kind: 'cadence', cadence: 'weekly' } } }, d0 = Date.UTC(2026, 9, 1);
  ok(K.matchTrigger(cad, { kind: 'cadence', nowMs: d0, lastRunMs: null }) && !K.matchTrigger(cad, { kind: 'cadence', nowMs: d0 + 6 * 864e5, lastRunMs: d0 }) && K.matchTrigger(cad, { kind: 'cadence', nowMs: d0 + 7 * 864e5, lastRunMs: d0 }), 'trigger: weekly cadence is due after 7 days');
}

// ---------------------------------------------------------------- AGT-005: routines
{
  const r = R.makeRoutine({ id: 'r1', name: 'Weekly health', trigger: 'cadence', cadence: 'weekly', steps: [{ tool: 'health_check' }, { tool: 'run_skill', args: { skill: 's1' } }, { tool: 'export_xer' }, { tool: 'report_draft' }] });
  ok(r.maxTier === 'T1' && R.tierOf('export_xer') === 'T3' && R.tierOf('commit') === 'T2' && R.tierOf('mystery_tool') === 'T3', 'tiers T0-T3; an unknown tool counts as T3');
  const called = [];
  const out = await R.runRoutine(r, (tool) => { called.push(tool); return 'ok'; });
  ok(out.status === 'awaiting-approval' && called.join() === 'health_check,run_skill' && out.steps[2].status === 'blocked' && out.steps[2].tier === 'T3', 'a T3 tool (export XER) from a routine is blocked; earlier steps ran, later did not');
  ok(/export xer/.test(out.steps[2].card.question) && /Confirm here in the app/.test(out.steps[2].card.question) && out.steps[2].card.options.map(o => o.id).join() === 'confirm,skip', 'the block is a card that asks the user to confirm in the app');
  const r3 = R.makeRoutine({ id: 'r2', name: 'Full', trigger: 'cadence', cadence: 'daily', maxTier: 'T3', steps: [{ tool: 'export_xer' }] });
  ok((await R.runRoutine(r3, () => 1)).status === 'done', 'a routine whose boundary is raised to T3 may run the export');
  const bad = await R.runRoutine(R.makeRoutine({ id: 'r4', name: 'x', trigger: 'cadence', cadence: 'daily', steps: [{ tool: 'cpm' }] }), () => { throw new Error('boom'); });
  ok(bad.status === 'failed' && /boom/.test(bad.steps[0].error), 'a failing step is reported, not swallowed');
  assert.throws(() => R.makeRoutine({ name: 'x', trigger: 'cadence', steps: [] }), /cadence|step/); n++;
  const d0 = Date.UTC(2026, 0, 31);
  ok(R.nextDue(r, null) === 0 && R.nextDue(r, d0) === d0 + 7 * 864e5 && R.nextDue({ trigger: 'cadence', cadence: 'monthly', enabled: true }, d0) === Date.UTC(2026, 1, 28), 'cadence: first run at once, weekly +7 d, monthly clamps 31 Jan to 28 Feb');
  const list = [r, { ...r3, id: 'r5', trigger: 'schedule-update' }, { ...r, id: 'r6', enabled: false }];
  ok(R.dueRoutines(list, d0, { r1: d0 }).length === 0 && R.dueRoutines(list, d0 + 7 * 864e5, { r1: d0 }).map(x => x.id).join() === 'r1' && R.dueRoutines(list, d0, {}, { kind: 'schedule-update' }).map(x => x.id).join() === 'r5', 'due routines: cadence by last run, event triggers by kind, disabled never');
}

// ---------------------------------------------------------------- AGT-020 / AGT-021: overnight research loop and hard checks
{
  ok(planExperiments(8 * 3600e3, 10 * 60e3) === 48 && planExperiments(1000, 0) === 0, '8 hours at 10 minutes per experiment plans 48 experiments');
  const proj = E.buildConstruction();
  const cfg = { seed: 12, runningCostPerDay: 1000, softCaps: { LAB: { cap: 6, perUnitDay: 80, label: 'Labour' } } };
  const capLever = { id: 'LAB capacity', kind: 'project', values: [6, 7, 8, 9, 10], apply: (p, v) => ({ ...p, resources: p.resources.map(x => (x.id === 'LAB' ? { ...x, cap: v } : x)) }) };
  const seedLever = { id: 'seed', kind: 'config', key: 'seed', values: [1, 2, 3, 5, 8] };
  const res = await runResearch({ project: proj, config: cfg, metric: 'cost', totalMs: 8 * 3600e3, experimentMs: 10 * 60e3, experimentEvals: 25, seed: 7, levers: [seedLever, { id: 'start rule', kind: 'config', key: 'startRule', values: ['LST', 'LFT', 'SLK', 'MTS'] }, capLever] });
  ok(res.ledger.length === 49 && res.planned === 48 && res.ledger.slice(1).every((e, i) => e.n === i + 1 && e.lever && 'score' in e && 'kept' in e && e.reason), 'ledger: 48 experiments plus the baseline, each with lever, change, score, kept or discarded and reason');
  ok(res.bestScore <= res.baselineScore && res.ledger.filter(e => e.kept && e.n > 0).every(e => e.score < res.baselineScore) && res.proposal.status === 'pending' && res.proposal.applied === false, 'the best experiment is a pending proposal, never applied');
  ok(/Nothing was applied/.test(res.report.join(' ')) && /experiments/.test(res.report[0]), 'the morning report says what worked and that nothing was applied');
  ok(JSON.stringify(proj.resources.map(x => x.cap)) === JSON.stringify(E.buildConstruction().resources.map(x => x.cap)), 'the live project object is untouched');
  const o6 = { project: proj, config: cfg, metric: 'cost', experiments: 6, experimentEvals: 25, seed: 7, levers: [seedLever] };
  const g1 = await runResearch(o6), g2 = await runResearch(o6);
  ok(JSON.stringify(g1.ledger.map(e => [e.lever, e.score, e.kept])) === JSON.stringify(g2.ledger.map(e => [e.lever, e.score, e.kept])), 'same seed gives the same ledger');
  const order = E.makeOrder(proj, 'LST');
  ok(hardChecks(proj, proj, order).ok && hardChecks(proj, proj, order).checks.length === 4, 'hard checks pass on an unchanged project (4 checks) (AGT-021)');
  const loop = { ...proj, activities: proj.activities.map(a => (a.id === proj.activities[1].id ? { ...a, preds: [...a.preds, { id: proj.activities[proj.activities.length - 2].id, type: 'FS', lag: 0 }] } : a)) };
  let loopRes; try { loopRes = hardChecks(proj, loop, order); } catch (e) { loopRes = { ok: false, checks: [{ id: 'no-loops', ok: false }] }; }
  ok(!loopRes.ok, 'a precedence loop is rejected');
  const target = proj.activities.find(a => a.preds.length && proj.activities.some(b => b.preds.some(p => p.id === a.id)));
  const dropLink = { id: 'drop link ' + target.id, kind: 'project', values: [0], apply: (p) => ({ ...p, activities: p.activities.map(a => (a.id === target.id ? { ...a, preds: [] } : a)) }) };
  const cut = dropLink.apply(proj);
  const hc = hardChecks(proj, cut, E.makeOrder(cut, 'LST'));
  ok(!hc.ok && hc.checks.some(c => !c.ok), 'a candidate that drops a logic link is rejected by a hard check');
  const gated = await runResearch({ project: proj, config: { seed: 12, runningCostPerDay: 1000 }, metric: 'makespan', experiments: 5, experimentEvals: 20, seed: 3, levers: [dropLink] });
  ok(gated.ledger.slice(1).every(e => !e.kept && /rejected by hard check/.test(e.reason)) && gated.proposal.projectEdits.length === 0, 'in the loop a faster-but-broken candidate is discarded, never kept');
}

// ---------------------------------------------------------------- AST-009 / AST-010 / AST-011: question cards, key outputs, feedback
{
  const c = makeQuestionCard({ id: 'q1', question: 'Which schedule should the assurance report cover?', options: [{ id: 'a', label: 'Current update' }, { id: 'b', label: 'Baseline', recommended: true }, { id: 'c', label: 'Both' }] });
  ok(defaultChoice(c) === 'b' && c.answered === null && c.options.length === 3, 'question card: radio options, the recommended one preselected (AST-009)');
  ok(defaultChoice(makeQuestionCard({ question: 'q', options: [{ id: 1, label: 'x' }, { id: 2, label: 'y' }] })) === null, 'no recommended option: nothing preselected');
  assert.throws(() => makeQuestionCard({ question: 'q', options: [{ id: 1, label: 'x' }] })); assert.throws(() => makeQuestionCard({ question: 'q', options: [{ id: 1, label: 'x', recommended: true }, { id: 2, label: 'y', recommended: true }] })); n += 2;
  const sent = answerCard(c, 'c');
  ok(sent.text === 'Both' && sent.card.answered === 'c' && answerCard(sent.card, 'a') === null && answerCard(c, 'zzz') === null, 'Send answers once with the chosen label; an answered card is locked');
  const msgs = [{ role: 'user', t: 1, text: 'x' }, { role: 'agent', t: 2, text: 'a' }, { role: 'agent', t: 3, text: 'b' }];
  const f1 = setFeedback(msgs, 2, 'up'), f2 = setFeedback(f1, 2, 'down'), f3 = setFeedback(f2, 2, 'down');
  ok(f1[1].feedback === 'up' && f2[1].feedback === 'down' && f3[1].feedback === null && f1[2].feedback === undefined && f1[0].feedback === undefined, 'feedback on one agent message; the same vote again clears it (AST-011)');
  ok(setFeedback(msgs, 2, 'meh') === msgs && JSON.parse(JSON.stringify(f2))[1].feedback === 'down', 'unknown vote ignored; the vote is plain JSON, stored with the thread');
  const m = { role: 'agent', t: 9, text: 'Doubled.', proposal: { status: 'pending', matches: ['A7'], rows: [{ name: 'A7 Piling', field: 'duration', before: '9d', after: '18d' }, { name: 'x', field: 'warning', before: '', after: '' }] }, refs: [{ kind: 'screen', label: 'Open assurance', to: ['analysis', 'quality'] }, { kind: 'lesson', label: 'l' }], sources: [{ n: 1, factId: 'f1', cite: 'Spec rev B, line 1' }], skillRun: { title: 'Run report', markdown: '# r' } };
  const ko = keyOutputs(m);
  ok(ko.map(o => o.kind).join() === 'edits,views,sources,documents', 'key outputs: edits, views, project sources, documents (AST-010)');
  ok(ko[0].label === '1 edit (pending)' && ko[0].download.text === 'activity,field,before,after\nA7 Piling,duration,9d,18d' && ko[0].open.tab === 'gantt', 'edits output: Open goes to the Gantt, Download is the edit table as CSV (warning rows left out)');
  ok(ko.every(o => o.open || o.download) && ko[1].open.sub === 'quality' && ko[2].open.feature === 'F87' && ko[3].download.name === 'skill-run.md', 'every output has Open or Download');
  ok(keyOutputs({ role: 'user' }).length === 0 && keyOutputs({ role: 'agent', text: 'short' }).length === 0 && keyOutputs({ role: 'agent', text: 'x'.repeat(500) })[0].download.name === 'agent-answer.md', 'plain short replies list no outputs; a long answer can be downloaded');
}

// ---------------------------------------------------------------- ENG-017: resource-loaded LOE
{
  const p0 = E.buildConstruction();
  const sup = { id: 'SUP', name: 'Site supervisor', cap: 1, rate: 100, color: '#888' };
  const last = p0.activities[p0.activities.length - 1].id, first = p0.activities[1].id;
  const mkLoe = (id) => ({ id, name: 'Supervision ' + id, dur: 0, preds: [{ id: first, type: 'SS', lag: 0 }], req: { SUP: 1 }, kind: 'LOE', cal: p0.defaultCal });
  const p = { ...p0, resources: [...p0.resources, sup], activities: p0.activities.map(a => (a.id === last ? { ...a, preds: [...a.preds, { id: 'L1', type: 'FF', lag: 0 }] } : a)).concat([mkLoe('L1')]) };
  const res = E.airl(p, E.makeOrder(p, 'LST'));
  ok(hasLoadedLOE(p) && !hasLoadedLOE(p0) && !(res.usage.SUP || []).some(v => v > 0), 'the engine books nothing for a loaded LOE (premise)');
  const ld = loeLoading(p, res), cal = p.calendars[p.defaultCal], s = res.S.L1, f = res.F.L1;
  let want = 0; for (let t = s; t < f; t++) if (cal.isWork[t]) want++;
  ok(f > s && ld.loeUnitDays.SUP === want && want > 0, 'LOE demand = working days between its start and finish: ' + want + ' unit-days (ENG-017)');
  ok(ld.overloads.length === 0 && ld.combined.LAB.every((v, i) => v === res.usage.LAB[i]), 'one supervisor on cap 1 is no overload; other resources unchanged');
  const p2 = { ...p, activities: p.activities.map(a => (a.id === last ? { ...a, preds: [...a.preds, { id: 'L2', type: 'FF', lag: 0 }] } : a)).concat([mkLoe('L2')]) };
  const res2 = E.airl(p2, E.makeOrder(p2, 'LST')), ld2 = loeLoading(p2, res2);
  ok(ld2.overloads.length >= 1 && ld2.overloads[0].res === 'SUP' && ld2.overloads[0].peak === 2 && ld2.levelsAround === false, 'two overlapping loaded LOEs overload the supervisor (peak 2 on cap 1); levelling does not move around LOE (stated)');
}

// ---------------------------------------------------------------- the chat hook (agent/kbChat.js): what agentSend uses
{
  const mem = {}; globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const w = W.newWiki(T(1));
  W.ingestDocument(w, { name: 'Spec', revision: 'B', text: 'Concrete grade: C32/40' }, T(1));
  W.ingestDocument(w, { name: 'Minutes', revision: '1', kind: 'minutes', meeting: 'M1', text: '[00:01:00] PM: Concrete grade: C35/45' }, T(2));
  K.seedExampleSkill(w, T(1)); W.saveWiki(w);
  const q = kbReply('What concrete grade do we use?');
  ok(q.role === 'agent' && q.sources.length === 2 && q.card.ask === 'What concrete grade do we use?' && q.card.conflictKey === 'concrete grade' && q.card.answered === null, 'chat: conflicting sources reply with a question card that remembers the question');
  const ans = answerCard(q.card, q.card.options[1].id);
  settleConflict(q.card, q.card.options[1].id);
  const r2 = kbReply(q.card.ask);
  ok(ans.card.answered && r2.card === undefined && /C35\/45/.test(r2.text) && /settled by user/.test(r2.text), 'chat: answering the card records the decision; the same question now answers with it');
  const sk = kbReply('what is the cheapest order to do this work in');
  ok(sk && /Sequence optimiser/.test(sk.text) && !sk.card, 'chat: a matching skill is offered, not run');
  ok(kbReply('How many cranes are on site?') === null, 'chat: nothing in the knowledge base, nothing said');
  delete globalThis.localStorage;
}

console.log('S27 Skill lab, S08 summary');
{
  const L = await import('../src/workspace/logic/boardsSkills.ts');
  const st = L.mapWorkflow('Before every submission: no activity over 20 days, no open ends, float owner stated.');
  assert.equal(st.find(x => x.rule === 'max_dur').value, 20); n++;
  assert.ok(st.some(x => x.rule === 'open_ends') && st.some(x => /float owner/.test(x.text) && x.rule === null)); n++; // a clause it cannot map is asked, not guessed
  assert.deepEqual(L.configOf(st), { max_dur: 20, open_ends: true }); n++;
  const proj = E.buildConstruction(), real = await runSkill({ code: L.CHECK_CODE, project: proj, config: { max_dur: 1 }, budgetMs: 5000 }, {}, { spawn }).promise; // the real worker: a mocked ctx hid a wrong API once
  assert.ok(real.ok && real.result.findings.length === proj.activities.filter(a => a.dur > 1).length, real.error); n++;
  assert.ok(scanSkillCode(L.CHECK_CODE).ok); n++;
  const w = W.newWiki();
  const r = K.createSkill(w, { title: 'Checks', code: L.CHECK_CODE, config: L.configOf(st), trigger: { kind: 'chat' }, sections: L.sectionsOf('When a submission goes out', st) }, { type: 'agent', name: 'Skill lab' }, '2026-11-02');
  assert.ok(r.pending && !K.skills(w).length); n++; // never live before a person approves it
  // UX-003 tally family: the summary cell quotes the canonical clause - every bucket listed, buckets sum to the stated total
  const sumRow = L.summaryOf({ name: 'X', activities: 258, resources: 4, finish: 'D', critical: 1, health: { pass: 2, warn: 1, fail: 0, na: 0, info: 0 }, alerts: 0, risks: 5 });
  assert.ok(/258 activities/.test(sumRow)); n++;
  assert.ok(/\| Schedule checks \| 2 pass, 1 warn, 0 fail across 3 DCMA checks \|/.test(sumRow), 'the S08 row quotes the canonical tally clause'); n++;
  assert.ok(!/\d+ of \d+ checks? pass|Health checks passed/.test(sumRow), 'no evaluated-only "X of Y" ratio left in the summary'); n++;
  const zeroRow = L.summaryOf({ name: 'Y', activities: 3, resources: 1, finish: 'D', critical: 0, health: { pass: 0, warn: 0, fail: 0 }, alerts: 0, risks: 0 });
  assert.ok(/\| Schedule checks \| no DCMA check could be scored on this version \|/.test(zeroRow), 'an unscoreable set is said plainly, never "0 of 0"'); n++;
}

console.log('test-pl-skills: ' + n + ' checks passed');
process.exit(0);
