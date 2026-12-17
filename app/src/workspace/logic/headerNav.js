// Header navigation (U10): the main tabs and the Lab entries sorted into ten named groups, the breadcrumb of the active screen,
// the mapping table "where did every tab go" and the narrow-window split into visible groups and a More menu. Pure.
// MAIN_TABS / LAB_TABS are the lists App.jsx builds its tabs from, so the groups can never miss a tab (scripts/test-ws-w2.mjs).
import { ANALYSIS_TABS } from '../../analysis/context.js';

export const HOME = 'projects';
export const MAIN_TABS = ['home', 'projects', 'dash', 'gantt', 'data', 'contract', 'agent', 'models', 'tutorials', ...ANALYSIS_TABS, 'planlab', 'benchmark', 'addins', 'community', 'teamchat'];
export const LAB_TABS = ['sim', 'how', 'drag', 'valid'];

// Ten header groups (ADR 0009, amended by ADR 0010 on 15 Nov 2026): every screen is in exactly one group and every group owns a screen (R3).
// Resources folded into Schedule, Risk into Analyse; Mode is the top-bar switch (shell/ModeSwitch.jsx), Assure the Guided review toggle of Analyse,
// Model the Generate toggle of Schedule, New the What's new clusters of Learn. Projects (the home) sits first in Plan; PlanLab parity F90 in Analyse.
export const GROUPS = [
  { id: 'home', tabs: ['home'] }, // the Home page (docs/requirements/home-tab.prd.md HOM-001): first at every width, its own menu bar instead of the ribbon
  { id: 'plan', tabs: ['projects', 'dash', 'data', 'contract'] },
  { id: 'schedule', tabs: ['gantt', 'timecost', 'sim'] },
  { id: 'analyse', tabs: ['assurance', 'forensics', 'drag', 'valid', 'risk', 'planlab', 'benchmark'] },
  { id: 'report', tabs: ['reports'] },
  { id: 'assist', tabs: ['agent', 'models'] },
  { id: 'addins', tabs: ['addins'] }, // CPA board CP01: the Add-ins page is the Store (F171 as a page); the other add-in windows stay on its ribbon
  { id: 'community', tabs: ['community'] }, // CPA board CP06: Community as its own top tab (F174 as a page), as zzTakeOff puts it
  { id: 'teams', tabs: ['teamchat'] }, // ADR 0010: project team chat, after Community. The page is TeamChatWindow. Alt+Shift+9.
  { id: 'learn', tabs: ['how', 'tutorials'] }, // How it works and Tutorials (F201); the What's new clusters ride on its ribbon (ribbon.js). How first: Tutorials is a
  // focus page that draws no ribbon (focusTabs.js), so landing there would hide How it works and the What's new clusters
];
// The command sets the ribbon carries: every group but Home (its own menu bar), plus Model (ALICE and Intelligent Scheduling, no screen: its toolbars
// keep their 'model.*' ids, shown by Schedule > Generate and by Maintain), placed beside Schedule.
export const BAR_GROUPS = GROUPS.filter(g => g.id !== 'home').flatMap(g => (g.id === 'schedule' ? [g, { id: 'model', tabs: [] }] : [g]));
// Old group ids (stored ribbon picks, add-in placements, tours) and where they live now; null = no group (Mode is chrome, not a place).
export const GROUP_ALIAS = { resources: 'schedule', risk: 'analyse', fuse: 'analyse', model: 'schedule', new: 'learn', mode: null };
export const canonGroup = (g) => (Object.prototype.hasOwnProperty.call(GROUP_ALIAS, g) ? GROUP_ALIAS[g] : GROUPS.some(x => x.id === g) ? g : null);

export const groupOf = (tab) => { const g = GROUPS.find(x => x.tabs.includes(tab)); return g ? g.id : null; };

// Where the active screen sits: Projects is the home (no group); anything else is group then screen.
export function breadcrumb(tab) {
  if (tab === HOME || !tab) return [{ kind: 'home' }];
  const g = groupOf(tab);
  return g ? [{ kind: 'home' }, { kind: 'group', id: g }, { kind: 'tab', key: tab }] : [{ kind: 'home' }, { kind: 'tab', key: tab }];
}

// Every tab (main + Lab) with its new place; `missing` lists any that has none (must stay empty).
export function mappingTable(tabs = [...MAIN_TABS, ...LAB_TABS]) {
  const rows = tabs.map(t => {
    const group = groupOf(t);
    const g = group ? GROUPS.find(x => x.id === group) : null;
    return { tab: t, group, direct: !!(g && g.tabs.length === 1) };
  });
  return { rows, missing: rows.filter(r => !r.group).map(r => r.tab) };
}

// Narrow windows: how many groups the row shows before the rest fold into More. All ten show from 1360 px (ADR 0010).
// Below 1360 px: 80 px a group after 560 px of chrome. 1280 px shows nine (Learn under More). 1100 px shows six.
export const slotsFor = (width) => width >= 1360 ? GROUPS.length : Math.max(2, Math.min(GROUPS.length, Math.floor((width - 560) / 80)));
export function visibleGroups(width, groups = GROUPS) {
  const n = slotsFor(width);
  return n >= groups.length ? { shown: groups.map(g => g.id), more: [] } : { shown: groups.slice(0, n).map(g => g.id), more: groups.slice(n).map(g => g.id) };
}

// "G" then a letter opens a screen (the key column of the grouped menus). Letters are unique across the screens.
export const GO_KEYS = { home: 'O', dash: 'D', gantt: 'G', data: 'T', agent: 'A', models: 'M', timecost: 'C', assurance: 'U', risk: 'R', forensics: 'F', reports: 'P', planlab: 'B', benchmark: 'X', sim: 'I', how: 'H', drag: 'L', valid: 'V', addins: 'E', community: 'K', contract: 'N', tutorials: 'W', teamchat: 'S' };
export const goTab = (letter) => { const L = String(letter || '').toUpperCase(); const e = Object.entries(GO_KEYS).find(([, k]) => k === L); return e ? e[0] : null; };

// Alt+Shift+1..9, and Alt+Shift+0 for position 10 (Learn): the group by position, and the screen it opens (the last used one when it still belongs to the group).
export const groupByNumber = (n) => (GROUPS[n - 1] ? GROUPS[n - 1].id : null);
export function groupTarget(gid, last = {}) {
  const g = GROUPS.find(x => x.id === gid);
  if (!g) return null;
  const remembered = g.tabs.includes(last[gid]) ? last[gid] : g.tabs[0];
  return gid === 'assist' && remembered === 'models' ? g.tabs[0] : remembered;
}

// A header-group click. Same group stays on the open screen. Another group opens its last screen (mock: data-a="group"). Assist opens the agent: Models is Settings.
export function groupPick(gid, tab, last = {}) {
  const dest = groupOf(tab) === gid ? tab : groupTarget(gid, last);
  const screen = gid === 'assist' && dest === 'models' ? 'agent' : dest;
  return { g: gid, tab: screen || tab };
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
