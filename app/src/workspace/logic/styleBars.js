// Style toolbars: the toolbar sets of the programs the owner works with, each button wired to the SchedMate screen / command that does the same job.
// Four families, named on the ribbon: "P6 style" (Primavera P6 toolbars), "SP style" (Spider Project), "Fuse style" (Deltek Acumen Fuse), "AIRL style" (our own).
// Pure data; Ribbon.jsx draws it like every other toolbar (item = ribbon.js item). Button and program names are product names, not translated.
import { canOpen } from '../registry.js';
import { lockOf } from './editions.js';

export const STYLES = [
  { id: 'p6', label: 'P6 style', tip: 'Toolbars as Oracle Primavera P6' },
  { id: 'sp', label: 'SP style', tip: 'Toolbars as Spider Project' },
  { id: 'fuse', label: 'Fuse style', tip: 'Toolbars as Deltek Acumen Fuse' },
  { id: 'airl', label: 'AIRL style', tip: 'SchedMate AIRL toolbars' },
];
// Existing toolbars that are the P6 ones (Edit, Calculate = Schedule / Level, Layout, Display, File); every other existing toolbar is AIRL style.
const P6_EXISTING = new Set(['edit', 'schedule.calc', 'schedule.layout', 'schedule.display', 'plan.file']);
export const styleOf = (b) => (b.style || (P6_EXISTING.has(b.id) ? 'p6' : 'airl'));

// spec: 'f:ID' feature window | 'cmd:id' registry command | 'tab:k' | 'sub:tab:sub' | 'calc:c' | 'gv:view' | 'gp:tab' | 'panel:sec' | 'act:name' | 'acr:view' (Risk > Acumen Risk on that view; 'acr:run' runs it)
// bar:  [style, id, home group, caption, [[label, glyph, spec, full name?], ...]]  (full name = the tooltip when the label is shortened)
const BARS = [
  ['p6', 'project', 'plan', 'Project', [['Projects', 'folder', 'tab:projects'], ['Resources', 'users', 'f:F17'], ['Reports', 'doc', 'tab:reports'], ['Tracking', 'bars', 'f:F54'], ['Structure', 'tree', 'f:F21'], ['Portfolios', 'layers', 'f:F75'], ['Roles', 'tag', 'f:F51'], ['OBS', 'org', 'f:F74']]],
  ['p6', 'standard', 'plan', 'Standard', [['New', 'plus', 'act:new-project'], ['Open', 'folder', 'cmd:open-storage'], ['Close All', 'x', 'act:close-all'], ['Commit', 'save', 'act:save']]],
  ['p6', 'print', 'plan', 'Print', [['Print', 'print', 'cmd:print-preview'], ['Preview', 'eye', 'f:F47'], ['Page setup', 'display', 'f:F47'], ['Print setup', 'sliders', 'f:F47']]],
  ['p6', 'publish', 'plan', 'Publish', [['Web site', 'share', 'f:F65'], ['Activity layouts', 'views', 'gp:layouts'], ['Tracking layouts', 'bars', 'f:F62']]],
  ['p6', 'action', 'schedule', 'Action', [['Schedule', 'cpm', 'calc:cpm'], ['Level', 'level', 'calc:level'], ['Update progress', 'check', 'f:F34'], ['Global change', 'sliders', 'f:F26'], ['Store period', 'history', 'f:F34'], ['Thresholds', 'alert', 'f:F52'], ['Assignment costs', 'dollar', 'calc:costs'], ['Issue navigator', 'bell', 'f:F76']]],
  ['p6', 'move', 'schedule', 'Move', [['Move up', 'chevu', 'cmd:row-up'], ['Move down', 'chevd', 'cmd:row-down'], ['Move left', 'arrowl', 'cmd:wbs-level'], ['Move right', 'arrowr', 'cmd:wbs-next-level']]],
  ['p6', 'find', 'schedule', 'Find', [['Find', 'search', 'cmd:find'], ['Find next', 'chevr', 'cmd:find-next'], ['Go to', 'pin', 'cmd:goto']]],
  ['p6', 'toplayout', 'schedule', 'Top Layout', [['Table', 'doc', 'tab:data'], ['Gantt Chart', 'gantt', 'gv:act'], ['Network', 'route', 'f:F55'], ['Relationships', 'link', 'sub:assurance:cleanse'], ['Chart view', 'tree', 'f:F55'], ['Usage', 'bars', 'f:F14'], ['Hide left', 'panes', 'panel:nav'], ['Resource usage', 'users', 'gv:res']]],
  ['p6', 'bottom', 'schedule', 'Bottom Layout', [['Details', 'info', 'panel:insp'], ['Activity usage', 'bars', 'f:F14'], ['Resource usage', 'users', 'gv:res'], ['Trace logic', 'route', 'f:F53'], ['No bottom', 'panes', 'panel:bottom']]],
  ['p6', 'assign', 'resources', 'Assign', [['Resources', 'users', 'f:F11'], ['By role', 'users', 'f:F51'], ['Roles', 'tag', 'f:F51'], ['Codes', 'tag', 'f:F49'], ['Predecessors', 'predin', 'f:F15'], ['Successors', 'succout', 'f:F15']]],
  ['p6', 'dictionaries', 'resources', 'Dictionaries', [['Resource codes', 'tag', 'f:F49'], ['User fields', 'sliders', 'f:F49'], ['Calendars', 'cal', 'f:F03'], ['Resource shifts', 'clock', 'f:F57'], ['Cost accounts', 'dollar', 'f:F58'], ['Funding', 'dollar', 'f:F64'], ['Resource curves', 'trend', 'f:F57']]],
  ['p6', 'activitycp', 'analyse', 'Activity Critical Path', [['Critical path', 'flag', 'cmd:critical-path'], ['Float', 'clock', 'tab:dash'], ['Drag', 'trend', 'tab:drag'], ['Why?', 'search', 'f:F53']]],
  ['p6', 'check', 'analyse', 'Check Schedule', [['Options', 'sliders', 'f:F19'], ['Logic', 'route', 'sub:assurance:cleanse'], ['Quality', 'check', 'sub:assurance:quality'], ['DCMA', 'shield', 'f:F85'], ['Parity', 'eye', 'sub:assurance:parity'], ['Scorecard', 'bars', 'sub:assurance:scorecard'], ['Metrics', 'calc', 'sub:assurance:metrics']]],
  ['p6', 'reports', 'report', 'Reports', [['Run reports', 'doc', 'tab:reports'], ['Batch reports', 'layers', 'f:F99'], ['Modify', 'note', 'f:F47'], ['Import', 'dl', 'f:F16'], ['Export', 'share', 'f:F12'], ['Wizard', 'spark', 'f:F47'], ['Checker', 'check', 'f:F85']]],
  ['p6', 'tools', 'assist', 'Tools', [['Expand all', 'chevd', 'cmd:wbs-expand-all'], ['Collapse all', 'chevu', 'cmd:wbs-collapse-all'], ['Help', 'help', 'act:help'], ["What's new", 'bell', 'cmd:whats-new'], ['Hotkeys', 'key', 'cmd:hotkeys']]],
  ['p6', 'admin', 'assist', 'Administrator', [['Preferences', 'sliders', 'f:F40'], ['Categories', 'tag', 'f:F49'], ['Currencies', 'dollar', 'f:F64'], ['Period calendars', 'cal', 'f:F77']]],
  ['sp', 'schedule', 'schedule', 'Spider Schedule', [['Calculate', 'cpm', 'calc:cpm'], ['Level (RSC)', 'level', 'calc:level'], ['Optimize', 'spark', 'cmd:optimize'], ['RC options', 'sliders', 'f:F18'], ['Results', 'bars', 'f:F44'], ['Interruptions', 'pause', 'f:F69'], ['Scheduling', 'cal', 'f:F19']]],
  ['sp', 'resources', 'resources', 'Spider Resources', [['Resources', 'users', 'f:F17'], ['Assignments', 'doc', 'f:F11'], ['Crews & skills', 'users', 'f:F51'], ['Periods', 'clock', 'f:F57'], ['Loading', 'bars', 'f:F14'], ['Structures', 'tree', 'f:F21']]],
  ['sp', 'cost', 'resources', 'Spider Materials & Cost', [['Materials', 'layers', 'f:F59'], ['Balance', 'level', 'f:F68'], ['Cost centres', 'dollar', 'f:F58'], ['Funding', 'dollar', 'f:F64'], ['Investment', 'trend', 'f:F73'], ['Earned value', 'bars', 'f:F46']]],
  ['sp', 'analysis', 'analyse', 'Spider Analysis', [['Comparison', 'exchange', 'f:F36'], ['Trends', 'trend', 'f:F62'], ['Targets', 'flag', 'f:F63'], ['Scenarios', 'views', 'f:F60'], ['Switch', 'route', 'f:F61'], ['Time-location', 'clock', 'f:F72'], ['Benchmark', 'search', 'f:F41']]],
  ['sp', 'risk', 'risk', 'Spider Risk', [['Analyze risks', 'alert', 'f:F43'], ['Monte Carlo', 'play', 'f:F66'], ['Three scenarios', 'layers', 'f:F60'], ['Targets', 'flag', 'f:F63']]],
  // Deltek Acumen Fuse & Risk (Acumen 8.11 help, Ribbon Commands pages): one toolbar per ribbon group of each Acumen tab, captioned as Acumen
  // names it, each button on the SchedMate screen that does that job (Acumen commands with no SchedMate screen are left out). A bar id starts
  // with its Acumen tab (s1 = S1 // Projects ... fi = Fields); 'file' = the application menu, on every tab. Home 'fuse' only: Maintain never carries them.
  ['fuse', 'file', 'fuse', 'Application Menu', [['New', 'plus', 'act:new-project', 'New workbook'], ['Open', 'folder', 'cmd:open-storage'], ['Save', 'save', 'act:save'], ['Print', 'print', 'cmd:print-preview'], ['Options', 'sliders', 'f:F40', 'Deltek Acumen Options']]],
  ['fuse', 's1-data', 'fuse', 'Get External Data From', [['Primavera', 'dl', 'f:F16', 'Oracle Primavera (P6 XER / XML)'], ['Excel', 'dl', 'f:F16', 'Microsoft Excel'], ['MS Project', 'dl', 'f:F16', 'Microsoft Project (XML)']]],
  ['fuse', 's1-import', 'fuse', 'Import', [['Import All', 'dl', 'f:F16', 'Import All Projects'], ['Projects', 'folder', 'tab:projects', 'Projects pane']]],
  ['fuse', 's1-act', 'fuse', 'Activities', [['Activity View', 'doc', 'tab:data'], ['SmartGantt', 'gantt', 'gv:act'], ['Timeline', 'trend', 'gv:tl', 'Timeline View']]],
  ['fuse', 's1-scen', 'fuse', 'Scenario Generation', [['Cleanse', 'route', 'sub:assurance:cleanse', 'Cleanse Schedule'], ['Accelerate', 'spark', 'sub:timecost:crash', 'Accelerate Schedule'], ['Calibration', 'views', 'f:F80', 'Scenario Calibration'], ['Export', 'share', 'f:F12', 'Export Scenario']]],
  ['fuse', 's1-edit', 'fuse', 'Editing', [['Add Activity', 'plus', 'cmd:insert-row'], ['Delete', 'trash', 'cmd:delete-rows']]],
  ['fuse', 's1-pub', 'fuse', 'Publish', [['Publish', 'share', 'f:F12', 'Publish (Excel, Microsoft Project, Oracle Primavera)']]],
  ['fuse', 's2-ribbons', 'fuse', 'Ribbons', [['Ribbons', 'bars', 'sub:assurance:ribbon', 'Ribbon Analyzer (Projects, Fields, Hierarchy)']]],
  ['fuse', 's2-analyze', 'fuse', 'Analyze', [['Fuse', 'play', 'sub:assurance:fuse', 'Fuse: run the metric analysis'], ['Index', 'bars', 'sub:assurance:scorecard', 'Fuse Schedule Index'], ['Quality', 'check', 'sub:assurance:quality', 'Schedule Quality'], ['DCMA', 'shield', 'f:F85', 'DCMA 14 Point']]],
  ['fuse', 's2-logic', 'fuse', 'Logic', [['Trace', 'route', 'f:F53', 'Trace (forward, backward, driving logic)']]],
  ['fuse', 's2-pub', 'fuse', 'Publish', [['Briefing', 'doc', 'acr:briefing', 'Executive Briefing'], ['Reports', 'doc', 'tab:reports', 'Fuse Analyst and Metric Reports'], ['Excel', 'share', 'f:F12', 'To Microsoft Excel']]],
  ['fuse', 's2l-checks', 'fuse', 'Logic Checks', [['Checks', 'route', 'sub:assurance:cleanse', 'Redundancy, Circular Logic, Open Ends, Out of Sequence'], ['Open Ends', 'alert', 'f:F85', 'Dangling activities (DCMA open ends)']]],
  ['fuse', 's2l-analysis', 'fuse', 'Logic Analysis', [['Logic Trace', 'route', 'f:F53'], ['Network', 'tree', 'f:F55', 'Logic network diagram']]],
  ['fuse', 's2l-pub', 'fuse', 'Publish', [['Excel', 'share', 'f:F12', 'MS Excel']]],
  ['fuse', 's2b-lib', 'fuse', 'Cloud-Based Metric Libraries', [['Schedule Index', 'bars', 'sub:assurance:benchmark', 'Fuse Schedule Index benchmark'], ['Scorecard', 'check', 'sub:assurance:scorecard', 'Fuse Schedule Index scorecard']]],
  ['fuse', 's3-views', 'fuse', 'Views', [['Exposure', 'info', 'acr:exposure', 'Risk Exposure'], ['Drivers', 'bars', 'acr:drivers', 'Risk Drivers'], ['Register', 'note', 'acr:register', 'Risk Register'], ['Gantt', 'gantt', 'gv:act', 'Gantt Chart']]],
  ['fuse', 's3-analysis', 'fuse', 'Analysis', [['Run', 'play', 'acr:run', 'Run Risk Analysis'], ['Scenario', 'views', 'f:F80', 'Build Scenario']]],
  ['fuse', 's3-templates', 'fuse', 'Templates', [['Uncertainty', 'sliders', 'acr:uncertainty', 'Uncertainty Factor Editor'], ['Matrix', 'layers', 'acr:matrix', 'Risk Matrix']]],
  ['fuse', 's3-register', 'fuse', 'Risk Register', [['Mitigation', 'shield', 'acr:mitigation', 'Mitigation Analysis']]],
  ['fuse', 's3-pub', 'fuse', 'Import / Publish', [['Briefing', 'doc', 'acr:briefing', 'Executive Briefing'], ['Excel', 'share', 'f:F12', 'Excel']]],
  ['fuse', 's4-accel', 'fuse', 'Acceleration', [['Accelerate', 'spark', 'sub:timecost:crash', 'Accelerate Schedule'], ['Candidates', 'search', 'sub:timecost:candidates', 'Acceleration candidates'], ['Network', 'tree', 'sub:timecost:network', 'Acceleration network']]],
  ['fuse', 's5-settings', 'fuse', 'Settings', [['Widgets', 'bars', 'tab:dash']]],
  ['fuse', 's5-pub', 'fuse', 'Publish', [['Print', 'print', 'cmd:print-preview', 'Copy / print the dashboard']]],
  ['fuse', 'fo-create', 'fuse', 'Create Analysis', [['Create', 'exchange', 'sub:forensics:compare', 'Create Analysis (compare two versions)']]],
  ['fuse', 'fo-gantt', 'fuse', 'SmartGantt', [['Filter', 'filter', 'cmd:filter', 'Create SmartGantt Filter']]],
  ['fuse', 'fo-pub', 'fuse', 'Publish', [['Report', 'doc', 'tab:reports', 'Publish Current Report'], ['Excel', 'share', 'f:F12', 'Publish Current Analysis (Excel)']]],
  ['fuse', 'me-metrics', 'fuse', 'Metrics', [['Metrics', 'calc', 'sub:assurance:metrics', 'Metric library'], ['Fuse', 'play', 'sub:assurance:fuse', 'Fuse metric results']]],
  ['fuse', 'me-calc', 'fuse', 'Calculated Fields', [['Create', 'plus', 'f:F49', 'Calculated fields (user fields and formulas)']]],
  ['fuse', 'fi-source', 'fuse', 'Source Fields', [['Fields', 'doc', 'tab:data', 'Activity fields'], ['Codes', 'tag', 'f:F49', 'Code and user fields']]],
];

const ACT = { 'new-project': { do: 'new-project' }, 'close-all': { do: 'close-all' }, save: { do: 'save' }, help: { do: 'help' } };
const slug = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

function resolve(spec, ctx, tabs) {
  const [k, a, b] = spec.split(':');
  if (k === 'f') {
    const f = ctx.features.get(a), name = ctx.nameOf(a), base = { act: { do: 'open', id: a }, tip: name };
    if (!f) return { ...base, disabled: true, reason: ctx.t('ws.shell.not_available') };
    const ok = canOpen(f, ctx.role);
    if (ok.edition) { const lk = lockOf(a, name); if (lk) return { ...base, locked: lk.tag, tip: lk.tip, reason: lk.tip }; }
    return ok.ok ? base : { ...base, disabled: true, reason: ok.reason };
  }
  if (k === 'cmd') return { act: { do: 'cmd', id: a } };
  if (k === 'tab') return { act: { do: 'tab', tab: a }, on: ctx.tab === a };
  if (k === 'sub') return { act: { do: 'sub', tab: a, sub: b }, on: ctx.tab === a && ((ctx.sub || {})[a]) === b };
  if (k === 'calc') return { act: { do: 'calc', cmd: a }, ...(ctx.role === 'viewer' ? { disabled: true, reason: ctx.t('ws.shell.not_available') } : {}) };
  if (k === 'gv') return { act: { do: 'gantt-view', view: a } };
  if (k === 'gp') return { act: { do: 'gantt-panel', tab: a === 'layouts' ? null : a } };
  if (k === 'panel') return { act: { do: 'panel', sec: a } };
  if (k === 'acr') return { act: { do: 'acumen', view: a }, on: ctx.tab === 'risk' && (ctx.sub || {}).risk === 'acumen' && a !== 'run' && ctx.acrView === a };
  return { act: ACT[a] || { do: 'help' } };
}

// Acumen Fuse changes the ribbon with its tab (the Fuse strip's step): the application menu, then the groups of that tab; any other screen = S1 // Projects.
const FUSE_SUB = { cleanse: 's2l', benchmark: 's2b', metrics: 'me' };
const FUSE_TAB = { projects: 's1', risk: 's3', timecost: 's4', dash: 's5', forensics: 'fo', data: 'fi' };
export const fuseTab = (ctx) => (ctx.tab === 'assurance' ? FUSE_SUB[(ctx.sub || {}).assurance] || 's2' : FUSE_TAB[ctx.tab] || 's1');
const fuseStep = (id, ctx) => id === 'file' || id.split('-')[0] === fuseTab(ctx);

// The style toolbars of the ribbon as { id, gid, style, c }. maintain on = all of them; off = the ones whose home group is `gid`.
// The Fuse tab always shows its own (Fuse home) toolbars only, those of the open step, and Maintain leaves them out of every other group.
export function styleBars(gid, ctx, tabs, maintain) {
  return BARS.filter(([, id, home]) => (gid === 'fuse' || home === 'fuse' ? home === gid && fuseStep(id, ctx) : maintain || home === gid)).map(([style, id, home, label, items]) => ({
    id: style + '.' + id, gid: home, style,
    c: { id, label, items: items.map(([l, icon, spec, full]) => ({ key: style + ':' + id + ':' + slug(l), label: l, icon, tip: full || l, testid: 'rb-' + style + '-' + id + '-' + slug(l), ...resolve(spec, ctx, tabs) })) },
  }));
}
