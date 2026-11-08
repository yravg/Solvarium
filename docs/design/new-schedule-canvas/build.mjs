// Writes docs/design/new-schedule-canvas/index.html: the New schedule wizard design canvas (NS-03). Design source, not app code.
// Real chrome = screenshots in assets/ (copied from contract-canvas). Every figure is a synthetic sample (a 1 km road, after the public Spider demo).
// Before = today's screen redrawn from the source strings (HomeStarts, ScheduleBuilder, HomeDrop), After = the proposed wizard.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const OUT = fileURLToPath(new URL('index.html', import.meta.url));

/* ---------- helpers ---------- */
const C = { teal: '#0A7473', blue: '#2F6FDE', orange: '#E8890C', red: '#DC2626', green: '#16A34A', yellow: '#F2B705', grey: '#8A8F98' };
const ICON = { // multi-colour filled icons (owner rule: never stroke-only)
  wand: `<path d="M4 20L15 9l2 2L6 22z" fill="${C.orange}"/><path d="M17 3l1.2 2.8L21 7l-2.8 1.2L17 11l-1.2-2.8L13 7l2.8-1.2z" fill="${C.yellow}"/>`,
  sheet: `<rect x="4" y="3" width="16" height="18" rx="2" fill="${C.green}"/><rect x="7" y="8" width="10" height="2" fill="#fff"/><rect x="7" y="12" width="10" height="2" fill="#fff"/><rect x="7" y="16" width="6" height="2" fill="#fff"/>`,
  drop: `<rect x="4" y="16" width="16" height="4" rx="1.5" fill="${C.teal}"/><path d="M12 3v9" stroke="${C.blue}" stroke-width="3"/><path d="M7 10l5 6 5-6z" fill="${C.blue}"/>`,
  plus: `<rect x="10" y="4" width="4" height="16" rx="1.5" fill="${C.green}"/><rect x="4" y="10" width="16" height="4" rx="1.5" fill="${C.green}"/>`,
  chat: `<path d="M4 5h16v11H10l-4 4v-4H4z" fill="${C.blue}"/><rect x="7" y="8" width="10" height="1.8" fill="#fff"/><rect x="7" y="11.5" width="6" height="1.8" fill="#fff"/>`,
  check: `<circle cx="12" cy="12" r="9" fill="${C.green}"/><path d="M7.5 12.5l3 3 6-6.5" stroke="#fff" stroke-width="2.2" fill="none"/>`,
  warn: `<path d="M12 3l10 18H2z" fill="${C.yellow}"/><rect x="11" y="9" width="2" height="6" fill="#7A4B00"/><rect x="11" y="16.5" width="2" height="2" fill="#7A4B00"/>`,
  file: `<path d="M5 3h10l4 4v14H5z" fill="${C.blue}"/><path d="M15 3v4h4z" fill="#9DB9F0"/>`,
  cal: `<rect x="3" y="5" width="18" height="16" rx="2" fill="${C.teal}"/><rect x="3" y="5" width="18" height="5" fill="${C.orange}"/><rect x="7" y="13" width="3" height="3" fill="#fff"/><rect x="13" y="13" width="3" height="3" fill="#fff"/>`,
};
const ic = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const nb = (n) => `<i class="nb" aria-label="Note ${n}">${n}</i>`;
const pl = (k, t) => `<span class="pl ${k}">${t}</span>`;
const neu = (h, x = '') => `<div class="new ${x}"><span class="newtag">NEW</span>${h}</div>`;
const part = (h, x = '') => `<div class="part ${x}"><span class="parttag">PARTIAL</span>${h}</div>`;
const smp = `<span class="pl smp" title="Synthetic sample">SAMPLE</span>`;
const btn = (t, k = '') => `<button type="button" class="b ${k}">${t}</button>`;
const fld = (l, v, o = {}) => `<label class="fld ${o.w || ''}${o.err ? ' err' : ''}"><span>${l}${o.tag ? ' ' + o.tag : ''}</span><b class="inp${o.ro ? ' ro' : ''}">${v}</b>${o.hint ? `<em>${o.hint}</em>` : ''}${o.err ? `<em class="er">${o.err}</em>` : ''}</label>`;
const seg = (items, on) => `<span class="sg" role="group">${items.map((t, i) => `<span class="${[].concat(on).includes(i) ? "on" : ""}">${t}</span>`).join('')}</span>`;
const tbl = (head, rows, o = {}) => `<table class="tb"><thead><tr>${head.map((h, i) => `<th${o.n && o.n.includes(i) ? ' class="n"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${(r.c || r).map((c, i) => `<td${o.n && o.n.includes(i) ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const notes = (l) => `<div class="ns">${l.map((t, i) => `<div class="note"><i class="nb">${i + 1}</i><span>${t}</span></div>`).join('')}</div>`;
const motion = (rows) => `<details class="mo" open><summary>Motion spec</summary>${tbl(['Element', 'What animates', 'Duration and easing', 'Reduced motion'], rows)}</details>`;
const EASE = 'ease <code>cubic-bezier(.22,1,.36,1)</code> (--ease)';

/* ---------- sample ---------- */
const STEPS = ['Identity', 'Dates', 'Calendars', 'Units and format', 'Structure and codes', 'Scope', 'Resources and crews', 'Materials and cost', 'Milestones and contract', 'Baseline and quality'];
const GANTT = [['Mobilise', 0, 4, 1], ['Clear and grub', 3, 6, 1], ['Drainage layout', 8, 7, 0], ['Subgrade', 9, 10, 1], ['Base course', 18, 9, 1], ['Asphalt', 26, 8, 1], ['Markings', 33, 4, 0], ['Handover', 37, 1, 1]];

/* ---------- chrome ---------- */
const win = (inner, o = {}) => {
  const w = o.w || 1528, h = o.h || 860;
  return `<div class="win" style="width:${w}px;height:${h}px"><div class="v"><div class="topw"><img src="assets/c-L-top.png" width="1528" height="80" alt="Real title row and tab row"></div><div class="mid"><div class="railw"><img src="assets/c-L-rail.png" width="25" height="856" alt="Real icon rail"></div><main class="pg">${inner}</main></div><div class="stw"><img src="assets/c-L-status.png" width="1528" height="24" alt="Real status bar"></div></div></div>`;
};
const homeBg = (after) => `<div class="hm"><h4>Home</h4><div class="hmc">Ask Skedy, or drop a schedule here</div><div class="hms"><b>Start from</b><div class="row">
  <span class="sb">${ic('drop', 16)} Import a schedule</span><span class="sb">${ic('plus', 16)} New project</span>${after ? neu(`<span class="sb hi">${ic('wand', 16)} New schedule</span>`, 'inl') : ''}<span class="sb">${ic('chat', 16)} Build with Skedy</span></div></div>
  <div class="hmr"><i></i><i></i><i></i></div></div>`;
const modal = (dlg) => `<div class="scrim"></div><div class="dlgwrap">${dlg}</div>`;
const rail = (cur, done = [], skipped = []) => `<nav class="wr" aria-label="Steps"><div class="wrd">${ic('drop', 14)} <span>Drop a file</span><em>any step</em></div>${STEPS.map((s, i) => `<div class="ws ${i === cur ? 'cur' : ''} ${done.includes(i) ? 'done' : ''} ${skipped.includes(i) ? 'skip' : ''}"><i>${done.includes(i) ? '&#10003;' : skipped.includes(i) ? '&ndash;' : i + 1}</i><span>${s}</span></div>`).join('')}</nav>`;
const wiz = (o) => `<div class="wiz" role="dialog" aria-modal="true" aria-label="New schedule"><header><b>New schedule</b><span class="stp">${o.stepLabel || ''}</span>${o.sample === false ? '' : smp}<button type="button" class="x" aria-label="Close">&times;</button></header><div class="wb">${o.rail === false ? '' : rail(o.cur ?? 0, o.done, o.skipped)}<section class="wm ${o.anim || ''}">${o.body}</section></div><footer>${o.foot || `${btn('Back')}<span class="fl"></span>${btn('Skip', 'ghost')}${btn('Next', 'p')}`}</footer></div>`;
const qcard = (q) => `<div class="qc"><span class="qn">Question ${q.n} of 10</span><h3>${q.title}</h3><p class="why"><b>What this changes</b> ${q.why}</p>${q.body}<div class="meta"><span class="chip">Pack default: ${q.def || 'Road'}</span><span class="chip sp">Spider: ${q.spider}</span>${q.extra || ''}</div></div>`;

/* ---------- question set (data) ---------- */
const Q = [
  { n: 1, title: 'Name the project and pick the industry pack', why: 'Project name, code and the pack that supplies WBS, activities, logic, resources and calendar defaults.', spider: 'Project card: Name, Code', body: `<div class="g2">${fld('Project name', '1 km road, sample')}${fld('Code', 'RD-001')}${fld('Owner (kept on this device)', 'Sample owner')}${fld('Industry pack', seg(['Building', 'Road', 'Bridge', 'Pipeline', 'Offshore T&amp;I', '7 more'], 1))}</div>` },
  { n: 2, title: 'When does it start?', why: 'Day 0 of the engine grid, the data date (status line) and the optional finish target used for the float check.', spider: 'Project card: Start, Data date', body: `<div class="g3">${fld('Start date (day 0)', '2026-01-05', { hint: 'Monday, a work day on the project calendar' })}${fld('Data date', '2026-01-05', { hint: 'Same as start for a new schedule' })}${fld('Finish target (optional)', '&mdash;')}</div>` },
  { n: 3, title: 'Which calendars apply?', why: 'Work days and hours per day for every activity; a resource on its own calendar only works on that calendar.', spider: 'Calendars; Resource calendar', def: '6 days, 8 h', body: '' },
  { n: 4, title: 'Units and format', why: 'Currency, date format and language of every screen and export. Durations stay integer working days on the engine grid.', spider: 'Project card: Currency, Units', body: `<div class="g3">${fld('Duration unit', 'Working days', { ro: true, hint: 'Fixed by the engine grid' })}${fld('Currency', 'USD')}${fld('Date format', 'yyyy-mm-dd')}${fld('Language', seg(['English', 'Bahasa Indonesia'], 0))}</div>` },
  { n: 5, title: 'WBS, phases and activity codes', why: 'The WBS tree, the activity ID pattern and the code columns you can group and filter by.', spider: 'WBS; Activity codes', body: `<div class="g2"><div class="tree"><b>RD</b><div>1 Mobilisation</div><div>2 Earthworks</div><div>3 Drainage</div><div>4 Pavement</div><div>5 Finishing</div></div><div>${fld('WBS code mask', 'RD.##.##')}${fld('Activity ID', 'A + step 10')}${fld('Activity codes', seg(['Area', 'Responsible', 'Phase', '+ Add'], 2))}</div></div>` },
  { n: 6, title: 'Scope of this road', why: 'The pack parameters that size the activity list and the quantities.', spider: 'Volume, Unit', body: `<div class="g3">${fld('Length', '1 km')}${fld('Width', '7 m')}${fld('Pavement layers', '3')}</div>` },
  { n: 7, title: 'Resources and crews', why: 'Who does the work: counts, rates and multi-skill crews. Levelling stays off until you switch it on.', spider: 'Resources, Teams, Cost', body: '' },
  { n: 8, title: 'Materials and cost', why: 'Material quantities and prices, fixed cost and cost centres that feed the cost columns.', spider: 'Materials; Costs', body: `${tbl(['Material', 'Unit', 'Quantity', 'Unit cost'], [['Aggregate base', 't', '6,000', '18'], ['Asphalt mix', 't', '1,800', '95'], ['Culvert pipe', 'm', '120', '140']], { n: [2, 3] })}<div class="g3">${fld('Fixed cost', 'Site set-up, 40,000')}${fld('Cost centres', 'Civil, Mechanical')}${fld('Budget (computed)', 'USD 392,000', { ro: true })}</div>` },
  { n: 9, title: 'Milestones and contract dates', why: 'Key dates that become milestones with constraints and, with a contract form, the Liquidated Damages (LD) terms in the Contract tab.', spider: 'Milestones; Constraints', body: `${tbl(['Milestone', 'Date', 'Type'], [['Site handover', '2026-01-05', 'Start'], ['Section complete', '2026-02-27', 'Section'], ['Final completion', '2026-03-13', 'Finish']])}<div class="g3">${fld('Contract form', 'FIDIC-style (standard library)')}${fld('LD rate', '1,000 / day')}${fld('Cap', '10 %')}</div>`, extra: '<span class="chip">Feeds the Contract tab</span>' },
  { n: 10, title: 'Baseline and quality bar', why: 'Whether version 1 is kept as the baseline candidate and which checks run before you Accept.', spider: 'Baseline; Quality', body: `<div class="tgl"><span class="tg on"></span> Keep version 1 as baseline candidate</div><div class="tgl"><span class="tg on"></span> DCMA 14 strict check before Accept</div><div class="tgl"><span class="tg"></span> Activity naming rules</div>` },
];
const qHtml = (i) => qcard(Q[i - 1]);

const calBody = `<div class="g2"><div><b class="sh">Project calendar</b>${fld('Work days', seg(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], [0, 1, 2, 3, 4, 5]).replace(/<span class="on">/, '<span class="on">'), {})}${fld('Hours per day', '8 (08:00 to 16:00)')}${fld('Holidays', 'Indonesia 2026, 16 days', { hint: 'Pick a country list or paste dates' })}</div><div><b class="sh">Calendar per resource</b>${tbl(['Resource', 'Calendar'], [['Grader', 'Project'], ['Paver', 'Paving, Mon to Fri'], ['Night crew', 'Night, 22:00 to 06:00'], ['Dump truck', 'Project']])}${btn('+ Extra calendar (1 of 3)', 'ghost')}</div></div>`;
const resBody = `${tbl(['Resource', 'Type', 'Count', 'Rate / h', 'Calendar'], [['Grader', 'Machine', '2', '48', 'Project'], ['Roller', 'Machine', '2', '40', 'Project'], ['Paver', 'Machine', '1', '95', 'Paving'], ['Dump truck', 'Machine', '4', '32', 'Project'], ['Operator', 'Labour', '8', '14', 'Project']], { n: [2, 3] })}<div class="g2"><div class="crew"><b>Crew: Paving</b><span>Paver 1 + Roller 2 + Operator 3</span><span class="chip">Multi-skill, 1 crew</span></div><div class="tgl"><span class="tg"></span> Level resources after scheduling</div></div>`;
Q[2].body = calBody; Q[6].body = resBody;

/* ---------- boards ---------- */
const B = [];
const board = (id, title, stories, o) => B.push({ id, title, stories, ...o });

// NS01 entry points
board('NS01', 'Entry points', 'NS-S1', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Home</b>Start from has Import, New project, Build with Skedy. Build opens the chat-style builder, a dropped file imports as its own project.</div></div>`),
  after: win(`${homeBg(true)}${neu(`<div class="pp pos1"><b>Projects: Get started</b><div class="row">${btn('Import XER')}${btn('Blank project')}${btn(ic('wand', 14) + ' New schedule', 'p')}</div></div>`)}${neu(`<div class="pp pos2" role="menu"><b>File</b><div>Open&hellip;</div><div class="hi">${ic('wand', 14)} New schedule&hellip; <em>Ctrl+Alt+N</em></div><div>New project</div><div>Import&hellip;</div></div>`)}${neu(`<div class="pp pos3"><b>Import check</b> road_activities.xlsx read, 212 rows<div class="row">${btn('Import as project')}${btn('Use as base for a new schedule', 'p')}</div></div>`)}`),
  notes: ['<b>Home start card</b> New schedule sits first after Import. Same wizard from all four doors.', '<b>Projects start row and File &gt; New</b> add one action each; Start blank and New project stay.', '<b>Home Dropzone import check</b> gets "Use as base for a new schedule"; Import as project keeps today&rsquo;s behaviour (D11).', 'Nothing is removed: Build with Skedy stays and opens the same builder for a quick chat start.'],
  motion: [['Start button', 'Press scales to .97', '.1s ease-out (motion.css)', 'None'], ['File menu', 'Drop 4px and zoom from .95', '.16s cubic-bezier(.16,1,.3,1)', 'Appears at once'], ['Import check row', 'Fade in', '.2s ease-in-out', 'Appears at once']],
});
// NS02 question card
board('NS02', 'Question card in the wizard shell', 'NS-S2', {
  before: win(`${homeBg(false)}${modal(`<div class="wiz old" role="dialog"><header><b>Schedule builder</b><button type="button" class="x" aria-label="Close">&times;</button></header><div class="old-b"><div class="bub">What type of project is it? (building, road, bridge, plant &hellip;)</div><div class="bub me">road</div><div class="bub">Where is it?</div><div class="inp">Type your answer</div></div><footer>${btn('Skip', 'ghost')}${btn('Generate', 'p')}</footer></div>`)}`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Step 1 of 10', cur: 0, anim: 'enter', body: qHtml(1) }))}`),
  notes: ['<b>One question per screen</b> with the answer in the middle. The step rail on the left shows done, current and skipped.', '<b>What this changes</b> line under each question names the effect; the Spider chip names the Spider project card field it maps to.', '<b>Pack default</b> chip: every field already holds a sensible value, so Next with no typing is valid.', '<b>Skip</b> keeps the default and marks the step skipped (dash) on the rail. Back keeps every answer.', '<b>Drop a file</b> is always reachable at the top of the rail (D11).'],
  states: `<div class="sts"><div><b>Validation error</b>${fld('Project name', '', { err: 'Name is required. Pack default: Road project' })}</div><div><b>Skipped</b>${pl('neutral', 'Skipped, default kept')}</div><div><b>Keyboard</b> Tab through fields, Enter = Next, Alt+Left = Back, Esc = leave (asks first)</div></div>`,
  motion: [['Wizard dialog', 'Fade, blur 4px, zoom from .9', '.3s cubic-bezier(.16,1,.3,1) (mo-dialog)', 'Appears at once'], ['Question card change', 'Old card fades and slides 12px left, new card enters from 12px right', '.32s (--dur-slow) --ease, exit .14s', 'Cross-fade removed, instant swap, focus moves to the title'], ['Step rail dot', 'Fills accent and ticks', '.2s (--dur-base)', 'Instant'], ['Skip / Next press', 'Scale .97', '.1s ease-out', 'None']],
});
// NS03 calendars
board('NS03', 'Calendars including per resource', 'NS-S2 Q3', {
  before: win(`${homeBg(false)}${modal(`<div class="wiz old" role="dialog"><header><b>Schedule builder</b><button type="button" class="x" aria-label="Close">&times;</button></header><div class="old-b"><div class="bub">Working calendar: 5, 6 or 7 working days a week?</div><div class="bub me">6</div></div><footer>${btn('Skip', 'ghost')}${btn('Next', 'p')}</footer></div>`)}`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Step 3 of 10', cur: 2, done: [0, 1], body: qHtml(3), anim: 'enter' }))}`),
  notes: ['<b>Today</b> only one number is asked (5, 6 or 7 days). No hours, holidays or resource calendars.', '<b>Project calendar</b> work days, hours and a holiday list in one place.', '<b>Per resource</b> table assigns a calendar to each resource; up to 3 extra calendars (PRD NS-S2).'],
  motion: [['Seg control', 'Selected pill slides', '.2s --ease', 'Instant'], ['Extra calendar row', 'Height grows, fades in', '.2s --ease', 'Instant']],
});
// NS04 resources and crews
board('NS04', 'Resources and crews', 'NS-S2 Q7', {
  before: win(`${homeBg(false)}${modal(`<div class="wiz old" role="dialog"><header><b>Schedule builder</b><button type="button" class="x" aria-label="Close">&times;</button></header><div class="old-b"><div class="bub">How much detail should the schedule have?</div><div class="bub me">normal</div></div><footer>${btn('Generate', 'p')}</footer></div>`)}`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Step 7 of 10', cur: 6, done: [0, 1, 2, 3, 4, 5], body: qHtml(7), anim: 'enter' }))}`),
  notes: ['<b>Today</b> no resource question; resources come from the pack silently.', '<b>Counts and rates</b> editable per resource, calendar column ties to question 3.', '<b>Crews</b> are multi-skill, as Spider teams. Levelling is off by default.'],
  motion: [['Row add', 'Fade and drop 4px', '.16s (menu)', 'Instant']],
});
// NS05 gallery
board('NS05', 'The remaining questions', 'NS-S2 Q2, Q4, Q5, Q6, Q8, Q9, Q10', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Today</b>Questions: describe, type, location, start, calendar, milestones, exclude, detail. No units, WBS mask, codes, materials, cost or baseline question.</div></div>`),
  after: win(`<div class="gal">${[2, 4, 5, 6, 8, 9, 10].map(qHtml).join('')}</div>`, { h: 1420 }),
  notes: ['Ten questions in all. Materials and cost, activity codes, baseline and data date are added by the owner brief (D8); PRD NS-S2 list to be updated.', 'Milestones and contract form feed the Contract tab (F189).', 'Every card keeps Pack default, Spider field and the what-changes line.'],
  motion: [['Card', 'Same enter as NS02', '.32s --ease', 'Instant']],
});
// NS06 thinking
board('NS06', 'Thinking state', 'NS-S2, NS-S9', {
  before: win(`${homeBg(false)}${modal(`<div class="wiz old" role="dialog"><header><b>Schedule builder</b><button type="button" class="x" aria-label="Close">&times;</button></header><div class="old-b"><div class="bub">Generating with the rule model&hellip;</div></div></div>`)}`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Applying answers', cur: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8], rail: true, foot: `<span class="fl"></span>${btn('Cancel')}`, body: `<div class="qc think anim"><h3>Applying your answers</h3><p class="why">Nothing is written until you Accept.</p><ul class="steps"><li class="d">${ic('check', 14)} Road pack loaded</li><li class="d">${ic('check', 14)} WBS: 5 phases</li><li class="d">${ic('check', 14)} 42 activities linked</li><li class="a"><i class="dots"><i></i><i></i><i></i></i> Assigning 6 resources</li><li class="w">Scheduling (CPM)</li></ul><div class="skl"><i></i><i></i><i></i></div></div>` }))}`),
  notes: ['<b>Steps tick off</b> as the pure core reports them, so the wait is explained.', '<b>Cancel</b> is always available; no partial write.', 'Under reduced motion the dots become the word "Working&hellip;".'],
  motion: [['Thinking dots', 'Three dots pulse in turn', '1.2s loop, 150ms stagger (agPulse rhythm)', 'Static text "Working"'], ['Step tick', 'Check scales in', '.2s (--dur-base)', 'Instant'], ['Skeleton', 'Shimmer sweep', '1.4s loop', 'Static grey']],
});
// NS07 drop-in
board('NS07', 'Drop-in step', 'NS-S4', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Home Dropzone</b>A dropped file imports as its own project (preview first). The builder never sees it.</div></div>`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Drop a file', cur: -1, rail: true, foot: `${btn('Back')}<span class="fl"></span>${btn('Skip, answer questions', 'ghost')}${btn('Next', 'p', )}`, anim: 'enter', body: `<div class="qc"><h3>Drop data you already have</h3><p class="why"><b>What this changes</b> Fills answers from your file and asks only what is missing.</p><div class="dzs"><div class="dz idle"><b>Drop a schedule here</b> or browse<small>Excel, CSV, XER, P6 XML, MS Project XML, Spider &middot; up to 50 MB</small></div><div class="dz over"><b>Release to read 1 file</b><small>Accent border, zone grows 1%</small></div><div class="dz get"><div class="frow">${ic('sheet', 18)} <b>road_activities.xlsx</b><em>38 KB</em></div><span class="bar"><i style="width:64%"></i></span><small>Reading sheet "Activities": 212 rows</small></div></div><p class="why">${pl('neutral', 'Scope document (PDF)')} not in v1.</p></div>` }))}`),
  notes: ['<b>Idle, drag over, receiving</b> shown side by side; the same zone changes state.', '<b>One file at a time</b>, same rule and messages as the Home Dropzone.', '<b>Progress row</b> shows the sheet being read. Cancel leaves the wizard as it was.'],
  motion: [['Drop zone drag over', 'Border to accent, scale 1.01, tint', '.14s (--dur-fast) --ease', 'Border and tint change only, no scale'], ['File row', 'Slides in 8px and fades', '.2s --ease', 'Instant'], ['Progress bar', 'Width eases to value', '.3s ease-out', 'Percent text only']],
});
// NS08 mapping
board('NS08', 'Mapping preview and filled answers', 'NS-S4', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Today</b>Excel import has its own field-mapping step (io/fieldXlsx.js); it opens a separate project and fills no answers.</div></div>`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Drop a file: mapping', cur: -1, foot: `${btn('Back')}<span class="fl"></span>${btn('Continue: 2 questions left', 'p')}`, body: `<div class="g2 map"><div><b class="sh">Columns in road_activities.xlsx ${pl('ok', 'Learned mapping')}</b>${tbl(['File column', 'Maps to', 'Sample', ''], [['ID', 'Activity ID', 'A1010', pl('ok', 'OK')], ['Task', 'Name', 'Clear and grub', pl('ok', 'OK')], ['Days', 'Duration (wd)', '6', pl('ok', 'OK')], ['Pred', 'Predecessors', 'A1000FS', pl('ok', 'OK')], ['Phase', 'WBS', 'Earthworks', pl('ok', 'OK')], ['Crew', 'Resource', 'Grader', pl('warn', 'Check')], ['Notes', '(ignored)', '&mdash;', pl('neutral', 'Skip')]])}</div><div><b class="sh">Answers filled from the file</b><ul class="ans"><li>${ic('check', 14)} Start date 2026-01-05 <em>earliest start</em></li><li>${ic('check', 14)} Structure: 5 phases <em>Phase column</em></li><li>${ic('check', 14)} Resources: 4 <em>Crew column</em></li><li>${ic('check', 14)} Calendar 6 days <em>file calendar</em></li></ul><b class="sh">Still asked</b><ul class="ans ask"><li>Holidays</li><li>Contract form</li></ul></div></div>` }))}`),
  notes: ['<b>Mapping table</b> reuses importMapping; a learned mapping is shown and can be changed.', '<b>Filled answers</b> say where each value came from.', '<b>Still asked</b> lists only what the file could not answer.'],
  motion: [['Mapping rows', 'Stagger fade in', '.2s each, 30ms stagger, max .6s', 'Instant'], ['Answer ticks', 'Check scales in', '.2s', 'Instant']],
});
// NS09 merge
board('NS09', 'Merge review', 'NS-S4, NS-S5', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Today</b>No merge: a file replaces nothing and is added as a new project.</div></div>`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Review before write', cur: -1, foot: `${btn('Back')}<span class="fl"></span>${btn('Build schedule', 'p')}`, body: `<div class="tiles"><div class="t ok"><b>31</b>Matched</div><div class="t"><b>9</b>Added</div><div class="t"><b>6</b>Kept from template</div><div class="t"><b>0</b>Dropped</div></div>${tbl(['Row', 'Status', 'Change'], [['A1010 Clear and grub', pl('ok', 'Matched by ID'), 'Duration 8 &rarr; 6 wd'], ['Culvert headwall', pl('neutral', 'Added'), 'Under WBS 3 Drainage'], ['Line marking', pl('warn', 'From template'), 'No match, kept and flagged']])}<div class="g2"><div class="tgl"><span class="tg on"></span> Keep template rows with no match (flagged)</div><div class="tgl"><span class="tg"></span> Fuzzy name match (off by default)</div></div><b class="sh">Assumptions</b><ul class="ans"><li>Calendar 6 days taken from the file</li><li>${ic('warn', 14)} 2 file dates fall on a rest day: reported, not moved</li></ul>` }))}`),
  notes: ['<b>Counts add up</b>: matched + added + kept + dropped equals total rows.', '<b>Match order</b> ID, then WBS and name; fuzzy off by default (D3).', '<b>Nothing is written</b> until the next step is accepted (D2).'],
  motion: [['Count tiles', 'Numbers tick up', '.5s ease-out', 'Final number shown'], ['Table rows', 'Fade in', '.2s, 30ms stagger', 'Instant']],
});
// NS10 result
const gantt = (play) => `<div class="gt ${play ? 'play' : ''}">${GANTT.map((r, i) => `<div class="gr"><span>${r[0]}</span><div class="gl"><i class="${r[3] ? 'crit' : ''}" style="left:${r[1] * 2.4}%;width:${r[2] * 2.4}%;--i:${i}"></i></div></div>`).join('')}</div>`;
board('NS10', 'Result: assemble, check, accept', 'NS-S5, NS-S6, NS-S7', {
  before: win(`${homeBg(false)}${modal(`<div class="wiz old" role="dialog"><header><b>Schedule builder</b><button type="button" class="x" aria-label="Close">&times;</button></header><div class="old-b"><div class="bub"><b>Summary</b> Check the answers, then Generate.</div></div><footer>${btn('Accept: open as new project', 'p')}</footer></div>`)}`),
  after: win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Result', cur: -1, foot: `${btn('Back')}<span class="fl"></span>${btn('Save as&hellip;', 'ghost')}${btn('Undo', 'ghost')}${btn('Accept: open as new project (version 1)', 'p')}`, body: `<div class="g2 res"><div><b class="sh">42 activities, finish 2026-03-13 (CPM)</b>${gantt(true)}</div><div class="dc"><b class="sh">DCMA 14 strict</b><div class="ring"><svg viewBox="0 0 36 36" width="84" height="84" aria-label="12 of 14 checks pass"><circle cx="18" cy="18" r="15" fill="none" stroke="var(--track)" stroke-width="4"/><circle class="arc" cx="18" cy="18" r="15" fill="none" stroke="var(--ok)" stroke-width="4" stroke-dasharray="80.8 94.2" transform="rotate(-90 18 18)"/></svg><b>12 / 14</b></div><ul class="ans"><li>${ic('warn', 14)} Missing logic: 3 activities <a href="#NS10">Open</a></li><li>${ic('warn', 14)} High float: 2 activities <a href="#NS10">Open</a></li></ul></div></div>` }))}`),
  notes: ['<b>Bars draw in</b> row by row as the schedule assembles; the critical path is accent coloured.', '<b>DCMA card</b> shows the strict 14, each finding links to the screen that fixes it.', '<b>Accept</b> is one transaction and one undo step, saved as version 1 (baseline candidate). Save as exports Spider, XER or Excel.'],
  motion: [['Gantt bars', 'Grow from the left (scaleX 0 to 1)', '.5s --ease, 60ms stagger, total at most 1.2s', 'Bars shown complete'], ['DCMA ring', 'Stroke draws', '.6s --ease', 'Ring shown complete'], ['Accept toast', 'Rise 4px and fade', '.12s ease-out (tip)', 'Appears at once']],
});
// NS11 agent chat
board('NS11', 'Agent chat entry', 'NS-S9', {
  before: win(`<div class="chat"><div class="bub me">new schedule for a 12 km pipeline starting 5 Jan</div><div class="bub">I can generate it. ${btn('Build a schedule', 'p')} <small>testid agent-build opens the builder.</small></div></div>`),
  after: win(`<div class="chat"><div class="bub me">new schedule for a 12 km pipeline starting 5 Jan</div><div class="bub">I prefilled the New schedule wizard. Nothing is created until you Accept.<div class="row"><span class="chip">Pack: Pipeline</span><span class="chip">Length: 12 km</span><span class="chip">Start: 2026-01-05</span></div><div class="row">${btn('Open the wizard', 'p')}${btn('Change an answer', 'ghost')}</div></div></div>`),
  notes: ['The chat only prefills (rules path, model optional). The model never writes directly: normalizeArgs then resolveEditIntent.', 'Build a schedule stays available; Open the wizard is the new action.'],
  motion: [['Answer chips', 'Pop in one by one', '.25s spring (mo-pop), 60ms stagger', 'Instant']],
});
// NS12 states
board('NS12', 'Empty and error states', 'A5', {
  before: win(`${homeBg(false)}<div class="calls"><div class="cl"><b>Today</b>An unreadable file shows the import error panel on Home; the builder has no file errors.</div></div>`),
  after: win(`<div class="gal">${[
    ['Unreadable file', 'road_activities.xlsx: no sheet with activity rows. Pick another sheet or file.', btn('Choose another file', 'p')],
    ['File too large', 'The file is over 50 MB. Wizard answers are kept.', btn('Retry', 'ghost')],
    ['No rows matched', '0 of 212 rows matched the template. Rows would all be added under "Imported".', btn('Review mapping') + btn('Add all', 'ghost')],
    ['Logic cycle in file', 'A1040 &rarr; A1050 &rarr; A1040. Nothing is written.', btn('Open the rows', 'p')],
    ['Model offline', 'Rules path only: answers are not prefilled from a sentence.', pl('neutral', 'Rules path')],
    ['Leave the wizard?', 'Your 6 answers are kept as a draft on this device.', btn('Stay', 'p') + btn('Leave', 'ghost')],
    ['First run, empty', 'No "My standard" yet. The pack defaults are used.', btn('Start', 'p')],
  ].map(([t, m, a]) => `<div class="qc"><h3>${pl('bad', '!')} ${t}</h3><p class="why">${m}</p><div class="row">${a}</div></div>`).join('')}</div>`),
  notes: ['Error text is the reader&rsquo;s own text, no partial write, wizard state kept (A5).', 'The leave prompt is the only confirm in the flow.'],
  motion: [['Error panel', 'Fade and drop 4px', '.16s (menu)', 'Appears at once, role=alert']],
});
// NS13 narrow
const narrow = (w) => `<div class="nar" style="width:${w}px"><div class="wiz mini"><header><b>New schedule</b><span class="stp">3/10</span><button type="button" class="x" aria-label="Close">&times;</button></header><div class="prog"><i style="width:30%"></i></div><section class="wm">${qHtml(3).replace(/<div class="g2">/g, '<div class="g1">')}</section><footer>${btn('Back')}<span class="fl"></span>${btn('Next', 'p')}</footer></div></div>`;
board('NS13', 'Narrow widths', 'A6', {
  before: `<div class="nar" style="width:390px"><div class="wiz old mini"><header><b>Schedule builder</b></header><div class="old-b"><div class="bub">Working calendar: 5, 6 or 7 working days a week?</div></div></div></div>`,
  after: `<div class="row top">${narrow(390)}${narrow(1024).replace('class="nar"', 'class="nar wide"')}</div>`,
  notes: ['At 390 px the rail becomes a progress bar and "3/10"; at 1024 px the dialog uses the full width.', 'Targets 44 px, fields stack, nothing scrolls sideways.'],
  motion: [['Progress bar', 'Width eases', '.3s --ease', 'Instant']],
});
// NS14 dark
board('NS14', 'Dark mode', 'A6', {
  before: `<div class="dk" data-local="dark">${win(`${homeBg(false)}`)}</div>`,
  after: `<div class="dk" data-local="dark">${win(`${homeBg(true)}${modal(wiz({ stepLabel: 'Step 7 of 10', cur: 6, done: [0, 1, 2, 3, 4, 5], body: qHtml(7) }))}`)}</div>`,
  notes: ['Dark uses the proposed dark tokens (the app has no dark theme yet); chrome is inverted as an approximation.', 'Accent #2DB3B0 on #171717 and text #F2F2F2 pass AA.'],
  motion: [['All', 'Same as light', 'Same', 'Same']],
});

/* ---------- cover ---------- */
const cover = () => `<section class="cov" id="cover"><div class="ey"><span class="tier">NS-03</span> NEW SCHEDULE WIZARD &middot; DESIGN CANVAS &middot; DRAFT</div><h2>Solvarium New schedule: every screen on the real chrome</h2><p>Standard questions, drop-in data, merge review and a checked result. Each board has Before (today, redrawn from the source strings, not a screenshot) and After. All data is synthetic (a 1 km road after the public Spider demo). PRD: <code>docs/requirements/new-schedule.prd.md</code>. No app code starts until the owner approves.</p>
<table class="cm"><thead><tr><th>Story</th><th>Boards</th></tr></thead><tbody>${[['NS-S1 Entry points', 'NS01'], ['NS-S2 Standard questions', 'NS02, NS03, NS04, NS05, NS06'], ['NS-S4 Drop-in and merge', 'NS07, NS08, NS09'], ['NS-S5/S6/S7 Review, check, export', 'NS09, NS10'], ['NS-S9 Agent door', 'NS11'], ['A5 Errors and A6 widths, dark', 'NS12, NS13, NS14']].map(([a, b]) => `<tr><td>${a}</td><td>${b.split(', ').map((x) => `<a href="#${x}">${x}</a>`).join(' ')}</td></tr>`).join('')}</tbody></table>
<details class="mo" open><summary>Motion tokens used on every board</summary>${tbl(['Token', 'Value', 'Source'], [['--dur-fast / base / slow', '.14s / .2s / .32s', 'app/src/styles.css'], ['--ease', 'cubic-bezier(.22,1,.36,1)', 'app/src/styles.css'], ['Dialog enter', '.3s cubic-bezier(.16,1,.3,1), fade + blur 4px + zoom .9', 'app/src/motion.css mo-dialog'], ['Menu / tooltip', '.16s / .12s', 'motion.css'], ['Tab panel', 'fade .2s ease-in-out', 'motion.css'], ['Press', 'scale .97, .1s', 'motion.css'], ['Exit', 'enter keyframes reversed, .15s ease-in', 'util/motion.js'], ['Reduced motion', 'every animation off, final state at once', 'prefers-reduced-motion; none of motion.css runs']])}<p class="mn">Rule: only opacity, filter and individual translate/scale/transform on bars. Nothing animates layout properties.</p></details></section>`;

const boardHtml = (b) => `<section class="board" id="${b.id}" data-v="after"><div class="hd"><div><span class="tier">${b.id}</span><h3>${b.title}</h3><small>${b.stories}</small></div><div class="ctl"><span class="tg" role="group" aria-label="Before or After"><button type="button" data-v="before" aria-pressed="false">Before</button><button type="button" data-v="after" aria-pressed="true">After</button></span><button type="button" class="rp" aria-label="Replay motion on ${b.id}">Replay</button></div></div>
<div class="fit-in"><div class="bf">${b.before}</div><div class="af">${b.after}${b.states ? neu(b.states, 'stsw') : ''}</div></div>${notes(b.notes)}${motion(b.motion)}</section>`;

const DARKVARS = (c) => { const i = c.indexOf('[data-local=dark]{') + 18; return c.slice(i, c.indexOf('}', i)); };
const CSS0 = `:root{--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--ok-ink:#166534;--warn-ink:#854D0E;--bad-ink:#B91C1C;--ok:#16A34A;--warn:#CA8A04;--bad:#DC2626;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;--warn-soft:#FDF6E3;--warn-line:#EFD9A0;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--note:#171717;--note-t:#FAFAFA;--imgf:none;--seg:rgba(127,127,127,.14);--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04);--shadow-seg:0 0 0 .5px rgba(0,0,0,.12),0 1px 1px rgba(0,0,0,.08);--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--ease:cubic-bezier(.22,1,.36,1);--yellow:#FFC91B;--on-yellow:#171717;--scrim:rgba(0,0,0,.4);--white:#FFFFFF;--amber:#8A5300}
:root[data-theme=dark],[data-local=dark]{color-scheme:dark;--panel:#1A1A1A;--card:#101010;--card-2:#262626;--track:#2E2E2E;--line:#2E2E2E;--line-2:#3A3A3A;--surface:#171717;--accent:#2DB3B0;--accent-2:#4FD1CD;--accent-soft:rgba(45,179,176,.16);--on-accent:#04201F;--accent-ink:#4FD1CD;--text:#F2F2F2;--text-2:#D0D0D0;--muted:#A8A8A8;--ok-ink:#6EE7A0;--warn-ink:#F2C45B;--bad-ink:#FF9A9A;--ok:#34D399;--warn:#F2C45B;--bad:#F87171;--ok-soft:#12281A;--ok-line:#1F4A2E;--warn-soft:#2B2410;--warn-line:#5A4A1A;--bad-soft:#2D1515;--bad-line:#5E2626;--note:#2A2A2A;--note-t:#F2F2F2;--imgf:invert(.92) hue-rotate(180deg);--shadow-win:0 0 0 .5px rgba(255,255,255,.12),0 8px 24px -8px rgba(0,0,0,.6);--shadow-card:0 0 0 1px var(--line)}
[data-local=dark]{background:var(--surface);color:var(--text)}
*{box-sizing:border-box}html{background:var(--card)}body{margin:0;background:var(--card);color:var(--text);font-family:var(--font-sans);font-size:13px;line-height:1.45}
button{font:inherit;color:inherit;cursor:pointer}button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}a{color:var(--accent-ink)}
img{filter:var(--imgf);display:block}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;padding:10px 24px;background:var(--surface);border-bottom:1px solid var(--line-2)}.top h1{margin:0;font-size:15px;font-weight:600}.top nav{display:flex;gap:4px;flex:1;min-width:0;overflow-x:auto}.top nav a{flex:none;padding:3px 8px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:12px}.top nav a:hover{background:var(--card-2);color:var(--text)}
.tg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:var(--seg)}.tg button{height:26px;padding:0 12px;border:0;border-radius:6px;background:transparent;font-size:12px;font-weight:500;color:var(--muted)}.tg button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow-seg)}
.fit{transform-origin:0 0;width:1640px}.cov,.board{width:1640px;padding:40px 56px;display:flex;flex-direction:column;gap:18px;border-top:1px solid var(--line-2)}
.cov h2{margin:0;font-size:30px;line-height:36px;font-weight:600;letter-spacing:-.5px}.cov p:not(.mn){margin:0;color:var(--muted);max-width:980px;font-size:14px}.ey{font-size:12px;color:var(--muted);letter-spacing:.06em}
.tier{display:inline-block;background:var(--text);color:var(--surface);border-radius:4px;padding:1px 7px;font-size:12px;font-weight:600;margin-right:8px}
.hd{display:flex;justify-content:space-between;align-items:flex-end}.hd h3{display:inline;margin:0;font-size:20px;font-weight:600}.hd small{display:block;color:var(--muted);margin-top:4px}.ctl{display:flex;gap:8px}.rp{height:30px;padding:0 12px;border:1px solid var(--line-2);border-radius:8px;background:var(--surface)}
table.cm,.tb{width:100%;border-collapse:collapse}table.cm{background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px}table.cm th,table.cm td{text-align:left;padding:7px 12px;border-bottom:1px solid var(--line)}
.tb th{text-align:left;font-size:12px;color:var(--muted);font-weight:600;padding:5px 8px;border-bottom:1px solid var(--line-2);text-transform:uppercase;letter-spacing:.04em}.tb td{padding:5px 8px;border-bottom:1px solid var(--line)}.tb .n{text-align:right;font-variant-numeric:tabular-nums}
.board[data-v=before] .af,.board[data-v=after] .bf{display:none}
.win{background:var(--surface);box-shadow:var(--shadow-win);border-radius:4px;overflow:hidden;position:relative;flex:none}.v{width:100%;height:100%;display:flex;flex-direction:column}.topw,.stw{flex:none;overflow:hidden}.stw{height:24px}.mid{flex:1;display:flex;min-height:0}.railw{flex:none;width:25px;overflow:hidden;border-right:1px solid var(--line)}.pg{flex:1;position:relative;min-width:0;background:var(--panel);overflow:hidden}
.hm{padding:28px 40px}.hm h4{margin:0 0 12px;font-size:22px;font-weight:600}.hmc{height:70px;border-radius:10px;background:var(--surface);box-shadow:var(--shadow-card);color:var(--muted);padding:14px 16px}.hms{margin:22px 0}.hms b{font-size:12px;color:var(--muted)}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}.sb{display:inline-flex;gap:6px;align-items:center;padding:6px 12px;border:1px solid var(--line-2);border-radius:9px;background:var(--surface);font-weight:600}.sb.hi{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink)}.hmr{display:flex;gap:14px}.hmr i{flex:1;height:110px;border-radius:10px;background:var(--surface);box-shadow:var(--shadow-card)}
.calls{position:absolute;left:40px;bottom:40px;max-width:520px}.cl{background:var(--note);color:var(--note-t);padding:10px 14px;border-radius:8px}.cl b{display:block}
.new,.part{position:relative;outline:2px solid var(--yellow);outline-offset:2px;border-radius:6px}.part{outline:2px dashed var(--amber)}.new.inl{display:inline-block}.newtag,.parttag{position:absolute;top:-10px;left:-4px;font-size:12px;font-weight:700;background:var(--yellow);color:var(--on-yellow);padding:0 4px;border-radius:3px;z-index:3}.parttag{background:var(--amber);color:var(--white)}
.pp{position:absolute;background:var(--surface);box-shadow:var(--shadow-card);border-radius:10px;padding:10px 12px;z-index:5}.pos1{right:48px;top:30px}.pos2{right:48px;top:120px;width:240px}.pos2 div{padding:4px 6px}.pos2 .hi{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}.pos2 em{float:right;color:var(--muted);font-style:normal}.pos3{right:48px;top:250px;width:420px}
.scrim{position:absolute;inset:0;background:var(--scrim);z-index:6}.dlgwrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:7}
.wiz{width:1080px;max-height:700px;background:var(--surface);border-radius:12px;box-shadow:var(--shadow-win);display:flex;flex-direction:column;overflow:hidden}.wiz.old{width:620px}.wiz.mini{width:100%;border-radius:8px}
.wiz header{display:flex;align-items:center;gap:10px;padding:12px 18px;border-bottom:1px solid var(--line-2)}.wiz header b{font-size:15px}.stp{color:var(--muted);flex:1}.x{margin-left:auto;border:0;background:transparent;font-size:22px;color:var(--muted);width:32px;height:32px;border-radius:6px}.wiz header .pl{margin-left:auto}.wiz header .pl+.x{margin-left:0}
.wb{display:flex;min-height:0;flex:1}.wr{width:230px;flex:none;border-right:1px solid var(--line);background:var(--panel);padding:10px;display:flex;flex-direction:column;gap:2px}.wrd{display:flex;align-items:center;gap:6px;padding:7px 8px;border:1px dashed var(--line-2);border-radius:8px;margin-bottom:8px;font-weight:600}.wrd em{margin-left:auto;font-style:normal;color:var(--muted);font-weight:400;font-size:12px}
.ws{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;color:var(--text-2)}.ws i{width:20px;height:20px;border-radius:50%;border:1px solid var(--line-2);display:grid;place-items:center;font-style:normal;font-size:12px;background:var(--surface)}.ws.cur{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}.ws.cur i{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}.ws.done i{background:var(--ok-soft);border-color:var(--ok-line);color:var(--ok-ink)}.ws.skip{color:var(--muted)}
.wm{flex:1;padding:18px 24px;overflow:hidden;min-width:0}.wiz footer{display:flex;gap:8px;align-items:center;padding:12px 18px;border-top:1px solid var(--line-2)}.fl{flex:1}
.b{height:30px;padding:0 14px;border:1px solid var(--line-2);border-radius:9px;background:var(--card);font-weight:600;font-size:12px}.b.p{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:700}.b.ghost{background:transparent;border-color:transparent;color:var(--muted)}
.qc{background:var(--surface);border-radius:10px;padding:4px 0;display:flex;flex-direction:column;gap:12px}.gal .qc{box-shadow:var(--shadow-card);padding:14px 16px}.qn{font-size:12px;color:var(--muted);letter-spacing:.05em;text-transform:uppercase}.qc h3{margin:0;font-size:19px;font-weight:600}.why{margin:0;color:var(--text-2)}.why b{color:var(--accent-ink);margin-right:6px}
.g1,.g2,.g3{display:grid;gap:12px}.g2{grid-template-columns:1fr 1fr}.g3{grid-template-columns:1fr 1fr 1fr}.g1{grid-template-columns:1fr}.gal{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:20px;overflow:hidden;height:100%;align-content:start;background:var(--panel)}
.fld{display:flex;flex-direction:column;gap:3px}.fld>span{font-size:12px;color:var(--muted);font-weight:600}.inp{display:block;min-height:28px;padding:5px 9px;border:1px solid var(--line-2);border-radius:6px;background:var(--surface);font-weight:500}.inp.ro{background:var(--card);color:var(--muted)}.fld em{font-style:normal;color:var(--muted);font-size:12px}.fld .er{color:var(--bad-ink)}.fld.err .inp{border-color:var(--bad)}
.sg{display:inline-flex;gap:2px;flex-wrap:wrap}.sg span{padding:3px 9px;border:1px solid var(--line-2);border-radius:99px;font-weight:500;font-size:12px}.sg .on{background:var(--text);color:var(--surface);border-color:var(--text)}
.meta{display:flex;gap:8px;flex-wrap:wrap}.chip{padding:2px 9px;border-radius:99px;background:var(--card-2);color:var(--text-2);font-size:12px;font-weight:600}.chip.sp{background:var(--accent-soft);color:var(--accent-ink)}
.pl{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--card-2);color:var(--text-2)}.pl.ok{background:var(--ok-soft);color:var(--ok-ink)}.pl.warn{background:var(--warn-soft);color:var(--warn-ink)}.pl.bad{background:var(--bad-soft);color:var(--bad-ink)}.pl.smp{background:var(--card-2);color:var(--muted)}
.tgl{display:flex;gap:8px;align-items:center}.tg.on,.tgl .tg{width:30px;height:18px;border-radius:99px;background:var(--line-2);position:relative;padding:0;display:inline-block}.tgl .tg::after{content:'';position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:var(--white)}.tgl .tg.on{background:var(--accent)}.tgl .tg.on::after{left:14px}
.sh{display:block;margin:0 0 6px;font-size:12px}.tree{background:var(--panel);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:3px}.tree div{padding-left:14px}.crew{display:flex;flex-direction:column;gap:4px;background:var(--panel);padding:10px;border-radius:8px}
.ans{list-style:none;margin:0 0 10px;padding:0;display:flex;flex-direction:column;gap:5px}.ans li{display:flex;gap:6px;align-items:center}.ans em{color:var(--muted);font-style:normal;margin-left:auto;font-size:12px}.ans.ask li{padding:3px 8px;background:var(--warn-soft);color:var(--warn-ink);border-radius:6px}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px}.t{background:var(--card);border-radius:8px;padding:10px;display:flex;flex-direction:column;color:var(--muted)}.t b{font-size:26px;color:var(--text);font-variant-numeric:tabular-nums}.t.ok b{color:var(--ok-ink)}
.dzs{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.dz{border:2px dashed var(--line-2);border-radius:12px;padding:22px 14px;text-align:center;display:flex;flex-direction:column;gap:6px;min-height:150px;justify-content:center}.dz small{color:var(--muted)}.dz.over{border-color:var(--accent);background:var(--accent-soft)}.dz.get{border-style:solid;text-align:left}.frow{display:flex;gap:8px;align-items:center}.frow em{margin-left:auto;font-style:normal;color:var(--muted)}.bar{display:block;height:6px;border-radius:99px;background:var(--track);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent);border-radius:99px}
.steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.steps li{display:flex;gap:8px;align-items:center}.steps .w{color:var(--muted);padding-left:22px}.dots{display:inline-flex;gap:3px;width:14px}.dots i{width:4px;height:4px;border-radius:50%;background:var(--accent)}.skl{display:flex;flex-direction:column;gap:6px}.skl i{height:10px;border-radius:5px;background:var(--card-2)}
.gt{display:flex;flex-direction:column;gap:4px}.gr{display:flex;align-items:center;gap:8px}.gr>span{width:110px;font-size:12px}.gl{flex:1;height:14px;background:var(--panel);border-radius:3px;position:relative}.gl i{position:absolute;top:2px;height:10px;border-radius:2px;background:var(--text-2);transform-origin:left}.gl i.crit{background:var(--accent)}
.ring{position:relative;width:84px;height:84px;margin-bottom:8px}.ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:15px}.dc{background:var(--panel);border-radius:10px;padding:12px}
.chat{width:420px;margin:30px auto;display:flex;flex-direction:column;gap:10px}.bub{background:var(--surface);box-shadow:var(--shadow-card);border-radius:10px;padding:10px 12px}.bub.me{align-self:flex-end;background:var(--accent-soft);color:var(--text)}.old-b{padding:16px 18px;display:flex;flex-direction:column;gap:8px;min-height:180px}.old-b .inp{color:var(--muted)}
.sts{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin-top:14px;padding:12px;background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px}
.nar{background:var(--surface);padding:10px;border-radius:8px;box-shadow:var(--shadow-win)}.nar.wide{width:1024px}.top.row{align-items:flex-start}.prog{height:3px;background:var(--track)}.prog i{display:block;height:100%;background:var(--accent)}
.ns{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:8px 24px}.note{display:flex;gap:8px;align-items:flex-start}.nb{flex:none;width:20px;height:20px;border-radius:50%;background:var(--note);color:var(--note-t);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:600}
.mo{background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px;padding:8px 14px}.mo summary{font-weight:600;cursor:pointer}.mo .mn{margin-top:8px;font-size:12px}
code{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:var(--card-2);padding:0 4px;border-radius:3px}
/* live motion, only when the viewer allows it; the static states above are the reduced-motion result */
@media (prefers-reduced-motion:no-preference){
@keyframes enter{from{opacity:0;translate:12px 0}}@keyframes dlg{from{opacity:0;filter:blur(4px);scale:.9}}@keyframes dot{0%,100%{opacity:.25}50%{opacity:1}}@keyframes shim{0%{opacity:.5}50%{opacity:1}100%{opacity:.5}}@keyframes grow{from{transform:scaleX(0)}}@keyframes ring{from{stroke-dashoffset:94.2}to{stroke-dashoffset:13.4}}
.play .wiz,.play .wiz.old{animation:dlg .3s cubic-bezier(.16,1,.3,1)}.play .wm.enter{animation:enter .32s var(--ease)}
.play .dots i{animation:dot 1.2s ease-in-out infinite}.play .dots i:nth-child(2){animation-delay:.15s}.play .dots i:nth-child(3){animation-delay:.3s}.play .skl i{animation:shim 1.4s ease-in-out infinite}
.play .gl i{animation:grow .5s var(--ease) both;animation-delay:calc(var(--i)*60ms)}.play .arc{stroke-dasharray:94.2;animation:ring .6s var(--ease) both}.play .dz.over{animation:dlg .14s var(--ease)}
.b,.sb{transition:scale .1s ease-out}.b:active{scale:.97}}
@media (prefers-reduced-motion:reduce){.dots i{opacity:1}}`;

const CSS = CSS0 + `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${DARKVARS(CSS0)}}}`;
const JS = `(function(){var fit=document.querySelector('.fit'),sp=document.getElementById('sp');function rs(){var s=Math.min(1,innerWidth/1640);fit.style.transform='scale('+s+')';sp.style.height=fit.offsetHeight*s+'px'}addEventListener('resize',rs);addEventListener('load',rs);rs();
document.querySelectorAll('.board').forEach(function(b){b.querySelectorAll('.ctl [data-v]').forEach(function(x){x.onclick=function(){b.dataset.v=x.dataset.v;b.querySelectorAll('.ctl [data-v]').forEach(function(y){y.setAttribute('aria-pressed',String(y===x))});rs()}});
var rp=b.querySelector('.rp');rp.onclick=function(){b.classList.remove('play');void b.offsetWidth;b.classList.add('play')}});
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)e.target.classList.add('play')})},{threshold:.2});document.querySelectorAll('.board').forEach(function(b){io.observe(b)});
document.querySelectorAll('.tgt [data-t]').forEach(function(x){x.onclick=function(){document.documentElement.dataset.theme=x.dataset.t;document.querySelectorAll('.tgt [data-t]').forEach(function(y){y.setAttribute('aria-pressed',String(y===x))})}});
})();`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>New schedule canvas</title><meta name="description" content="Design canvas of every New schedule wizard screen on the Solvarium chrome, Before and After."><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"><style>${CSS}</style></head><body>
<div class="top"><h1>New schedule canvas</h1><nav aria-label="Boards"><a href="#cover">Cover</a>${B.map((b) => `<a href="#${b.id}">${b.id}</a>`).join('')}</nav><span class="tg tgt" role="group" aria-label="Theme"><button type="button" data-t="light" aria-pressed="true">Light</button><button type="button" data-t="dark" aria-pressed="false">Dark</button></span></div>
<div id="sp"><div class="fit">${cover()}${B.map(boardHtml).join('')}</div></div><script>${JS}</script></body></html>`;
writeFileSync(OUT, html);
console.log('wrote', OUT, Math.round(html.length / 1024) + ' KB', B.length + ' boards');
// Artifact publish copy: the Artifact tool wraps the page in its own skeleton, so it takes a fragment (title, link, style, content, script).
const SCRATCH = process.argv[2];
if (SCRATCH) {
  const frag = html.replace(/^<!doctype html><html lang="en"><head>/, '').replace(/<meta charset="utf-8"><meta name="viewport"[^>]*>/, '').replace('</head><body>', '').replace(/<\/body><\/html>$/, '');
  writeFileSync(SCRATCH + '/new-schedule-canvas.html', frag);
}
