// Single-source-of-truth generator for docs/design/p6-classic-chrome-canvas/project/.
// Usage: node docs/design/p6-classic-chrome-canvas/build.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';
import { SAMPLE_PROJECT } from './sample-p6-chrome.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const heightsPath = path.join(HERE, 'heights.json');
const heights = existsSync(heightsPath) ? JSON.parse(readFileSync(heightsPath, 'utf8')) : {};

// Assert 100% coverage of all 24 PRD feature IDs (PRR01..PRR24 -> P6R-01..P6R-24)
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
  const id = `PRR${String(i).padStart(2, '0')}`;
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
  const h = heights[b.file] || 1580;
  writeFileSync(path.join(OUT, b.file), renderBoard(b, h));
}

// 2. Write Main.dc.html (Cover & Status Board)
const mainH = heights['Main.dc.html'] || 1180;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Classic Primavera P6 / OpenXER Full Chrome Design Canvas</title>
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
    <div class="ey"><span class="tier w1">SPEKIN STAGE 3</span><span>SOLVARIUM P6 MODE · CLASSIC PRIMAVERA P6 / OPENXER FULL CHROME · /SPEC-TO-CANVAS</span></div>
    <h1 class="ttl">Classic Primavera P6 / OpenXER Full Chrome — Design Canvas</h1>
    <div class="ext"><b>Sample Project:</b> ${esc(SAMPLE_PROJECT.name)} (${esc(SAMPLE_PROJECT.code)}, Data Date ${esc(SAMPLE_PROJECT.dataDateDisplay)}, zero client names) &#160;·&#160; <b>PRD:</b> docs/requirements/p6-classic-chrome.prd.md (P6R-01..P6R-24) &#160;·&#160; <b>Feature Index:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>

  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>PRD Requirements</span><b>${allStories.length} rows</b><small>P6R-01 .. P6R-24 (100% mapped)</small></div>
    <div class="kpi"><span>Built Today</span><b>${builtCount} built</b><small>Zero controls removed (Rule 5)</small></div>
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
        <div class="new legend-box"><span class="newtag">NEW · PRR01 · REGION</span><span>Yellow solid outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · PRR06 · REGION</span><span>Amber dashed outline = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, keyboard, or layout rules a still cannot show.</div>
        <div style="display:flex;gap:6px"><span class="stat built">Built</span><span class="stat partial">Partial</span><span class="stat new">New</span></div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Quality Gate &amp; Architecture Rules</div>
      <div class="where">
        <span><b>One-Click Switching (Rule 5):</b> Defaults to Classic P6/OpenXER chrome when Classic P6 skin is active; independent Chrome / Ribbon Style (Classic | Modern) persisted via panels.js sanitize().</span>
        <span><b>WCAG AAA/AA Verified:</b> Every light --p6c-chrome-* text/surface pair meets 7.58:1..16.27:1 (AAA); dark-slate harmonization meets 5.17:1..11.87:1 (AA/AAA).</span>
        <span><b>Item 117 &amp; Isolation:</b> Left Navigator and Right Inspector stay closed by default on clean sessions; Standard, Spider, and Simple modes stay 100% untouched.</span>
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
const indexH = heights['Index.dc.html'] || 1380;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · Classic Primavera P6 / OpenXER Full Chrome Feature Matrix</title>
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
    <div class="ey"><span class="tier w1">FEATURE MATRIX</span><span>P6R-01..P6R-24 (PRR01..PRR24) · 100% COVERAGE</span></div>
    <h1 class="ttl">Classic Primavera P6 / OpenXER Full Chrome — Story Index</h1>
    <div class="ext"><a href="Main.dc.html">← Back to Main Cover</a> &#160;·&#160; <b>PRD:</b> docs/requirements/p6-classic-chrome.prd.md</div>
  </div>
  <table class="idx-tbl">
    <thead><tr><th>Canvas ID</th><th>PRD ID</th><th>Wave</th><th>Screen</th><th>Board</th><th>Status</th><th>Requirement Summary</th></tr></thead>
    <tbody>
      ${sortedStories.map((s) => `<tr><td><b>${esc(s.id)}</b></td><td>${esc(s.prdId)}</td><td>${esc(s.wave)}</td><td>${esc(s.screen)}</td><td><a href="${s.file}">${esc(s.board)}</a></td><td><span class="stat ${s.status}">${s.status}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
    </tbody>
  </table>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1640,"height":${indexH}}}'>
class Component extends DCLogic { renderVals() { return {}; } }
</script>
</body>
</html>`;
writeFileSync(path.join(OUT, 'Index.dc.html'), indexHtml);

// 4. Write canvas.json (v3 index)
const canvasJson = {
  version: 3,
  title: 'Classic Primavera P6 / OpenXER Full Chrome (P6 Mode)',
  launch: { view: 'canvas' },
  pages: ['Classic P6 Chrome'],
  order: ['Main.dc.html', 'Index.dc.html', ...BOARDS.map((b) => b.file)],
  boards: {
    'Main.dc.html': { x: 0, y: 0, w: 1640, h: mainH, title: 'Main Cover' },
    'Index.dc.html': { x: 1720, y: 0, w: 1640, h: indexH, title: 'Feature Matrix (P6R-01..P6R-24)' },
    ...Object.fromEntries(BOARDS.map((b, i) => [
      b.file,
      { x: i * 1720, y: Math.max(mainH, indexH) + 200, w: 1640, h: heights[b.file] || 1580, title: `${b.code} ${b.title}` },
    ])),
  },
  notes: {
    tier1: { x: 0, y: Math.max(mainH, indexH) + 80, text: 'Wave 1–3 Feature Boards (P6R-01 .. P6R-24)', kind: 'title1', maxW: 1200 },
  },
  designSystems: [],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2) + '\n');
console.log(`Built ${BOARDS.length} feature boards + Main + Index + canvas.json (${allStories.length} stories, ${totalStates} states).`);
