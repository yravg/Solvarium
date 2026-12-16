// Single-source-of-truth generator for docs/design/p6-classic-gantt-canvas/project/.
// Usage: node docs/design/p6-classic-gantt-canvas/build.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';
import { SAMPLE_PROJECT } from './sample-p6-classic.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const heightsPath = path.join(HERE, 'heights.json');
const heights = existsSync(heightsPath) ? JSON.parse(readFileSync(heightsPath, 'utf8')) : {};

// Assert 100% coverage of all 24 PRD feature IDs (PCC01..PCC24 -> P6C-01..P6C-24)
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
for (let i = 1; i <= 24; i++) {
  const id = `PCC${String(i).padStart(2, '0')}`;
  if (!seen.has(id)) missingIds.push(id);
}
if (missingIds.length) {
  throw new Error(`Missing PRD feature IDs on boards: ${missingIds.join(', ')}`);
}

const allStories = BOARDS.flatMap((b) => b.stories.map((s) => ({ ...s, board: b.code, file: b.file, screen: b.screen, wave: b.waveLabel })));
const builtCount = allStories.filter((s) => s.status === 'built').length;
const partialCount = allStories.filter((s) => s.status === 'partial').length;
const newCount = allStories.filter((s) => s.status === 'new').length;
const totalStates = BOARDS.reduce((n, b) => n + b.states.length, 0);

// 1. Write all 4 feature boards
for (const b of BOARDS) {
  const h = heights[b.file] || 1660;
  writeFileSync(path.join(OUT, b.file), renderBoard(b, h));
}

// 2. Write Main.dc.html (Cover & Status Board)
const mainH = heights['Main.dc.html'] || 1260;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Classic Primavera P6 Table &amp; Gantt Design Canvas</title>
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
    <div class="ey"><span class="tier w1">SPEKIN STAGE 3</span><span>SOLVARIUM P6 MODE · CLASSIC PRIMAVERA P6 VISUAL STYLE · /SPEC-TO-CANVAS</span></div>
    <h1 class="ttl">Classic Primavera P6 Activity Table &amp; Gantt Chart — Design Canvas</h1>
    <div class="ext"><b>Sample Project:</b> ${esc(SAMPLE_PROJECT.name)} (${esc(SAMPLE_PROJECT.code)}, Data Date ${esc(SAMPLE_PROJECT.dataDateDisplay)}, zero client names) &#160;·&#160; <b>PRD:</b> docs/requirements/p6-classic-gantt-table.prd.md (P6C-01..P6C-24) &#160;·&#160; <b>Feature Index:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>

  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>PRD Requirements</span><b>${allStories.length} rows</b><small>P6C-01 .. P6C-24 (100% mapped)</small></div>
    <div class="kpi"><span>Built Today</span><b>${builtCount} built</b><small>Preserved intact (Rule 5)</small></div>
    <div class="kpi"><span>New + Partial</span><b>${newCount + partialCount} items</b><small>${newCount} New · ${partialCount} Partial</small></div>
  </div>

  <div class="cover-grid">
    ${BOARDS.map((b) => `<div class="tier-card">
      <div class="ey"><span class="tier ${b.waveClass}">${esc(b.waveLabel)}</span><span>${esc(b.code)} · ${esc(b.screen)}</span></div>
      <h2><a href="${b.file}">${esc(b.eyebrow)}</a></h2>
      <div class="muted-desc">${esc(b.title)}</div>
      <div class="muted-desc"><b>${b.stories.length} stories</b> · <b>${b.states.length} states</b> (Before + After)</div>
    </div>`).join('')}
  </div>

  <div class="grid2">
    <div class="card">
      <div class="lbl">How to read a board</div>
      <div class="legend-row">
        <div class="new legend-box"><span class="newtag">NEW · PCC01 · REGION</span><span>Yellow solid outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · PCC04 · REGION</span><span>Amber dashed outline = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, keyboard, or layout rules a still cannot show.</div>
        <div style="display:flex;gap:6px"><span class="stat built">Built</span><span class="stat partial">Partial</span><span class="stat new">New</span></div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Quality Gate &amp; Architecture Rules</div>
      <div class="where">
        <span><b>Toggleable Skin (Rule 5):</b> Classic P6 is the default skin in P6 Mode; one-click switch to Modern Solvarium. Standard, Spider, and Simple modes stay 100% untouched.</span>
        <span><b>WCAG AAA/AA Verified:</b> Every WBS band L0–L4 meets 7.08:1..12.32:1 (AAA); every Gantt bar meets 4.70:1..8.39:1 (AA/AAA) even over #EEF1F5 weekend shading.</span>
        <span><b>100% Semantic Tokens:</b> All Classic P6 colors live in app/src/styles.css :root as --p6c-* tokens (0 raw hex violations in npm run test:design-tokens).</span>
        <span><b>Gates:</b> Tastestack slop-scan (0 errors), contrast.mjs (all pairs AA/AAA), lint_boards.mjs (0 failures), render_boards.mjs (0 console errors, 0 broken images, 0 overflow).</span>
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

// 3. Write Index.dc.html (24-Feature-ID-to-Board Matrix)
const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = heights['Index.dc.html'] || 1480;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · 24-Feature Matrix (P6C-01..P6C-24)</title>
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
    <div class="ey"><span class="tier w1">COVERAGE MATRIX</span><span>P6C-01 .. P6C-24 (CANVAS PCC01..PCC24) · 24 REQUIREMENTS · 4 BOARDS</span></div>
    <h1 class="ttl">Feature-ID-to-Board Matrix (100% Mapped)</h1>
    <div class="ext"><b>Back to Cover:</b> <a href="Main.dc.html">Main.dc.html</a> &#160;·&#160; <b>PRD Source:</b> docs/requirements/p6-classic-gantt-table.prd.md &#160;·&#160; <b>Counts:</b> ${builtCount} Built · ${partialCount} Partial · ${newCount} New</div>
  </div>
  <div class="panel">
    <table class="tbl">
      <thead><tr><th style="width:78px">PRD ID</th><th style="width:76px">Canvas ID</th><th style="width:76px">Wave</th><th style="width:70px">Screen</th><th style="width:100px">Board</th><th style="width:82px">Status</th><th>Requirement Summary</th></tr></thead>
      <tbody>
        ${sortedStories.map((s) => `<tr><td class="mono"><b>${esc(s.prdId)}</b></td><td class="mono">${esc(s.id)}</td><td class="mono">${esc(s.wave)}</td><td class="mono">${esc(s.screen)}</td><td><a href="${s.file}">${esc(s.board)}</a></td><td><span class="stat ${s.status}">${s.status === 'built' ? 'Built' : s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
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

boardsMeta['Main.dc.html'] = { x: 0, y: 0, w: W, h: mainH, title: 'Main · Classic Primavera P6 Table & Gantt Cover' };
boardsMeta['Index.dc.html'] = { x: STEP_X, y: 0, w: W, h: indexH, title: 'Index · 24-Feature Matrix (P6C-01..P6C-24)' };

const rowY = Math.max(mainH, indexH) + 360;
const notes = {
  'n-cover': { x: 0, y: -140, text: 'Classic Primavera P6 Visual Style for Activity Table & Gantt Chart (Spekin Stage 3)', kind: 'title1', maxW: 1640 },
  'n-boards': { x: 0, y: rowY - 120, text: 'Feature Boards — Classic Table (P6C-01), WBS Bands (P6C-02), Classic Gantt Bars (P6C-03), Skin Toggle & Pane Sync (P6C-04)', kind: 'title1', maxW: 2400 },
};

BOARDS.forEach((b, idx) => {
  const bh = heights[b.file] || 1660;
  boardsMeta[b.file] = { x: idx * STEP_X, y: rowY, w: W, h: bh, title: `${b.code} · ${b.screen} · ${b.title}` };
});

const canvasJson = {
  version: 3,
  title: 'Classic Primavera P6 Table & Gantt Style',
  launch: { view: 'canvas' },
  pages: [{ id: 'p6-classic-gantt', title: 'Classic P6 Table & Gantt Style', boards: order }],
  boards: boardsMeta,
  order,
  notes,
  designSystems: ['app/src/design/b1.css', 'app/src/styles.css'],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2));

console.log(`Built ${BOARDS.length} feature boards + Main + Index (${allStories.length} stories: ${builtCount} built, ${partialCount} partial, ${newCount} new; ${totalStates} states) -> ${OUT}`);
