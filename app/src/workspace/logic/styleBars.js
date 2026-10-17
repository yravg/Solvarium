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
  // Deltek Acumen Fuse & Risk: the toolbars of the Fuse tab only (home 'fuse'); Maintain never carries them onto the other groups (owner order 17 Oct)
  ['fuse', 'project', 'fuse', 'Fuse Project', [['Import', 'dl', 'f:F16'], ['Open', 'folder', 'cmd:open-storage'], ['Projects', 'folder', 'tab:projects'], ['Portfolio', 'layers', 'sub:projects:portfolio'], ['Fields', 'doc', 'tab:data'], ['Export', 'share', 'f:F12']]],
  ['fuse', 'analysis', 'fuse', 'Fuse Analysis', [['Ribbon', 'check', 'sub:assurance:fuse', 'Ribbon Analyzer'], ['Quality', 'tag', 'sub:assurance:quality', 'Schedule Quality'], ['Fuse Index', 'bars', 'sub:assurance:scorecard'], ['Metrics', 'calc', 'sub:assurance:metrics'], ['Logic', 'route', 'sub:assurance:cleanse'], ['Benchmark', 'search', 'sub:assurance:benchmark', 'Benchmarking'], ['DCMA', 'shield', 'f:F85', 'DCMA 14-Point']]],
  ['fuse', 'filter', 'fuse', 'Fuse Filter', [['Filter', 'filter', 'cmd:filter'], ['Group by', 'tree', 'gp:rows'], ['Codes', 'tag', 'f:F49', 'Activity codes']]],
  ['fuse', 'risk', 'fuse', 'Acumen Risk', [['Run', 'play', 'acr:run', 'Run Risk Analysis'], ['Exposure', 'info', 'acr:exposure', 'Risk Exposure'], ['Drivers', 'bars', 'acr:drivers', 'Risk Drivers'], ['Register', 'note', 'acr:register', 'Risk Register'], ['Mitigation', 'shield', 'acr:mitigation', 'Mitigation Analysis'], ['Uncertainty', 'sliders', 'acr:uncertainty', 'Uncertainty Factor Editor'], ['Matrix', 'layers', 'acr:matrix', 'Risk Matrix'], ['Briefing', 'doc', 'acr:briefing', 'Executive Briefing']]],
  ['fuse', 'accel', 'fuse', 'Fuse Acceleration', [['Acceleration', 'spark', 'sub:timecost:crash'], ['Candidates', 'search', 'sub:timecost:candidates'], ['Network', 'tree', 'sub:timecost:network']]],
  ['fuse', 'forensics', 'fuse', 'Fuse Forensics', [['Compare', 'exchange', 'sub:forensics:compare'], ['Windows', 'max', 'sub:forensics:windows'], ['Half-step', 'predin', 'sub:forensics:halfstep'], ['TIA', 'alert', 'sub:forensics:tia'], ['Trend', 'level', 'sub:forensics:trend'], ['EoT', 'clock', 'sub:forensics:eot']]],
  ['fuse', 'report', 'fuse', 'Fuse Report', [['Dashboard', 'bars', 'tab:dash'], ['Briefing', 'doc', 'acr:briefing', 'Executive Briefing'], ['Reports', 'doc', 'tab:reports'], ['Designer', 'note', 'f:F47', 'Report designer']]],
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

// Acumen Fuse changes the ribbon with the workflow step: Fuse Project on every step, then the toolbars of the open step (the Fuse strip's tab).
const FUSE_STEP = { projects: ['filter'], assurance: ['analysis', 'filter'], risk: ['risk'], timecost: ['accel'], dash: ['report'], forensics: ['forensics'], data: ['filter'] };
const fuseStep = (id, tab) => id === 'project' || !FUSE_STEP[tab] || FUSE_STEP[tab].includes(id);

// The style toolbars of the ribbon as { id, gid, style, c }. maintain on = all of them; off = the ones whose home group is `gid`.
// The Fuse tab always shows its own (Fuse home) toolbars only, those of the open step, and Maintain leaves them out of every other group.
export function styleBars(gid, ctx, tabs, maintain) {
  return BARS.filter(([, id, home]) => (gid === 'fuse' || home === 'fuse' ? home === gid && fuseStep(id, ctx.tab) : maintain || home === gid)).map(([style, id, home, label, items]) => ({
    id: style + '.' + id, gid: home, style,
    c: { id, label, items: items.map(([l, icon, spec, full]) => ({ key: style + ':' + id + ':' + slug(l), label: l, icon, tip: full || l, testid: 'rb-' + style + '-' + id + '-' + slug(l), ...resolve(spec, ctx, tabs) })) },
  }));
}
