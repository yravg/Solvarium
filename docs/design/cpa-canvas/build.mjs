// Writes the CPA canvas (community plugins and agent doors, PRD docs/plans/community-plugins-agent.prd.md) into project/.
// Design source, not part of the app. Same format as docs/design/home-tab-canvas: real chrome captures, Before / After per board.
// Numbers on the fragnet and progress boards are live output of app/src/agent/analysisLive.js on the construction demo (2026-11-03).
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));

writeFileSync(R + '/cpa.css', String.raw`/* CPA boards: only additions to home.css, same tokens */
.board{height:1360px}
.split{display:flex;gap:20px;align-items:flex-start}
.split>*{min-width:0}
.panel{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:14px 16px;display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:19px}
.panel h3{margin:0;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.wnd{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-win);display:flex;flex-direction:column;overflow:hidden}
.wt{height:34px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-size:13px;font-weight:600}
.wt .x{margin-left:auto;color:var(--muted);font-weight:400}
.wb{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.fld{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}
.inp{height:28px;border-radius:var(--radius-m);box-shadow:0 0 0 1px var(--line-2);padding:0 8px;display:flex;align-items:center;font-size:13px;color:var(--text);background:var(--surface)}
.row2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.row3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.pill{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:10px;font-size:11.5px;font-weight:600;white-space:nowrap;letter-spacing:0;text-transform:none}
.pill.B{background:var(--ok-soft);color:var(--ok-ink);box-shadow:inset 0 0 0 1px var(--ok-line)}
.pill.P{background:var(--warn-soft);color:var(--warn-ink);box-shadow:inset 0 0 0 1px var(--warn-line)}
.pill.N{background:var(--accent-soft);color:var(--accent-ink);box-shadow:inset 0 0 0 1px var(--accent)}
.pill.D{background:var(--card-2);color:var(--text-2)}
.mono{font-family:var(--font-code);font-size:12px;line-height:18px;white-space:pre-wrap;background:var(--panel);border-radius:var(--radius-m);box-shadow:inset 0 0 0 1px var(--line);padding:10px 12px;margin:0;color:var(--text)}
.term{font-family:var(--font-code);font-size:12.5px;line-height:19px;white-space:pre-wrap;background:#111;color:#E5E5E5;border-radius:var(--radius-l);padding:14px 16px;margin:0}
.term b{color:#7DD3C8;font-weight:500}
.new{outline:2px solid #EAB308;outline-offset:3px}
.bar{height:16px;border-radius:3px;background:var(--accent);display:inline-block;vertical-align:middle}
.bar.f{background:#EAB308}
.bar.g{background:var(--line-2)}
.gl2{display:grid;grid-template-columns:120px 1fr;gap:6px 12px;align-items:center;font-size:12.5px}
.kpi{display:flex;gap:24px}
.kpi div{display:flex;flex-direction:column}
.kpi span{font-size:11.5px;color:var(--muted)}
.kpi b{font-size:18px;line-height:26px;font-weight:600;font-variant-numeric:tabular-nums}
.stl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.stl div{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:16px 20px;display:flex;flex-direction:column;gap:2px}
.stl b{font-size:34px;line-height:40px;font-weight:600}
.stl span{font-size:13px;color:var(--muted)}
.plg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.pc{background:var(--surface);border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line);padding:12px 14px;display:flex;flex-direction:column;gap:6px;min-height:132px}
.pc b{font-size:13.5px}
.pc span{font-size:12px;line-height:17px;color:var(--text-2)}
.pc .ft{margin-top:auto;display:flex;gap:6px;align-items:center}
`);

const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="home.css">
<link rel="stylesheet" href="cpa.css">
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{margin:0}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
${logic}
}
</script>
</body>
</html>
`;

// real chrome: title row + tab row, icon rail and status bar captured from the app (home-tab canvas, 2 Nov 2026)
const chrome = (inner) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row"><div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail"><main class="pg" style="padding: 24px 24px 0"><div class="col" style="max-width: 1440px">${inner}</div></main></div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;
const shot = (f, alt) => `<div class="v"><img src="img/${f}.png" width="1528" height="960" alt="${alt}"></div>`;
const text = (inner) => `<div class="v" style="background: var(--panel); padding: 32px 40px; gap: 16px">${inner}</div>`;
const noteCards = (ns) => ns.map(([h, it]) => `<div class="note"><h2>${h}</h2><ul>${it.map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('');
const PILL = { B: 'Built', P: 'Partial', N: 'New', D: 'Drawn only' };
const pills = (s) => s.map(k => `<span class="pill ${k}">${PILL[k]}</span>`).join(' ');
const header = (code, name, ext, st, views) => `<div class="hd"><div class="hdt"><span class="ey">${code} · ${pills(st)}</span><h1 class="ttl">${name}</h1><p class="ext">${ext}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
const logicOf = (views, start) => `state = { v: '${start}' };
renderVals() {
const v = this.state.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };
}`;
const swaps = (views) => views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.first ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');

const boards = [];
function board(file, code, name, ext, st, views, notes, start) {
  const s = start || views.find(v => v.id !== 'before').id;
  views.forEach(v => { v.first = v.id === s; });
  const body = `<div class="board">${header(code, name, ext, st, views)}<div class="win">
${swaps(views)}
</div><div class="notes">${noteCards(notes)}</div></div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s), 1640, 1360));
  boards.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, name, ext, st });
}
const wnd = (title, body, cls = '') => `<div class="wnd ${cls}"><div class="wt">${title}<span class="x">✕</span></div><div class="wb">${body}</div></div>`;
const btn = (t, primary) => `<button type="button" class="${primary ? 'bt' : 'bg'}">${t}</button>`;
const fld = (l, v) => `<div class="fld">${l}<span class="inp">${v}</span></div>`;

// ---------------------------------------------------------------- CP01 store with the five plugins
const plug = (n, d, tag, st) => `<div class="pc${st === 'N' ? ' new' : ''}"><b>${n}</b><span>${d}</span><div class="ft"><span class="tag" style="margin:0">${tag}</span>${pills([st])}<span style="margin-left:auto"></span>${btn('Open page')}</div></div>`;
const PLUGS = [
  ['Fragnet and EOT kit', 'A delay event becomes a fragnet on a copy: finish shift, float used, a draft EOT notice for review.', 'cpa.fragnet · T1 propose', 'N'],
  ['Field progress capture', 'A field sheet (CSV or xlsx) matched to activities: actual dates, % complete, refused rows, a preview to Accept.', 'cpa.progress · T1 propose', 'N'],
  ['Productivity duration model', 'Durations from quantity x rate x crew, with a community rate library.', 'cpa.productivity · milestone 4', 'D'],
  ['Weather window planner', 'Workable-day calendars and weather risk from a metocean table.', 'cpa.weather · milestone 4', 'D'],
  ['Monthly report and narrative', 'S-curve, baseline variance, critical path change and a draft narrative.', 'cpa.monthly · milestone 5', 'D'],
  ['Three-week look-ahead', 'First-party pack, on the store today.', 'solvarium.lookahead', 'B'],
];
board('CP01-store', 'CP01', 'Store: five community plugins beside the packs of today', 'The Store keeps every pack it lists. The two MVP plugins land first; the other three show as coming, never as a dead Install.', ['P', 'N'], [
  { id: 'before', label: 'Before', html: shot('b-store', 'Today: the Store with the first-party packs') },
  { id: 'after', label: 'After', html: chrome(`<div class="sh"><span class="cap">Store · Community plugins</span><span class="sr"><span class="sg" role="group" aria-label="Filter"><button type="button" aria-pressed="true">All</button><button type="button" aria-pressed="false">Planning</button><button type="button" aria-pressed="false">Contracts</button><button type="button" aria-pressed="false">Field</button></span></span></div><div class="plg">${PLUGS.map(p => plug(...p)).join('')}</div><div class="panel"><h3>Coming plugins</h3>Productivity, Weather and Monthly report show a page with "Coming in milestone 4 / 5" and a Follow button. No Install button until a package exists (no dead control).</div>`) },
], [
  ['PRD rows', ['5: the five plugins, each a .solx with a store page', '8 MVP: plugins 1 and 4 first', '9: milestones 4 and 5 for plugins 2, 3, 5']],
  ['Reuses', ['F171 Store catalogue (<code>app/extensions/*/store.json</code>, <code>public/extensions/index.json</code>)', '<code>build-extensions.mjs</code> packs, PLG-010 uninstall rule', 'Existing filters and cards, one more category set']],
  ['Open', ['Pack command inside the sandbox needs a structural / progress edit row in <code>sol.changes.propose</code> (schema PLG-002): question to the manager', 'Install counts (PRD 4) need the public store stats']],
]);

// ---------------------------------------------------------------- CP02 plugin page with Copy for agent
const copyBlock = `<pre class="mono"># CLI
solv cpa fragnet --dataset construction --event "late permit" --days 10 --before A4
# MCP (Claude Code, Cursor, Hermes)
{ "mcpServers": { "solvarium": { "command": "node", "args": ["server/bridge/solv.mjs", "mcp"] } } }
# Tools: solv.cpa.fragnet · solv.cpa.progress · solv.cpa.help · solv.cpa.registry
# WebMCP (open tab, switch on): cpa_fragnet · cpa_progress · cpa_help</pre>`;
board('CP02-plugin-page', 'CP02', 'Plugin page with a Copy for agent block', 'One page per plugin: what it does, scopes in plain words, the demo, help pages, and one block an agent can be given.', ['N'], [
  { id: 'before', label: 'Before', html: text(`<div class="panel"><h3>Today</h3>A Store card opens the install dialog with the scopes. There is no page per plugin, no agent block, and no help pages; an agent has to read the docs to find the tool names.</div>`) },
  { id: 'after', label: 'After', html: chrome(`<div class="split"><div style="flex:1.2;display:flex;flex-direction:column;gap:14px"><div class="hello"><h1 class="hi">Fragnet and EOT kit</h1><p class="ctx">cpa.fragnet 1.0.0 · Solvarium Community · MIT · works with day grid and P6 profiles</p></div><div class="panel"><h3>What it does</h3>Turn a delay event into a one-activity fragnet, insert it on a copy, show the finish shift, float used and a draft EOT notice. Nothing is written until you Accept.</div><div class="panel"><h3>It may</h3><ul style="margin:0;padding-left:18px"><li>Read the schedule and its CPM</li><li>Propose a change you accept or discard</li><li>Save a file you click to export</li></ul></div><div class="ana">${btn('Install', true)}${btn('Try on the demo')}${btn('Ask for help')}</div></div><div class="panel new" style="flex:1"><h3>Copy for agent</h3>${copyBlock}<div class="ana">${btn('Copy block', true)}${btn('Copy page link')}</div></div></div>`) },
], [
  ['PRD rows', ['7: "Copy for agent" block, the uiux.yraveragehub.io pattern', '4: an agent with only the page link installs and runs it', '6 Discover: read only']],
  ['Behaviour', ['Copy block writes plain text, no secret, no key', 'Tool names come from the registry file, never typed by hand', 'Install opens the consent dialog of today (PLG-012)']],
  ['Reuses', ['Consent dialog, <code>scopeText</code> (<code>plugins/schema.js</code>)', 'Registry: <code>server/bridge/registry.json</code> (new, generated)']],
]);

// ---------------------------------------------------------------- CP03 fragnet
const FR = `Completion 21/11/2024 → <b>05/12/2024 (+10 wd)</b>.
<b>Fragnet</b> draft: late permit 10 wd; tie-ins A3 → F1, F1 → A4.
<b>Float used</b> none.
<b>Critical path</b> 15 activities before, 15 after.
<b>Entitlement</b> 10 wd by prospective TIA (MIP 3.6/3.7). Assumptions to check: durations and tie-ins as stated; liability not assessed; concurrent delay not netted off; no mitigation.
<b>Recovery</b> A14 10 → 1 wd · A7 9 → 8 wd recovers 10 of 10 wd.`;
const gantt = `<div class="gl2"><span>A3 Site clearing</span><span><i class="bar" style="width:72px;margin-left:60px"></i></span><span>F1 late permit</span><span><i class="bar f" style="width:120px;margin-left:132px"></i></span><span>A4 Bulk exc. A</span><span><i class="bar g" style="width:96px;margin-left:132px"></i> <i class="bar" style="width:96px;margin-left:24px"></i></span><span>Finish</span><span style="font-size:12px;color:var(--muted)">21/11/2024 → 05/12/2024</span></div>`;
const notice = `<pre class="mono">DRAFT FOR REVIEW — not a notice until you edit and send it.
Subject: Notice of delay event — late permit
The event "late permit" holds up A4 Bulk excavation — zone A.
On the current programme (Demo rev 1) the prospective impact is
10 working days to completion (21/11/2024 → 05/12/2024).
Method: prospective TIA (MIP 3.6/3.7). Liability is not assessed.
[Contract clause and wording: yours]</pre>`;
board('CP03-fragnet', 'CP03', 'Fragnet and EOT kit: event to fragnet, finish shift and draft notice', 'Opens from the Gantt row menu, the dock or any door. The numbers are live output of today\'s TIA fragnet code on the construction demo.', ['P', 'N'], [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: the same fragnet answer comes only as a chat reply in Assist') },
  { id: 'needs', label: 'Needs input', html: chrome(`<div class="split"><div style="flex:1">${wnd('Fragnet and EOT kit', `<div class="row3">${fld('Event', 'late permit')}${fld('Working days', '—')}${fld('Holds up', 'A4 Bulk excavation — zone A')}</div><div class="er" role="alert" style="margin:0"><div class="erb"><span class="ert">A fragnet needs the delay in working days</span><p class="erm">Say it in one line, for example "fragnet: late steel delivery, 8 days before A4". Nothing is assumed.</p></div></div><div class="ana">${btn('Preview')}</div>`)}</div><div class="panel" style="flex:1"><h3>State</h3>Same message as the chat answer today (<code>draftFragnet</code> need list). The Preview button stays enabled; it reports what is missing.</div></div>`) },
  { id: 'after', label: 'Result', html: chrome(`<div class="split"><div style="flex:1.3">${wnd('Fragnet and EOT kit · draft on a copy', `<div class="row3">${fld('Event', 'late permit')}${fld('Working days', '10')}${fld('Holds up', 'before A4 Bulk excavation — zone A')}</div>${gantt}<pre class="mono">${FR}</pre><div class="ana">${btn('Propose on a copy', true)}${btn('Save as delay event')}${btn('Draft EOT notice')}<span class="sp"></span>${btn('Ask for help')}</div>`)}</div><div style="flex:1;display:flex;flex-direction:column;gap:14px"><div class="panel new"><h3>Draft EOT notice (export, T3 click)</h3>${notice}</div><div class="panel"><h3>Accept</h3>Propose puts the fragnet in the proposal list; Accept is one undo step. Nothing changes before.</div></div></div>`) },
], [
  ['PRD rows', ['5 plugin 1: fragnet, finish shift, drag, EOT notice', '6 Run and Review: propose, Accept by a person', '12 risk: "draft for review" on every export']],
  ['Built today', ['<code>draftFragnet</code>, <code>fragnetAnswer</code> in <code>agent/analysisLive.js</code> (chat)', 'TIA store, impact, recovery (<code>analysis/forensics</code>)', 'Gantt row menu placement (PLG manifest)']],
  ['New', ['One core <code>app/src/cpa/fragnet.js</code> for every door', 'EOT notice draft, neutral template, user owns the wording', 'Window: only after the PLG schema can propose a structural edit']],
], 'after');

// ---------------------------------------------------------------- CP04 field progress
const PROG = `Progress as of 09/08/2024 (partial): <b>8 changes on 2 activities</b>.
- A2 status: — → Complete · actStart 15/07/2024 · actFinish 19/07/2024
- A3 status: — → Active · actStart 22/07/2024 · remain 3
Refused: ZZ9 (unknown activity).
Preview only: nothing is changed in the schedule.`;
board('CP04-progress', 'CP04', 'Field progress capture: a field sheet becomes a progress proposal', 'Drop a CSV or xlsx return. Rows are matched to activities, refused rows are named, nothing changes until Accept.', ['P', 'N'], [
  { id: 'before', label: 'Before', html: shot('b-import', 'Today: a sheet goes through the schedule import dialog unless it is attached in the chat') },
  { id: 'after', label: 'Preview', html: chrome(`<div class="split"><div style="flex:1.3">${wnd('Field progress capture · field-return-week-32.csv', `<div class="kv"><div><span>Rows</span><b>3</b></div><div><span>Matched</span><b>2</b></div><div><span>Refused</span><b>1</b></div><div><span>Status date</span><b>09/08/2024</b></div></div><table class="tb"><thead><tr><th>Row id</th><th>Activity</th><th>%</th><th>Start</th><th>Finish</th><th>Result</th></tr></thead><tbody><tr><td>A2</td><td>Mobilise &amp; site setup</td><td class="num">100</td><td>15/07/2024</td><td>19/07/2024</td><td>Complete</td></tr><tr><td>A3</td><td>Site clearing</td><td class="num">50</td><td>22/07/2024</td><td>—</td><td>Active, 3 left</td></tr><tr><td>ZZ9</td><td class="mu">no match</td><td class="num">10</td><td>—</td><td>—</td><td style="color:var(--bad-ink)">Refused</td></tr></tbody></table><pre class="mono">${PROG}</pre><div class="ana">${btn('Propose update', true)}${btn('Download refused rows')}<span class="sp"></span>${btn('Ask for help')}</div>`)}</div><div class="panel" style="flex:1"><h3>Doors</h3>The same rows give the same preview from the CLI (<code>solv cpa progress --file return.csv</code>), MCP (<code>solv.cpa.progress</code>) and WebMCP. Solvarium for Excel reuses the matcher.</div></div>`) },
  { id: 'empty', label: 'Nothing reported', html: chrome(`${wnd('Field progress capture · empty-return.csv', `<div class="er" role="alert" style="margin:0"><div class="erb"><span class="ert">The return reports no progress</span><p class="erm">Every progress cell is empty. Fill % complete, actual start or finish, then drop it again.</p><p class="ern">Your open project was not changed.</p></div></div>`)}`) },
], [
  ['PRD rows', ['5 plugin 4: read a sheet, match rows, propose actuals', '6 Review: preview then Accept', '7: same answer from the CLI and MCP']],
  ['Built today', ['<code>progressFromAttachment</code> (<code>agent/progressAttach.js</code>)', '<code>parseProgress</code>, <code>progressAnswer</code>, <code>statusUpdate</code>', 'Commit as one named step (<code>progressLive</code>)']],
  ['New', ['Core <code>app/src/cpa/progress.js</code> for the doors', 'Refused rows listed with a reason', 'Window and ribbon group after the schema row (see CP01 open)']],
], 'after');

// ---------------------------------------------------------------- CP05-07 drawn only
const drawn = (file, code, name, ext, body, notes) => board(file, code, name, ext, ['D'], [
  { id: 'before', label: 'Before', html: text(`<div class="panel"><h3>Today</h3>Not in the app. No pack, no window.</div>`) },
  { id: 'after', label: 'Drawn', html: chrome(body) },
], notes);
drawn('CP05-productivity', 'CP05', 'Productivity duration model (milestone 4)', 'Durations from quantity x rate x crew. Drawn now so the store page is honest; built after the MVP.',
  wnd('Productivity duration model', `<table class="tb"><thead><tr><th>Activity</th><th class="num">Quantity</th><th>Unit</th><th class="num">Rate / crew day</th><th class="num">Crews</th><th class="num">Duration</th><th class="num">Today</th></tr></thead><tbody><tr><td>A7 Piling — zone A</td><td class="num">180</td><td>piles</td><td class="num">10</td><td class="num">2</td><td class="num">9 wd</td><td class="num">9 wd</td></tr><tr><td>A12 Ground slab A</td><td class="num">1,200</td><td>m²</td><td class="num">150</td><td class="num">1</td><td class="num">8 wd</td><td class="num">6 wd</td></tr></tbody></table><div class="ana">${btn('Propose durations', true)}${btn('Rate library')}</div>`),
  [['PRD rows', ['5 plugin 2: engine rule <code>duration.model</code>, rate asset pack', 'Open question: rate library source and licence']], ['Not built', ['Engine rule host exists (PLG engine points); no model pack yet']], ['Sample', ['Synthetic rates, never a copied norm book']]]);
drawn('CP06-weather', 'CP06', 'Weather window planner (milestone 4)', 'Workable-day calendars from a metocean table, for offshore and marine work.',
  wnd('Weather window planner', `<div class="row3">${fld('Metocean table', 'synthetic-hs-2027.csv')}${fld('Limit Hs', '1.5 m')}${fld('Calendar', 'Marine ops 7d')}</div><div class="gl2"><span>Jan</span><span><i class="bar" style="width:80px"></i><i class="bar g" style="width:60px"></i><i class="bar" style="width:100px"></i></span><span>Feb</span><span><i class="bar g" style="width:90px"></i><i class="bar" style="width:150px"></i></span></div><div class="ana">${btn('Propose calendar', true)}${btn('Risk P80')}</div>`),
  [['PRD rows', ['5 plugin 3: <code>calendar.pack</code>, <code>risk.model</code>, <code>file.import</code>', 'T2 calendars:write after Accept']], ['Reuses', ['Offshore calendars pack and the offshore demo dataset']], ['Not built', ['No metocean reader yet']]]);
drawn('CP07-monthly', 'CP07', 'Monthly report and narrative (milestone 5)', 'S-curve, variance, critical path change and a draft narrative for the period. Read only, export on a click.',
  wnd('Monthly report · period Aug 2024', `<div class="kpi"><div><span>Planned</span><b>18%</b></div><div><span>Earned</span><b>15%</b></div><div><span>Finish change</span><b>+5 wd</b></div><div><span>Critical joined</span><b>2</b></div></div><pre class="mono">DRAFT NARRATIVE — for review. Progress in August was 15% against 18% planned...</pre><div class="ana">${btn('Export report', true)}${btn('Ask: summarise this month')}</div>`),
  [['PRD rows', ['5 plugin 5: report layout, dashboard tile, <code>agent.ask</code> answer only']], ['Reuses', ['Forensics monthly (<code>analysis/forensics/monthly.js</code>), S-curve views']], ['Not built', ['No narrative template yet; numbers here are illustrative']]]);

// ---------------------------------------------------------------- CP08 ask for help
board('CP08-help', 'CP08', 'Ask for help: answer with sources, or a Community post you preview', 'The same help tool on every door. It answers from the plugin help pages and docs, cites them, and never edits.', ['N'], [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: questions go to the general chat, with no plugin context') },
  { id: 'answer', label: 'Answered', html: chrome(`<div class="split"><div style="flex:1.2;display:flex;flex-direction:column;gap:12px"><div class="q">Why is the fragnet tied A3 → F1 → A4?</div><div class="an"><span class="who">Help · Fragnet and EOT kit</span><p>"before A4" puts the delay between A4 and its predecessors, so each predecessor of A4 (here A3) drives F1 and F1 drives A4. Say "after A4" to tie it to the successors instead.</p><span class="src">Sources: Fragnet and EOT kit help · "Tie-ins"; docs · TIA fragnet</span><div class="ana">${btn('Open help page')}${btn('Not answered')}</div></div></div><div class="panel" style="flex:1"><h3>Real component</h3><img src="img/cited-answer.png" width="300" alt="B1 cited answer"></div></div>`) },
  { id: 'post', label: 'Not answered', html: chrome(`<div class="split"><div style="flex:1.2">${wnd('Post this question to Community · preview', `${fld('Channel', 'plugins · cpa.fragnet')}${fld('Title', 'Fragnet tie-in on an SS link')}<pre class="mono">Question: the fragnet ties FS to a successor that has an SS link.
Repro pack (anonymised): 3 activities renamed X1..X3, dates shifted,
no project name, no client code. Size 2 KB.</pre><div class="ana">${btn('Send', true)}${btn('Edit')}${btn('Cancel')}</div>`)}</div><div class="panel" style="flex:1"><h3>Guard</h3>Nothing is posted until Send. The repro pack goes through the COM-002 anonymiser and leak check first.</div></div>`) },
], [
  ['PRD rows', ['6 Ask for help on every door, read only', '6: unanswered becomes a Community post with a repro pack the person previews', '4: 80 % answered target']],
  ['New', ['<code>app/src/cpa/help.js</code>: help pages of the two plugins, ranked answer with sources', 'Door names: <code>solv.cpa.help</code>, WebMCP <code>cpa_help</code>']],
  ['Reuses', ['<code>sol.community.compose</code> (user previews and sends)', 'Repro anonymiser (COM-002)']],
], 'answer');

// ---------------------------------------------------------------- CP09 doors
const repl = `$ solv
solv> <b>tools cpa</b>
solv.cpa.fragnet    Fragnet impact and draft EOT notice
solv.cpa.progress   Field progress preview
solv.cpa.help       Ask for help (answers, never edits)
solv.cpa.registry   Plugins, tools and doors
solv> <b>cpa fragnet --dataset construction --event "late permit" --days 10 --before A4</b>
{ "finish": { "before": "2024-11-21", "after": "2024-12-05" }, "shiftWd": 10, ... }
solv> <b>exit</b>`;
board('CP09-doors', 'CP09', 'Agent doors: one schema, four doors, one answer', 'In-app agent, MCP, the solv CLI and WebMCP list the same CPA tools from one registry. WebMCP sits behind a switch, off by default.', ['P', 'N'], [
  { id: 'before', label: 'Before', html: text(`<pre class="term">$ solv
solv — Solvarium scheduling engine from the command line and over MCP
solv tools | solv help &lt;tool&gt; | solv &lt;tool&gt; --flags | solv mcp | solv serve | solv console | ...
  solv.server.info  Server info
  ...</pre><div class="panel"><h3>Today</h3>CLI and MCP are built. No REPL, no SKILL.md, no registry file, no WebMCP, no CPA tools.</div>`) },
  { id: 'cli', label: 'CLI REPL', html: text(`<pre class="term">${repl}</pre><div class="panel new"><h3>CLI-Anything parity</h3><code>solv</code> bare in a terminal opens the REPL (piped, it prints help as today). <code>server/bridge/SKILL.md</code> is the file an agent loads; <code>solv registry --write</code> writes <code>registry.json</code>; tests fail when either is stale.</div>`) },
  { id: 'webmcp', label: 'WebMCP', html: chrome(`<div class="split"><div style="flex:1">${wnd('Settings · Agent access', `<div class="fr"><b>Let a browser agent use this tab (WebMCP)</b><span style="flex:1"></span><span class="pill D">Off</span></div><p class="ctx">When on, this tab offers read tools and proposals to an agent in the browser (Chrome WebMCP, feature-detected). Every change still waits for your Accept. Every call is an audit row.</p><div class="fr"><span class="sz">Status: this browser has no WebMCP (navigator.modelContext / document.modelContext not found)</span></div>`)}</div><div class="panel" style="flex:1"><h3>Real component</h3><img src="img/permission-request.png" width="300" alt="B1 permission request"></div></div>`) },
  { id: 'mcp', label: 'MCP', html: text(`<div class="split"><img src="img/tool-call-card.png" width="472" alt="B1 tool call card"><div class="panel" style="flex:1"><h3>MCP</h3><code>solv mcp</code> (stdio) and <code>solv serve</code> (HTTP) list <code>solv.cpa.*</code> with the same schemas as the CLI. Read tools are read-only; fragnet and progress return a preview, never a write. No install, deploy or publish tool on any door.</div></div>`) },
], [
  ['PRD rows', ['7: one schema, four doors; WebMCP read + propose behind a switch', '7 CLI: REPL, SKILL.md, registry, one-line installer', '7 rules: T0 reads, proposals need Accept, audit row per call']],
  ['Built today', ['<code>server/bridge</code>: registry, CLI, stdio + HTTP MCP, exit codes 0-7', 'In-app MCP relay (<code>plugins/mcpRelay.js</code>), tab tools (<code>plugins/mcp.js</code>)']],
  ['New', ['<code>server/bridge/cpa.mjs</code>, REPL, SKILL.md, registry.json', '<code>app/src/plugins/webmcp.js</code> (switch off)', 'Installer host: owner question (Hub or repo releases)']],
], 'cli');

// ---------------------------------------------------------------- cover, index
const nB = boards.length, built = boards.filter(b => b.st.includes('B') || b.st.includes('P')).length, nNew = boards.filter(b => b.st.includes('N')).length, drawnN = boards.filter(b => b.st.includes('D')).length;
writeFileSync(R + '/Main.dc.html', page('CPA canvas', `<div class="cvr"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">Milestone 0 · canvas for owner review · 3 Nov 2026</span><h1>Community plugins and agent doors</h1></div><p class="lead">Five community plugins on the Store, one loop (discover, install, propose, Accept, report, ask for help), and four doors on one schema: in-app agent, MCP, the solv CLI and WebMCP. PRD: docs/plans/community-plugins-agent.prd.md.</p><div class="stl"><div><b>${nB}</b><span>boards</span></div><div><b>${built}</b><span>with built parts today</span></div><div><b>${nNew}</b><span>with new work (MVP)</span></div><div><b>${drawnN}</b><span>drawn only (milestones 4, 5)</span></div></div><div class="two"><div class="blk"><h2>How to read a board</h2><ul><li>Before is the app today; After uses the real title row, rail and status bar</li><li>Yellow outline = new; pills: Built, Partial, New, Drawn only</li><li>Fragnet and progress numbers are live output on the construction demo</li></ul></div><div class="blk"><h2>MVP (PRD 8)</h2><ul><li>Plugins 1 and 4 on the four doors, core shared by every door</li><li>Help tool on every door; CLI REPL, SKILL.md, registry file</li><li>WebMCP read + propose behind a switch, default off</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 760));
const IH = 220 + boards.length * 62;
writeFileSync(R + '/Index.dc.html', page('Index of boards', `<div class="cvr" style="height: ${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">Index</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:90px">Board</th><th style="width:520px">Story</th><th style="width:220px">Status</th><th>What it shows</th></tr></thead><tbody>${boards.map(b => `<tr><td><a href="${b.file}">${b.code}</a></td><td>${b.name}</td><td>${pills(b.st)}</td><td>${b.ext}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const W = 1640, H = 1360, gx = 80, gy = 120;
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: 760, title: 'Cover: Community plugins and agent doors' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every story and its board' } };
const tiers = [['MVP: store, plugin page, the two plugins', ['CP01', 'CP02', 'CP03', 'CP04']], ['MVP: help and doors', ['CP08', 'CP09']], ['Later: milestones 4 and 5, drawn only', ['CP05', 'CP06', 'CP07']]];
const notes = { 'n-start': { x: 0, y: 0, text: 'CPA canvas: start here', kind: 'title1', maxW: 2 * W + gx } };
let y = 300 + Math.max(760, IH) + 420;
tiers.forEach(([t, codes], k) => {
  notes['n-t' + k] = { x: 0, y: y - 300, text: t, kind: 'title1', maxW: 4 * W + 3 * gx };
  codes.forEach((c, i) => { const x = boards.find(q => q.code === c); b[x.file] = { x: i * (W + gx), y, w: W, h: H, title: x.title, is_interactive: true }; });
  y += H + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString() }, title: 'Solvarium Community plugins and agent doors', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards');
