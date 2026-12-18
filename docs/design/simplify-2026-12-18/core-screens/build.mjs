#!/usr/bin/env node
// Generator for Core Planner Screens spec-to-canvas boards (docs/design/simplify-2026-12-18/core-screens/).
// Produces plain-HTML-viewable .dc.html boards with real app chrome, Before/Option A/B/C interactive toggles,
// S##/CSP### IDs, ticket-level Stories, and canvas.json. Run lint_boards.mjs afterwards for canvas-states.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.join(DIR, 'project');
fs.mkdirSync(PROJ, { recursive: true });

const CSS = `
:root {
  --surface: #FFFFFF;
  --panel: #F8F8F8;
  --card: #F5F5F5;
  --line: #E5E5E5;
  --line-2: #D4D4D4;
  --text: #171717;
  --text-2: #404040;
  --muted: #636363;
  --accent: #0A7473;
  --accent-soft: #E6F4F4;
  --accent-ink: #085A59;
  --bad: #DC2626;
  --bad-ink: #B91C1C;
  --bad-soft: #FEF2F2;
  --warn-bg: #FEF9C3;
  --warn-bd: #CA8A04;
  --warn-ink: #854D0E;
  --part-bg: #FFEDD5;
  --part-bd: #D97706;
  --part-ink: #9A3412;
  --navy: #0F2744;
  --radius-s: 4px;
  --radius-m: 6px;
  --radius-l: 10px;
  --font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;
}
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; background: #EFEFEF; color: var(--text); font: 400 13px/1.45 var(--font-sans); font-variant-numeric: tabular-nums; }
.board { width: 1640px; max-width: 100%; margin: 0 auto; background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--radius-l); overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,.05); }
.b-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px; background: var(--panel); border-bottom: 1px solid var(--line); }
.b-head h1 { margin: 0; font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
.b-id { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: var(--radius-s); background: var(--navy); color: #FFF; font: 700 11px/1.4 var(--font-mono); }
.b-meta { font-size: 12px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 14px; }
.b-meta b { color: var(--text-2); }
.vw { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 20px; background: var(--surface); border-bottom: 1px solid var(--line); }
.vw-lbl { font-size: 11px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; margin-right: 4px; }
.vw button { height: 30px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: var(--radius-m); background: var(--panel); color: var(--text); font: 500 12px/1 var(--font-sans); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.vw button:hover { border-color: var(--accent); }
.vw button.on { background: var(--accent); border-color: var(--accent); color: #FFF; }
.rec-pill { display: inline-flex; padding: 1px 6px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-ink); font-size: 10px; font-weight: 700; }
.vw button.on .rec-pill { background: rgba(255,255,255,.22); color: #FFF; }
.b-grid { display: grid; grid-template-columns: minmax(0, 1fr) 390px; align-items: start; }
@media (max-width: 1200px) { .b-grid { grid-template-columns: 1fr; } }
.stage { padding: 16px 20px 20px; border-right: 1px solid var(--line); min-width: 0; }
.opt-banner { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; padding: 10px 14px; margin-bottom: 12px; border-radius: var(--radius-m); background: var(--panel); border: 1px solid var(--line); }
.opt-banner.rec { background: var(--accent-soft); border-color: var(--accent); }
.opt-banner h2 { margin: 0; font-size: 13px; font-weight: 700; color: var(--text); }
.opt-banner p { margin: 2px 0 0; font-size: 12px; color: var(--text-2); }
.opt-qa { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.opt-qa > div { padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius-m); background: var(--surface); font-size: 12px; }
.opt-qa b { display: block; font-size: 11px; color: var(--accent-ink); text-transform: uppercase; letter-spacing: .03em; margin-bottom: 2px; }
.frame { border: 1px solid var(--line-2); border-radius: var(--radius-m); overflow: hidden; background: var(--surface); }
.chrome-img { display: block; width: 100%; height: auto; border-bottom: 1px solid var(--line); }
.chrome-foot-img { display: block; width: 100%; height: auto; border-top: 1px solid var(--line); }
.before-img { display: block; width: 100%; height: auto; }
.state-pane { display: none; }
.state-pane.active { display: block; }
/* Marker badges (Rules 11 & 17) */
.new { position: relative; outline: 2px solid var(--warn-bd); outline-offset: 2px; border-radius: var(--radius-s); }
.part { position: relative; outline: 2px dashed var(--part-bd); outline-offset: 2px; border-radius: var(--radius-s); }
.newtag { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 3px; background: var(--warn-bg); border: 1px solid var(--warn-bd); color: var(--warn-ink); font: 700 10px/1.3 var(--font-mono); white-space: nowrap; }
.parttag { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 3px; background: var(--part-bg); border: 1px solid var(--part-bd); color: var(--part-ink); font: 700 10px/1.3 var(--font-mono); white-space: nowrap; }
/* Mocked Solvarium controls in app tokens */
.m-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 12px; background: var(--surface); border-bottom: 1px solid var(--line); }
.m-zone { display: inline-flex; align-items: center; gap: 4px; padding: 3px 6px; border-radius: var(--radius-m); background: var(--panel); border: 1px solid var(--line); }
.m-zlbl { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); padding: 0 4px 0 2px; }
.m-btn { height: 28px; padding: 0 9px; border: 1px solid var(--line-2); border-radius: var(--radius-s); background: var(--surface); color: var(--text); font: 500 12px/1 var(--font-sans); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.m-btn.on { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-ink); font-weight: 600; }
.m-btn.pri { background: var(--accent); border-color: var(--accent); color: #FFF; font-weight: 600; }
.m-btn.crit { background: var(--bad-soft); border-color: var(--bad); color: var(--bad-ink); font-weight: 600; }
.m-in { height: 28px; padding: 0 8px; border: 1px solid var(--line-2); border-radius: var(--radius-s); background: var(--surface); color: var(--text); font: 400 12px/1 var(--font-sans); }
.m-seg { display: inline-flex; border: 1px solid var(--line-2); border-radius: var(--radius-s); overflow: hidden; }
.m-seg button { border: 0; border-right: 1px solid var(--line-2); border-radius: 0; height: 28px; }
.m-seg button:last-child { border-right: 0; }
.m-ctx { display: flex; align-items: center; gap: 6px; padding: 5px 12px; background: var(--accent-soft); border-bottom: 1px solid var(--accent); font-size: 12px; }
.m-ctx b { color: var(--accent-ink); }
.m-badge { display: inline-flex; padding: 1px 5px; border-radius: 999px; background: var(--accent); color: #FFF; font-size: 9px; font-weight: 700; text-transform: uppercase; }
/* Gantt & Table mocks */
.m-gantt { display: grid; grid-template-columns: 310px 1fr; min-height: 210px; font-size: 12px; }
.m-gtbl { border-right: 2px solid var(--line-2); }
.m-grow { display: grid; grid-template-columns: 44px 1fr 48px 72px; align-items: center; height: 32px; padding: 0 8px; border-bottom: 1px solid var(--line); }
.m-grow.hd { background: var(--panel); font-weight: 600; color: var(--text-2); height: 28px; font-size: 11px; }
.m-grow.sel { background: var(--accent-soft); }
.m-gchart { position: relative; background: repeating-linear-gradient(90deg, transparent 0 47px, #F2F2F2 47px 48px); }
.m-gbar-row { position: relative; height: 32px; border-bottom: 1px solid var(--line); }
.m-gbar { position: absolute; top: 8px; height: 16px; border-radius: 3px; background: var(--accent); }
.m-gbar.crit { background: var(--bad); }
.m-ddline { position: absolute; top: 0; bottom: 0; left: 74px; width: 2px; background: var(--bad); }
.m-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-height: 30px; padding: 4px 12px; background: var(--panel); border-top: 1px solid var(--line); font-size: 11px; color: var(--text-2); }
.m-stat { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: var(--radius-s); border: 1px solid var(--line-2); background: var(--surface); font-weight: 600; color: var(--text); }
.m-stat.crit { border-color: var(--bad); background: var(--bad-soft); color: var(--bad-ink); }
.m-stat.dd { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
.m-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.m-tbl th { height: 30px; padding: 0 8px; text-align: left; background: var(--panel); border-bottom: 1px solid var(--line-2); color: var(--text-2); font-size: 11px; font-weight: 600; }
.m-tbl td { height: 32px; padding: 0 8px; border-bottom: 1px solid var(--line); }
.m-tbl tr.sel td { background: var(--accent-soft); }
.m-tbl tr:hover td { background: var(--panel); }
.m-tbl .num { text-align: right; }
.m-tbl .crit { color: var(--bad-ink); font-weight: 600; }
/* Inspector mock */
.m-insp-wrap { display: grid; grid-template-columns: 1fr 330px; min-height: 380px; }
.m-insp { border-left: 1px solid var(--line-2); background: var(--surface); display: flex; flex-direction: column; }
.m-insp-hd { display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: var(--panel); border-bottom: 1px solid var(--line); font-weight: 700; font-size: 12px; }
.m-sec { border-bottom: 1px solid var(--line); padding: 10px 12px; }
.m-sec-h { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--text-2); margin: 0 0 8px; display: flex; align-items: center; justify-content: space-between; }
.m-fld { display: grid; grid-template-columns: 96px 1fr; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 12px; }
.m-fld label { color: var(--muted); }
.m-kv { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 12px; }
.m-kv > div { padding: 5px 8px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-s); }
.m-kv span { display: block; font-size: 10px; color: var(--muted); }
.m-kv b { font-size: 12px; }
.m-adv { padding: 8px 12px; background: var(--panel); border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--text-2); }
/* Notes & Aside */
.notes { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; margin-top: 12px; }
.note { padding: 8px 10px; border-radius: var(--radius-m); background: var(--navy); color: #F8FAFC; font-size: 11.5px; line-height: 1.4; }
.note b { color: #FDE047; }
.note.pn { background: var(--part-bg); color: var(--part-ink); border: 1px solid var(--part-bd); }
.note.pn b { color: var(--part-ink); }
.aside { padding: 14px 16px; background: var(--panel); display: flex; flex-direction: column; gap: 12px; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-m); padding: 10px 12px; }
.card h3 { margin: 0 0 8px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--text-2); }
.card ul { margin: 0; padding-left: 16px; font-size: 12px; color: var(--text-2); }
.card li { margin-bottom: 5px; }
.st { padding: 8px; border: 1px solid var(--line); border-radius: var(--radius-s); margin-bottom: 8px; background: var(--panel); }
.st-top { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.sid { font: 700 11px/1 var(--font-mono); color: var(--navy); }
.stat { font: 700 10px/1 var(--font-mono); padding: 2px 6px; border-radius: 3px; text-transform: uppercase; }
.stat.new { background: var(--warn-bg); color: var(--warn-ink); border: 1px solid var(--warn-bd); }
.stat.partial { background: var(--part-bg); color: var(--part-ink); border: 1px solid var(--part-bd); }
.stat.built { background: var(--accent-soft); color: var(--accent-ink); }
.stt { font-size: 12px; font-weight: 600; margin-bottom: 4px; }
.tkt, .gap { font-size: 11px; color: var(--text-2); line-height: 1.45; }
.tkt span, .gap span { display: block; margin-top: 2px; }
.state { font-size: 11.5px; }
.nav-bar { display: flex; align-items: center; gap: 8px; padding: 8px 20px; background: var(--navy); color: #FFF; font-size: 12px; }
.nav-bar a { color: #CBD5E1; text-decoration: none; padding: 3px 8px; border-radius: 4px; }
.nav-bar a:hover, .nav-bar a.cur { background: rgba(255,255,255,.15); color: #FFF; font-weight: 600; }
.mob-shell { width: 390px; max-width: 100%; border: 2px solid var(--text-2); border-radius: 18px; overflow: hidden; background: var(--surface); margin: 0 auto; }
`;

const SWITCH_JS = `
<script>
(function(){
  const board = document.querySelector('.board');
  if (!board) return;
  const btns = [...board.querySelectorAll('.vw button[data-state]')];
  const panes = [...board.querySelectorAll('.state-pane[data-pane]')];
  function show(id) {
    btns.forEach(b => { const on = b.dataset.state === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    panes.forEach(p => p.classList.toggle('active', p.dataset.pane === id));
  }
  btns.forEach(b => b.addEventListener('click', () => show(b.dataset.state)));
  const def = btns.find(b => b.classList.contains('on')) || btns[0];
  if (def) show(def.dataset.state);
})();
</script>`;

function navHtml(cur) {
  const items = [
    ['Main.dc.html', 'Cover & Summary'],
    ['S01-gantt-toolbar-and-status.dc.html', 'S01 Gantt'],
    ['S02-data-table-and-toolbar.dc.html', 'S02 Data Table'],
    ['S03-activity-inspector.dc.html', 'S03 Inspector'],
    ['S04-unified-status-and-mobile.dc.html', 'S04 Status & Mobile'],
    ['S05-report-and-ribbon-clarity.dc.html', 'S05 Report & Ribbon (S5/S6)'],
  ];
  return `<nav class="nav-bar" aria-label="Core screens boards"><b>Solvarium · Core Screens Polish</b>${items.map(([href, lbl]) => `<a href="${href}" class="${href === cur ? 'cur' : ''}">${lbl}</a>`).join('')}</nav>`;
}

function storyHtml(s) {
  return `<div class="st">
    <div class="st-top"><span class="sid">${s.id}</span><span class="stat ${s.status}">${s.status}</span></div>
    <div class="stt">${s.summary}</div>
    ${s.status === 'partial' ? `<div class="gap"><span><b>Exists:</b> ${s.exists}</span><span><b>Missing:</b> ${s.missing}</span></div>` : ''}
    <div class="tkt">
      <span><b>Location:</b> ${s.location}</span>
      <span><b>Does:</b> ${s.does}</span>
      <span><b>Blocked by:</b> ${s.blockedBy || 'None'}</span>
      <span><b>Accept:</b> ${s.accept}</span>
    </div>
  </div>`;
}

function renderBoard(b) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${b.screen} · ${b.title} — Solvarium Core Screens</title>
<style>${CSS}</style>
</head>
<body>
<div class="board" data-screen="${b.screen}">
  ${navHtml(b.file)}
  <header class="b-head">
    <h1><span class="b-id">${b.screen}</span> ${b.title}</h1>
    <div class="b-meta">
      <span><b>Extends:</b> ${b.extends}</span>
      <span><b>Lives in:</b> ${b.livesIn}</span>
      <span><b>Audit score:</b> ${b.score}</span>
    </div>
  </header>
  <div class="vw" role="toolbar" aria-label="Board state switcher">
    <span class="vw-lbl">Compare:</span>
    ${b.states.map((st, i) => `<button type="button" data-state="${st.id}" class="${st.default ? 'on' : ''}" aria-pressed="${st.default ? 'true' : 'false'}">${st.label}${st.rec ? ' <span class="rec-pill">Recommended</span>' : ''}</button>`).join('\n    ')}
  </div>
  <div class="b-grid">
    <main class="stage">
      ${b.states.map(st => `
      <section class="state-pane ${st.default ? 'active' : ''}" data-pane="${st.id}">
        <div class="opt-banner ${st.rec ? 'rec' : ''}">
          <div>
            <h2>${st.heading}</h2>
            <p>${st.reason}</p>
          </div>
        </div>
        <div class="opt-qa">
          <div><b>What a planner sees at first load</b>${st.firstLoad}</div>
          <div><b>How they find an advanced feature</b>${st.findAdvanced}</div>
        </div>
        <div class="frame">
          ${st.body}
        </div>
      </section>`).join('\n')}
      <div class="notes">
        ${b.notes.map(n => `<div class="note${n.partial ? ' pn' : ''}"><b>${n.trigger}</b> ${n.text}</div>`).join('\n        ')}
      </div>
    </main>
    <aside class="aside">
      <div class="card"><h3>What it must show</h3><ul>${b.mustShow.map(x => `<li>${x}</li>`).join('')}</ul></div>
      <div class="card"><h3>Motion</h3><ul>${b.motion.map(x => `<li>${x}</li>`).join('')}</ul></div>
      <div class="card"><h3>Stories</h3>${b.stories.map(storyHtml).join('')}</div>
      <div class="card"><h3>Where it lives</h3><ul>${b.where.map(x => `<li>${x}</li>`).join('')}</ul></div>
      <div class="card"><h3>States</h3><ul>${b.states.map(st => `<li class="state" data-state="${st.id}"><b>${st.label}</b> — Entry: ${st.entry} · Data: ${st.data}</li>`).join('')}</ul></div>
    </aside>
  </div>
</div>
${SWITCH_JS}
</body>
</html>`;
}

// ---------- BOARD S01: GANTT ----------
const S01 = {
  screen: 'S01',
  file: 'S01-gantt-toolbar-and-status.dc.html',
  title: 'Gantt View — Grouped Toolbar, Docked Selection & Status Bar',
  extends: 'Activity Gantt (#tab=gantt, GanttTab.jsx)',
  livesIn: 'app/src/views/GanttTab.jsx, app/src/views/GanttTab.css',
  score: 'Before 4.5/10 -> Target 8.8/10',
  states: [
    {
      id: 'before',
      label: 'Before (Live)',
      heading: 'Before — Live Solvarium Gantt (1440×900)',
      reason: '23 controls in one 28 px row (10 icon-only, 5 mixed heights: 15–26 px); floating selection pill covers bars A2/A3; status bar omits Data Date value and Critical count.',
      firstLoad: '8 stacked chrome bars above the chart, 23 ungrouped toolbar controls, and a floating selection bar overlapping the active bars.',
      findAdvanced: 'Planners must hover 10 unlabelled icon-only buttons (play, triangle, bar-chart, users, +, −, calc) to guess which tool does what.',
      entry: 'Open Solvarium workspace -> click Activities & Gantt tab -> select activity A3',
      data: 'app/src/projects/demos.js -> New project (3 activities) / MeuPredio clean-room demo',
      body: `<img class="before-img" src="../captures/before-gantt-insp-1440.png" alt="Live Solvarium Gantt before polish" />`,
    },
    {
      id: 'opt-a',
      label: 'Option A: Grouped Labelled Zones',
      default: true,
      rec: true,
      heading: 'Option A — Grouped Labelled Zones + Visible Track Zone (Recommended)',
      reason: 'Recommended: Keeps 100% of Gantt tools visible with zero "More" menu in 5 labelled 28 px zones (View, Track [Baseline/Progress/Look-Ahead — Aside S2], Highlight, Zoom, Tools).',
      firstLoad: 'Five calm, clearly labelled zones at uniform 28 px height: View (Activities/Resources/Timeline + WBS), Track (Baseline, Update Progress, Look-Ahead — solving Aside S2), Highlight (Filters + Critical Path), Zoom, and Tools.',
      findAdvanced: 'Baseline (F209), Update Progress (F218), Look-Ahead, Formulas (F108), Risk, Diagrams, and Crews are all visible on the bar — 1 click away, never buried.',
      entry: 'Click Activities & Gantt tab -> inspect 4 labelled toolbar zones and status bar',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-bar new" data-feature="CSP01">
          <span class="newtag">NEW · CSP01 · LABELLED ZONES (28PX)</span>
          <div class="m-zone"><span class="m-zlbl">View</span>
            <div class="m-seg">
              <button type="button" class="m-btn on" data-does="Switch Gantt to Activities view" data-feature="CSP01">Activities</button>
              <button type="button" class="m-btn" data-does="Switch Gantt to Resources view" data-feature="CSP01">Resources</button>
              <button type="button" class="m-btn" data-does="Switch Gantt to Timeline view" data-feature="CSP01">Timeline</button>
            </div>
            <button type="button" class="m-btn" data-does="Open WBS grouping and layout lens" data-feature="CSP01">WBS ▾</button>
          </div>
          <div class="m-zone new" data-feature="CSP15"><span class="m-zlbl">Track</span>
            <span class="newtag">NEW · CSP15 · ASIDE S2</span>
            <button type="button" class="m-btn" data-does="Open Maintain Baselines F209 directly from Gantt" data-feature="CSP15">Baseline</button>
            <button type="button" class="m-btn pri" data-does="Open Weekly Progress Update F218 directly from Gantt" data-feature="CSP15">Update Progress</button>
            <button type="button" class="m-btn" data-does="Open 3-Week Field Look-Ahead directly from Gantt" data-feature="CSP15">Look-Ahead</button>
          </div>
          <div class="m-zone"><span class="m-zlbl">Highlight</span>
            <button type="button" class="m-btn" data-does="Open activity filter popover" data-feature="CSP01">Filters</button>
            <button type="button" class="m-btn crit" data-does="Toggle critical path highlight on Gantt bars" data-feature="CSP01">Critical Path</button>
          </div>
          <div class="m-zone"><span class="m-zlbl">Zoom</span>
            <button type="button" class="m-btn" data-does="Choose Gantt timescale unit" data-feature="CSP01">Week ▾</button>
            <button type="button" class="m-btn" data-does="Zoom out Gantt timescale" data-feature="CSP01">−</button>
            <button type="button" class="m-btn" data-does="Zoom in Gantt timescale" data-feature="CSP01">+</button>
          </div>
          <div class="m-zone"><span class="m-zlbl">Tools</span>
            <button type="button" class="m-btn" data-does="Toggle schedule playback strip" data-feature="CSP01">Play</button>
            <button type="button" class="m-btn" data-does="Toggle risk criticality bar shading" data-feature="CSP01">Risk</button>
            <button type="button" class="m-btn" data-does="Open resource and cost diagrams menu" data-feature="CSP01">Diagrams ▾</button>
            <button type="button" class="m-btn" data-does="Show crew assignment rows under activities" data-feature="CSP01">Crews</button>
            <button type="button" class="m-btn" data-does="Open Formulas window F108" data-feature="CSP01">Formulas</button>
          </div>
        </div>
        <div class="m-ctx new" data-feature="CSP03">
          <span class="newtag">NEW · CSP03 · DOCKED SELECTION BAR</span>
          <b>A104 Foundation Pour selected</b>
          <button type="button" class="m-btn" data-does="Link selected activity to successor" data-feature="CSP03">Link</button>
          <button type="button" class="m-btn" data-does="Unlink selected activity relationships" data-feature="CSP03">Unlink</button>
          <button type="button" class="m-btn" data-does="Assign crew resource to selected activity" data-feature="CSP03">Assign Crew</button>
          <button type="button" class="m-btn" data-does="Adjust duration of selected activity" data-feature="CSP03">Duration</button>
          <button type="button" class="m-btn" data-does="Filter Gantt to selected activities" data-feature="CSP03">Filter to selection</button>
        </div>
        <div class="m-gantt">
          <div class="m-gtbl">
            <div class="m-grow hd"><span>ID</span><span>Activity Name</span><span>Dur</span><span>Total Float</span></div>
            <div class="m-grow"><span>A101</span><span>Site Mobilisation</span><span>5d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow"><span>A102</span><span>Excavation &amp; Shoring</span><span>10d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow sel"><span>A104</span><span><b>Foundation Pour</b></span><span>8d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow"><span>A105</span><span>MEP Underground Rough-in</span><span>6d</span><span>4d</span></div>
            <div class="m-grow"><span>A106</span><span>Structural Steel Erection</span><span>12d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
          </div>
          <div class="m-gchart">
            <div class="m-ddline" title="Data Date"></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:16px;width:58px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:74px;width:110px"></div></div>
            <div class="m-gbar-row" style="background:var(--accent-soft)"><div class="m-gbar crit" style="left:184px;width:90px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar" style="left:196px;width:72px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:274px;width:140px"></div></div>
          </div>
        </div>
        <div class="m-foot part" data-feature="CSP02">
          <span class="parttag">PARTIAL · CSP02 · STATUS METRICS</span>
          <button type="button" class="m-btn" data-does="Toggle split Gantt view" data-feature="CSP02">Split View</button>
          <button type="button" class="m-stat dd" data-does="Open F218 Weekly Progress to update Data Date" data-feature="CSP02">Data Date: 15-Jul-24</button>
          <span class="m-stat">Project Finish: 18-Sep-24 (45 wd)</span>
          <button type="button" class="m-stat crit" data-does="Filter Gantt to critical path activities" data-feature="CSP02">Critical: 4 of 5</button>
          <span style="margin-left:auto;color:var(--muted)">Scale: Week · 0 logic errors</span>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
    {
      id: 'opt-b',
      label: 'Option B: Contextual + Role Defaults',
      heading: 'Option B — Contextual Selection Toolbar + Smart Role Defaults',
      reason: 'Shows only role-matched essentials at rest (P6 / MSP / Spider); selecting an activity surfaces contextual actions in a docked strip with zero bar overlap.',
      firstLoad: 'Ultra-calm 8-control toolbar tailored to the planner role (e.g. P6 defaults: Activities, WBS, Filters, Critical Path, Zoom) leaving maximum vertical height for the Gantt.',
      findAdvanced: 'Selecting any activity docks Link/Assign/Formulas/Trace Logic immediately above the chart; switching the Role Lens pill reveals Spider/PERT tools.',
      entry: 'Click Activities & Gantt tab -> click an activity row to surface the contextual bar',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-bar">
          <div class="m-seg">
            <button type="button" class="m-btn on" data-does="Show Activities Gantt" data-feature="CSP01">Activities</button>
            <button type="button" class="m-btn" data-does="Show Resources Gantt" data-feature="CSP01">Resources</button>
          </div>
          <button type="button" class="m-btn" data-does="Switch WBS layout" data-feature="CSP01">WBS ▾</button>
          <button type="button" class="m-btn" data-does="Open Filters" data-feature="CSP01">Filters</button>
          <button type="button" class="m-btn crit" data-does="Highlight Critical Path" data-feature="CSP01">Critical Path</button>
          <button type="button" class="m-btn" data-does="Change timescale" data-feature="CSP01">Week ▾</button>
          <span style="margin-left:auto" class="m-zone"><span class="m-zlbl">Role Lens</span>
            <button type="button" class="m-btn on" data-does="Apply Primavera P6 toolbar defaults" data-feature="CSP04">P6</button>
            <button type="button" class="m-btn" data-does="Apply Spider Project toolbar defaults" data-feature="CSP04">Spider</button>
            <button type="button" class="m-btn" data-does="Show all Gantt tools on bar" data-feature="CSP04">All Tools</button>
          </span>
        </div>
        <div class="m-ctx">
          <b>Contextual (A104 selected):</b>
          <button type="button" class="m-btn" data-does="Link activity" data-feature="CSP03">Link</button>
          <button type="button" class="m-btn" data-does="Assign resource" data-feature="CSP03">Assign</button>
          <button type="button" class="m-btn" data-does="Trace driving logic" data-feature="CSP03">Trace Logic</button>
          <button type="button" class="m-btn" data-does="Open Formulas F108" data-feature="CSP01">Formulas</button>
          <button type="button" class="m-btn" data-does="Open Diagrams" data-feature="CSP01">Diagrams</button>
        </div>
        <div class="m-gantt">
          <div class="m-gtbl">
            <div class="m-grow hd"><span>ID</span><span>Activity Name</span><span>Dur</span><span>Float</span></div>
            <div class="m-grow"><span>A101</span><span>Site Mobilisation</span><span>5d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow sel"><span>A104</span><span><b>Foundation Pour</b></span><span>8d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow"><span>A105</span><span>MEP Underground Rough-in</span><span>6d</span><span>4d</span></div>
          </div>
          <div class="m-gchart">
            <div class="m-ddline"></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:16px;width:58px"></div></div>
            <div class="m-gbar-row" style="background:var(--accent-soft)"><div class="m-gbar crit" style="left:184px;width:90px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar" style="left:196px;width:72px"></div></div>
          </div>
        </div>
        <div class="m-foot">
          <span class="m-stat dd">Data Date: 15-Jul-24</span>
          <span class="m-stat">Finish: 18-Sep-24</span>
          <span class="m-stat crit">Critical: 4</span>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
    {
      id: 'opt-c',
      label: 'Option C: Search-First + Suggested Next',
      heading: 'Option C — Inline Command Launcher + Suggested Next Actions',
      reason: 'Puts a search-first action input and 2 inline suggested next-step chips right on the Gantt bar so planners discover advanced workflows by intent.',
      firstLoad: 'Core View/Zoom controls plus an inline "Find Gantt tool… (Ctrl+K)" box and live suggested next actions ("Update Progress F218 [New]", "Run F9").',
      findAdvanced: 'Type any planner term ("formula", "risk", "diagram", "baseline") directly into the inline Gantt command bar to launch or toggle immediately.',
      entry: 'Click Activities & Gantt tab -> focus inline Find Gantt tool bar or click Suggested Next chip',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-bar new" data-feature="CSP04">
          <span class="newtag">NEW · CSP04 · INLINE DISCOVERABILITY</span>
          <button type="button" class="m-btn on" data-does="Activities Gantt mode" data-feature="CSP01">Activities ▾</button>
          <button type="button" class="m-btn" data-does="Open Filters" data-feature="CSP01">Filters</button>
          <button type="button" class="m-btn" data-does="Select Zoom timescale" data-feature="CSP01">Week ▾</button>
          <input class="m-in" style="width:210px" value="Find Gantt tool… (Ctrl+K)" readonly aria-label="Find Gantt tool" />
          <span class="m-zlbl">Next:</span>
          <button type="button" class="m-btn pri" data-does="Open Weekly Progress F218" data-feature="CSP04">Update Progress <span class="m-badge">New</span></button>
          <button type="button" class="m-btn crit" data-does="Highlight Critical Path" data-feature="CSP04">Check 4 Critical</button>
        </div>
        <div class="m-gantt">
          <div class="m-gtbl">
            <div class="m-grow hd"><span>ID</span><span>Activity Name</span><span>Dur</span><span>Float</span></div>
            <div class="m-grow"><span>A101</span><span>Site Mobilisation</span><span>5d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow"><span>A102</span><span>Excavation &amp; Shoring</span><span>10d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
            <div class="m-grow"><span>A104</span><span>Foundation Pour</span><span>8d</span><span style="color:var(--bad-ink);font-weight:600">0d</span></div>
          </div>
          <div class="m-gchart">
            <div class="m-ddline"></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:16px;width:58px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:74px;width:110px"></div></div>
            <div class="m-gbar-row"><div class="m-gbar crit" style="left:184px;width:90px"></div></div>
          </div>
        </div>
        <div class="m-foot">
          <span class="m-stat dd">Data Date: 15-Jul-24</span>
          <span class="m-stat">Finish: 18-Sep-24</span>
          <span class="m-stat crit">Critical: 4</span>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
  ],
  notes: [
    { trigger: 'Click any labelled zone control:', text: 'Every Gantt tool stays visible on the bar at 28 px height — zero controls hidden inside a "More" overflow menu.' },
    { trigger: 'Select an activity row:', text: 'Selection actions (Link, Unlink, Assign Crew, Duration) dock cleanly above the Gantt grid instead of floating on top of bars A2/A3.' },
    { partial: true, trigger: 'PARTIAL · CSP02:', text: 'Exists: .gt-foot shows Split View, legend, and finish date. Missing: Data Date value chip (clickable -> F218) and Critical count chip (clickable -> critical filter).' },
  ],
  mustShow: [
    '[CSP01] 4 clearly labelled Gantt toolbar zones (View, Highlight, Zoom, Tools) with uniform 28 px button height.',
    '[CSP02] Gantt status bar showing Data Date + Project Finish + Critical Count with zero truncation.',
    '[CSP03] Docked contextual selection bar that never overlaps activity bars.',
    '[CSP04] Inline discoverability (Role Lens or Command/Suggested Next chips) without hiding features.',
    '[CSP15] Aside S2 fix: visible Baseline (F209), Update Progress (F218), and Look-Ahead buttons directly on the Gantt Track zone.',
  ],
  motion: [
    'Zone hover/focus uses 120 ms border/background transition in --accent; prefers-reduced-motion snaps instantly.',
    'Docked selection bar slides in (120 ms) above the grid without shifting the sticky table header.',
  ],
  stories: [
    { id: 'CSP01', status: 'new', summary: 'Group Gantt toolbar into 4 labelled 28 px zones without hiding tools behind More', location: 'app/src/views/GanttTab.jsx (.gt-toolbar) & app/src/views/GanttTab.css', does: 'Wrap mode/WBS, filter/critical, zoom, and analysis tools in labelled .m-zone groups with uniform 28 px control height.', accept: 'All toolbar controls measure 28 px height (±1 px); 0 controls hidden; 0 horizontal overflow at 1440×900.' },
    { id: 'CSP02', status: 'partial', summary: 'Show Data Date, Project Finish, and Critical Count in Gantt status bar', exists: '.gt-foot renders Split View, legend swatches, and finish date.', missing: 'Interactive Data Date chip (-> F218) and Critical count chip (-> critical filter).', location: 'app/src/views/GanttTab.jsx (.gt-foot) & GanttTab.css', does: 'Compute project dataDate, finish date, and critical count from active schedule and render 3 tabular-num chips.', accept: 'Data Date, Finish, and Critical count visible and untruncated at 1440×900.' },
    { id: 'CSP03', status: 'new', summary: 'Dock activity selection action bar above Gantt grid', location: 'app/src/views/GanttTab.jsx (selection bar)', does: 'Render selection actions in a dedicated 32 px docked strip above the Gantt rows when >=1 activity is selected.', accept: 'getBoundingClientRect() of selection bar has 0 overlap with any [data-gt-table] row or bar.' },
    { id: 'CSP04', status: 'new', summary: 'Add inline discoverability without hiding features', location: 'app/src/views/GanttTab.jsx', does: 'Provide Role Lens / inline Ctrl+K command launcher or suggested next-action pills depending on chosen option.', accept: 'Advanced tools (Formulas F108, Diagrams, Risk) reachable in <= 1 click or 2 keystrokes.' },
    { id: 'CSP15', status: 'new', summary: 'Aside S2: Surface Baseline, Update Progress, and Look-Ahead directly on Gantt Track zone', location: 'app/src/views/GanttTab.jsx (.gt-toolbar Track zone)', does: 'Expose Baseline (F209), Update Progress (F218), and Look-Ahead as labelled 28 px buttons on the Gantt toolbar so P6 weekly-update workflows are 1 click from first load.', accept: 'Word scan on Gantt finds Baseline, Update Progress, and Look-Ahead visible at 1440×900; clicking opens F209/F218.' },
  ],
  where: [
    'app/src/views/GanttTab.jsx (toolbar, selection strip, .gt-foot)',
    'app/src/views/GanttTab.css (zone spacing, 28 px heights, status pills)',
    'Tokens: app/src/design/b1.css (--surface, --panel, --accent, --bad-ink)',
  ],
};

// ---------- BOARD S02: DATA TABLE ----------
const S02 = {
  screen: 'S02',
  file: 'S02-data-table-and-toolbar.dc.html',
  title: 'Activity Table (Data Tab) — Aligned Toolbar, 32 px Rows & Smart Column Presets',
  extends: 'Data Tab (#tab=data, DataTab.jsx)',
  livesIn: 'app/src/views/DataTab.jsx, app/src/views/datatab.css',
  score: 'Before 4.8/10 -> Target 8.8/10',
  states: [
    {
      id: 'before',
      label: 'Before (Live)',
      heading: 'Before — Live Data Tab (1440×900)',
      reason: '137 px lost to stacked toolbars (.dta-bar 40 px + .dta-tools 97 px wrapped across 3 rows, 4 mixed heights 13–28 px); cramped 25 px rows; 15 PERT/Crash columns by default; no hover/selected state.',
      firstLoad: 'Three wrapped toolbar rows above a 25 px-row spreadsheet full of amber "Deterministic" pills; Predecessors and Crew are pushed off-screen.',
      findAdvanced: 'PERT & Crash columns are dumped on screen by default while P6 Progress columns require spotting a tiny 24 px pill.',
      entry: 'Open Solvarium workspace -> click Data Grid tab',
      data: 'app/src/projects/demos.js -> New project (3 activities)',
      body: `<img class="before-img" src="../captures/before-data-1440.png" alt="Live Solvarium Data tab before polish" />`,
    },
    {
      id: 'opt-a',
      label: 'Option A: Single-Row Toolbar + Role Presets',
      default: true,
      rec: true,
      heading: 'Option A — Single-Row Aligned Toolbar + Smart Role Column Presets (Recommended)',
      reason: 'Recommended: Reclaims 65+ px of vertical table space, raises row height to 32 px, and keeps P6 Progress / Standard / PERT & Crash 1 click apart on the bar.',
      firstLoad: 'One clean 36 px toolbar with uniform 28 px controls, a single primary "Apply & re-solve" CTA, and a readable 32 px-row table with clear active-row highlight.',
      findAdvanced: 'PERT 3-point ranges (O/ML/P) and Crash cost columns stay 1 click away via the visible "PERT & Crash" pill right in the Columns segmented control.',
      entry: 'Click Data Grid tab -> switch Columns preset pill or click an activity row',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-bar part" data-feature="CSP05">
          <span class="parttag">PARTIAL · CSP05 · SINGLE-ROW TOOLBAR</span>
          <b>Activities (5)</b>
          <div class="m-seg part" data-feature="CSP07">
            <span class="parttag" style="margin:3px">PARTIAL · CSP07 · PRESETS</span>
            <button type="button" class="m-btn on" data-does="Show P6 Progress columns (Orig/Rem Dur, % Comp, Actuals, TF)" data-feature="CSP07">P6 Progress</button>
            <button type="button" class="m-btn" data-does="Show PERT 3-point and Crash cost columns" data-feature="CSP07">PERT &amp; Crash</button>
            <button type="button" class="m-btn" data-does="Show all activity columns side by side" data-feature="CSP07">All Columns</button>
          </div>
          <button type="button" class="m-btn" data-does="Open WBS structure and layout selector" data-feature="CSP05">WBS 1 ▾</button>
          <button type="button" class="m-btn" data-does="Open activity filter menu" data-feature="CSP05">Filters</button>
          <button type="button" class="m-btn" data-does="Open activity sort menu" data-feature="CSP05">Sort ▾</button>
          <button type="button" class="m-btn" data-does="Toggle table row density between 32 px and 26 px" data-feature="CSP06">Density: 32px</button>
          <span style="margin-left:auto;display:inline-flex;gap:6px">
            <button type="button" class="m-btn" data-does="Add a new activity row" data-feature="CSP05">+ Add Activity</button>
            <button type="button" class="m-btn" data-does="Revert unsaved edits in Data table" data-feature="CSP05">Revert</button>
            <button type="button" class="m-btn pri" data-does="Apply edits and re-solve schedule (F9)" data-feature="CSP05">Apply &amp; re-solve</button>
          </span>
        </div>
        <div class="part" data-feature="CSP06" style="padding:4px 0">
          <div style="padding:0 12px 4px"><span class="parttag">PARTIAL · CSP06 · 32PX ROWS + HOVER/SELECTED STATES</span></div>
          <table class="m-tbl">
            <thead><tr><th>ID</th><th>Activity Name</th><th class="num">Orig Dur</th><th class="num">Rem Dur</th><th class="num">% Comp</th><th>Start</th><th>Finish</th><th class="num">Total Float</th><th>Predecessors</th></tr></thead>
            <tbody>
              <tr><td><b>A101</b></td><td>Site Mobilisation</td><td class="num">5d</td><td class="num">0d</td><td class="num">100%</td><td>15-Jul-24</td><td>19-Jul-24</td><td class="num crit">0d</td><td>—</td></tr>
              <tr><td><b>A102</b></td><td>Excavation &amp; Shoring</td><td class="num">10d</td><td class="num">4d</td><td class="num">60%</td><td>22-Jul-24</td><td>02-Aug-24</td><td class="num crit">0d</td><td>A101 FS+0</td></tr>
              <tr class="sel"><td><b>A104</b></td><td><b>Foundation Pour</b></td><td class="num">8d</td><td class="num">8d</td><td class="num">0%</td><td>05-Aug-24</td><td>14-Aug-24</td><td class="num crit">0d</td><td>A102 FS+0</td></tr>
              <tr><td><b>A105</b></td><td>MEP Underground Rough-in</td><td class="num">6d</td><td class="num">6d</td><td class="num">0%</td><td>07-Aug-24</td><td>14-Aug-24</td><td class="num">4d</td><td>A102 SS+2</td></tr>
              <tr><td><b>A106</b></td><td>Structural Steel Erection</td><td class="num">12d</td><td class="num">12d</td><td class="num">0%</td><td>15-Aug-24</td><td>30-Aug-24</td><td class="num crit">0d</td><td>A104 FS+0</td></tr>
            </tbody>
          </table>
        </div>
        <div class="m-foot new" data-feature="CSP08">
          <span class="newtag">NEW · CSP08 · DATA STATUS BAR</span>
          <button type="button" class="m-stat dd" data-does="Open F218 Weekly Progress to change Data Date" data-feature="CSP08">Data Date: 15-Jul-24</button>
          <span class="m-stat">Project Finish: 18-Sep-24</span>
          <button type="button" class="m-stat crit" data-does="Filter table to critical activities" data-feature="CSP08">Critical: 4 of 5</button>
          <span style="margin-left:auto;color:var(--muted)">Edit cells, then click Apply &amp; re-solve · 0 validation errors</span>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
    {
      id: 'opt-b',
      label: 'Option B: Inline Column Family Chips',
      heading: 'Option B — Toggleable Inline Column Family Chips',
      reason: 'Exposes every column group (Dates, Progress, Float, PERT, Crash, Resources) as a direct on/off chip above the table so planners mix and match columns in 1 click.',
      firstLoad: 'Dates, Progress, and Float chips are active; PERT, Crash, and Resources chips sit right beside them so planners immediately see what else exists.',
      findAdvanced: 'Click the visible "PERT (O/ML/P)" or "Crash Cost" chip to insert those columns live without switching away from Progress columns.',
      entry: 'Click Data Grid tab -> toggle inline column family chips',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-bar">
          <b>Columns:</b>
          <button type="button" class="m-btn on" data-does="Toggle Start/Finish date columns" data-feature="CSP07">Dates ✓</button>
          <button type="button" class="m-btn on" data-does="Toggle Progress columns" data-feature="CSP07">Progress ✓</button>
          <button type="button" class="m-btn on" data-does="Toggle Total Float column" data-feature="CSP07">Float ✓</button>
          <button type="button" class="m-btn" data-does="Toggle PERT O/ML/P range columns" data-feature="CSP07">+ PERT (O/ML/P)</button>
          <button type="button" class="m-btn" data-does="Toggle Crash cost columns" data-feature="CSP07">+ Crash Cost</button>
          <button type="button" class="m-btn" data-does="Toggle Resource requirement columns" data-feature="CSP07">+ Resources</button>
          <span style="margin-left:auto;display:inline-flex;gap:6px">
            <button type="button" class="m-btn" data-does="Add activity" data-feature="CSP05">+ Add Activity</button>
            <button type="button" class="m-btn pri" data-does="Apply edits" data-feature="CSP05">Apply &amp; re-solve</button>
          </span>
        </div>
        <table class="m-tbl">
          <thead><tr><th>ID</th><th>Activity Name</th><th class="num">Orig Dur</th><th class="num">% Comp</th><th>Start</th><th>Finish</th><th class="num">Total Float</th><th>Predecessors</th></tr></thead>
          <tbody>
            <tr><td><b>A101</b></td><td>Site Mobilisation</td><td class="num">5d</td><td class="num">100%</td><td>15-Jul-24</td><td>19-Jul-24</td><td class="num crit">0d</td><td>—</td></tr>
            <tr class="sel"><td><b>A104</b></td><td><b>Foundation Pour</b></td><td class="num">8d</td><td class="num">0%</td><td>05-Aug-24</td><td>14-Aug-24</td><td class="num crit">0d</td><td>A102 FS+0</td></tr>
            <tr><td><b>A105</b></td><td>MEP Underground Rough-in</td><td class="num">6d</td><td class="num">0%</td><td>07-Aug-24</td><td>14-Aug-24</td><td class="num">4d</td><td>A102 SS+2</td></tr>
          </tbody>
        </table>
        <div class="m-foot">
          <span class="m-stat dd">Data Date: 15-Jul-24</span>
          <span class="m-stat">Finish: 18-Sep-24</span>
          <span class="m-stat crit">Critical: 4 of 5</span>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
  ],
  notes: [
    { trigger: 'Click Columns preset pill:', text: 'Switches cleanly between P6 Progress, PERT & Crash, and All Columns — zero features hidden, zero horizontal cramping on first load.' },
    { trigger: 'Hover or click any row:', text: '32 px row height with subtle hover fill and --accent-soft active row highlight makes scanning wide schedules effortless.' },
    { partial: true, trigger: 'PARTIAL · CSP05:', text: 'Exists: .dta-bar and .dta-tools render all controls. Missing: single-row alignment and uniform 28 px heights.' },
    { partial: true, trigger: 'PARTIAL · CSP06:', text: 'Exists: DataTab renders editable table cells. Missing: 32 px default row height, hover/selected row styling, and density toggle.' },
    { partial: true, trigger: 'PARTIAL · CSP07:', text: 'Exists: P6 Progress / PERT & Crash toggle exists. Missing: clean default preset + All Columns option.' },
  ],
  mustShow: [
    '[CSP05] Single aligned toolbar with uniform 28 px controls and clear primary Apply & re-solve button.',
    '[CSP06] Readable 32 px default row height with hover, selected, and empty states.',
    '[CSP07] Smart default column presets keeping PERT & Crash 1 click visible.',
    '[CSP08] Data tab status bar showing Data Date, Project Finish, and Critical Count.',
  ],
  motion: [
    'Row hover and selected background transitions use 100 ms ease; prefers-reduced-motion disables transitions.',
  ],
  stories: [
    { id: 'CSP05', status: 'partial', summary: 'Consolidate Data tab toolbars into a single 36 px aligned bar', exists: '.dta-bar (40 px) + .dta-tools (97 px wrapped across 3 rows).', missing: 'Single-row grouping and uniform 28 px control heights.', location: 'app/src/views/DataTab.jsx & app/src/views/datatab.css', does: 'Merge selector/filter/preset/action controls into compact aligned bars with 28 px control height.', accept: 'Toolbar total height <= 80 px; all controls 28 px (±1 px).' },
    { id: 'CSP06', status: 'partial', summary: 'Raise Data table row height to 32 px with hover/selected/empty states', exists: 'Editable table rows at 25 px height with no row hover or selected highlight.', missing: '32 px default row height, density toggle, hover/selected styles, empty state.', location: 'app/src/views/DataTab.jsx & app/src/views/datatab.css', does: 'Set .dta .ui-table td height to 32 px (26 px compact), style tr:hover and tr.sel, and render EmptyState when 0 rows match.', accept: 'Measured row height === 32 px default; selected row visually highlighted.' },
    { id: 'CSP07', status: 'partial', summary: 'Expose P6 Progress, PERT & Crash, and All Columns as 1-click presets', exists: 'Two-option P6 Progress / PERT & Crash toggle.', missing: 'All Columns option and calmer styling without competing amber Deterministic pills.', location: 'app/src/views/DataTab.jsx', does: 'Add All Columns preset and tone down passive Deterministic pill contrast so critical-path red stands out.', accept: 'All 3 presets switch columns cleanly with 0 console errors.' },
    { id: 'CSP08', status: 'new', summary: 'Add Data Date, Project Finish, and Critical Count to Data tab status bar', location: 'app/src/views/DataTab.jsx (.dta-foot) & datatab.css', does: 'Display interactive Data Date (-> F218), Project Finish, and Critical Count chips in .dta-foot.', accept: 'All 3 metrics match Gantt .gt-foot values identically.' },
  ],
  where: [
    'app/src/views/DataTab.jsx',
    'app/src/views/datatab.css',
  ],
};

// ---------- BOARD S03: ACTIVITY INSPECTOR ----------
const S03 = {
  screen: 'S03',
  file: 'S03-activity-inspector.dc.html',
  title: 'Activity Inspector — 5 Clear Sections + Counted Advanced Disclosure',
  extends: 'Right Inspector Dock & Floating U04 (InspectorBody.jsx, InspectorPanel.jsx)',
  livesIn: 'app/src/workspace/shell/InspectorBody.jsx, InspectorPanel.jsx, shell-right.css',
  score: 'Before 4.5/10 -> Target 9.0/10',
  states: [
    {
      id: 'before',
      label: 'Before (Live)',
      heading: 'Before — Live Right Inspector (10 Stacked Cards + Duplicate Resources)',
      reason: '10 separate cards (General, Dates, Float, Plain English, Resources, Edit resources [duplicate], Status, Links, Codes, UDFs) with mixed 24/26 px inputs.',
      firstLoad: 'Long vertical list of 10 cards where Resources appears twice and Relationships/Progress are buried below card #6.',
      findAdvanced: 'Codes and UDFs sit at the bottom as uncounted collapsed headers identical in weight to core fields.',
      entry: 'Open Gantt -> select activity A3 -> open right Properties Inspector',
      data: 'app/src/projects/demos.js -> New project (activity A3)',
      body: `<div style="max-width:340px;margin:12px auto;border:1px solid var(--line-2)"><img class="before-img" src="../captures/before-inspector-1440.png" alt="Live Inspector before polish" /></div>`,
    },
    {
      id: 'opt-a',
      label: 'Option A: 5 Clear Sections + Counted Advanced',
      default: true,
      rec: true,
      heading: 'Option A — 5 Planner Sections + Counted Advanced Drawer (Recommended)',
      reason: 'Recommended: Organizes every field into Overview / Dates / Relationships / Resources / Progress (merging duplicate Resources) and labels Advanced with live field counts so nothing is invisible.',
      firstLoad: 'Five scannable sections with uniform 28 px inputs: Overview, Dates, Relationships, Resources, and Progress — immediately familiar to P6/MSP/Spider planners.',
      findAdvanced: 'A persistent "Advanced — Codes (2) · UDFs (3) · P6 Extra Dates" disclosure bar at the bottom shows exact counts and expands inline in 1 click.',
      entry: 'Select activity A104 in Gantt or Data -> open right Properties Inspector',
      data: 'app/src/projects/demos.js -> MeuPredio activity A104',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-insp-wrap">
          <div style="padding:14px;background:var(--panel);color:var(--muted);font-size:12px">
            <b>Active Gantt / Data Canvas</b><br/>Selected: <b style="color:var(--text)">A104 · Foundation Pour</b> (Critical, 0d Total Float)
          </div>
          <div class="m-insp part" data-feature="CSP09">
            <div class="m-insp-hd"><span>Activity Inspector · A104</span><span class="parttag">PARTIAL · CSP09 · 5 SECTIONS</span></div>
            <div class="m-sec part" data-feature="CSP12">
              <div class="m-sec-h"><span>1. Overview</span><span class="parttag">PARTIAL · CSP12 · 28PX INPUTS</span></div>
              <div class="m-fld"><label>Name</label><input class="m-in" value="Foundation Pour" readonly /></div>
              <div class="m-fld"><label>Duration</label><input class="m-in" value="8 d" readonly /></div>
              <div class="m-fld"><label>Calendar</label><input class="m-in" value="5-day work week" readonly /></div>
              <div style="font-size:11px;color:var(--bad-ink);background:var(--bad-soft);padding:6px 8px;border-radius:4px;margin-top:4px"><b>Critical path (0d TF):</b> Driven by A102 (FS+0). Any 1-day slip delays project finish.</div>
            </div>
            <div class="m-sec">
              <div class="m-sec-h"><span>2. Dates &amp; Float</span></div>
              <div class="m-kv">
                <div><span>Early Start / Finish</span><b>05-Aug → 14-Aug</b></div>
                <div><span>Late Start / Finish</span><b>05-Aug → 14-Aug</b></div>
                <div><span>Total Float</span><b style="color:var(--bad-ink)">0d (Critical)</b></div>
                <div><span>Free Float</span><b>0d</b></div>
              </div>
            </div>
            <div class="m-sec">
              <div class="m-sec-h"><span>3. Relationships</span><span style="color:var(--muted);font-weight:500">1 Pred · 1 Succ</span></div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                <button type="button" class="m-btn" data-does="Jump to driving predecessor A102" data-feature="CSP09">← A102 Excavation (FS+0)</button>
                <button type="button" class="m-btn" data-does="Jump to successor A106" data-feature="CSP09">A106 Steel (FS+0) →</button>
              </div>
            </div>
            <div class="m-sec part" data-feature="CSP10">
              <div class="m-sec-h"><span>4. Resources (Unified)</span><span class="parttag">PARTIAL · CSP10 · NO DUPLICATE</span></div>
              <div class="m-fld"><label>Concrete Crew</label><input class="m-in" value="2 / 2 units" readonly /></div>
              <button type="button" class="m-btn" data-does="Assign another resource to A104" data-feature="CSP10">+ Assign resource</button>
            </div>
            <div class="m-sec">
              <div class="m-sec-h"><span>5. Progress</span><span style="color:var(--accent-ink)">Not Started · 0%</span></div>
              <div class="m-fld"><label>Actual Start</label><input class="m-in" value="—" readonly /></div>
              <div class="m-fld"><label>Rem. Duration</label><input class="m-in" value="8 d" readonly /></div>
            </div>
            <div class="m-adv new" data-feature="CSP11">
              <span>▸ Advanced: Codes (2) · UDFs (3) · P6 Dates</span>
              <span class="newtag">NEW · CSP11 · COUNTED</span>
            </div>
          </div>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
    {
      id: 'opt-b',
      label: 'Option B: Sticky Jump Pills + Full Scroll',
      heading: 'Option B — Sticky Section Jump Pills (Nothing Collapsed)',
      reason: 'Pins 6 compact jump pills (Overview · Dates · Links · Resources · Progress · Advanced) at the top of the Inspector so every section stays open and 1 click away.',
      firstLoad: 'Continuous scannable sheet with a pinned jump-bar at the top showing all 6 sections including Advanced.',
      findAdvanced: 'Click the pinned "Advanced" pill to scroll straight to Activity Codes, UDFs, and P6 extra dates.',
      entry: 'Select activity A104 -> click any sticky jump pill in the Inspector header',
      data: 'app/src/projects/demos.js -> MeuPredio activity A104',
      body: `
        <img class="chrome-img" src="../captures/chrome-top.png" alt="Real Solvarium top chrome" />
        <div class="m-insp-wrap">
          <div style="padding:14px;background:var(--panel);color:var(--muted);font-size:12px"><b>Active Canvas</b><br/>Selected: A104 · Foundation Pour</div>
          <div class="m-insp">
            <div class="m-insp-hd"><span>A104 · Foundation Pour</span></div>
            <div class="m-bar" style="gap:4px;padding:6px 8px">
              <button type="button" class="m-btn on" data-does="Scroll Inspector to Overview" data-feature="CSP09">Overview</button>
              <button type="button" class="m-btn" data-does="Scroll Inspector to Dates" data-feature="CSP09">Dates</button>
              <button type="button" class="m-btn" data-does="Scroll Inspector to Relationships" data-feature="CSP09">Links</button>
              <button type="button" class="m-btn" data-does="Scroll Inspector to Resources" data-feature="CSP10">Resources</button>
              <button type="button" class="m-btn" data-does="Scroll Inspector to Progress" data-feature="CSP09">Progress</button>
              <button type="button" class="m-btn" data-does="Scroll Inspector to Advanced Codes and UDFs" data-feature="CSP11">Advanced (5)</button>
            </div>
            <div class="m-sec"><div class="m-sec-h"><span>Overview</span></div><div class="m-fld"><label>Name</label><input class="m-in" value="Foundation Pour" readonly /></div><div class="m-fld"><label>Duration</label><input class="m-in" value="8 d" readonly /></div></div>
            <div class="m-sec"><div class="m-sec-h"><span>Dates</span></div><div class="m-kv"><div><span>Start</span><b>05-Aug-24</b></div><div><span>Finish</span><b>14-Aug-24</b></div></div></div>
          </div>
        </div>
        <img class="chrome-foot-img" src="../captures/chrome-status.png" alt="Real Solvarium shell status bar" />
      `,
    },
  ],
  notes: [
    { trigger: 'Click Advanced header:', text: 'Expands Codes, UDFs, and P6 extra dates inline while always displaying live field counts (e.g. Codes (2) · UDFs (3)) so planners know data exists.' },
    { trigger: 'Select 0 or multiple activities:', text: 'Empty state shows a 1-click "Select an activity" guide; multi-select shows count + batch-safe summary.' },
    { partial: true, trigger: 'PARTIAL · CSP09:', text: 'Exists: InspectorBody renders Properties and 11 floating tabs. Missing: clean 5-section hierarchy (Overview / Dates / Relationships / Resources / Progress).' },
    { partial: true, trigger: 'PARTIAL · CSP10:', text: 'Exists: Resources read-only card + separate Edit resources card. Missing: single unified Resources section.' },
    { partial: true, trigger: 'PARTIAL · CSP12:', text: 'Exists: Inputs in Inspector. Missing: consistent 28 px height and focus rings across docked and floating modes.' },
  ],
  mustShow: [
    '[CSP09] Five clear section headers: Overview, Dates, Relationships, Resources, Progress.',
    '[CSP10] Unified Resources section (removes duplicate Edit resources card).',
    '[CSP11] Collapsible Advanced section with live badge counts for Codes, UDFs, and P6 dates.',
    '[CSP12] Uniform 28 px input/select heights and consistent empty/multi-select states.',
  ],
  motion: [
    'Advanced disclosure expands smoothly (120 ms) with rotating chevron; prefers-reduced-motion snaps.',
  ],
  stories: [
    { id: 'CSP09', status: 'partial', summary: 'Structure Inspector into 5 clear sections: Overview, Dates, Relationships, Resources, Progress', exists: '10 separate cards in docked pane and flat wall of fields in floating U04.', missing: 'Consistent 5-section grouping across docked and floating views.', location: 'app/src/workspace/shell/InspectorBody.jsx & shell-right.css', does: 'Group Inspector fields under 5 clear section headers with tabular-num values.', accept: 'All 5 section headers visible in DOM order when an activity is selected.' },
    { id: 'CSP10', status: 'partial', summary: 'Eliminate duplicate Resources / Edit resources cards', exists: 'InspectorDock renders read-only Resources card and InspectorBody LiveCards adds Edit resources.', missing: 'Single unified editable Resources section.', location: 'app/src/workspace/shell/InspectorBody.jsx', does: 'Merge read + edit resource controls into one unified Resources section.', accept: 'Only 1 Resources section rendered per selected activity.' },
    { id: 'CSP11', status: 'new', summary: 'Collapsible Advanced section with live counts for Codes, UDFs, and P6 dates', location: 'app/src/workspace/shell/InspectorBody.jsx & shell-right.css', does: 'Render a single labelled Advanced disclosure showing live counts (Codes, UDFs, P6/RCF details) that expands inline.', accept: 'Header shows accurate counts; clicking expands Codes/UDFs with 0 errors.' },
    { id: 'CSP12', status: 'partial', summary: 'Standardize Inspector input heights to 28 px and polish empty/multi-select states', exists: 'Inputs mix 24 px and 26 px heights.', missing: 'Uniform 28 px input/select height and clear empty/multi-select layout.', location: 'app/src/workspace/shell/shell-right.css & InspectorBody.jsx', does: 'Set .ws-ins-f input/select height to 28 px with 2 px --accent focus-visible ring.', accept: 'All visible Inspector inputs measure 28 px height.' },
  ],
  where: [
    'app/src/workspace/shell/InspectorBody.jsx',
    'app/src/workspace/shell/InspectorPanel.jsx',
    'app/src/workspace/shell/shell-right.css',
  ],
};

// ---------- BOARD S04: STATUS BAR & MOBILE ----------
const S04 = {
  screen: 'S04',
  file: 'S04-unified-status-and-mobile.dc.html',
  title: 'Unified Status Bar & Mobile (390×844) Core Screens',
  extends: 'Gantt .gt-foot, Data .dta-foot, and Mobile Gantt/Data views',
  livesIn: 'app/src/views/GanttTab.jsx, DataTab.jsx, GanttTab.css, datatab.css',
  score: 'Before 5.0/10 -> Target 9.0/10',
  states: [
    {
      id: 'before',
      label: 'Before (Live Mobile 390×844)',
      heading: 'Before — Live Mobile Gantt (390×844)',
      reason: 'Desktop status bars lack consistent Data Date + Critical Count; mobile view needs a scannable 3-metric summary strip with >= 36 px touch targets.',
      firstLoad: 'Desktop .gt-foot truncates mid-sentence and omits Data Date value and Critical Count; .dta-foot is a passive grey sentence.',
      findAdvanced: 'No 1-click jump from Data Date to F218 Weekly Progress or from Critical Count to Critical Path filter inside core screen footers.',
      entry: 'Resize viewport to 390×844 -> open Activities & Gantt tab',
      data: 'app/src/projects/demos.js -> New project (390×844 viewport)',
      body: `<div style="max-width:390px;margin:12px auto;border:1px solid var(--line-2)"><img class="before-img" src="../captures/before-gantt-390.png" alt="Live Mobile Gantt at 390x844 before polish" /></div>`,
    },
    {
      id: 'opt-a',
      label: 'Option A: 3-Metric Strip + Mobile Summary',
      default: true,
      rec: true,
      heading: 'Option A — Persistent 3-Metric Status Strip (Desktop + 390×844 Mobile) (Recommended)',
      reason: 'Recommended: Shows Data Date, Project Finish, and Critical Count identically on Gantt & Data tabs, with click-through actions and 0 overflow on 390×844.',
      firstLoad: 'Consistent 3-metric footer on both Gantt and Data tabs; on 390×844 phone, a clean top summary pill bar shows Data Date, Finish, and Critical count with 36 px tap targets.',
      findAdvanced: 'Tap Data Date -> opens F218 Weekly Progress; tap Critical -> highlights/filters critical activities immediately.',
      entry: 'View Gantt or Data tab at 1440×900 or 390×844 -> click Data Date or Critical chip',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <div style="padding:14px">
          <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px">DESKTOP STATUS BAR (SHARED BY GANTT .gt-foot AND DATA .dta-foot)</div>
          <div class="m-foot new" data-feature="CSP13" style="border:1px solid var(--line-2);border-radius:6px;margin-bottom:16px">
            <span class="newtag">NEW · CSP13 · 3-METRIC STATUS STRIP</span>
            <button type="button" class="m-stat dd" data-does="Open F218 Weekly Progress to move Data Date" data-feature="CSP13">Data Date: 15-Jul-24</button>
            <span class="m-stat">Project Finish: 18-Sep-24 (45 wd)</span>
            <button type="button" class="m-stat crit" data-does="Filter view to critical path activities" data-feature="CSP13">Critical: 4 of 5</button>
            <span style="margin-left:auto;color:var(--muted)">CPM Baseline · 0 warnings</span>
          </div>
          <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px;text-align:center">MOBILE 390×844 CORE VIEW (0 OVERFLOW, >= 36PX TAP TARGETS)</div>
          <div class="mob-shell part" data-feature="CSP14">
            <div class="m-bar" style="justify-content:space-between;background:var(--panel)">
              <b>MeuPredio</b>
              <span class="parttag">PARTIAL · CSP14 · 390PX</span>
            </div>
            <div class="m-foot" style="gap:6px;padding:8px">
              <button type="button" class="m-stat dd" style="min-height:36px" data-does="Open F218 Weekly Progress on mobile" data-feature="CSP14">DD: 15-Jul</button>
              <span class="m-stat" style="min-height:36px">Fin: 18-Sep</span>
              <button type="button" class="m-stat crit" style="min-height:36px" data-does="Filter critical activities on mobile" data-feature="CSP14">Crit: 4</button>
            </div>
            <div style="padding:10px;display:grid;gap:8px;font-size:12px">
              <div style="padding:10px;border:1px solid var(--bad);border-radius:6px;background:var(--bad-soft)"><b>A104 · Foundation Pour</b><div style="color:var(--text-2)">8d · 05-Aug → 14-Aug · <b style="color:var(--bad-ink)">0d TF (Critical)</b></div></div>
              <div style="padding:10px;border:1px solid var(--line-2);border-radius:6px"><b>A105 · MEP Underground Rough-in</b><div style="color:var(--text-2)">6d · 07-Aug → 14-Aug · 4d TF</div></div>
            </div>
          </div>
        </div>
      `,
    },
    {
      id: 'opt-b',
      label: 'Option B: 3 Metrics + Live Health Pill',
      heading: 'Option B — 3-Metric Status Strip + Live Schedule Health Pill (F10)',
      reason: 'Adds a clickable Schedule Health pill (warnings / out-of-sequence count -> F10 Calculation Report) beside Data Date, Finish, and Critical Count.',
      firstLoad: 'Planner sees Data Date, Project Finish, Critical Count, and Schedule Health in one glance.',
      findAdvanced: 'Clicking the Health pill opens F10 Calculation Report with plain-English diagnostic fixes.',
      entry: 'View Gantt or Data tab -> click Schedule Health pill in status bar',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <div style="padding:14px">
          <div class="m-foot" style="border:1px solid var(--line-2);border-radius:6px">
            <button type="button" class="m-stat dd" data-does="Open F218 Weekly Progress" data-feature="CSP13">Data Date: 15-Jul-24</button>
            <span class="m-stat">Project Finish: 18-Sep-24</span>
            <button type="button" class="m-stat crit" data-does="Filter critical path" data-feature="CSP13">Critical: 4 of 5</button>
            <button type="button" class="m-stat" data-does="Open F10 Calculation Report" data-feature="CSP13">Health: 0 OOS · 0 Errors</button>
          </div>
        </div>
      `,
    },
  ],
  notes: [
    { trigger: 'Click Data Date chip:', text: 'Opens F218 Weekly Progress Update directly from either Gantt or Data tab.' },
    { trigger: 'Click Critical count chip:', text: 'Filters the active Gantt or Data table to critical-path activities (0d total float).' },
    { partial: true, trigger: 'PARTIAL · CSP14:', text: 'Exists: 0 horizontal overflow on 390×844 today. Missing: compact 3-metric summary header and >= 36 px touch targets.' },
  ],
  mustShow: [
    '[CSP13] Consistent Data Date + Project Finish + Critical Count strip in both Gantt (.gt-foot) and Data (.dta-foot).',
    '[CSP14] Zero-overflow 390×844 mobile layout with >= 36 px touch targets.',
  ],
  motion: [
    'Status chips use crisp 100 ms hover/focus border highlight; zero layout shift when counts update.',
  ],
  stories: [
    { id: 'CSP13', status: 'new', summary: 'Unified 3-metric status bar (Data Date, Project Finish, Critical Count) on Gantt and Data tabs', location: 'app/src/views/GanttTab.jsx (.gt-foot) & app/src/views/DataTab.jsx (.dta-foot)', does: 'Render shared 3-metric status strip with clickable Data Date (-> F218) and Critical Count (-> critical filter).', accept: 'Both Gantt and Data tabs display identical Data Date, Finish, and Critical counts.' },
    { id: 'CSP14', status: 'partial', summary: 'Responsive 390×844 mobile summary bar with >= 36 px tap targets', exists: 'Mobile views avoid horizontal overflow.', missing: 'Compact 3-metric summary strip and >= 36 px tap target floor on mobile controls.', location: 'app/src/views/GanttTab.css & app/src/views/datatab.css', does: 'Add mobile media rules keeping 0 horizontal overflow and >= 36 px interactive targets.', accept: 'scrollWidth <= innerWidth + 2 at 390×844; all mobile action buttons >= 36 px.' },
  ],
  where: [
    'app/src/views/GanttTab.jsx & GanttTab.css',
    'app/src/views/DataTab.jsx & datatab.css',
  ],
};

// ---------- BOARD S05: REPORT TAB FOLD (ASIDE S5) & RIBBON CLARITY (ASIDE S6) ----------
const S05 = {
  screen: 'S05',
  file: 'S05-report-and-ribbon-clarity.dc.html',
  title: 'Report Tab Above-the-Fold (Aside S5) & Plain-English Ribbon Alignment (Aside S6)',
  extends: 'Report tab (Reports.jsx) & Ribbon tab labels / SolvaHealth header (coordinated with simplify-nav)',
  livesIn: 'app/src/views/Reports.jsx, app/src/workspace/shell/Ribbon.jsx (handoff to simplify-nav)',
  score: 'Aside S5/S6 High-Impact Fixes -> Target 9.0/10',
  states: [
    {
      id: 'before',
      label: 'Before (Aside S5/S6 Evidence)',
      heading: 'Before — Live Report Tab (Recent Exports at y=1161 Below Fold) & Mismatched Ribbon Vocabulary',
      reason: 'Aside S5: Recent exports sits at y=1161 (off-screen) while Print preview/PDF are visible. Aside S6: Plan->Projects, Schedule->Gantt, Analyse->SolvaHealth (undefined), Assist->Agent.',
      firstLoad: 'Planners see Print preview/PDF at the top of Report tab but must scroll past y=1161 to find Recent exports; top ribbon uses undefined brand terms like "SolvaHealth".',
      findAdvanced: 'A P6 planner looking for DCMA 14-point health check does not know "Analyse -> SolvaHealth" is where schedule quality checks live.',
      entry: 'Open Solvarium workspace -> click Report tab -> scroll to y=1161 for Recent exports',
      data: 'AsideReviews/solvarium-usability-2026-12-18/evidence/u3-03-report-tab.jpg',
      body: `<img class="before-img" src="../captures/before-report-1440.jpg" alt="Live Report tab before polish showing Recent exports below the fold" />`,
    },
    {
      id: 'opt-a',
      label: 'Option A: 2-Column Report + Aligned Plain Labels',
      default: true,
      rec: true,
      heading: 'Option A — 2-Column Report (Recent Exports Pinned Right) + Plain-English Aligned Ribbon (Recommended)',
      reason: 'Recommended: Brings Recent Exports to y=180 above the fold beside Export actions (S5) and aligns every ribbon label with its real destination + defines SolvaHealth inline (S6).',
      firstLoad: 'On Report tab, Print Preview / PDF / XER / Excel sit on the left while Recent Exports sits pinned in the right column above the fold. Every ribbon tab says exactly what it opens.',
      findAdvanced: 'DCMA 14-point health check is clearly labelled "Schedule Health (DCMA)" with a 1-line inline definition of SolvaHealth; every export format stays visible with zero "More" hiding.',
      entry: 'Click Report tab -> view Recent Exports rail above the fold; inspect aligned ribbon labels',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <div class="m-bar new" data-feature="CSP17" style="background:var(--panel)">
          <span class="newtag">NEW · CSP17 · ASIDE S6 ALIGNED LABELS</span>
          <button type="button" class="m-btn" data-does="Open Projects & Data table view" data-feature="CSP17">Projects &amp; Data</button>
          <button type="button" class="m-btn" data-does="Open Gantt & Schedule view" data-feature="CSP17">Gantt &amp; Schedule</button>
          <button type="button" class="m-btn" data-does="Open Schedule Health (DCMA 14-pt / SolvaHealth)" data-feature="CSP17">Schedule Health (DCMA)</button>
          <button type="button" class="m-btn on" data-does="Open Reports & Exports view" data-feature="CSP17">Reports &amp; Exports</button>
          <button type="button" class="m-btn" data-does="Open AI Assistant (Skedy)" data-feature="CSP17">AI Assistant</button>
        </div>
        <div style="padding:8px 12px;background:var(--accent-soft);border-bottom:1px solid var(--accent);font-size:12px;color:var(--accent-ink)">
          <b>Inline definition (Aside S6):</b> Schedule Health (SolvaHealth) — automated DCMA 14-point logic, float, missing-predecessor, and baseline variance audit.
        </div>
        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:14px;padding:14px">
          <div style="border:1px solid var(--line);border-radius:6px;padding:12px">
            <div style="font-weight:700;font-size:13px;margin-bottom:8px">Generate &amp; Export Schedule</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
              <button type="button" class="m-btn pri" data-does="Open Print preview for current schedule" data-feature="CSP16">Print Preview</button>
              <button type="button" class="m-btn" data-does="Export executive PDF pack" data-feature="CSP16">Export PDF</button>
              <button type="button" class="m-btn" data-does="Export Primavera P6 XER file" data-feature="CSP16">Export P6 XER</button>
              <button type="button" class="m-btn" data-does="Export Excel workbook" data-feature="CSP16">Export Excel</button>
              <button type="button" class="m-btn" data-does="Export 3-Week Look-Ahead pack" data-feature="CSP16">3W Look-Ahead</button>
            </div>
            <div style="font-size:11.5px;color:var(--muted)">Includes Data Date (15-Jul-24), Project Finish (18-Sep-24), and Critical Path summary (4 of 5).</div>
          </div>
          <div class="new" data-feature="CSP16" style="border:1px solid var(--line);border-radius:6px;padding:12px;background:var(--panel)">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
              <b style="font-size:13px">Recent Exports (y=180, Above Fold)</b>
              <span class="newtag">NEW · CSP16 · ASIDE S5</span>
            </div>
            <div style="display:grid;gap:6px;font-size:12px">
              <div style="display:flex;justify-content:space-between;padding:6px 8px;background:var(--surface);border:1px solid var(--line);border-radius:4px"><span><b>MeuPredio_Weekly_R02.pdf</b><br/><small style="color:var(--muted)">Today 11:40 · 1-Page RAG Pack</small></span><button type="button" class="m-btn" data-does="Re-download recent PDF export" data-feature="CSP16">Download</button></div>
              <div style="display:flex;justify-content:space-between;padding:6px 8px;background:var(--surface);border:1px solid var(--line);border-radius:4px"><span><b>MeuPredio_Baseline.xer</b><br/><small style="color:var(--muted)">Yesterday · P6 XER</small></span><button type="button" class="m-btn" data-does="Re-download recent XER export" data-feature="CSP16">Download</button></div>
            </div>
          </div>
        </div>
      `,
    },
    {
      id: 'opt-b',
      label: 'Option B: Compact Top Export Strip + Subtitle Ribbon',
      heading: 'Option B — Compact Top Export Strip + Legacy Ribbon Names with Plain Subtitles',
      reason: 'Keeps existing Plan/Schedule/Analyse/Assist tab names with plain-English sub-labels underneath, and collapses export cards into a 1-row strip so Recent Exports starts at y=260.',
      firstLoad: 'Planners see familiar legacy tab names paired with explicit destination subtitles (Analyse · Schedule Health) and Recent Exports immediately under a 1-row export bar.',
      findAdvanced: 'Every export format is 1 click on the top strip; hovering or opening Analyse explains SolvaHealth in plain English.',
      entry: 'Click Report tab -> view compact export strip and Recent Exports table above the fold',
      data: 'app/src/projects/demos.js -> MeuPredio clean-room training schedule',
      body: `
        <div class="m-bar" style="background:var(--panel)">
          <button type="button" class="m-btn" data-does="Open Plan (Projects & Data)" data-feature="CSP17">Plan <small style="color:var(--muted)">· Projects</small></button>
          <button type="button" class="m-btn" data-does="Open Schedule (Gantt & Baseline)" data-feature="CSP17">Schedule <small style="color:var(--muted)">· Gantt</small></button>
          <button type="button" class="m-btn" data-does="Open Analyse (Schedule Health / SolvaHealth)" data-feature="CSP17">Analyse <small style="color:var(--muted)">· Health (DCMA)</small></button>
          <button type="button" class="m-btn on" data-does="Open Report (Exports & PDF)" data-feature="CSP17">Report <small style="color:var(--muted)">· Exports</small></button>
          <button type="button" class="m-btn" data-does="Open Assist (AI Chat)" data-feature="CSP17">Assist <small style="color:var(--muted)">· AI Chat</small></button>
        </div>
        <div style="padding:12px">
          <div class="m-bar" style="border:1px solid var(--line);border-radius:6px;margin-bottom:10px">
            <b>Quick Export:</b>
            <button type="button" class="m-btn pri" data-does="Open Print Preview" data-feature="CSP16">Print Preview</button>
            <button type="button" class="m-btn" data-does="Export PDF" data-feature="CSP16">PDF</button>
            <button type="button" class="m-btn" data-does="Export XER" data-feature="CSP16">P6 XER</button>
            <button type="button" class="m-btn" data-does="Export Excel" data-feature="CSP16">Excel</button>
          </div>
          <table class="m-tbl">
            <thead><tr><th>Recent Export</th><th>Format</th><th>Generated</th><th>Action</th></tr></thead>
            <tbody>
              <tr><td><b>MeuPredio_Weekly_R02.pdf</b></td><td>1-Page RAG PDF</td><td>Today 11:40</td><td><button type="button" class="m-btn" data-does="Download recent export" data-feature="CSP16">Download</button></td></tr>
              <tr><td><b>MeuPredio_Baseline.xer</b></td><td>Primavera P6 XER</td><td>Yesterday</td><td><button type="button" class="m-btn" data-does="Download recent XER" data-feature="CSP16">Download</button></td></tr>
            </tbody>
          </table>
        </div>
      `,
    },
  ],
  notes: [
    { trigger: 'Open Report tab at 1440×900:', text: 'Recent Exports is visible immediately above the fold (y=180 in Option A, y=260 in Option B) instead of buried at y=1161 (Aside S5).' },
    { trigger: 'Click Schedule Health (DCMA):', text: 'Ribbon label matches the screen title and defines SolvaHealth in one plain-English sentence on first view (Aside S6).' },
  ],
  mustShow: [
    '[CSP16] Aside S5: Recent Exports visible above the fold (y < 500) beside Print Preview / PDF / XER / Excel at 1440×900.',
    '[CSP17] Aside S6: Ribbon labels match their destination screens and define SolvaHealth in plain English.',
  ],
  motion: [
    'Recent exports list updates in place with 120 ms highlight flash when a new PDF/XER is generated.',
  ],
  stories: [
    { id: 'CSP16', status: 'new', summary: 'Aside S5: Move Recent Exports above the fold on the Report tab', location: 'app/src/views/Reports.jsx', does: 'Use a 2-column desktop layout (Export actions left, pinned Recent Exports rail right) so Recent Exports renders at y <= 260 at 1440×900.', accept: 'getBoundingClientRect().top of Recent Exports < 400 at 1440×900; 0 horizontal overflow.' },
    { id: 'CSP17', status: 'new', summary: 'Aside S6: Align ribbon tab labels with destinations and define SolvaHealth in plain English', location: 'app/src/workspace/shell/Ribbon.jsx (coordinate with simplify-nav) & SolvaHealth view header', does: 'Align Plan/Schedule/Analyse/Assist labels with Projects/Gantt/Schedule Health (DCMA)/AI Assistant and render a 1-line plain-English definition of SolvaHealth.', accept: 'Every top ribbon label matches its opened screen heading; SolvaHealth definition visible on first load.' },
  ],
  where: [
    'app/src/views/Reports.jsx (S5)',
    'app/src/workspace/shell/Ribbon.jsx & SolvaHealth view header (S6 — coordinate with simplify-nav)',
  ],
};

const BOARDS = [S01, S02, S03, S04, S05];
for (const b of BOARDS) {
  fs.writeFileSync(path.join(PROJ, b.file), renderBoard(b));
}

// Cover board Main.dc.html
const mainHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Core Planner Screens Polish — Owner Review Canvas</title>
<style>${CSS}
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; padding: 16px 20px; }
.tile { padding: 14px; border: 1px solid var(--line); border-radius: var(--radius-m); background: var(--panel); }
.tile b { display: block; font-size: 22px; color: var(--navy); }
.tile span { font-size: 12px; color: var(--muted); }
.sum-tbl { width: calc(100% - 40px); margin: 0 20px 20px; border-collapse: collapse; font-size: 13px; }
.sum-tbl th, .sum-tbl td { padding: 10px 12px; border: 1px solid var(--line); text-align: left; }
.sum-tbl th { background: var(--panel); font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--text-2); }
.sum-tbl a { color: var(--accent-ink); font-weight: 600; text-decoration: none; }
.sum-tbl a:hover { text-decoration: underline; }
</style>
</head>
<body>
<div class="board">
  ${navHtml('Main.dc.html')}
  <header class="b-head">
    <h1><span class="b-id">COVER</span> Core Planner Screens Polish — Owner Review Boards (No "More" Hiding)</h1>
    <div class="b-meta">
      <span><b>Date:</b> 2026-12-18</span>
      <span><b>Status:</b> Draft for owner decision (0 app code changes)</span>
      <span><b>Audit:</b> docs/ux/core-screens-audit-2026-12-18.md</span>
    </div>
  </header>
  <div class="tiles">
    <div class="tile"><b>5</b><span>Interactive Boards (S01–S05)</span></div>
    <div class="tile"><b>17</b><span>Feature Tickets (CSP01–CSP17)</span></div>
    <div class="tile"><b>0</b><span>Features hidden behind "More"</span></div>
    <div class="tile"><b>S2 · S5 · S6</b><span>Aside Usability Findings Addressed</span></div>
  </div>
  <div style="padding:0 20px 14px;font-size:13px;color:var(--text-2)">
    <b>Owner Principle:</b> Simplify visual clutter and control inconsistency <em>without</em> hiding scheduling features behind a generic "More" menu. Each board includes a live <b>Before</b> capture plus <b>2–3 labelled options</b> showing what a planner sees at first load and how they find advanced tools.
  </div>
  <table class="sum-tbl">
    <thead><tr><th>Screen</th><th>Board</th><th>Features</th><th>Recommended Option</th><th>One-Line Reason</th></tr></thead>
    <tbody>
      <tr><td><b>S01</b></td><td><a href="S01-gantt-toolbar-and-status.dc.html">Gantt View: Toolbar, Track (S2), Selection &amp; Status</a></td><td>CSP01–CSP04, CSP15</td><td><b>Option A: Grouped Labelled Zones + Track</b></td><td>Keeps every Gantt tool + Baseline/Update Progress/Look-Ahead (Aside S2) visible in 5 scannable 28 px zones with zero "More" menu.</td></tr>
      <tr><td><b>S02</b></td><td><a href="S02-data-table-and-toolbar.dc.html">Activity Table (Data Tab)</a></td><td>CSP05–CSP08</td><td><b>Option A: Single-Row Toolbar + Role Presets</b></td><td>Reclaims 65+ px of vertical table space and raises row height from 25 px to 32 px while keeping PERT &amp; Crash 1 click visible.</td></tr>
      <tr><td><b>S03</b></td><td><a href="S03-activity-inspector.dc.html">Activity Inspector (U04)</a></td><td>CSP09–CSP12</td><td><b>Option A: 5 Named Sections + Counted Advanced</b></td><td>Merges 10 fragmented/duplicate cards into Overview/Dates/Relationships/Resources/Progress plus a counted Advanced disclosure.</td></tr>
      <tr><td><b>S04</b></td><td><a href="S04-unified-status-and-mobile.dc.html">Unified Status Bar &amp; Mobile (390×844)</a></td><td>CSP13–CSP14</td><td><b>Option A: 3-Metric Persistent Status Strip</b></td><td>Shows Data Date, Project Finish, and Critical Count identically on Gantt &amp; Data with 0 overflow on 390×844 mobile.</td></tr>
      <tr><td><b>S05</b></td><td><a href="S05-report-and-ribbon-clarity.dc.html">Report Tab Fold (S5) &amp; Ribbon Clarity (S6)</a></td><td>CSP16–CSP17</td><td><b>Option A: 2-Column Report + Aligned Plain Labels</b></td><td>Brings Recent Exports above the fold (y=180 vs y=1161) and aligns Plan/Schedule/Analyse/Assist labels + defines SolvaHealth inline.</td></tr>
    </tbody>
  </table>
</div>
</body>
</html>`;
fs.writeFileSync(path.join(PROJ, 'Main.dc.html'), mainHtml);

// Root index.html redirect/hub for easy local viewing
const indexHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta http-equiv="refresh" content="0;url=project/Main.dc.html" /><title>Core Screens Polish Boards</title></head>
<body style="font-family:Inter,system-ui,sans-serif;padding:24px"><p>Opening <a href="project/Main.dc.html">Core Planner Screens Polish — Owner Review Canvas</a>…</p></body></html>`;
fs.writeFileSync(path.join(DIR, 'index.html'), indexHtml);

// canvas.json v3 index
const canvasJson = {
  version: 3,
  title: 'Solvarium — Core Planner Screens Polish (2026-12-18)',
  launch: { view: 'canvas' },
  order: ['Main.dc.html', ...BOARDS.map(b => b.file)],
  boards: {
    'Main.dc.html': { x: 0, y: 0, w: 1640, h: 720, title: 'Cover & Option Comparison' },
    'S01-gantt-toolbar-and-status.dc.html': { x: 0, y: 840, w: 1640, h: 1200, title: 'S01 Gantt Toolbar & Status', is_interactive: true },
    'S02-data-table-and-toolbar.dc.html': { x: 1720, y: 840, w: 1640, h: 1200, title: 'S02 Activity Table (Data Tab)', is_interactive: true },
    'S03-activity-inspector.dc.html': { x: 3440, y: 840, w: 1640, h: 1200, title: 'S03 Activity Inspector', is_interactive: true },
    'S04-unified-status-and-mobile.dc.html': { x: 5160, y: 840, w: 1640, h: 1050, title: 'S04 Status Bar & Mobile', is_interactive: true },
    'S05-report-and-ribbon-clarity.dc.html': { x: 0, y: 2160, w: 1640, h: 1120, title: 'S05 Report Fold (S5) & Ribbon Clarity (S6)', is_interactive: true },
  },
};
fs.writeFileSync(path.join(PROJ, 'canvas.json'), JSON.stringify(canvasJson, null, 2));
console.log('Built 4 boards + Main.dc.html + index.html + canvas.json in', PROJ);
