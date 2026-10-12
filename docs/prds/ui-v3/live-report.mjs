// Turns live-features.json (raw crawl of :33033) into the record of the live app and checks it against the mock.
// Writes live-record.json (deduplicated, no client data) and live-features.html. Run: node live-report.mjs   (after the crawl-live skill (.claude/skills/crawl-live) and reach.mjs)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
// A crawl is timing-sensitive (a slow window can be missed), so every live-features*.json next to this file is merged: a surface's items are the union.
const raws = readdirSync(new URL('.', import.meta.url)).filter(f => /^live-features(\..+)?\.json$/.test(f)).map(f => JSON.parse(readFileSync(new URL('./' + f, import.meta.url), 'utf8')));
const raw = raws.reduce((acc, r) => {
  for (const [n, S] of Object.entries(r.surfaces)) {
    const A = acc.surfaces[n] = acc.surfaces[n] || { items: [], skipped: [] }, seenK = new Set(A.items.map(i => i.kind + '|' + (i.testid || i.label) + '|' + i.region));
    for (const i of S.items) if (!seenK.has(i.kind + '|' + (i.testid || i.label) + '|' + i.region)) A.items.push(i);
    for (const s of S.skipped) if (!A.skipped.includes(s)) A.skipped.push(s);
  }
  acc.failedClicks = acc.failedClicks.filter(f => (r.failedClicks || []).includes(f));
  return acc;
}, { ...raws[0], surfaces: {}, failedClicks: raws[0].failedClicks || [] });
const reach = JSON.parse(readFileSync(new URL('./reach.json', import.meta.url), 'utf8'));
const FILEISH = /\.(xer|xlsx?|json|sm|sprj|csv|mpp|xml)\b/i;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// A test id that ends in a row id or a number is a family (gt-row-A1, gt-bar-A2): one control, many rows.
const fam = (t) => t.replace(/-(?:[A-Z]{0,4}\d+|\d+|[0-9a-f]{6,})(?=$|-)/g, '-*');
const keyOf = (r) => r.kind + '|' + (r.testid ? fam(r.testid) : r.label + '|' + r.region);
const names = Object.keys(raw.surfaces);
for (const n of names) for (const r of raw.surfaces[n].items) { if (/^lib-file-/.test(r.region) || FILEISH.test(r.region)) r.region = 'lib-file-*'; if (/^lib-file-/.test(r.testid)) r.testid = 'lib-file-*'; }

// Shell = what almost every surface shows (header, ribbon, rail, status bar). Everything else belongs to the surface that revealed it.
const seen = new Map();
for (const n of names) for (const k of new Set(raw.surfaces[n].items.map(keyOf))) seen.set(k, (seen.get(k) || 0) + 1);
const shellKeys = new Set([...seen].filter(([, c]) => c >= names.length * 0.4).map(([k]) => k));

const groupOf = (n) => n.split(/ [>@] /)[0];
// A popup or a panel opens on top of a page that is already there: that page is not the popup's own content.
const pageKeys = new Set(); for (const n of names) if (/^(screen:|home|group:)/.test(n)) for (const r of raw.surfaces[n].items) pageKeys.add(keyOf(r));
const baseKeys = (g) => /^(chrome|menu|gantt):/.test(g) ? pageKeys : new Set();
const controls = new Map();
const shell = new Map();
const groups = {};
for (const n of names) {
  const g0 = groupOf(n), g = /^gantt:/.test(g0) ? 'screen:gantt' : g0, via = /^gantt:/.test(g0) ? n.replace(/^gantt:/, 'panels and views: ') : n.slice(g0.length).replace(/^ [>@] /, '');
  const G = groups[g] = groups[g] || { states: [], skipped: [], keys: new Set() };
  if (via) G.states.push(via);
  for (const s of raw.surfaces[n].skipped) if (!G.skipped.includes(s)) G.skipped.push(s);
  const base = baseKeys(g);
  for (const r of raw.surfaces[n].items) {
    const k = keyOf(r), rec = { kind: r.kind, label: r.label, testid: r.testid ? fam(r.testid) : '', tip: r.tip || '', options: r.options };
    if (shellKeys.has(k)) { if (!shell.has(k)) shell.set(k, rec); continue; }
    if (base.has(k)) continue;
    const ck = g + '||' + k;
    if (!controls.has(ck)) controls.set(ck, { ...rec, group: g, via, region: r.region ? fam(r.region) : '' });
    G.keys.add(ck);
  }
}

// The mock side: which screen of the mock answers which live surface. Everything reachable in the mock is in reach.text / reach.per.
const MOCKTAB = (g) => { if (g === 'home') return 'projects'; const m = g.match(/^screen:([a-z]+)/); if (!m) return null; return m[1] === 'home' ? 'projects' : m[1]; };
const inMock = (c) => { const L = (c.label || c.testid).toLowerCase().trim(); if (L.length < 2) return null; const hay = MOCKTAB(c.group) ? (reach.per[MOCKTAB(c.group)] || '') : reach.text; return hay.includes(L); };
for (const c of controls.values()) c.mock = inMock(c);
for (const c of shell.values()) c.mock = (c.label || c.testid).length > 1 ? reach.text.includes((c.label || c.testid).toLowerCase()) : null;

const bucket = (c) => c.kind === 'region' ? 'region' : /^(button|tab|link)$/.test(c.kind) ? 'button' : /^(input|select|textarea)/.test(c.kind) ? 'field' : c.kind === 'column' ? 'column' : c.kind === 'heading' ? 'heading' : 'other';
const rows = Object.entries(groups).map(([g, G]) => {
  const list = [...G.keys].map(k => controls.get(k)), real = list.filter(c => c.kind !== 'region' && c.kind !== 'field-label');
  const tally = (f) => real.filter(f).length;
  return { g, states: G.states.length, n: real.length, button: tally(c => bucket(c) === 'button'), field: tally(c => bucket(c) === 'field'), column: tally(c => c.kind === 'column'), heading: tally(c => c.kind === 'heading'), inMock: tally(c => c.mock === true), missing: tally(c => c.mock === false), skipped: G.skipped.length, list };
});
const dist = new Map(); for (const c of controls.values()) if (c.kind !== 'region' && c.kind !== 'field-label') dist.set(c.kind + '|' + (c.testid || c.label), c.mock);
const total = { n: dist.size, inMock: [...dist.values()].filter(m => m === true).length, missing: [...dist.values()].filter(m => m === false).length };
const shellReal = [...shell.values()].filter(c => c.kind !== 'region' && c.kind !== 'field-label');
const shellIn = shellReal.filter(c => c.mock === true).length;

writeFileSync(new URL('./live-record.json', import.meta.url), JSON.stringify({
  url: raw.url, at: raw.at, failedClicks: raw.failedClicks, shell: [...shell.values()],
  surfaces: Object.fromEntries(rows.map(r => [r.g, { states: groups[r.g].states, skippedClicks: groups[r.g].skipped, controls: r.list }])),
}));

const pill = (m) => m === true ? '<span class="p yes">in mock</span>' : m === false ? '<span class="p missing">missing</span>' : '<span class="p n">n/a</span>';
const tableOf = (list) => `<table><tr><th>Kind</th><th>Label</th><th>Test id</th><th>Revealed by</th><th>Mock</th></tr>${list.map(c => `<tr><td>${esc(c.kind)}</td><td>${esc(c.label)}${c.options ? ` <span class="n">options: ${esc(c.options.slice(0, 12).join(', '))}${c.options.length > 12 ? ', ...' : ''}</span>` : ''}</td><td><code>${esc(c.testid)}</code></td><td>${esc(c.via)}</td><td>${pill(c.mock)}</td></tr>`).join('')}</table>`;
const shellMissing = shellReal.filter(c => c.mock === false).length;
const FRAME = [
  { what: 'Header groups switch the screen and that group\'s toolbar', have: true },
  { what: 'Quick strip next to the project name', have: true },
  { what: 'Today, Planner, Reviewer and Presenting next to Quick, with a drill-down of what each opens', have: true },
  { what: 'Left rail and Navigator: category icons, activity-details toggle, Structure and Level in the scope block, progress, critical and overload cues on each phase', have: true },
  { what: 'Navigator and the bottom activity details sit flush, without a floating card margin', have: true },
  { what: 'Right pane rail stays on the edge when the dock is closed, and marks the open pane', have: true },
  { what: 'Properties and Agent stay open together on a window under about 1470 px', have: true },
  { what: 'Dragging a toolbar off the row docks it on the left, right, or bottom edge', have: true },
];
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Record of the live app (${esc(raw.url)})</title>
<style>body{margin:0;font:14px/1.5 ui-sans-serif,system-ui,sans-serif;background:#f6f1e6;color:#1c2a24}main{max-width:1100px;margin:0 auto;padding:24px}a{color:#0b7f7e}h1{font-size:24px;margin:0 0 6px}h2{font-size:16px;margin:24px 0 6px}
.meta{color:#6b6454;font-size:13px}table{border-collapse:collapse;width:100%;background:#fff;margin:6px 0 14px}th,td{border:1px solid #e0d6c2;padding:3px 8px;text-align:left;font-size:12.5px;vertical-align:top}th{background:#efe8d6}
.p{display:inline-block;padding:0 8px;border-radius:9px;font-size:12px;font-weight:600}.p.yes{background:#d9f0e6;color:#0b6b4a}.p.missing{background:#f6d6cf;color:#9b2c16}.p.n{background:#eee;color:#666}
details{background:#fff;border:1px solid #e0d6c2;border-radius:8px;margin:8px 0;padding:6px 12px}summary{cursor:pointer}.n{color:#6b6454;font-size:12px;margin-left:6px}code{background:#efe8d6;padding:0 4px;border-radius:3px;font-size:11.5px}.big td{font-size:13.5px}</style>
<body><main><p class="meta"><a href="index.html">Review screens</a> · <a href="coverage.html">Registry coverage</a> · <a href="prd.html">PRD</a> · <a href="../four-panel-layout-mock.html">Mock v3</a></p>
<h1>Record of the live app</h1>
<p>This is the reference. <code>crawl-live.mjs</code> opened ${esc(raw.url)} in a browser, visited every header group, screen, sub-screen, tab, popup, menu, rail flyout, panel and the Gantt settings, and wrote down every control it saw: ${names.length} states, ${total.n + shellReal.length} distinct controls. Crawled ${esc(raw.at)}. The crawl never clicks a control whose label sounds like it changes data (save, delete, apply, run, level, optimize ...); those are listed per screen as "not clicked". File names from the project folders are never recorded.</p>
<p>"In mock" means the label can be reached in <code>four-panel-layout-mock.html</code> on the matching screen (<code>reach.mjs</code>). The mock redraws only the frame of most screens, so most screen content shows as missing: that is the real gap, not a counting error.</p>
<h2>Frame checklist</h2>
<p>This is the check against the mock frame, separate from the control crawl below. Update the list in <code>live-report.mjs</code> (<code>FRAME</code>) when a row changes.</p>
<table class="big"><tr><th>Mock piece</th><th>App</th></tr>
${FRAME.map(r => `<tr><td>${esc(r.what)}</td><td><span class="p ${r.have ? 'yes' : 'missing'}">${r.have ? 'in the app' : 'not yet'}</span></td></tr>`).join('')}
</table>
<h2>Summary</h2>
<table class="big"><tr><th>Surface</th><th>States</th><th>Controls</th><th>Buttons</th><th>Fields</th><th>Columns</th><th>Headings</th><th>In mock</th><th>Missing</th><th>Not clicked</th></tr>
<tr><td><b>Shell</b> (header, ribbon, rail, status bar: on every surface)</td><td></td><td>${shellReal.length}</td><td>${shellReal.filter(c => bucket(c) === 'button').length}</td><td>${shellReal.filter(c => bucket(c) === 'field').length}</td><td>${shellReal.filter(c => c.kind === 'column').length}</td><td>${shellReal.filter(c => c.kind === 'heading').length}</td><td>${shellIn}</td><td>${shellMissing}</td><td></td></tr>
${rows.map(r => `<tr><td>${esc(r.g)}</td><td>${r.states}</td><td>${r.n}</td><td>${r.button}</td><td>${r.field}</td><td>${r.column}</td><td>${r.heading}</td><td>${r.inMock}</td><td>${r.missing}</td><td>${r.skipped || ''}</td></tr>`).join('')}
<tr><th>All surfaces</th><th></th><th>${total.n + shellReal.length}</th><th></th><th></th><th></th><th></th><th>${total.inMock + shellIn}</th><th>${total.missing + shellMissing}</th><th></th></tr></table>
${raw.failedClicks && raw.failedClicks.length ? `<p class="meta">Could not be clicked in the crawl: ${esc(raw.failedClicks.join(', '))}.</p>` : ''}
<h2>The record</h2>
<details><summary><b>Shell</b> <span class="n">${shellReal.length} controls, on every surface</span></summary>${tableOf(shellReal.map(c => ({ ...c, via: '' })))}</details>
${rows.map(r => `<details><summary><b>${esc(r.g)}</b> <span class="n">${r.n} controls · ${r.inMock} in mock · ${r.missing} missing${groups[r.g].states.length ? ' · states: ' + esc(groups[r.g].states.slice(0, 14).join(', ')) + (groups[r.g].states.length > 14 ? ', ...' : '') : ''}${r.skipped ? ' · not clicked: ' + esc(groups[r.g].skipped.slice(0, 8).join(', ')) : ''}</span></summary>${tableOf(r.list.filter(c => c.kind !== 'region' && c.kind !== 'field-label'))}</details>`).join('\n')}
<p class="meta">Generated by <code>live-report.mjs</code>. Rerun <code>node ../../../.claude/skills/crawl-live/crawl-live.mjs --out .; node reach.mjs; node live-report.mjs</code> after the app or the mock changes.</p></main></html>`;
if (FILEISH.test(JSON.stringify(rows.map(r => r.list.map(c => [c.label, c.testid, c.region, c.tip, c.via]))))) throw new Error('a file name leaked into the record');
writeFileSync(new URL('./live-features.html', import.meta.url), html);
console.log(JSON.stringify({ surfaces: rows.length, controlsDistinct: total.n + shellReal.length, inMock: total.inMock + shellIn, missing: total.missing + shellMissing }));
for (const r of [...rows].sort((a, b) => b.n - a.n).slice(0, 14)) console.log(String(r.n).padStart(4), String(r.inMock).padStart(4), r.g);
