// The top 100 real-user queries of docs/requirements/workflows-100.prd.md, asked of the chat the way the app runs it (state/agentChat.js
// agentSend through the scripts/agent-harness.mjs App stand-in), with no browser and no model connected (rules only).
//
// Every entry (scripts/data/chat-100.json) runs twice:
//   standalone  the question in a fresh thread; the reply is graded on the question
//   continued   the question, then the follow-up in the same thread; the reply to the follow-up is graded
// The open schedule is a synthetic 60-activity network (synthProject seed 11, costs = duration x 100, data date 2027-01-04);
// "none" entries run on an empty project. Attachments (letters, workbooks, P6 files dropped in the chat) are not modelled:
// an entry that names one is graded on the typed question alone, so its failure says so.
//
// Classes (one per reply):
//   ANSWERED   the reply carries every fact the intent needs (must[]), or a named next step where the entry allows one (nextOk)
//   POINTER    the reply points to a screen or asks for a file instead of answering
//   DEAD_END   a refusal or help text with no next step
//   MISROUTE   the reply answers something else (a Source line, or none of the intent's facts)
//   ERROR      the turn threw, or the reply is empty
// The suite is a ratchet: scripts/data/chat-100-open.json lists every entry that is not ANSWERED with its class and its PRD ticket.
// A new failure, a changed class or a fixed entry that is still listed fails the suite. Update the list with --write-open.
//
// Usage (from app/):
//   node scripts/test-chat-100.mjs                 the suite (npm run test:chat-100)
//   node scripts/test-chat-100.mjs --write-open    rewrite scripts/data/chat-100-open.json from this run
//   node scripts/test-chat-100.mjs --report <md>   write the result table (docs/handoff/chat-100-queries.md)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import { synthProject } from './synth-fixtures.mjs';
import { loadFeatures } from './lib-workspace.mjs';

const at = (p) => new URL(p, import.meta.url);
const DATA = JSON.parse(readFileSync(at('data/chat-100.json'), 'utf8'));
const OPEN_FILE = at('data/chat-100-open.json');
const PRD = readFileSync(fileURLToPath(new URL('../../docs/requirements/workflows-100.prd.md', import.meta.url)), 'utf8');
const args = process.argv.slice(2);
const reportArg = args.indexOf('--report');
const REPORT = reportArg >= 0 ? args[reportArg + 1] : null;
const DUMP = args.indexOf('--dump') >= 0 ? args[args.indexOf('--dump') + 1] : null; // every reply, for review
const WRITE_OPEN = args.includes('--write-open');

// ---- the PRD ranking and the ticket of each workflow (ranking Tickets column first, then the ticket tables)
const ID = /\b(?:WORK|PLAN|CLAIMS|CONTROL|UPDATE)-\d{2}\b/g;
function prdOf(prd) {
  const rank = [], ticket = new Map();
  for (const line of prd.split('\n')) {
    if (!line.startsWith('|')) continue;
    const c = line.split('|').slice(1, -1).map(s => s.trim());
    if (/^\d+$/.test(c[0]) && c.length >= 10) { rank.push(c[3]); const t = (c[9] || '').match(/WF-T\d{2}/); if (t && !ticket.has(c[3])) ticket.set(c[3], t[0]); }
    else if (/^WF-T\d{2}$/.test(c[0]) && c.length >= 4) for (const id of c[c.length - 1].match(ID) || []) if (!ticket.has(id)) ticket.set(id, c[0]);
  }
  return { rank, ticket };
}
const PRD_INFO = prdOf(PRD);

// the state groups App.jsx mixes in (App.jsx: `mixin(this, ...)`), so the chat sees the same methods the app does
const MIXINS = [['ioActions', 'io.js'], ['projectActions', 'projects.js'], ['dataTabActions', 'dataTab.js'], ['howActions', 'how.js'], ['settingsActions', 'settings.js'],
  ['dashboardActions', 'dashboard.js'], ['workspaceActions', 'workspace.js'], ['wsWindowActions', 'wsWindows.js'], ['ganttEditActions', 'ganttEdit.js'], ['ganttMotionActions', 'ganttMotion.js'],
  ['signalsActions', 'signalsView.js'], ['whyActions', 'whyView.js'], ['ganttViewActions', 'ganttView.js'], ['ganttViewHelpers', 'ganttViewHelpers.js'], ['ganttLayoutActions', 'ganttLayouts.js'],
  ['validViewActions', 'validView.js'], ['logicActions', 'logicRepair.js'], ['historyActions', 'history.js'], ['viewUrlActions', 'viewUrl.js'], ['teamActions', 'team.js'], ['p6DatesActions', 'p6Dates.js'], ['scriptHookActions', 'scriptHookActions.js']];
const kit = await loadKit({ extra: MIXINS.map(([n, f]) => `export { ${n === 'logicActions' ? 'default as ' : ''}${n} } from ${JSON.stringify(fileURLToPath(new URL('../src/state/' + f, import.meta.url)))};`).join('\n') }); // logicRepair.js has a default export
const { E } = kit;
const FEATURES = (await loadFeatures()).map(x => x.d); // WindowHost.jsx sets the screen list in the browser; the catalogue answers from it

// ---- the two schedules
// the open schedule is a month-end update: data date day 40; work that finished before it is complete (cost 10 % over budget), work in flight is active
const DATA_DAY = 40;
const openSchedule = () => {
  const p = synthProject(11, 60), cpm = E.solveCPM(p);
  p.dataDate = DATA_DAY;
  for (const a of p.activities) {
    a.cost = a.dur * 100;
    const es = cpm.ES[a.id], ef = cpm.EF[a.id];
    if (ef <= DATA_DAY) Object.assign(a, { status: 'Complete', actStart: es, actFinish: ef, actCost: Math.round(a.cost * 1.1) });
    else if (es < DATA_DAY) Object.assign(a, { status: 'Active', actStart: es, remain: Math.max(1, ef - DATA_DAY), actCost: Math.round(a.cost * (DATA_DAY - es) / a.dur) });
  }
  return p;
};
const emptySchedule = () => ({ key: 'custom', name: 'Empty', unit: 'd', horizon: 10, defaultCal: 'all7', calendars: E.datasets.construction().calendars, resources: [], currency: '', dayCost: 0, activities: [] });
function appFor(kind) {
  const a = kit.makeApp(kind === 'open' ? openSchedule() : emptySchedule(), { custom: true, startDate: '2027-01-04' });
  kit.mixin(a, ...MIXINS.map(([n]) => kit[n])); // the App's own mixins: analysisCtx, wsApi, memo ...
  a.wsSetFeatureList(FEATURES);
  a.renderVals = () => ({ switchLabel: 'SYN synthetic', dataVisible: false, validVisible: false });
  return a;
}
const shape = (a) => JSON.stringify([a.project, a.leveled, (a.project.activities || []).map(x => [x.dur, x.status, x.actStart, x.actFinish, x.preds])]);
async function send(a, text) { // one turn as the app runs it; returns the agent message the turn wrote
  const n = a.state.agent.msgs.length, before = shape(a);
  let threw = null;
  try { await a.agentSend(text); } catch (e) { threw = String((e && e.message) || e); }
  const out = a.state.agent.msgs.slice(n).filter(m => m.role === 'agent');
  return { threw, reply: out[out.length - 1] || null, route: out.length ? (out[out.length - 1].record || {}).key || null : null, mutated: shape(a) !== before };
}

// ---- classification
const REFUSAL = /\b(?:cannot|can't|can not|not available|not set|not known|I do not know|did not answer|did not open|no (?:schedule|activit|notice|baseline|cost|version|project|risk|record|file|period|budget)|nothing to|isn't|is not|not connected|unable|not saved|not found|only one version|needs? (?:a|an|the|your)|tell me which|not in the)\b/i;
const ASK = /\b(?:need|needs|name|say|attach|tell me|provide|enter|supply|add the|load the|import the)\b/i; // a request for the missing input
const HELP = /I can query the schedule or propose edits|Use # to mention/; // the catalogue of example questions: a pointer, never an answer
const HARD = /I do not know|did not answer|Failed to parse|could not be read|cannot be computed/; // a refusal: an echo of the question inside it is not an answer
const POINTER = /\b(?:open|import|attach|drop|save|load|choose|pick|tab|screen|window|menu|catalogue|Projects|Drafts|Gantt|Help|examples?|try|go to|say the|say what|set it|set the|send the|upload|clearer|name a|Example)\b/i;
const SOURCE = /Source:/;
const MEMORY = /^Earlier on similar projects:[^\n]*\n?|\(see references\)/m;
const DATES = /\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}-[A-Za-z]{3}-\d{2}|\d{1,2} [A-Za-z]{3} \d{4}/g; // dates carry digits, not figures

const label = (p) => p.split('|')[0].replace(/\[([A-Za-z])[a-z]?\]/g, '$1').replace(/\[0-9\]/g, 'a number').replace(/-\?/g, '').replace(/\\\./g, '.').slice(0, 30);
export function classify(reply, threw, must, nextOk) {
  if (threw) return { cls: 'ERROR', why: 'the turn threw: ' + threw };
  const text = String((reply && reply.text) || '').replace(MEMORY, '').trim(); // the "Earlier on similar projects" line is the memory, not the answer
  if (!text) return { cls: 'ERROR', why: 'empty reply' };
  if (HELP.test(text)) return { cls: 'POINTER', why: 'the help list of example questions, not the answer' };
  const miss = must.filter(p => !new RegExp(p).test(text)), hit = must.length - miss.length;
  const missTxt = 'missing: ' + miss.map(label).join(', ');
  const leadFact = /^(Draft|Proposal|\*\*)/.test(text); // a draft or card led by its heading is an answer, whatever it says about editing
  const refusal = REFUSAL.test(text), pointer = POINTER.test(text) || !!(reply && reply.proposal), asks = ASK.test(text);
  if (HARD.test(text) && !(nextOk && pointer && hit > 0)) return { cls: pointer ? 'POINTER' : 'DEAD_END', why: 'says it cannot answer (' + text.split(/[.:]/)[0].slice(0, 60) + '); ' + missTxt };
  if (!leadFact && (refusal || pointer || asks)) { // a request or a refusal, not an answer
    if (nextOk && hit > 0) return { cls: 'ANSWERED', via: 'next', why: 'names the next step for the missing piece (allowed for this entry)' };
    if (refusal && !pointer) return { cls: 'DEAD_END', why: 'refusal with no next step; ' + missTxt };
    return { cls: 'POINTER', why: 'asks for a file or a setting, or points to a screen, instead of the answer; ' + missTxt };
  }
  if (!miss.length) return { cls: 'ANSWERED', via: 'value', why: 'carries what the intent needs' };
  if (hit > 0) return { cls: 'ANSWERED', via: 'partial', why: 'partial: some of the intent facts; ' + missTxt };
  return { cls: 'MISROUTE', why: 'answers another question; ' + missTxt };
}

const CLASSES = ['ANSWERED', 'POINTER', 'DEAD_END', 'MISROUTE', 'ERROR'];

// ---- run every entry in both modes
export async function runAll(list = DATA) {
  const rows = [];
  for (const e of list) {
    const r = { id: e.id, ticket: PRD_INFO.ticket.get(e.id) || '' };
    for (const mode of ['standalone', 'continued']) {
      const a = appFor(e.schedule);
      const first = await send(a, e.question);
      const turn = mode === 'standalone' ? first : await send(a, e.followUp);
      const must = mode === 'standalone' ? e.must : e.followMust;
      const c = classify(turn.reply, turn.threw, must, !!e.nextOk);
      r[mode] = { cls: c.cls, via: c.via || null, why: c.why, text: turn.reply ? String(turn.reply.text || '') : '', route: turn.route, mutated: turn.mutated };
    }
    rows.push(r);
  }
  return rows;
}

// ---- the table
export function countsOf(rows) {
  const out = { standalone: {}, continued: {} };
  for (const m of Object.keys(out)) for (const c of CLASSES) out[m][c] = rows.filter(r => r[m].cls === c).length;
  return out;
}
export function openOf(rows) {
  const open = {};
  for (const r of rows) for (const m of ['standalone', 'continued']) if (r[m].cls !== 'ANSWERED') (open[r.id] = open[r.id] || {})[m] = { cls: r[m].cls, ticket: r.ticket };
  return open;
}
function markdown(rows) {
  const c = countsOf(rows), fails = rows.filter(r => r.standalone.cls !== 'ANSWERED' || r.continued.cls !== 'ANSWERED');
  const via = (m, v) => rows.filter(r => r[m].via === v).length;
  const byTicket = rows.reduce((o, r) => { if (r.standalone.cls !== 'ANSWERED' || r.continued.cls !== 'ANSWERED') (o[r.ticket || 'no ticket'] = o[r.ticket || 'no ticket'] || []).push(r.id); return o; }, {});
  const L = ['# Chat: 100 real-user queries, standalone and continued', '',
    'Generated by `app/scripts/test-chat-100.mjs --report` from the dataset `app/scripts/data/chat-100.json` (rules path, no model, synthetic data only). Ranking and tickets: [workflows-100.prd.md](../requirements/workflows-100.prd.md).', '',
    '| Mode | ' + CLASSES.join(' | ') + ' | total |', '|---|' + CLASSES.map(() => '---:').join('|') + '|---:|'];
  for (const m of ['standalone', 'continued']) L.push(`| ${m} | ` + CLASSES.map(k => c[m][k]).join(' | ') + ` | ${rows.length} |`);
  L.push('', '`standalone` grades the question in a fresh thread; `continued` grades the follow-up in the same thread after the question.', '',
    'Of the ANSWERED: all facts present standalone ' + via('standalone', 'value') + ' / continued ' + via('continued', 'value') + '; partial (some facts) standalone ' + via('standalone', 'partial') + ' / continued ' + via('continued', 'partial') + '; a named next step where the entry allows one standalone ' + via('standalone', 'next') + ' / continued ' + via('continued', 'next') + '.', '',
    'Open items by ticket: ' + Object.entries(byTicket).map(([t, ids]) => `${t} (${ids.length}: ${ids.join(', ')})`).join('; ') + '.', '',
    '## Failing entries', '', '| id | ticket | mode | class | reason |', '|---|---|---|---|---|');
  for (const r of fails) for (const m of ['standalone', 'continued']) if (r[m].cls !== 'ANSWERED') L.push(`| ${r.id} | ${r.ticket || '—'} | ${m} | ${r[m].cls} | ${r[m].why.replace(/\|/g, '/')} |`);
  return L.join('\n') + '\n';
}

// ---- the suite
const fails = [];
const ok = (c, m) => { if (c) console.log('PASS  ' + m); else { fails.push(m); console.log('FAIL  ' + m); } }; // collect, so the report is still written
{ // the dataset: 100 entries, ids = the PRD ranking, each with its checks
  ok(DATA.length === 100, 'dataset: 100 entries');
  ok(JSON.stringify(DATA.map(e => e.id)) === JSON.stringify(PRD_INFO.rank), 'dataset: ids are the PRD ranking, in order');
  ok(DATA.every(e => e.question && e.followUp && e.intent && e.must.length && e.followMust.length), 'dataset: every entry has a question, a follow-up, an intent and checks');
  ok(DATA.every(e => ['open', 'none'].includes(e.schedule) && typeof e.needsContext === 'boolean'), 'dataset: schedule kind and the context flag on every entry');
  ok(DATA.every(e => PRD_INFO.ticket.has(e.id) || PRD_INFO.rank.includes(e.id)), 'dataset: every id is ranked in the PRD');
}
// ---- routing regressions: each was a misroute in the first run of this suite (a question must reach its own answer)
{
  const cases = [
    ['Where are we on cost and schedule performance? Give me CPI, SPI and the EAC.', t => t.route === 'evm', 'a status question that starts with "where" is the earned value answer, not a navigation request'],
    ["Keep the delay event log current: which new events are in this week's letters?", t => t.route !== 'tia', 'an event register question is not a TIA answer'],
    ['What are the top five issues I should send back to them?', t => !/Quick favourites|commands used most/.test(String((t.reply && t.reply.text) || '')), '"back" inside a sentence is not the Back command'],
    ['How do their notes come back to us?', t => !/Quick favourites|commands used most/.test(String((t.reply && t.reply.text) || '')), '"come back" is not the Back command'],
    ['Will the resource-constrained finish stay the same?', t => !t.mutated, 'a question about the resource-constrained finish does not level the schedule'],
  ];
  for (const [q, pass, what] of cases) ok(pass(await send(appFor('open'), q)), 'route: ' + what);
}
const rows = await runAll();
const counts = countsOf(rows);
const errs = rows.flatMap(r => [["standalone", r.standalone], ["continued", r.continued]].filter(([, x]) => x.cls === "ERROR").map(([m, x]) => `${r.id} ${m}: ${x.why}`));
ok(errs.length === 0, "no turn throws or comes back empty (ERROR 0)" + (errs.length ? " :: " + errs.slice(0, 5).join("; ") : ""));
const edits = rows.flatMap(r => [['standalone', r.standalone], ['continued', r.continued]].filter(([, x]) => x.mutated).map(([m]) => `${r.id} ${m}`));
ok(edits.length === 0, 'a question never changes the open schedule (no leveling, edit or version from a turn) :: ' + edits.join('; '));
console.log(`counts  standalone ${JSON.stringify(counts.standalone)}`);
console.log(`counts  continued  ${JSON.stringify(counts.continued)}`);
if (WRITE_OPEN) { writeFileSync(OPEN_FILE, JSON.stringify(openOf(rows), null, 1) + '\n'); console.log('wrote ' + fileURLToPath(OPEN_FILE)); }
if (REPORT) { writeFileSync(REPORT, markdown(rows)); console.log('wrote ' + REPORT); }
if (DUMP) { writeFileSync(DUMP, JSON.stringify(rows, null, 1)); console.log('wrote ' + DUMP); }
if (!WRITE_OPEN) {
  const have = openOf(rows), want = JSON.parse(readFileSync(OPEN_FILE, 'utf8'));
  const diff = [];
  for (const id of new Set([...Object.keys(have), ...Object.keys(want)])) for (const m of ['standalone', 'continued']) {
    const h = (have[id] || {})[m], w = (want[id] || {})[m];
    if (JSON.stringify(h && h.cls) !== JSON.stringify(w && w.cls)) diff.push(`${id} ${m}: now ${h ? h.cls : 'ANSWERED'}, listed ${w ? w.cls : 'ANSWERED'}`);
  }
  ok(diff.length === 0, 'open items match scripts/data/chat-100-open.json' + (diff.length ? ' :: ' + diff.slice(0, 8).join('; ') + (diff.length > 8 ? ' ...' : '') + ' (update with --write-open after review)' : ''));
}
console.log('chat-100: ' + rows.length + ' queries x 2 modes checked, ' + fails.length + ' failing check(s)');
if (fails.length) process.exitCode = 1;
