// T-04-08 mc_what_if: "What if there is weather risk and can be down time around 10% for the overall schedule" is a Monte Carlo question.
// Proves, on the synthetic offshore project (fixture-offshore.mjs) and the Riverside demo: the owner's sentence resolves to mc_what_if (the one gate in
// generativeGate.js), plain "30% monsoon downtime" keeps the deterministic weather_downtime path, the run is on a COPY (live project untouched), P50 <= P80 <= P90,
// P80 is after the baseline finish, a fixed seed gives the same numbers, the reply states seed / iterations / shape, the chip turns on the Gantt criticality
// colouring from the run, honest refusals (empty schedule, unknown scope), EN + ID wording, templates / presets / eval cases. Usage: npm run test:mc-whatif
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { resolveGenerativeIntent } from '../src/agent/agent.ts';
import { GENERATIVE_KINDS, GENERATIVE_FIELDS } from '../src/agent/intents.ts';
import { WANTS_GENERATIVE, WANTS_MC_WHATIF } from '../src/workspace/logic/generativeGate.ts';
import { mcInputs, mcWhatIf } from '../src/workspace/logic/mcWhatIf.ts';
import { PRESETS, fillPreset } from '../src/agent/presets.ts';
import * as T from '../src/agent/templates.ts';
import { BROAD_CASES as BROAD } from '../src/agent/evalset.broad.ts';
import * as W from '../src/workspace/logic/chatWire.ts';
import { buildOffshore } from './fixture-offshore.mjs';
import { loadKit } from './agent-harness.mjs';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const OWNER = 'What if there is weather risk and can be down time around 10% for the overall schedule';
const off = buildOffshore(), demo = E.buildConstruction();
const snap = (p) => JSON.stringify(p.activities.map(a => [a.id, a.dur, a.preds, a.req]));

console.log('contract: intent kind, one gate');
ok(GENERATIVE_KINDS.includes('mc_what_if') && GENERATIVE_FIELDS.mc_what_if.join() === 'pct,shape,scope', 'mc_what_if is declared in intents.js (kinds + fields)');
ok(Array.isArray(GENERATIVE_FIELDS.mc_what_if) && GENERATIVE_FIELDS.mc_what_if.join() === 'pct,shape,scope' && /GENERATIVE_FIELDS/.test(src('agent/intents.ts')), 'mc_what_if fields are exported from intents.ts');
ok(WANTS_GENERATIVE.test(OWNER) && WANTS_MC_WHATIF.test(OWNER), 'the owner sentence passes the one gate (generativeGate.js)');
ok(!/WANTS_MC|mc_what_if|monte/i.test((src('state/agentChat.ts') + src('state/agentChatTurns.ts')).replace(/\/\/[^\n]*|T-04-08[^\n]*/g, '').replace(/chatWire[^\n]*mcCrit[^\n]*/g, '')) || /generativeGate/.test((src('state/agentChat.ts') + src('state/agentChatTurns.ts'))), 'agentChat.js carries no second regex of its own');
ok(!/new RegExp|WANTS_MC_WHATIF\s*=/.test((src('state/agentChat.ts') + src('state/agentChatTurns.ts'))), 'agentChat.js defines no gate pattern');

console.log('parser: the owner sentence, EN + ID, and what must NOT change');
for (const [q, p, label] of [[OWNER, off, 'offshore'], [OWNER, demo, 'demo']]) {
  const g = resolveGenerativeIntent(p, q);
  ok(g && g.kind === 'mc_what_if' && g.pct === 10 && g.shape === 'tri' && g.scope === 'overall', 'owner sentence -> mc_what_if pct 10 tri overall (' + label + ')');
}
const pick = (q, p = off) => { const g = resolveGenerativeIntent(p, q); return g && { kind: g.kind, pct: g.pct, scope: g.scope, shape: g.shape }; };
const J = JSON.stringify;
ok(J(pick('What if there is weather risk with about 12.5% downtime on the overall schedule, give P50/P80/P90')) === J({ kind: 'mc_what_if', pct: 12.5, scope: 'overall', shape: 'tri' }), 'preset wording -> 12.5 %, overall');
ok(J(pick('P80 finish if weather downtime of 15% is uncertain')) === J({ kind: 'mc_what_if', pct: 15, scope: 'overall', shape: 'tri' }), 'uncertain + P80 cue');
ok(J(pick('What is the probability of finishing on time with 10% weather delay?')) === J({ kind: 'mc_what_if', pct: 10, scope: 'overall', shape: 'tri' }), 'probability cue');
ok(J(pick('Run a Monte Carlo with 20% weather downtime on the PLTF platform')) === J({ kind: 'mc_what_if', pct: 20, scope: 'PLTF', shape: 'tri' }), 'named WBS scope');
ok(pick('weather risk 10% downtime on the HLV').scope === 'res:HLV', 'named resource scope -> res:HLV');
ok(pick('what if weather risk of 10% downtime with PERT').shape === 'pert' && pick('weather risk 10% uniform downtime').shape === 'uni', 'shape words pert / uniform');
ok(J(pick('bagaimana jika ada risiko cuaca sekitar 10% untuk seluruh jadwal')) === J({ kind: 'mc_what_if', pct: 10, scope: 'overall', shape: 'tri' }), 'ID: risiko cuaca sekitar 10% untuk seluruh jadwal');
ok(J(pick('bagaimana jika downtime cuaca bisa sekitar 10% di seluruh jadwal, beri P50/P80/P90')) === J({ kind: 'mc_what_if', pct: 10, scope: 'overall', shape: 'tri' }), 'ID: downtime cuaca bisa sekitar 10%');
ok(pick('weather risk 10% downtime on the unicorn fleet') === null || resolveGenerativeIntent(off, 'weather risk 10% downtime on the unicorn fleet').kind === 'clarify', 'an unknown scope is a question, never a guess');
// no regression: no risk cue keeps the deterministic what-if
ok(pick('What if monsoon downtime is 30%?', demo).kind === 'weather_downtime', 'plain "monsoon downtime is 30%" stays weather_downtime');
ok(pick('assume 30% monsoon downtime for the HLV').kind === 'weather_downtime', 'plain "30% monsoon downtime for the HLV" stays weather_downtime');
ok(pick('30% weather downtime on the piling rig', demo).kind === 'weather_downtime', 'plain "30% weather downtime on the piling rig" stays weather_downtime');
ok(!WANTS_MC_WHATIF.test('Add 20% to the duration of all #Piling activities') && !WANTS_MC_WHATIF.test('Delay #A5 by 10%'), 'edits with a percentage are not Monte Carlo');
ok(!WANTS_MC_WHATIF.test('weather risk register'), 'a risk cue without a percentage is not a what-if');

console.log('inputs: triangular O = D, ML = D(1+p), P = D(1+2p) of the affected live durations');
{
  const r = mcInputs(off, { pct: 10, shape: 'tri', scope: 'overall' }), a = off.activities.find(x => x.id === 'PLTB-JKT'), i = r.inputs['PLTB-JKT'];
  ok(r.ok && i.o === a.dur && Math.abs(i.ml - a.dur * 1.1) < 0.051 && Math.abs(i.p - a.dur * 1.2) < 0.051 && i.dist === 'tri', 'PLTB-JKT: O ' + i.o + ' ML ' + i.ml + ' P ' + i.p);
  ok(!('M0' in r.inputs) && !('M9' in r.inputs), 'milestones (duration 0) carry no range');
  const s = mcInputs(off, { pct: 10, shape: 'tri', scope: 'PLTF' });
  ok(s.ok && s.ids.length === 5 && s.ids.every(id => id.startsWith('PLTF')), 'scope PLTF = its 5 activities only (' + s.ids.length + ')');
  ok(mcInputs({ ...off, activities: [] }, { pct: 10, scope: 'overall' }).why === 'empty', 'no activities -> why empty');
}

console.log('the run: copy, order of percentiles, determinism');
{
  const before = snap(off), res = mcWhatIf(off, { kind: 'mc_what_if', pct: 10, shape: 'tri', scope: 'overall' }, { startDate: '2024-07-15' });
  ok(res.ok && res.facts.p50.t <= res.facts.p80.t && res.facts.p80.t <= res.facts.p90.t, 'P50 <= P80 <= P90 (' + [res.facts.p50.t, res.facts.p80.t, res.facts.p90.t] + ')');
  ok(res.facts.p80.t > res.facts.baseline.t && res.facts.p80.dDays > 0, 'P80 is after the baseline finish (+' + res.facts.p80.dDays + ' d)');
  ok(snap(off) === before, 'the live project is unchanged by the run');
  const again = mcWhatIf(off, { kind: 'mc_what_if', pct: 10, shape: 'tri', scope: 'overall' }, { startDate: '2024-07-15' });
  ok(again.facts.fingerprint === res.facts.fingerprint && again.facts.p80.t === res.facts.p80.t, 'fixed seed: identical run fingerprint ' + res.facts.fingerprint);
  const other = mcWhatIf(off, { kind: 'mc_what_if', pct: 10, shape: 'tri', scope: 'overall' }, { startDate: '2024-07-15', seed: 7 });
  ok(other.facts.fingerprint !== res.facts.fingerprint, 'another seed gives another run');
  const big = mcWhatIf(off, { kind: 'mc_what_if', pct: 30, shape: 'tri', scope: 'overall' }, { startDate: '2024-07-15' });
  ok(big.facts.p80.dDays > res.facts.p80.dDays, 'more uncertainty, later P80 (' + big.facts.p80.dDays + ' > ' + res.facts.p80.dDays + ' d)');
  const dm = mcWhatIf(demo, { kind: 'mc_what_if', pct: 10, shape: 'tri', scope: 'overall' }, { startDate: '2024-07-15' });
  ok(dm.ok && dm.facts.p50.t <= dm.facts.p80.t && dm.facts.p80.t <= dm.facts.p90.t && dm.facts.p80.t > dm.facts.baseline.t, 'Riverside demo: P50 <= P80 <= P90 and P80 after baseline (+' + dm.facts.p80.dDays + ' d)');
}

console.log('chat: agentSend on the headless app (the exact reply)');
{
  const K = await loadKit();
  for (const [name, proj] of [['offshore', buildOffshore()], ['demo', E.buildConstruction()]]) {
    const app = K.makeApp(proj), before = snap(app.project), scen = (app.scenarios || []).length;
    await app.agentSend(OWNER);
    const m = app.state.agent.msgs.at(-1);
    if (name === 'offshore') console.log('\n' + m.text + '\n');
    ok(m.role === 'agent' && m.mcWhatIf && /P50/.test(m.text) && /P80/.test(m.text) && /P90/.test(m.text), name + ': the reply has a P50 / P80 / P90 table');
    ok(/Solvarium risk/.test(m.text) && /SolvaRisk/.test(m.text) && /Monte Carlo/.test(m.text), name + ': labelled with the solver');
    ok(/seed 42/.test(m.text) && /2,000 iterations/.test(m.text) && /triangular/.test(m.text) && /Baseline/.test(m.text) && /\+\d+ d/.test(m.text), name + ': seed, iterations, shape, baseline and days delta stated');
    ok(!m.proposal && snap(app.project) === before && (app.scenarios || []).length === scen, name + ': proposal-only reply, no proposal, no scenario, live project unchanged');
    ok(app.state.agent.msgs.filter(x => x.role === 'agent').length === 1, name + ': one agent message (the deterministic what-if did not also answer)');
    ok(m.refs.some(r => r.kind === 'mcCrit') && m.mcWhatIf.p80 > '' && m.mcWhatIf.baseline, name + ': a Show criticality chip');
    // the chip
    if (name === 'offshore') {
      ok(!(app.state.an.risk || {}).ganttColor, 'no criticality colouring before the chip');
      const id = m.mcWhatIf.id; app.toastUndo = () => {};
      const wire = W;
      ok(wire.showMcCriticality(app, id) === true, 'Show criticality ran');
      const rk = app.state.an.risk;
      ok(rk.ganttColor === 'crit' && rk.result && rk.result.ok && rk.result.crit && Object.keys(rk.result.crit).length > 0 && rk.result.stamp.seed === 42, 'the Gantt Risk criticality (MC) state is on, with this run (an.risk.result + ganttColor)');
      ok(snap(app.project) === before, 'the live schedule is still unchanged after Show criticality');
      app.project = { ...app.project, activities: app.project.activities.map(a => ({ ...a })) };
      ok(wire.showMcCriticality(app, id) === false, 'a run of a schedule that has since been replaced is refused');
    }
  }
  // no regression through the chat: plain downtime = the deterministic scenario with a one-date table
  const app = K.makeApp(buildOffshore());
  await app.agentSend('What if monsoon downtime is 30%?');
  const m = app.state.agent.msgs.at(-1);
  ok(!m.mcWhatIf && (app.scenarios || []).length === 1 && /downtime/.test(m.text), 'plain monsoon downtime still lands the deterministic scenario');
  // ID
  const ai = K.makeApp(buildOffshore());
  await ai.agentSend('bagaimana jika ada risiko cuaca sekitar 10% untuk seluruh jadwal');
  const mi = ai.state.agent.msgs.at(-1);
  ok(mi.mcWhatIf && /P80/.test(mi.text), 'ID sentence answers with the Monte Carlo table');
  // honest failure: no live activity with a duration
  const empty = K.makeApp(buildOffshore()); empty.project = { ...empty.project, activities: empty.project.activities.map(a => ({ ...a, dur: 0 })) };
  await empty.agentSend(OWNER);
  const me = empty.state.agent.msgs.at(-1);
  ok(me.warn && !me.mcWhatIf && /nothing to run|nothing to simulate/i.test(me.text) && !empty.scenarios, 'a schedule with no durations: an honest refusal, nothing changed');
  // a logic loop: the run cannot start; say so
  const loop = buildOffshore(), mkLoop = (q) => { q.activities.find(a => a.id === 'PLTB-JKT').preds.push({ id: 'PLTB-TOP', type: 'FS', lag: 0 }); return q; };
  const al = K.makeApp(buildOffshore()); al.project = mkLoop(loop);
  await al.agentSend(OWNER);
  const ml = al.state.agent.msgs.at(-1);
  ok(ml.warn && !ml.mcWhatIf && /did not run/i.test(ml.text), 'a logic loop: "the Monte Carlo did not run", nothing changed');
}

console.log('big schedules stay off the page (NFR-003): the worker path is chatWire -> mcPool.startSimulation, covered in test:pl6-worker');
{
  const cw = src('workspace/logic/chatWire.ts'), mc = src('workspace/logic/mcWhatIf.ts');
  ok(/mcWhatIfAsync/.test(cw) && /startSimulation/.test(mc), 'the chat path uses the pool (startSimulation), not simulate()');
  ok(/MC_ITERATIONS_BIG/.test(mc), 'fewer iterations from 2,000 activities');
}

console.log('presets, templates, eval cases');
{
  const pr = PRESETS.find(x => x.id === 'weather-risk-mc');
  ok(pr && pr.label === 'Weather risk (Monte Carlo)' && /\{pct\}%/.test(pr.text) && /P50\/P80\/P90/.test(pr.text), 'preset Weather risk (Monte Carlo)');
  const filled = fillPreset(pr, demo).text;
  ok(resolveGenerativeIntent(demo, filled) && resolveGenerativeIntent(demo, filled).kind === 'mc_what_if' && resolveGenerativeIntent(demo, filled).pct === 10, 'the filled preset resolves to mc_what_if 10 % (' + filled + ')');
  const t = T.QUERY_TEMPLATES.find(x => x.id === 'weather-risk-mc');
  ok(t && t.category === 'what_if' && t.mapsTo === 'mc_what_if' && t.cues.length && t.examples.length, 'template weather-risk-mc: what_if, cues, examples, mapsTo mc_what_if');
  ok(t && t.examples.every(e => resolveGenerativeIntent(demo, e) && resolveGenerativeIntent(demo, e).kind === 'mc_what_if'), 'every template example resolves to mc_what_if');
  const cases = BROAD.filter(c => c.kind === 'mc_what_if');
  ok(cases.length >= 6 && cases.some(c => c.q === OWNER) && cases.some(c => /cuaca|risiko/i.test(c.q)), 'broad eval set: >= 6 mc_what_if cases incl. the owner sentence and ID wording (' + cases.length + ')');
  ok(cases.every(c => { const g = resolveGenerativeIntent(demo, c.q); return g && g.kind === 'mc_what_if' && GENERATIVE_FIELDS.mc_what_if.every(f => g[f] === c.intent[f]); }), 'every mc_what_if eval case resolves to exactly its intent on the demo');
}

console.log(`\n${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
