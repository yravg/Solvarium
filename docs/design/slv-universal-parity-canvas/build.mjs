import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BOARD_CSS, renderBoard, esc } from './kit.mjs';
import { BOARDS } from './boards.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'project');
mkdirSync(OUT, { recursive: true });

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
for (let i = 1; i <= 48; i++) {
  const id = `SLV${String(i).padStart(2, '0')}`;
  if (!seen.has(id)) missingIds.push(id);
}
if (missingIds.length) {
  throw new Error(`Missing PRD feature IDs on boards: ${missingIds.join(', ')}`);
}

const allStories = BOARDS.flatMap((b) =>
  b.stories.map((s) => ({ ...s, board: b.code, file: b.file, screen: b.screen, wave: s.src }))
);
const partialCount = allStories.filter((s) => s.status === 'partial').length;
const newCount = allStories.filter((s) => s.status === 'new').length;
const totalStates = BOARDS.reduce((n, b) => n + b.states.length, 0);

for (const b of BOARDS) {
  writeFileSync(path.join(OUT, b.file), renderBoard(b, b.height || 1860));
}

const waves = [
  { id: 'WAVE A', cls: 'wa', title: 'Wave A · Rust SLV1 Engine & 10k/35k Scale', desc: 'Canonical SLV1 IR + lossless envelope in solvarium-core, in-place sprj/xer/p6-cpm/wasm crates, Rust golden corpus parity, 10k/35k benchmarks in F212.', boards: [BOARDS[0], BOARDS[3]] },
  { id: 'WAVE B', cls: 'wb', title: 'Wave B · Interchange, Dictionaries & UI Polish', desc: 'Closes all 8 partial PXO rows: conflict policy modal, Undo Last Import, multi-sheet XLSX diff, multi-baseline export, F213 Dictionaries, 2nd Activities view, P6 menubar loose ends.', boards: [BOARDS[0], BOARDS[1], BOARDS[2]] },
  { id: 'WAVE C', cls: 'wc', title: 'Wave C · Shared Dictionaries & EPS Multi-Project', desc: 'Closes deferred PXO-08 & PXO-59: schema 3 Shared Workspace Dictionaries with Where-Used tracking, and F214 EPS Hierarchy & Multi-Project Activities.', boards: [BOARDS[1], BOARDS[2]] },
  { id: 'WAVE D', cls: 'wd', title: 'Wave D · Universal CLI/MCP CRUD & Multi-Format Skills', desc: 'Format-universal solvarium-changes/1, full OpenXER COVERAGE.md CRUD/analysis/export tools, clean-room F206 skills, Spekin dual review & Tailscale deploy.', boards: [BOARDS[4]] },
];

const mainH = 1420;
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Main · .slv Universal Engine &amp; Global OpenXER Parity Canvas</title>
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
    <div class="ey"><span class="tier wa">SPEKIN STAGE 1</span><span>SOLVARIUM .SLV (SLV1) · UNIVERSAL SPIDER-SUPERSET &amp; GLOBAL OPENXER PARITY</span></div>
    <h1 class="ttl">.slv Universal Engine &amp; Global OpenXER Parity Design Canvas</h1>
    <div class="ext"><b>Sample Fixture:</b> MRTI-U14.slv (Universal multi-format synthetic project, DD 17-Dec-26, zero client names) &#160;·&#160; <b>PRD:</b> docs/requirements/slv-universal-parity.prd.md (SLV-01..SLV-48) &#160;·&#160; <b>Coverage Matrix:</b> <a href="Index.dc.html">Index.dc.html</a></div>
  </div>
  <div class="cover-grid">
    <div class="kpi"><span>Feature Boards</span><b>${BOARDS.length} boards</b><small>${totalStates} buildable states (Before + After)</small></div>
    <div class="kpi"><span>PRD Requirements</span><b>${allStories.length} rows</b><small>SLV-01 .. SLV-48 (100% mapped)</small></div>
    <div class="kpi"><span>New Capabilities</span><b>${newCount} New</b><small>SLV1, F213, F214, 10k/35k, full MCP</small></div>
    <div class="kpi"><span>Partial Closures</span><b>${partialCount} Partial</b><small>Closes all 8 PXO partials + 2 deferred</small></div>
  </div>
  <div class="cover-grid">
    ${waves.map((w) => `<div class="tier-card">
      <div class="ey"><span class="tier ${w.cls}">${w.id}</span><span>${w.boards.length} BOARD${w.boards.length > 1 ? 'S' : ''}</span></div>
      <h2>${esc(w.title)}</h2>
      <div class="muted-desc">${esc(w.desc)}</div>
      <ul class="board-list">
        ${w.boards.map((b) => `<li><a href="${b.file}">${esc(b.code)} · ${esc(b.screen)}</a> — ${esc(b.title)}</li>`).join('')}
      </ul>
    </div>`).join('')}
  </div>
  <div class="grid2">
    <div class="card">
      <div class="lbl">How to read a board</div>
      <div class="legend-row">
        <div class="new legend-box"><span class="newtag">NEW · SLV01 · REGION</span><span>Yellow solid outline = net-new capability</span></div>
        <div class="part legend-box"><span class="parttag">PARTIAL · SLV07 · REGION</span><span>Amber dashed outline = Exists + Missing gap</span></div>
        <div class="note" style="max-width:260px"><b>Navy callout</b> explains interaction, rollback, or engine behaviour a still cannot show.</div>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Architecture &amp; Registry Rules</div>
      <div class="where">
        <span><b>Screen IDs:</b> F209–F211 on main; F212 reserved for PR #73 (Engine Benchmark); new permanent screens start at F213 (Enterprise Dictionaries) and F214 (EPS &amp; Multi-Project Workspace).</span>
        <span><b>In-Place Rust:</b> Zero parallel parsers. Extends solvarium-core, solvarium-sprj, solvarium-xer, solvarium-p6-cpm, and solvarium-wasm directly.</span>
        <span><b>Tokens &amp; Chrome:</b> Solvarium b1.css tokens only + real captured 1600x900 chrome slices (c-top, c-rail, c-rrail, c-status) and Before screenshots.</span>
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

const sortedStories = [...allStories].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
const indexH = 2200;
const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Index · 48-Feature Coverage Matrix (SLV-01..SLV-48)</title>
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
    <div class="ey"><span class="tier wa">COVERAGE MATRIX</span><span>SLV-01 .. SLV-48 · 48 REQUIREMENTS · 5 BOARDS</span></div>
    <h1 class="ttl">Feature-ID-to-Board Coverage Matrix (100% Mapped)</h1>
    <div class="ext"><b>Back to Cover:</b> <a href="Main.dc.html">Main.dc.html</a> &#160;·&#160; <b>PRD Source:</b> docs/requirements/slv-universal-parity.prd.md &#160;·&#160; <b>Counts:</b> ${newCount} New · ${partialCount} Partial</div>
  </div>
  <div class="panel">
    <table class="tbl">
      <thead><tr><th style="width:76px">ID</th><th style="width:82px">Wave</th><th style="width:96px">Screen</th><th style="width:120px">Board</th><th style="width:82px">Status</th><th>Requirement Summary</th></tr></thead>
      <tbody>
        ${sortedStories.map((s) => `<tr><td class="mono"><b>${s.id}</b></td><td class="mono">${esc(s.wave)}</td><td class="mono">${esc(s.screen)}</td><td><a href="${s.file}">${esc(s.board)}</a></td><td><span class="stat ${s.status}">${s.status === 'partial' ? 'Partial' : 'New'}</span></td><td>${esc(s.summary)}</td></tr>`).join('')}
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
const STEP_X = 1720;
const W = 1640;
const boardsMeta = {
  'Main.dc.html': { x: 0, y: 0, w: W, h: mainH, title: 'Main · .slv Universal Engine Cover' },
  'Index.dc.html': { x: STEP_X, y: 0, w: W, h: indexH, title: 'Index · 48-Feature Coverage Matrix' },
};
let curY = Math.max(mainH, indexH) + 320;
BOARDS.forEach((b, idx) => {
  const row = Math.floor(idx / 3);
  const col = idx % 3;
  boardsMeta[b.file] = {
    x: col * STEP_X,
    y: curY + row * 2140,
    w: W,
    h: b.height || 1860,
    title: `${b.code} · ${b.screen} · ${b.title}`,
  };
});

const canvasJson = {
  version: 3,
  title: '.slv Universal Spider-Superset Engine & Global OpenXER Parity',
  launch: { view: 'canvas' },
  pages: [{ id: 'slv-universal-parity', title: 'Universal .slv & OpenXER Parity (Waves A–D)', boards: order }],
  boards: boardsMeta,
  order,
  notes: {
    'n-cover': { x: 0, y: -140, text: 'Solvarium .slv Universal Engine & Global OpenXER Parity (Spekin Stage 1 Canvas)', kind: 'title1', maxW: 1640 },
    'n-boards': { x: 0, y: curY - 120, text: 'Feature Boards SLV-01..SLV-05 (F12/F16, F213, F214/P6BP, F212, F173/F206)', kind: 'title1', maxW: 2400 },
  },
  designSystems: ['app/src/design/b1.css'],
};
writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify(canvasJson, null, 2));

console.log(`Built ${BOARDS.length} boards + Main + Index (${allStories.length} stories: ${newCount} new, ${partialCount} partial; ${totalStates} states) -> ${OUT}`);
