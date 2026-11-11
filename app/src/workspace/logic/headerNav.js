// Header navigation (U10): the main tabs and the Lab entries sorted into seven named groups, the breadcrumb of the active screen,
// the mapping table "where did every tab go" and the narrow-window split into visible groups and a More menu. Pure.
// MAIN_TABS / LAB_TABS are the lists App.jsx builds its tabs from, so the groups can never miss a tab (scripts/test-ws-w2.mjs).
import { ANALYSIS_TABS } from '../../analysis/context.js';

export const HOME = 'projects';
export const MAIN_TABS = ['home', 'projects', 'dash', 'gantt', 'data', 'contract', 'agent', 'models', 'tutorials', ...ANALYSIS_TABS, 'planlab', 'addins', 'community'];
export const LAB_TABS = ['sim', 'how', 'drag', 'valid'];

// Seven ribbon groups (owner choice, Option A; PlanLab parity F90 sits in Analyse, owner 2026-11-07: no group for one window) and the Fuse tab, which holds no screens of its own (it is a mode: the Fuse strip's
// screens belong to their groups, see ribbon.js fuseActive). Every screen is in exactly one group; Projects (the home) sits first in Plan.
export const GROUPS = [
  { id: 'home', tabs: ['home'] }, // the Home page (docs/requirements/home-tab.prd.md HOM-001): first at every width, its own menu bar instead of the ribbon
  { id: 'mode', tabs: [] }, // Mode (owner, 2026-11-07): the app type you work in; no screen of its own, its ribbon body holds the choice (logic/modes.js)
  { id: 'assist', tabs: ['agent', 'models', 'how', 'tutorials'] }, // Tutorials (F201): the real-user workflows as animations, beside How it works
  { id: 'plan', tabs: ['projects', 'dash', 'data', 'contract'] },
  { id: 'schedule', tabs: ['gantt', 'sim'] },
  { id: 'resources', tabs: ['timecost'] },
  { id: 'analyse', tabs: ['assurance', 'forensics', 'drag', 'valid', 'planlab'] },
  { id: 'risk', tabs: ['risk'] },
  { id: 'report', tabs: ['reports'] },
  { id: 'fuse', tabs: [] },
  { id: 'model', tabs: [] }, // Model (owner, 4 Nov): ALICE and Intelligent Scheduling as one workflow; no screen of its own, its views open windows (ribbon.js MODEL)
  { id: 'addins', tabs: ['addins'] }, // CPA board CP01: the Add-ins page is the Store (F171 as a page); the other add-in windows stay on its ribbon
  { id: 'community', tabs: ['community'] }, // CPA board CP06: Community as its own top tab (F174 as a page), as zzTakeOff puts it
  { id: 'new', tabs: [] }, // no screen either: what shipped in the last days, from the What's new registry
];
// The groups whose commands the ribbon carries: Assure (id 'fuse') draws its own toolbars, Home its own menu bar.
export const BAR_GROUPS = GROUPS.filter(g => g.id !== 'fuse' && g.id !== 'home');

export const groupOf = (tab) => { const g = GROUPS.find(x => x.tabs.includes(tab)); return g ? g.id : null; };

// Where the active screen sits: Projects is the home (no group); anything else is group then screen.
export function breadcrumb(tab) {
  if (tab === HOME || !tab) return [{ kind: 'home' }];
  const g = groupOf(tab);
  return g ? [{ kind: 'home' }, { kind: 'group', id: g }, { kind: 'tab', key: tab }] : [{ kind: 'home' }, { kind: 'tab', key: tab }];
}

// Every tab (main + Lab) with its new place; `missing` lists any that has none (must stay empty).
export function mappingTable(tabs = [...MAIN_TABS, ...LAB_TABS]) {
  const rows = tabs.map(t => ({ tab: t, group: t === HOME ? 'home' : groupOf(t) }));
  return { rows, missing: rows.filter(r => !r.group).map(r => r.tab) };
}

// Narrow windows: how many groups the row shows before the rest fold into More. Calibrated so 1100 px shows four; every group shows from 1600 px (owner 2026-11-11: below that the row ran past the screen edge).
export const slotsFor = (width) => width >= 1600 ? GROUPS.length : Math.max(2, Math.min(GROUPS.length, Math.floor((width - 620) / 100)));
export function visibleGroups(width, groups = GROUPS) {
  const n = slotsFor(width);
  return n >= groups.length ? { shown: groups.map(g => g.id), more: [] } : { shown: groups.slice(0, n).map(g => g.id), more: groups.slice(n).map(g => g.id) };
}

// "G" then a letter opens a screen (the key column of the grouped menus). Letters are unique across the screens.
export const GO_KEYS = { home: 'O', dash: 'D', gantt: 'G', data: 'T', agent: 'A', models: 'M', timecost: 'C', assurance: 'U', risk: 'R', forensics: 'F', reports: 'P', planlab: 'B', sim: 'I', how: 'H', drag: 'L', valid: 'V', addins: 'E', community: 'K', contract: 'N', tutorials: 'W' };
export const goTab = (letter) => { const L = String(letter || '').toUpperCase(); const e = Object.entries(GO_KEYS).find(([, k]) => k === L); return e ? e[0] : null; };

// Alt+Shift+1..7: the group by position, and the screen it opens (the last used one when it still belongs to the group).
export const groupByNumber = (n) => (GROUPS[n - 1] ? GROUPS[n - 1].id : null);
export function groupTarget(gid, last = {}) {
  const g = GROUPS.find(x => x.id === gid);
  return g ? (g.tabs.includes(last[gid]) ? last[gid] : g.tabs[0]) : null;
}

// A header-group click. Same group stays on the open screen. Another group opens its last screen (mock: data-a="group").
export function groupPick(gid, tab, last = {}) {
  const dest = groupOf(tab) === gid ? tab : groupTarget(gid, last);
  return { g: gid, tab: dest || tab };
}
export function rememberLast(last, tab) { const g = groupOf(tab); return g ? { ...last, [g]: tab } : last; }

// UI-001: the right actions of PlanLab's global chrome (Share, Changes, Clone schedule, AI) and the dated breadcrumb segments ("name / data date").
export const RIGHT_ACTIONS = ['changes', 'clone'];
export const crumbLabel = (x) => { const name = x && (x.label || x.name) || '', d = x && (x.cutoff_date || x.dataDate); return d ? name + ' / ' + d : name; };

// UI-001: the version caret and the scenario caret open this one menu. Versions, then scenarios, then the open schedule when a scenario is on screen.
export function scheduleSwitcher({ versions = [], versionId, baselineId, scenarios = [], scenarioId } = {}) {
  const items = [];
  if (versions.length) {
    items.push({ type: 'head', id: 'versions' });
    for (const x of versions) items.push({ type: 'item', key: 'v' + x.id, kind: 'version', id: x.id, label: x.label || '', date: x.cutoff_date || '', baseline: x.id === baselineId && versions.length > 1, on: x.id === versionId && !scenarioId });
  }
  if (scenarios.length) {
    items.push({ type: 'head', id: 'scenarios' });
    for (const x of scenarios) items.push({ type: 'item', key: 's' + x.id, kind: 'scenario', id: x.id, label: x.name || '', hint: x.creator || '', on: x.id === scenarioId });
    if (scenarioId) items.push({ type: 'item', key: 'base', kind: 'base', on: false });
  }
  return items;
}
