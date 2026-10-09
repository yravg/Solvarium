import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const pages = [
  ['planner', 'Planner', 'top', 'The working layout. Ribbon folded, Navigator open, activity details below, Properties and Agent side by side. A new planner sees labels; the Gantt still gets the middle.', 'test-ws-w2-ui, test-shell-ui, test-pl9-panes-ui', 'planner'],
  ['icons', 'Icon toolbars', 'top', 'Same commands as the ribbon, drawn as Primavera-style groups. Drag the dots to move a group. The chevron adds or removes buttons. For someone who already knows the commands.', 'test-shell-ui', 'icons'],
  ['today', 'As it is today', 'all', 'Ribbon open, three rows above the Gantt, Inspector and Agent both open. This is the layout to leave. The meter shows how little of the window the schedule gets.', 'test-ws-w2-ui', 'today'],
  ['reviewer', 'Reviewer panes', 'right', 'Properties, Why? and Notes open together, like Power BI. Extra panes fold to a strip instead of squeezing the Gantt. Close a pane from its own header.', 'test-pl5-inspect-ui, test-pl4-gantt-ui', 'reviewer'],
  ['presenting', 'Presenting', 'main', 'Only the schedule. Left, bottom and right are closed. Esc in the real app restores the last layout.', 'test-shell-ui', 'presenting'],
  ['projects', 'Projects', 'main', 'The home shelf stays a shelf: open a version, do not rebuild the shell. Panel sizes belong to the version you open.', 'test-projects-ui, test-spider-library-ui', 'projects'],
  ['schedule', 'Schedule', 'main', 'The Gantt is the only calculation on screen. Links, row height and float units live in the Display pane, not in a second header row.', 'test-pl3-gantt-ui, test-pl4-gantt-ui, test-spider-ui', 'schedule'],
  ['resources', 'Resources', 'main', 'Peak against the limit, same overload number as the header. Levelling stays a command on the toolbar, not a new window.', 'test-ws-c07-ui', 'resources'],
  ['analyse', 'Analyse', 'main', 'One health score, then the checks. A failing check selects the activity in the Gantt. It does not start a second schedule.', 'test-analysis-ui', 'analyse'],
  ['risk', 'Risk', 'main', 'P50 and P80 sit next to the finish already shown in the header. Inputs stay on this screen.', 'test-pl3-risk-ui', 'risk'],
  ['agent', 'Agent', 'right', 'One thread. The pane on the Gantt and this screen read the same conversation. A change is a proposal with before and after, then Accept.', 'test-pl2-agent-ui, test-agent-apply-ui, test-models-ui', 'agent'],
  ['reports', 'Reports', 'main', 'A report is a document of the schedule on screen, stamped with the calculation. It does not invent its own dates.', 'test-pl2-reports-ui', 'reports'],
];

const svg = (hot) => {
  const c = (id) => (hot === id || hot === 'all' ? '#0b7f7e' : '#E4DCC8');
  const ink = (id) => (hot === id || hot === 'all' ? '#f4efe4' : '#5c5648');
  return `<svg viewBox="0 0 320 180" width="320" height="180" role="img" aria-label="Layout">
    <rect width="320" height="180" rx="8" fill="#f6f1e6"/>
    <rect x="8" y="8" width="304" height="28" rx="4" fill="${c('top')}"/>
    <text x="16" y="26" font-size="11" font-family="ui-sans-serif,sans-serif" fill="${ink('top')}">Toolbar</text>
    <rect x="8" y="42" width="52" height="128" rx="4" fill="${c('left')}"/>
    <text x="14" y="108" font-size="11" font-family="ui-sans-serif,sans-serif" fill="${ink('left')}" transform="rotate(-90 34 106)">Nav</text>
    <rect x="66" y="42" width="168" height="86" rx="4" fill="${c('main')}"/>
    <text x="74" y="88" font-size="11" font-family="ui-sans-serif,sans-serif" fill="${ink('main')}">Schedule</text>
    <rect x="66" y="134" width="168" height="36" rx="4" fill="${c('bottom')}"/>
    <text x="74" y="156" font-size="11" font-family="ui-sans-serif,sans-serif" fill="${ink('bottom')}">Activity</text>
    <rect x="240" y="42" width="72" height="128" rx="4" fill="${c('right')}"/>
    <text x="250" y="108" font-size="11" font-family="ui-sans-serif,sans-serif" fill="${ink('right')}">Panes</text>
  </svg>`;
};

const css = `body{margin:0;font:15px/1.45 ui-sans-serif,system-ui,sans-serif;background:#f6f1e6;color:#1c2a24}
a{color:#0b7f7e}header,main{max-width:880px;margin:0 auto;padding:20px}
.card{display:block;background:#fff;border:1px solid #e0d6c2;border-radius:12px;padding:14px;margin:14px 0;text-decoration:none;color:inherit}
.card:hover{border-color:#0b7f7e}.meta{color:#6b6454;font-size:13px}h1{font-size:22px;margin:0 0 6px}h2{font-size:18px;margin:0 0 6px}`;

const head = (title) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><style>${css}</style><body>`;

let index = head('Solvarium UI v3 review') + `<header><p class="meta"><a href="prd.html">PRD</a> · <a href="../four-panel-layout-mock.html">Open the mock</a> · <a href="live-features.html">Record of the live app (every control)</a> � <a href="coverage.html">Registry coverage</a></p>
<h1>UI v3, for review</h1>
<p>Each picture is the screen. Click it to open that screen in the mock. The mock is <code>four-panel-layout-mock.html</code>, version 3. Refero’s trending board asked for a login, so the notes use the public shell pattern (quiet header, view controls in a toolbar, inspector and bottom as their own regions) together with Primavera’s toolbars and Power BI’s panes.</p></header><main>`;
for (const [id, title, hot, why, suites] of pages) {
  index += `<a class="card" href="${id}.html"><h2>${title}</h2>${svg(hot)}<p>${why}</p><p class="meta">${suites}</p></a>`;
}
index += `</main>`;
writeFileSync(join(dir, 'index.html'), index);

for (const [id, title, hot, why, suites, hash] of pages) {
  const href = `../four-panel-layout-mock.html#${hash}`;
  const page = head(title + ' · UI v3') + `<header><p class="meta"><a href="index.html">All screens</a> · <a href="prd.html">PRD</a></p>
<h1>${title}</h1><p>${why}</p></header><main>
<a class="card" href="${href}"><h2>Open this screen</h2>${svg(hot)}<p class="meta">Goes to the v3 mock, #${hash}</p></a>
<p class="meta">Covered by ${suites}.</p>
</main>`;
  writeFileSync(join(dir, id + '.html'), page);
}
console.log('pages', pages.length);
