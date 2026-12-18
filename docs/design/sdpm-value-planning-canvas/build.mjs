import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, chromeWrap, storyHtml, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const seen = new Map();
for (const b of BOARDS) {
  for (const st of b.stories) {
    if (seen.has(st.id)) throw new Error(`Duplicate feature ID ${st.id} across ${seen.get(st.id)} and ${b.code}`);
    seen.set(st.id, b.code);
  }
}
const missingIds = [];
for (let i = 1; i <= 24; i++) {
  const id = `SDV${String(i).padStart(2, '0')}`;
  if (!seen.has(id)) missingIds.push(id);
}
if (missingIds.length) throw new Error(`Missing PRD feature IDs on boards: ${missingIds.join(', ')}`);

const allStories = BOARDS.flatMap((b) =>
  b.stories.map((s) => ({ ...s, board: b.code, file: b.file, screen: b.surfaceLabel, slice: s.src }))
);
const partialCount = allStories.filter((s) => s.status === 'partial').length;
const newCount = allStories.filter((s) => s.status === 'new').length;
const totalStates = BOARDS.reduce((n, b) => n + b.states.length, 0);

for (const b of BOARDS) {
  writeFileSync(path.join(OUT, b.file), renderBoard(b, b.height || 1980));
}

const mainH = 1440;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Value-Based Planning (One Project Value Function) &amp; Full-Lifecycle SDPM Canvas</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=JetBrains+Mono:wght@500;600;700&amp;display=swap" rel="stylesheet">
<style>${BOARD_CSS}</style>
</helmet>
<div class="board" data-screen="MAIN">
  <div class="hd">
    <div class="ey"><span class="tier wa">SPEKIN STAGE 2 CANVAS</span><span>ONE PROJECT VALUE FUNCTION · LIBERZON SDPM + DEVAUX pDRAG · TENDER TO HANDOVER</span></div>
    <h1 class="ttl">Value-Based Planning &amp; Full-Lifecycle SDPM Design Canvas (F222 + S01..S04)</h1>
    <div class="ext"><b>Clean-Room Fixtures:</b> Solar VBP Golden (Vd $250k/d) · Riverside Depot · Corridor 5-Update Series · A20 &#160;·&#160; <b>PRD:</b> docs/requirements/sdpm-value-planning.prd.md (SDV-01..SDV-24) &#160;·&#160; <b>Matrix:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>
  <div class="cover-grid">
    <div class="kpi"><span>Buildable Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} interactive states (S01..S04)</small></div>
    <div class="kpi"><span>PRD Requirements</span><b>${allStories.length} rows</b><small>SDV-01 .. SDV-24 (0 orphans)</small></div>
    <div class="kpi"><span>New Capabilities</span><b>${newCount} New</b><small>F222, V(π), pDRAG×Vd, rcpsp-rl</small></div>
    <div class="kpi"><span>Extended Surfaces</span><b>${partialCount} Partial</b><small>F80, F192, F208, P6BP, U04, Skedy</small></div>
  </div>
  <div class="cover-grid">
    ${BOARDS.map((b) => `<div class="tier-card">
      <div class="ey"><span class="tier ${b.waveClass}">${esc(b.code)}</span><span>${b.states.length} STATES · ${b.stories.length} STORIES</span></div>
      <h2><a href="${b.file}">${esc(b.surfaceLabel)}</a></h2>
      <div class="muted-desc">${esc(b.title)}</div>
    </div>`).join('')}
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1640,"height":${mainH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Main.dc.html'), mainHtml);

const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = 1760;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · 24-Feature Coverage Matrix (SDV-01..SDV-24)</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=JetBrains+Mono:wght@500;600;700&amp;display=swap" rel="stylesheet">
<style>${BOARD_CSS}</style>
</helmet>
<div class="board" data-screen="INDEX">
  <div class="hd">
    <div class="ey"><span class="tier wa">COVERAGE MATRIX</span><span>SDV-01 .. SDV-24 · 24 REQUIREMENTS · 4 BOARDS · 0 ORPHANS</span></div>
    <h1 class="ttl">Feature-ID-to-Board Coverage Matrix (100% Mapped)</h1>
    <div class="ext"><b>Cover:</b> <a href="Main.dc.html">Main.dc.html</a> &#160;·&#160; <b>PRD:</b> docs/requirements/sdpm-value-planning.prd.md &#160;·&#160; <b>Counts:</b> ${newCount} New · ${partialCount} Partial</div>
  </div>
  <div class="panel">
    <table class="tbl">
      <thead><tr><th style="width:76px">ID</th><th style="width:76px">Slice</th><th style="width:150px">Screen</th><th style="width:82px">Board</th><th style="width:82px">Status</th><th>Requirement Summary</th></tr></thead>
      <tbody>
        ${sortedStories.map((s) => `<tr><td class="mono"><b>${s.id}</b></td><td class="mono">${esc(s.slice)}</td><td class="mono">${esc(s.screen)}</td><td><a href="${s.file}">${esc(s.board)}</a></td><td><span class="stat ${s.status}">${s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1640,"height":${indexH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Index.dc.html'), indexHtml);

const order = ['Main.dc.html', 'Index.dc.html', ...BOARDS.map((b) => b.file)];
const STEP_X = 1720, W = 1640;
const boardsMeta = {
  'Main.dc.html': { x: 0, y: 0, w: W, h: mainH, title: 'Main · VBP & Full-Lifecycle SDPM Cover' },
  'Index.dc.html': { x: STEP_X, y: 0, w: W, h: indexH, title: 'Index · 24-Feature Coverage Matrix' },
};
const curY = Math.max(mainH, indexH) + 320;
BOARDS.forEach((b, idx) => {
  const row = Math.floor(idx / 2), col = idx % 2;
  boardsMeta[b.file] = { x: col * STEP_X, y: curY + row * 2240, w: W, h: b.height || 1980, title: `${b.code} · ${b.surfaceLabel} · ${b.title}` };
});
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify({
  version: 3,
  title: 'Value-Based Planning (One Project Value Function) & Full-Lifecycle SDPM',
  launch: { view: 'canvas' },
  pages: [{ id: 'sdpm-value-planning', title: 'VBP & Full-Lifecycle SDPM (S01..S04)', boards: order }],
  boards: boardsMeta,
  order,
  notes: {
    'n-cover': { x: 0, y: -140, text: 'Solvarium Value-Based Planning & Full-Lifecycle SDPM (Spekin Stage 2 Canvas)', kind: 'title1', maxW: 1640 },
    'n-boards': { x: 0, y: curY - 120, text: 'Buildable Boards S01..S04 (F222, F80/F192/F208, P6BP/U04, Skedy/MCP)', kind: 'title1', maxW: 2400 },
  },
  designSystems: ['app/src/design/b1.css'],
}, null, 2));

// Build self-contained interactive offline HTML copy from the SAME BOARDS source of truth
const offlineBoardsHtml = BOARDS.map((b, bi) => {
  const defState = b.states.find((s) => s.id === 'after') ? 'after' : b.states[0].id;
  const stateBtns = b.states.map((s) =>
    `<button type="button" class="st-btn" data-b="${b.code}" data-s="${s.id}" aria-pressed="${s.id === defState ? 'true' : 'false'}" onclick="pickState('${b.code}','${s.id}')">${esc(s.label)}</button>`
  ).join('');
  const panels = b.states.map((s) => {
    const inner = s.id === 'before'
      ? `<div class="pad"><div class="panel"><div class="ptitle"><span>Before · Current Solvarium Baseline (${esc(b.surfaceLabel)})</span><span>Pre-SDV State</span></div><div class="where"><span><b>Current App State:</b> ${esc(b.beforeCaption)}</span><span><b>Real 1600x900 Screenshot:</b> Bound in project/img/${esc(b.beforeImg)} inside the .dc.html board bundle.</span></div></div></div>`
      : chromeWrap(b.menuActive, s.bodyHtml, b.notesHtml, true);
    return `<div class="st-pane" data-bp="${b.code}" data-sp="${s.id}" style="display:${s.id === defState ? 'block' : 'none'}">${inner}</div>`;
  }).join('');
  const statesList = b.states.map((s) =>
    `<li class="state"><b>${esc(s.label)}</b> · <b>Entry:</b> ${esc(s.entry)} · <b>Data:</b> ${esc(s.data)}</li>`
  ).join('');
  return `<section class="off-page" id="page-${b.code}" style="display:${bi === 0 ? 'block' : 'none'}">
    <div class="board" style="width:100%;max-width:1580px;margin:0 auto" data-screen="${esc(b.screenId)}">
      <div class="hd">
        <div class="hdt">
          <div style="display:flex;flex-direction:column;gap:6px">
            <div class="ey"><span class="tier ${b.waveClass}">${esc(b.waveLabel)}</span><span>${esc(b.code)} · ${esc(b.surfaceLabel)} · ${esc(b.eyebrow)}</span></div>
            <h1 class="ttl">${esc(b.title)}</h1>
            <div class="ext"><b>Extends:</b> ${esc(b.extendsText)} &#160;·&#160; <b>Lives in:</b> ${esc(b.livesIn)}</div>
          </div>
          <div class="vw" role="group" aria-label="View state">${stateBtns}</div>
        </div>
      </div>
      <div class="rw" style="flex-wrap:wrap">
        <div class="win" style="flex:1 1 980px;width:auto;min-width:640px">${panels}</div>
        <div class="aside" style="flex:0 0 370px">
          <div class="card"><div class="lbl">What it must show</div><ul class="must">${b.mustShow.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>
          <div class="card"><div class="lbl">Motion</div><div class="motion">${b.motion.map(([k, v]) => `<div class="m"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}</div></div>
          <div class="card"><div class="lbl">Where it lives</div><div class="where">${b.where.map(([k, v]) => `<span><b>${esc(k)}:</b> ${esc(v)}</span>`).join('')}</div></div>
          <div class="card"><div class="lbl">States (${b.states.length})</div><ul class="states">${statesList}</ul></div>
          <div class="card"><div class="lbl">Stories (${b.stories.length})</div>${b.stories.map(storyHtml).join('')}</div>
        </div>
      </div>
    </div>
  </section>`;
}).join('\n');

const offlineMatrixHtml = `<section class="off-page" id="page-MATRIX" style="display:none">
  <div class="board" style="width:100%;max-width:1580px;margin:0 auto">
    <div class="hd">
      <div class="ey"><span class="tier wa">100% COVERAGE MATRIX</span><span>24 STORIES · 4 BOARDS · 17 INTERACTIVE STATES · 0 ORPHANS</span></div>
      <h1 class="ttl">SDV-01 .. SDV-24 Feature-to-Board Traceability Matrix</h1>
    </div>
    <div class="panel">
      <table class="tbl">
        <thead><tr><th style="width:74px">ID</th><th style="width:74px">Slice</th><th style="width:150px">Surface</th><th style="width:74px">Board</th><th style="width:82px">Status</th><th>Summary</th></tr></thead>
        <tbody>
          ${sortedStories.map((s) => `<tr><td class="mono"><b>${s.id}</b></td><td class="mono">${esc(s.slice)}</td><td class="mono">${esc(s.screen)}</td><td class="mono"><b>${esc(s.board)}</b></td><td><span class="stat ${s.status}">${s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</section>`;

const offlineHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Solvarium · Value-Based Planning &amp; Full-Lifecycle SDPM Design Canvas (S01..S04)</title>
<style>
${BOARD_CSS}
.top-nav{position:sticky;top:0;z-index:20;background:var(--navy);color:var(--on-accent);padding:10px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--navy-2);flex-wrap:wrap}
.top-nav .brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:14px}
.top-nav .nav-pills{display:flex;gap:6px;flex-wrap:wrap}
.top-nav button{height:30px;padding:0 12px;border-radius:var(--radius-m);border:1px solid rgba(255,255,255,.22);background:transparent;color:var(--on-accent);font-size:12px;font-weight:500}
.top-nav button[aria-selected="true"]{background:var(--yellow);color:var(--navy);border-color:var(--yellow);font-weight:700}
</style>
</head>
<body>
<header class="top-nav">
  <div class="brand"><span class="pill" style="background:var(--yellow);color:var(--navy)">SPEKIN STAGE 2</span><span>Solvarium · One Project Value Function &amp; 6-Stage SDPM Canvas</span></div>
  <nav class="nav-pills" role="tablist" aria-label="Canvas Boards">
    ${BOARDS.map((b, i) => `<button type="button" class="pg-btn" data-pg="${b.code}" aria-selected="${i === 0 ? 'true' : 'false'}" onclick="pickPage('${b.code}')">${esc(b.code)} · ${esc(b.surfaceLabel)}</button>`).join('')}
    <button type="button" class="pg-btn" data-pg="MATRIX" aria-selected="false" onclick="pickPage('MATRIX')">Coverage Matrix (24)</button>
  </nav>
</header>
${offlineBoardsHtml}
${offlineMatrixHtml}
<script>
function pickPage(code) {
  document.querySelectorAll('.off-page').forEach((el) => { el.style.display = el.id === 'page-' + code ? 'block' : 'none'; });
  document.querySelectorAll('.pg-btn').forEach((b) => { b.setAttribute('aria-selected', b.dataset.pg === code ? 'true' : 'false'); });
}
function pickState(board, st) {
  document.querySelectorAll('.st-pane[data-bp="' + board + '"]').forEach((el) => { el.style.display = el.dataset.sp === st ? 'block' : 'none'; });
  document.querySelectorAll('.st-btn[data-b="' + board + '"]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.s === st ? 'true' : 'false'); });
}
</script>
</body>
</html>`;
writeFileSync(path.join(HERE, 'sdpm-value-planning-offline.html'), offlineHtml);
console.log(`Built ${BOARDS.length} boards + Main + Index + offline HTML (${allStories.length} stories: ${newCount} new, ${partialCount} partial; ${totalStates} states)`);
