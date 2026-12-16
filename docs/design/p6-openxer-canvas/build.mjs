// Single-source-of-truth generator for docs/design/p6-openxer-canvas/project/.
// Usage: node docs/design/p6-openxer-canvas/build.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS_A } from './boards-a.mjs';
import { BOARDS_B } from './boards-b.mjs';
import { SAMPLE_PROJECT } from './sample-p6.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const heightsPath = path.join(HERE, 'heights.json');
const heights = existsSync(heightsPath) ? JSON.parse(readFileSync(heightsPath, 'utf8')) : {};

const BOARDS = [...BOARDS_A, ...BOARDS_B];

// Assert 100% coverage of all 68 PRD feature IDs (PXO01..PXO68)
const seen = new Map();
for (const b of BOARDS) {
  for (const st of b.stories) {
    if (seen.has(st.id)) {
      throw new Error(`Duplicate feature ID ${st.id} across ${seen.get(st.id)} and ${b.code}`);
    }
    seen.set(st.id, b.code);
  }
}
const missingIds = [];
for (let i = 1; i <= 68; i++) {
  const id = `PXO${String(i).padStart(2, '0')}`;
  if (!seen.has(id)) missingIds.push(id);
}
if (missingIds.length) {
  throw new Error(`Missing PRD feature IDs on boards: ${missingIds.join(', ')}`);
}

// Compute live totals from stories
const allStories = BOARDS.flatMap((b) => b.stories.map((s) => ({ ...s, board: b.code, file: b.file, screen: b.screen, wave: b.waveLabel })));
const builtCount = allStories.filter((s) => s.status === 'built').length;
const partialCount = allStories.filter((s) => s.status === 'partial').length;
const newCount = allStories.filter((s) => s.status === 'new').length;
const totalStates = BOARDS.reduce((n, b) => n + b.states.length, 0);

// 1. Write all 10 feature boards
for (const b of BOARDS) {
  const h = heights[b.file] || 1680;
  writeFileSync(path.join(OUT, b.file), renderBoard(b, h));
}

// 2. Write Main.dc.html (Cover & Status Board)
const waves = [
  { id: 'WAVE 1', cls: 'w1', title: 'Wave 1 · Rust P6 CPM & Calendars', desc: 'Eliminate JS fallback; overnight shifts, Actual Dates OOS, native Expected Finish, Multiple Float Paths.', boards: BOARDS.filter((b) => b.waveLabel === 'WAVE 1') },
  { id: 'WAVE 2', cls: 'w2', title: 'Wave 2 · Baselines, Progress & Curves', desc: 'F209 Baselines Manager, F34 Update Progress/Apply Actuals, Spotlight/Progress Line, F210 Curves & Financial Periods.', boards: BOARDS.filter((b) => b.waveLabel === 'WAVE 2') },
  { id: 'WAVE 3', cls: 'w3', title: 'Wave 3 · P6 UI, Logic & Reports', desc: 'F211 Global Change, P6BP Docked Bottom Panes, F24 Nested DD+3W Filters, Gantt Overlays, F85 Filter & Dissolve, F47 Reports.', boards: BOARDS.filter((b) => b.waveLabel === 'WAVE 3') },
  { id: 'WAVE 4', cls: 'w4', title: 'Wave 4 · Agent P6 CRUD & Lossless XER', desc: 'F173 Transactional solvarium-changes/1, granular P6 CRUD MCP/CLI, Playbooks, Connect AI Agents, Rust XER store.', boards: BOARDS.filter((b) => b.waveLabel === 'WAVE 4') },
];

const mainH = heights['Main.dc.html'] || 1380;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Solvarium P6 Mode — OpenXER Parity Canvas</title>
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
    <div class="ey"><span class="tier w1">SPEKIN STAGE 3</span><span>SOLVARIUM P6 MODE · OPENXER PARITY · /SPEC-TO-CANVAS</span></div>
    <h1 class="ttl">Solvarium P6 Mode — OpenXER Parity Design Canvas</h1>
    <div class="ext"><b>Sample Project:</b> ${esc(SAMPLE_PROJECT.name)} (${esc(SAMPLE_PROJECT.code)}, Data Date ${esc(SAMPLE_PROJECT.dataDateDisplay)}, zero client names) &#160;·&#160; <b>PRD:</b> docs/requirements/openxer-p6-parity.prd.md (PXO-01..PXO-68) &#160;·&#160; <b>Feature Index:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>

  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>PRD Requirements</span><b>${allStories.length} rows</b><small>PXO-01 .. PXO-68 (100% mapped)</small></div>
    <div class="kpi"><span>Built Today</span><b>${builtCount} built</b><small>Preserved intact (Rule 5)</small></div>
    <div class="kpi"><span>New + Partial</span><b>${newCount + partialCount} items</b><small>${newCount} New · ${partialCount} Partial</small></div>
  </div>

  <div class="cover-grid">
    ${waves.map((w) => `<div class="tier-card">
      <div class="ey"><span class="tier ${w.cls}">${w.id}</span><span>${w.boards.length} BOARD${w.boards.length > 1 ? 'S' : ''}</span></div>
      <h2>${esc(w.title)}</h2>
      <div class="muted-desc">${esc(w.desc)}</div>
      <ul class="board-list">
        ${w.boards.map((b) => `<li><a href="${b.file}">${esc(b.code)} · ${esc(b.screen)}</a> — ${esc(b.title)} (${b.stories.length} stories, ${b.states.length} states)</li>`).join('')}
      </ul>
    </div>`).join('')}
  </div>

  <div class="grid2">
    <div class="card">
      <div class="lbl">How to read a board</div>
      <div class="legend-row">
        <div class="new legend-box"><span class="newtag">NEW · PXO13 · REGION</span><span>Yellow solid outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · PXO41 · REGION</span><span>Amber dashed outline = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, drag, or keyboard behaviour a still cannot show.</div>
        <div style="display:flex;gap:6px"><span class="stat built">Built</span><span class="stat partial">Partial</span><span class="stat new">New</span></div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Quality Gate &amp; Architecture Rules</div>
      <div class="where">
        <span><b>UX Rule:</b> Hybrid + All P6 Clones — dedicated permanent screens F209 (Baselines), F210 (Curves &amp; Financial Periods), F211 (Global Change) + synchronized P6BP Docked Bottom Panes; zero existing controls removed.</span>
        <span><b>Design Tokens:</b> Real Solvarium tokens from app/src/design/b1.css + real 1600x900 chrome slices (c-top, c-rail, c-rrail, c-status) + Before screenshots.</span>
        <span><b>Gates:</b> Tastestack slop-scan (0 errors), WCAG contrast (&gt;= 4.5:1), lint_boards.mjs (0 failures), render_boards.mjs (0 console errors, 0 broken images, 0 overflow).</span>
        <span><b>Reference Attribution:</b> OpenXER v0.1.2 (MIT / Apache-2.0) cropped desktop screenshots shown for behavioral parity only; implementation is 100% clean-room.</span>
      </div>
    </div>
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1640,"height":${mainH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Main.dc.html'), mainHtml);

// 3. Write Index.dc.html (68-Feature-ID-to-Board Matrix)
const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = heights['Index.dc.html'] || 2600;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · 68-Feature Matrix (PXO-01..PXO-68)</title>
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
    <div class="ey"><span class="tier w1">COVERAGE MATRIX</span><span>PXO-01 .. PXO-68 · 68 REQUIREMENTS · 10 BOARDS</span></div>
    <h1 class="ttl">Feature-ID-to-Board Matrix (100% Mapped)</h1>
    <div class="ext"><b>Back to Cover:</b> <a href="Main.dc.html">Main.dc.html</a> &#160;·&#160; <b>PRD Source:</b> docs/requirements/openxer-p6-parity.prd.md &#160;·&#160; <b>Counts:</b> ${builtCount} Built · ${partialCount} Partial · ${newCount} New</div>
  </div>
  <div class="panel">
    <table class="tbl">
      <thead><tr><th style="width:76px">ID</th><th style="width:76px">Wave</th><th style="width:74px">Screen</th><th style="width:120px">Board</th><th style="width:82px">Status</th><th>Requirement Summary</th></tr></thead>
      <tbody>
        ${sortedStories.map((s) => `<tr><td class="mono"><b>${s.id}</b></td><td class="mono">${s.wave}</td><td class="mono">${s.screen}</td><td><a href="${s.file}">${s.board}</a></td><td><span class="stat ${s.status}">${s.status === 'built' ? 'Built' : s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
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

// 4. Write canvas.json (v3 Spekin / Claude Design canvas index)
const order = ['Main.dc.html', 'Index.dc.html', ...BOARDS.map((b) => b.file)];
const boardsMeta = {};
const STEP_X = 1720;
const W = 1640;

// Row 0: Main + Index
boardsMeta['Main.dc.html'] = { x: 0, y: 0, w: W, h: mainH, title: 'Main · OpenXER P6 Parity Cover' };
boardsMeta['Index.dc.html'] = { x: STEP_X, y: 0, w: W, h: indexH, title: 'Index · 68-Feature Matrix' };

let curY = Math.max(mainH, indexH) + 360;
const notes = {
  'n-cover': { x: 0, y: -140, text: 'Solvarium P6 Mode — OpenXER Parity (Spekin Stage 3 Design Canvas)', kind: 'title1', maxW: 1640 },
};

const groups = [
  { id: 'n-w12', label: 'Waves 1 & 2 — Rust P6 CPM (F110), Baselines (F209), Progress Spotlight (F34), Curves & Periods (F210)', list: BOARDS.slice(0, 4) },
  { id: 'n-w3a', label: 'Wave 3 — Global Change (F211), Docked Bottom Panes (P6BP), Nested Filters & Gantt (F24), Logic & Health (F85)', list: BOARDS.slice(4, 8) },
  { id: 'n-w34', label: 'Waves 3 & 4 — Reports & S-Curve XLSX (F47), Transactional Agent P6 CRUD & Lossless XER (F173)', list: BOARDS.slice(8, 10) },
];

for (const g of groups) {
  notes[g.id] = { x: 0, y: curY - 120, text: g.label, kind: 'title1', maxW: 2400 };
  let rowMaxH = 0;
  g.list.forEach((b, idx) => {
    const bh = heights[b.file] || 1680;
    boardsMeta[b.file] = { x: idx * STEP_X, y: curY, w: W, h: bh, title: `${b.code} · ${b.screen} · ${b.title}` };
    if (bh > rowMaxH) rowMaxH = bh;
  });
  curY += rowMaxH + 280;
}

const canvasJson = {
  version: 3,
  title: 'Solvarium P6 Mode — OpenXER Parity',
  launch: { view: 'canvas' },
  pages: [{ id: 'p6-openxer', title: 'P6 OpenXER Parity (Waves 1–4)', boards: order }],
  boards: boardsMeta,
  order,
  notes,
  designSystems: ['app/src/design/b1.css'],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2));

console.log(`Built ${BOARDS.length} feature boards + Main + Index (${allStories.length} stories: ${builtCount} built, ${partialCount} partial, ${newCount} new; ${totalStates} states) -> ${OUT}`);
