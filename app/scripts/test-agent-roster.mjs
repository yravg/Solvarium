// Agent roster: registry shape, sanitised knowledge packs, @ picker helpers, pill round-trip,
// '#' picker unchanged, routing (stub model + no-model fallback + Hermes-only card).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROSTER, LEAD, rosterById, packInfo, workerFor, tierRange } from '../src/agent/roster.js';
import { classifyQuery, QUERY_TEMPLATES } from '../src/agent/templates.js';
import { buildProcessingSteps } from '../src/agent/steps.js';
import { TOOL_TIER } from '../src/agent/tiers.js';
import * as M from '../src/agent/mentions.js';
import * as R from '../src/agent/rosterChat.js';
import { findViolations } from '../src/agent/knowledge/sanitize.js';
import { PACKS } from '../src/agent/knowledge/packs.js';
import { PACK_INFO } from '../src/agent/knowledge/info.js';
import { buildAll, MAX_CHARS } from './build-agent-knowledge.mjs';

let fail = 0, pass = 0;
const ok = (c, m, got) => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m + (!c && got !== undefined ? '  -> ' + got : '')); };
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, '..', f), 'utf8');

// ---- registry shape
const ids = ROSTER.map(a => a.id);
ok(new Set(ids).size === ids.length, 'roster ids unique');
for (const a of ROSTER) {
  const miss = ['id', 'name', 'domain'].filter(k => !a[k]);
  if (!a.role || !a.role.en || !a.role.id) miss.push('role');
  if (!a.memory || !a.memory.en || !a.memory.id) miss.push('memory');
  if (!Array.isArray(a.examples) || !a.examples.length) miss.push('examples');
  if (!Array.isArray(a.helps) || !a.helps.length) miss.push('helps');
  ok(!miss.length && /^[a-z0-9-]+$/.test(a.id) && ['app', 'hermes', 'team'].includes(a.kind), 'entry ' + a.id + ' complete', miss.join());
}
for (const id of ['plan-schedule-bot', 'spider-project-bot', 'deltek-acumen-bot', 'timecostcurve', 'zedd', 'worker-1', 'worker-5', 'grabber-bot', '2nd-brain', 'suhu-pmt']) ok(!!rosterById(id), 'roster has ' + id);
const rosterText = JSON.stringify(ROSTER);
ok(findViolations(rosterText).length === 0, 'roster.js: no token, email, path or username', JSON.stringify(findViolations(rosterText)));
ok(!/Enrico|Marlon|AppData|C:\\|@[a-z0-9-]+\.[a-z]{2,}/i.test(read('src/agent/roster.js')), 'roster.js source has no username, absolute path or email');

// ---- the answering assistant is Skedy in every language; keys, test ids and internals stay
for (const f of ['src/i18n/en.json', 'src/i18n/id.json']) {
  const data = JSON.parse(read(f));
  for (const k of ['agentdrawer.schedule_agent', 'agenttab.schedule_agent']) ok(data[k] === 'Skedy', f + ' ' + k + ' is Skedy');
  ok(Object.entries(data).some(([k, v]) => k.endsWith('ask_or_instruct_use_for_activities_wbs') && String(v).includes('Skedy')), f + ' composer placeholder names Skedy');
}
ok(read('src/i18n/ws/dock.json').includes('Hello, I am Skedy'), 'the dock greeting names Skedy');
ok(/You are Skedy/.test(read('src/agent/models.js')), 'the model is told it is Skedy');

// ---- the team of S24: Skedy leads, specialists work. One roster; each specialist names real tools of the tier table.
const team = ROSTER.filter(a => a.kind === 'team');
ok(team.length === 13, 'thirteen specialists', team.length);
ok(LEAD.name === 'Skedy' && !rosterById('skedy'), 'Skedy leads and is not a handle: a plain message already goes to Skedy');
for (const a of team) {
  ok(a.tools && a.tools.length && a.tools.every(t => TOOL_TIER[t] || TOOL_TIER[t.split(':')[0]]), a.id + ' names real tools', (a.tools || []).join());
  ok(/^T\d(–T\d)?$/.test(tierRange(a)), a.id + ' tier comes from the tier table', tierRange(a));
  if (a.ownScreen) continue;
  for (const ex of a.examples) {
    const c = classifyQuery(ex, {});
    const w = workerFor(ex, QUERY_TEMPLATES.find(t => t.id === c.templateId));
    ok(w === a.id, a.id + ' example routes back to it: ' + ex, w + ' / ' + c.templateId);
  }
}
ok(tierRange(rosterById('schedule-analyst')) === 'T0–T1', 'crash advice proposes, so the Schedule analyst reaches T1', tierRange(rosterById('schedule-analyst')));
ok(R.routeMention('Show critical path') === null, 'one voice: with no @ nothing routes away from Skedy');
ok(R.routeMention('@risk-analyst what drives the finish?').agent.id === 'risk-analyst', 'an @ reaches the specialist');

// a finished reply names who worked on it; the busy log and a reply of a called agent do not
const done = buildProcessingSteps('Show critical path', { templateId: 'show-critical-path', elapsedMs: 700 });
ok(done[done.length - 1].team === 'schedule-analyst', 'the last step names the worker', JSON.stringify(done[done.length - 1]));
ok(!buildProcessingSteps('Show critical path', {}).some(s => s.team), 'the busy log names nobody yet');
ok(buildProcessingSteps('x', { templateId: 'double-duration', hasProposal: true, elapsedMs: 700 }).some(s => s.merge) && !done.some(s => s.merge), 'the team rule shows on a reply with a proposal only');
ok(!buildProcessingSteps('x', { templateId: 'understanding-request', elapsedMs: 700 }).some(s => s.team), 'help names nobody');
ok(!buildProcessingSteps('@risk-analyst x', { templateId: 'show-critical-path', mode: 'agent:risk-analyst:llm', elapsedMs: 700 }).some(s => s.team), 'a called agent already carries its own label');

// the Editor goes through the rule engine; other specialists never claim a Hermes bot or a run that did not happen
{
  const ed = await R.answerAsAgent(R.routeMention('@editor add 20% to all #Piling activities'), { chat: null, pack: '', summaryText: '', history: [] });
  ok(ed.propose === 'add 20% to all #Piling activities' && ed.mode === 'agent:editor:rules', 'Editor hands the wording to the rule engine, the model is not asked', JSON.stringify(ed));
  const ra = await R.answerAsAgent(R.routeMention('@risk-analyst what drives the finish?'), { chat: null, pack: '', summaryText: '', history: [] });
  ok(ra.label === 'Risk analyst' && ra.propose === null && !/Hermes/.test(ra.text) && /Identify risks/.test(ra.text), 'no model: an honest card with a real request to give Skedy', ra.text);
  let sys = '';
  const li = await R.answerAsAgent(R.routeMention('@risk-analyst what drives the finish?'), { chat: async (system) => { sys = system; return 'Weather.\nPROPOSE: add 20% to all #Piling activities'; }, pack: '', summaryText: 'P', history: [] });
  ok(li.mode === 'agent:risk-analyst:llm' && li.propose === 'add 20% to all #Piling activities' && !/Hermes/.test(li.text) && /Risk analyst/.test(sys) && /Identify risks|register/.test(sys), 'a model answers in role, its PROPOSE line goes to the rule engine', li.text);
  const al = await R.answerAsAgent(R.routeMention('@alert-watcher anything new?'), { chat: null, pack: '', summaryText: '', history: [] });
  ok(/does not run from chat/.test(al.text), 'a specialist with its own screen says so', al.text);
}

// ---- knowledge packs
const inApp = ROSTER.filter(a => a.kind === 'app');
ok(inApp.length === 4, 'four in-app agents', inApp.length);
for (const a of inApp) {
  const t = PACKS[a.id] || '';
  ok(t.length > 1500 && t.length <= MAX_CHARS, a.id + ' pack size ' + t.length + ' (<= ' + MAX_CHARS + ')');
  ok(findViolations(t).length === 0, a.id + ' pack sanitiser clean', JSON.stringify(findViolations(t)));
  const i = PACK_INFO[a.id];
  ok(i && i.sources.length >= 3 && i.sections.length >= 5 && /^\d{4}-\d{2}-\d{2}$/.test(i.refreshed) && /^v\d/.test(i.version), a.id + ' pack info: sources, sections, date, version', JSON.stringify(i && { s: i.sources.length, c: i.sections.length, d: i.refreshed }));
  ok(t === fs.readFileSync(path.join(here, '..', 'src/agent/knowledge', a.id + '.md'), 'utf8').replace(/\r\n/g, '\n').trim() + '\n', a.id + ' packs.js matches the .md (rebuild with build-agent-knowledge.mjs)');
}
ok(/mc_what_if/.test(PACKS['plan-schedule-bot']) && /SolvaRisk/.test(PACKS['plan-schedule-bot']) && /SolvaGen/.test(PACKS['plan-schedule-bot']), 'plan-schedule-bot owns SolvaGen and the Risk/MC what-if (mc_what_if)');
ok(/SolvaSpider/.test(PACKS['spider-project-bot']) && /SolvaHealth/.test(PACKS['deltek-acumen-bot']) && /SolvaCost/.test(PACKS['timecostcurve']), 'Solvarium brand names in the other packs');
for (const f of fs.readdirSync(path.join(here, '..', 'src/agent/knowledge')).filter(f => f.endsWith('.md'))) ok(!/SchedMate/.test(fs.readFileSync(path.join(here, '..', 'src/agent/knowledge', f), 'utf8')), f + ' uses Solvarium, not SchedMate');
const built = buildAll(false);
ok(built.problems.length === 0, 'build-agent-knowledge: sanitiser + size clean', built.problems.join('; '));
// the sanitiser really catches things
const dirty = ['mail me at someone@example.com', 'key sk-abcdefghijklmnop1234567890', 'ghp_abcdefghijklmnopqrstuvwx1234', 'C:\\Users\\Someone\\file.txt', 'password = hunter2hunter2', 'Enrico', '\\\\server\\share\\x', 'Bearer abcdefghijklmnop12345678'];
ok(dirty.every(s => findViolations(s).length > 0), 'sanitiser flags email / token / path / username / UNC / bearer', dirty.filter(s => !findViolations(s).length).join('|'));
ok(findViolations('SolvaGen what-if with 30 % downtime on HLV, P80 finish 2026-10-05').length === 0, 'sanitiser leaves normal pack prose alone');

// ---- @ picker helpers
ok(M.atQuery('Ask @pla') === 'pla' && M.atQuery('@') === '' && M.atQuery('(@sp') === 'sp', '@ opens: after space, at start, after (');
ok(M.atQuery('mail me@host.com') === null && M.atQuery('a@b') === null, '@ in an e-mail or mid-word never opens the picker');
ok(M.atQuery('Ask @plan ') === null, '@ picker closed after a space');
ok(M.atCandidates('').length === ROSTER.length, 'empty @ lists the whole roster');
ok(M.atCandidates('spid').map(a => a.id).join() === 'spider-project-bot', 'filter by typing: spid');
ok(M.atCandidates('worker').length === 5 && M.atCandidates('acumen')[0].id === 'deltek-acumen-bot', 'filter by id and name');
ok(M.applyAtPick('Hi @pla', 'plan-schedule-bot') === 'Hi @plan-schedule-bot ', 'applyAtPick replaces the fragment');
// pill parse round-trip
const msg = 'Ask @plan-schedule-bot, what if the HLV slips? cc @worker-2 and a@b.com @nobody';
const segs = M.splitAtMentions(msg);
ok(segs.filter(s => s.type === 'agent').map(s => s.value).join() === 'plan-schedule-bot,worker-2', 'pills: known handles only, e-mail and unknown handle stay text', JSON.stringify(segs));
ok(segs.map(s => s.type === 'agent' ? M.atText(s.value) : s.value).join('') === msg, 'pill parse round-trip keeps the text byte-for-byte');
ok(M.splitAtMentions('Ask @plan-schedule-bot').every(s => s.type === 'text'), 'a trailing handle still being typed stays text');
ok(M.agentMentions('x @spider-project-bot y @spider-project-bot') .join() === 'spider-project-bot', 'agentMentions dedupes');
ok(M.stripAgentMentions('@plan-schedule-bot double the duration of #A12') === 'double the duration of #A12', 'strip: pill removed, #mention kept', M.stripAgentMentions('@plan-schedule-bot double the duration of #A12'));
ok(M.stripAgentMentions('mail a@b.com and @nobody') === 'mail a@b.com and @nobody', 'strip leaves e-mail and unknown @ alone');
// '#' unchanged
ok(M.trailingQuery('Delay #Pil') === 'Pil' && M.trailingQuery('Delay #Piling ') === null && M.trailingQuery('Delay #') === '' && M.trailingQuery('Delay @pl') === null, "'#' picker: trailingQuery unchanged and ignores @");
ok(M.applyPick('Delay #Pil', '#"Piling works"') === 'Delay #"Piling works" ' && M.pillText('Bulk excavation') === '#"Bulk excavation"', "'#' picker: applyPick / pillText unchanged");
ok(M.parseSegments('Delay #"Bulk excavation" by 2 days @plan-schedule-bot').filter(s => s.type === 'mention').map(s => s.value).join() === 'Bulk excavation', "'#' parseSegments ignores @ handles");
const mi = read('src/views/MentionInput.jsx');
ok(mi.includes('export function HashPicker') && mi.includes('trailingQuery(value)') && mi.includes('atQuery'), 'MentionInput keeps the # picker and adds the @ picker');

// ---- routing
const rt = R.routeMention('@plan-schedule-bot what if the HLV has 30% downtime?');
ok(rt && rt.agent.id === 'plan-schedule-bot' && rt.question === 'what if the HLV has 30% downtime?', 'routeMention: agent + question without the pill', JSON.stringify(rt && rt.question));
ok(R.routeMention('double #A12') === null, 'no @ handle: not routed');
const sys = R.buildAgentSystem(rosterById('plan-schedule-bot'), PACKS['plan-schedule-bot'], 'Project: Demo - 3 activities');
ok(sys.includes('## SolvaGen') || sys.includes('SolvaGen: generative what-ifs'), 'system prompt contains the pack');
ok(sys.includes('Project: Demo') && sys.includes('Plan & Schedule Bot') && /never edit the schedule/i.test(sys), 'system prompt: persona, project summary, no direct edits');
let seen = null;
const stub = async (system, messages) => { seen = { system, messages }; return 'Model it as a weather calendar on the HLV. Use SolvaRisk for P80.\nPROPOSE: Add 30% to the duration of #A12'; };
const a1 = await R.answerAsAgent(R.routeMention('@plan-schedule-bot how to model monsoon downtime?'), { chat: stub, pack: PACKS['plan-schedule-bot'], summaryText: 'Project: Demo', history: [], lang: 'en' });
ok(seen && seen.system.includes(PACKS['plan-schedule-bot'].slice(0, 200)) && seen.messages[seen.messages.length - 1].content === 'how to model monsoon downtime?', 'stub model got the pack in the system prompt and the question without the pill');
ok(a1.label === 'Plan & Schedule Bot · memory: knowledge pack v1 · 2026-10-05' && a1.mode === 'agent:plan-schedule-bot:llm', 'reply labelled with agent name and memory: knowledge pack version', a1.label);
ok(a1.propose === 'Add 30% to the duration of #A12' && !/PROPOSE/.test(a1.text), 'PROPOSE line split out for rule-engine validation, not shown raw');
ok(/live Hermes bot/.test(a1.text) && /plan-schedule-bot/.test(a1.text), 'footnote: ask the live Hermes bot (hand-off line)');
const a2 = await R.answerAsAgent(R.routeMention('@plan-schedule-bot what is the tri-constraint model for what-ifs?'), { chat: null, pack: PACKS['plan-schedule-bot'], summaryText: '' });
ok(a2.mode === 'agent:plan-schedule-bot:pack' && /no model is connected/.test(a2.text) && a2.hit.includes('SolvaGen: generative what-ifs') && /Tri-constraint model/.test(a2.text), 'no model: quotes the matching pack section and says so', JSON.stringify(a2.hit));
const a3 = await R.answerAsAgent(R.routeMention('@spider-project-bot why does RSC_advance-6 not match?'), { chat: null, pack: PACKS['spider-project-bot'] });
ok(a3.hit.includes('Parity rules (SolvaSpider)') && /Optimization Plus/.test(a3.text), 'spider pack fallback finds the parity section', JSON.stringify(a3.hit));
const a4 = await R.answerAsAgent(R.routeMention('@timecostcurve zzzz qqqq'), { chat: null, pack: PACKS.timecostcurve });
ok(a4.hit.length === 0 && /Nothing in the pack matches/.test(a4.text), 'no keyword match: says so and lists sections');
const a5 = await R.answerAsAgent(R.routeMention('@deltek-acumen-bot what is P80?'), { chat: async () => { throw new Error('boom'); }, pack: PACKS['deltek-acumen-bot'] });
ok(a5.mode.endsWith(':pack') && /no model is connected/.test(a5.text), 'model failure falls back to the pack');
const a6 = await R.answerAsAgent(R.routeMention('@worker-1 run the tests'), { chat: stub, pack: '' });
ok(a6.mode === 'agent:worker-1:card' && /does not run it/.test(a6.text) && /run the tests/.test(a6.text) && !/\bPROPOSE\b/.test(a6.text) && a6.propose === null, 'Hermes-only agent: honest card + hand-off, never pretends it answered');
ok(R.splitProposeLine('plain answer').propose === null, 'splitProposeLine: no proposal');

// ---- wiring (source level; browser smoke is separate)
const ac = (read('src/state/agentChat.js') + read('src/state/agentChatTurns.js'));
ok(ac.includes("from '../agent/rosterChat.js'") || ac.includes("import('../agent/rosterChat.js')"), 'agentChat routes @ messages through rosterChat');
ok(/stripAgentMentions|routeMention/.test(ac), 'agentChat strips the pills before rule parsing');
const ms = read('src/views/settings/aiPages.jsx');
ok(ms.includes('testid="models-agents"') && ms.includes('Last refreshed') === false && ms.includes('onMention'), 'Settings › Agents (was the Models tab): Agents card with a Mention in chat button');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
