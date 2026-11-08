// Writes docs/design/contract-canvas/index.html: the Contract tab design canvas (CT-02). Design source, not app code.
// Real chrome = screenshots in assets/ (copied from home-tab-canvas). All data is a synthetic sample and says so on the boards.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const OUT = fileURLToPath(new URL('index.html', import.meta.url));

/* ---------- small helpers ---------- */
const C = { teal: '#0A7473', blue: '#2F6FDE', orange: '#E8890C', red: '#DC2626', green: '#16A34A', yellow: '#F2B705', grey: '#8A8F98' };
// Multi-colour filled icons (owner rule: ribbon icons never stroke-only).
const ICON = {
  agree: `<path d="M5 3h10l4 4v14H5z" fill="${C.blue}"/><path d="M15 3v4h4z" fill="#9DB9F0"/><rect x="8" y="10" width="8" height="1.6" fill="#fff"/><rect x="8" y="13.5" width="8" height="1.6" fill="#fff"/><path d="M14 20l6-6 2 2-6 6h-2z" fill="${C.orange}"/>`,
  form: `<rect x="11" y="3" width="2" height="16" fill="${C.grey}"/><rect x="5" y="19" width="14" height="2.4" rx="1" fill="${C.teal}"/><path d="M3 9l3-6 3 6z" fill="${C.orange}"/><path d="M15 9l3-6 3 6z" fill="${C.orange}"/><rect x="3" y="9" width="6" height="1.6" fill="${C.orange}"/><rect x="15" y="9" width="6" height="1.6" fill="${C.orange}"/>`,
  flag: `<rect x="5" y="3" width="2" height="18" fill="${C.grey}"/><path d="M7 4h12l-3 4.5 3 4.5H7z" fill="${C.red}"/>`,
  coin: `<ellipse cx="12" cy="7" rx="8" ry="3.5" fill="${C.yellow}"/><path d="M4 7v5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5V7c0 2-3.6 3.5-8 3.5S4 9 4 7z" fill="#D99A00"/><path d="M4 12v5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5v-5c0 2-3.6 3.5-8 3.5S4 14 4 12z" fill="#B67F00"/>`,
  grid: `<rect x="3" y="4" width="8" height="7" rx="1.5" fill="${C.teal}"/><rect x="13" y="4" width="8" height="7" rx="1.5" fill="${C.blue}"/><rect x="3" y="13" width="8" height="7" rx="1.5" fill="${C.orange}"/><rect x="13" y="13" width="8" height="7" rx="1.5" fill="${C.green}"/>`,
  check: `<rect x="4" y="3" width="16" height="18" rx="2.5" fill="${C.teal}"/><path d="M7.5 9l1.8 1.8L12.5 7.5" stroke="#fff" stroke-width="1.8" fill="none"/><path d="M7.5 15l1.8 1.8L12.5 13.5" stroke="#fff" stroke-width="1.8" fill="none"/><rect x="14" y="8.5" width="3.5" height="1.6" fill="#fff"/><rect x="14" y="14.5" width="3.5" height="1.6" fill="#fff"/>`,
  gauge: `<path d="M3 17a9 9 0 0118 0z" fill="${C.green}"/><path d="M12 17l5-7" stroke="#1F2937" stroke-width="2" /><path d="M16 9a9 9 0 015 8h-5z" fill="${C.red}"/><circle cx="12" cy="17" r="2.2" fill="#1F2937"/>`,
  bell: `<path d="M12 3a6 6 0 016 6v4l2 3H4l2-3V9a6 6 0 016-6z" fill="${C.yellow}"/><circle cx="12" cy="19.5" r="2.2" fill="${C.orange}"/>`,
  clock: `<circle cx="12" cy="12" r="9" fill="${C.blue}"/><circle cx="12" cy="12" r="6.6" fill="#fff"/><path d="M12 7.5V12l3 2" stroke="${C.orange}" stroke-width="2" fill="none"/>`,
  down: `<rect x="4" y="17" width="16" height="3.5" rx="1.5" fill="${C.teal}"/><path d="M12 3v9" stroke="${C.blue}" stroke-width="3"/><path d="M7 10l5 6 5-6z" fill="${C.blue}"/>`,
  tia: `<path d="M3 20h18" stroke="${C.grey}" stroke-width="2"/><rect x="5" y="11" width="3.5" height="9" fill="${C.teal}"/><rect x="10.5" y="6" width="3.5" height="14" fill="${C.orange}"/><rect x="16" y="9" width="3.5" height="11" fill="${C.blue}"/>`,
  plus: `<rect x="10" y="4" width="4" height="16" rx="1.5" fill="${C.green}"/><rect x="4" y="10" width="16" height="4" rx="1.5" fill="${C.green}"/>`,
  warn: `<path d="M12 3l10 18H2z" fill="${C.yellow}"/><rect x="11" y="9" width="2" height="6" fill="#7A4B00"/><rect x="11" y="16.5" width="2" height="2" fill="#7A4B00"/>`,
};
const ic = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const nb = (n) => `<i class="nb" aria-label="Note ${n}">${n}</i>`;
const pill = (k, t) => `<span class="pl ${k}">${t}</span>`;
const neu = (h, extra = '') => `<div class="new ${extra}"><span class="newtag">NEW</span>${h}</div>`;
const part = (h, extra = '') => `<div class="part ${extra}"><span class="parttag">PARTIAL</span>${h}</div>`;
const sample = `<span class="pl smp" title="Synthetic sample, not a client contract">SAMPLE</span>`;
const fld = (l, v, o = {}) => `<label class="fld${o.w ? ' ' + o.w : ''}"><span>${l}${o.tag ? ' ' + o.tag : ''}</span><b class="inp${o.ro ? ' ro' : ''}">${v}</b>${o.hint ? `<em>${o.hint}</em>` : ''}</label>`;
const tbl = (head, rows, o = {}) => `<table class="tb${o.cls ? ' ' + o.cls : ''}"><thead><tr>${head.map((h, i) => `<th${o.num && o.num.includes(i) ? ' class="n"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${(r.c || r).map((c, i) => `<td${o.num && o.num.includes(i) ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const btn = (t, k = '') => `<button type="button" class="b ${k}">${t}</button>`;
const bar = (p, k = '') => `<span class="bar ${k}"><i style="width:${Math.min(100, p)}%"></i></span>`;
const fmt = (n) => n.toLocaleString('en-US');

/* ---------- synthetic sample (one project across all boards) ---------- */
const PRICE = 48500000, CAP = PRICE * 0.1;
const MS = [ // id, name, type, cd, revised, act, rate, unit, forecast, lateWd, ref
  ['MS1', 'Site handover', 'Key date', '2024-09-02', '2024-09-02', 'A1010', 0, '', '2024-09-02', 0, null],
  ['MS2', 'Utilities section complete', 'Section', '2025-02-14', '2025-02-14', 'A2480', 12000, 'day', '2025-02-19', 3, 'Art 8 · cl 8.8 · p 41'],
  ['MS3', 'Mechanical completion', 'Completion', '2025-05-30', '2025-06-06', 'A3960', 25000, 'day', '2025-06-26', 14, 'Exh C · cl 3.2 · p 7'],
  ['MS4', 'Final completion', 'Completion', '2025-08-29', '2025-08-29', 'A5200', 40000, 'day', '2025-09-26', 20, 'Contract Data · cl 8.8 · p 12'],
  ['MS5', 'Performance test passed', 'Key date', '2025-07-18', '2025-07-18', 'A4710', 9000, 'week', '2025-08-08', 3, null],
];
const exp = (m) => (m[10] ? m[9] * m[6] : 0);
const TOTAL = MS.reduce((s, m) => s + exp(m), 0); // 36,000 + 350,000 + 800,000
const PCT = ((TOTAL / CAP) * 100).toFixed(1);

/* ---------- chrome ---------- */
const TABS = [['agreement', 'Agreement'], ['milestones', 'Milestones + LD'], ['exa', 'Exhibit A'], ['exc', 'Exhibit C'], ['exposure', 'Exposure'], ['notices', 'Notices + EoT']];
const ribbon = () => {
  const bigBtn = (i, t) => `<div class="rbig">${ic(i, 30)}<span>${t}</span></div>`;
  const sm = (i, t) => `<div class="rsm">${ic(i, 16)}<span>${t}</span></div>`;
  const g = (name, body) => `<div class="rg"><div class="rgb">${body}</div><div class="rgn">${name}</div></div>`;
  return `<div class="rib" aria-label="Contract ribbon, proposed">${g('Agreement', bigBtn('agree', 'Create<br>agreement') + `<div class="rcol">${sm('form', 'Form')}${sm('coin', 'LD terms')}</div>`)}${g('Exhibits', `<div class="rcol">${sm('grid', 'Exhibit A')}${sm('check', 'Exhibit C')}</div>`)}${g('Schedule link', bigBtn('flag', 'Milestones<br>+ LD') + `<div class="rcol">${sm('gauge', 'Exposure')}${sm('tia', 'Assess in TIA')}</div>`)}${g('Notices', bigBtn('bell', 'New<br>notice') + `<div class="rcol">${sm('clock', 'EoT register')}${sm('warn', 'Barred')}</div>`)}${g('Export', bigBtn('down', 'Export<br>sheets'))}</div>`;
};
const subnav = (active, o = {}) => `<div class="sn" role="tablist" aria-label="Contract sections">${TABS.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === active}" class="${k === active ? 'on' : ''}">${t}</button>`).join('')}<span class="sp"></span>${o.right ?? `<span class="chip">Form: FIDIC Yellow 2017 · typical, change it</span>${sample}`}</div>`;
const notesStrip = (list) => `<div class="ns">${list.map((t, i) => `<div class="note"><i class="nb">${i + 1}</i><span>${t}</span></div>`).join('')}</div>`;
const winFrame = (inner, o = {}) => {
  const w = o.w || 1528, h = o.h || 860, narrow = w < 700;
  return `<div class="win" style="width:${w}px;height:${h}px"><div class="v"><div class="topw" style="height:80px"><img src="assets/c-L-top.png" width="1528" height="80" alt="Real title row and tab row"></div>${o.tabnote === false ? '' : `<i class="nb tabnb" style="left:798px;top:40px" title="Contract tab goes here">T</i>`}${o.ribbon === false ? '' : neu(ribbon(), 'ribw')}<div class="mid"><div class="railw"><img src="assets/c-L-rail.png" width="25" height="856" alt="Real icon rail"></div><main class="pg${narrow ? ' nar' : ''}">${inner}</main></div><div class="stw"><img src="assets/${o.st || 'c-L-status'}.png" width="1528" height="24" alt="Real status bar"></div></div></div>`;
};
const page = (active, body, notes, o = {}) => winFrame(`${neu(subnav(active, o))}<div class="bd">${body}</div>${notesStrip(notes)}`, o);

/* ---------- screens ---------- */
const kpi = (l, v, s, k = '') => `<div class="kpi ${k}"><span>${l}</span><b>${v}</b><em>${s}</em></div>`;
const msRows = (o = {}) => MS.map((m) => {
  const draft = m[6] && !m[10];
  const rev = m[3] !== m[4] ? `${m[4]} <small>+5 wd, EOT-01</small>` : m[4];
  return { cls: draft ? 'dr' : '', c: [`<b>${m[0]}</b>`, m[1], m[2], m[3], rev, `<code>${m[5]}</code>`, m[6] ? fmt(m[6]) : '—', m[7] || '—', m[6] ? 'Agreement 10 %' : '—', m[10] ? m[10] : (m[6] ? `<span class="miss">exhibit · clause · page missing</span>` : '—'), m[6] ? (draft ? pill('warn', 'DRAFT: no figure') : pill('ok', 'LD active')) : pill('mut', 'No LD')] };
});
const MSHEAD = ['ID', 'Milestone', 'Type', 'Contract date', 'Revised date', 'Activity', 'LD rate', 'Unit', 'Cap', 'Exhibit · clause · page', 'Status'];

const overview = (ex = '') => page('agreement', `
  <div class="ctx"><span><b>Project</b> Riverside Depot, sample scenario</span><span><b>Data date</b> 2025-01-31</span><span><b>Contract calendar</b> 5-day week (sample)</span>${part(`<span class="scn">Scenario ▾ <b>Base</b> · 2 saved</span>`)}</div>
  <div class="kg">${kpi('Contract position', pill('warn', 'LATE') + ' 3 of 4 dated milestones', 'forecast vs revised date, working days')}${kpi('LD exposure now', fmt(TOTAL) + ' USD', `${PCT} % of cap ${fmt(CAP)} ${nb(1)}`, 'hot')}${kpi('Notices', '1 due soon · 1 barred', 'next due 2025-02-07 (EV-02)')}${kpi('Exhibit C', '6 pass · 2 fail · 2 manual', 'recovery plan trigger hit')}</div>
  <div class="cards">${['Agreement|Form, parties, price, key dates, exhibit index|agree', 'Milestones + LD|5 milestones, 1 draft rate left out of every figure|flag', 'Exhibit A|5 scope packages from the pack template, 1 unlinked WBS|grid', 'Exhibit C|10 requirements, checked against the live schedule|check', 'Exposure|Now, per update period, per scenario|gauge', 'Notices + EoT|3 events, 1 EoT granted, 1 pending|bell'].map((c) => { const [t, d, i] = c.split('|'); return `<div class="sc"><span class="ico">${ic(i, 26)}</span><div><b>${t}</b><p>${d}</p></div><span class="go">Open</span></div>`; }).join('')}</div>
  ${ex}`, [
  '<b>Open a section card</b> or a sub-nav tab: the body swaps in place, the ribbon stays, and the last section is remembered per project.',
  '<b>Scenario ▾</b> reads the existing saved scenarios: pick one and every figure on every section recomputes for it. Nothing is stored on the scenario.',
  '<b>Tab row</b> (marker T): the Contract tab sits after Assure in the real tab row; the row shifts by one tab. Group and F number are open owner decisions.']);

const exportMenu = `<div class="pop" style="right:40px;top:96px"><b>Export</b><button type="button">Agreement + milestone + LD sheet (.xlsx)</button><button type="button">Exhibit C checklist (.xlsx)</button><button type="button">Notice register (.csv)</button><small>Uses the existing export centre. Drafts are listed, never summed.</small></div>`;

const agreement = () => page('agreement', `
  <div class="two"><div class="col">
    <h3>Form ${sample}</h3>
    ${neu(`<div class="pick"><label class="fld w"><span>Contract form</span><b class="inp sel">FIDIC Yellow Book (EPC / turnkey), 2017 ▾</b></label><div class="pickn"><span class="chip">typical for the Process facility pack, change it</span>${pill('warn', 'verify: clause 8.8 not read from form text')}</div></div>`)}
    <div class="grid3">${fld('Edition', '2017 (1999 also listed)')}${fld('Title', 'Sample EPC Agreement')}${fld('Currency', 'USD')}${fld('Contract price', fmt(PRICE), { hint: 'LD cap base, see LD terms' })}${fld('Signed', '2024-06-24')}${fld('Commencement', '2024-07-15')}${fld('Employer', 'Sample Employer Ltd')}${fld('Contractor', 'Sample Contractor JV')}${fld('Governing law', 'England and Wales (sample)')}</div>
    <h3>Key dates</h3>
    ${part(tbl(['Date', 'Value', 'Source'], [['Notice to proceed', '2024-07-15', 'Contract dates window (F130)'], ['Contract completion (CD)', '2025-08-29', 'project.contract, calendar days'], ['Revised completion', '2025-08-29', 'EoT register, working days']]))}
  </div><div class="col">
    <h3>Exhibit index</h3>
    ${neu(tbl(['Ltr', 'Role', 'Title', 'Rev', 'File ref'], [['A', 'Scope', 'Scope of Work', '2', 'EXA-001'], ['B', 'Price', 'Compensation', '1', 'EXB-001'], ['C', 'Schedule', 'Work Time Schedule', '3', 'EXC-001'], ['D', 'Other', 'HSE requirements', '1', 'EXD-001']]) + `<div class="row">${btn('Add exhibit')}<span class="hint">The letter is editable: some contracts put price in C and schedule in D. Role drives the link.</span></div>`)}
    <h3>Liquidated damages live where?</h3>
    <div class="callout">Not in Exhibit B. The LD rate, cap and sectional LDs sit in the Agreement body, Contract Data or Particular Conditions. Exhibit B only supplies the price the cap is a percentage of. Each LD rate carries its own exhibit, clause and page on <b>Milestones + LD</b>.</div>
    <div class="row">${btn('Save', 'pri')}${btn('Revert')}<span class="hint">Saved with the project version, undoable.</span></div>
  </div></div>`, [
  '<b>Pick a form</b>: the library list shows each form with its typical-for-pack mark. The first form of the pack is preselected as "typical, change it".',
  '<b>Edit a field and press Save</b>: the change lands in the next saved version and one Undo reverts it. No other store is written.',
  '<b>Add exhibit</b>: choose a role first, the letter defaults from the form and can be overtyped.']);

const milestones = () => page('milestones', `
  <div class="row top"><span class="hint">Edits go through Project setup LD (existing). Revised dates come from the EoT register.</span><span class="sp"></span>${btn('Add milestone')}${btn('LD terms…', 'pri')}</div>
  ${part(tbl(MSHEAD, msRows(), { num: [6] }))}
  <div class="legend"><span>${pill('ok', 'LD active')} rate with exhibit, clause and page: counts in every figure</span><span>${pill('warn', 'DRAFT: no figure')} rate saved without all three references: listed, never summed (existing rule)</span></div>
  <div class="cap2"><span><b>Exposure on these rows</b> ${fmt(TOTAL)} USD · ${PCT} % of cap</span><span class="hint">MS5 draft (9,000 / week) is excluded until its refs are filled.</span></div>`, [
  '<b>Click a revised date</b>: it opens the EoT register row that moved it. The date itself is not typed here.',
  '<b>Type an activity id</b> in the Activity cell: the cell autocompletes from the open schedule and shows the activity name; an unknown id shows an error and is not saved.',
  '<b>Fill exhibit, clause and page</b> on a draft row: the DRAFT badge clears and the rate joins every figure at once.']);

const ldPanel = () => page('milestones', `
  <div class="split"><div class="main">${tbl(MSHEAD.slice(0, 5).concat(['Rate', 'Unit', 'Status']), MS.slice(1, 5).map((m) => ({ c: [`<b>${m[0]}</b>`, m[1], m[2], m[3], m[4], m[6] ? fmt(m[6]) : '—', m[7] || '—', m[10] ? pill('ok', 'LD active') : pill('warn', 'DRAFT')] })), { num: [5] })}</div>
  ${neu(`<aside class="side" aria-label="LD terms"><div class="sh"><b>LD terms</b><button type="button" class="x" aria-label="Close">×</button></div>
    ${fld('Cap', '10 % of contract price', { hint: `= ${fmt(CAP)} USD; amount or percent` })}${fld('Cap base', 'Contract price (Exhibit B)', { ro: 1, hint: 'read from Agreement, not typed' })}
    <div class="grid2">${fld('Grace days', '0')}${fld('Sole remedy', 'Yes')}</div>
    ${fld('Aggregate cap (all LD)', '15 % of price')}${fld('Performance damages (apart)', 'Rate 5,000 / point · cap 5 %')}
    ${fld('Precondition note', 'None for this form', { hint: 'JCT shows: non-completion certificate (cl 2.31) before LD (cl 2.32)' })}
    ${fld('Rate unit default', 'day ▾', { hint: 'week rates convert on the contract calendar' })}
    <div class="row">${btn('Apply', 'pri')}${btn('Cancel')}</div></aside>`)}</div>`, [
  '<b>Change the cap to an amount or a percent</b>: the other field recomputes and % of cap used updates live on every Exposure table.',
  '<b>Set the cap base</b>: it is read-only, taken from the Agreement price, so the cap cannot drift from the price.',
  '<b>Esc or ×</b> closes the panel without saving; Apply saves through the existing LD setter and is undoable.'], { h: 940 });

const exA = () => page('exa', `
  <div class="row top"><span class="chip">Industry pack ▾ Process facility (12 packs, road km)</span>${sample}<span class="sp"></span><span class="hint">Template from the pack. Edit any cell; link each row to a WBS id.</span>${btn('Reset to template')}</div>
  ${neu(tbl(['WBS', 'Scope item', 'Deliverables', 'Interfaces', 'Exclusions', 'Owner', 'Linked WBS'], [
    ['1.1', 'Engineering', 'Design basis, PFDs, P&IDs, 3D model', 'Employer HSE rules', 'Licensor process package', pill('mut', 'Contractor'), pill('ok', '1.1 linked')],
    ['1.2', 'Procurement', 'Vendor list, long-lead orders, inspection', 'Employer free-issue items', 'Employer spares', pill('mut', 'Contractor'), pill('ok', '1.2 linked')],
    ['1.3', 'Construction', 'Civil, structural, mechanical, E&amp;I', 'Site access by Employer', 'Permanent power feed upstream', pill('mut', 'Contractor'), pill('ok', '1.3 linked')],
    ['1.4', 'Commissioning', 'Pre-commissioning, handover dossiers', 'Operator staff', 'Operator training', pill('mut', 'Shared'), pill('ok', '1.4 linked')],
    ['1.5', 'Utilities tie-in', 'Tie-in packages, shutdown plan', 'Employer shutdown windows', 'Upstream modifications', pill('mut', 'Employer'), pill('warn', 'not linked')],
  ]))}
  <div class="warnrow">${pill('warn', 'Unlinked')} WBS <b>1.6 Training and spares</b> exists in the open schedule but is not in Exhibit A. ${btn('Add to Exhibit A')}</div>`, [
  '<b>Pick an industry pack</b>: the scope template swaps in; edited rows stay marked as edited and Reset restores the template.',
  '<b>Link a row to a WBS id</b>: the cell lists the schedule WBS; the row then shows activity counts and flags an Exhibit A item with no activities.',
  '<b>Exclusions column</b> is plain text kept with the exhibit; it is not interpreted as legal advice.']);

const exC = () => page('exc', `
  <div class="two"><div class="col">
    <h3>Requirements ${sample}</h3>
    ${neu(tbl(['Requirement', 'Value', 'Source'], [['Baseline level', 'L3 detailed CPM', 'Exh C 2.1'], ['Baseline due', '60 days after signature', 'Exh C 2.2'], ['Owner review', '14 days, resubmit once', 'Exh C 2.3'], ['Update interval', 'Monthly', 'Exh C 3.1'], ['Data-date rule', 'Month end', 'Exh C 3.1'], ['Float owner', 'Silent in the form', 'verify'], ['Progress method', 'Weighted physical %', 'Exh C 3.4'], ['Recovery trigger', 'Slip over 14 days', 'Exh C 4.1'], ['Delay notice', '28 days', 'cl 20 (verify)'], ['Software / format', 'P6 XER + PDF', 'Exh C 5']]))}
  </div><div class="col">
    <h3>Compliance checklist</h3>
    ${part(`<div class="chk">${[['ok', 'Baseline is level 3, WBS on every activity', 'machine'], ['ok', 'Baseline saved and unchanged since acceptance', 'machine'], ['ok', 'Update interval: 4 periods, month-end data dates', 'machine'], ['bad', 'Code dictionary: discipline code missing on 14 activities', 'machine'], ['bad', 'Recovery plan required: MS4 is 20 wd late (trigger 14)', 'machine'], ['warn', 'Float owner: form is silent, record who owns float', 'manual'], ['mut', 'Owner review of baseline: confirm in writing', 'manual'], ['ok', 'Progress method set and weights sum to 100 %', 'machine']].map(([k, t, m]) => `<div class="ci"><span class="dot ${k}"></span><span>${t}</span><em>${m}</em></div>`).join('')}</div>`)}
    <p class="hint">Machine rows reuse the existing Exhibit C checks. A requirement without a machine check stays a manual row you tick yourself.</p>
  </div></div>`, [
  '<b>Click a failing row</b>: it opens the activities that break it (the existing F133 checks), with a jump to the Schedule tab.',
  '<b>Tick a manual row</b> and add a note: it is stored with the requirements and shown as manual in every export.',
  '<b>Change the form</b> on the Agreement: the requirement values reset to that form\'s typical set and edited values are kept in a list.']);

const bars = (rows) => rows.map((r) => `<tr><td><b>${r[0]}</b></td><td class="n">${fmt(r[1])}</td><td class="n">${r[2]} %</td><td>${bar(r[2], r[2] > 30 ? 'bad' : r[2] > 15 ? 'warn' : '')}</td></tr>`).join('');
const exposure = (hot) => page('exposure', `
  <div class="kg">${kpi('Exposure now', fmt(hot ? CAP : TOTAL) + ' USD', hot ? '100.0 % of cap, cap reached' : `${PCT} % of cap ${fmt(CAP)}`, hot ? 'hot' : 'hot')}${kpi('Time to CD', '212 d', 'calendar days from data date (F131)')}${kpi('CD risk', 'High', '78 % chance past CD (F132)')}${kpi('Drafts excluded', '1', 'MS5, refs missing')}</div>
  <div class="two"><div class="col">
    <h3>By milestone, current schedule</h3>
    ${neu(tbl(['Milestone', 'Due (revised)', 'Forecast', 'Late wd', 'Rate', 'Exposure'], MS.filter((m) => m[6]).map((m) => [`<b>${m[0]}</b> ${m[1]}`, m[4], m[8], m[10] ? m[9] : `<span class="miss">${m[9]} (draft)</span>`, `${fmt(m[6])}/${m[7]}`, m[10] ? fmt(exp(m)) : 'excluded']), { num: [3, 4, 5] }))}
    <p class="hint">Late = forecast minus due date in working days on the contract calendar, times the rate, capped. 3 days at 1,000 per day is 3,000; a cap of 8,000 stops at 8,000 (acceptance 2).</p>
  </div><div class="col">
    <h3>Per update period</h3>
    ${neu(`<table class="tb"><thead><tr><th>Period</th><th class="n">Exposure</th><th class="n">% cap</th><th></th></tr></thead><tbody>${bars([['UP01 · 2024-10-31', 0, 0], ['UP02 · 2024-11-30', 340000, 7.0], ['UP03 · 2024-12-31', 757000, 15.6], ['UP04 · 2025-01-31 (now)', TOTAL, +PCT]])}</tbody></table>`)}
    <h3>Per scenario ${sample}</h3>
    ${neu(`<table class="tb"><thead><tr><th>Scenario</th><th class="n">Exposure</th><th class="n">% cap</th><th></th></tr></thead><tbody>${bars([['Base', TOTAL, +PCT], ['Recover 10 d, crew +2', 420000, 8.7], ['Late steel delivery', 1809000, 37.3]])}</tbody></table>`)}
  </div></div>`, [
  '<b>Click a period or scenario row</b>: the milestone table above recomputes for it and a pill says which one you are viewing.',
  '<b>Hover a bar</b>: shows days late per milestone and which rate is applied; draft rates are listed, never in the total.',
  '<b>Cap reached</b> (state button): the figure stops at the cap, the KPI turns red and the text says the cap, not the delay, limits the figure.']);

const notices = () => page('notices', `
  <div class="row top"><span class="chip">Data date 2025-01-31</span><span class="chip">Notice period: 28 days, calendar (cl 20, verify)</span><span class="sp"></span>${btn('New notice')}${btn('Assess in TIA', 'pri')}</div>
  <h3>Notice register ${sample}</h3>
  ${neu(tbl(['Event', 'Description', 'Event date', 'Notice due', 'Status', 'Source'], [['EV-01', 'Late free-issue material', '2024-12-16', '2025-01-13', pill('ok', 'Sent 2024-12-30'), 'TIA event'], ['EV-02', 'Design change instruction', '2025-01-10', '2025-02-07', pill('warn', 'DUE SOON · 7 d'), 'Manual'], ['EV-03', 'Access delay at gate', '2024-12-02', '2024-12-30', pill('bad', 'BARRED · no notice'), 'TIA event']]))}
  <h3>EoT register</h3>
  ${part(tbl(['EoT', 'Event', 'Claimed wd', 'Granted wd', 'Moves', 'Method', 'Status'], [['EOT-01', 'EV-01', '8', '5', 'MS3 revised date +5 wd, LD date follows', 'TIA', pill('ok', 'Granted')], ['EOT-02', 'EV-02', '4', '—', 'MS4 if granted', 'TIA', pill('warn', 'Pending')]], { num: [2, 3] }))}
  <div class="row">${btn('Assess this event in TIA')}<span class="hint">Opens the existing TIA window on the selected event. A barred event stays visible; whether it is time-barred is the form's rule, verify against the contract.</span></div>`, [
  '<b>Pick a delay event</b> (from TIA or typed): a notice row appears with the due date on the contract calendar and a status that changes by itself as the data date moves.',
  '<b>Grant days on an EoT row</b>: the revised date on Milestones + LD moves and Exposure recomputes. Nothing else is typed twice.',
  '<b>Assess this event</b> opens the existing TIA window on that event; its result fills Claimed wd.']);

const emptyState = (smp) => page('agreement', smp ? `<div class="banner">${sample} Showing a labelled sample agreement. Nothing is saved until you press Create agreement.</div>${neu(`<div class="grid3">${fld('Form', 'FIDIC Yellow 2017 · typical, change it')}${fld('Contract price', fmt(PRICE))}${fld('Parties', 'Sample Employer / Sample Contractor')}</div>`)}${neu(tbl(['ID', 'Milestone', 'Contract date', 'LD rate'], [['MS2', 'Utilities section complete', '2025-02-14', '12,000/day'], ['MS3', 'Mechanical completion', '2025-05-30', '25,000/day']]))}<div class="row">${btn('Create agreement', 'pri')}${btn('Hide sample')}</div>`
  : `${neu(`<div class="em"><span class="big">${ic('agree', 44)}</span><b>No agreement for this project yet</b><p>Add the contract form, key dates and liquidated damages once, and every update shows what the delay costs.</p><div class="row c">${btn('Create agreement', 'pri')}${btn('Show a sample')}</div><small>Development scenario projects open with a filled sample agreement, so this screen shows only for your own projects.</small></div>`)}`, [
  '<b>Create agreement</b>: fills the form from the pack default ("typical, change it") and opens the Agreement section ready to edit.',
  '<b>Show a sample</b>: draws a labelled sample, saves nothing and leaves the project untouched.',
  '<b>Every other sub-nav tab</b> shows the same empty prompt with the same two buttons, never a blank pane.'], { right: smp ? undefined : '<span class="chip">No form chosen</span>' });

const stateBoard = (k) => {
  const bodies = {
    loading: `<div class="sk" aria-busy="true" aria-label="Loading contract"><div class="skr w30"></div><div class="skr"></div><div class="skr"></div><div class="skr"></div><div class="skr w60"></div></div><p class="hint">Reading the agreement and the schedule. Shows after 300 ms; a cached figure stays visible dimmed.</p>`,
    error: `<div class="err" role="alert"><b>Could not save the agreement</b><p>The version was not written. Your edits are still in the form. ${btn('Retry', 'pri')} ${btn('Copy details')}</p></div>${tbl(MSHEAD.slice(0, 5), MS.slice(1, 3).map((m) => [m[0], m[1], m[2], m[3], m[4]]))}`,
    draft: `<div class="warnrow">${pill('warn', 'Draft')} <b>MS5 Performance test passed</b> has a rate (9,000 / week) but no exhibit, clause or page. It is <b>left out</b> of exposure, the period table and the scenario table.</div>${tbl(['Draft', 'Rate', 'Missing', 'Action'], [['MS5 Performance test passed', '9,000 / week', 'exhibit, clause, page', btn('Fill references')]])}`,
    nocal: `<div class="err warn" role="alert"><b>No contract calendar</b><p>Late days cannot be counted without a calendar. The tab uses the project calendar and says so on every figure until you choose one. ${btn('Choose calendar', 'pri')}</p></div>${kpi('Exposure now', fmt(TOTAL) + ' USD', 'counted on the project calendar, not the contract calendar', 'hot')}`,
  }[k];
  return page('exposure', bodies, [
    '<b>Loading</b>: skeleton rows, no spinner over data; keyboard focus stays where it was.',
    '<b>Errors and drafts</b> use text plus an icon and a colour, never colour alone, and name the next action.',
    '<b>Retry</b> repeats the same save; Copy details puts the message on the clipboard.']);
};

const narrow = (v) => winFrame(`<div class="nsel"><b class="inp sel">${v === 'a' ? 'Agreement' : 'Milestones + LD'} ▾</b>${sample}</div>${v === 'a' ? `<div class="stack">${fld('Form', 'FIDIC Yellow 2017 · typical, change it')}${fld('Contract price', fmt(PRICE))}${fld('Signed', '2024-06-24')}${fld('Commencement', '2024-07-15')}${fld('Employer', 'Sample Employer Ltd')}${fld('Contractor', 'Sample Contractor JV')}</div>` : `<div class="stack">${MS.slice(1, 5).map((m) => `<div class="mc"><div class="mh"><b>${m[0]}</b> ${m[1]}${m[10] ? pill('ok', 'LD') : pill('warn', 'DRAFT')}</div><div class="mg"><span>Contract</span><b>${m[3]}</b><span>Revised</span><b>${m[4]}</b><span>Rate</span><b>${fmt(m[6])}/${m[7]}</b><span>Refs</span><b>${m[10] || 'missing'}</b></div></div>`).join('')}</div>`}`, { w: 390, h: 900, ribbon: false, tabnote: false });

const hosted = () => page('milestones', `
  <div class="two w"><div class="col">
    <h3>Milestones + LD, with the existing windows as panes</h3>
    <div class="pane built"><div class="ph"><span>${ic('flag', 16)} F130 · Contract dates</span>${pill('ok', 'BUILT, hosted')}<small>CD register, NTP, key dates, CD history</small></div><div class="pb">${tbl(['CD', 'Date', 'Basis'], [['CD-1', '2025-08-29', 'Contract'], ['CD-2', '2025-08-29', 'Revised']])}</div></div>
    ${part(`<div class="pane"><div class="ph"><span>${ic('coin', 16)} Milestones + LD</span>${pill('warn', 'NEW tab content')}</div><div class="pb">${tbl(['ID', 'Milestone', 'Revised', 'Rate'], MS.slice(1, 4).map((m) => [m[0], m[1], m[4], fmt(m[6])]))}</div></div>`)}
  </div><div class="col">
    <div class="pane built"><div class="ph"><span>${ic('gauge', 16)} F131 · Time to CD</span>${pill('ok', 'BUILT, hosted')}<small>feeds Exposure KPI</small></div><div class="pb"><div class="kpi"><span>Time to CD</span><b>212 d</b></div></div></div>
    <div class="pane built"><div class="ph"><span>${ic('warn', 16)} F132 · CD risk</span>${pill('ok', 'BUILT, hosted')}<small>feeds Exposure KPI</small></div><div class="pb"><div class="kpi"><span>CD risk</span><b>High</b></div></div></div>
    <div class="pane built"><div class="ph"><span>${ic('check', 16)} F133 · Exhibit C</span>${pill('ok', 'BUILT, hosted')}<small>checklist on the Exhibit C section</small></div><div class="pb"><div class="ci"><span class="dot ok"></span><span>Baseline is level 3</span></div><div class="ci"><span class="dot bad"></span><span>Recovery plan required</span></div></div></div>
  </div></div>`, [
  '<b>Open a pane\'s own window</b> (header arrow): the same F130 to F133 window opens full size, unchanged. The windows keep working from the favourites group.',
  '<b>Pane data</b> comes from the same helper the windows use (contractOf), so a number is never typed in two places.',
  '<b>No rebuild</b>: a pane shows the window\'s existing view; only the Contract-only sections are new. Pane content here is schematic.']);

const dark = () => page('milestones', `<div class="row top"><span class="hint">Long names, 1024 px window, proposed dark tokens (the app has no dark theme today).</span><span class="sp"></span>${btn('Add milestone')}${btn('LD terms…', 'pri')}</div>${neu(tbl(['ID', 'Milestone', 'Contract date', 'Revised date', 'Rate', 'Exhibit · clause · page', 'Status'], [['MS2', 'Utilities section complete including commissioning of the cooling water and firewater pump skid package', '<span class="nw">2025-02-14</span>', '<span class="nw">2025-02-14</span>', '12,000/day', 'Particular Conditions Sub-Clause 8.8 Delay Damages · p 41', pill('ok', 'LD active')], ['MS3', 'Mechanical completion of all systems except those deferred by written Employer instruction', '<span class="nw">2025-05-30</span>', '<span class="nw">2025-06-06</span>', '25,000/day', 'Exhibit C · cl 3.2 · p 7', pill('ok', 'LD active')], ['MS5', 'Performance test passed (draft)', '<span class="nw">2025-07-18</span>', '<span class="nw">2025-07-18</span>', '9,000/week', '<span class="miss">missing</span>', pill('warn', 'DRAFT')]], { num: [4] }))}`, [
  '<b>Long text wraps</b> in the Milestone and Exhibit cells; row height grows, no clipping and no horizontal page scroll.',
  '<b>Dark</b> is proposed: the board toggle in the header recolours with tokens drafted for this canvas (app has none yet); the real chrome images are inverted as an approximation.',
  '<b>At 1024 px</b> Activity, Unit and Cap are left out of the grid here; the build shows them in an expandable row (open item, not drawn).'], { w: 1024, h: 900 });

/* ---------- boards ---------- */
const ST = (id, src, kind, text, gap) => ({ id, src, kind, text, gap });
const BOARDS = [
  { id: 'CT01', name: 'Contract tab overview and sub-nav', ext: 'New (Contract tab); the real tab row and rail are today\'s chrome', lives: 'Main tab row after Assure, ribbon Contract, route #contract', states: [['Overview', overview()], ['Export open', overview(exportMenu)]],
    must: ['Contract tab sits in the real tab row; ribbon groups Agreement, Exhibits, Schedule link, Notices, Export with coloured icons', 'Sub-nav: Agreement, Milestones + LD, Exhibit A, Exhibit C, Exposure, Notices + EoT', 'KPI strip: position, LD exposure and % of cap, notices, Exhibit C counts', 'Scenario picker uses the existing saved scenarios', 'A section card opens its sub-nav tab; Export lists three outputs'],
    motion: [['Section swap', 'Cross-fade body 140 ms, ease-out'], ['Scenario change', 'Figures count over 200 ms'], ['Reduce Motion', 'Instant swap, no count']],
    stories: [ST('CT-S9', 'PRD', 'new', 'Scenario projects open populated; picker on the context row'), ST('CT-S10', 'PRD', 'new', 'Export menu: sheet, checklist, notice register'), ST('CT-S6', 'PRD', 'new', 'Exposure headline KPI on the overview')] },
  { id: 'CT02', name: 'Agreement', ext: 'New. Contract dates (F130) stays as the CD register', lives: 'Contract tab, Agreement', states: [['Agreement', agreement()]],
    must: ['Form picker marks the pack default as "typical, change it" and tags unconfirmed clause numbers verify', 'Parties, currency, price, signed, commencement, governing law', 'Exhibit index: letter (editable), role, title, revision, file ref', 'The text says where LD live (not Exhibit B)', 'Save is undoable and versioned'],
    motion: [['Save', 'Button busy 120 ms, toast 3 s'], ['Reduce Motion', 'No toast slide']],
    stories: [ST('CT-S1', 'PRD', 'new', 'Form, edition, parties, price, dates, exhibit index'), ST('CT-S11', 'PRD', 'part', 'Corrected clause numbers appear as verify tags', 'Exists: contracts.js library prose. Missing: structured per-form numbers (forms.js).')] },
  { id: 'CT03', name: 'Milestones and LD table', ext: 'Partial: Project setup LD rate and clause refs; EoT register', lives: 'Contract tab, Milestones + LD', states: [['Default', milestones()]],
    must: ['Columns: contract date, revised date, activity link, rate, unit day or week, cap, exhibit / clause / page', 'DRAFT badge when any of exhibit, clause, page is missing; draft rows never feed a figure', 'Revised date shows the EoT days that moved it', 'Totals line states what is in and out', 'Activity cell validates against the open schedule'],
    motion: [['Row edit', 'Cell highlight fades 160 ms'], ['Reduce Motion', 'No fade']],
    stories: [ST('CT-S2', 'PRD', 'part', 'Milestone, LD rate with unit and refs, draft rule', 'Exists: Project setup LD rate, clause refs and the draft rule (ldRows). Missing: milestone view with unit, revised date, activity link.')] },
  { id: 'CT04', name: 'LD terms side panel', ext: 'Partial: Project setup money and ldRefs', lives: 'Contract tab, Milestones + LD, LD terms…', states: [['Panel open', ldPanel()]],
    must: ['Cap as amount or percent with the computed amount shown', 'Cap base read from the Agreement price, read-only', 'Grace days, sole remedy, aggregate cap, performance damages apart', 'Precondition note per form (for example JCT certificate before LD)', 'Esc closes without saving'],
    motion: [['Panel', 'Slides in 200 ms, ease-out'], ['Reduce Motion', 'Fade 100 ms']],
    stories: [ST('CT-S3', 'PRD', 'part', 'LD terms: cap, base, sole remedy, grace, aggregate cap', 'Exists: cap and rate in Project setup. Missing: grace, sole remedy, aggregate, performance damages, base link.')] },
  { id: 'CT05', name: 'Exhibit A scope by pack', ext: 'New (no scope template exists)', lives: 'Contract tab, Exhibit A', states: [['Default', exA()]],
    must: ['Template per industry pack at WBS level 2', 'Deliverables, interfaces, exclusions, owner per row', 'Link to WBS id, unlinked rows and unlinked WBS flagged', 'Edited rows marked, Reset to template', 'Sample label while the template is a sample'],
    motion: [['Pack change', 'Rows cross-fade 140 ms'], ['Reduce Motion', 'Instant']],
    stories: [ST('CT-S4', 'PRD', 'new', 'Exhibit A scope by pack, editable, linked to WBS')] },
  { id: 'CT06', name: 'Exhibit C requirements and checklist', ext: 'Partial: Exhibit C window F133 and excChecks (one pack)', lives: 'Contract tab, Exhibit C', states: [['Default', exC()]],
    must: ['Requirements per form: level, baseline due, review days, interval, data-date rule, float owner, progress method, recovery trigger, software', 'Checklist with machine and manual rows', 'Failing row opens the offending activities', 'Silent float owner shows a warning row', 'Recovery trigger compared with live lateness'],
    motion: [['Row tick', 'Dot fills 120 ms'], ['Reduce Motion', 'No transition']],
    stories: [ST('CT-S5', 'PRD', 'part', 'Per-form Exhibit C and checklist', 'Exists: F133 and excChecks.js for one pack. Missing: per-form requirement values, manual rows.')] },
  { id: 'CT07', name: 'Exposure: now, per period, per scenario', ext: 'New; reads updateCycle, scenarios, LD setup', lives: 'Contract tab, Exposure', states: [['Normal', exposure(false)], ['Cap reached', exposure(true)]],
    must: ['Exposure per milestone in working days times rate, capped', 'Percent of cap used, drafts listed apart', 'Per saved update period equals updateCycle finishes', 'Per scenario equals that scenario\'s finish', 'F131 time to CD and F132 CD risk as KPIs'],
    motion: [['Figures', 'Count 200 ms'], ['Row select', 'Highlight 120 ms'], ['Reduce Motion', 'No count']],
    stories: [ST('CT-S6', 'PRD', 'new', 'Exposure now, by period, by scenario, % of cap')] },
  { id: 'CT08', name: 'Notices register and EoT hook', ext: 'Partial: EoT register and TIA window', lives: 'Contract tab, Notices + EoT', states: [['Default', notices()]],
    must: ['Event to notice due on the contract calendar', 'Status: sent, due soon, barred, moves with the data date', 'EoT rows move the revised date and the LD date', 'Assess this event opens the TIA window', 'Barred is shown, not hidden'],
    motion: [['Status change', 'Pill cross-fade 140 ms'], ['Reduce Motion', 'Instant']],
    stories: [ST('CT-S7', 'PRD', 'new', 'Notice rows with form periods, due soon and barred'), ST('CT-S8', 'PRD', 'part', 'EoT granted days move revised and LD dates; assess in TIA', 'Exists: EoT register, TIA window. Missing: link to revised date, event to notice.')] },
  { id: 'CT09', name: 'Empty state', ext: 'New', lives: 'Contract tab, any section, project without an agreement', states: [['Empty', emptyState(false)], ['Sample shown', emptyState(true)]],
    must: ['Create agreement is the primary button', 'Show a sample is labelled SAMPLE and saves nothing', 'Every sub-nav tab shows the same prompt', 'Text says scenario projects open filled'],
    motion: [['Create', 'Body swaps 140 ms'], ['Reduce Motion', 'Instant']],
    stories: [ST('CT-S1', 'PRD', 'new', 'Create agreement from the empty state'), ST('CT-S9', 'PRD', 'new', 'Scenario projects are never empty')] },
  { id: 'CT10', name: 'Loading, error, draft, no calendar', ext: 'New', lives: 'Contract tab, Exposure and any section', states: [['Loading', stateBoard('loading')], ['Save error', stateBoard('error')], ['Draft LD', stateBoard('draft')], ['No calendar', stateBoard('nocal')]],
    must: ['Loading is a skeleton, not a spinner over data', 'Save error keeps the edits and names Retry', 'Draft rows listed with what is missing', 'Missing calendar is said on every figure', 'Never colour alone'],
    motion: [['Skeleton', 'Pulse 1.2 s'], ['Reduce Motion', 'Static grey']],
    stories: [ST('CT-S2', 'PRD', 'new', 'Draft list and errors'), ST('CT-S6', 'PRD', 'new', 'Honest state when the calendar is missing')] },
  { id: 'CT11', name: 'Narrow layout, 390 px', ext: 'New', lives: 'Contract tab at 390 px', states: [['Agreement', narrow('a')], ['Milestones', narrow('m')]], winW: 390,
    must: ['Sub-nav becomes one select', 'Table becomes cards with the same fields', 'Draft badge and refs stay visible', 'No horizontal page scroll', 'Chrome is clipped here; the ribbon fold is an open item for CT-06'],
    motion: [['Select change', 'Instant'], ['Reduce Motion', 'Same']],
    stories: [ST('CT-S1', 'PRD', 'new', 'Agreement at 390 px'), ST('CT-S2', 'PRD', 'new', 'Milestone cards at 390 px')] },
  { id: 'CT12', name: 'Where F130 to F133 plug in', ext: 'Built windows, hosted as panes', lives: 'Contract tab, panes; windows stay in favourites', states: [['Panes', hosted()]],
    must: ['F130 Contract dates hosted on Milestones', 'F131 Time to CD and F132 CD risk feed Exposure KPIs', 'F133 Exhibit C hosted as the checklist', 'Windows unchanged and still open full size', 'Pane data from the same helper'],
    motion: [['Pane open', 'Fades 140 ms'], ['Reduce Motion', 'Instant']],
    stories: [ST('D4', 'PRD', 'part', 'Existing contract windows reused, not rebuilt', 'Exists: F130 to F133 windows. Missing: pane hosting inside the tab.')] },
  { id: 'CT13', name: 'Dark theme and long content, 1024 px', ext: 'New; dark tokens are proposed, the app has none today', lives: 'Contract tab, Milestones + LD', states: [['Long content', dark()]], winW: 1024, forceDark: true,
    must: ['Long milestone names wrap, rows grow', 'Text 4.5:1 or better on the dark surface (computed, lowest 6.4:1)', 'Chrome images are inverted as an approximation only', 'Fewer columns at 1024 px', 'Real dark chrome needs the owner decision on a dark theme'],
    motion: [['Theme', 'Instant, no transition'], ['Reduce Motion', 'Same']],
    stories: [ST('CT-S2', 'PRD', 'new', 'Milestone table with long text'), ST('CT-S6', 'PRD', 'new', 'Dark and 1024 px acceptance view')] },
];

/* coverage: story -> boards (computed from BOARDS, written into the page and the README) */
const STORY = { 'CT-S1': 'Agreement', 'CT-S2': 'Milestones and sections, LD rate and refs', 'CT-S3': 'LD terms', 'CT-S4': 'Exhibit A by pack', 'CT-S5': 'Exhibit C and checklist', 'CT-S6': 'Exposure', 'CT-S7': 'Notices', 'CT-S8': 'EoT and TIA hooks', 'CT-S9': 'Scenario link', 'CT-S10': 'Export', 'CT-S11': 'Library corrections', 'D4': 'Host F130 to F133 as panes (PRD decision D4)' };
const cover = {}; for (const b of BOARDS) for (const s of b.stories) (cover[s.id] ||= new Set()).add(b.id);
export const COVER = Object.fromEntries(Object.entries(cover).map(([k, v]) => [k, [...v].sort()]));

const aside = (b) => `<div class="aside"><div class="card"><div class="lbl">What it must show</div><ul class="must">${b.must.map((x) => `<li>${x}</li>`).join('')}</ul></div><div class="card"><div class="lbl">Motion</div><div class="motion">${b.motion.map(([n, t]) => `<div class="m"><span>${n}</span><span>${t}</span></div>`).join('')}</div></div><div class="card"><div class="lbl">Stories</div>${b.stories.map((s) => `<div class="st"><div class="sti"><span class="sid">${s.id}</span><span class="src">${s.src}</span><span class="stat ${s.kind}">${{ new: 'New', part: 'Partial', built: 'Built' }[s.kind]}</span></div><div class="stt">${STORY[s.id]}: ${s.text}</div>${s.gap ? `<div class="gap"><b>Exists:</b>${s.gap.replace('Exists:', '').replace('Missing:', '<b>Missing:</b>')}</div>` : ''}</div>`).join('')}</div><div class="card"><div class="lbl">Where it lives</div><div class="where"><span><b>Menu / route:</b> ${b.lives}</span><span><b>Extends:</b> ${b.ext}</span><span><b>Open owner decisions:</b> tab group (Analyse or Plan), F number, dark theme.</span></div></div></div>`;

const boardHtml = (b) => `<section class="board" id="${b.id}" aria-labelledby="${b.id}-t"><div class="hd"><div class="hdt"><div><div class="ey"><span class="tier">${b.id}</span><span>CONTRACT TAB · ${b.states.length > 1 ? b.states.length + ' STATES' : '1 STATE'}</span></div><h2 class="ttl" id="${b.id}-t">${b.id} · ${b.name}</h2><div class="ext"><b>Extends:</b> ${b.ext} &#160;·&#160; <b>Lives in:</b> ${b.lives}</div></div>${b.states.length > 1 ? `<div class="vw" role="group" aria-label="State of ${b.id}">${b.states.map((s, i) => `<button type="button" data-b="${b.id}" data-s="${i}" aria-pressed="${i === 0}">${s[0]}</button>`).join('')}</div>` : ''}</div></div><div class="wrap${b.forceDark ? ' dk' : ''}">${b.states.map((s, i) => `<div class="st-${b.id}" data-st="${i}"${i ? ' hidden' : ''}>${s[1]}</div>`).join('')}</div>${aside(b)}</section>`;

/* ---------- page ---------- */
const lightCss = `--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--dim:#6B6B6B;--ok-ink:#166534;--warn-ink:#854D0E;--bad-ink:#B91C1C;--ok:#16A34A;--warn:#CA8A04;--bad:#DC2626;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;--warn-soft:#FDF6E3;--warn-line:#EFD9A0;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--note:#171717;--note-t:#FAFAFA;--imgf:none`;
const darkCss = `--panel:#1A1A1A;--card:#101010;--card-2:#262626;--track:#2E2E2E;--line:#2E2E2E;--line-2:#3A3A3A;--surface:#171717;--accent:#2DB3B0;--accent-2:#4FD1CD;--accent-soft:rgba(45,179,176,.16);--on-accent:#04201F;--accent-ink:#4FD1CD;--text:#F2F2F2;--text-2:#D0D0D0;--muted:#A8A8A8;--dim:#9A9A9A;--ok-ink:#6EE7A0;--warn-ink:#F2C45B;--bad-ink:#FF9A9A;--ok:#34D399;--warn:#F2C45B;--bad:#F87171;--ok-soft:#12281A;--ok-line:#1F4A2E;--warn-soft:#2B2410;--warn-line:#5A4A1A;--bad-soft:#2D1515;--bad-line:#5E2626;--note:#2A2A2A;--note-t:#F2F2F2;--imgf:invert(.92) hue-rotate(180deg)`;
const css = String.raw`:root{${lightCss};--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--font-code:ui-monospace,'Cascadia Mono',Menlo,Consolas,monospace;--yellow:#FFC91B;--on-yellow:#171717;--shadow-seg:0 0 0 .5px rgba(0,0,0,.12),0 1px 1px rgba(0,0,0,.08);--seg:rgba(127,127,127,.14);--shadow-pop:0 12px 28px -10px rgba(0,0,0,.3);--amber:#C27A00;--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04)}
:root[data-theme=dark]{${darkCss};--shadow-win:0 0 0 .5px rgba(255,255,255,.12),0 8px 24px -8px rgba(0,0,0,.6);--shadow-card:0 0 0 1px var(--line)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]):not([data-theme=dark]){${darkCss}}}
*{box-sizing:border-box}html{background:var(--card)}body{margin:0;background:var(--card);color:var(--text);font-family:var(--font-sans);font-size:13px;line-height:1.45}
button{font:inherit;color:inherit;cursor:pointer}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:16px;padding:10px 24px;background:var(--surface);border-bottom:1px solid var(--line-2)}
.top h1{margin:0;font-size:15px;font-weight:600}.top nav{display:flex;gap:6px;flex:1;min-width:0;overflow-x:auto}.top nav a{flex:none}.scroller{overflow-x:auto}.top nav a{padding:3px 8px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:12px}.top nav a:hover{background:var(--card-2);color:var(--text)}
.tg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:var(--seg)}.tg button{height:26px;padding:0 12px;border:0;border-radius:6px;background:transparent;font-size:12px;font-weight:500;color:var(--muted)}.tg button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow-seg)}
.fit{transform-origin:0 0;width:1640px}
.cov{width:1640px;padding:44px 56px;display:flex;flex-direction:column;gap:22px}
.cov h2{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px}.cov p{margin:0;color:var(--muted);max-width:980px;font-size:14px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.stat4{background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px;padding:14px 16px;display:flex;flex-direction:column}.stat4 b{font-size:28px;font-weight:600}.stat4 span{color:var(--muted)}
.legend2{display:flex;gap:22px;flex-wrap:wrap;align-items:center;background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px;padding:12px 16px}
.lg{display:inline-flex;align-items:center;gap:8px}.lg i{display:inline-block;width:34px;height:18px;border-radius:5px}.lg .n1{outline:2px solid var(--yellow);outline-offset:1px}.lg .n2{outline:2px dashed var(--amber);outline-offset:1px}.lg .n3{background:var(--note)}
table.cm{width:100%;border-collapse:collapse;background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px;overflow:hidden}table.cm th,table.cm td{text-align:left;padding:7px 12px;border-bottom:1px solid var(--line)}table.cm th{background:var(--card-2);font-size:11.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}table.cm a{color:var(--accent-ink);margin-right:8px}
.board{width:1640px;padding:44px 56px;display:flex;flex-direction:column;gap:22px;border-top:1px solid var(--line-2)}
.hd .hdt{display:flex;align-items:flex-end;gap:24px}.hd .hdt>div:first-child{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ey{display:flex;align-items:center;gap:10px;font:600 11.5px/1 var(--font-code);letter-spacing:.08em;color:var(--accent-ink)}.tier{padding:5px 9px;border-radius:99px;background:var(--text);color:var(--surface)}
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px}.ext{font-size:14px;color:var(--muted)}.ext b{color:var(--text)}
.vw{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:var(--seg)}.vw button{height:30px;padding:0 14px;border:0;border-radius:6px;background:transparent;font-size:13px;font-weight:500;color:var(--muted)}.vw button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow-seg)}
.wrap{display:flex;justify-content:flex-start}.dk{${darkCss};background:var(--card);padding:16px;border-radius:8px;color:var(--text)}
.win{flex:none;background:var(--surface);box-shadow:var(--shadow-win);border-radius:4px;overflow:hidden;position:relative}.win img{display:block;filter:var(--imgf,none)}
.v{width:100%;height:100%;display:flex;flex-direction:column;position:relative}.topw{overflow:hidden;flex:none}.stw{flex:none;overflow:hidden;height:24px}.mid{flex:1;min-height:0;display:flex}.railw{flex:none;width:25px;overflow:hidden;border-right:1px solid var(--line)}
.pg{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden;background:var(--surface)}
.tabnb{position:absolute;z-index:6;margin:0}.pg>.new{margin:14px 10px 0}
.nb{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;background:var(--note);color:var(--note-t);font:700 10px/1 var(--font-sans);font-style:normal;margin-left:6px;vertical-align:middle}
.new{outline:2px solid var(--yellow);outline-offset:2px;border-radius:8px;position:relative}.newtag{position:absolute;top:-10px;left:8px;background:var(--yellow);color:var(--on-yellow);font:700 9.5px/1 var(--font-code);letter-spacing:.1em;padding:3px 6px;border-radius:99px;z-index:2}
.part{outline:2px dashed var(--amber);outline-offset:2px;border-radius:8px;position:relative}.parttag{position:absolute;top:-10px;left:8px;background:var(--warn-soft);color:var(--warn-ink);border:1px solid var(--amber);font:700 9.5px/1 var(--font-code);letter-spacing:.1em;padding:2px 6px;border-radius:99px;z-index:2}
.ribw{margin:6px 10px 2px;flex:none}.rib{display:flex;height:84px;border:1px solid var(--line);border-radius:8px;background:var(--panel);padding:4px 6px;gap:2px}
.rg{display:flex;flex-direction:column;padding:0 14px;border-right:1px solid var(--line)}.rg:last-child{border:0}.rgb{display:flex;gap:8px;align-items:center;flex:1}.rgn{text-align:center;font-size:12px;color:var(--muted)}
.rbig{display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11.5px;line-height:13px;text-align:center;min-width:64px}.rcol{display:flex;flex-direction:column;gap:6px}.rsm{display:flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap}
.sn{display:flex;align-items:center;gap:2px;height:36px;padding:0 10px;border-bottom:1px solid var(--line);background:var(--surface);border-radius:8px}.sn button{height:28px;padding:0 12px;border:0;border-radius:6px;background:transparent;font-size:13px;font-weight:500;color:var(--muted)}.sn button.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}.sp{flex:1}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border:1px solid var(--line-2);border-radius:99px;font-size:12px;color:var(--text-2);background:var(--card)}
.bd{flex:1;min-height:0;overflow:hidden;padding:18px 16px 8px;display:flex;flex-direction:column;gap:12px}
.ctx{display:flex;gap:22px;align-items:center;color:var(--muted)}.ctx b{color:var(--text-2);margin-right:4px}.scn{padding:3px 10px;border:1px solid var(--line-2);border-radius:6px;background:var(--card)}
.kg{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.kpi{display:flex;flex-direction:column;gap:2px;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}.kpi span{font-size:11.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}.kpi b{font-size:19px;font-weight:600}.kpi em{font-style:normal;font-size:12px;color:var(--muted)}.kpi.hot b{color:var(--bad-ink)}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.sc{display:flex;gap:12px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 14px}.sc p{margin:2px 0 0;color:var(--muted);font-size:12px}.sc>div{flex:1}.go{color:var(--accent-ink);font-weight:600;font-size:12px}
h3{margin:4px 0 0;font-size:13px;font-weight:600;display:flex;gap:8px;align-items:center}
.two{display:grid;grid-template-columns:1fr 1fr;gap:20px}.two.w{grid-template-columns:1.1fr 1fr}.col{display:flex;flex-direction:column;gap:12px;min-width:0}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.fld{display:flex;flex-direction:column;gap:3px;min-width:0}.fld span{font-size:11.5px;color:var(--muted)}.fld em{font-style:normal;font-size:12px;color:var(--dim)}.inp{display:block;height:28px;padding:5px 8px;border:1px solid var(--line-2);border-radius:6px;background:var(--surface);font-weight:400;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.inp.ro{background:var(--card-2);color:var(--muted)}.inp.sel{background:var(--surface)}
.tb{width:100%;border-collapse:collapse;font-size:12.5px;background:var(--surface)}.tb th{background:var(--card);text-align:left;font-weight:600;font-size:11.5px;color:var(--muted);padding:6px 10px;border-bottom:1px solid var(--line-2)}.tb td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}.tb .n{text-align:right;font-variant-numeric:tabular-nums}.tb tr.dr td{background:var(--warn-soft)}.tb small{color:var(--muted)}.tb code{font:12px var(--font-code)}
.nw{white-space:nowrap}.miss{color:var(--warn-ink);font-weight:500}
.pl{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap;border:1px solid transparent}.pl.ok{background:var(--ok-soft);color:var(--ok-ink);border-color:var(--ok-line)}.pl.warn{background:var(--warn-soft);color:var(--warn-ink);border-color:var(--warn-line)}.pl.bad{background:var(--bad-soft);color:var(--bad-ink);border-color:var(--bad-line)}.pl.mut{background:var(--card-2);color:var(--text-2);border-color:var(--line-2)}.pl.smp{background:var(--card-2);color:var(--muted);border-color:var(--line-2);letter-spacing:.06em;font-size:12px}
.b{height:28px;padding:0 12px;border:1px solid var(--line-2);border-radius:6px;background:var(--surface);font-size:12.5px;font-weight:500;white-space:nowrap}.b.pri{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:600}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.row.top{justify-content:flex-start}.row.c{justify-content:center}.hint{color:var(--muted);font-size:12px}p.hint{margin:0}
.pick{padding-top:8px}.callout{background:var(--accent-soft);border:1px solid var(--line-2);border-radius:8px;padding:10px 12px;font-size:12.5px}
.legend{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}.cap2{display:flex;justify-content:space-between;padding:8px 10px;background:var(--card);border:1px solid var(--line);border-radius:8px}
.split{display:flex;gap:16px;align-items:flex-start}.split .main{flex:1;min-width:0}.side{width:340px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:8px;box-shadow:var(--shadow-pop);padding:12px;display:flex;flex-direction:column;gap:9px}.side .sh{display:flex;justify-content:space-between}.x{border:0;background:none;font-size:18px;line-height:1;color:var(--muted)}
.pop{position:absolute;z-index:7;width:300px;background:var(--surface);border:1px solid var(--line-2);border-radius:8px;box-shadow:var(--shadow-pop);padding:10px;display:flex;flex-direction:column;gap:6px}.pop button{text-align:left;border:0;background:none;padding:6px 8px;border-radius:6px}.pop button:hover{background:var(--card-2)}.pop small{color:var(--muted)}
.warnrow,.banner{display:flex;gap:10px;align-items:center;background:var(--warn-soft);border:1px solid var(--warn-line);border-radius:8px;padding:8px 12px;color:var(--text)}
.bar{display:block;width:150px;height:8px;border-radius:99px;background:var(--track);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent)}.bar.warn i{background:var(--warn)}.bar.bad i{background:var(--bad)}
.chk{display:flex;flex-direction:column}.ci{display:flex;align-items:center;gap:10px;padding:6px 8px;border-bottom:1px solid var(--line);font-size:12.5px}.ci span:nth-child(2){flex:1}.ci em{font-style:normal;color:var(--muted);font-size:12px}.dot{width:10px;height:10px;border-radius:50%;flex:none}.dot.ok{background:var(--ok)}.dot.bad{background:var(--bad)}.dot.warn{background:var(--warn)}.dot.mut{background:var(--dim)}
.em{display:flex;flex-direction:column;align-items:center;gap:8px;padding:48px 24px;text-align:center}.em p{margin:0;max-width:520px;color:var(--muted)}.em b{font-size:18px}.em small{color:var(--muted)}
.sk{display:flex;flex-direction:column;gap:10px}.skr{height:28px;border-radius:6px;background:var(--track);animation:pu 1.2s ease-in-out infinite}.skr.w30{width:30%}.skr.w60{width:60%}@keyframes pu{50%{opacity:.5}}@media (prefers-reduced-motion:reduce){.skr{animation:none}}
.err{background:var(--bad-soft);border:1px solid var(--bad-line);border-radius:8px;padding:10px 12px}.err.warn{background:var(--warn-soft);border-color:var(--warn-line)}.err p{margin:4px 0 0}
.pane{border:1px solid var(--line-2);border-radius:8px;overflow:hidden;background:var(--surface)}.pane.built{border-style:solid}.ph{display:flex;align-items:center;gap:10px;padding:6px 10px;background:var(--card);border-bottom:1px solid var(--line)}.ph span:first-child{display:flex;gap:6px;align-items:center;font-weight:600}.ph small{margin-left:auto;color:var(--muted)}.pb{padding:8px 10px}
.ns{display:flex;gap:10px;padding:8px 16px 12px;flex:none}.note{flex:1;display:flex;gap:8px;align-items:flex-start;background:var(--note);color:var(--note-t);border-radius:8px;padding:7px 10px;font-size:11.5px;line-height:16px}.note b{color:var(--yellow);font-weight:600}.note .nb{background:var(--yellow);color:var(--on-yellow);margin:1px 0 0;flex:none}
.nar{font-size:13px}.nsel{display:flex;gap:8px;align-items:center;padding:10px 12px}.nsel .inp{flex:1}.stack{display:flex;flex-direction:column;gap:10px;padding:0 12px}.mc{border:1px solid var(--line-2);border-radius:8px;padding:8px 10px}.mh{display:flex;justify-content:space-between;gap:8px;margin-bottom:6px}.mg{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;font-size:12px}.mg span{color:var(--muted)}
.aside{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;align-items:start}.card{background:var(--surface);box-shadow:var(--shadow-card);border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.lbl{font:600 10.5px/1.2 var(--font-code);letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}.must{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;line-height:17px}
.motion{display:flex;flex-direction:column;gap:6px;font-size:12.5px}.m{display:flex;gap:8px}.m span:first-child{font:600 11px var(--font-code);color:var(--accent-ink);white-space:nowrap}
.st{display:flex;flex-direction:column;gap:3px;border-top:1px solid var(--line);padding-top:7px}.sti{display:flex;align-items:center;gap:8px}.sid{font:600 11.5px var(--font-code)}.src{font:600 10px/1 var(--font-code);padding:3px 6px;border-radius:5px;background:var(--card-2);color:var(--muted)}
.stat{margin-left:auto;font:600 10.5px/1 var(--font-code);padding:3px 7px;border-radius:99px}.stat.built{background:var(--ok-soft);color:var(--ok-ink)}.stat.part{background:var(--warn-soft);color:var(--warn-ink)}.stat.new{background:var(--text);color:var(--surface)}
.stt{font-size:12.5px}.gap{font-size:12px;color:var(--warn-ink)}.where{display:flex;flex-direction:column;gap:6px;font-size:12.5px}
`;

const coverHtml = () => `<section class="cov" id="cover"><div class="ey"><span class="tier">CT-02</span><span>CONTRACT TAB · DESIGN CANVAS · DRAFT</span></div><h2>Solvarium Contract tab: every screen on the real chrome</h2><p>Agreement, milestones and liquidated damages, Exhibit A scope, Exhibit C schedule requirements, exposure and notices, all tied to the live schedule. After only: the app has no Contract tab today, so there is no Before. Every figure and name is a synthetic sample. Source: <code>docs/requirements/contract-tab.prd.md</code>. No app code starts until the owner approves.</p>
<div class="stats"><div class="stat4"><b>${BOARDS.length}</b><span>boards, ${BOARDS.reduce((n, b) => n + b.states.length, 0)} states</span></div><div class="stat4"><b>11</b><span>stories (CT-S1 to CT-S11)</span></div><div class="stat4"><b>${Object.keys(COVER).filter((k) => k.startsWith('CT-S')).length}</b><span>stories drawn on a board</span></div><div class="stat4"><b>3</b><span>widths: 1528 wide frame, 1024, 390 px</span></div></div>
<div class="legend2"><span class="lg"><i class="n1"></i>NEW: the app has nothing like it</span><span class="lg"><i class="n2"></i>PARTIAL: part exists, the note names where</span><span class="lg"><i class="n3"></i>Numbered navy note: behaviour a still cannot show</span><span class="lg">${pill('ok', 'BUILT')} existing, kept unchanged</span><span class="lg">${sample} synthetic data</span></div>
<table class="cm"><thead><tr><th>Story</th><th>What</th><th>Boards</th></tr></thead><tbody>${Object.entries(STORY).map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td><td>${(COVER[k] || []).map((b) => `<a href="#${b}">${b}</a>`).join('') || 'none (data work; see README)'}</td></tr>`).join('')}</tbody></table>
<p>Honest limits: the real chrome images are today's app (no Contract tab, no Contract rail icon), so those are marked. The app has no dark theme; board CT13 shows proposed dark tokens. Contract tab group, F number and key letter are open owner decisions (PRD D4).</p></section>`;

const js = `(()=>{const r=document.documentElement;
function fit(){const w=Math.min(1,Math.max(.5,document.documentElement.clientWidth/1640));document.querySelectorAll('.fit').forEach(f=>{f.style.zoom=w;});}
addEventListener('resize',fit);fit();
document.querySelectorAll('.vw button').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.b,s=+b.dataset.s;document.querySelectorAll('.vw button[data-b="'+id+'"]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('.st-'+id).forEach(e=>{e.hidden=(+e.dataset.st!==s);});}));
const tg=document.querySelectorAll('.tg button');function setT(t){if(t==='dark')r.dataset.theme='dark';else if(t==='light')r.dataset.theme='light';else delete r.dataset.theme;tg.forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.t===t)));try{localStorage.setItem('ct-theme',t)}catch(e){}}
tg.forEach(b=>b.addEventListener('click',()=>setT(b.dataset.t)));let t=null;try{t=localStorage.getItem('ct-theme')}catch(e){}if(t)setT(t);else{const d=matchMedia('(prefers-color-scheme: dark)').matches;tg.forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.t===(d?'dark':'light'))));}})();`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contract Tab Canvas</title><meta name="description" content="Design canvas for the Solvarium Contract tab: every screen on the real app chrome, with states, story coverage and sample data."><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"><style>${css}</style></head><body><header class="top"><h1>Contract tab canvas</h1><nav aria-label="Boards"><a href="#cover">Cover</a>${BOARDS.map((b) => `<a href="#${b.id}">${b.id}</a>`).join('')}</nav><div class="tg" role="group" aria-label="Theme"><button type="button" data-t="light" aria-pressed="false">Light</button><button type="button" data-t="dark" aria-pressed="false">Dark</button></div></header><div class="scroller"><div class="fit">${coverHtml()}${BOARDS.map(boardHtml).join('')}</div></div><script>${js}</script></body></html>`;
writeFileSync(OUT, html);
console.log('wrote', OUT, Math.round(html.length / 1024) + ' KB', 'boards', BOARDS.length);
