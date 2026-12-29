// PLG-002: the ONE schema of the extension API `sol.*` (PRD 6.5). Every method an extension can call is a row here: its arguments, its
// result type, the scope it needs, what backs it in the app (makeApi, scheduleApi, cmdRegistry, scriptApi or a named module export), a
// one-line summary and an example. The host (plugins/host.js) implements exactly these rows (test:plg-schema fails on a method without a row
// or a row without a method), and the generators below turn the same rows into the editor types, the AI guide, the MCP tool list and the
// plain-language scope text of the install dialog. Pure data + string builders: no DOM, node tests import it.
//
//   METHODS            { 'activities.list': { ns, name, args, returns, scope, writeScope?, via, summary, example, mcp } , ... }
//   TX_METHODS         the `tx` object of changes.transaction (one api.commit, one undo step)
//   COLLECTION_METHODS the handle of storage.collection(name)
//   EVENTS / ERROR_CODES
//   solDts()           -> sol.d.ts text          aiGuide({ files }) -> the Copy AI context text
//   mcpTools()         -> [{ name, title, description, inputSchema, outputSchema, annotations }]   (reads, engine runs and propose: no write, no UI, no deploy)
//   scopeText(scopes, lang) -> [{ scope, tier, text }]   en | id, from i18n/ws/plg.js
import PLG from '../i18n/ws/plg.json' with { type: 'json' };
import { SCOPES, scopeTier, isConnectorScope } from './manifest.js';

export interface SchemaArg {
  name: string;
  type: string;
  optional: boolean;
}

export interface SchemaMethodRow {
  ns: string;
  name: string;
  args: SchemaArg[];
  returns: string;
  scope: string | null;
  writeScope?: string;
  via?: string;
  summary: string;
  example: string;
  mcp: boolean;
}

// arg: [name, type, optional?]; type is JSON-ish ('string', 'number', 'boolean', 'string[]', 'object', 'function') or a named type of TYPES_DTS
const a = (name: string, type: string, optional = false): SchemaArg => ({ name, type, optional });
const m = (key: string, o: Record<string, any>): [string, SchemaMethodRow] => [key, { ns: key.split('.').slice(0, -1).join('.'), name: key.split('.').pop()!, args: [], returns: 'unknown', scope: null, summary: '', example: '', mcp: false, ...o }];
const RO = { mcp: true };

export const METHODS: Record<string, SchemaMethodRow> = Object.fromEntries([
  m('context.get', { returns: 'Context', via: 'makeApi.role', summary: 'Who and where: project and selection (empty without project:read), view, role, calc profile, locale, unit and the placement args.', example: 'const ctx = await sol.context.get();', ...RO }),

  m('project.current', { returns: 'ProjectInfo', scope: 'project:read', via: 'makeApi.project', summary: 'The open version: name, key, start and data date, activity count, unit.', example: 'const p = await sol.project.current();', ...RO }),
  m('project.versions', { returns: 'VersionInfo[]', scope: 'project:read', via: 'module:../projects/store.js#latestCutoff', summary: 'The saved versions (updates) of the open project, newest last.', example: 'const vs = await sol.project.versions();', ...RO }),
  m('project.properties', { returns: 'object', scope: 'project:read', via: 'module:../workspace/logic/projectProps.js#normalizeProps', summary: 'The project properties (F23): data and target time, formats, thresholds, critical definition.', example: 'const props = await sol.project.properties();', ...RO }),

  m('activities.list', { args: [a('query', 'ActivityQuery', true)], returns: 'Activity[]', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'Activities of the open version; filter by ids, WBS, text or critical.', example: 'const rows = await sol.activities.list({ wbs: "Envelope" });', ...RO }),
  m('activities.get', { args: [a('id', 'string')], returns: 'Activity', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'One activity by id (NOT_FOUND when there is none).', example: 'const act = await sol.activities.get("A12");', ...RO }),
  m('links.list', { args: [a('query', '{ activity?: string }', true)], returns: 'Link[]', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'Logic links (predecessor -> successor, type, lag); filter by one activity.', example: 'const ls = await sol.links.list({ activity: "A12" });', ...RO }),
  m('links.get', { args: [a('id', 'string')], returns: 'Link', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'One link by its id "<pred>-><succ>".', example: 'const l = await sol.links.get("A11->A12");', ...RO }),
  m('resources.list', { returns: 'Resource[]', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'Resources with capacity, rate and the activities that use them.', example: 'const res = await sol.resources.list();', ...RO }),
  m('resources.get', { args: [a('id', 'string')], returns: 'Resource', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'One resource by id.', example: 'const r = await sol.resources.get("LAB");', ...RO }),
  m('calendars.list', { returns: 'Calendar[]', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'Working calendars: id, name, working week, exception count.', example: 'const cals = await sol.calendars.list();', ...RO }),
  m('calendars.get', { args: [a('id', 'string')], returns: 'Calendar', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'One calendar with its non-working exception days (ISO dates).', example: 'const c = await sol.calendars.get("wd5");', ...RO }),
  m('codes.list', { returns: 'Code[]', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'Activity codes in use and the activities that carry each one.', example: 'const codes = await sol.codes.list();', ...RO }),
  m('codes.get', { args: [a('code', 'string')], returns: 'Code', scope: 'schedule:read', via: 'scheduleApi.read', summary: 'One activity code and its activities.', example: 'const c = await sol.codes.get("CON");', ...RO }),
  m('fields.list', { returns: 'Field[]', scope: 'schedule:read', via: 'module:../workspace/logic/userFields.js#extOf', summary: 'User field definitions (F49): code, name, type.', example: 'const fs = await sol.fields.list();', ...RO }),
  m('fields.get', { args: [a('code', 'string')], returns: 'FieldValues', scope: 'schedule:read', via: 'module:../workspace/logic/userFields.js#extOf', summary: 'One user field and its value per activity.', example: 'const f = await sol.fields.get("TRADE");', ...RO }),

  m('cpm.current', { returns: 'Cpm', scope: 'schedule:read', via: 'makeApi.cpm', summary: 'The CPM the screens show (Spider minute CPM on the Spider profile, else the day grid): finish and dates per activity.', example: 'const cpm = await sol.cpm.current();', ...RO }),
  m('cpm.floats', { args: [a('ids', 'string[]', true)], returns: 'FloatRow[]', scope: 'schedule:read', via: 'makeApi.cpm', summary: 'Total float per activity (all, or the ids given), in the view unit.', example: 'const f = await sol.cpm.floats(["A12", "A13"]);', ...RO }),
  m('cpm.critical', { returns: 'string[]', scope: 'schedule:read', via: 'makeApi.cpm', summary: 'Ids of the critical activities.', example: 'const ids = await sol.cpm.critical();', ...RO }),

  m('changes.propose', { args: [a('changeSet', 'ChangeSet')], returns: 'Proposal', scope: 'schedule:propose', via: 'scheduleApi.propose', summary: 'Hand a change set to the planner with its impact on the finish; nothing is written until they accept. New activities (insert_activity, at most 50 and 200 links) and progress (at most 500 rows, no date after asOf, complete activities locked) go in a change set of their own.', example: 'await sol.changes.propose({ label: "Longer pour", edits: [{ activityId: "A12", field: "duration", after: 8 }] });', ...RO }),
  m('changes.transaction', { args: [a('label', 'string'), a('fn', '(tx: Tx) => Promise<void> | void')], returns: 'CommitResult', scope: 'schedule:write', via: 'makeApi.commit', summary: 'Edit a copy through tx; when the callback returns, the whole copy is one api.commit (one undo step). Nothing is written if it throws.', example: 'await sol.changes.transaction("Tag trades", async (tx) => { tx.fields.set("A12", "TRADE", "Concrete"); });' }),

  m('engine.recalc', { returns: 'Cpm', scope: 'engine:run', via: 'scheduleApi.cpm', summary: 'Solve the CPM of a copy of the open version (the plan on screen is untouched).', example: 'const c = await sol.engine.recalc();', ...RO }),
  m('engine.level', { args: [a('opts', '{ rule?: "LST" | "LFT" | "SLK" | "ES" | "MTS" }', true)], returns: 'LevelResult', scope: 'engine:run', via: 'scheduleApi.level', summary: 'Resource-level a copy with AIRL on a priority rule; the finish and the dates.', example: 'const l = await sol.engine.level({ rule: "LST" });', ...RO }),
  m('engine.solve', { args: [a('opts', '{ engine?: "auto" | "rcpsp-dbga" | "rcpsp-rl" | "jsp-tabu" | "airl", schedules?: number, seed?: number }', true)], returns: 'AutoSolveResult', scope: 'engine:run', via: 'engineApi.solveAuto', summary: 'Auto-select the best engine (rcpsp-dbga, rcpsp-rl, jsp-tabu, or day-grid airl-opt) and return a certificate-verified schedule.', example: 'const s = await sol.engine.solve({ engine: "auto", schedules: 2000 });', ...RO }),
  m('engine.solveAuto', { args: [a('opts', '{ engine?: "auto" | "rcpsp-dbga" | "rcpsp-rl" | "jsp-tabu" | "airl", schedules?: number, seed?: number }', true)], returns: 'AutoSolveResult', scope: 'engine:run', via: 'engineApi.solveAuto', summary: 'Run solve_auto (rcpsp-dbga, rcpsp-rl, jsp-tabu, or day-grid airl-opt) with O(1) zero-demand CPM short-circuit and verification certificate.', example: 'const s = await sol.engine.solveAuto({ engine: "auto", schedules: 2000 });', ...RO }),
  m('engine.drag', { args: [a('ids', 'string[]', true)], returns: 'DragRow[]', scope: 'engine:run', via: 'scheduleApi.drag', summary: 'Critical path drag per activity (the Drag Lab table).', example: 'const d = await sol.engine.drag(["A12"]);', ...RO }),
  m('engine.risk', { args: [a('opts', '{ iterations?: number, seed?: number }', true)], returns: 'RiskResult', scope: 'engine:run', via: 'module:../analysis/risk/mc.js#simulate', summary: 'Monte Carlo on a copy with a seed: P50 / P80 / P90 finish. Same seed, same numbers.', example: 'const r = await sol.engine.risk({ iterations: 500, seed: 7 });', ...RO }),
  m('engine.dcma', { returns: 'DcmaResult', scope: 'engine:run', via: 'module:../agent/dcma.js#runHealth', summary: 'The 13 DCMA checks and the health score of the open version.', example: 'const h = await sol.engine.dcma();', ...RO }),
  m('value.evaluate', { args: [a('opts', '{ projection?: "client" | "contractor" | "joint", valuePerDay?: number, iterations?: number, seed?: number }', true)], returns: 'object', scope: 'engine:run', via: 'module:../analysis/value/valueFunction.js#evaluateProjectValue', summary: 'Evaluate Client NPV, Contractor Margin, Joint Value, and seeded E[V] / P(target) on a copy.', example: 'const v = await sol.value.evaluate({ projection: "joint" });', ...RO }),
  m('value.pdrag', { args: [a('opts', '{ valuePerDay?: number, criticalOnly?: boolean }', true)], returns: 'object', scope: 'engine:run', via: 'module:../analysis/value/valueFunction.js#computeActivityValueImpact', summary: 'Probabilistic DRAG (pDRAG = CI x DRAG), value impact dV, and activity buffer hours on a copy.', example: 'const p = await sol.value.pdrag({ criticalOnly: true });', ...RO }),
  m('value.whatifRank', { args: [a('opts', '{ dryRun?: boolean, schedules?: number, seed?: number }', true)], returns: 'object', scope: 'schedule:propose', via: 'module:../analysis/value/valueFunction.js#optimizeValue', summary: 'Rank counterfactual recovery branches by Expected Value E[V] with 6-bar waterfalls; propose-only.', example: 'const r = await sol.value.whatifRank({ dryRun: true });', ...RO }),
  m('sdpm.feverStatus', { args: [a('opts', '{ targetConfidence?: number, iterations?: number, seed?: number }', true)], returns: 'object', scope: 'engine:run', via: 'module:../analysis/value/valueFunction.js#computeSdpmLifecycleState', summary: 'SDPM buffer consumption, fever zone, and target success probabilities P(T <= T*) on a copy.', example: 'const f = await sol.sdpm.feverStatus({ targetConfidence: 0.75 });', ...RO }),

  m('cmd.run', { args: [a('name', 'string'), a('args', 'string[]', true), a('opts', '{ dryRun?: boolean }', true)], returns: 'CmdResult', scope: 'schedule:read', writeScope: 'schedule:write', via: 'scriptApi.command', summary: 'Run one registry command on a copy. A writer with schedule:write and dryRun false commits the result as one undo step.', example: 'const r = await sol.cmd.run("PROJCALCSCHED");', mcp: false }),
  m('cmd.script', { args: [a('text', 'string'), a('opts', '{ dryRun?: boolean }', true)], returns: 'CmdResult', scope: 'schedule:read', writeScope: 'schedule:write', via: 'scriptApi.run', summary: 'Run a Spider script (F71 language) on a copy; same exit codes and log as F71.', example: 'const r = await sol.cmd.script("PROJCALCSCHED\\n", { dryRun: true });', mcp: false }),
  m('cmd.list', { args: [a('prefix', 'string', true)], returns: 'CmdEntry[]', scope: 'schedule:read', via: 'cmdRegistry.registry', summary: 'The command registry: name, group, minRole, effect, status, signature.', example: 'const cmds = await sol.cmd.list("PROJCALC");', ...RO }),

  m('selection.get', { returns: 'string[]', scope: 'schedule:read', via: 'makeApi.selection', summary: 'Selected activity ids (Gantt / Data selection).', example: 'const ids = await sol.selection.get();', ...RO }),
  m('selection.set', { args: [a('ids', 'string[]')], returns: 'string[]', scope: 'schedule:read', via: 'makeApi.select', summary: 'Select activities (unknown ids are dropped); returns the selection.', example: 'await sol.selection.set(["A12"]);' }),

  m('dates.addWorkdays', { args: [a('date', 'string'), a('n', 'number'), a('calendar', 'string', true)], returns: 'string', scope: 'schedule:read', via: 'module:../engine/engine.js#addWork', summary: 'The ISO date n working days after date on a calendar (default: the project calendar).', example: 'const d = await sol.dates.addWorkdays("2024-07-15", 10);', ...RO }),
  m('dates.workingTime', { args: [a('from', 'string'), a('to', 'string'), a('calendar', 'string', true)], returns: 'number', scope: 'schedule:read', via: 'scheduleApi.wdBetween', summary: 'Working days between two ISO dates on a calendar.', example: 'const n = await sol.dates.workingTime("2024-07-15", "2024-08-15");', ...RO }),
  m('dates.format', { args: [a('date', 'string'), a('unit', '"date" | "day" | "wd"', true)], returns: 'string', scope: 'schedule:read', via: 'module:../workspace/logic/projectProps.js#dayOf', summary: 'An ISO date as the ISO date ("date"), the project day number ("day", day 0 = project start) or the working day number on the project calendar ("wd").', example: 'const s = await sol.dates.format("2024-07-22", "wd");', ...RO }),

  m('views.gantt.layouts', { returns: 'Layout[]', scope: 'ui:views', via: 'module:../analysis/gantt/layouts.ts#listLayouts', summary: 'Gantt layouts this user may apply (built-in, shared, own).', example: 'const ls = await sol.views.gantt.layouts();', ...RO }),
  m('views.gantt.apply', { args: [a('layout', 'string')], returns: 'boolean', scope: 'ui:views', via: 'module:../state/ganttLayouts.ts#ganttLayoutActions', summary: 'Apply a Gantt layout by id.', example: 'await sol.views.gantt.apply("builtin:critical");' }),
  m('views.filters.apply', { args: [a('filter', '{ ids?: string[], text?: string } | null')], returns: 'number', scope: 'ui:views', via: 'makeApi.select', summary: 'Show the matching activities as the selection (null clears); returns how many match.', example: 'await sol.views.filters.apply({ text: "pour" });' }),

  m('reports.list', { returns: 'ReportInfo[]', scope: 'reports:read', via: 'module:../workspace/logic/reportsMenu.js#REPORTS_MENU', summary: 'The reports of the Reports menu: id, name, group.', example: 'const rs = await sol.reports.list();', ...RO }),
  m('reports.run', { args: [a('id', 'string'), a('params', 'object', true)], returns: 'boolean', scope: 'reports:read', via: 'module:../workspace/logic/reportsMenu.js#REPORTS_MENU', summary: 'Open a report of the Reports menu by id (its window or view).', example: 'await sol.reports.run("g_gantt");' }),
  m('reports.addLayout', { args: [a('def', '{ id: string, name: string, columns: string[] }')], returns: 'ReportInfo', scope: 'reports:write', via: 'makeApi.setExt', summary: 'Add a report layout to the project (kept with the version, tagged with the extension key).', example: 'await sol.reports.addLayout({ id: "lookahead", name: "Look-ahead", columns: ["Code", "Name", "Start"] });' }),

  m('files.download', { args: [a('file', '{ name: string, mime?: string, data: string | Uint8Array }')], returns: 'boolean', scope: 'files:export', via: 'module:../util/download.js#downloadFile', summary: 'Save a file on the user\'s computer (the browser download; the export stamp is added).', example: 'await sol.files.download({ name: "lookahead.csv", mime: "text/csv", data: csv });' }),
  m('files.pick', { args: [a('opts', '{ accept?: string }', true)], returns: '{ name: string, data: Uint8Array } | null', scope: 'files:import', via: 'host.filePicker', summary: 'Let the user pick one file; null when they cancel.', example: 'const f = await sol.files.pick({ accept: ".csv" });' }),

  ...['device', 'user', 'org', 'project'].flatMap(tier => [
    m('storage.' + tier + '.get', { args: [a('key', 'string')], returns: 'unknown', scope: 'storage:' + tier, via: tier === 'project' ? 'makeApi.ext' : 'makeApi.prefs', summary: 'Read a value of the ' + tier + ' store (null when absent).', example: 'const v = await sol.storage.' + tier + '.get("filter");' }),
    m('storage.' + tier + '.set', { args: [a('key', 'string'), a('value', 'unknown')], returns: 'boolean', scope: 'storage:' + tier, via: tier === 'project' ? 'makeApi.setExt' : 'makeApi.prefs', summary: 'Write a JSON value (64 KB a key; QUOTA_EXCEEDED above).' + (tier === 'project' ? ' Saved with the version, one undo step.' : ''), example: 'await sol.storage.' + tier + '.set("filter", { trade: "Concrete" });' }),
    m('storage.' + tier + '.remove', { args: [a('key', 'string')], returns: 'boolean', scope: 'storage:' + tier, via: tier === 'project' ? 'makeApi.setExt' : 'makeApi.prefs', summary: 'Remove a key of the ' + tier + ' store.', example: 'await sol.storage.' + tier + '.remove("filter");' }),
    m('storage.' + tier + '.keys', { returns: 'string[]', scope: 'storage:' + tier, via: tier === 'project' ? 'makeApi.ext' : 'makeApi.prefs', summary: 'The keys this extension keeps in the ' + tier + ' store.', example: 'const ks = await sol.storage.' + tier + '.keys();' }),
  ]),
  m('storage.collection', { args: [a('name', 'string')], returns: 'Collection', scope: 'storage:device', via: 'makeApi.prefs', summary: 'A named collection of records on this device (insert, get, update, remove, find).', example: 'const notes = sol.storage.collection("notes"); await notes.insert({ text: "hi" });' }),

  m('ui.toast', { args: [a('text', 'string')], returns: 'boolean', scope: 'ui:dialogs', via: 'makeApi.toast', summary: 'A short message at the bottom of the screen.', example: 'await sol.ui.toast("Done");' }),
  m('ui.confirm', { args: [a('text', 'string')], returns: 'boolean', scope: 'ui:dialogs', via: 'host.confirm', summary: 'Ask yes / no; true on yes.', example: 'if (await sol.ui.confirm("Tag 12 activities?")) { /* ... */ }' }),
  m('ui.prompt', { args: [a('opts', '{ title: string, fields: PromptField[] }')], returns: 'object | null', scope: 'ui:dialogs', via: 'host.prompt', summary: 'Ask for values (text, number, select); null on cancel.', example: 'const v = await sol.ui.prompt({ title: "Weeks", fields: [{ key: "n", label: "Weeks", type: "number", value: 3 }] });' }),
  m('ui.openWindow', { args: [a('id', 'string'), a('props', 'object', true)], returns: 'boolean', scope: 'ui:dialogs', via: 'makeApi.open', summary: 'Open a window: one of this extension ("board") or an app screen ("F03").', example: 'await sol.ui.openWindow("board");' }),
  m('ui.openPanel', { args: [a('id', 'string'), a('props', 'object', true)], returns: 'boolean', scope: 'ui:dialogs', via: 'makeApi.open', summary: 'Open a window docked on the right.', example: 'await sol.ui.openPanel("board");' }),
  m('ui.navigate', { args: [a('tab', 'string')], returns: 'boolean', scope: 'ui:dialogs', via: 'makeApi.goTab', summary: 'Switch the main view (gantt, dash, data, ...).', example: 'await sol.ui.navigate("gantt");' }),
  m('ui.badge', { args: [a('text', 'string | null')], returns: 'boolean', scope: 'ui:dialogs', via: 'module:../workspace/registry.js#registerRuntime', summary: 'A short badge on this extension\'s windows in the palette and Project Window (null clears).', example: 'await sol.ui.badge("3");' }),

  m('agent.ask', { args: [a('text', 'string')], returns: '{ text: string }', scope: 'agent:ask', via: 'module:../agent/agent.js#matchQuery', summary: 'Ask the scheduling agent a question about the open plan; an answer, never an edit.', example: 'const a = await sol.agent.ask("What is the critical path?");', ...RO }),
  m('agent.tools', { returns: '{ name: string, tier: string }[]', scope: 'agent:ask', via: 'module:../agent/tiers.ts#TOOL_TIER', summary: 'The tools of the chat agent and their approval tier.', example: 'const t = await sol.agent.tools();', ...RO }),

  m('community.compose', { args: [a('post', '{ channel: string, title: string, body: string, repro?: boolean }')], returns: 'boolean', scope: 'community:compose', via: 'makeApi.open', summary: 'Open the Community composer prefilled; the user previews and sends. Never posts by itself.', example: 'await sol.community.compose({ channel: "cpm-qa", title: "Float on SF links", body: "..." });' }),
]);

export const TX_METHODS: Record<string, SchemaMethodRow> = Object.fromEntries([
  m('tx.fields.set', { args: [a('id', 'string'), a('key', 'string'), a('value', 'unknown')], returns: 'void', via: 'module:../workspace/logic/userFields.js#extOf', summary: 'Set a user field value of an activity (the field must exist).', example: 'tx.fields.set("A12", "TRADE", "Concrete");' }),
  m('tx.activities.update', { args: [a('id', 'string'), a('patch', 'ActivityPatch')], returns: 'void', via: 'makeApi.commit', summary: 'Change name, duration, calendar, WBS, codes or demands of an activity.', example: 'tx.activities.update("A12", { dur: 8 });' }),
  m('tx.links.add', { args: [a('link', '{ from: string, to: string, type?: "FS" | "SS" | "FF" | "SF", lag?: number }')], returns: 'void', via: 'makeApi.commit', summary: 'Add a logic link (no duplicates, no self link).', example: 'tx.links.add({ from: "A11", to: "A13", type: "FS", lag: 2 });' }),
  m('tx.links.remove', { args: [a('id', 'string')], returns: 'void', via: 'makeApi.commit', summary: 'Remove the link "<pred>-><succ>".', example: 'tx.links.remove("A11->A12");' }),
]);

export const COLLECTION_METHODS: Record<string, SchemaMethodRow> = Object.fromEntries([
  m('collection.insert', { args: [a('doc', 'object')], returns: '{ id: string }', summary: 'Insert a record; returns its id.', example: 'const { id } = await col.insert({ text: "hi" });' }),
  m('collection.get', { args: [a('id', 'string')], returns: 'object | null', summary: 'One record by id.', example: 'const doc = await col.get(id);' }),
  m('collection.update', { args: [a('id', 'string'), a('patch', 'object')], returns: 'boolean', summary: 'Merge fields into a record.', example: 'await col.update(id, { done: true });' }),
  m('collection.remove', { args: [a('id', 'string')], returns: 'boolean', summary: 'Remove a record.', example: 'await col.remove(id);' }),
  m('collection.find', { args: [a('where', 'object', true)], returns: 'object[]', summary: 'Records whose fields equal every field of where.', example: 'const open = await col.find({ done: false });' }),
]);

export const EVENTS = ['selection.changed', 'project.opened', 'cpm.solved', 'plan.levelled', 'data.changed', 'theme.changed', 'placement.invoked', 'view.changed'];
export const ERROR_CODES = ['SCOPE_DENIED', 'ROLE_DENIED', 'NOT_FOUND', 'VALIDATION', 'CONFLICT', 'VIEWER', 'READ_ONLY_PROJECT', 'RATE_LIMITED', 'TIMEOUT', 'QUOTA_EXCEEDED', 'INTERNAL'];

const TYPES_DTS = `interface Context { app: 'solvarium'; extension: { key: string; version: string }; project: { key: string; name: string } | null; view: string; selection: string[]; role: 'viewer' | 'planner' | 'admin'; profile: 'day' | 'spider' | 'p6'; locale: string; unit: 'wd' | 'd'; args: object }
interface ProjectInfo { key: string; name: string; startDate: string; dataDate: string; activities: number; resources: number; unit: 'wd' | 'd'; version: string | null }
interface VersionInfo { id: string; label: string; cutoffDate: string; current: boolean }
interface Activity { id: string; name: string; dur: number; wbs: string; cal: string; codes: string[]; req: Record<string, number>; preds: { id: string; type: string; lag: number }[]; milestone: boolean }
interface ActivityQuery { ids?: string[]; wbs?: string; text?: string; critical?: boolean }
interface ActivityPatch { name?: string; dur?: number; cal?: string; wbs?: string; codes?: string[]; req?: Record<string, number> }
interface Link { id: string; from: string; to: string; type: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }
interface Resource { id: string; name: string; cap: number; rate: number; activities: string[] }
interface Calendar { id: string; name: string; week: number[]; exceptions: string[] }
interface Code { code: string; activities: string[] }
interface Field { code: string; name: string; type: string }
interface FieldValues extends Field { values: Record<string, unknown> }
interface Cpm { ok: boolean; finish: number; finishDate: string; unit: 'wd' | 'd'; profile: string; activities: { id: string; es: number; ef: number; ls: number; lf: number; tf: number; critical: boolean; start: string; finish: string }[] }
interface FloatRow { id: string; tf: number; critical: boolean }
interface Edit { activityId: string; field: 'duration' | 'lag_after' | 'lag_before' | 'add_predecessor' | 'constraint' | 'resource' | 'insert_activity' | 'progress'; after: unknown; relatedId?: string; linkType?: string; lag?: number }
interface ChangeSet { label: string; edits: Edit[]; asOf?: string } // insert_activity { name, dur, preds?, succs? } and progress { pct?, actStart?, actFinish? } (asOf = data date) are one change set of their own
interface Proposal { proposed: true; id: string; impact: object | null }
interface CommitResult { ok: boolean; error?: string }
interface Tx { fields: { set(id: string, key: string, value: unknown): void }; activities: { update(id: string, patch: ActivityPatch): void }; links: { add(link: { from: string; to: string; type?: string; lag?: number }): void; remove(id: string): void } }
interface LevelResult { ok: boolean; finish: number; rule: string; activities: { id: string; start: number; finish: number }[] }
interface AutoSolveResult { ok: boolean; engine: string; reason: string; verified: boolean; zeroDemand: boolean; finish: number; lowerBound: number; cpm: number; provenOptimal: boolean; schedules: number; schedulesToBest: number; features: object; order: string[]; activities: { id: string; start: number; finish: number }[] }
interface DragRow { id: string; name: string; drag: number }
interface RiskResult { iterations: number; seed: number; p50: number; p80: number; p90: number; deterministic: number }
interface DcmaResult { score: number; checks: { id: string; name: string; pass: boolean; value: number | null; ids: string[] }[] }
interface CmdResult { exit: 0 | 1 | 2; log: string[]; committed: boolean; dryRun: boolean }
interface CmdEntry { name: string; group: string; minRole: string; effect: 'read' | 'write' | 'admin'; status: string; signature: string }
interface Layout { id: string; name: string; scope: string; builtin: boolean }
interface ReportInfo { id: string; name: string; group: string }
interface PromptField { key: string; label: string; type?: 'text' | 'number' | 'select'; value?: unknown; options?: string[] }
interface Collection { insert(doc: object): Promise<{ id: string }>; get(id: string): Promise<object | null>; update(id: string, patch: object): Promise<boolean>; remove(id: string): Promise<boolean>; find(where?: object): Promise<object[]> }
interface SolError extends Error { code: ${ERROR_CODES.map(c => "'" + c + "'").join(' | ')} }`;

const tsType = (t: string): string => (t === 'string[]' ? 'string[]' : t);
const sig = (row: SchemaMethodRow): string => '(' + row.args.map((x) => x.name + (x.optional ? '?' : '') + ': ' + tsType(x.type)).join(', ') + ')';

/** The editor types (sol.d.ts): one nested namespace object per dotted prefix. */
export function solDts(): string {
  const tree: Record<string, any> = {};
  for (const [key, row] of Object.entries(METHODS)) {
    const parts = key.split('.'); let n: Record<string, any> = tree;
    for (const p of parts.slice(0, -1)) n = n[p] = n[p] || {};
    n[parts.at(-1)!] = row;
  }
  const out = (node: Record<string, any>, ind: string): string => Object.entries(node).map(([k, v]) => (typeof v.summary === 'string'
    ? ind + '/** ' + v.summary + (v.scope ? ' Scope: ' + v.scope + (v.writeScope ? ' (writers: ' + v.writeScope + ')' : '') + '.' : '') + ' */\n' + ind + k + sig(v) + ': ' + (k === 'collection' && v.ns === 'storage' ? v.returns : 'Promise<' + v.returns + '>') + ';'
    : ind + k + ': {\n' + out(v, ind + '  ') + '\n' + ind + '};')).join('\n');
  return '// sol.d.ts: generated from app/src/plugins/schema.js. Do not edit.\n' + TYPES_DTS + '\ntype SolEvent = ' + EVENTS.map((e) => "'" + e + "'").join(' | ') + ';\ndeclare const sol: {\n'
    + out(tree, '  ') + '\n  /** Subscribe to a host event; returns the unsubscribe function. */\n  on(event: SolEvent, fn: (payload: object) => void): () => void;\n  /** The theme tokens of the app (colours, fonts). */\n  theme: Record<string, string>;\n};\n';
}

/** Copy AI context: the rules, every method with its scope and an example, the events and the error codes; plus the files given. */
export function aiGuide({ files = null, manifest = null }: { files?: Record<string, string | Uint8Array> | null; manifest?: Record<string, any> | null } = {}): string {
  const lines = ['# Solvarium extension API (sol.*)', '',
    'You are writing a Solvarium extension. Code runs in a sandbox (a frame with no network, no storage, no parent page; or a worker). It reaches the app only through `sol`, and every call is async.',
    'Rules: ask only for the scopes the code uses; a write is one `sol.changes.transaction` (one undo step) or a `sol.changes.propose` the planner accepts; never compute schedule dates yourself, read `sol.cpm`; engine.js and the Spider math are never changed by an extension.',
    'Errors reject with `{ code, message }`, code one of: ' + ERROR_CODES.join(', ') + '.', '', '## Methods', ''];
  const row = (k: string, r: SchemaMethodRow) => '- `sol.' + k + sig(r) + '` -> `' + r.returns + '`' + (r.scope ? ' (scope `' + r.scope + '`' + (r.writeScope ? ', writers `' + r.writeScope + '`' : '') + ')' : '') + ': ' + r.summary + '\n  Example: `' + r.example + '`';
  for (const [k, r] of Object.entries(METHODS)) lines.push(row(k, r));
  lines.push('', '## changes.transaction: the tx object', '');
  for (const [k, r] of Object.entries(TX_METHODS)) lines.push('- `' + k + sig(r) + '`: ' + r.summary + '\n  Example: `' + r.example + '`');
  lines.push('', '## storage.collection(name): the handle', '');
  for (const [k, r] of Object.entries(COLLECTION_METHODS)) lines.push('- `' + k.replace('collection.', 'col.') + sig(r) + '` -> `' + r.returns + '`: ' + r.summary + '\n  Example: `' + r.example + '`');
  lines.push('', '## Events (sol.on)', '', EVENTS.map((e) => '`' + e + '`').join(', '), '', '## Scopes', '');
  const enStrings = (PLG as Record<string, Record<string, string>>).en;
  for (const s of SCOPES) lines.push('- `' + s + '` (' + scopeTier(s) + '): ' + enStrings[scopeKey(s)]);
  if (manifest) lines.push('', '## This extension (solvarium-extension.json)', '', '```json', JSON.stringify(manifest, null, 2), '```');
  if (files) for (const [p, text] of Object.entries(files)) lines.push('', '## File ' + p, '', '```', typeof text === 'string' ? text : new TextDecoder().decode(text), '```');
  return lines.join('\n') + '\n';
}

const jsonType = (t: string) => {
  if (t === 'string' || /^"[^"]+"( \| "[^"]+")*$/.test(t)) return { type: 'string' };
  if (t === 'number') return { type: 'number' };
  if (t === 'boolean') return { type: 'boolean' };
  if (t.endsWith('[]')) return { type: 'array', items: t === 'string[]' ? { type: 'string' } : { type: 'object' } };
  return { type: 'object' };
};
const outputSchema = (returns: string) => {
  const t = String(returns || 'object');
  if (t === 'string' || t === 'boolean' || t === 'number') return { type: t };
  if (t === 'string[]') return { type: 'array', items: { type: 'string' } };
  if (t.endsWith('[]')) return { type: 'array', items: { type: 'object', description: t.slice(0, -2) } };
  return { type: 'object', description: t };
};
const titleOf = (key: string, summary: string) => {
  const s = String(summary || key).replace(/\s+/g, ' ').trim();
  const cut = s.split('. ')[0];
  return cut.length > 72 ? cut.slice(0, 69).trimEnd() + '...' : cut;
};
const annOf = (r: SchemaMethodRow) => (r.scope === 'schedule:propose'
  ? { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  : { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
/** MCP tools: the reads, engine runs and propose (rows marked mcp). No write, no UI, no file, no deploy tool. */
export function mcpTools() {
  return Object.entries(METHODS).filter(([, r]) => r.mcp).map(([k, r]) => ({
    name: 'sol_' + k.replace(/\./g, '_'),
    title: titleOf(k, r.summary),
    description: r.summary + (r.scope ? ' Needs ' + r.scope + '.' : ''),
    inputSchema: { type: 'object', properties: Object.fromEntries(r.args.filter((x) => !x.type.startsWith('(')).map((x) => [x.name, jsonType(x.type)])), required: r.args.filter((x) => !x.optional).map((x) => x.name), additionalProperties: false },
    outputSchema: outputSchema(r.returns),
    annotations: annOf(r),
  }));
}

const scopeKey = (s: string) => 'ws.plg.sc_' + s.replace(':', '_'); // i18n key shape ws.<area>.<slug>
/** The install dialog's plain-language list of what the extension may do. Unknown scopes are skipped (the validator refuses them first). */
export function scopeText(scopes: string[] | null | undefined, lang = 'en'): Array<{ scope: string; tier: string; text: string }> {
  const plgMap = PLG as Record<string, Record<string, string>>;
  const t = plgMap[lang] || plgMap.en;
  const conn = (s: string) => (t['ws.plg.sc_connector'] || plgMap.en['ws.plg.sc_connector']).replace('{name}', s.slice(11)); // PLG-063 connectors:<name>
  return (scopes || []).filter((s) => SCOPES.includes(s) || isConnectorScope(s)).map((s) => ({ scope: s, tier: scopeTier(s), text: isConnectorScope(s) ? conn(s) : t[scopeKey(s)] || plgMap.en[scopeKey(s)] }));
}
