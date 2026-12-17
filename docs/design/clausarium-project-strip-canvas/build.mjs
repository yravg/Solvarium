// Single-source-of-truth generator for docs/design/clausarium-project-strip-canvas/project/.
// Usage: node docs/design/clausarium-project-strip-canvas/build.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';
import { SAMPLE_DATA } from './sample-cps.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const heightsPath = path.join(HERE, 'heights.json');
const heights = existsSync(heightsPath) ? JSON.parse(readFileSync(heightsPath, 'utf8')) : {};

// Assert 100% coverage of all 24 PRD feature IDs (CPS01..CPS24)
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
  const id = `CPS${String(i).padStart(2, '0')}`;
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

// 1. Write all 3 feature boards
for (const b of BOARDS) {
  const h = heights[b.file] || 1640;
  writeFileSync(path.join(OUT, b.file), renderBoard(b, h));
}

// 2. Write Main.dc.html (Cover & Status Board)
const mainH = heights['Main.dc.html'] || 1140;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Clausarium-Style 1-Project Multi-Tab Strip &amp; Isolation Canvas</title>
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
    <div class="ey"><span class="tier w1">ITEM 149 · STAGE 1</span><span>SOLVARIUM SHELL · CLAUSARIUM-STYLE 1-PROJECT MULTI-TAB STRIP &amp; TAB ISOLATION</span></div>
    <h1 class="ttl">1-Project Multi-Tab View Strip, Real/Demo Switcher &amp; Browser-Tab Isolation</h1>
    <div class="ext"><b>Sample Project:</b> ${esc(SAMPLE_DATA.activeProject.name)} (${esc(SAMPLE_DATA.activeProject.code)}, ${esc(SAMPLE_DATA.activeProject.activeVersion)}, zero client names) &#160;·&#160; <b>Spec:</b> docs/specs/clausarium-project-strip.md (CPS01..CPS24) &#160;·&#160; <b>Index:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>

  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>Requirements</span><b>${allStories.length} rows</b><small>CPS01 .. CPS24 (100% mapped)</small></div>
    <div class="kpi"><span>Built Today</span><b>${builtCount} built</b><small>Workspace law &amp; guards kept</small></div>
    <div class="kpi"><span>New + Partial</span><b>${newCount + partialCount} items</b><small>${newCount} New · ${partialCount} Partial</small></div>
  </div>

  <div class="cover-grid3">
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
        <div class="new legend-box"><span class="newtag">NEW · CPS03</span><span>Yellow solid outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · CPS02</span><span>Amber dashed outline = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, isolation, or keyboard rules.</div>
        <div style="display:flex;gap:6px"><span class="stat built">Built</span><span class="stat partial">Partial</span><span class="stat new">New</span></div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Architecture &amp; Quality Invariants</div>
      <div class="where">
        <span><b>1-Project Focus:</b> Sub-menubar strip holds open view/screen tabs inside 1 active project; project switching removed from sub-menubar.</span>
        <span><b>Real vs Demo Switcher:</b> Modeled on Clausarium button.cl-proj &amp; projectSwitcherGroups with Real/Demo badges and Open in New Browser Tab.</span>
        <span><b>Per-Browser-Tab Isolation:</b> sessionStorage["solv.tabState.v1"] + URL hash (#p=&amp;v=&amp;tab=&amp;r=) prevent Tab 2 from clobbering Tab 1.</span>
        <span><b>Zero Regressions:</b> Works in Modern + Classic/P6 chrome; F215..F217, F173, F206, F212..F214, Settings 9 pages, and Simple mode untouched.</span>
      </div>
    </div>
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1600,"height":${mainH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Main.dc.html'), mainHtml);

// 3. Write Index.dc.html (24-Feature-ID Matrix)
const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = heights['Index.dc.html'] || 1320;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · CPS01..CPS24 Feature Matrix</title>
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
    <div class="ey"><span class="tier w1">FEATURE MATRIX</span><span>ITEM 149 · CPS01..CPS24 · 100% COVERAGE</span></div>
    <h1 class="ttl">Clausarium-Style Project Strip &amp; Tab Isolation — Feature Index</h1>
    <div class="ext"><b>Cover:</b> <a href="Main.dc.html">Main.dc.html</a> &#160;·&#160; <b>Spec:</b> docs/specs/clausarium-project-strip.md &#160;·&#160; <b>Total:</b> ${allStories.length} requirements across ${BOARDS.length} boards</div>
  </div>
  <table class="idx-tbl">
    <thead><tr><th>ID</th><th>Screen</th><th>Board</th><th>Status</th><th>Requirement Summary</th></tr></thead>
    <tbody>
      ${sortedStories.map((s) => `<tr><td class="cps-mono"><b>${esc(s.id)}</b></td><td class="cps-mono">${esc(s.screen)}</td><td><a href="${s.file}">${esc(s.board)}</a></td><td><span class="stat ${s.status}">${s.status === 'built' ? 'Built' : s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
    </tbody>
  </table>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1600,"height":${indexH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Index.dc.html'), indexHtml);

// 4. Write canvas.json
const order = ['Main.dc.html', 'Index.dc.html', ...BOARDS.map((b) => b.file)];
const boardsMap = {};
let x = 0;
for (const file of order) {
  const b = BOARDS.find((item) => item.file === file);
  boardsMap[file] = {
    x,
    y: 0,
    w: 1600,
    h: heights[file] || (file === 'Main.dc.html' ? 1140 : file === 'Index.dc.html' ? 1320 : 1640),
    title: b ? `${b.code} ${b.title}` : file.replace('.dc.html', ''),
  };
  x += 1720;
}
const canvasJson = {
  version: 3,
  title: 'Solvarium · Clausarium-Style 1-Project Multi-Tab Strip & Isolation (Item 149)',
  launch: { view: 'canvas' },
  pages: [{ id: 'p1', name: 'Item 149 — Stage 1 Boards', order }],
  boards: boardsMap,
  order,
  notes: {
    n1: { x: 0, y: -220, text: 'Item 149 · 1-Project Multi-Tab Strip, Real/Demo Switcher & Per-Tab Isolation', kind: 'title1', maxW: 1640 },
  },
  designSystems: [],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2) + '\n');
console.log(`Built ${BOARDS.length} feature boards + Main + Index (${allStories.length} stories, ${totalStates} states).`);
