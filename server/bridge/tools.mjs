// Solvarium bridge tools (BRG-2..4, BRG-9): projects, schedule analysis, change sets, chart items for yraverageMilestone.
// Every tool runs the same engine and readers as the app (app/src/...), on a project staged in the bridge workspace (core.mjs workspace()).
// A staged project is a record { name, format, startDate, dataDate, created, parent, note, order, project: serializeProject text }.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as E from '../../app/src/engine/engine.js';
import { hasResourceDemand } from '../../app/src/engine/resourceDemand.js';
import { engineApi } from '../../app/src/engine/engineApi.js';
import { validateProject, issueText } from '../../app/src/engine/validate.js';
import { readSchedule } from '../../app/src/io/readSchedule.js';
import { projectToXER, parseXER, diffProjects } from '../../app/src/io/xer.js';
import { writeMSPXML } from '../../app/src/io/mspxml.js';
import { projectToGanttWorkbook, addDays, daysBetween } from '../../app/src/io/xlsxGantt.js';
import { serializeProject, reviveProject } from '../../app/src/projects/store.js';
import { applyEdits, resolveEditIntent } from '../../app/src/agent/agent.js';
import { runHealth, dcmaSummary, dcmaHealthScore, buildHealthReportMd } from '../../app/src/agent/dcma.js';
import { DEFAULT_SCHEME } from '../../app/src/analysis/quality/metrics.js';
import { simulate } from '../../app/src/analysis/risk/mc.js';
import { percentiles } from '../../app/src/analysis/risk/sensitivity.js';
import { wbsPathName } from '../../app/src/workspace/logic/scenarioOps.js';
import { PACK_TEMPLATES, PACK_CATEGORIES, fillTemplate } from '../../app/src/agent/templatePack.js';
import { createMcp, mcpCaller } from '../../app/src/plugins/mcp.js';
import { stubApp } from '../../app/src/plugins/testKit.js';
import { fail, REPO, APP, BRIDGE_VERSION } from './core.mjs';
import { offshoreCampaign } from './offshore.mjs';

export { E };
export const DEFAULT_START = '2024-07-15', MAX_ACTIVITIES = 20000, MAX_TEXT = 30e6, MAX_INLINE = 8e6;
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

// ---- schema builders (plain JSON Schema; additionalProperties false on every input object)
export const obj = (properties, required = [], extra = {}) => ({ type: 'object', properties, required, additionalProperties: false, ...extra });
export const out = (properties, required = []) => ({ type: 'object', properties, required });
export const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
export const int = (description, extra = {}) => ({ type: 'integer', description, ...extra });
export const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
export const bool = (description, dflt) => ({ type: 'boolean', description, ...(dflt === undefined ? {} : { default: dflt }) });
export const arr = (items, description, extra = {}) => ({ type: 'array', items, description, ...extra });
export const date = d => str(d, { format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
export const PROJECT = str('Staged project id (from solv.project.import or solv.project.list), like p-1a2b3c4d', { pattern: '^p-[0-9a-f]{8}$' });
export const ENGINE = { type: 'string', enum: ['cpm', 'airl'], default: 'cpm', description: 'cpm = time analysis without resource limits; airl = resource-levelled plan (AIRL, the stored order of the project or the LST rule)' };
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const STAGE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }; // writes only inside the bridge workspace
export const ann = { RO, STAGE };
const SUMMARY = out({ id: str('project id'), name: str('name'), format: str('source format'), activities: int('activity count'), resources: int('resource count'), startDate: date('day 0 of the day grid'), dataDate: { type: ['string', 'null'] }, created: str('ISO time staged'), parent: { type: ['string', 'null'] }, note: { type: ['string', 'null'] } }, ['id', 'name', 'activities', 'startDate']);
export const PLAN = out({ engine: str('cpm or airl'), makespan: int('calendar days from day 0 to the finish'), workingDays: int('working days'), start: date('day 0'), finish: date('last day of work') }, ['engine', 'makespan', 'finish']);

// ---- staged projects
export const dateOf = (rec, day) => addDays(rec.startDate, day);
export const finishOf = (rec, makespan) => addDays(rec.startDate, Math.max(0, makespan - 1));
export function summary(id, rec) {
  const p = JSON.parse(rec.project);
  return { id, name: rec.name, format: rec.format, activities: p.activities.length, resources: (p.resources || []).length, startDate: rec.startDate, dataDate: rec.dataDate || null, created: rec.created, parent: rec.parent || null, note: rec.note || null };
}
export function load(ws, id) { const rec = ws.load(id); return { rec, p: reviveProject(E, rec.project) }; }
export function check(p) {
  if (!p || !Array.isArray(p.activities) || !p.activities.length) fail('invalid_input', 'the file holds no activity');
  if (p.activities.length > MAX_ACTIVITIES) fail('invalid_input', 'at most ' + MAX_ACTIVITIES + ' activities');
  const v = validateProject(p);
  if (!v.ok) fail('invalid_input', 'the project is not valid: ' + issueText(v.errors, 3, v.nErrors));
  return p;
}
export function stage(ws, p, fields) {
  check(p);
  const id = ws.newId('p'), rec = { created: new Date().toISOString(), format: 'json', startDate: DEFAULT_START, dataDate: null, parent: null, note: null, ...fields, project: serializeProject(p) };
  ws.save(id, rec);
  return { id, rec };
}
/** The plan of a staged project: CPM, or AIRL in the stored order (solv.schedule.optimize save) or the LST rule. */
export function plan(p, engine = 'cpm', rec = {}) {
  let res;
  if (engine === 'airl') {
    const ids = new Set(p.activities.map(a => a.id)), o = rec.order && rec.order.length === ids.size && rec.order.every(x => ids.has(x)) ? rec.order : E.makeOrder(p, 'LST');
    res = E.airl(p, o);
  } else res = E.solveCPM(p);
  if (!res || res.ok === false) fail('invalid_input', 'the schedule does not solve (' + ((res && (res.error || res.reason)) || 'no result') + ')');
  return res;
}
export const planOut = (rec, res, engine) => ({ engine, makespan: res.makespan, workingDays: res.makespanWd ?? null, start: rec.startDate, finish: finishOf(rec, res.makespan) });

// ---- datasets the bridge ships (no client data)
export const DATASETS = {
  construction: { title: 'Construction demo: 30 activities, 6 crews, 5-day calendar', build: () => E.buildConstruction() },
  j30: { title: 'PSPLIB j301_1: 32 jobs, 4 resources (CPM 38, optimum 43)', build: () => E.buildJ30() },
  j120: { title: 'PSPLIB j120 instance: 122 jobs, 4 resources', build: () => E.buildJ120() },
  j12051_2: { title: 'PSPLIB j12051_2: stored order replays to 227 d', build: () => E.buildFromSMText(readFileSync(join(REPO, 'app/public/uploads/j12051_2.sm'), 'utf8'), 'j12051_2.sm') },
  offshore: { title: 'Synthetic offshore installation campaign: heavy-lift, construction-support and diving vessels, barges, three platforms', build: () => offshoreCampaign(), startDate: '2027-01-04' },
};

function readBytes(bytes, name, startDate) {
  let r;
  try { r = readSchedule(bytes, name); } catch (e) { fail('invalid_input', 'could not read ' + name + ': ' + e.message); }
  if (r.kind === 'SM') return { p: E.buildFromSMText(r.text, name), format: 'sm', startDate: startDate || DEFAULT_START, dataDate: null };
  const m = r.meta || {}, iso = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
  return { p: r.project, format: String(r.kind || 'file').toLowerCase(), startDate: startDate || iso(m.day0) || iso(m.planStart) || iso(r.project && r.project.startDate) || DEFAULT_START, dataDate: iso(m.dataDate) };
}

const mcpFor = (p, rec) => {
  const app = stubApp(p, E); app.state.startDate = rec.startDate; app.state.role = 'viewer';
  return createMcp({ call: mcpCaller(app, { name: 'solv-bridge', readOnly: true }), readOnly: true, name: 'solv-bridge' });
};
const cachedMethods = (() => { let list = null; return () => (list ||= mcpFor(E.buildConstruction(), { startDate: DEFAULT_START }).tools().map(t => ({ name: t.name, description: t.description }))); })();
let bridgeWasmReady = null;
export function ensureBridgeWasm() {
  if (bridgeWasmReady) return bridgeWasmReady;
  const pkg = join(REPO, 'app/src/engine/wasm/pkg'), jsPath = join(pkg, 'solvarium_wasm.js'), wasmPath = join(pkg, 'solvarium_wasm_bg.wasm');
  if (!existsSync(jsPath) || !existsSync(wasmPath)) return Promise.resolve(false);
  bridgeWasmReady = import(pathToFileURL(jsPath).href).then(async (mod) => {
    if (typeof mod.initSync === 'function') mod.initSync({ module: readFileSync(wasmPath) });
    await engineApi.load(mod);
    return true;
  }).catch(() => false);
  return bridgeWasmReady;
}

// ---- edits: structured changes or plain words, turned into the agent's edit rows and applied with applyEdits (same path as a chat proposal)
export const CHANGE = obj({
  text: str('Plain words, as in the chat: "add 5 days to Hook-up A", "reduce all #Piling durations by 10%", "set crew LAB to 4 on A12"', { maxLength: 500 }),
  activity: str('Activity id'),
  activities: arr({ type: 'string' }, 'Activity ids', { maxItems: 5000 }),
  wbs: str('Every activity of this WBS (and the WBS below it)'),
  field: { type: 'string', enum: ['duration', 'lag', 'predecessor', 'resource', 'constraint'], description: 'What changes' },
  op: { type: 'string', enum: ['set', 'add', 'multiply'], default: 'set', description: 'duration / lag / resource: set the value, add to it, or multiply it' },
  value: num('Days for duration and lag; units per day for resource; lag of a new predecessor'),
  related: str('lag: the predecessor id; predecessor: the new predecessor id; resource: the resource id'),
  linkType: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'], default: 'FS' },
  constraint: { type: 'string', enum: ['SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO', 'none'], description: 'constraint: its type (none removes the constraints)' },
  date: date('constraint: its date'),
});
export function toEdits(p, rec, changes) {
  const byId = new Map(p.activities.map(a => [a.id, a])), edits = [];
  for (const [i, c] of changes.entries()) {
    const at = 'changes[' + i + ']';
    if (c.text) {
      const r = resolveEditIntent(p, c.text, null, null, { startDate: rec.startDate });
      if (!r.ok || !r.proposal) fail('invalid_input', at + ': could not read "' + c.text + '" as a schedule edit' + (r.warnings && r.warnings.length ? ' (' + r.warnings[0] + ')' : ''));
      edits.push(...r.proposal.edits.map(e => ({ ...e, source: c.text })));
      continue;
    }
    if (!c.field) fail('invalid_input', at + ' needs text, or field with activity / activities / wbs');
    let targets = c.activity ? [c.activity] : c.activities || (c.wbs != null ? p.activities.filter(a => (a.wbs || '') === c.wbs || String(a.wbs || '').startsWith(c.wbs + '.')).map(a => a.id) : null);
    if (!targets || !targets.length) fail('invalid_input', at + ' matches no activity');
    for (const id of targets) if (!byId.has(id)) fail('not_found', at + ': no activity ' + id);
    const num = (before) => { const v = +c.value; if (!Number.isFinite(v)) fail('invalid_input', at + '.value is required'); return Math.max(0, Math.round(c.op === 'add' ? before + v : c.op === 'multiply' ? before * v : v)); };
    for (const id of targets) {
      const a = byId.get(id);
      if (c.field === 'duration') { if (a.dur > 0 || c.activity) edits.push({ activityId: id, field: 'duration', before: a.dur, after: num(a.dur) }); }
      else if (c.field === 'lag') {
        const l = (a.preds || []).find(x => x.id === c.related); if (!l) fail('not_found', at + ': ' + id + ' has no predecessor ' + c.related);
        edits.push({ activityId: id, field: 'lag_before', relatedId: c.related, before: l.lag || 0, after: c.op === 'set' ? Math.round(+c.value) : Math.round(c.op === 'add' ? (l.lag || 0) + +c.value : (l.lag || 0) * +c.value) });
      } else if (c.field === 'predecessor') {
        if (!byId.has(c.related)) fail('not_found', at + ': no predecessor ' + c.related);
        edits.push({ activityId: id, field: 'add_predecessor', relatedId: c.related, linkType: c.linkType || 'FS', lag: Math.round(+c.value || 0), before: null, after: c.related });
      } else if (c.field === 'resource') {
        if (!(p.resources || []).some(r => r.id === c.related)) fail('not_found', at + ': no resource ' + c.related);
        const before = (a.req || {})[c.related] || 0; edits.push({ activityId: id, field: 'resource', relatedId: c.related, before, after: num(before) });
      } else if (c.field === 'constraint') {
        if (!c.constraint) fail('invalid_input', at + '.constraint is required');
        if (c.constraint !== 'none' && !c.date) fail('invalid_input', at + '.date is required');
        const cstr = c.constraint === 'none' ? null : { type: c.constraint, day: daysBetween(rec.startDate, c.date) };
        edits.push({ activityId: id, field: 'constraint', cstr, before: a.cstr ? a.cstr.type + ' ' + dateOf(rec, a.cstr.day) : null, after: cstr ? c.constraint + ' ' + c.date : null });
      }
    }
  }
  if (!edits.length) fail('invalid_input', 'the changes make no edit');
  return edits;
}
export const editRow = e => ({ activity: e.activityId, field: e.field, related: e.relatedId ?? null, before: e.before ?? null, after: e.after ?? null });
export function applyChanges(p, rec, changes) { const edits = toEdits(p, rec, changes); return { edits, after: check(applyEdits(p, edits)) }; }

// ---- the tools
const EDIT_ROW = out({ activity: str('activity id'), field: str('duration | lag_before | add_predecessor | resource | constraint'), related: { type: ['string', 'null'] }, before: {}, after: {} });
export const projectTools = [
  {
    name: 'solv.server.info', since: '1.0.0', title: 'Server info', annotations: RO,
    description: 'What this Solvarium bridge is: version, protocol versions, whether writes are on, the datasets it ships and (local only) where its workspace and inbox are.',
    input: obj({}), output: out({ app: str('app'), bridgeVersion: str('bridge version'), protocols: arr({ type: 'string' }), write: { type: 'boolean' }, remote: { type: 'boolean' }, tools: int('tool count'), datasets: arr({ type: 'string' }), workspace: { type: ['string', 'null'] }, inbox: { type: ['string', 'null'] } }, ['app', 'bridgeVersion']),
    run: (a, ctx) => ({ app: APP, bridgeVersion: BRIDGE_VERSION, protocols: PROTOCOLS, write: !!ctx.write, remote: !!ctx.remote, tools: ctx.bridge.list(ctx).length, datasets: Object.keys(DATASETS), workspace: ctx.remote ? null : ctx.ws.root, inbox: ctx.remote ? null : ctx.ws.inbox }),
  },
  {
    name: 'solv.datasets.list', since: '1.0.0', title: 'Demo datasets', annotations: RO,
    description: 'Schedules the bridge can stage with solv.project.import { dataset }: a construction demo, PSPLIB benchmarks and a synthetic offshore installation campaign (vessel spreads).',
    input: obj({}), output: out({ datasets: arr(out({ key: str('key'), title: str('title') })) }, ['datasets']),
    run: () => ({ datasets: Object.entries(DATASETS).map(([key, d]) => ({ key, title: d.title })) }),
  },
  {
    name: 'solv.inbox.list', since: '1.0.0', title: 'Inbox files', annotations: RO, local: true,
    description: 'Files dropped in the bridge inbox folder (local connections only). Import one with solv.project.import { file: "<name>" }.',
    input: obj({}), output: out({ inbox: str('folder'), files: arr({ type: 'string' }) }, ['files']),
    run: (a, { ws }) => ({ inbox: ws.inbox, files: ws.inboxList() }),
  },
  {
    name: 'solv.project.import', since: '1.0.0', title: 'Import a schedule', annotations: STAGE,
    description: 'Stage a schedule for analysis: Primavera P6 XER, MS Project XML (MSPDI), Excel Gantt or task sheet (.xlsx), CSV, Spider JSON / .sprj, PSPLIB .sm, or a Solvarium project JSON. Give exactly one of text, base64, file (a name in the inbox, local only) or dataset. Returns the project id the other tools take.',
    input: obj({ text: str('File content as text (XER, XML, CSV, JSON, SM)', { maxLength: MAX_TEXT }), base64: str('File content as base64 (xlsx and other binary files)', { maxLength: MAX_TEXT * 1.4 }), file: str('A file name inside the bridge inbox (local connections only)', { maxLength: 128 }), dataset: { type: 'string', enum: Object.keys(DATASETS) }, name: str('File name; its extension helps detect the format', { maxLength: 128 }), startDate: date('Day 0 of the day grid when the file has no date (default: the file\'s own, else ' + DEFAULT_START + ')') }),
    output: SUMMARY,
    run(a, { ws, remote }) {
      const given = ['text', 'base64', 'file', 'dataset'].filter(k => a[k] != null);
      if (given.length !== 1) fail('invalid_input', 'give exactly one of text, base64, file, dataset (got ' + (given.join(', ') || 'none') + ')');
      if (a.dataset) {
        const d = DATASETS[a.dataset];
        return summary(...Object.values(stage(ws, d.build(), { name: a.name || a.dataset, format: 'dataset', startDate: a.startDate || d.startDate || DEFAULT_START })));
      }
      if (a.file && remote) fail('forbidden', 'a remote caller sends text or base64; the inbox is local only');
      const name = a.name || a.file || 'schedule';
      const bytes = a.file ? new Uint8Array(readFileSync(ws.inboxFile(a.file))) : a.base64 != null ? new Uint8Array(Buffer.from(a.base64, 'base64')) : new TextEncoder().encode(a.text);
      if (!bytes.length) fail('invalid_input', 'the file is empty');
      if (/\.json$/i.test(name) || (a.text && /^\s*\{/.test(a.text) && /"activities"/.test(a.text))) {
        let p; try { p = reviveProject(E, new TextDecoder().decode(bytes)); } catch (e) { p = null; }
        if (p && Array.isArray(p.activities)) return summary(...Object.values(stage(ws, p, { name, format: 'json', startDate: a.startDate || (p.startDate && String(p.startDate).slice(0, 10)) || DEFAULT_START })));
      }
      const r = readBytes(bytes, name, a.startDate);
      return summary(...Object.values(stage(ws, r.p, { name, format: r.format, startDate: r.startDate, dataDate: r.dataDate })));
    },
  },
  {
    name: 'solv.project.list', since: '1.0.0', title: 'Staged projects', annotations: RO,
    description: 'Every project staged in the bridge workspace, newest first.',
    input: obj({}), output: out({ projects: arr(SUMMARY) }, ['projects']),
    run: (a, { ws }) => ({ projects: ws.list('p').map(id => summary(id, ws.load(id))).sort((x, y) => (x.created < y.created ? 1 : -1)) }),
  },
  {
    name: 'solv.project.get', since: '1.0.0', title: 'Project detail', annotations: RO,
    description: 'One staged project: its summary, resources, calendars, WBS and (up to limit) activities with duration, WBS, predecessors and resource demand.',
    input: obj({ project: PROJECT, limit: int('Most activities to list', { minimum: 0, maximum: 5000, default: 200 }), offset: int('Skip this many activities', { minimum: 0, default: 0 }) }, ['project']),
    output: out({ project: SUMMARY, resources: arr(out({ id: str('id'), name: str('name'), cap: num('units per day') })), calendars: arr({ type: 'string' }), wbs: arr({ type: 'string' }), activities: arr(out({ id: str('id'), name: str('name'), dur: int('working days'), wbs: str('wbs'), preds: arr({ type: 'string' }), req: { type: 'object' } })), total: int('activity count') }, ['project', 'activities']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project);
      return { project: summary(a.project, rec), resources: (p.resources || []).map(r => ({ id: r.id, name: r.name, cap: r.cap })), calendars: Object.keys(p.calendars || {}), wbs: [...new Set(p.activities.map(x => x.wbs || ''))].filter(Boolean),
        activities: p.activities.slice(a.offset, a.offset + a.limit).map(x => ({ id: x.id, name: x.name, dur: x.dur, wbs: x.wbs || '', preds: (x.preds || []).map(l => l.id + (l.type && l.type !== 'FS' ? l.type : '') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')), req: x.req || {} })), total: p.activities.length };
    },
  },
  {
    name: 'solv.project.export', since: '1.0.0', title: 'Export a project', annotations: STAGE,
    description: 'Write a staged project as P6 XER, MS Project XML (mspdi), schedule CSV, Excel vessel-Gantt workbook (xlsx) or Solvarium JSON, dated by the chosen engine. Local callers get a file in the bridge out folder; remote callers (or inline: true) get the content in the answer.',
    input: obj({ project: PROJECT, format: { type: 'string', enum: ['xer', 'mspdi', 'csv', 'xlsx', 'json'] }, engine: ENGINE, inline: bool('Return the content in the answer as well (text, or base64 for xlsx)', false) }, ['project', 'format']),
    output: out({ format: str('format'), file: str('file name in the out folder'), path: { type: ['string', 'null'] }, bytes: int('size'), text: str('content when inline and textual'), base64: str('content when inline and binary') }, ['format', 'bytes']),
    run(a, { ws, remote }) {
      const { rec, p } = load(ws, a.project), res = plan(p, a.engine, rec), cpm = a.engine === 'cpm' ? res : E.solveCPM(p);
      const xer = () => projectToXER(p, res, { start: rec.startDate, cpm });
      const data = a.format === 'xer' ? xer() : a.format === 'mspdi' ? writeMSPXML(parseXER(xer())) : a.format === 'csv' ? E.scheduleCSV(p, cpm, a.engine === 'airl' ? res : null)
        : a.format === 'xlsx' ? Buffer.from(projectToGanttWorkbook(p, res, { day0: rec.startDate, title: rec.name })) : serializeProject({ ...p, startDate: rec.startDate });
      const ext = { xer: 'xer', mspdi: 'xml', csv: 'csv', xlsx: 'xlsx', json: 'json' }[a.format];
      const f = ws.write(rec.name.replace(/\.[a-z0-9]+$/i, '') + '-' + a.engine, ext, data), o = { format: a.format, file: f.file, path: remote ? null : f.path, bytes: f.bytes };
      if (a.inline || remote) { if (f.bytes > MAX_INLINE) fail('invalid_input', 'the export is ' + f.bytes + ' bytes; inline answers stop at ' + MAX_INLINE); if (a.format === 'xlsx') o.base64 = data.toString('base64'); else o.text = String(data); }
      return o;
    },
  },
  {
    name: 'solv.project.drop', since: '1.7.0', title: 'Drop a staged project', annotations: { ...STAGE, destructiveHint: true, idempotentHint: true },
    description: 'Remove a staged project from the bridge workspace (only the staged copy; no source file is touched). The first call returns a confirm_token and removes nothing; send the same arguments plus that token within 5 minutes to remove it.',
    input: obj({ project: PROJECT }, ['project']), output: out({ dropped: str('id') }, ['dropped']),
    run: (a, { ws }) => { ws.drop(a.project); return { dropped: a.project }; },
  },
  {
    name: 'solv.project.methods', since: '1.0.0', title: 'App methods', annotations: RO,
    description: 'The read-only sol_* methods of the Solvarium app (the same tools as its in-app MCP server, F173) that solv.project.call runs on a staged project.',
    input: obj({}), output: out({ methods: arr(out({ name: str('name'), description: str('description') })) }, ['methods']),
    run: () => ({ methods: cachedMethods() }),
  },
  {
    name: 'solv.project.call', since: '1.7.0', title: 'Call an app method', annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: 'Run one sol_* method of the app (solv.project.methods lists them: activities, links, floats, critical path, DCMA, risk, drag, dates, reports ...) on a staged project. A change comes back as a proposal; nothing is committed. It dispatches into the app, so it is not a read-only call.',
    input: obj({ project: PROJECT, method: str('sol_* method name', { pattern: '^sol_[a-z_]+$' }), arguments: { type: 'object', description: 'The method\'s arguments', default: {} } }, ['project', 'method']),
    output: out({ method: str('method'), result: {} }, ['method', 'result']),
    async run(a, { ws }) {
      const { rec, p } = load(ws, a.project), srv = mcpFor(p, rec);
      if (!srv.tools().some(t => t.name === a.method)) fail('unknown_tool', 'no app method ' + a.method + ' (solv.project.methods lists them)');
      const r = await srv.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: a.method, arguments: a.arguments } });
      if (r.error) fail('invalid_input', r.error.message);
      if (r.result.isError) { const t = r.result.content[0].text; fail(/^(FORBIDDEN|READ_ONLY|ROLE)/.test(t) ? 'forbidden' : /NOT_FOUND/.test(t) ? 'not_found' : 'invalid_input', t); }
      const sc = r.result.structuredContent;
      return { method: a.method, result: sc && Object.keys(sc).length === 1 && 'value' in sc ? sc.value : sc };
    },
  },
];

export const scheduleTools = [
  {
    name: 'solv.schedule.cpm', since: '1.0.0', title: 'Critical path (CPM)', annotations: RO,
    description: 'Time analysis of a staged project: finish date, critical path and, per activity, early / late dates and total float (calendar days). engine airl gives the resource-levelled dates instead.',
    input: obj({ project: PROJECT, engine: ENGINE, criticalOnly: bool('List only critical activities', false), limit: int('Most activities to list', { minimum: 0, maximum: 20000, default: 500 }) }, ['project']),
    output: out({ plan: PLAN, critical: arr({ type: 'string' }, 'critical activity ids in time order'), activities: arr(out({ id: str('id'), name: str('name'), wbs: str('wbs'), dur: int('working days'), start: date('start'), finish: date('finish'), lateStart: { type: ['string', 'null'] }, lateFinish: { type: ['string', 'null'] }, totalFloat: { type: ['integer', 'null'] }, critical: { type: 'boolean' } })), total: int('activity count') }, ['plan', 'critical', 'activities']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), cpm = E.solveCPM(p), res = a.engine === 'airl' ? plan(p, 'airl', rec) : cpm;
      if (!cpm || cpm.ok === false) fail('invalid_input', 'the schedule does not solve');
      const crit = new Set(cpm.critical || []), fin = (F, S) => dateOf(rec, Math.max(S, F - 1));
      const rows = p.activities.map(x => ({ id: x.id, name: x.name, wbs: x.wbs || '', dur: x.dur, start: dateOf(rec, res.S[x.id]), finish: fin(res.F[x.id], res.S[x.id]), lateStart: cpm.LS ? dateOf(rec, cpm.LS[x.id]) : null, lateFinish: cpm.LF ? fin(cpm.LF[x.id], cpm.LS[x.id]) : null, totalFloat: cpm.TF ? cpm.TF[x.id] ?? null : null, critical: crit.has(x.id) }))
        .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
      const list = a.criticalOnly ? rows.filter(r => r.critical) : rows;
      return { plan: planOut(rec, res, a.engine), critical: rows.filter(r => r.critical).map(r => r.id), activities: list.slice(0, a.limit), total: list.length };
    },
  },
  {
    name: 'solv.schedule.level', since: '1.0.0', title: 'Resource levelling (AIRL)', annotations: RO,
    description: 'Level a staged project with AIRL under its resource limits, by a priority rule or the stored order; compares the levelled finish with the CPM finish and lists the overloads CPM leaves.',
    input: obj({ project: PROJECT, rule: { type: 'string', enum: ['stored', 'LST', 'LFT', 'SLK', 'ES', 'MTS'], default: 'stored', description: 'stored = the order saved by solv.schedule.optimize, else LST' } }, ['project']),
    output: out({ cpm: PLAN, levelled: PLAN, delayDays: int('levelled minus CPM'), rule: str('rule used'), overloads: arr(out({ resource: str('resource'), from: date('from'), to: date('to'), peak: num('peak demand') }), 'where the CPM plan asks for more than the limit') }, ['cpm', 'levelled']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), cpm = plan(p, 'cpm');
      const stored = a.rule === 'stored' && rec.order, res = stored ? plan(p, 'airl', rec) : E.airl(p, E.makeOrder(p, a.rule === 'stored' ? 'LST' : a.rule));
      return { cpm: planOut(rec, cpm, 'cpm'), levelled: planOut(rec, res, 'airl'), delayDays: res.makespan - cpm.makespan, rule: stored ? 'stored order' : a.rule === 'stored' ? 'LST' : a.rule,
        overloads: (cpm.overloads || []).slice(0, 200).map(o => ({ resource: o.res, from: dateOf(rec, o.from), to: dateOf(rec, Math.max(o.from, o.to - 1)), peak: o.peak })) };
    },
  },
  {
    name: 'solv.schedule.optimize', since: '1.7.0', title: 'Optimise the levelled finish', annotations: STAGE,
    description: 'Search for the activity order that gives the earliest resource-feasible finish (seeded, deterministic: same project, seed and iterations give the same order). The best order replays through plain AIRL. save: true stores it on the staged project so airl plans and exports use it.',
    input: obj({ project: PROJECT, iterations: int('Search steps', { minimum: 1, maximum: 50000, default: 2000 }), seed: int('Random seed', { minimum: 0, maximum: 2147483647, default: 1 }), save: bool('Store the best order on the staged project', false) }, ['project']),
    output: out({ makespan: int('best levelled makespan'), finish: date('finish'), lstMakespan: int('AIRL with the LST rule'), cpmMakespan: int('CPM lower bound'), gainDays: int('LST minus best'), replayed: { type: 'boolean' }, order: arr({ type: 'string' }), saved: { type: 'boolean' } }, ['makespan', 'order', 'replayed']),
    run(a, { ws, onProgress }) {
      const { rec, p } = load(ws, a.project);
      if (!hasResourceDemand(p)) {
        const cpm = plan(p, 'cpm'), order = E.makeOrder(p, 'LST', a.seed, cpm), res = E.airl(p, order);
        if (!res || res.ok === false) fail('invalid_input', 'the schedule does not solve (' + ((res && res.error) || 'no result') + ')');
        if (onProgress) { onProgress(0, 1, 'starting'); onProgress(1, 1, 'zero resource demand (CPM optimal)'); }
        if (a.save) { rec.order = order; ws.save(a.project, rec); }
        return { makespan: res.makespan, finish: finishOf(rec, res.makespan), lstMakespan: res.makespan, cpmMakespan: cpm.makespan, gainDays: 0, replayed: true, order, saved: !!a.save };
      }
      const opt = E.createOptimizer(p, { objective: 'time', seed: a.seed, iters: a.iterations });
      const total = a.iterations, stride = Math.max(1, Math.floor(total / 20));
      if (onProgress) onProgress(0, total, 'starting');
      for (let i = 0; i < total; i++) {
        opt.step();
        const done = i + 1;
        if (onProgress && (done % stride === 0 || done === total)) onProgress(done, total, 'iteration ' + done);
      }
      const order = [...opt.best.order], best = opt.best.res.makespan, replay = E.airl(p, order).makespan, lst = E.airl(p, E.makeOrder(p, 'LST')).makespan;
      if (a.save) { rec.order = order; ws.save(a.project, rec); }
      return { makespan: best, finish: finishOf(rec, best), lstMakespan: lst, cpmMakespan: E.solveCPM(p).makespan, gainDays: lst - best, replayed: replay === best, order, saved: !!a.save };
    },
  },
  {
    name: 'solv.schedule.solve_auto', since: '1.8.0', title: 'Auto-select solver (RCPSP / JSP / RL / AIRL)', annotations: STAGE,
    description: 'Certificate-verified automatic solver selection across solvarium-wasm and day-grid AIRL: picks jsp-tabu on disjunctive machine schedules, rcpsp-dbga on cumulative continuous RCPSP schedules, option-gated rcpsp-rl when requested, or day-grid airl-opt when calendars/lags/constraints exist, and short-circuits zero-demand schedules in 1 evaluation. save: true stores the solved order on the staged project.',
    input: obj({
      project: PROJECT,
      engine: { type: 'string', enum: ['auto', 'rcpsp-dbga', 'rcpsp-rl', 'jsp-tabu', 'airl'], default: 'auto', description: 'Solver choice: auto selects from project structure; rcpsp-rl runs the option-gated RL solver; airl forces the day-grid engine' },
      schedules: int('Schedule evaluation budget', { minimum: 1, maximum: 200000, default: 2000 }),
      seed: int('Random seed', { minimum: 0, maximum: 2147483647, default: 12 }),
      save: bool('Store the solved priority order on the staged project (ignored when dryRun is true)', false),
      dryRun: bool('Preview the solve without saving to the staged project', false),
      limit: int('Most activities to list', { minimum: 0, maximum: 20000, default: 500 }),
    }, ['project']),
    output: out({
      engine: str('rcpsp-dbga | rcpsp-rl | jsp-tabu | airl-opt'),
      backend: str('wasm or js'),
      reason: str('selection or short-circuit rationale'),
      verified: { type: 'boolean' },
      zeroDemand: { type: 'boolean' },
      provenOptimal: { type: 'boolean' },
      makespan: int('solved makespan in calendar days'),
      workingDays: { type: ['integer', 'null'] },
      cpmMakespan: int('CPM lower bound'),
      lowerBound: int('strongest lower bound'),
      delayDays: int('makespan minus CPM makespan'),
      start: date('day 0'),
      finish: date('last day of work'),
      schedules: int('schedules evaluated'),
      schedulesToBest: int('schedules to best solution'),
      replayed: { type: 'boolean' },
      saved: { type: 'boolean' },
      features: { type: 'object' },
      order: arr({ type: 'string' }),
      activities: arr(out({ id: str('id'), name: str('name'), dur: int('working days'), startDay: int('start day index'), finishDay: int('finish day index'), start: date('start'), finish: date('finish'), delayDays: int('delay vs CPM early start') })),
      total: int('activity count'),
    }, ['engine', 'verified', 'zeroDemand', 'makespan', 'finish', 'schedules', 'order']),
    async run(a, { ws, onProgress }) {
      await ensureBridgeWasm();
      const { rec, p } = load(ws, a.project), cpm = plan(p, 'cpm');
      if (onProgress) onProgress(0, 1, 'solving');
      const r = engineApi.solveAuto(p, { engine: a.engine, schedules: a.schedules, seed: a.seed });
      if (!r || r.ok === false) fail('invalid_input', 'solve_auto failed (' + ((r && r.error) || 'no result') + ')');
      const backend = engineApi.lastEngine;
      const order = Array.isArray(r.order) && r.order.length === p.activities.length ? [...r.order] : E.makeOrder(p, 'LFT', a.seed, cpm);
      const rep = E.airl(p, order), replayed = !!(rep && rep.ok && rep.makespan === r.makespan);
      const cal = p.calendars && p.calendars[p.defaultCal];
      const workingDays = cal ? E.wdBefore(cal, r.makespan) : (rep && rep.ok ? rep.makespanWd : null);
      const saved = !!(a.save && !a.dryRun);
      if (saved) { rec.order = order; ws.save(a.project, rec); }
      if (onProgress) onProgress(1, 1, r.engine + ' ' + r.makespan + 'd');
      const fin = (F, S) => dateOf(rec, Math.max(S, F - 1));
      const rows = p.activities.map(x => {
        const sd = r.start[x.id] ?? (rep && rep.S && rep.S[x.id]) ?? 0;
        const fd = r.finish[x.id] ?? (rep && rep.F && rep.F[x.id]) ?? sd;
        return { id: x.id, name: x.name, dur: x.dur, startDay: sd, finishDay: fd, start: dateOf(rec, sd), finish: fin(fd, sd), delayDays: sd - (cpm.S[x.id] ?? 0) };
      }).sort((x, y) => x.startDay - y.startDay || (x.id < y.id ? -1 : 1));
      return {
        engine: r.engine, backend, reason: r.reason || '', verified: !!r.verified, zeroDemand: !!r.zeroDemand,
        provenOptimal: !!r.provenOptimal, makespan: r.makespan, workingDays, cpmMakespan: cpm.makespan,
        lowerBound: r.lowerBound ?? cpm.makespan, delayDays: r.makespan - cpm.makespan,
        start: rec.startDate, finish: finishOf(rec, r.makespan),
        schedules: r.schedules ?? 1, schedulesToBest: r.schedulesToBest ?? 1,
        replayed, saved, features: r.features || {}, order,
        activities: rows.slice(0, a.limit), total: rows.length,
      };
    },
  },
  {
    name: 'solv.schedule.drag', since: '1.0.0', title: 'Critical path drag', annotations: RO,
    description: 'Drag of each critical activity: how many days the finish would gain if that activity took no time, with the drag cost. mode airl measures drag on the levelled plan.',
    input: obj({ project: PROJECT, mode: ENGINE, limit: int('Most rows', { minimum: 1, maximum: 5000, default: 50 }) }, ['project']),
    output: out({ makespan: int('makespan'), rows: arr(out({ id: str('id'), name: str('name'), dur: int('duration'), drag: int('days'), dragWorkingDays: int('working days'), dragCost: num('cost'), critical: { type: 'boolean' }, float: { type: ['integer', 'null'] } })) }, ['rows']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), ids = new Set(p.activities.map(x => x.id));
      const order = rec.order && rec.order.length === ids.size ? rec.order : undefined, d = E.computeDragTable(p, { mode: a.mode, order });
      return { makespan: d.base.makespan, rows: d.rows.filter(r => r.drag > 0 || r.critical).sort((x, y) => y.drag - x.drag).slice(0, a.limit).map(r => ({ id: r.id, name: r.name, dur: r.dur, drag: r.drag, dragWorkingDays: r.dragWd, dragCost: r.dragCost || 0, critical: !!r.critical, float: r.float ?? null })) };
    },
  },
  {
    name: 'solv.schedule.health', since: '1.0.0', title: 'Schedule health (DCMA 14)', annotations: RO,
    description: 'Strict DCMA 14-point assessment plus the Solvarium extras: per check its status (pass / warn / fail / info / n/c), the measure against its threshold and up to 20 offending activity ids; a health score 0-100; markdown: true adds the report text.',
    input: obj({ project: PROJECT, markdown: bool('Add the health report as markdown', false) }, ['project']),
    output: out({ score: num('0-100'), summary: { type: 'object' }, checks: arr(out({ no: { type: ['integer', 'null'] }, code: str('code'), title: str('title'), status: str('status'), text: str('measure'), threshold: {}, count: int('offending activities'), ids: arr({ type: 'string' }) })), markdown: str('report') }, ['score', 'checks']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), cpm = plan(p, 'cpm'), f = runHealth(p, cpm, DEFAULT_SCHEME);
      const o = { score: dcmaHealthScore(f), summary: dcmaSummary(f), checks: f.map(c => ({ no: c.no ?? null, code: c.code || c.id, title: c.title, status: c.status, text: c.text || '', threshold: c.threshold ?? null, count: (c.ids || []).length, ids: (c.ids || []).slice(0, 20) })) };
      if (a.markdown) o.markdown = buildHealthReportMd(p, cpm, f, { name: rec.name, startDate: rec.startDate });
      return o;
    },
  },
  {
    name: 'solv.schedule.compare', since: '1.0.0', title: 'Compare two projects', annotations: RO,
    description: 'Compare two staged projects (two revisions, or a scenario and its parent): finish of each by the chosen engine, the finish change, and what differs (activities, links, durations, lags, WBS).',
    input: obj({ a: PROJECT, b: PROJECT, engine: ENGINE, limit: int('Most difference lines per kind', { minimum: 0, maximum: 2000, default: 50 }) }, ['a', 'b']),
    output: out({ a: PLAN, b: PLAN, deltaDays: int('b minus a'), same: { type: 'boolean' }, mismatches: { type: 'object' }, details: { type: 'object' } }, ['a', 'b', 'deltaDays']),
    run(x, { ws }) {
      const A = load(ws, x.a), B = load(ws, x.b), ra = plan(A.p, x.engine, A.rec), rb = plan(B.p, x.engine, B.rec), d = diffProjects(A.p, B.p);
      return { a: planOut(A.rec, ra, x.engine), b: planOut(B.rec, rb, x.engine), deltaDays: rb.makespan - ra.makespan, same: d.ok, mismatches: d.mismatches, details: Object.fromEntries(Object.entries(d.details).map(([k, v]) => [k, v.slice(0, x.limit)])) };
    },
  },
  {
    name: 'solv.risk.montecarlo', since: '1.0.0', title: 'Schedule risk (Monte Carlo)', annotations: RO,
    description: 'Monte Carlo schedule risk analysis: every activity with a duration gets a triangular range (optimistic / pessimistic factors, or per-activity values), seeded and repeatable. Returns P10-P90 finish dates, the deterministic finish and the activities most often critical.',
    input: obj({ project: PROJECT, iterations: int('Iterations', { minimum: 100, maximum: 20000, default: 1000 }), seed: int('Seed', { minimum: 0, maximum: 2147483647, default: 1 }), optimistic: num('Optimistic duration factor', { minimum: 0.1, maximum: 1, default: 0.9 }), pessimistic: num('Pessimistic duration factor', { minimum: 1, maximum: 10, default: 1.3 }),
      ranges: arr(obj({ activity: str('activity id'), o: num('optimistic days', { minimum: 0 }), ml: num('most likely days', { minimum: 0 }), p: num('pessimistic days', { minimum: 0 }) }, ['activity', 'o', 'ml', 'p']), 'Per-activity ranges that replace the factors', { maxItems: 20000, default: [] }) }, ['project']),
    output: out({ iterations: int('iterations'), seed: int('seed'), deterministic: PLAN, percentiles: arr(out({ p: int('percentile'), makespan: int('days'), finish: date('finish') })), criticality: arr(out({ id: str('id'), name: str('name'), index: num('0-1') })) }, ['percentiles']),
    run(a, { ws, onProgress }) {
      const { rec, p } = load(ws, a.project), inputs = {};
      for (const x of p.activities) if (x.dur > 0) inputs[x.id] = { o: Math.max(0, Math.round(x.dur * a.optimistic)), ml: x.dur, p: Math.max(x.dur, Math.round(x.dur * a.pessimistic)), dist: 'tri' };
      for (const r of a.ranges) { if (!p.activities.some(x => x.id === r.activity)) fail('not_found', 'no activity ' + r.activity); if (!(r.o <= r.ml && r.ml <= r.p)) fail('invalid_input', r.activity + ': o <= ml <= p'); inputs[r.activity] = { o: r.o, ml: r.ml, p: r.p, dist: 'tri' }; }
      const r = simulate(p, { inputs }, { iterations: a.iterations, seed: a.seed, ...(onProgress ? { onProgress: (done, N) => onProgress(done, N, 'iteration ' + done), progressEvery: Math.max(1, Math.floor(a.iterations / 20)) } : {}) });
      if (!r || r.ok === false) fail('invalid_input', 'the risk run did not start: ' + ((r && (r.error || r.reason)) || 'no result'));
      const pc = percentiles(r, 0), names = new Map(p.activities.map(x => [x.id, x.name]));
      return { iterations: r.iterations, seed: r.seed, deterministic: planOut(rec, plan(p, 'cpm'), 'cpm'),
        percentiles: Object.entries(pc).map(([q, v]) => ({ p: +q, makespan: Math.round(v), finish: finishOf(rec, Math.round(v)) })),
        criticality: Object.entries(r.crit || {}).sort((x, y) => y[1] - x[1]).slice(0, 15).map(([id, v]) => ({ id, name: names.get(id) || id, index: Math.round(v * 1000) / 1000 })) };
    },
  },
];

export const changeTools = [
  {
    name: 'solv.changeset.validate', since: '1.0.0', title: 'Check a change set', annotations: RO,
    description: 'Turn changes (structured, or plain words as in the Solvarium chat) into the edit list the app would propose, without applying it. Says what each change would edit, before and after.',
    input: obj({ project: PROJECT, changes: arr(CHANGE, 'Changes', { minItems: 1, maxItems: 200 }) }, ['project', 'changes']),
    output: out({ ok: { type: 'boolean' }, edits: arr(EDIT_ROW) }, ['ok', 'edits']),
    run(a, { ws }) { const { rec, p } = load(ws, a.project); return { ok: true, edits: toEdits(p, rec, a.changes).map(editRow) }; },
  },
  {
    name: 'solv.changeset.preview', since: '1.0.0', title: 'Preview a change set', annotations: STAGE,
    description: 'Apply changes to a copy of a staged project and replan it: finish before and after, the change in days and the edits. The source project is never changed; stage: true keeps the copy as a new staged project (its parent is the source).',
    input: obj({ project: PROJECT, label: str('Name of the change set', { minLength: 1, maxLength: 120 }), changes: arr(CHANGE, 'Changes', { minItems: 1, maxItems: 200 }), engine: ENGINE, stage: bool('Keep the changed copy as a new staged project', false) }, ['project', 'label', 'changes']),
    output: out({ label: str('label'), before: PLAN, after: PLAN, deltaDays: int('after minus before'), edits: arr(EDIT_ROW), staged: { type: ['string', 'null'] } }, ['before', 'after', 'deltaDays', 'edits']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), { edits, after } = applyChanges(p, rec, a.changes), r0 = plan(p, a.engine, rec), r1 = plan(after, a.engine, rec);
      const staged = a.stage ? stage(ws, after, { name: a.label, format: rec.format, startDate: rec.startDate, dataDate: rec.dataDate, parent: a.project, note: edits.length + ' edits' }).id : null;
      return { label: a.label, before: planOut(rec, r0, a.engine), after: planOut(rec, r1, a.engine), deltaDays: r1.makespan - r0.makespan, edits: edits.map(editRow), staged };
    },
  },
];

export const miscTools = [
  {
    name: 'solv.chart.items', since: '1.0.0', title: 'Chart items for yraverageMilestone', annotations: RO,
    description: 'A staged project as chart items in the shape yra.chart.create takes ({ name, start, end?, milestone?, lane }): pass { name, today, items } of the answer to yra.chart.create (yraverageMilestone), then yra.chart.render to draw the milestone chart. today = the data date, else day 0.',
    input: obj({ project: PROJECT, engine: ENGINE, maxItems: int('Most items', { minimum: 1, maximum: 500, default: 80 }), lane: { type: 'string', enum: ['wbs', 'resource'], default: 'wbs' }, milestonesOnly: bool('Only zero-duration activities', false), criticalOnly: bool('Only critical activities', false) }, ['project']),
    output: out({ name: str('chart name'), today: date('data date or day 0'), items: arr(out({ name: str('name'), start: date('start'), end: date('end'), milestone: { type: 'boolean' }, lane: str('lane') }, ['name', 'start'])), total: int('matching items'), truncated: int('items left out') }, ['today', 'items']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project), res = plan(p, a.engine, rec), crit = new Set(E.solveCPM(p).critical || []);
      const laneOf = x => (a.lane === 'resource' ? Object.keys(x.req || {})[0] || 'No resource' : x.wbs ? wbsPathName(x.wbs, p.wbsNames) : 'Schedule').slice(0, 60);
      const rows = p.activities.filter(x => res.S[x.id] != null && (!a.milestonesOnly || x.dur === 0) && (!a.criticalOnly || crit.has(x.id)))
        .map(x => { const ms = x.dur === 0, s = dateOf(rec, res.S[x.id]); return ms ? { name: (x.id + ' ' + x.name).slice(0, 120), start: s, milestone: true, lane: laneOf(x) } : { name: (x.id + ' ' + x.name).slice(0, 120), start: s, end: dateOf(rec, Math.max(res.S[x.id], res.F[x.id] - 1)), lane: laneOf(x) }; })
        .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
      return { name: rec.name, today: rec.dataDate || rec.startDate, items: rows.slice(0, a.maxItems), total: rows.length, truncated: Math.max(0, rows.length - a.maxItems) };
    },
  },
  {
    name: 'solv.templates.list', since: '1.0.0', title: 'Question templates', annotations: RO,
    description: 'The Solvarium task templates (schedule changes, analysis questions, reports) by category; with a project, each text is filled with one of its WBS, activities or crews, ready for solv.changeset.preview { changes: [{ text }] }.',
    input: obj({ project: { ...PROJECT, description: 'Optional: fill the templates from this staged project' }, category: str('Only this category') }),
    output: out({ categories: { type: 'object' }, templates: arr(out({ id: str('id'), category: str('category'), title: str('title'), route: str('edit | analysis | report ...'), text: str('text'), description: str('what it does') })) }, ['templates']),
    run(a, { ws }) {
      const p = a.project ? load(ws, a.project).p : null;
      return { categories: PACK_CATEGORIES, templates: PACK_TEMPLATES.filter(t => !a.category || t.category === a.category).map(t => ({ id: t.id, category: t.category, title: t.title, route: t.route, text: p ? fillTemplate(t, p).text : t.text, description: t.description })) };
    },
  },
];
