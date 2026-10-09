// Builds coverage.html: every screen, sub-screen, ribbon command, classic menu entry and registry feature of the LIVE app (inventory.json,
// made by inventory.mjs from the source) against what a reviewer can REACH in four-panel-layout-mock.html (reach.json, made by reach.mjs,
// which clicks through the mock in a browser). Run: node inventory.mjs && node reach.mjs && node coverage.mjs (from this folder).
import { readFileSync, writeFileSync } from 'node:fs';
const inv = JSON.parse(readFileSync(new URL('./inventory.json', import.meta.url), 'utf8'));
const reach = JSON.parse(readFileSync(new URL('./reach.json', import.meta.url), 'utf8'));
const has = (s) => reach.text.includes(String(s).toLowerCase());
const hasIn = (tab, s) => (reach.per[tab] || '').includes(String(s).toLowerCase());
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Every screen is reachable (header group, All-screens select, Fuse, toolbar). Five have a drawn page (Schedule fully, the others a heading and
// cards); the rest show the real frame (toolbars, sub-screen pills, Navigator, panels) around a placeholder, their content is the app's.
const DRAWN = { gantt: 'deep', projects: 'stub', risk: 'stub', agent: 'stub', reports: 'stub', assurance: 'stub' };
const state = (tab) => reach.per[tab] ? DRAWN[tab] || 'frame' : 'missing';
const pill = (s) => `<span class="p ${s}">${{ deep: 'drawn', stub: 'cards only', frame: 'frame only', missing: 'missing', yes: 'in mock' }[s]}</span>`;

const screens = inv.screens.map(s => ({ ...s, st: state(s.tab) }));
const subs = screens.flatMap(s => s.subs.map(x => ({ screen: s.label, tab: s.tab, ...x, st: hasIn(s.tab, x.label) ? 'yes' : 'missing' })));
const cmds = inv.ribbon.flatMap(g => g.clusters.flatMap(c => c.items.map(i => ({ group: g.group, cluster: c.label, ...i, st: has(i.label) ? 'yes' : 'missing' }))));
const menuItems = inv.menus.flatMap(m => m.items.map(i => ({ menu: m.label, ...i, st: has(i.label) ? 'yes' : 'missing' })));
const feats = inv.features.map(f => ({ ...f, st: has(f.name) ? 'yes' : 'missing' }));
const fuse = inv.fuse.map(l => ({ label: l, st: has(l) ? 'yes' : 'missing' }));
const cnt = (a, s) => a.filter(x => x.st === s).length;
const sum = (a) => `${a.length - cnt(a, 'missing')} of ${a.length}`;
const table = (cols, rows, fn) => `<table><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>${rows.map(r => `<tr>${fn(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const det = (title, n, body) => `<details><summary><b>${title}</b> <span class="n">${n}</span></summary>${body}</details>`;

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Coverage: live app vs mock v3</title>
<style>body{margin:0;font:14px/1.5 ui-sans-serif,system-ui,sans-serif;background:#f6f1e6;color:#1c2a24}main{max-width:1000px;margin:0 auto;padding:24px}a{color:#0b7f7e}h1{font-size:24px;margin:0 0 6px}h2{font-size:16px;margin:24px 0 6px}
.meta{color:#6b6454;font-size:13px}table{border-collapse:collapse;width:100%;background:#fff;margin:6px 0 14px}th,td{border:1px solid #e0d6c2;padding:4px 8px;text-align:left;font-size:13px;vertical-align:top}th{background:#efe8d6}
.p{display:inline-block;padding:0 8px;border-radius:9px;font-size:12px;font-weight:600}.p.deep,.p.yes{background:#d9f0e6;color:#0b6b4a}.p.stub{background:#fbe9c7;color:#8a5a00}.p.missing{background:#f6d6cf;color:#9b2c16}
details{background:#fff;border:1px solid #e0d6c2;border-radius:8px;margin:8px 0;padding:6px 12px}summary{cursor:pointer}.n{color:#6b6454;font-size:12px;margin-left:8px}.big td{font-size:14px}code{background:#efe8d6;padding:0 4px;border-radius:3px}</style>
<body><main>
<p class="meta"><a href="index.html">Review screens</a> · <a href="prd.html">PRD</a> · <a href="../four-panel-layout-mock.html">Mock v3</a></p>
<h1>Coverage: live app against mock v3</h1>
<p>The live app (the canvas design on :33033) is the reference. This page lists everything it has, read from the source by <code>inventory.mjs</code>, and checks each item against what a reviewer can reach in <code>four-panel-layout-mock.html</code>: <code>reach.mjs</code> opens every header group, screen, sub-screen pill, popup, the Project Window and every pane in a browser and records the visible labels and tooltips (${reach.states} states). "In mock" means the label is reachable. For screens: "drawn" = a real page is drawn, "cards only" = a heading and cards, "frame only" = the real frame (toolbars, pills, Navigator, panels) around a placeholder; the content of those screens is the app's and is not redrawn in v3. Nothing here is a decision to drop a feature.</p>

<h2>Summary</h2>
${table(['Area', 'Live app', 'In the mock', 'Missing'], [
  ['Screens (header groups: Plan, Schedule, Resources, Analyse, Risk, Assist, Report)', screens.length, `${cnt(screens, 'deep')} drawn, ${cnt(screens, 'stub')} cards only, ${cnt(screens, 'frame')} frame only`, cnt(screens, 'missing')],
  ['Sub-screens (Assurance, Forensics, Risk, Time-Cost, Reports, Projects)', subs.length, cnt(subs, 'yes'), cnt(subs, 'missing')],
  ['Ribbon commands (all 7 groups, without Undo / Redo / Save / Dock)', cmds.length, cnt(cmds, 'yes'), cnt(cmds, 'missing')],
  ['Classic menu entries (the 11 menus behind the Menus button)', menuItems.length, cnt(menuItems, 'yes'), cnt(menuItems, 'missing')],
  ['Registry features and workspace screens (F01-F75, U01-U13: the Project Window)', feats.length, cnt(feats, 'yes'), cnt(feats, 'missing')],
  ['Acumen Fuse flow strip buttons', fuse.length, cnt(fuse, 'yes'), cnt(fuse, 'missing')],
], r => r.map(String)).replace('<table>', '<table class="big">')}
<p class="meta">Also placed in the mock (not counted above): the <b>Menus</b> button with the ${inv.counts.menus} classic menus and the Features submenu; ten category pins on the Left rail with flyouts; the Project Window (Ctrl+K) with all ${inv.counts.features} features and search; version and scenario, calculation, Layout, Level, Optimize and View popups in the header; ${inv.counts.inspectorPanes} app panes (Tags and Expectations added next to Properties, Why?, Notes, Agent, Loading); all ${inv.gantt.length} Gantt display options listed in the Display pane. Still only described, not drawn: the Spider columns (13) chooser, per-option controls of the 82 Gantt options, the status bar details.</p>

<h2>Where each thing goes (proposal for review)</h2>
<p>Rule: the app's information architecture stays; the mock only changes how it is laid out. Nothing is deleted, only moved.</p>
${table(['Live app', 'Home in v3'], [
  ['15 screens, 33 sub-screens', 'Group tab (Plan .. Report) opens its screen strip as the first toolbar template, <b>Screens</b>. Sub-screens are pills on the screen, as today.'],
  ['11 classic menus + Features submenu (95)', 'The <b>Menus</b> button stays at the right end of the toolbar row, same menus. The Project Window button and Ctrl+K stay in the header.'],
  ['Group ribbon clusters (Calculate, Gantt, Compare, Run, Output, Layouts ...)', 'Each becomes a toolbar template in Icons mode (draggable, buttons hideable), and a labelled group in Ribbon mode. The ten templates in the mock are an addition, not a replacement.'],
  ['Header: version and scenario menu, start date, status, stamp, model, language, Layout', 'Kept in the header row and the tab-row strip as today. The Quick strip only fills the empty middle.'],
  ['Left rail pins + Navigator', 'Kept: Navigator first, then the category pins with their badges. The mock adds the WBS scope block inside the Navigator.'],
  ['Bottom: 10 tabs', 'Same 10 (3 new, 7 old). Already in the app.'],
  ['Right: 7 panes', 'Same 7. Filters and Display panes are mock-only so far: they would take the Gantt filter bar and the 82 display options.'],
  ['Gantt screen: 82 display options, 13 Spider columns, layouts', 'Display pane (grouped sections) plus the Layout chip. Grouping to be agreed per option.'],
], r => r)}

${det('Screens', sum(screens), table(['Screen', 'Header group', 'Key', 'Sub-screens', 'Mock'], screens, s => [esc(s.label), s.group, s.go ? 'G ' + s.go : '', s.subs.length || '', pill(s.st)]))}
${det('Sub-screens', `${cnt(subs, 'missing')} missing of ${subs.length}`, table(['Screen', 'Sub-screen', 'Mock'], subs, s => [esc(s.screen), esc(s.label), pill(s.st)]))}
${det('Ribbon commands by group', `${cnt(cmds, 'missing')} missing of ${cmds.length}`, table(['Group', 'Cluster', 'Command', 'Mock'], cmds, c => [c.group, esc(c.cluster), esc(c.label) + (c.rows ? ` <span class="n">menu, ${c.rows} rows</span>` : ''), pill(c.st)]))}
${det('Classic menus (behind Menus)', `${cnt(menuItems, 'missing')} missing of ${menuItems.length}`, table(['Menu', 'Entry', 'Mock'], menuItems, m => [esc(m.menu), esc(m.label), pill(m.st)]))}
${det('Acumen Fuse strip', sum(fuse), table(['Button', 'Mock'], fuse, f => [esc(f.label), pill(f.st)]) + '<p class="meta">The mock strip now shows the app\'s ten buttons (it showed five invented names before).</p>')}
${det('Registry features (Project Window)', `${cnt(feats, 'missing')} missing of ${feats.length}`, table(['ID', 'Feature', 'Category', 'Ribbon group', 'Hotkey', 'Mock'], feats, f => [f.id, esc(f.name), f.category, f.group, f.hotkey || '', pill(f.st)]))}
<p class="meta">Generated by <code>coverage.mjs</code> from <code>inventory.json</code>. Re-run both after the app or the mock changes.</p>
</main></html>`;
writeFileSync(new URL('./coverage.html', import.meta.url), html);
console.log(JSON.stringify({ screens: screens.length, screensReached: screens.length - cnt(screens, 'missing'), subs: subs.length, subsInMock: cnt(subs, 'yes'), cmds: cmds.length, cmdsIn: cnt(cmds, 'yes'), menuItems: menuItems.length, menuIn: cnt(menuItems, 'yes'), feats: feats.length, featsIn: cnt(feats, 'yes'), fuse: fuse.length, fuseIn: cnt(fuse, 'yes') }));
