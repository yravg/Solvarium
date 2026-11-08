// Writes docs/design/optimize-canvas/index.html. Design source for G32, not app code.
// Chrome slices in assets/ are copied from new-schedule-canvas. Every figure is the synthetic 1 km road sample.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const OUT = fileURLToPath(new URL('index.html', import.meta.url));

const C = { teal: '#0A7473', orange: '#E8890C', yellow: '#F2B705' };
const ic = (paths, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const spark = ic(`<path d="M4 14l4-5 3 3 5-7 4 3" fill="none" stroke="${C.orange}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="16" cy="8" r="2.2" fill="${C.yellow}"/>`);
const smp = `<span class="pl smp" title="Synthetic sample">SAMPLE</span>`;
const btn = (t, k = '') => `<button type="button" class="b ${k}">${t}</button>`;
const neu = (h) => `<div class="new">${h}<span class="newtag">NEW</span></div>`;
const part = (h) => `<div class="part">${h}<span class="parttag">PARTIAL</span></div>`;
const money = (n) => 'USD ' + Math.round(n).toLocaleString('en-GB');
const notes = (rows) => `<div class="ns">${rows.map((t, i) => `<div class="note"><i class="nb">${i + 1}</i><span>${t}</span></div>`).join('')}</div>`;

const SCEN = [
  { id: 'cur', name: 'Current plan', type: 'Current', color: 'var(--text)', wd: '48–50', cd: '68–70', sols: [
    { n: 1, cd: 68, wd: 48, c: 392000, util: 72, crit: 18, end: '2026-03-13', type: 'Current' },
    { n: 2, cd: 70, wd: 50, c: 361000, util: 61, crit: 12, end: '2026-03-17', type: 'Current' },
  ] },
  { id: 'pav', name: 'Extra paver', type: 'Crew change', color: 'var(--accent)', wd: '44–46', cd: '62–64', sols: [
    { n: 3, cd: 63, wd: 45, c: 418000, util: 81, crit: 24, end: '2026-03-06', type: 'Crew change' },
    { n: 4, cd: 64, wd: 46, c: 401000, util: 76, crit: 21, end: '2026-03-09', type: 'Crew change' },
    { n: 5, cd: 62, wd: 44, c: 436000, util: 84, crit: 27, end: '2026-03-05', type: 'Crew change' },
  ] },
  { id: 'nit', name: 'Night paving', type: 'Night shift', color: 'var(--ok)', wd: '43–44', cd: '60–61', sols: [
    { n: 6, cd: 60, wd: 43, c: 462000, util: 88, crit: 31, end: '2026-03-02', type: 'Night shift' },
    { n: 7, cd: 61, wd: 44, c: 439000, util: 85, crit: 29, end: '2026-03-04', type: 'Night shift' },
  ] },
];
const flat = (scens = SCEN) => scens.flatMap((s) => s.sols.map((p) => ({ ...p, color: s.color, scenario: s.name })));

function scatter(points, o = {}) {
  if (!points.length) return '';
  const W = o.w || 720, H = o.h || 340, L = 52, R = 18, T = 16, B = 36;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs) - 1.4, x1 = Math.max(...xs) + 1.4;
  const y0 = Math.min(...ys) - 14000, y1 = Math.max(...ys) + 14000;
  const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const xt = [...new Set([0, 1, 2, 3].map((i) => Math.round(x0 + ((x1 - x0) * i) / 3)))];
  const yt = [...new Set([0, 1, 2, 3].map((i) => Math.round((y0 + ((y1 - y0) * i) / 3) / 20000) * 20000))];
  const grid = xt.map((v) => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${T}" y2="${H - B}" stroke="var(--line-2)"/><text x="${sx(v)}" y="${H - B + 14}" text-anchor="middle" fill="var(--muted)" font-size="11">${v}</text>`).join('')
    + yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line-2)"/><text x="${L - 4}" y="${sy(v) + 3}" text-anchor="end" fill="var(--muted)" font-size="11">${Math.round(v / 1000)}k</text>`).join('');
  const dots = points.map((p) => {
    const r = p.cluster ? 16 : 10;
    const ink = 'var(--on-accent)';
    const label = p.cluster ? `Solutions ${p.num}, clustered` : `Solution ${p.num}, ${p.x} calendar days, ${money(p.y)}`;
    return `<g role="img" aria-label="${label}" opacity="${p.dim ? 0.28 : 1}"><circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${r}" fill="${p.color}" stroke="${p.on ? 'var(--text)' : p.color}" stroke-width="${p.on ? 2 : 0}"/><text x="${sx(p.x)}" y="${sy(p.y) + (p.cluster ? 3 : 4)}" text-anchor="middle" fill="${ink}" font-size="${p.cluster ? 9 : 11}" font-weight="700">${p.num}</text>${p.fav ? `<text x="${sx(p.x) + r + 1}" y="${sy(p.y) - 6}" fill="var(--yellow)" font-size="13">★</text>` : ''}</g>`;
  }).join('');
  return `<svg class="sc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.x || 'Calendar days'} against ${o.y || 'total cost'}">${grid}<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" fill="var(--text-2)" font-size="11">${o.x || 'Calendar days'}</text><text x="14" y="${(T + H - B) / 2}" text-anchor="middle" fill="var(--text-2)" font-size="11" transform="rotate(-90 14 ${(T + H - B) / 2})">${o.y || 'Total cost'}</text>${dots}</svg>`;
}
const asPlot = (rows) => rows.map((p) => ({ x: p.cd, y: p.c, color: p.color, num: p.n, cluster: p.cluster, dim: p.dim, on: p.on, fav: p.fav }));

function scenList(scens, o = {}) {
  return `<div class="scen"><b class="sh">${o.listTitle || 'Scenarios'}</b>${scens.map((s) => `<div class="rk${s.on ? ' on' : ''}"><i class="swatch" style="background:${s.color}"></i><span><b>${s.name}</b><small>${s.wd} wd · ${s.cd} calendar days</small></span></div>`).join('')}${o.underList || ''}</div>`;
}
const head = (sub) => `<header class="oh"><b>Optimize</b><span>1 km road, sample</span>${smp}<span class="stp">${sub || ''}</span></header>`;
function bar(on, extra = '') {
  const tabs = [['plans', 'Plans'], ['scenarios', 'Scenarios'], ['solutions', 'Solutions']];
  return `<div class="fbar" role="tablist" aria-label="Filter">${tabs.map(([id, l]) => `<button type="button" class="${on === id ? 'on' : ''}" aria-pressed="${on === id}">${l}</button>`).join('')}${extra}</div>`;
}
function screen(o) {
  const scens = o.scens || SCEN;
  const left = `<div class="col">${o.left || scenList(scens, o)}</div>`;
  const chart = o.chart != null ? o.chart : scatter(asPlot(o.points || flat(scens)), o.plot || {});
  return `<div class="opg">${head(o.sub)}${o.banner || ''}${bar(o.tab || 'scenarios', o.barExtra || '')}<div class="op">${left}<div class="midc">${chart}${o.under || ''}${o.overlay || ''}</div></div></div>`;
}
const win = (inner) => `<div class="win" style="width:1528px;height:860px"><div class="v"><div class="topw"><img src="assets/c-L-top.png" width="1528" height="80" alt="Real title row and tab row"></div><div class="mid"><div class="railw"><img src="assets/c-L-rail.png" width="25" height="856" alt="Real icon rail"></div><main class="pg">${inner}</main></div><div class="stw"><img src="assets/c-L-status.png" width="1528" height="24" alt="Real status bar"></div></div></div>`;

const B = [];
const board = (id, title, code, picture, note) => B.push({ id, title, code, picture, note });

board('OP01', 'Page layout', 'O-01', win(screen({ sub: 'Scenarios', tab: 'scenarios' })), [
  '<b>NEW. O-01.</b> One page: a top filter for Plans, Scenarios or Solutions, the scenario list on the left with working days and calendar days, and the scatter on the right. It opens on any project.',
  '<b>PARTIAL.</b> Explore draws a scatter and a scenario list only inside a Development project (<code>ExploreScenarios.jsx:150</code>, list <code>ExploreScenarios.jsx:264-265</code>). That list has no Plans / Scenarios / Solutions bar. F185 draws one scenario on the What if tab (<code>F185WhatIf.jsx:21</code>).',
  '<b>Lives in</b> a new Optimize window. Explore and the What if tab stay where they are.',
]);

board('OP02', 'Two entries', 'O-02', win(screen({
  sub: 'Add solutions',
  banner: `<div class="acts">${part(btn(spark + ' Targeted Optimization'))}${neu(btn('Create New Scenario', 'p'))}</div>`,
})), [
  '<b>NEW.</b> Create New Scenario starts a scenario on this screen for the open project.',
  '<b>PARTIAL.</b> Targeted Optimization already runs from the time-cost acceleration panel (<code>Acceleration.jsx:220</code> <code>targetedOptimize</code>, run button <code>Acceleration.jsx:322</code>). Explore can add a what-if only in a Development project (<code>ExploreScenarios.jsx:231</code>).',
  '<b>Lives in</b> the top of the Optimize screen. The acceleration panel keeps its own run.',
]);

const axisMenu = neu(`<div class="menu"><b>Axes</b><div class="g2"><div><b class="sh">Horizontal</b><div class="rk on"><b>Calendar days</b></div><div class="rk"><b>Working days</b></div><div class="rk"><b>End date</b></div><div class="rk"><b>Milestone date</b></div></div><div><b class="sh">Vertical</b><div class="rk on"><b>Total cost</b></div><div class="rk"><b>Direct cost</b></div><div class="rk"><b>Idle cost</b></div></div></div></div>`);
board('OP03', 'Axes chooser', 'O-03', win(screen({ sub: 'Axes', overlay: `<div class="overlay">${axisMenu}</div>` })), [
  '<b>NEW.</b> The reader picks both axes. The default is calendar days across and total cost up. The other choices are working days, end date, a milestone date, and the parts of cost (direct, idle).',
  '<b>PARTIAL.</b> Explore always plots calendar days against cost (<code>ExploreScenarios.jsx:28</code>). F185 always plots working days against cost (<code>F185WhatIf.jsx:17</code>). Neither offers a chooser.',
  '<b>Lives in</b> a control on the scatter. Changing an axis redraws the same solutions.',
]);

const clustered = flat().filter((p) => p.n !== 5 && p.n !== 7).concat([{ n: '5·7', cd: 61.5, c: 437500, color: 'var(--ok)', cluster: true }]);
board('OP04', 'Clustering on', 'O-04', win(screen({
  sub: 'Clustering on',
  barExtra: neu('<span class="tgl"><span class="tg on"></span> Cluster near-equal</span>'),
  points: clustered,
  under: '<p class="hint">Solutions 5 and 7 are within 1 calendar day and 1% of cost, so they draw as one dot marked 5·7.</p>',
})), [
  '<b>NEW. O-04.</b> The toggle groups near-equal solutions. It is off until the reader turns it on. The dot keeps both solution numbers.',
  '<b>PARTIAL.</b> Explore can hide a whole scenario (<code>ExploreScenarios.jsx:239</code>). It does not group near-equal dots.',
  '<b>Lives in</b> the filter bar of the Optimize screen.',
]);

const palette = neu(`<div class="menu pal"><b>Extra paver colour</b><div class="row">${['var(--accent)', 'var(--ok)', 'var(--warn)', 'var(--text)'].map((c, i) => `<i class="swatch big${i === 0 ? ' pick' : ''}" style="background:${c}"></i>`).join('')}</div></div>`);
board('OP05', 'Colours and numbers', 'O-05', win(screen({
  sub: 'Numbered solutions',
  left: scenList(SCEN.map((s) => ({ ...s, on: s.id === 'pav' }))) + palette,
})), [
  '<b>NEW.</b> Each scenario has a colour the reader can change, and every solution is numbered on its dot.',
  '<b>PARTIAL.</b> Explore assigns a fixed colour per scenario (<code>ExploreScenarios.jsx:13</code>, <code>ExploreScenarios.jsx:19</code>) and the reader cannot change it. Dots are not numbered.',
  '<b>Lives in</b> the scenario list and the scatter of this screen.',
]);

const pop = neu(`<div class="popbox"><div class="tabs" role="tablist"><span class="on">Overview</span><span>Cost breakdown</span><span>Analyze solution</span></div><div class="pad"><b>Solution 3 · Extra paver</b><p>45 working days · ends 2026-03-06</p><p>${money(418000)}</p><p>Utilization 81% · Critical 24%</p></div></div>`);
board('OP06', 'Solution popover', 'O-06', win(screen({
  sub: 'Solution 3',
  points: flat().map((p) => ({ ...p, on: p.n === 3 })),
  overlay: `<div class="overlay bare">${pop}</div>`,
})), [
  '<b>NEW.</b> A popover on the dot, with Overview, Cost breakdown and Analyze solution. Overview shows duration, end date, cost, utilization and the critical share.',
  '<b>PARTIAL.</b> F185 opens a card with working days and cost only (<code>F185WhatIf.jsx:90-94</code>). Direct, idle and utilization already exist on the cost report (<code>costReport.js:1-16</code>) and are not in that card. Analyze solution is not a control today.',
  '<b>Lives in</b> on the scatter. Analyze solution opens that solution as a schedule the reader can inspect, and does not replace the open version.',
]);

board('OP07', 'One favourite', 'O-07', win(screen({
  sub: 'One favourite',
  points: flat().map((p) => ({ ...p, fav: p.n === 6, on: p.n === 6 })),
  underList: '<p class="hint">Favourite is solution 6. Starring it cleared solution 3. A project keeps one.</p>',
})), [
  '<b>NEW. O-07.</b> One favourite per project. Starring a solution clears the previous star. The star is kept with the project.',
  '<b>PARTIAL.</b> Nothing in Explore or F185 stores a favourite on a solution. Explore only hides a series (<code>ExploreScenarios.jsx:239</code>).',
  '<b>Lives in</b> the star on a dot and on its row.',
]);

const manyRows = [[3, 63, 418000, '81%', '24%'], [4, 64, 401000, '76%', '21%'], [6, 60, 462000, '88%', '31%']];
const manyTable = `<table class="tb"><thead><tr><th>#</th><th class="n">Calendar days</th><th class="n">Cost</th><th class="n">Utilization</th><th class="n">Critical</th></tr></thead><tbody>${manyRows.map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${money(r[2])}</td><td class="n">${r[3]}</td><td class="n">${r[4]}</td></tr>`).join('')}</tbody></table>`;
const ganttRows = [['Mobilise', 4, 22, 4, 18], ['Clear and grub', 18, 28, 12, 26], ['Asphalt', 52, 20, 44, 22], ['Handover', 74, 12, 66, 12]];
const gantt = `<div class="gb">${ganttRows.map((r) => `<div class="gr"><span>${r[0]}</span><div class="gl"><i style="left:${r[1]}%;width:${r[2]}%;background:var(--accent)"></i><i class="b2" style="left:${r[3]}%;width:${r[4]}%;background:var(--ok)"></i></div></div>`).join('')}<p class="hint"><i class="swatch" style="background:var(--accent)"></i> Solution 3 <i class="swatch" style="background:var(--ok)"></i> Solution 6</p></div>`;
const cmpMany = screen({
  tab: 'solutions', sub: '3 ticked',
  points: flat().map((p) => ({ ...p, on: [3, 4, 6].includes(p.n) })),
  overlay: `<div class="overlay">${neu(`<div class="modal"><b>Compare 3 solutions</b>${manyTable}<div class="row">${btn('Export CSV', 'p')}</div></div>`)}</div>`,
});
const cmpTwo = screen({
  tab: 'solutions', sub: 'Exactly 2',
  points: flat().map((p) => ({ ...p, on: p.n === 3 || p.n === 6 })),
  overlay: `<div class="overlay">${neu(`<div class="modal"><b>Solution 3 and solution 6</b><p class="hint">63 calendar days, ${money(418000)} against 60 calendar days, ${money(462000)}.</p>${gantt}<div class="row">${btn('Export CSV', 'p')}</div></div>`)}</div>`,
});
board('OP08', 'Compare', 'O-08', `<div class="stack">${win(cmpMany)}${win(cmpTwo)}</div>`, [
  '<b>NEW.</b> Tick two or more dots for a metrics table and a CSV. Tick exactly two for the detailed comparison: the same metrics, both schedules on one Gantt, and a CSV.',
  '<b>PARTIAL.</b> Explore compares exactly two solutions, with finish, cost, peak and the activities that move (<code>ExploreScenarios.jsx:125-145</code>). It has no table for three or more, no CSV, and no Gantt overlay.',
  '<b>Lives in</b> a modal on this screen. The open version is not replaced.',
]);

const pass = new Set([3, 4]);
const filters = neu(`<div class="flts">${[['Cost', 'at most 420,000'], ['Duration', 'at most 65 calendar days'], ['Utilization', 'at least 75%'], ['Criticality', 'at most 25%'], ['Type', 'Crew change']].map(([k, v]) => `<span class="chip on"><b>${k}</b> ${v}</span>`).join('')}</div>`);
board('OP09', 'Solutions filter', 'O-09', win(screen({
  tab: 'solutions', sub: '2 match',
  left: filters + scenList(SCEN, { listTitle: 'Still shown' }),
  points: flat().map((p) => ({ ...p, dim: !pass.has(p.n), on: p.n === 3 })),
  under: '<p class="hint">Solutions 3 and 4 match. The others stay on the chart, dimmed.</p>',
})), [
  '<b>NEW. O-09.</b> With Solutions selected, filter by cost, duration, utilization, criticality and solution type. This sample keeps the crew-change solutions at or under 65 calendar days, USD 420,000, 75% utilization and 25% critical.',
  '<b>PARTIAL.</b> Explore hides a whole scenario (<code>ExploreScenarios.jsx:239</code>). It does not filter solutions by these fields.',
  '<b>Lives in</b> the Solutions filter on this screen.',
]);

const PLANS = [
  { name: 'Version 1, baseline', color: 'var(--muted)', wd: '52', cd: '74', sols: [{ n: 1, cd: 74, c: 360000 }] },
  { name: 'Version 2, current', color: 'var(--accent)', wd: '48–50', cd: '68–70', on: true, sols: [{ n: 2, cd: 68, c: 392000 }, { n: 3, cd: 63, c: 418000 }] },
  { name: 'Version 3, night paving', color: 'var(--ok)', wd: '43–44', cd: '60–61', sols: [{ n: 4, cd: 60, c: 455000 }] },
];
board('OP10', 'Several plans', 'D-10', win(screen({
  tab: 'plans', sub: '3 plans',
  scens: PLANS,
  listTitle: 'Plans of this project',
  under: '<p class="hint">One run, three versions, one scatter. Version 2 is the open plan.</p>',
})), [
  '<b>NEW. D-10.</b> Tick more than one version of this project, run once, and read every plan on the same scatter.',
  '<b>PARTIAL.</b> A project is already its versions (<code>store.js:4</code>, listed at <code>ProjectsHome.jsx:167-169</code>). Optimize today runs on the open schedule only (<code>schedule.js:125</code>).',
  '<b>Lives in</b> the Plans filter. Opening a version still uses the existing version open.',
]);

const emptyRes = screen({ sub: 'No resources', chart: '<div class="empty" role="status"><b>No resources</b><p>This project has no crews, so cost, utilization and peak cannot be scored. Add resources, then run.</p></div>', points: [] });
const emptySol = screen({ sub: 'No solutions', scens: SCEN.map((s) => ({ ...s, sols: [], wd: '—', cd: '—' })), chart: '<div class="empty" role="status"><b>No solutions yet</b><p>Create a scenario or run Targeted Optimization. The open plan is unchanged until a solution exists.</p></div>', points: [] });
board('OP11', 'Empty', 'empty', `<div class="stack">${win(emptyRes)}${win(emptySol)}</div>`, [
  '<b>NEW.</b> No resources explains why cost cannot be scored. No solutions explains that the open plan is unchanged.',
  '<b>PARTIAL.</b> Explore hides the chart when a series has no points (<code>ExploreScenarios.jsx:27</code>). F185 sets a note when Generate adds nothing (<code>F185WhatIf.jsx:55</code>). Neither says the project has no resources.',
  '<b>Lives in</b> the scatter area of this screen.',
]);

board('OP12', 'Error', 'error', win(screen({
  sub: 'Not started',
  banner: '<div class="alert" role="alert"><b>Cannot optimize.</b> The last calculation stopped with an error. Fix it and run CPM (F9) first. Nothing was changed.</div>',
  points: [flat()[0]],
  under: '<p class="hint">If the search finds no feasible plan, the screen says so and keeps the plan you had.</p>',
})), [
  '<b>NEW</b> as a state of this screen: the reason, what to do next, and that nothing was written.',
  '<b>PARTIAL.</b> The search already refuses when the last calculation failed (<code>schedule.js:136</code>) and when no plan is feasible (<code>objective.js:115</code>). Both are a toast or a return value, not this screen.',
  '<b>Lives in</b> the Optimize screen until the next successful CPM.',
]);

const narrow = `<div class="narpg">${head('Scenarios')}${bar('scenarios')}${scenList([SCEN[1]])}<div class="midc">${scatter(asPlot(SCEN[1].sols.map((p) => ({ ...p, color: 'var(--accent)' }))), { w: 340, h: 200 })}</div><div class="rk on"><b>3</b><span>45 wd · 63 calendar days</span></div></div>`;
board('OP13', 'Narrow, 390 px', 'layout', `<div class="phone"><div class="topw sm"><img src="assets/c-L-top.png" alt=""></div><div class="mid sm"><div class="railw sm"><img src="assets/c-L-rail.png" alt=""></div><main class="pg">${narrow}</main></div><div class="stw sm"><img src="assets/c-L-status.png" alt=""></div></div>`, [
  '<b>NEW</b> layout only. At 390 px the filter, the scenario and the scatter stack. Nothing scrolls sideways.',
  '<b>PARTIAL.</b> The chrome slices are the real 1528 px images, cropped into this frame. The wide boards use them at full size.',
  '<b>Lives in</b> the same Optimize screen.',
]);

if (B.length !== 13) throw new Error('expected 13 boards, got ' + B.length);

const COV = [
  ['O-01', 'Top filter (Plans, Scenarios, Solutions), scenario list with working days and calendar days, scatter on the right', 'OP01', 'NEW. Explore list is Development-only (<code>ExploreScenarios.jsx:264</code>).'],
  ['O-02', 'Targeted Optimization and Create New Scenario', 'OP02', 'PARTIAL Targeted Optimization (<code>Acceleration.jsx:220</code>, <code>Acceleration.jsx:322</code>). NEW Create New Scenario on this screen.'],
  ['O-03', 'Axes chooser. Default is calendar days and total cost', 'OP03', 'NEW chooser. PARTIAL fixed pairs (<code>ExploreScenarios.jsx:28</code>, <code>F185WhatIf.jsx:17</code>).'],
  ['O-04', 'Clustering toggle for near-equal solutions', 'OP04', 'NEW. Explore only hides a scenario (<code>ExploreScenarios.jsx:239</code>).'],
  ['O-05', 'A colour per scenario the reader can change, and numbered solutions', 'OP05', 'PARTIAL fixed colours (<code>ExploreScenarios.jsx:13</code>). NEW colour change and numbers.'],
  ['O-06', 'Popover: Overview, Cost breakdown, Analyze solution', 'OP06', 'PARTIAL days and cost (<code>F185WhatIf.jsx:90</code>), utilization (<code>costReport.js:16</code>). NEW popover, end date, critical share, Analyze solution.'],
  ['O-07', 'One favourite per project; a new star clears the old', 'OP07', 'NEW. No solution favourite in Explore or F185.'],
  ['O-08', 'Two or more: metrics table and CSV. Exactly two: Gantt overlay and CSV', 'OP08', 'PARTIAL two-solution compare (<code>ExploreScenarios.jsx:125</code>). NEW table, CSV and Gantt overlay.'],
  ['O-09', 'Filter solutions by cost, duration, utilization, criticality and type', 'OP09', 'NEW. Explore hides a series only (<code>ExploreScenarios.jsx:239</code>).'],
  ['D-10', 'Optimize over several plans of one project', 'OP10', 'NEW run across versions. PARTIAL version list (<code>store.js:4</code>, <code>ProjectsHome.jsx:167</code>).'],
];

const cover = () => `<section class="cov" id="cover"><div class="ey">G32 · OPTIMIZE SCREEN · DESIGN CANVAS · DRAFT</div>
<h2>One Optimize screen on any open project</h2>
<p>The page is a filter bar, a scenario list and a scatter. From there: two ways in, a choice of axes, clustering, colours and numbers, a solution popover, one favourite, a compare modal, solution filters, and a run across several versions. Figures use the synthetic 1 km road sample. No app code until the owner has looked at this canvas.</p>
<table class="cm"><thead><tr><th>Id</th><th>Behaviour</th><th>Board</th><th>NEW or PARTIAL</th></tr></thead><tbody>${COV.map(([a, b, c, d]) => `<tr><td>${a}</td><td>${b}</td><td><a href="#${c}">${c}</a></td><td>${d}</td></tr>`).join('')}</tbody></table>
<p class="mn">OP11 is empty, OP12 is the error, OP13 is the same screen at 390 px. They are states, not extra inventory ids.</p></section>`;

const boardHtml = (b) => `<section class="board" id="${b.id}"><div class="hd"><div><span class="tier">${b.id}</span><h3>${b.title}</h3><small>${b.code}</small></div></div><div class="fit-in">${b.picture}</div>${notes(b.note)}</section>`;

const CSS = `:root{--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--ok:#16A34A;--ok-ink:#166534;--ok-soft:#ECF8F0;--warn:#CA8A04;--warn-ink:#854D0E;--warn-soft:#FDF6E3;--bad:#DC2626;--bad-ink:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--note:#171717;--note-t:#FAFAFA;--yellow:#FFC91B;--on-yellow:#171717;--amber:#8A5300;--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04);--imgf:none}
:root[data-theme=dark]{color-scheme:dark;--panel:#1A1A1A;--card:#101010;--card-2:#262626;--line:#2E2E2E;--line-2:#3A3A3A;--surface:#171717;--accent:#2DB3B0;--accent-soft:rgba(45,179,176,.16);--on-accent:#04201F;--accent-ink:#4FD1CD;--text:#F2F2F2;--text-2:#D0D0D0;--muted:#A8A8A8;--ok:#34D399;--ok-ink:#6EE7A0;--ok-soft:#12281A;--warn:#F2C45B;--warn-ink:#F2C45B;--warn-soft:#2B2410;--bad:#F87171;--bad-ink:#FF9A9A;--bad-soft:#2D1515;--bad-line:#5E2626;--note:#2A2A2A;--note-t:#F2F2F2;--yellow:#FFC91B;--on-yellow:#171717;--imgf:invert(.92) hue-rotate(180deg);--shadow-win:0 0 0 .5px rgba(255,255,255,.12),0 8px 24px -8px rgba(0,0,0,.6)}
*{box-sizing:border-box}html{background:var(--card)}body{margin:0;background:var(--card);color:var(--text);font-family:var(--font-sans);font-size:13px;line-height:1.45}
button{font:inherit;color:inherit;cursor:pointer}a{color:var(--accent-ink)}button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
img{filter:var(--imgf);display:block}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;padding:10px 24px;background:var(--surface);border-bottom:1px solid var(--line-2)}.top h1{margin:0;font-size:15px;font-weight:600}.top nav{display:flex;gap:4px;flex:1;overflow-x:auto}.top nav a{flex:none;padding:3px 8px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:12px}
.tg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:rgba(127,127,127,.14)}.tg button{height:26px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--muted)}.tg button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.fit{transform-origin:0 0;width:1640px}.cov,.board{width:1640px;padding:28px 40px 36px;display:flex;flex-direction:column;gap:14px;border-top:1px solid var(--line-2)}
.cov h2{margin:0;font-size:28px;font-weight:600}.cov p{margin:0;color:var(--muted);max-width:980px}.ey{font-size:12px;letter-spacing:.06em;color:var(--muted)}
.tier{display:inline-block;background:var(--text);color:var(--surface);border-radius:4px;padding:1px 7px;font-size:12px;font-weight:600;margin-right:8px}
.hd h3{display:inline;margin:0;font-size:20px}.hd small{display:block;color:var(--muted);margin-top:4px}
table.cm,.tb{width:100%;border-collapse:collapse;background:var(--surface)}table.cm th,table.cm td,.tb th,.tb td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}.tb .n{text-align:right;font-variant-numeric:tabular-nums}
.win{background:var(--surface);box-shadow:var(--shadow-win);border-radius:4px;overflow:hidden}.v{height:100%;display:flex;flex-direction:column}.topw,.stw{flex:none;overflow:hidden;height:80px}.stw{height:24px}.mid{flex:1;display:flex;min-height:0}.railw{width:25px;overflow:hidden;border-right:1px solid var(--line)}.pg{flex:1;position:relative;background:var(--panel);min-width:0;overflow:hidden}
.b{height:30px;padding:0 12px;border:1px solid var(--line-2);border-radius:8px;background:var(--card);font-weight:600;font-size:12px;display:inline-flex;gap:6px;align-items:center}.b.p{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.oh{display:flex;gap:10px;align-items:center;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--line)}.oh b{font-size:15px}.stp{margin-left:auto;color:var(--muted)}
.fbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:6px 10px;background:var(--surface);border-bottom:1px solid var(--line)}.fbar button{height:28px;padding:0 10px;border:1px solid var(--line-2);border-radius:99px;background:var(--surface);font-weight:600;font-size:12px}.fbar button.on{background:var(--text);color:var(--surface);border-color:var(--text)}
.opg{height:100%;display:flex;flex-direction:column;min-height:0}.op{display:grid;grid-template-columns:280px 1fr;flex:1;min-height:0}.midc{position:relative;min-width:0;padding:8px;display:flex;flex-direction:column;gap:6px}.sc{width:100%;height:auto;background:var(--surface);border-radius:8px;box-shadow:var(--shadow-card)}
.col{min-width:0;min-height:0;overflow:auto;background:var(--surface);border-right:1px solid var(--line)}
.sh{font-size:12px;color:var(--muted)}.rk{display:flex;gap:8px;align-items:center;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--panel);margin-bottom:4px}.rk b{display:block}.rk small{display:block;color:var(--muted);font-weight:400}.rk.on{border-color:var(--accent);background:var(--accent-soft)}
.hint{margin:0;color:var(--muted);font-size:12px}.pl{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--card-2)}.pl.smp{color:var(--muted)}
.tgl{display:inline-flex;gap:8px;align-items:center;margin-left:8px;font-size:12px;font-weight:600}.tgl .tg{width:30px;height:18px;border-radius:99px;background:var(--line-2);position:relative}.tgl .tg::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff}.tgl .tg.on{background:var(--accent)}.tgl .tg.on::after{left:14px}
.alert{margin:8px;padding:8px 12px;background:var(--bad-soft);color:var(--bad-ink);border:1px solid var(--bad-line);border-radius:8px}
.empty{margin:24px;max-width:440px;padding:16px;background:var(--surface);border-radius:8px;box-shadow:var(--shadow-card)}.empty b{display:block;margin-bottom:4px}
.new,.part{position:relative;outline:2px solid var(--yellow);outline-offset:3px;border-radius:8px}.part{outline-style:dashed;outline-color:var(--amber)}.newtag,.parttag{position:absolute;top:-9px;left:8px;font-size:11px;font-weight:700;background:var(--yellow);color:var(--on-yellow);padding:0 4px;border-radius:3px;z-index:2}.parttag{background:var(--amber);color:#fff}
.acts{display:flex;gap:10px;align-items:center;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--line)}
.overlay{position:absolute;inset:0;background:rgba(0,0,0,.28);display:flex;align-items:flex-start;justify-content:center;z-index:5;padding:16px}.overlay.bare{background:transparent;justify-content:flex-end;align-items:flex-start}
.menu,.modal,.popbox{background:var(--surface);border-radius:10px;padding:12px;box-shadow:var(--shadow-win);display:flex;flex-direction:column;gap:8px}.menu{width:420px}.menu.pal{width:auto}.modal{width:560px;max-height:100%;overflow:auto}.popbox{width:300px}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line)}.tabs span{padding:6px 8px;font-size:12px;font-weight:600;color:var(--muted)}.tabs .on{color:var(--accent-ink);border-bottom:2px solid var(--accent)}.pad p{margin:4px 0}
.swatch{display:inline-block;width:10px;height:10px;border-radius:50%;flex:none}.swatch.big{width:22px;height:22px}.swatch.pick{outline:2px solid var(--text);outline-offset:2px}
.flts{display:flex;flex-direction:column;gap:4px;margin:8px}.chip{padding:3px 8px;border:1px solid var(--line-2);border-radius:99px;font-size:12px;background:var(--surface)}.chip.on{background:var(--text);color:var(--surface);border-color:var(--text)}.chip b{margin-right:4px}
.gb{display:flex;flex-direction:column;gap:6px}.gr{display:flex;align-items:center;gap:8px}.gr span{width:110px;font-size:12px}.gl{position:relative;flex:1;height:18px;background:var(--panel);border-radius:3px}.gl i{position:absolute;top:2px;height:6px;border-radius:2px}.gl i.b2{top:10px}
.row{display:flex;gap:8px;align-items:center}.pal .row{margin-top:4px}
.stack{display:flex;flex-direction:column;gap:16px}
.phone{width:390px;height:760px;background:var(--surface);box-shadow:var(--shadow-win);border-radius:8px;overflow:hidden;display:flex;flex-direction:column}
.phone .topw.sm,.phone .stw.sm{height:22px;overflow:hidden}.phone .topw.sm img,.phone .stw.sm img{width:390px;height:22px;object-fit:cover;object-position:left top}
.phone .mid.sm{flex:1;display:flex;min-height:0;min-width:0}.phone .railw.sm{width:18px;overflow:hidden;flex:none}.phone .railw.sm img{width:18px;height:100%;object-fit:cover}.phone .pg{flex:1;min-width:0}
.narpg{padding:8px;display:flex;flex-direction:column;gap:8px;height:100%;overflow:auto;min-width:0}
.scen{padding:8px;display:flex;flex-direction:column}
.ns{display:grid;gap:6px}.note{display:flex;gap:8px}.nb{flex:none;width:20px;height:20px;border-radius:50%;background:var(--note);color:var(--note-t);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:600}
code{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:var(--card-2);padding:0 4px;border-radius:3px}.mn{font-size:12px}
.fit-in{overflow:auto}`;

const JS = `(function(){var fit=document.querySelector('.fit'),sp=document.getElementById('sp');function rs(){var s=Math.min(1,innerWidth/1640);fit.style.transform='scale('+s+')';sp.style.height=fit.offsetHeight*s+'px'}addEventListener('resize',rs);addEventListener('load',rs);rs();document.querySelectorAll('.tgt [data-t]').forEach(function(x){x.onclick=function(){document.documentElement.dataset.theme=x.dataset.t;document.querySelectorAll('.tgt [data-t]').forEach(function(y){y.setAttribute('aria-pressed',String(y===x))})}});})();`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Optimize canvas</title><meta name="description" content="Design canvas of one Optimize screen on any Solvarium project."><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"><style>${CSS}</style></head><body>
<div class="top"><h1>Optimize canvas</h1><nav aria-label="Boards"><a href="#cover">Cover</a>${B.map((b) => `<a href="#${b.id}">${b.id}</a>`).join('')}</nav><span class="tg tgt" role="group" aria-label="Theme"><button type="button" data-t="light" aria-pressed="true">Light</button><button type="button" data-t="dark" aria-pressed="false">Dark</button></span></div>
<div id="sp"><div class="fit">${cover()}${B.map(boardHtml).join('')}</div></div><script>${JS}</script></body></html>`;
writeFileSync(OUT, html);
console.log('wrote', OUT, B.length, 'boards', Math.round(html.length / 1024) + ' KB');
