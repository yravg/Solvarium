// Agent roster: clean-room 10 in-app specialists, 0 personal Hermes bots, sanitised knowledge packs,
// @ picker helpers, pill round-trip, '#' picker unchanged, and routing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROSTER, LEAD, FORBIDDEN_PERSONAL_BOT_IDS, rosterById, packInfo, workerFor, tierRange } from '../src/agent/roster.js';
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

// ---- registry shape & personal-bot purge regression guard
const ids = ROSTER.map(a => a.id);
ok(new Set(ids).size === ids.length, 'roster ids unique');
ok(ROSTER.length === 10, 'exactly 10 curated in-app specialists', ROSTER.length);
for (const a of ROSTER) {
  const miss = ['id', 'name', 'domain'].filter(k => !a[k]);
  if (!a.role || !a.role.en || !a.role.id) miss.push('role');
  if (!a.memory || !a.memory.en || !a.memory.id) miss.push('memory');
  if (!Array.isArray(a.examples) || !a.examples.length) miss.push('examples');
  if (!Array.isArray(a.helps) || !a.helps.length) miss.push('helps');
  ok(!miss.length && /^[a-z0-9-]+$/.test(a.id) && ['app', 'team'].includes(a.kind), 'entry ' + a.id + ' complete and never hermes-only', miss.join());
  ok(a.inApp === true && a.runnable === true && !a.ownScreen, 'entry ' + a.id + ' is in-app runnable');
}

const EXPECTED_IDS = [
  'schedule-analyst', 'editor', 'optimiser', 'risk-analyst', 'assurance-agent',
  'claims-analyst', 'cost-evm-analyst', 'report-writer', 'spider-project-bot', 'deltek-acumen-bot',
];
for (const id of EXPECTED_IDS) ok(!!rosterById(id), 'roster has ' + id);

const BANNED_BOTS = ['zedd', 'worker-1', 'worker-2', 'worker-3', 'worker-4', 'worker-5', 'grabber-bot', '2nd-brain', 'suhu-pmt'];
for (const banned of BANNED_BOTS) {
  ok(!rosterById(banned), 'personal bot purged from ROSTER: ' + banned);
  ok(FORBIDDEN_PERSONAL_BOT_IDS.includes(banned), 'FORBIDDEN_PERSONAL_BOT_IDS tracks: ' + banned);
}
ok(ROSTER.every(a => a.kind !== 'hermes'), 'zero hermes-only dead rows in ROSTER');
const rosterText = JSON.stringify(ROSTER);
ok(findViolations(rosterText).length === 0, 'roster.js: no token, email, path or username', JSON.stringify(findViolations(rosterText)));
ok(!/Enrico|Marlon|AppData|C:\\|@[a-z0-9-]+\.[a-z]{2,}/i.test(read('src/agent/roster.js')), 'roster.js source has no username, absolute path or email');
ok(!/HermesSharedMemory|Zedd Hermes|Grabber Bot|2nd Brain|Suhu PMT/i.test(read('src/agent/roster.js')), 'roster.js source has no personal Hermes profile names or paths');

// ---- the answering assistant is Skedy in every language; keys, test ids and internals stay
for (const f of ['src/i18n/en.json', 'src/i18n/id.json']) {
  const data = JSON.parse(read(f));
  for (const k of ['agentdrawer.schedule_agent', 'agenttab.schedule_agent']) ok(data[k] === 'Skedy', f + ' ' + k + ' is Skedy');
  ok(Object.entries(data).some(([k, v]) => k.endsWith('ask_or_instruct_use_for_activities_wbs') && String(v).includes('Skedy')), f + ' composer placeholder names Skedy');
}
ok(read('src/i18n/ws/dock.json').includes('Hello, I am Skedy'), 'the dock greeting names Skedy');
ok(/You are Skedy/.test(read('src/agent/models.js')), 'the model is told it is Skedy');

// ---- the team of Skedy: 8 team specialists + 2 knowledge-pack specialists, all runnable in-app
const team = ROSTER.filter(a => a.kind === 'team');
ok(team.length === 8, 'eight team specialists', team.length);
ok(LEAD.name === 'Skedy' && !rosterById('skedy'), 'Skedy leads and is not a handle: a plain message already goes to Skedy');
for (const a of team) {
  ok(a.tools && a.tools.length && a.tools.every(t => TOOL_TIER[t] || TOOL_TIER[t.split(':')[0]]), a.id + ' names real tools', (a.tools || []).join());
  ok(/^T\d(–T\d)?$/.test(tierRange(a)), a.id + ' tier comes from the tier table', tierRange(a));
  for (const ex of a.examples) {
    const c = classifyQuery(ex, {});
    const w = workerFor(ex, QUERY_TEMPLATES.find(t => t.id === c.templateId));
    ok(w === a.id, a.id + ' example routes back to it: ' + ex, w + ' / ' + c.templateId);
  }
}
ok(tierRange(rosterById('schedule-analyst')) === 'T0–T1', 'crash advice proposes, so the Schedule Analyst reaches T1', tierRange(rosterById('schedule-analyst')));
ok(R.routeMention('Show critical path') === null, 'one voice: with no @ nothing routes away from Skedy');
ok(R.routeMention('@risk-analyst what drives the finish?').agent.id === 'risk-analyst', 'an @ reaches the specialist');
ok(R.routeMention('@zedd ship the card') === null, 'purged personal bot @zedd does not route');
ok(R.routeMention('@worker-1 run tests') === null, 'purged personal bot @worker-1 does not route');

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
  ok(ra.label === 'Risk Analyst' && ra.propose === null && !/Hermes/.test(ra.text) && /Identify risks/.test(ra.text), 'no model: an honest card with a real request to give Skedy', ra.text);
  let sys = '';
  const li = await R.answerAsAgent(R.routeMention('@risk-analyst what drives the finish?'), { chat: async (system) => { sys = system; return 'Weather.\nPROPOSE: add 20% to all #Piling activities'; }, pack: '', summaryText: 'P', history: [] });
  ok(li.mode === 'agent:risk-analyst:llm' && li.propose === 'add 20% to all #Piling activities' && !/Hermes/.test(li.text) && /Risk Analyst/.test(sys) && /Identify risks|register/.test(sys), 'a model answers in role, its PROPOSE line goes to the rule engine', li.text);
}

// ---- knowledge packs
const inApp = ROSTER.filter(a => a.kind === 'app');
ok(inApp.length === 2, 'two bundled knowledge-pack specialists', inApp.length);
for (const a of inApp) {
  const t = PACKS[a.id] || '';
  ok(t.length > 1500 && t.length <= MAX_CHARS, a.id + ' pack size ' + t.length + ' (<= ' + MAX_CHARS + ')');
  ok(findViolations(t).length === 0, a.id + ' pack sanitiser clean', JSON.stringify(findViolations(t)));
  const i = PACK_INFO[a.id];
  ok(i && i.sources.length >= 3 && i.sections.length >= 5 && /^\d{4}-\d{2}-\d{2}$/.test(i.refreshed) && /^v\d/.test(i.version), a.id + ' pack info: sources, sections, date, version', JSON.stringify(i && { s: i.sources.length, c: i.sections.length, d: i.refreshed }));
  ok(t === fs.readFileSync(path.join(here, '..', 'src/agent/knowledge', a.id + '.md'), 'utf8').replace(/\r\n/g, '\n').trim() + '\n', a.id + ' packs.js matches the .md (rebuild with build-agent-knowledge.mjs)');
}
ok(/SolvaSpider/.test(PACKS['spider-project-bot']) && /SolvaHealth/.test(PACKS['deltek-acumen-bot']), 'Solvarium brand names in the bundled packs');
for (const f of fs.readdirSync(path.join(here, '..', 'src/agent/knowledge')).filter(f => f.endsWith('.md'))) ok(!/SchedMate/.test(fs.readFileSync(path.join(here, '..', 'src/agent/knowledge', f), 'utf8')), f + ' uses Solvarium, not SchedMate');
const built = buildAll(false);
ok(built.problems.length === 0, 'build-agent-knowledge: sanitiser + size clean', built.problems.join('; '));
const dirty = ['mail me at someone@example.com', 'key sk-abcdefghijklmnop1234567890', 'ghp_abcdefghijklmnopqrstuvwx1234', 'C:\\Users\\Someone\\file.txt', 'password = hunter2hunter2', 'Enrico', '\\\\server\\share\\x', 'Bearer abcdefghijklmnop12345678'];
ok(dirty.every(s => findViolations(s).length > 0), 'sanitiser flags email / token / path / username / UNC / bearer', dirty.filter(s => !findViolations(s).length).join('|'));
ok(findViolations('SolvaGen what-if with 30 % downtime on HLV, P80 finish 2026-10-05').length === 0, 'sanitiser leaves normal pack prose alone');

// ---- @ picker helpers
ok(M.atQuery('Ask @spi') === 'spi' && M.atQuery('@') === '' && M.atQuery('(@sp') === 'sp', '@ opens: after space, at start, after (');
ok(M.atQuery('mail me@host.com') === null && M.atQuery('a@b') === null, '@ in an e-mail or mid-word never opens the picker');
ok(M.atQuery('Ask @spider ') === null, '@ picker closed after a space');
ok(M.atCandidates('').length === ROSTER.length, 'empty @ lists the whole 10-specialist roster');
ok(M.atCandidates('spid').map(a => a.id).join() === 'spider-project-bot', 'filter by typing: spid');
ok(M.atCandidates('worker').length === 0, 'purged worker-* never appears in @ autocomplete');
ok(M.atCandidates('zedd').length === 0, 'purged zedd never appears in @ autocomplete');
ok(M.atCandidates('acumen')[0].id === 'deltek-acumen-bot', 'filter by id and name');
ok(M.applyAtPick('Hi @spi', 'spider-project-bot') === 'Hi @spider-project-bot ', 'applyAtPick replaces the fragment');
// pill parse round-trip
const msg = 'Ask @spider-project-bot, what if the HLV slips? cc @risk-analyst and a@b.com @nobody @zedd';
const segs = M.splitAtMentions(msg);
ok(segs.filter(s => s.type === 'agent').map(s => s.value).join() === 'spider-project-bot,risk-analyst', 'pills: known handles only, e-mail, unknown and purged handles stay text', JSON.stringify(segs));
ok(segs.map(s => s.type === 'agent' ? M.atText(s.value) : s.value).join('') === msg, 'pill parse round-trip keeps the text byte-for-byte');
ok(M.splitAtMentions('Ask @spider-project-bot').every(s => s.type === 'text'), 'a trailing handle still being typed stays text');
ok(M.agentMentions('x @spider-project-bot y @spider-project-bot').join() === 'spider-project-bot', 'agentMentions dedupes');
ok(M.stripAgentMentions('@spider-project-bot double the duration of #A12') === 'double the duration of #A12', 'strip: pill removed, #mention kept', M.stripAgentMentions('@spider-project-bot double the duration of #A12'));
ok(M.stripAgentMentions('mail a@b.com and @nobody') === 'mail a@b.com and @nobody', 'strip leaves e-mail and unknown @ alone');
// '#' unchanged
ok(M.trailingQuery('Delay #Pil') === 'Pil' && M.trailingQuery('Delay #Piling ') === null && M.trailingQuery('Delay #') === '' && M.trailingQuery('Delay @sp') === null, "'#' picker: trailingQuery unchanged and ignores @");
ok(M.applyPick('Delay #Pil', '#"Piling works"') === 'Delay #"Piling works" ' && M.pillText('Bulk excavation') === '#"Bulk excavation"', "'#' picker: applyPick / pillText unchanged");
ok(M.parseSegments('Delay #"Bulk excavation" by 2 days @spider-project-bot').filter(s => s.type === 'mention').map(s => s.value).join() === 'Bulk excavation', "'#' parseSegments ignores @ handles");
const mi = read('src/views/MentionInput.jsx');
ok(mi.includes('export function HashPicker') && mi.includes('trailingQuery(value)') && mi.includes('atQuery'), 'MentionInput keeps the # picker and adds the @ picker');

// ---- routing
const rt = R.routeMention('@spider-project-bot why does RSC_advance-6 not match?');
ok(rt && rt.agent.id === 'spider-project-bot' && rt.question === 'why does RSC_advance-6 not match?', 'routeMention: agent + question without the pill', JSON.stringify(rt && rt.question));
ok(R.routeMention('double #A12') === null, 'no @ handle: not routed');
const sys = R.buildAgentSystem(rosterById('spider-project-bot'), PACKS['spider-project-bot'], 'Project: Demo - 3 activities');
ok(sys.includes('SolvaSpider'), 'system prompt contains the pack');
ok(sys.includes('Project: Demo') && sys.includes('SPRJ Resource Schedule Specialist') && /never edit the schedule/i.test(sys), 'system prompt: persona, project summary, no direct edits');
let seen = null;
const stub = async (system, messages) => { seen = { system, messages }; return 'Use SolvaSpider parity rules.\nPROPOSE: Add 30% to the duration of #A12'; };
const a1 = await R.answerAsAgent(R.routeMention('@spider-project-bot how are volume lags mapped?'), { chat: stub, pack: PACKS['spider-project-bot'], summaryText: 'Project: Demo', history: [], lang: 'en' });
ok(seen && seen.system.includes(PACKS['spider-project-bot'].slice(0, 200)) && seen.messages[seen.messages.length - 1].content === 'how are volume lags mapped?', 'stub model got the pack in the system prompt and the question without the pill');
ok(a1.label === 'SPRJ Resource Schedule Specialist · memory: knowledge pack v1 · 2026-10-05' && a1.mode === 'agent:spider-project-bot:llm', 'reply labelled with agent name and memory: knowledge pack version', a1.label);
ok(a1.propose === 'Add 30% to the duration of #A12' && !/PROPOSE/.test(a1.text), 'PROPOSE line split out for rule-engine validation, not shown raw');
const a3 = await R.answerAsAgent(R.routeMention('@spider-project-bot why does RSC_advance-6 not match?'), { chat: null, pack: PACKS['spider-project-bot'] });
ok(a3.hit.includes('Parity rules (SolvaSpider)') && /Optimization Plus/.test(a3.text), 'spider pack fallback finds the parity section', JSON.stringify(a3.hit));
const a4 = await R.answerAsAgent(R.routeMention('@deltek-acumen-bot zzzz qqqq'), { chat: null, pack: PACKS['deltek-acumen-bot'] });
ok(a4.hit.length === 0 && /Nothing in the pack matches/.test(a4.text), 'no keyword match: says so and lists sections');
const a5 = await R.answerAsAgent(R.routeMention('@deltek-acumen-bot what is P80?'), { chat: async () => { throw new Error('boom'); }, pack: PACKS['deltek-acumen-bot'] });
ok(a5.mode.endsWith(':pack') && /no model is connected/.test(a5.text), 'model failure falls back to the pack');
ok(R.splitProposeLine('plain answer').propose === null, 'splitProposeLine: no proposal');

// ---- wiring (source level; browser smoke is separate)
const ac = (read('src/state/agentChat.js') + read('src/state/agentChatTurns.js'));
ok(ac.includes("from '../agent/rosterChat.js'") || ac.includes("import('../agent/rosterChat.js')"), 'agentChat routes @ messages through rosterChat');
ok(/stripAgentMentions|routeMention/.test(ac), 'agentChat strips the pills before rule parsing');
const ms = read('src/views/settings/aiPages.jsx');
ok(ms.includes('testid="models-agents"') && ms.includes('Last refreshed') === false && ms.includes('onMention'), 'Settings › Agents (was the Models tab): Agents card with a Mention in chat button');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
