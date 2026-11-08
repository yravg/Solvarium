// Writes docs/design/optimize-canvas/index.html. Design source for G32, not app code.
// Chrome slices in assets/ are copied from new-schedule-canvas. Every figure is the synthetic 1 km road sample.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const OUT = fileURLToPath(new URL('index.html', import.meta.url));

const C = { teal: '#0A7473', blue: '#2F6FDE', orange: '#E8890C', yellow: '#F2B705', green: '#16A34A' };
const ic = (paths, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const I = {
  spark: ic(`<path d="M4 14l4-5 3 3 5-7 4 3" fill="none" stroke="${C.orange}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="16" cy="8" r="2.2" fill="${C.yellow}"/>`),
  calc: ic(`<rect x="3" y="3" width="18" height="18" rx="3" fill="${C.teal}"/><rect x="7" y="7" width="10" height="2" fill="#fff"/><rect x="7" y="11" width="4" height="2" fill="#fff"/><rect x="13" y="11" width="4" height="2" fill="#fff"/><rect x="7" y="15" width="10" height="2" fill="#fff"/>`),
  level: ic(`<rect x="3" y="14" width="5" height="7" rx="1" fill="${C.blue}"/><rect x="10" y="9" width="5" height="12" rx="1" fill="${C.teal}"/><rect x="17" y="4" width="5" height="17" rx="1" fill="${C.orange}"/>`),
  star: (on) => ic(`<path d="M12 3l2.4 5.6L20 9.2l-4.2 3.8L17 19l-5-3-5 3 1.2-6L4 9.2l5.6-.6z" fill="${on ? '#FFC91B' : 'none'}" stroke="${on ? '#8A5300' : '#636363'}" stroke-width="1.4"/>`, 14),
};
const smp = `<span class="pl smp" title="Synthetic sample">SAMPLE</span>`;
const btn = (t, k = '') => `<button type="button" class="b ${k}">${t}</button>`;
const neu = (h) => `<div class="new">${h}<span class="newtag">NEW</span></div>`;
const part = (h) => `<div class="part">${h}<span class="parttag">PARTIAL</span></div>`;
const money = (n) => 'USD ' + Math.round(n).toLocaleString('en-GB');
const notes = (rows) => `<div class="ns">${rows.map((t, i) => `<div class="note"><i class="nb">${i + 1}</i><span>${t}</span></div>`).join('')}</div>`;

const BASE = { id: 'Base', d: 48, c: 392000, peak: 4, fav: false, base: true, res: 'Paver 1, Grader 2' };
const SOLS = [
  { id: 'S1', d: 46, c: 401000, peak: 5, fav: false, res: 'Grader 2' },
  { id: 'S2', d: 45, c: 418000, peak: 6, fav: true, res: 'Paver 2' },
  { id: 'S3', d: 44, c: 436000, peak: 7, fav: false, res: 'Paver 2, Roller 3' },
  { id: 'S4', d: 47, c: 388000, peak: 4, fav: true, res: 'Same crews, tighter order' },
  { id: 'S5', d: 44, c: 439000, peak: 7, fav: false, res: 'Paver 2, Roller 3' },
  { id: 'S6', d: 50, c: 361000, peak: 3, fav: false, res: 'Paver 1' },
  { id: 'S7', d: 43, c: 462000, peak: 8, fav: false, res: 'Paver 2, night crew' },
  { id: 'S8', d: 46, c: 404000, peak: 5, fav: false, res: 'Grader 2' },
];
const ALL = [BASE, ...SOLS];

function scatter(points, o = {}) {
  const W = o.w || 640, H = o.h || 320, L = 56, R = 16, T = 14, B = 36;
  const ds = points.map((p) => p.d), cs = points.map((p) => p.c);
  const d0 = Math.min(...ds) - 1.2, d1 = Math.max(...ds) + 1.2;
  const c0 = Math.min(...cs) - 12000, c1 = Math.max(...cs) + 12000;
  const sx = (d) => L + ((d - d0) / (d1 - d0)) * (W - L - R);
  const sy = (c) => H - B - ((c - c0) / (c1 - c0)) * (H - T - B);
  const xt = [44, 46, 48, 50].filter((v) => v >= d0 + 0.4 && v <= d1 - 0.4);
  const yt = [360000, 400000, 440000].filter((v) => v > c0 && v < c1);
  const grid = xt.map((v) => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${T}" y2="${H - B}" stroke="var(--line-2)"/><text x="${sx(v)}" y="${H - B + 14}" text-anchor="middle" fill="var(--muted)" font-size="11">${v}</text>`).join('')
    + yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line-2)"/><text x="${L - 6}" y="${sy(v) + 3}" text-anchor="end" fill="var(--muted)" font-size="11">${Math.round(v / 1000)}k</text>`).join('');
  const dots = points.map((p) => {
    const dim = p.dim ? ' opacity="0.28"' : '';
    const col = p.color || (p.base ? 'var(--text)' : 'var(--accent)');
    const r = p.n ? 11 : p.on ? 8 : 6;
    const label = p.n ? `${p.n} near-equal` : `${p.id}, ${p.d} working days, ${money(p.c)}`;
    const body = p.base
      ? `<circle cx="${sx(p.d)}" cy="${sy(p.c)}" r="7" fill="var(--surface)" stroke="${col}" stroke-width="2"${dim}/>`
      : `<circle cx="${sx(p.d)}" cy="${sy(p.c)}" r="${r}" fill="${col}" stroke="${p.on ? 'var(--text)' : col}" stroke-width="${p.on ? 2 : 0}"${dim}/>`;
    const num = p.n ? `<text x="${sx(p.d)}" y="${sy(p.c) + 4}" text-anchor="middle" fill="var(--on-accent)" font-size="11" font-weight="700">${p.n}</text>` : '';
    const star = p.fav ? `<text x="${sx(p.d) + r + 2}" y="${sy(p.c) - 4}" fill="var(--yellow)" font-size="12">★</text>` : '';
    return `<g role="img" aria-label="${label}">${body}${num}${star}</g>`;
  }).join('');
  return `<svg class="sc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Working days against cost">
    ${grid}
    <text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" fill="var(--text-2)" font-size="11">Working days</text>
    <text x="12" y="${(T + H - B) / 2}" text-anchor="middle" fill="var(--text-2)" font-size="11" transform="rotate(-90 12 ${(T + H - B) / 2})">Cost</text>
    ${dots}
  </svg>`;
}

const rank = (on = 'Duration') => {
  const presets = ['ALICE Default', 'Duration', 'Resources', 'Cost'].map((t) => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('');
  const rows = [['1', 'Finish'], ['2', 'Cost'], ['3', 'Number of crews'], ['4', 'Idle time']].map(([n, t]) => `<div class="rk"><i>${n}</i><b>${t}</b><em>drag</em></div>`).join('');
  return `<div class="obj"><b class="sh">Preset</b><div class="sg">${presets}</div><b class="sh">Rank, first decides</b>${rows}<label class="fld"><span>Max run time</span><b class="inp">8 s</b></label></div>`;
};
const ribbon = (on) => `<div class="rb" role="toolbar" aria-label="Schedule">${I.calc}<span class="rbl">Schedule</span>${btn(I.calc + ' Calculate')}${btn(I.level + ' Level')}${btn(I.spark + ' Optimize', on ? 'p' : '')}</div>`;
const head = (sub) => `<header class="oh"><b>Optimize</b><span>1 km road, sample</span><span class="pl">Version 2, current</span>${smp}<span class="stp">${sub || ''}</span></header>`;

const row = (p, o = {}) => `<div class="sr${p.on ? ' on' : ''}${p.dim ? ' dim' : ''}"><span>${p.base ? '' : I.star(p.fav)} <b>${p.id}</b></span><span class="n">${p.d} wd</span><span class="n">${money(p.c)}</span><span class="n">peak ${p.peak}</span></div>`;

function page(o) {
  const list = (o.list || SOLS).map((p) => row(p)).join('');
  const side = o.card || `<div class="lst"><b class="sh">Solutions ${o.count || ''}</b>${o.filters || ''}${list}</div>`;
  const left = o.left === false ? '' : `<div class="col">${o.left || rank()}</div>`;
  const right = o.right === false ? '' : `<div class="col r">${o.right || side}</div>`;
  return `<div class="opg">${head(o.sub)}${o.banner || ''}<div class="op${o.stack ? ' stack' : ''}">${left}<div class="midc">${o.chart || scatter(o.points || ALL, o.plot)}${o.under || ''}</div>${right}</div></div>`;
}

const filters = (on) => `<div class="flts">${[['Finish', 'at most 46 wd', on.f], ['Cost', 'at most 420,000', on.c], ['Resource peak', 'at most 6', on.r], ['Favourites', 'starred only', on.v]].map(([k, v, a]) => `<span class="chip${a ? ' on' : ''}"><b>${k}</b> ${v}</span>`).join('')}</div>`;

const win = (inner, o = {}) => {
  const w = o.w || 1528, h = o.h || 860;
  return `<div class="win" style="width:${w}px;height:${h}px"><div class="v"><div class="topw"><img src="assets/c-L-top.png" width="1528" height="80" alt="Real title row and tab row"></div><div class="mid"><div class="railw"><img src="assets/c-L-rail.png" width="25" height="856" alt="Real icon rail"></div><main class="pg">${inner}</main></div><div class="stw"><img src="assets/c-L-status.png" width="1528" height="24" alt="Real status bar"></div></div></div>`;
};

const gantt = [['Mobilise', 8], ['Clear and grub', 14], ['Subgrade', 22], ['Base course', 18], ['Asphalt', 16], ['Handover', 6]].map((r, i) => `<div class="gr"><span>${r[0]}</span><i style="width:${r[1] * 3.2}%;margin-left:${i * 8}%"></i></div>`).join('');

const B = [];
const board = (id, title, code, picture, note) => B.push({ id, title, code, picture, note });

board('OP01', 'Entry from the ribbon', 'O-01', win(`<div class="sched">${ribbon(false)}<div class="stage"><div class="gt">${gantt}</div>
  ${neu(`<div class="pop"><b>Optimize</b><div class="hi">${I.spark} Open Optimize</div><div class="muted">Today this button starts the search at once.</div></div>`)}
</div></div>`), [
  '<b>NEW.</b> Optimize on the Schedule ribbon opens this screen for the project that is already open. It is not limited to Development projects.',
  '<b>PARTIAL.</b> The same button is <code>cmd:optimize</code> and calls <code>runOptimize</code> immediately (<code>styleBars.js:22</code>, <code>commands.js:212</code>, <code>schedule.js:125</code>). The Model tab Optimize group opens F90 rows, not a scatter (<code>ribbon.js:106</code>).',
  '<b>Lives in</b> the Schedule ribbon of any open project. The screen is a new window; no feature id is assigned on this canvas.',
]);

board('OP02', 'Objectives', 'O-02', win(page({
  sub: 'Set the rank, then run',
  points: [BASE],
  count: '',
  list: [],
  under: '<p class="hint">No solutions yet. Run keeps the current plan until a better one is found.</p>',
  left: neu(rank('Duration')),
})), [
  '<b>NEW</b> on this screen: drag to rank, for any open project. Presets are ALICE Default, Duration, Resources, Cost.',
  '<b>PARTIAL.</b> The rank, the four presets and the max run time already exist (<code>objective.js:26-30</code>, <code>objective.js:100</code>). The PlanLab row <code>alice-ranked</code> exposes them as a preset index and a seconds field (<code>planlabFeatures.js:164</code>, <code>planlabRunners.js:85-87</code>, <code>plparity.js:79-83</code>).',
  '<b>Lives in</b> the left column of the Optimize screen. F90 stays the parity row it is.',
]);

board('OP03', 'Running', 'O-03', win(page({
  sub: 'Searching',
  banner: part('<div class="run" role="status"><b>1,240 of 4,000</b> tried · 6 improvements · best 46 wd<button type="button" class="b">Cancel, keep best</button></div>'),
  points: [BASE, SOLS[0], SOLS[7]].map((p, i) => ({ ...p, dim: i === 2 })),
  list: [SOLS[0]],
  count: '1 so far',
  left: rank('Duration'),
})), [
  '<b>NEW.</b> Progress stays on this screen, and each improvement appears on the scatter. Cancel keeps the best plan so far.',
  '<b>PARTIAL.</b> The search overlay already counts tried, improvements, best and Cancel (<code>optOverlay.js:1-36</code>). Pause, resume and stop-and-keep sit on the performance window (<code>F25Window.jsx:145-149</code>). A failed last calculation refuses to start (<code>schedule.js:136</code>).',
  '<b>Lives in</b> the Optimize screen while <code>runOptimize</code> is in phase searching. A Spider-profile project still uses the day-grid search; the performance note says so (<code>F25Window.jsx:142</code>). This canvas does not add a Spider-minute search.',
]);

board('OP04', 'Solutions scatter', 'O-05', win(page({
  sub: '8 solutions',
  chart: neu(scatter(ALL.map((p) => ({ ...p, on: p.id === 'S2' })))),
  list: SOLS.map((p) => ({ ...p, on: p.id === 'S2' })),
  count: '8',
  under: '<p class="hint">Hollow ring is the current plan, 48 wd, USD 392,000. Lower and to the left is sooner and cheaper.</p>',
})), [
  '<b>NEW</b> as the main view of Optimize on any open project. Axes are working days and cost, the same pair the What if card scores.',
  '<b>PARTIAL.</b> Development Explore draws calendar days against cost (<code>ExploreScenarios.jsx:1-4</code>, scatter <code>ExploreScenarios.jsx:34</code>). F185 What if draws working days against cost for one scenario (<code>F185WhatIf.jsx:1-4</code>, <code>F185WhatIf.jsx:21</code>, scored by <code>whatIf.js:16</code>).',
  '<b>Lives in</b> the centre of the Optimize screen. Explore and the What if tab stay where they are.',
]);

const clustered = [
  BASE,
  { id: 'S1 + S8', d: 46, c: 402500, n: 2, fav: false },
  SOLS[1],
  { id: 'S3 + S5', d: 44, c: 437500, n: 2 },
  SOLS[3], SOLS[5], SOLS[6],
];
board('OP05', 'Clustering on', 'O-04', win(page({
  sub: 'Clustering on',
  chart: neu(scatter(clustered)),
  list: [
    { id: 'Cluster, S1 and S8', d: 46, c: 402500, peak: 5, fav: false },
    SOLS[1],
    { id: 'Cluster, S3 and S5', d: 44, c: 437500, peak: 7, fav: false },
    SOLS[3], SOLS[5], SOLS[6],
  ],
  count: '6 groups',
  under: '<p class="hint">A group is solutions within 1 working day and 1% of cost. The toggle is on.</p>',
  left: rank('Duration') + neu('<div class="tgl"><span class="tg on"></span> Cluster near-equal solutions</div>'),
})), [
  '<b>NEW. O-04.</b> One toggle groups near-equal solutions so the cloud does not draw the same plan twice. Expanding a group lists S1 and S8, or S3 and S5.',
  '<b>PARTIAL.</b> Nothing in Explore or F185 groups dots. Explore only hides a whole scenario (<code>ExploreScenarios.jsx:239</code>).',
  '<b>Lives in</b> a switch on the Optimize screen, off by default. The scatter and the list use the same groups.',
]);

const shown = SOLS.map((p) => ({ ...p, dim: !(p.d <= 46 && p.c <= 420000 && p.peak <= 6 && p.fav), on: p.id === 'S2' }));
board('OP06', 'Filter and favourites', 'O-09', win(page({
  sub: '1 solution matches',
  filters: neu(filters({ f: true, c: true, r: true, v: true })),
  chart: scatter(ALL.map((p) => ({ ...p, dim: p.id !== 'S2' && p.id !== 'Base', on: p.id === 'S2', fav: p.fav }))),
  list: shown,
  count: '1 of 8',
})), [
  '<b>NEW. O-09.</b> Filter by finish, cost, resource peak and favourite. The star marks a solution and is kept with the project. Active filters here leave S2 only: 45 wd, USD 418,000, peak 6, starred.',
  '<b>PARTIAL.</b> Explore can hide a scenario series (<code>ExploreScenarios.jsx:239</code>) and shows peak in the point label (<code>ExploreScenarios.jsx:43</code>). There is no favourite on a solution.',
  '<b>Lives in</b> the filter row above the solution list. Stars are on the list and on the dot.',
]);

const card = neu(`<div class="card"><b class="sh">S2 ${I.star(true)} favourite</b><p><b>45</b> working days · <b>USD 418,000</b></p><p>Against the current plan: <span class="pl ok">−3 wd</span> <span class="pl warn">+USD 26,000</span></p><p>Peak crews 4 → 6. Paver 1 → 2.</p><p class="hint">Nothing is written until you apply.</p>${btn('Apply as new version', 'p')}</div>`);
board('OP07', 'Solution card', 'O-06, O-07', win(page({
  sub: 'S2',
  points: ALL.map((p) => ({ ...p, on: p.id === 'S2' })),
  list: SOLS.map((p) => ({ ...p, on: p.id === 'S2' })),
  card,
})), [
  '<b>NEW</b> for this screen: the card states the delta in working days and cost, then Apply as a new version of this project. The open version stays as it is.',
  '<b>PARTIAL.</b> F185 already shows days, cost and the delta, and Apply writes onto the open schedule (<code>F185WhatIf.jsx:90-94</code>, deltas from <code>whatIf.js:57</code>). Explore Apply saves a version (<code>ExploreScenarios.jsx:217-220</code>, <code>devFolder.js:143</code>) and only inside a Development project.',
  '<b>Lives in</b> the right side of the Optimize screen when a dot or a row is selected. Versions stay the project cut-offs (<code>store.js:4</code>, <code>ProjectsHome.jsx:167-169</code>).',
]);

const plans = [
  { ...BASE, id: 'V1', d: 52, c: 360000, color: 'var(--muted)', peak: 4 },
  { id: 'V1a', d: 54, c: 348000, color: 'var(--muted)', peak: 3 },
  { id: 'V2', d: 48, c: 392000, color: 'var(--accent)', base: true, peak: 4 },
  { id: 'V2 S2', d: 45, c: 418000, color: 'var(--accent)', on: true, fav: true, peak: 6 },
  { id: 'V3', d: 46, c: 430000, color: 'var(--ok)', peak: 6 },
  { id: 'V3 best', d: 43, c: 455000, color: 'var(--ok)', peak: 8 },
];
const planSide = `<div class="lst"><b class="sh">Best of each plan</b><table class="tb"><thead><tr><th>Plan</th><th class="n">Days</th><th class="n">Cost</th></tr></thead><tbody>
<tr><td><i class="sw" style="background:var(--muted)"></i> Version 1, baseline</td><td class="n">52</td><td class="n">USD 360,000</td></tr>
<tr class="on"><td><i class="sw" style="background:var(--accent)"></i> Version 2, current</td><td class="n">45</td><td class="n">USD 418,000</td></tr>
<tr><td><i class="sw" style="background:var(--ok)"></i> Version 3, night paving</td><td class="n">43</td><td class="n">USD 455,000</td></tr>
</tbody></table></div>`;
board('OP08', 'Several plans', 'D-10', win(page({
  sub: '3 plans',
  left: neu(`<div class="obj"><b class="sh">Plans of this project</b><div class="rk on"><i class="sw" style="background:var(--muted)"></i><b>Version 1, baseline</b></div><div class="rk on"><i class="sw" style="background:var(--accent)"></i><b>Version 2, current</b></div><div class="rk on"><i class="sw" style="background:var(--ok)"></i><b>Version 3, night paving</b></div><p class="hint">One rank runs on every ticked plan.</p></div>`),
  chart: scatter(plans, { w: 640, h: 320 }),
  right: planSide,
})), [
  '<b>NEW. D-10.</b> Tick more than one version of the same project, run the same objectives, and read them on one scatter. Compare is the best finish and cost of each plan.',
  '<b>PARTIAL.</b> A project is already a list of versions (<code>store.js:4</code>, listed at <code>ProjectsHome.jsx:167-169</code>). Optimize today runs on the open schedule only (<code>schedule.js:125</code>). Explore compares two solutions inside one Development run (<code>ExploreScenarios.jsx:213-216</code>), not two saved versions of an ordinary project.',
  '<b>Lives in</b> the plan list on the Optimize screen. Opening a plan still uses the existing version open.',
]);

const emptyRes = page({
  sub: 'Cannot score cost',
  left: rank('Cost'),
  points: [],
  chart: '<div class="empty" role="status"><b>No resources</b><p>This project has no crews, so cost and peak cannot be scored. Add resources, then run. Finish-only rank can still run.</p></div>',
  list: [],
  right: false,
});
const emptySol = page({
  sub: 'No solutions',
  points: [BASE],
  list: [],
  under: '<div class="empty" role="status"><b>No solutions yet</b><p>The current plan is the hollow ring. Run to add solutions. A run that finds nothing leaves this plan unchanged.</p></div>',
});
board('OP09', 'Empty', 'O-08', `<div class="stack">${win(emptyRes)}${win(emptySol)}</div>`, [
  '<b>NEW.</b> Two empty states on this screen. No resources: cost and peak stay blank and the reason is on the chart. No solutions: the current plan is shown and the list says why it is empty.',
  '<b>PARTIAL.</b> Explore hides the chart when a series has no points (<code>ExploreScenarios.jsx:27</code>). F185 sets a note when Generate solutions adds nothing (<code>F185WhatIf.jsx:55</code>). Neither state is the Optimize screen, and neither says that the project has no resources.',
  '<b>Lives in</b> the Optimize screen before a run, and after a run that keeps only the current plan.',
]);

board('OP10', 'Error', 'O-08', win(page({
  sub: 'Not started',
  banner: '<div class="alert" role="alert"><b>Cannot optimize.</b> The last calculation stopped with an error. Fix it and run CPM (F9) first. Nothing was changed.</div>',
  points: [BASE],
  list: [],
  under: '<p class="hint">If the search itself finds no feasible plan, the screen says "no feasible plan" and keeps the plan you had.</p>',
})), [
  '<b>NEW</b> as a state of this screen: the reason, the recovery, and a clear "nothing was changed".',
  '<b>PARTIAL.</b> The search already refuses when the last calculation failed (<code>schedule.js:136-141</code>) and when no plan is feasible (<code>objective.js:115</code>). Both are toasts or a return value, not this screen.',
  '<b>Lives in</b> the Optimize screen, in place of the scatter, until the next successful CPM.',
]);

const narrowInner = `<div class="narpg">${head('3/8')}<div class="prog"><i style="width:38%"></i></div>
  <div class="obj narobj"><div class="sg"><span>ALICE Default</span><span class="on">Duration</span><span>Cost</span></div><div class="rk"><i>1</i><b>Finish</b></div><div class="rk"><i>2</i><b>Cost</b></div>${btn('Run', 'p')}</div>
  ${scatter([BASE, SOLS[1], SOLS[3]], { w: 360, h: 200 })}
  ${row({ ...SOLS[1], on: true })}
  <div class="row">${btn('Details')}${btn('Apply as new version', 'p')}</div>
</div>`;
board('OP11', 'Narrow, 390 px', 'layout', `<div class="phone"><div class="topw sm"><img src="assets/c-L-top.png" alt=""></div><div class="mid sm"><div class="railw sm"><img src="assets/c-L-rail.png" alt=""></div><main class="pg">${narrowInner}</main></div><div class="stw sm"><img src="assets/c-L-status.png" alt=""></div></div>`, [
  '<b>NEW</b> layout only. At 390 px the rank, the scatter and the selected solution stack. Targets stay at least 30 px. Nothing scrolls sideways.',
  '<b>PARTIAL.</b> The chrome slices are the real 1528 px images, cropped into this 390 px frame. The wide boards use them at full size.',
  '<b>Lives in</b> the same Optimize screen. No second screen for a narrow window.',
]);

if (B.length !== 11) throw new Error('expected 11 boards, got ' + B.length);

const COV = [
  ['O-01', 'One Optimize screen on any open project', 'OP01', 'Title from this brief. The inventory file is not in the repo.'],
  ['O-02', 'Pick ranked objectives', 'OP02', 'Title from this brief.'],
  ['O-03', 'Run, with progress and cancel', 'OP03', 'Title from this brief.'],
  ['O-04', 'Toggle clustering of near-equal solutions', 'OP05', 'Named in alice-parity.md:77 and in this brief.'],
  ['O-05', 'Solutions scatter, working days against cost', 'OP04', 'Title from this brief.'],
  ['O-06', 'Solution card, deltas against the base', 'OP07', 'Title from this brief.'],
  ['O-07', 'Apply as a new version', 'OP07', 'Title from this brief.'],
  ['O-08', 'Empty (no resources, no solutions) and error', 'OP09, OP10', 'Title from this brief.'],
  ['O-09', 'Filter by finish, cost, resource and favourite, and mark favourites', 'OP06', 'Named in alice-parity.md:77 and in this brief.'],
  ['D-10', 'Optimize over several plans of one project', 'OP08', 'Named in alice-parity.md:77 and in this brief.'],
];

const cover = () => `<section class="cov" id="cover"><div class="ey">G32 · OPTIMIZE SCREEN · DESIGN CANVAS · DRAFT</div>
<h2>One Optimize screen on any open project</h2>
<p>Pick a ranked objective, run, and read the solutions on working days against cost. Cluster near-equal solutions, filter and star them, open a card and apply it as a new version, or run the same rank across several versions of one project. All figures use the synthetic 1 km road sample. No app code until the owner has looked at this canvas.</p>
<table class="cm"><thead><tr><th>Id</th><th>Behaviour</th><th>Board</th><th>Where the name comes from</th></tr></thead><tbody>${COV.map(([a, b, c, d]) => `<tr><td>${a}</td><td>${b}</td><td>${c.split(', ').map((x) => `<a href="#${x}">${x}</a>`).join(' ')}</td><td>${d}</td></tr>`).join('')}</tbody></table>
<p class="mn">OP11 is the same screen at 390 px. It is layout, not a new inventory id. O-04, O-09 and D-10 are the ids in <code>docs/roadmap/alice-parity.md</code> line 77. The other O titles are the behaviours in the G32 brief, because the 5 Oct 2026 inventory text is outside the repo.</p></section>`;

const boardHtml = (b) => `<section class="board" id="${b.id}"><div class="hd"><div><span class="tier">${b.id}</span><h3>${b.title}</h3><small>${b.code}</small></div></div><div class="fit-in">${b.picture}</div>${notes(b.note)}</section>`;

const CSS = `:root{--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--ok:#16A34A;--ok-ink:#166534;--ok-soft:#ECF8F0;--warn:#CA8A04;--warn-ink:#854D0E;--warn-soft:#FDF6E3;--bad:#DC2626;--bad-ink:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--note:#171717;--note-t:#FAFAFA;--yellow:#FFC91B;--on-yellow:#171717;--amber:#8A5300;--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04);--imgf:none}
:root[data-theme=dark]{color-scheme:dark;--panel:#1A1A1A;--card:#101010;--card-2:#262626;--track:#2E2E2E;--line:#2E2E2E;--line-2:#3A3A3A;--surface:#171717;--accent:#2DB3B0;--accent-2:#4FD1CD;--accent-soft:rgba(45,179,176,.16);--on-accent:#04201F;--accent-ink:#4FD1CD;--text:#F2F2F2;--text-2:#D0D0D0;--muted:#A8A8A8;--ok:#34D399;--ok-ink:#6EE7A0;--ok-soft:#12281A;--warn:#F2C45B;--warn-ink:#F2C45B;--warn-soft:#2B2410;--bad:#F87171;--bad-ink:#FF9A9A;--bad-soft:#2D1515;--bad-line:#5E2626;--note:#2A2A2A;--note-t:#F2F2F2;--yellow:#FFC91B;--on-yellow:#171717;--imgf:invert(.92) hue-rotate(180deg);--shadow-win:0 0 0 .5px rgba(255,255,255,.12),0 8px 24px -8px rgba(0,0,0,.6)}
*{box-sizing:border-box}html{background:var(--card)}body{margin:0;background:var(--card);color:var(--text);font-family:var(--font-sans);font-size:13px;line-height:1.45}
button{font:inherit;color:inherit;cursor:pointer}a{color:var(--accent-ink)}button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
img{filter:var(--imgf);display:block}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;padding:10px 24px;background:var(--surface);border-bottom:1px solid var(--line-2)}.top h1{margin:0;font-size:15px;font-weight:600}.top nav{display:flex;gap:4px;flex:1;overflow-x:auto}.top nav a{flex:none;padding:3px 8px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:12px}
.tg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:rgba(127,127,127,.14)}.tg button{height:26px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--muted)}.tg button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.fit{transform-origin:0 0;width:1640px}.cov,.board{width:1640px;padding:28px 40px 36px;display:flex;flex-direction:column;gap:14px;border-top:1px solid var(--line-2)}
.cov h2{margin:0;font-size:28px;font-weight:600}.cov p{margin:0;color:var(--muted);max-width:980px}.ey{font-size:12px;letter-spacing:.06em;color:var(--muted)}
.tier{display:inline-block;background:var(--text);color:var(--surface);border-radius:4px;padding:1px 7px;font-size:12px;font-weight:600;margin-right:8px}
.hd h3{display:inline;margin:0;font-size:20px}.hd small{display:block;color:var(--muted);margin-top:4px}
table.cm,.tb{width:100%;border-collapse:collapse;background:var(--surface);border-radius:8px}table.cm th,table.cm td,.tb th,.tb td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}.tb .n,.n{text-align:right;font-variant-numeric:tabular-nums}
.win{background:var(--surface);box-shadow:var(--shadow-win);border-radius:4px;overflow:hidden}.v{height:100%;display:flex;flex-direction:column}.topw,.stw{flex:none;overflow:hidden;height:80px}.stw{height:24px}.mid{flex:1;display:flex;min-height:0}.railw{width:25px;overflow:hidden;border-right:1px solid var(--line)}.pg{flex:1;position:relative;background:var(--panel);min-width:0;overflow:hidden}
.rb{display:flex;gap:8px;align-items:center;height:40px;padding:0 12px;background:var(--surface);border-bottom:1px solid var(--line)}.rbl{font-size:12px;color:var(--muted);font-weight:600}
.b{height:30px;padding:0 12px;border:1px solid var(--line-2);border-radius:8px;background:var(--card);font-weight:600;font-size:12px;display:inline-flex;gap:6px;align-items:center}.b.p{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.oh{display:flex;gap:10px;align-items:center;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--line)}.oh b{font-size:15px}.stp{margin-left:auto;color:var(--muted)}
.opg{height:100%;display:flex;flex-direction:column;min-height:0}.op{display:grid;grid-template-columns:240px 1fr 300px;flex:1;min-height:0}.midc{min-width:0;padding:8px;display:flex;flex-direction:column;gap:6px}.sc{width:100%;height:auto;background:var(--surface);border-radius:8px;box-shadow:var(--shadow-card)}
.col{min-width:0;min-height:0;overflow:auto;background:var(--surface);border-right:1px solid var(--line)}.col.r{border-right:0;border-left:1px solid var(--line)}.col .new{margin:8px}
.tb tr.on td{background:var(--accent-soft)}
.obj,.lst,.card{padding:10px;display:flex;flex-direction:column;gap:6px}
.sh{font-size:12px;color:var(--muted)}.sg{display:flex;flex-wrap:wrap;gap:4px}.sg span,.chip{padding:2px 8px;border:1px solid var(--line-2);border-radius:99px;font-size:12px;background:var(--surface)}.sg .on,.chip.on{background:var(--text);color:var(--surface);border-color:var(--text)}
.rk{display:flex;gap:8px;align-items:center;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--panel)}.rk i{width:18px;text-align:center;font-style:normal;color:var(--muted)}.rk em{margin-left:auto;font-style:normal;color:var(--muted);font-size:11px}.rk.on{border-color:var(--accent)}
.fld .inp{display:block;padding:4px 8px;border:1px solid var(--line-2);border-radius:6px;background:var(--surface)}
.sr{display:grid;grid-template-columns:minmax(72px,.9fr) auto auto auto;gap:6px;padding:4px 6px;border-bottom:1px solid var(--line);align-items:center;white-space:nowrap}.sr.on{background:var(--accent-soft)}.sr.dim{opacity:.35}.sr .n{font-variant-numeric:tabular-nums;text-align:right;font-size:12px}
.hint{margin:0;color:var(--muted);font-size:12px}.pl{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--card-2)}.pl.ok{background:var(--ok-soft);color:var(--ok-ink)}.pl.warn{background:var(--warn-soft);color:var(--warn-ink)}.pl.smp{color:var(--muted)}
.tgl{display:flex;gap:8px;align-items:center;margin-top:8px}.tgl .tg{width:30px;height:18px;border-radius:99px;background:var(--line-2);position:relative;padding:0}.tgl .tg::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff}.tgl .tg.on{background:var(--accent)}.tgl .tg.on::after{left:14px}
.run{display:flex;gap:10px;align-items:center;padding:8px 12px;background:var(--text);color:var(--note-t)}.run .b{color:var(--text);background:var(--surface);margin-left:auto}.alert{margin:8px;padding:8px 12px;background:var(--bad-soft);color:var(--bad-ink);border:1px solid var(--bad-line);border-radius:8px}
.empty{margin:auto;max-width:420px;padding:16px;background:var(--surface);border-radius:8px;box-shadow:var(--shadow-card)}.empty b{display:block;margin-bottom:4px}
.new,.part{position:relative;outline:2px solid var(--yellow);outline-offset:3px;border-radius:8px}.part{outline-style:dashed;outline-color:var(--amber)}.newtag,.parttag{position:absolute;top:-9px;left:8px;font-size:11px;font-weight:700;background:var(--yellow);color:var(--on-yellow);padding:0 4px;border-radius:3px;z-index:2}.parttag{background:var(--amber);color:#fff}
.sched{height:100%;display:flex;flex-direction:column}.stage{position:relative;flex:1}.stage .new{position:absolute;top:28px;left:220px;z-index:4;background:var(--surface)}.pop{width:280px;padding:10px}.pop .hi{display:flex;gap:6px;align-items:center;padding:6px;margin-top:6px;background:var(--accent-soft);color:var(--accent-ink);font-weight:600;border-radius:6px}.pop .muted{color:var(--muted);font-size:12px;margin-top:6px}
.gt{padding:20px 24px;display:flex;flex-direction:column;gap:8px}.gr{display:flex;align-items:center;gap:8px}.gr span{width:120px}.gr i{display:block;height:12px;border-radius:3px;background:var(--accent)}
.card p{margin:0}.sw{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
.flts{display:flex;flex-direction:column;gap:4px;margin-bottom:6px}
.stack{display:flex;flex-direction:column;gap:16px}
.phone{width:390px;height:760px;background:var(--surface);box-shadow:var(--shadow-win);border-radius:8px;overflow:hidden;display:flex;flex-direction:column}
.phone .topw.sm,.phone .stw.sm{height:22px;overflow:hidden}.phone .topw.sm img{width:390px;height:22px;object-fit:cover;object-position:left top}.phone .stw.sm img{width:390px;height:22px;object-fit:cover}
.phone .mid.sm{flex:1;display:flex;min-height:0;min-width:0}.phone .railw.sm{width:18px;overflow:hidden;flex:none}.phone .railw.sm img{width:18px;height:100%;object-fit:cover}.phone .pg{flex:1;min-width:0}
.narpg{padding:8px;display:flex;flex-direction:column;gap:8px;height:100%;overflow:auto;min-width:0}.narobj{border:0;padding:0}.prog{height:3px;background:var(--track)}.prog i{display:block;height:100%;width:38%;background:var(--accent)}.row{display:flex;gap:8px}
.ns{display:grid;grid-template-columns:1fr;gap:6px}.note{display:flex;gap:8px}.nb{flex:none;width:20px;height:20px;border-radius:50%;background:var(--note);color:var(--note-t);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:600}
code{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:var(--card-2);padding:0 4px;border-radius:3px}.mn{font-size:12px}
.fit-in{overflow:auto}`;

const JS = `(function(){var fit=document.querySelector('.fit'),sp=document.getElementById('sp');function rs(){var s=Math.min(1,innerWidth/1640);fit.style.transform='scale('+s+')';sp.style.height=fit.offsetHeight*s+'px'}addEventListener('resize',rs);addEventListener('load',rs);rs();
document.querySelectorAll('.tgt [data-t]').forEach(function(x){x.onclick=function(){document.documentElement.dataset.theme=x.dataset.t;document.querySelectorAll('.tgt [data-t]').forEach(function(y){y.setAttribute('aria-pressed',String(y===x))})}});})();`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Optimize canvas</title><meta name="description" content="Design canvas of one Optimize screen on any Solvarium project."><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"><style>${CSS}</style></head><body>
<div class="top"><h1>Optimize canvas</h1><nav aria-label="Boards"><a href="#cover">Cover</a>${B.map((b) => `<a href="#${b.id}">${b.id}</a>`).join('')}</nav><span class="tg tgt" role="group" aria-label="Theme"><button type="button" data-t="light" aria-pressed="true">Light</button><button type="button" data-t="dark" aria-pressed="false">Dark</button></span></div>
<div id="sp"><div class="fit">${cover()}${B.map(boardHtml).join('')}</div></div><script>${JS}</script></body></html>`;
writeFileSync(OUT, html);
console.log('wrote', OUT, B.length, 'boards', Math.round(html.length / 1024) + ' KB');
