import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withAliases } from '../src/workspace/logic/paletteAliases.ts';
import { searchCommands } from '../src/workspace/logic/commands.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// MSF-01 + SPF-03: Ctrl+K palette finds MS Project & Spider Project vocabulary
const cmds = withAliases([
  { id: 'open:F06', label: 'Float, drag & criticality', kind: 'open' },
  { id: 'open:F11', label: 'Assignments grid', kind: 'open' },
  { id: 'open:F12', label: 'Export', kind: 'open' },
  { id: 'open:F14', label: 'Resource loading', kind: 'open' },
  { id: 'open:F16', label: 'SolvaImport · Import wizard', kind: 'open' },
  { id: 'open:F17', label: 'Resource master table', kind: 'open' },
  { id: 'open:F36', label: 'Comparison', kind: 'open' },
  { id: 'open:F44', label: 'Levelling results', kind: 'open' },
  { id: 'open:F51', label: 'Crews, skills and teams', kind: 'open' },
  { id: 'open:F209', label: 'Baselines Manager', kind: 'open' },
  { id: 'open:F218', label: 'Weekly Progress Update & Look-Ahead', kind: 'open' },
  { id: 'tab:data', label: 'Data table', kind: 'tab' },
]);

const hit = (q, id) => {
  const res = searchCommands(cmds, q).map(r => r.cmd.id);
  assert.ok(res.includes(id), `Ctrl+K "${q}" must match ${id}, got: ${res.join(', ')}`);
};
hit('Task Usage', 'open:F11');
hit('Resource Sheet', 'open:F17');
hit('Tracking Gantt', 'open:F209');
hit('Slack', 'open:F06');
hit('Status Date', 'open:F218');
hit('Export XML', 'open:F12');
hit('sprj', 'open:F16');
hit('spider export', 'open:F12');
hit('multi-resource', 'open:F51');
hit('resource critical path', 'open:F44');

// MSF-02: DataTab defaults to Progress columns for MS Project onboarding role too
const dataTab = read('../src/views/DataTab.tsx');
assert.match(dataTab, /readPlannerOnboarding\(\)\.role === 'msp'/, 'DataTab must default to progress columns for msp role');

// MSF-03: F16 Step 3 has Open in Gantt button after import
const f16 = read('../src/workspace/windows/F16Window.tsx');
assert.match(f16, /data-testid="f16-open-gantt"/, 'F16Window must render f16-open-gantt after import');

// SPF-01: F44 uses hours (cpm.h / finish.h) and real makespan/hour delta for spider-rsc
const f44 = read('../src/workspace/windows/F44Window.tsx');
assert.match(f44, /r\.mode === 'spider-rsc' \? r\.cpm\.h : r\.cpm\.wd/, 'F44 must use r.cpm.h in spider-rsc mode');
assert.match(f44, /app\.leveled\.makespan - app\.baseline\.makespan/, 'F44 must fall back to leveled-baseline makespan delta when spider-rsc workingH is unchanged');
assert.match(f44, /r\.finish\.h - r\.cpm\.h/, 'F44 must compute spider-rsc delta from finish.h - cpm.h');

// SMF-01 + SMF-04: SimpleWorkbench collapses chat on narrow mobile and defaults blank stub to Simple Home
const smw = read('../src/views/simple/SimpleWorkbench.tsx');
assert.match(smw, /window\.innerWidth < 768/, 'SimpleWorkbench must detect narrow viewport (<768px)');
assert.match(smw, /typeof saved\.chatCollapsed === 'boolean' \? saved\.chatCollapsed : isNarrow/, 'SimpleWorkbench must default chatCollapsed=true on narrow screens');
assert.match(smw, /useState(?:<boolean>)?\(\(\) => isBlankStub && !saved\.visitedGantt\)/, 'SimpleWorkbench must default blank stub to Simple Home');

const smwCss = read('../src/views/simple/simple-workbench.css');
assert.match(smwCss, /@media \(max-width: 768px\)/, 'simple-workbench.css must have responsive <=768px rules');
assert.match(smwCss, /\.smw-gantt-tbl \{ width: 100%; min-width: 0;/, 'simple-workbench.css must clear 560px min-width on mobile');

// SMF-02: SimpleGanttTab must not flag >=50% single-activity usage as an overload
const smGantt = read('../src/views/simple/SimpleGanttTab.jsx');
assert.ok(!smGantt.includes('cap[rk] * 0.5'), 'SimpleGanttTab must not mark >=50% resource usage as an overload');

// SMF-03: SimpleTopBar dismisses popovers on Escape and outside mousedown
const smTop = read('../src/views/simple/SimpleTopBar.tsx');
assert.match(smTop, /e\.key === 'Escape'.*setPop\(null\)/, 'SimpleTopBar must close popover on Escape');
assert.match(smTop, /closest\('\.smw-pop, \.smw-top'\)/, 'SimpleTopBar must close popover on outside mousedown');

// SMF-05: ShellChrome StatusBar simplifies output in Simple mode
const shellChrome = read('../src/workspace/ShellChrome.jsx');
assert.match(shellChrome, /data-simple=\{simpleOn \? '1' : '0'\}/, 'ShellChrome StatusBar must expose data-simple');
assert.match(shellChrome, /!simpleOn \? <button[^>]*data-testid="ws-status-playbooks"/, 'ShellChrome must hide playbooks path in Simple mode');

// SPF-02: GanttDiagrams provides Hide empty trend panes toggle
const gtDiag = read('../src/views/GanttDiagrams.jsx');
assert.match(gtDiag, /gantt-diagrams-hide-empty/, 'GanttDiagrams must render gantt-diagrams-hide-empty toggle');
assert.match(gtDiag, /isEmptyTrendPane/, 'GanttDiagrams must filter empty trend panes when toggle is active');

// SPF-04: Ribbon re-syncs horizontal scroll affordance on mode change
const ribbon = read('../src/workspace/shell/Ribbon.jsx');
assert.match(ribbon, /\[gid, splitMenu\?\.id, iconOnly, slim, bars\.length, hdrP\.mode\]/, 'Ribbon scroll sync must re-run when hdrP.mode changes');

console.log('PASS  test-msp-spider-friction (MSF-01..03, SPF-01..04, SMF-01..05)');
