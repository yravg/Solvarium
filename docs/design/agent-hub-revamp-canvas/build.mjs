// Single-source-of-truth generator for docs/design/agent-hub-revamp-canvas/project/.
// Usage: node docs/design/agent-hub-revamp-canvas/build.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';
import { SAMPLE_PROJECT } from './sample-agent-hub.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

const heightsPath = path.join(HERE, 'heights.json');
const heights = existsSync(heightsPath) ? JSON.parse(readFileSync(heightsPath, 'utf8')) : {};

// Assert 100% coverage of all 36 PRD feature IDs (AHR01..AHR36)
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
for (let i = 1; i <= 36; i++) {
  const id = `AHR${String(i).padStart(2, '0')}`;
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
  const h = heights[b.file] || 1520;
  writeFileSync(path.join(OUT, b.file), renderBoard(b, h));
}

// 2. Write Main.dc.html (Cover & Status Board)
const mainH = heights['Main.dc.html'] || 1080;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · Solvarium AI &amp; Agents Hub, OpenXER Parity &amp; Redundancy Revamp</title>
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
    <div class="ey"><span class="tier w1">SPEKIN STAGE 1</span><span>SOLVARIUM AI &amp; AGENTS HUB · OPENXER PARITY · APP REDUNDANCY REVAMP</span></div>
    <h1 class="ttl">Solvarium AI &amp; Agents Hub, OpenXER Parity &amp; Redundancy Revamp — Design Canvas</h1>
    <div class="ext"><b>Sample Project:</b> ${esc(SAMPLE_PROJECT.name)} (${esc(SAMPLE_PROJECT.code)}, Data Date ${esc(SAMPLE_PROJECT.dataDateDisplay)}, clean-room) &#160;·&#160; <b>Spec:</b> docs/specs/agent-hub-revamp.md (AHR01..AHR36) &#160;·&#160; <b>Feature Index:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>

  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>Requirements</span><b>${allStories.length} rows</b><small>AHR01 .. AHR36 (100% mapped)</small></div>
    <div class="kpi"><span>Built / Protected</span><b>${builtCount} built</b><small>Keep gate protects core scheduling</small></div>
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
        <div class="new legend-box"><span class="newtag">NEW · AHR01</span><span>Yellow outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · AHR02</span><span>Amber dashed = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, keyboard, or safety rules.</div>
        <div style="display:flex;gap:6px"><span class="stat built">Built</span><span class="stat partial">Partial</span><span class="stat new">New</span></div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Clean-Room, Rust-First &amp; Screen-Lock Rules</div>
      <div class="where">
        <span><b>Public-Repo Clean-Room:</b> 0 personal Hermes bots, 0 personal emails/paths, 0 proprietary project files.</span>
        <span><b>Permanent Screen Numbers:</b> F173 &amp; F206 upgraded in place; new F215 (AI Hub), F216 (Check Setup), F217 (Floating Chat).</span>
        <span><b>Rust-First Backend:</b> Local discovery, provider probing, CLI env scrubbing, MCP detection, 29+ playbooks &amp; dry-run CPM diffs live in engine-rs/.</span>
        <span><b>Gates:</b> Tastestack slop-scan (0 errors), contrast.mjs (WCAG AA/AAA), lint_boards.mjs (0 failures), render_boards.mjs (0 overflow).</span>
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

// 3. Write Index.dc.html (36-Feature-ID-to-Board Matrix)
const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = heights['Index.dc.html'] || 1480;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · AHR01..AHR36 Coverage Matrix</title>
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
    <div class="ey"><span class="tier w1">COVERAGE MATRIX</span><span>36 REQUIREMENTS · 4 BOARDS · 0 ORPHANS</span></div>
    <h1 class="ttl">Feature Coverage Matrix (AHR01 – AHR36)</h1>
    <div class="ext"><a href="Main.dc.html">← Back to Main Cover</a> &#160;·&#160; Spec: docs/specs/agent-hub-revamp.md</div>
  </div>
  <table class="idx-tbl">
    <thead><tr><th>ID</th><th>Screen</th><th>Board</th><th>Wave</th><th>Status</th><th>Requirement</th></tr></thead>
    <tbody>
      ${sortedStories.map((s) => `<tr>
        <td class="mono"><b>${esc(s.id)}</b></td>
        <td class="mono">${esc(s.screen)}</td>
        <td><a href="${s.file}">${esc(s.board)}</a></td>
        <td class="mono">${esc(s.wave)}</td>
        <td><span class="stat ${s.status}">${s.status === 'built' ? 'Built' : s.status === 'partial' ? 'Partial' : 'New'}</span></td>
        <td>${esc(s.summary)}</td>
      </tr>`).join('')}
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

// 4. Write canvas.json (v3 index)
const canvasJson = {
  version: 3,
  title: 'Solvarium AI & Agents Hub, OpenXER Parity & Redundancy Revamp',
  launch: { view: 'canvas' },
  pages: ['Canvas'],
  order: ['Main.dc.html', 'Index.dc.html', ...BOARDS.map((b) => b.file)],
  boards: {
    'Main.dc.html': { x: 0, y: 0, w: 1600, h: mainH, title: 'Main Cover & Status' },
    'Index.dc.html': { x: 1680, y: 0, w: 1600, h: indexH, title: 'Coverage Matrix (AHR01–AHR36)' },
    ...Object.fromEntries(BOARDS.map((b, i) => [
      b.file,
      { x: i * 1680, y: Math.max(mainH, indexH) + 140, w: 1600, h: heights[b.file] || 1520, title: `${b.code} ${b.title}` },
    ])),
  },
  notes: {
    'tier-stage1': { x: 0, y: -220, text: 'Stage 1 — AI & Agents Hub, OpenXER Parity & Redundancy Revamp', kind: 'title1', maxW: 1600 },
  },
  designSystems: [],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2) + '\n');

console.log(`Built ${BOARDS.length} boards + Main + Index (${allStories.length} requirements, ${totalStates} states) in ${OUT}`);
