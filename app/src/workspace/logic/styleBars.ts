// Style toolbars: the toolbar sets of the programs the owner works with, each button wired to the SchedMate screen / command that does the same job.
// Four families, named on the ribbon: "P6 style" (the 20 toolbars of logic/p6Toolbars.js), "SP style" (SDPM Layout), "Fuse style" (Deltek Acumen Fuse), "AIRL style" (our own).
// Pure data; Ribbon.jsx draws it like every other toolbar (item = ribbon.js item). SP, Fuse and AIRL button and program names are product names, not translated.
import { canOpen } from '../registry.js';
import { lockOf } from './editions.js';
import { P6_BARS, p6Key, slugOf, twinOf } from './p6Toolbars.ts';
import { canonGroup } from './headerNav.js';

export const STYLES = [
  { id: 'p6', label: 'P6 style', tip: 'P6-style toolbars' },
  { id: 'sp', label: 'SP style', tip: 'Toolbars as SDPM Layout' },
  { id: 'fuse', label: 'Fuse style', tip: 'Toolbars as Deltek Acumen Fuse' },
  { id: 'airl', label: 'AIRL style', tip: 'Solvarium AIRL toolbars' },
];
export const styleOf = (b?: any) => b.style || 'airl';

// spec: 'f:ID' feature window ('f:ID:tab=x' opens it with that prop) | 'cmd:id' registry command | 'tab:k' | 'sub:tab:sub' | 'calc:c' | 'gv:view' | 'gp:tab' | 'panel:sec' | 'act:name' | 'acr:view' (Risk > Acumen Risk on that view; 'acr:run' runs it) | 'zoom:in|out|fit' | 'dock:zone' | 'links' | 'cols' | 'fill-down' | 'na:key' (disabled with the reason ws.p6mode.<key>, shared with the P6 menu row)
// bar:  [style, id, home group, caption, [[label, glyph, spec, full name?, old test id?], ...]]  (full name = the tooltip when the label is shortened)
const BARS = [
  // what the old P6-like toolbars carried and the 20 have no button for: same test ids
  ['airl', 'checks', 'analyse', 'Solvarium Checks', [['Float', 'clock', 'tab:dash', null, 'rb-p6-activitycp-float'], ['Drag', 'trend', 'tab:drag', null, 'rb-p6-activitycp-drag'], ['Why?', 'search', 'f:F53', null, 'rb-p6-activitycp-why-'], ['Options', 'sliders', 'f:F19', null, 'rb-p6-check-options'], ['Parity', 'eye', 'sub:assurance:parity', null, 'rb-p6-check-parity'], ['Scorecard', 'bars', 'sub:assurance:scorecard', null, 'rb-p6-check-scorecard'], ['Metrics', 'calc', 'sub:assurance:metrics', null, 'rb-p6-check-metrics']]],
  ['airl', 'tools', 'assist', 'Solvarium Tools', [['Go to', 'pin', 'cmd:goto', null, 'rb-p6-find-go-to'], ['Hotkeys', 'key', 'cmd:hotkeys', null, 'rb-p6-tools-hotkeys'], ['Hide left', 'p6:hide-left', 'panel:nav', null, 'rb-p6-toplayout-hide-left']]],
  ['sp', 'schedule', 'schedule', 'Spider Schedule', [['Calculate', 'cpm', 'calc:cpm'], ['Level (RSC)', 'level', 'calc:level'], ['Optimize', 'spark', 'cmd:optimize'], ['RC options', 'sliders', 'f:F18'], ['Results', 'bars', 'f:F44'], ['Interruptions', 'pause', 'f:F69'], ['Scheduling', 'cal', 'f:F19']]],
  ['sp', 'resources', 'resources', 'Spider Resources', [['Resources', 'users', 'f:F17'], ['Assignments', 'doc', 'f:F11'], ['Crews & skills', 'users', 'f:F51'], ['Periods', 'clock', 'f:F57'], ['Loading', 'bars', 'f:F14'], ['Structures', 'tree', 'f:F21']]],
  ['sp', 'cost', 'resources', 'Spider Materials & Cost', [['Materials', 'layers', 'f:F59'], ['Balance', 'level', 'f:F68'], ['Cost centres', 'dollar', 'f:F58'], ['Funding', 'dollar', 'f:F64'], ['Investment', 'trend', 'f:F73'], ['Earned value', 'bars', 'f:F46']]],
  ['sp', 'analysis', 'analyse', 'Spider Analysis', [['Comparison', 'exchange', 'f:F36'], ['Trends', 'trend', 'f:F62'], ['Targets', 'flag', 'f:F63'], ['Scenarios', 'views', 'f:F60'], ['Switch', 'route', 'f:F61'], ['Time-location', 'clock', 'f:F72'], ['Benchmark', 'search', 'f:F41']]],
  ['sp', 'risk', 'risk', 'Spider Risk', [['Analyze risks', 'alert', 'f:F43'], ['Monte Carlo', 'play', 'f:F66'], ['Three scenarios', 'layers', 'f:F60'], ['Targets', 'flag', 'f:F63']]],
  // Deltek Acumen Fuse & Risk (Acumen 8.11 help, Ribbon Commands pages): one toolbar per ribbon group of each Acumen tab, captioned as Acumen
  // names it, each button on the SchedMate screen that does that job (Acumen commands with no SchedMate screen are left out). A bar id starts
  // with its Acumen tab (s1 = S1 // Projects ... fi = Fields); 'file' = the application menu, on every tab. Home 'fuse': shown while Guided review is on (styleBars).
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

const slug = (s?: any) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

function resolve(spec?: any, ctx?: any, tabs?: any) {
  const [k, a, b] = spec.split(':');
  if (k === 'f') {
    const f = ctx.features.get(a), name = ctx.nameOf(a), base = { act: { do: 'open', id: a, ...(b ? { props: Object.fromEntries([b.split('=')]) } : {}) }, tip: name };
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
  if (k === 'gp') return { act: a === 'rows' ? { do: 'group-dialog' } : { do: 'gantt-panel', tab: a === 'layouts' ? null : a } };
  if (k === 'panel') return { act: { do: 'panel', sec: a } };
  if (k === 'acr') return { act: { do: 'acumen', view: a }, on: ctx.tab === 'risk' && (ctx.sub || {}).risk === 'acumen' && a !== 'run' && ctx.acrView === a };
  if (k === 'zoom') return { act: { do: 'gantt-zoom', to: a } };
  if (k === 'links') return { act: { do: 'gantt-links' } };
  if (k === 'cols') return { act: { do: 'gantt-columns' } };
  if (k === 'fill-down') return { act: { do: 'fill-down' }, disabled: !ctx.fillCell, reason: ctx.t('ws.rb.fill_off') };
  if (k === 'na') return { disabled: true, reason: ctx.t('ws.p6mode.' + a) }; // no Solvarium function, with the reason the P6 menu row shows too
  if (k === 'dock') return { act: { do: 'dock', zone: a, key: ctx.focusKey || null }, disabled: !ctx.focusKey, reason: ctx.t('ws.rb.p6_no_window') };
  return { act: { do: a } };
}

// Acumen Fuse changes the ribbon with its tab (the Fuse strip's step): the application menu, then the groups of that tab; any other screen = S1 // Projects.
const FUSE_SUB = { cleanse: 's2l', benchmark: 's2b', metrics: 'me' };
const FUSE_TAB = { projects: 's1', risk: 's3', timecost: 's4', dash: 's5', forensics: 'fo', data: 'fi' };
export const fuseTab = (ctx?: any) => (ctx.tab === 'assurance' ? (FUSE_SUB as Record<string, any>)[(ctx.sub || {}).assurance] || 's2' : (FUSE_TAB as Record<string, any>)[ctx.tab] || 's1');
const fuseStep = (id?: any, ctx?: any) => id === 'file' || id.split('-')[0] === fuseTab(ctx);

// One P6-style toolbar. Off-by-default buttons carry dOff; a command with no Solvarium function is disabled, says so and has no action.
function p6Bar([id, home, caption, rows]: any, ctx?: any, tabs?: any) {
  return { id: 'p6.' + id, gid: canonGroup(home), style: 'p6', c: { id, label: ctx.t(p6Key(caption)), labelKey: p6Key(caption), items: rows.map(([label, on, spec, icon, was, hint]: any) => {
    const labelKey = p6Key(label), text = ctx.t(labelKey), r = spec ? resolve(spec, ctx, tabs) : { disabled: true, reason: ctx.t('ws.rb.p6_na') };
    return { key: 'p6:' + id + ':' + slugOf(label), label: text, labelKey, icon: 'p6:' + icon, testid: 'rb-p6-' + (was || id + '-' + slugOf(label)), spec, twin: twinOf(spec), ...(on ? {} : { dOff: true }), ...(hint ? { hint } : {}), ...r, tip: text + (hint ? ' (' + hint + ')' : '') };
  }) } };
}

// Is this button showing? rp.off holds the buttons the user flipped from their default, so "Add or remove buttons" and its Reset work for both kinds.
export const tbOn = (rp?: any, barId?: any, it?: any) => rp.off.includes(barId + '|' + it.key) === !!it.dOff;

// All toolbars: the P6 bars first, then the rest. A command a showing P6 button runs leaves the rest (a dark P6 button leaves it where it was), an empty toolbar goes,
// and a toolbar captioned like a P6 one says it is the Solvarium one.
export function allToolbars(p6?: any, rest?: any, rp?: any) {
  const seen = new Set(p6.flatMap((b?: any) => b.c.items.filter((i?: any) => i.twin && tbOn(rp, b.id, i)).map((i?: any) => i.twin))), caps = new Set(p6.map((b?: any) => b.c.label));
  const left = rest.map((b?: any) => ({ ...b, c: { ...b.c, label: caps.has(b.c.label) ? b.c.label + ' +' : b.c.label, items: b.c.items.filter((i?: any) => i.special || (!seen.has(i.key) && seen.add(i.key))) } })).filter((b?: any) => b.c.items.length);
  return [...p6, ...left];
}

// The style toolbars of the ribbon as { id, gid, style, c }. maintain on = all of them; off = the ones whose home group is `gid` (an old home such as
// 'resources' or 'risk' reads as its new group). The Fuse style toolbars (home 'fuse', ids fuse.*) show only while Guided review is on (ctx.guided,
// NAV-004), those of the open step, on whatever group the open screen belongs to.
const canonOf = (it?: any) => (it.special ? 'special:' + it.special : (it.twin || (it.spec ? twinOf(it.spec) : it.key)));

function filterDupes(bars?: any, seen?: any, caps?: any, rp?: any) {
  const out: any[] = [];
  for (const b of bars) {
    const items: any[] = [];
    for (const it of b.c.items) {
      if (!tbOn(rp, b.id, it)) { items.push(it); continue; }
      const ck = canonOf(it);
      if (seen.has(ck) && b.style !== 'fuse') continue;
      seen.add(ck);
      items.push(it);
    }
    if (!items.some((it?: any) => tbOn(rp, b.id, it))) continue;
    const rawCap = b.c.label || '';
    let label = rawCap;
    if (rawCap && caps.has(rawCap)) {
      const byGroup = b.gid ? rawCap + ' (' + b.gid + ')' : '';
      label = byGroup && !caps.has(byGroup) ? byGroup : rawCap + ' (' + (b.style || b.id) + ')';
      let n = 2;
      while (caps.has(label)) { label = rawCap + ' (' + n + ')'; n++; }
    }
    if (label) caps.add(label);
    out.push({ ...b, c: { ...b.c, label, items } });
  }
  return out;
}

export function dedupeRibbonBars(own?: any, st?: any, xbar?: any, rp?: any, mode?: any, maintain?: any) {
  const p6 = st.filter((b?: any) => b.style === 'p6');
  const sp = st.filter((b?: any) => b.style === 'sp');
  const fuse = st.filter((b?: any) => b.style === 'fuse');
  const airl = st.filter((b?: any) => b.style === 'airl');
  if (maintain) {
    const seen = new Set(p6.flatMap((b?: any) => b.c.items.filter((i?: any) => tbOn(rp, b.id, i)).map(canonOf)));
    const caps = new Set(p6.map((b?: any) => b.c.label));
    return [...p6, ...filterDupes([...own, ...airl, ...fuse, ...sp, ...xbar], seen, caps, rp)];
  }
  if (mode === 'p6') {
    const seen = new Set<any>();
    const caps = new Set<any>();
    const primary = filterDupes(p6, seen, caps, rp);
    const secondary = filterDupes([...fuse, ...own, ...xbar], seen, caps, rp);
    return [...primary, ...secondary];
  }
  const seen = new Set<any>();
  const caps = new Set<any>();
  const base = filterDupes(own, seen, caps, rp);
  const extra = mode === 'spider' ? [...sp, ...fuse, ...xbar] : [...airl, ...fuse, ...xbar];
  return [...base, ...filterDupes(extra, seen, caps, rp)];
}

export function styleBars(gid?: any, ctx?: any, tabs?: any, maintain?: any) {
  const show = (home?: any) => (home === 'fuse' ? !!ctx.guided : maintain || canonGroup(home) === gid);
  return [...P6_BARS.filter((b?: any) => show(b[1])).map((b?: any) => p6Bar(b, ctx, tabs)), ...BARS.filter(([, id, home]: any) => show(home) && (home !== 'fuse' || fuseStep(id, ctx))).map(([style, id, home, label, items]: any) => ({
    id: style + '.' + id, gid: home === 'fuse' ? home : canonGroup(home), style,
    c: { id, label, items: items.map(([l, icon, spec, full, was]: any) => ({ key: style + ':' + id + ':' + slug(l), label: l, icon, tip: full || l, testid: was || 'rb-' + style + '-' + id + '-' + slug(l), spec, ...resolve(spec, ctx, tabs) })) },
  }))];
}
