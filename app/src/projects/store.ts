// @ts-nocheck — catalog and row types are exported; internals follow the JS store until the next typing pass.
// Projects workspace store (yraverageDCS project-tab pattern, local-first).
// One collection owns every record: the Projects home shelves, the navigator,
// the New project modal and the version picker are all views of list().
// A project is a container of versions (cut-offs); Save version clones forward,
// it never overwrites. Same method names as the REST contract, so a later
// fetch() swap changes this module only.
//
// Storage layout (localStorage by default):
//   airl.projects.v1           { seq, projects: [ProjectRow], audit: [] }   (index, no payloads)
//   airl.projects.v1.p.<cid>   serialized payload of one version { project, startDate }
//   airl.projects.v1.session   { project_id, cutoff_id }

import { packText, unpackText } from './sourceXer.ts';
import { preloadIoWasm } from '../engine/ioWasmBridge.ts';
import { spiderToProject, migrateSpiderSource } from '../io/spider.js';
import { createFolderRow, renameFolderRow, deleteFolderRow, moveProjectRow, grantProject, shareFolderRows, folderViews } from './folders.ts';
import { FREE_PLAN, decide, planStatus } from '../analysis/reports/plan.ts';
import { portfolioRow } from '../analysis/reports/portfolio.ts';
import { SNAPSHOT_FIELDS, TREND_MAX, failedSnapshot } from '../portfolio/schema.ts';
import { diffRevisions } from '../analysis/forensics/diff.ts';
import { auditUser, logAudit } from './auditLog.ts';
import { projectHash } from '../workspace/logic/refBooks.ts';
import { PAYLOAD_SCHEMA, readPayload } from './schema.ts';
import { STORAGE_KEYS } from '../ids.ts';
import { load as loadStorages, defaultId as defaultStorage } from './storages.ts';
import { importRedates } from './redate.ts';
import { bestEffort } from '../util/safe.ts';
import { normalizeSharedDicts, migrateProjectToShared, restoreSharedBackup, deleteSharedItem } from './sharedDicts.ts';
import { normalizeEpsState } from './eps.ts';
import { RULEBOOK_DEMO_CATALOG } from '../demos/rulebookDemoCatalog.ts';

const KEY = STORAGE_KEYS.projects;
const DAY = 86400000;

export interface CatalogSpiderUpdate {
  ver: number;
  label: string;
  cutoff_date: string;
  spiderJson: string;
}

export interface CatalogEntry {
  key: string;
  code: string;
  name: string;
  shelf?: string;
  industry?: string;
  desc?: string;
  dataset?: string;
  location?: string;
  tutorial?: boolean;
  spiderJson?: string;
  cutoffDate?: string;
  spiderUpdates?: CatalogSpiderUpdate[];
  scope?: string;
  sm?: string;
  sample?: string;
  model?: boolean;
  xlg?: string;
  rulebook?: string;
}

export interface ProjectRow {
  id?: string | number;
  cid?: string | number;
  kind?: string;
  code?: string;
  name?: string;
  [key: string]: unknown;
}

// ---------- catalog (kind 'catalog': clone sources, never listed or deleted) ----------
export const CATALOG: CatalogEntry[] = [
  { key: 'blank', code: 'NEW', name: 'Blank project', shelf: 'templates', industry: 'Any', desc: 'Start + finish milestones, one crew, 5-day calendar.' },
  { key: 'tutorial', code: 'TUT1', name: 'Tutorial · Riverside walkthrough', shelf: 'templates', industry: 'Construction', desc: 'Riverside depot with the guided tour of AIRL leveling.', dataset: 'construction', location: 'Riverside', tutorial: true },
  { key: 'demo-riv', code: 'DEMO-RIV', name: 'Riverside Depot — new build', shelf: 'demos', industry: 'Construction · civils', desc: '30 activities, 6 crews, multi-calendar, crash costs, materials (F59), cost centres (F32/F58), funding tranches (F64), Time x Location (F72), 3-point risk & TIA.', dataset: 'construction', location: 'Riverside' },
  { key: 'demo-meupredio', code: 'DEMO-MEUPREDIO', name: 'MeuPredio 2022 — multi-storey building (Enrico training)', shelf: 'demos', industry: 'Construction · buildings · .sprj', desc: 'Enrico\'s own .sprj training building (94 activities, 5 floors PAV_1..PAV_5, 9 resources, 14 materials F59, 5 cost centres F58, 8 financing tranches F64, UDFs F49, Time x Location F72).', spiderJson: 'solvarium-demo/meupredio/meupredio.json', location: 'Brazil · Training' },
  { key: 'demo-fpso', code: 'DEMO-FPSO', name: 'FPSO Atlantico Sul — Deepwater Pre-Salt EPCIC (180k bopd, 6 updates)', shelf: 'demos', industry: 'Offshore · FPSO EPCIC · full lifecycle', desc: 'Complete beginning-to-end FPSO EPCIC lifecycle (104 activities, 10 WBS stages, 6 updates FID -> First Oil -> 72h Test & PAC, 10 topside modules 20,000t, 14 materials F59, 5 cost centres F58, 8 milestone tranches F64, Time x Location F72, MIP 3.4/3.7 Forensics, IBTrACS Monte Carlo & Skedy cadences).', spiderJson: 'solvarium-demo/fpso/fpso_epcic_1.json', cutoffDate: '2024-01-08', spiderUpdates: [
    { ver: 1, label: 'Update 1 · FID Baseline (0%)', cutoff_date: '2024-01-08', spiderJson: 'solvarium-demo/fpso/fpso_epcic_1.json' },
    { ver: 2, label: 'Update 2 · Eng, LLIs & Hull Keel', cutoff_date: '2024-08-05', spiderJson: 'solvarium-demo/fpso/fpso_epcic_2.json' },
    { ver: 3, label: 'Update 3 · Hull Undock & Modules Fab', cutoff_date: '2025-04-07', spiderJson: 'solvarium-demo/fpso/fpso_epcic_3.json' },
    { ver: 4, label: 'Update 4 · Quay Integration & Sailaway', cutoff_date: '2025-11-03', spiderJson: 'solvarium-demo/fpso/fpso_epcic_4.json' },
    { ver: 5, label: 'Update 5 · Wet Tow, Mooring & SURF HUC', cutoff_date: '2026-04-06', spiderJson: 'solvarium-demo/fpso/fpso_epcic_5.json' },
    { ver: 6, label: 'Update 6 · First Oil, 72h Test & PAC (100%)', cutoff_date: '2026-09-14', spiderJson: 'solvarium-demo/fpso/fpso_epcic_6.json' },
  ], location: 'South Atlantic · 2,050m WD' },
  { key: 'demo-j30', code: 'DEMO-J30', name: 'PSPLIB j301_1', shelf: 'demos', industry: 'Benchmark · RCPSP', desc: '30 jobs, 4 renewable resources. Known optimum 43. Benchmark only: schedule and levelling, no baseline, scenarios, alerts or risks.', scope: 'benchmark', dataset: 'j30', location: 'PSPLIB' },
  { key: 'demo-j120', code: 'DEMO-J120', name: 'PSPLIB j120', shelf: 'demos', industry: 'Benchmark · RCPSP', desc: '120 jobs, 4 renewable resources. Benchmark only: schedule and levelling, no baseline, scenarios, alerts or risks.', scope: 'benchmark', dataset: 'j120', location: 'PSPLIB' },
  { key: 'demo-j12051', code: 'DEMO-PLAB', name: 'j12051_2 · PlanLab reference', shelf: 'demos', industry: 'Benchmark · AIRL reference', desc: 'PlanLab AIRL 227 d; the stored order replays to 227 d (test:engine). Benchmark only: schedule and levelling, no baseline, scenarios, alerts or risks.', scope: 'benchmark', sm: 'j12051_2.sm', location: 'PSPLIB' },
  { key: 'demo-spider-1', code: 'SP-ROAD-1', name: 'Solvarium Bridge Demo #1', shelf: 'demos', industry: 'Construction · civils', desc: 'Solvarium synthetic bridge construction — 5-period benchmark, resource-constrained leveling comparison. Benchmark only: no baseline, scenarios, alerts or risks.', scope: 'benchmark', spiderJson: 'solvarium-demo/corridor_1.json', location: 'Solvarium Demo' },
  { key: 'demo-spider-2', code: 'SP-ROAD-2', name: 'Solvarium Bridge Demo #2', shelf: 'demos', industry: 'Construction · civils', desc: 'Solvarium synthetic bridge construction — 5-period benchmark, resource-constrained leveling comparison. Benchmark only: no baseline, scenarios, alerts or risks.', scope: 'benchmark', spiderJson: 'solvarium-demo/corridor_2.json', location: 'Solvarium Demo' },
  { key: 'demo-spider-3', code: 'SP-ROAD-3', name: 'Solvarium Bridge Demo #3', shelf: 'demos', industry: 'Construction · civils', desc: 'Solvarium synthetic bridge construction — 5-period benchmark, resource-constrained leveling comparison. Benchmark only: no baseline, scenarios, alerts or risks.', scope: 'benchmark', spiderJson: 'solvarium-demo/corridor_3.json', location: 'Solvarium Demo' },
  { key: 'demo-spider-4', code: 'SP-ROAD-4', name: 'Solvarium Bridge Demo #4', shelf: 'demos', industry: 'Construction · civils', desc: 'Solvarium synthetic bridge construction — 5-period benchmark, resource-constrained leveling comparison. Benchmark only: no baseline, scenarios, alerts or risks.', scope: 'benchmark', spiderJson: 'solvarium-demo/corridor_4.json', location: 'Solvarium Demo' },
  { key: 'demo-spider-5', code: 'SP-ROAD-5', name: 'Demo and benchmark: Solvarium Bridge #5', shelf: 'demos', industry: 'Construction · civils', desc: 'Solvarium synthetic bridge construction (Spider format): resource-constrained schedule, floats, drag. The Benchmark button scores this app against the stored schedule.', spiderJson: 'solvarium-demo/corridor_5.json', location: 'Solvarium Demo' },
  { key: 'tutorial-spider-5', code: 'TUT-ROAD5', name: 'Tutorial · Solvarium Bridge #5 walkthrough', shelf: 'templates', industry: 'Construction · civils', desc: 'Solvarium Bridge #5 (Spider format) with the guided tour of the schedule views.', spiderJson: 'solvarium-demo/corridor_5.json', location: 'Solvarium Demo', tutorial: true },
  // synthetic sample projects (projects/samples.js): one per project type, the three marked Spider carry a Spider source (Spider RSC)
  { key: 'sample-offshore', code: 'SMP-OFF', name: 'Offshore installation campaign', shelf: 'demos', industry: 'Offshore · T&I with vessels', desc: '80 activities, 3 platforms, pipelines, heavy-lift and pipelay vessels, 7-day calendar.', sample: 'offshore', location: 'Sample' },
  { key: 'sample-refinery', code: 'SMP-REF', name: 'Refinery turnaround', shelf: 'demos', industry: 'Process · shutdown · Spider source', desc: '121 activities, 9 craft pools, 6-day week. Opens with a Spider source (Spider RSC).', sample: 'refinery', location: 'Sample' },
  { key: 'sample-road', code: 'SMP-RD', name: 'Highway upgrade', shelf: 'demos', industry: 'Construction · civils', desc: '69 activities, 6 segments, 2 bridges, one paving crew, 6-day week.', sample: 'road', location: 'Sample' },
  { key: 'sample-tower', code: 'SMP-HR', name: 'High-rise building', shelf: 'demos', industry: 'Construction · buildings · Spider source', desc: '127 activities, 16 floors on one tower crane. Opens with a Spider source (Spider RSC).', sample: 'tower', location: 'Sample' },
  { key: 'sample-hospital', code: 'SMP-HSP', name: 'Hospital fit-out', shelf: 'demos', industry: 'Healthcare · fit-out', desc: '64 activities, 5 clinical zones, infection-control hold points, medical gas.', sample: 'hospital', location: 'Sample' },
  ...RULEBOOK_DEMO_CATALOG,
  { key: 'sample-datacentre', code: 'SMP-DC', name: 'Data-centre build', shelf: 'demos', industry: 'Industrial · data centre · Spider source', desc: '54 activities, 4 data halls, 5-level commissioning. Opens with a Spider source (Spider RSC).', sample: 'datacentre', location: 'Sample' },
  { key: 'sample-software', code: 'SMP-SW', name: 'Software release', shelf: 'demos', industry: 'Software · release train', desc: '57 activities, 6 epics, QA cycles, go / no-go gate, hypercare.', sample: 'software', location: 'Sample' },
  { key: 'sample-harbour', code: 'SMP-HV', name: 'Harbour Viaduct', shelf: 'demos', industry: 'Construction · bridge refurbishment', desc: '258 activities, 13 zones, 4 crews, two bearing batches, 6-day week.', sample: 'harbour', location: 'Sample' },
  // Model tab sample (projects/modelSample.js): recipes, IFC baseline, BoQ zones and BIM links on one building; the BIM workspace opens its model by itself
  { key: 'sample-model', code: 'SMP-MDL', name: 'Model demo building', shelf: 'demos', industry: 'Construction · BIM and ALICE', desc: 'Two-storey frame, 31 IFC elements, 7 ALICE recipes, 98 activities; BoQ zones and every element linked for 4D. Try the Model tab on it.', model: true, location: 'Sample' },
  // XLG-238 synthetic demos of the Solvarium for Excel add-in (projects/xlgDemos.js): every ribbon command of the three ADD-IN tabs shows numbers on one of them
  { key: 'xlg-vessel', code: 'XLG-VSL', name: 'Offshore campaign (vessel workbook)', shelf: 'demos', industry: 'Offshore · Excel vessel Gantt', desc: 'Vessel workbook (.xlsm): HLV, DSV and PLV rows, 40 bars on 6 platforms, Name Manager, NTP sheet, field coordinates. One sequence break, two SIMOPS.', xlg: 'vessel', location: 'Sample' },
  { key: 'xlg-dsv', code: 'XLG-DSV', name: 'DSV tie-in campaign', shelf: 'demos', industry: 'Offshore · DSV book', desc: 'Five sealines and the demob from the DSV book: hourly Gantt, cut-offs, logbook, charter, dashboard, registers. Excel book only: no seeded baseline, scenarios, alerts or risks.', scope: 'excel', xlg: 'dsv', location: 'Sample' },
  { key: 'xlg-hlvplv', code: 'XLG-HLP', name: 'HLV and PLV campaign', shelf: 'demos', industry: 'Offshore · HLV and PLV books', desc: 'HLV platforms and work packs, PLV lay per line: lifts, hook-up, SIMOPS, KP Gantt, lay log, tally, field reports.', xlg: 'hlvplv', location: 'Sample' },
  { key: 'xlg-contract', code: 'XLG-CD', name: 'Contract completion dates', shelf: 'demos', industry: 'Offshore · contract', desc: 'CD book and Exhibit C pack on the project, one handover milestone per open CD: register, calculation, monitor, risk, standards, rates.', xlg: 'contract', location: 'Sample' },
];
export const catalogEntry = (key: string): CatalogEntry | null => CATALOG.find(c => c.key === key) || null;
export const isTutorial = (p: { code?: string; name?: string }): boolean => /^TUT/.test(p.code || '') || /tutorial/i.test(p.name || '');
export const isDemoGalleryProject = (p?: { kind?: string; code?: string; name?: string; [key: string]: unknown } | null): boolean => !!p && (p.kind === 'demo' || isTutorial(p) || p.code === 'DEMO' || /^DEMO-/.test(p.code || ''));

// ---------- dates (ISO yyyy-mm-dd, UTC) ----------
export const isoToday = () => new Date().toISOString().slice(0, 10);
import { isoAddDays as addDays } from '../util/dates.ts'; // CODE-17
export { addDays };
const validIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z'));
// DATE-01: a slot labelled "data date" must show the schedule's own status date, never the wall-clock day of the save
// (the mechanism projects/redate.ts restores for older stored rows): derive the version date from the payload being
// filed - its day 0 anchor plus the data day the file carries - using the same anchor chain the screens read
// (explicit start date, else the house day-0 default), so no surface can disagree about "the" data date.
export const HOUSE_DAY0 = '2024-07-15'; // the same default the open-schedule views use when a payload states no start (state/io.js day0)
const fileDataIso = (pl, st) => {
  let s = String(st == null ? '' : st).slice(0, 10);
  if (!validIso(s)) s = String((pl && pl.startDate) || '').slice(0, 10);
  if (!validIso(s)) s = HOUSE_DAY0;
  const d = pl && Number.isInteger(pl.dataDate) && pl.dataDate >= 0 ? pl.dataDate : 0;
  return addDays(s, d);
};
// Version period rule for schedules: any data date; Save version = +7 days.
export const nextPeriod = (iso) => addDays(iso, 7);
export const versionLabel = (ver) => 'Update ' + ver;
export function fmtDate(iso) {
  if (!validIso(iso)) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + String(d.getUTCDate()).padStart(2, '0') + '-' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(2);
}
export function ago(iso) {
  const ms = Date.now() - Date.parse(iso || 0);
  if (!(ms >= 0) || ms < 60000) return 'just now';
  const m = Math.floor(ms / 60000); if (m < 60) return m + ' min ago';
  const h = Math.floor(m / 60); if (h < 48) return h + ' h ago';
  return Math.floor(h / 24) + ' d ago';
}

// ---------- payload (engine project) serialization ----------
// Calendars carry typed arrays; store their inputs and rebuild with makeCalendar.
export function serializeProject(p) {
  const calendars = Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]) => [k, {
    id: c.id, name: c.name, week: c.week, day0: c.day0, horizon: c.horizon, exceptions: c.exceptions || [], workExceptions: c.workExceptions || [],
  }]));
  return JSON.stringify({ ...p, calendars }, (k, v) => (v instanceof Set ? { __set: [...v] } : v));
}
export function reviveProject(E, text) {
  const p = JSON.parse(text, (k, v) => (v && typeof v === 'object' && Array.isArray(v.__set) ? new Set(v.__set) : v));
  p.calendars = Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]) => [k,
    E.makeCalendar(c.id, c.name, c.week, c.day0, c.horizon, { nonWorkDays: c.exceptions, workDays: c.workExceptions })]));
  return migrateSpiderSource(p); // a version saved before the Spider source carried the resource columns loads clean (io/spider.js)
}
export function blankProject(E) {
  const H = 60, wk5 = [1, 1, 1, 1, 1, 0, 0], wk7 = [1, 1, 1, 1, 1, 1, 1];
  return {
    key: 'blank', name: 'New project', unit: 'wd', horizon: H, defaultCal: 'wd5',
    calendars: { wd5: E.makeCalendar('wd5', '5-day week', wk5, 0, H), all7: E.makeCalendar('all7', '24/7', wk7, 0, H) },
    resources: [{ id: 'CREW', name: 'Crew', cap: 1, rate: 200, color: '#3E7CB1' }],
    activities: [
      { id: 'A1', name: 'Start', dur: 0, preds: [], req: {}, crash: null, cal: 'wd5' },
      { id: 'A2', name: 'First activity', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { CREW: 1 }, crash: null, cal: 'wd5' },
      { id: 'A3', name: 'Finish', dur: 0, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'wd5' },
    ],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
  };
}

const memoryStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// E = engine module; fetchText(name) → Promise<string> for catalog .sm files.
// plan: null (local / offline build: no limits) or 'free' / { activeLimit, archivesPerWeek } (F46).
// clock: () => ms (tests); user: name written to the audit log (a string or a () => string; unset = the signed-in
// member projects/auditLog.ts knows, else 'local user').
// planApi (T-14-12, projects/planApi.js): signed in, the server decides every import, archive and un-archive and
// holds the slot counter and audit log; `plan` is then ignored and nothing is enforced twice.
export function createStore({ E, storage, fetchText, plan = null, clock = () => Date.now(), user = null, planApi = null }) {
  const PLAN = planApi ? null : plan === 'free' ? FREE_PLAN : plan ? { ...FREE_PLAN, ...plan } : null;
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  const read = () => { try { return JSON.parse(st.getItem(KEY) || 'null') || { seq: 0, projects: [], audit: [] }; } catch { return { seq: 0, projects: [], audit: [] }; } };
  const write = (db) => st.setItem(KEY, JSON.stringify(db));
  const pkey = (cid) => KEY + '.p.' + cid;
  const fail = (msg) => { throw new Error(msg); };
  const now = () => new Date(clock()).toISOString();
  const remoteOn = () => st.mode === 'remote' && st.org;
  const remoteCall = async (method, path, body) => {
    const r = await fetch('/api/orgs/' + encodeURIComponent(st.org) + path, {
      method, credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok) fail((d && d.error) || ('HTTP ' + r.status));
    return d;
  };
  const who = () => (typeof user === 'function' ? user() : user) || auditUser();
  const audit = (db, row) => { db.audit = [...(db.audit || []), { at: now(), user: who(), ...row }].slice(-200); };
  // Archived projects, and the ones a downgrade put beyond the plan limit (readOnlyIds), take no changes.
  const readOnlyRow = (db, p) => {
    const snap = planApi && planApi.snapshot;
    if (snap) return p.plan_id != null && (snap.readOnlyIds || []).includes(p.plan_id);
    return !!PLAN && planStatus(db.projects, db.archives || [], clock(), PLAN).readOnlyIds.includes(p.id);
  };
  const writable = (p, db) => {
    if (p.archived_at) fail(p.name + ' is archived and read-only');
    if (readOnlyRow(db || read(), p)) fail(p.name + ' is read-only: it is beyond the plan limit. Archive another project or upgrade to change it.');
  };
  // F46: one decision, audited; refusals are written before the throw. Runs synchronously on `db`.
  const gate = (db, action, args, subject) => {
    const d = decide(action, { projects: db.projects, archives: db.archives || [], now: clock(), plan: PLAN || FREE_PLAN, ...args });
    if (!PLAN) { // local / offline build: no limits; archive actions are still logged
      if (action !== 'import') audit(db, { action, subject, result: 'allow', message: 'no plan limits' });
      return { allow: true, revisionOf: d.revisionOf };
    }
    audit(db, { action, subject, result: d.allow ? 'allow' : 'refuse', message: d.message });
    if (!d.allow) { write(db); const e = new Error(d.message); e.planRefused = true; throw e; }
    return d;
  };
  // The server's decision, before the local read-check-write; a refusal throws like the local gate does.
  const planGate = async (action, body) => {
    const d = await planApi.act(action, body);
    if (!d.allow) { const e = new Error(d.message); e.planRefused = true; e.code = d.code; throw e; }
    return d.projectId ?? null;
  };
  // The records the server refused (HTTP 402: the project has no plan entry, is archived or read-only): the storage
  // rolled its copy back, so this throws the refusal like a plan refusal. A no-op for localStorage.
  const settle = async () => {
    if (!st.flush) return;
    await st.flush();
    const r = st.takeRefusal && st.takeRefusal();
    while (st.takeRefusal && st.takeRefusal()) { /* one refusal is reported; the rest of this batch is the same cause */ }
    if (r) { const e = new Error(r.message || 'The plan service refused this change.'); e.planRefused = true; e.code = r.code; throw e; }
  };
  // A project written before the server gate has no plan entry: take one through the plan route before it is
  // changed (a refusal, e.g. over the free limit after a downgrade, stops the change like any plan refusal).
  const adopt = async (id) => {
    if (!planApi) return;
    const db = read(), p = find(db, id);
    if (p.kind === 'catalog' || p.plan_id != null) return;
    const planId = await planGate('import', { identity: p.identity || { short: p.code, db: 'local' }, name: p.name });
    const db2 = read(), p2 = find(db2, id); p2.plan_id = planId; write(db2);
  };
  const freshIdentity = () => ({ short: 'SM-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), db: 'local' });
  const find = (db, id) => db.projects.find(p => p.id === id) || fail('Project not found');
  const findCut = (db, cid) => {
    for (const p of db.projects) { const c = p.cutoffs.find(x => x.id === cid); if (c) return [p, c]; }
    return fail('Version not found');
  };
  const uniqueCode = (db, base) => {
    const b = String(base || 'NEW').toUpperCase().replace(/[^A-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 14) || 'NEW';
    const taken = new Set(db.projects.map(p => p.code));
    if (!taken.has(b)) return b;
    for (let i = 2; ; i++) if (!taken.has(b + '-' + i)) return b + '-' + i;
  };
  const rkey = (cid) => KEY + '.r.' + cid;
  const readRecs = (cid) => { try { return JSON.parse(st.getItem(rkey(cid)) || 'null') || {}; } catch { return {}; } };
  // copy the records of one version to another: every kind, or only the carried ones
  const copyRecs = (from, to, carriedOnly) => {
    const kept = Object.fromEntries(Object.entries(readRecs(from)).filter(([, b]) => !carriedOnly || b.carry));
    if (Object.keys(kept).length) st.setItem(rkey(to), JSON.stringify(kept));
  };
  const hashOfPayload = (raw) => { try { const r = JSON.parse(raw); return r && r.project && Array.isArray(r.project.activities) ? projectHash(r.project) : null; } catch { return null; } };
  const getPayload = cid => {
    const raw = st.getItem(pkey(cid));
    return raw?.startsWith('demo-z64:') ? unpackText(raw.slice(9)) : raw;
  };
  const putPayload = (cid, project, startDate, demo = false) => {
    const raw = JSON.stringify({ schema: PAYLOAD_SCHEMA, project: serializeProject(project), startDate: startDate || null });
    st.setItem(pkey(cid), demo && !storage && raw.length > 100000 ? 'demo-z64:' + packText(raw) : raw);
  };
  const addCutoff = (db, p, { label, cutoff_date, notes, ver }, project, startDate) => {
    const c = { id: ++db.seq, project_id: p.id, label, cutoff_date, ver, notes: notes || '', activity_count: project.activities.length };
    putPayload(c.id, project, startDate, p.kind === 'demo');
    p.cutoffs.push(c);
    return c;
  };
  const catalogProject = async (entry) => {
    if (entry.key === 'blank') return blankProject(E);
    if (entry.dataset) {
      const p = E.datasets[entry.dataset]();
      if (entry.dataset === 'construction') {
        const { enrichDemoProject } = await import('./demoEnrich.ts');
        return enrichDemoProject(p, 'riverside', { chartName: 'Riverside Depot — Time x Location' });
      }
      return p;
    }
    if (entry.sample) return (await import('./samples.ts')).buildSample(entry.sample, { enrich: true });
    if (entry.model) return (await import('./modelSample.ts')).buildModelDemo();
    if (entry.xlg) {
      if (entry.xlg === 'vessel') await preloadIoWasm();
      return (await import('./xlgDemos.ts')).buildXlgDemo(entry.xlg);
    }
    if (entry.spiderJson) {
      const [text] = await Promise.all([fetchText(entry.spiderJson), preloadIoWasm()]);
      const { project } = spiderToProject(text, {});
      project.name = entry.name; // key stays 'custom': a Spider project opens on the Spider calculation profile (state/spider.js calcProfile)
      if (!entry.scope) {
        const { enrichDemoProject } = await import('./demoEnrich.ts');
        const isMeu = entry.key === 'demo-meupredio';
        const isFpso = entry.key === 'demo-fpso';
        return enrichDemoProject(project, isMeu ? 'meupredio' : isFpso ? 'fpso' : 'bridge', isMeu
          ? { locUnit: 'floor', stepSpan: 1, chartName: 'MeuPredio 2022 — Floors (Time x Location)' }
          : isFpso
            ? { chartName: 'FPSO Atlantico Sul — Modules M01..M10 & Commissioning Systems (Time x Location)', epsPath: ['Solvarium Enterprise Portfolio', 'Offshore Deepwater EPCIC', 'FPSO Atlantico Sul'] }
            : { chartName: entry.name + ' — Time x Location' });
      }
      return project;
    }
    const text = await fetchText(entry.sm);
    return E.buildFromSMText(text, entry.sm);
  };

  // Snapshot cache (T-56-07): KEY.portfolio = { [projectId]: { sig, snap } } beside the index. The signature holds
  // every version id and date, the last update and the simulation, so saving or deleting a version rebuilds
  // that project on the next read. Failed snapshots are not cached, so Retry reads the project again.
  const PF = KEY + '.portfolio';
  const readPf = () => { try { return JSON.parse(st.getItem(PF) || 'null') || {}; } catch { return {}; } };
  const pfSig = (row, s) => JSON.stringify([row.updated_at, row.archived_at || null, row.cutoffs.map(c => c.id + '@' + c.cutoff_date), s || null]);
  const cachedSnapshot = (row, sim, all, force) => {
    const s = sim ? sim(row) : null, sig = pfSig(row, s);
    if (!force && all[row.id] && all[row.id].sig === sig) return all[row.id].snap;
    const snap = snapshotOf(row, () => s);
    if (snap.error) delete all[row.id]; else all[row.id] = { sig, snap };
    return snap;
  };
  const writePf = (all) => { try { st.setItem(PF, JSON.stringify(all)); } catch (e) { bestEffort('portfolio cache write')(e); } };
  const snapshotOf = (row, sim) => {
    try {
      const versions = []; let err = null;
      for (const c of [...row.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)).slice(-TREND_MAX)) {
        try {
          const raw0 = JSON.parse(getPayload(c.id) || 'null'); if (!raw0) throw new Error('version ' + c.label + ' has no data');
          const raw = readPayload(raw0);
          versions.push({ cutoff: c, project: reviveProject(E, raw.project), startDate: raw.startDate });
        } catch (e) { err = e.message; }
      }
      if (!versions.length) return failedSnapshot(row, err || 'no versions');
      const r = portfolioRow(E, row, versions, sim ? sim(row) : null);
      return Object.fromEntries(SNAPSHOT_FIELDS.map(k => [k, r[k]]));
    } catch (e) { return failedSnapshot(row, e.message); }
  };

  return {
    // GET /api/projects — my + demo, newest first
    async projects() {
      return read().projects.filter(p => p.kind !== 'catalog')
        .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '') || b.id - a.id);
    },
    // POST /api/projects { from_template?, code?, name?, location?, industry?, contract_no?, notes?, cutoff_date?, project?, startDate? }
    // `project` (an engine project, e.g. from a file import) creates a blank-kind project with that payload.
    async createProject(body = {}) {
      const entry = catalogEntry(String(body.from_template || 'blank').toLowerCase()) || fail('Unknown template');
      if (body.cutoff_date && !validIso(body.cutoff_date)) fail('Date must be yyyy-mm-dd');
      const payload = body.project || (entry.rulebook ? (await import('../demos/rulebookDemos.ts')).buildRulebookDemo(entry.rulebook, E) : await catalogProject(entry));
      // with no identity (a template or blank project) the project always takes a slot of its own
      // body.schedmateId (a file import): the project keeps that SchedMate ID, so it is not keyed on a short name that changes monthly
      const identity = body.identity || (body.schedmateId ? { ...freshIdentity(), schedmateId: String(body.schedmateId) } : null);
      const planId = planApi ? await planGate('import', { identity: identity || freshIdentity(), name: body.name || payload.name || entry.name }) : null;
      const db = read();
      // F46: identity match → new revision of that project (no slot); else a slot is needed.
      const g = gate(db, 'import', { identity }, (body.name || payload.name || entry.name) + (identity ? ' · ' + identity.short : ''));
      if (g.revisionOf) {
        const p = find(db, g.revisionOf);
        const ver = Math.max(...p.cutoffs.map(x => x.ver)) + 1;
        const anc = body.startDate || payload.startDate;
        addCutoff(db, p, { label: versionLabel(ver), cutoff_date: body.cutoff_date || fileDataIso(payload, anc) || isoToday(), ver }, payload, anc);
        p.updated_at = now(); write(db);
        await settle();
        return p;
      }
      const clone = entry.key !== 'blank' && !body.project;
      const p = {
        id: ++db.seq, code: uniqueCode(db, body.code || entry.code),
        name: body.name || (clone ? entry.name + ' copy' : entry.key === 'blank' && !body.project ? 'New project' : payload.name || 'Imported project'),
        location: body.location ?? (entry.location || ''), industry: body.industry ?? entry.industry, contract_no: body.contract_no || '',
        kind: clone ? 'demo' : 'my', notes: body.notes || '', cutoffs: [], updated_at: now(), ...(!clone && defaultStorage(loadStorages()) ? { storage: defaultStorage(loadStorages()) } : {}),
        ...(identity ? { identity } : {}), ...(body.ai_built ? { ai_built: String(body.ai_built) } : {}), ...(planId != null ? { plan_id: planId } : {}), archived_at: null,
      };
      db.projects.push(p);
      // canvas boards step 3: a demo without a stated limit opens with its baseline, scenarios, alerts and risks (projects/demoPack.js)
      const Pack = clone && entry.shelf === 'demos' && !entry.scope ? await import('./demoPack.ts') : null, startDate = body.startDate || payload.startDate;
      let pack = null;
      try { pack = Pack ? Pack.demoPack(E, payload, { now: clock(), startDate: startDate || '2024-07-15' }) : null; } catch (e) { console.warn('demo pack left out:', e.message); } // a demo always opens, with or without its pack
      if (pack && entry.rulebook) {
        const { rulebookDemoRiskOverrides } = await import('../demos/rulebookDemos.ts');
        const ov = rulebookDemoRiskOverrides(payload);
        if (ov) { pack.inputs = ov.inputs; pack.risks = ov.risks; }
      }
      const firstMeta = clone && Array.isArray(entry.spiderUpdates) && entry.spiderUpdates[0] ? entry.spiderUpdates[0] : null;
      const filed = pack ? pack.project : payload;
      const c1 = addCutoff(db, p, {
        label: firstMeta ? firstMeta.label : versionLabel(1),
        cutoff_date: body.cutoff_date || (firstMeta ? firstMeta.cutoff_date : entry.cutoffDate) || fileDataIso(filed, startDate) || isoToday(),
        ver: 1,
      }, filed, startDate);
      const loadedVersions = [{ cutoff: c1, project: pack ? pack.project : payload, startDate }];
      if (clone && Array.isArray(entry.spiderUpdates) && entry.spiderUpdates.length > 1) {
        const { enrichDemoProject } = await import('./demoEnrich.ts');
        for (const u of entry.spiderUpdates.slice(1)) {
          const uText = await fetchText(u.spiderJson);
          const { project: uProj0 } = spiderToProject(uText, {});
          uProj0.name = entry.name;
          const uProj = enrichDemoProject(uProj0, entry.key === 'demo-fpso' ? 'fpso' : 'bridge', {
            chartName: 'FPSO Atlantico Sul — Modules M01..M10 & Commissioning Systems (Time x Location)',
            epsPath: ['Solvarium Enterprise Portfolio', 'Offshore Deepwater EPCIC', 'FPSO Atlantico Sul'],
          });
          const cu = addCutoff(db, p, { label: u.label, cutoff_date: entry.key === 'demo-fpso' && uProj.startDate && Number.isFinite(uProj.dataDate) ? addDays(uProj.startDate, uProj.dataDate) : u.cutoff_date, ver: u.ver }, uProj, uProj.startDate || startDate);
          loadedVersions.push({ cutoff: cu, project: uProj, startDate: uProj.startDate || startDate });
        }
      }
      write(db);
      if (pack) { try { Pack.storePack(this, typeof localStorage !== 'undefined' ? localStorage : st, p, c1, pack, startDate); } catch (e) { console.warn('demo pack not stored:', e.message); } } // storage full
      if (clone && entry.key === 'demo-fpso' && loadedVersions.length > 1) {
        try {
          const { seedFpsoLifecycleRecords } = await import('../demos/fpsoLifecycle.ts');
          await seedFpsoLifecycleRecords({ store: this, row: p, loadedVersions });
        } catch (e) { console.warn('fpso lifecycle records left out:', e.message); }
      }
      // XLG-238: the vessel workbook demo keeps its workbook with the version, as an imported vessel book does (sourceXlsx.js)
      if (clone && entry.xlg === 'vessel') {
        const X = await import('./xlgDemos.ts'), { saveSourceXlsx } = await import('./sourceXlsx.ts');
        saveSourceXlsx(this, c1.id, X.vesselBook(), { name: X.VESSEL_FILE, sheet: X.VESSEL_SHEET });
      }
      await settle();
      return p;
    },
    async patchProject(id, body = {}) {
      await adopt(id);
      const db = read(); const p = find(db, id); writable(p, db);
      if (body.code !== undefined && String(body.code).toUpperCase() !== p.code) {
        const code = String(body.code).trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(code)) fail('Code: letters, digits and - only (max 16)');
        if (db.projects.some(x => x.id !== id && x.code === code)) fail('Code ' + code + ' is already used');
        p.code = code;
      }
      for (const k of ['name', 'location', 'industry', 'contract_no', 'notes']) if (body[k] !== undefined) p[k] = String(body[k]);
      if (body.storage !== undefined) { if (body.storage) p.storage = String(body.storage); else delete p.storage; } // a storage of projects/storages.js; empty = the root
      p.updated_at = now(); write(db); await settle(); return p;
    },
    // DELETE /api/projects/:id { code } — typed-code match, never catalog, never the last `my` project; audited.
    // allowLast: the AI builder's Undo may remove the project it just created even when it is the only one.
    async deleteProject(id, code, { allowLast = false } = {}) {
      const db = read(); const p = find(db, id);
      if (p.kind === 'catalog') fail('Catalog projects cannot be deleted');
      if (String(code || '').trim().toUpperCase() !== p.code) fail('Confirmation code does not match');
      if (!allowLast && p.kind === 'my' && db.projects.filter(x => x.kind === 'my').length <= 1) fail('Cannot delete the last remaining project');
      for (const c of p.cutoffs) { st.removeItem(pkey(c.id)); st.removeItem(rkey(c.id)); st.removeItem(KEY + '.l.' + c.id); } // .l.: its shared unsaved edits (live.js)
      db.projects = db.projects.filter(x => x.id !== id);
      db.audit = [...(db.audit || []), { at: now(), action: 'delete', code: p.code, name: p.name }].slice(-200);
      write(db);
      const s = this.session(); if (s && s.project_id === id) st.removeItem(KEY + '.session');
      await settle();
    },
    // POST /api/projects/:id/duplicate — whole tree, unique code, " copy", kind 'my'
    async duplicateProject(id) {
      // a copy is a project of its own: signed in, it takes a slot through the plan route (and none of the source's identity)
      const planId = planApi ? await planGate('import', { identity: freshIdentity(), name: find(read(), id).name + ' copy' }) : null;
      const db = read(); const src = find(db, id);
      const p = { ...src, id: ++db.seq, code: uniqueCode(db, src.code), name: src.name + ' copy', kind: 'my', cutoffs: [], updated_at: now(), archived_at: null };
      if (planApi) { delete p.identity; p.plan_id = planId; }
      for (const c of src.cutoffs) {
        const n = { ...c, id: ++db.seq, project_id: p.id };
        st.setItem(pkey(n.id), st.getItem(pkey(c.id)));
        copyRecs(c.id, n.id, false);
        p.cutoffs.push(n);
      }
      db.projects.push(p); write(db); await settle(); return p;
    },
    // PATCH /api/cutoffs/:id { label?, cutoff_date?, notes?, parity? } — a date change does not clone;
    // parity = { state, mismatches, at }: the last parity result of that version (Assurance · Parity cards)
    async patchCutoff(cid, body = {}) {
      await adopt(findCut(read(), cid)[0].id);
      const db = read(); const [p, c] = findCut(db, cid); writable(p, db);
      if (body.cutoff_date !== undefined) {
        if (!validIso(body.cutoff_date)) fail('Date must be yyyy-mm-dd');
        if (p.cutoffs.some(x => x.id !== cid && x.cutoff_date === body.cutoff_date)) fail('Another version already uses ' + body.cutoff_date);
        if (body.cutoff_date !== c.cutoff_date) c.dated_by = 'user'; // WF-T21: a date typed by the user is never re-dated (projects/redate.js)
        c.cutoff_date = body.cutoff_date;
      }
      if (body.label !== undefined) c.label = String(body.label).trim() || c.label;
      if (body.notes !== undefined) c.notes = String(body.notes);
      if (body.parity !== undefined) c.parity = body.parity && { state: String(body.parity.state), mismatches: body.parity.mismatches ?? null, at: body.parity.at || now() };
      p.updated_at = now(); write(db); await settle(); return c;
    },
    // Parity of one version (Assurance · Parity): run records a fresh result, read returns it (or
    // 'not_checked'), markParityStale flags a recorded result stale after the version's data changed.
    // run(cid, check): check() → { state, mismatches } (the caller runs the analysis CPM on its file).
    async runParity(cid, check) {
      const r = await check();
      const parity = (await this.patchCutoff(cid, { parity: { state: r.state, mismatches: r.mismatches ?? null } })).parity;
      const [p, c] = findCut(read(), cid); // the audit trail: who ran the parity check, on which version, and how it came out
      logAudit('parity', { project: p.code, version: c.label, subject: 'Parity', result: r.state, message: r.state + (r.mismatches != null ? ' · ' + r.mismatches + ' mismatches' : '') });
      return parity;
    },
    readParity(cid) { const [, c] = findCut(read(), cid); return c.parity ? { ...c.parity } : { state: 'not_checked', mismatches: null, at: null }; },
    markParityStale(cid, reason = 'data changed') {
      const db = read(); const [p, c] = findCut(db, cid);
      if (!c.parity || c.parity.state === 'stale') return c.parity ? { ...c.parity } : null;
      c.parity = { ...c.parity, state: 'stale', was: c.parity.state, reason: String(reason), stale_at: now() };
      p.updated_at = now(); write(db); return { ...c.parity };
    },
    // POST /api/cutoffs/:id/save-version { cutoff_date?, label?, notes?, project?, startDate? }
    // Clones the source version (or the caller's working state, passed as `project`) to ver+1, next period.
    async saveVersion(cid, body = {}) {
      await adopt(findCut(read(), cid)[0].id);
      const db = read(); const [p, src] = findCut(db, cid); writable(p, db);
      const ver = Math.max(...p.cutoffs.map(x => x.ver)) + 1;
      const latest = p.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b));
      const date = body.cutoff_date || nextPeriod(latest.cutoff_date > src.cutoff_date ? latest.cutoff_date : src.cutoff_date);
      if (!validIso(date)) fail('Date must be yyyy-mm-dd');
      if (p.cutoffs.some(x => x.cutoff_date === date)) fail('A version already exists for ' + date);
      const base = body.project ? null : JSON.parse(getPayload(src.id) || 'null');
      if (!body.project && !base) fail('Source version has no data');
      const c = { id: ++db.seq, project_id: p.id, label: body.label || versionLabel(ver), cutoff_date: date, ver, notes: body.notes || '', from: { id: src.id, label: src.label }, fromHash: hashOfPayload(getPayload(src.id)), // WS-003: the version this one was cloned from, and its logic hash then (the Outdated column)
        activity_count: body.project ? body.project.activities.length : src.activity_count };
      p.cutoffs.push(c); p.updated_at = now();
      try {
        if (body.project) putPayload(c.id, body.project, body.startDate, p.kind === 'demo');
        else { const { migrated, ...b } = readPayload(base); st.setItem(pkey(c.id), p.kind === 'demo' && !migrated ? st.getItem(pkey(src.id)) : JSON.stringify(b)); } // a v2 payload is copied as v3
        copyRecs(src.id, c.id, true);
        write(db);
      } catch (e) { // storage full (or blocked): roll back every key this version wrote; the index was never written
        try { st.removeItem(pkey(c.id)); st.removeItem(rkey(c.id)); } catch (e) { bestEffort('rollback storage keys')(e); }
        fail('Storage is full: ' + c.label + ' was not written and ' + src.label + ' is unchanged. Delete old versions or export a project, then try again. (' + (e && e.name || 'error') + ')');
      }
      await settle();
      return c;
    },
    async saveInPlace(cid, body = {}) {
      await adopt(findCut(read(), cid)[0].id);
      const db = read(); const [p, c] = findCut(db, cid); writable(p, db);
      if (body.cutoff_date !== undefined) {
        if (!validIso(body.cutoff_date)) fail('Date must be yyyy-mm-dd');
        if (p.cutoffs.some(x => x.id !== cid && x.cutoff_date === body.cutoff_date)) fail('Another version already uses ' + body.cutoff_date);
        if (body.cutoff_date !== c.cutoff_date) c.dated_by = 'user';
        c.cutoff_date = body.cutoff_date;
      }
      if (body.label !== undefined) c.label = String(body.label).trim() || c.label;
      if (body.notes !== undefined) c.notes = String(body.notes);
      if (body.project) {
        try {
          putPayload(c.id, body.project, body.startDate, p.kind === 'demo');
          c.activity_count = body.project.activities.length;
        } catch (e) {
          fail('Storage is full: ' + c.label + ' was not saved. Delete old versions or export a project, then try again. (' + (e && e.name || 'error') + ')');
        }
      }
      p.updated_at = now(); write(db); await settle(); return c;
    },
    // Remove one version (never the only one) with its payload and records: the AI builder's Undo.
    async deleteCutoff(cid) {
      const db = read(); const [p] = findCut(db, cid); writable(p, db);
      if (p.cutoffs.length <= 1) fail('Cannot delete the only version');
      p.cutoffs = p.cutoffs.filter(x => x.id !== cid);
      st.removeItem(pkey(cid)); st.removeItem(rkey(cid)); st.removeItem(KEY + '.l.' + cid);
      p.updated_at = now(); write(db); await settle(); return true;
    },
    // Payload of one version → { project (engine-ready), startDate }
    // WF-T21 · the one-time re-date of a first version an import stored under the save date before WF-T04 (projects/redate.js has the rule);
    // saves = the audit rows. Idempotent; the stored date is kept in `redated.from`; a read-only project is left alone. -> the changes made
    async redateImports(saves) {
      const db = read(), dataDateOf = (cid) => {
        try { const raw = readPayload(JSON.parse(getPayload(cid) || 'null')), pj = typeof raw.project === 'string' ? JSON.parse(raw.project) : raw.project, d = pj && pj.dataDate;
          return Number.isInteger(d) && d > 0 && /^\d{4}-\d{2}-\d{2}/.test(String(raw.startDate || '')) ? addDays(String(raw.startDate).slice(0, 10), d) : null; } catch (e) { bestEffort('re-date: an unreadable version payload is left alone')(e); return null; } };
      const fixes = importRedates(db.projects, { dataDateOf, saves }).filter(f => { const p = find(db, f.projectId); return !p.archived_at && !readOnlyRow(db, p); });
      for (const f of fixes) { const [, c] = findCut(db, f.cid); c.redated = { from: f.from, at: now(), rule: 'first version of an import: the data date, not the save date' }; c.cutoff_date = f.to; }
      if (fixes.length) { write(db); await settle(); }
      return fixes;
    },
    async loadVersion(cid) {
      const raw0 = JSON.parse(getPayload(cid) || 'null');
      if (!raw0) fail('Version has no data');
      const raw = readPayload(raw0);
      let project = reviveProject(E, raw.project);
      const row = read().projects.find(p => p.kind === 'demo' && p.cutoffs.some(c => c.id === cid));
      if (row && !project.ext?.F187?.rulebookModel && !project.ext?.SPMODES?.trainingVersion) {
        const { trainingDemo } = await import('./demoTraining.ts');
        project = trainingDemo(project, row.industry?.includes('Offshore') ? 'offshore' : 'riverside', raw.startDate);
      }
      return { project, startDate: raw.startDate };
    },
    // GET /api/cutoffs/:a/compare/:b (T-30-08) → { diff } (forensic change list, diffRevisions shape) or { error }.
    // Read-only: loads both payloads and never writes. settings = diff field settings (shown / compared).
    async compareVersions(cidA, cidB, settings) {
      try {
        const db = read(), side = async (cid) => { const [, c] = findCut(db, cid), v = await this.loadVersion(cid); return { label: c.label, project: v.project, startDate: v.startDate || c.cutoff_date }; };
        return { diff: diffRevisions(await side(cidA), await side(cidB), settings) };
      } catch (e) { return { error: e.message }; }
    },
    // Records: typed rows kept per version (setup inputs, delay tags, TIA events, scenarios …).
    // KEY.r.<cid> = { [kind]: { carry, next, rows: [{ id, ... }] } }. A kind saved with { carry: true }
    // is copied into the version that saveVersion / duplicateProject creates; other kinds stay on their version.
    // saveRecord upserts by rec.id (a missing id gets the next number) → the stored row.
    // The three record calls are synchronous (sync screens read them while rendering) and safe to await.
    saveRecord(cid, kind, rec, { carry } = {}) {
      const db = read(); const [p] = findCut(db, cid); writable(p, db);
      if (!kind || typeof kind !== 'string') fail('Record kind is required');
      const all = readRecs(cid), b = all[kind] || (all[kind] = { carry: !!carry, next: 1, rows: [] });
      if (carry !== undefined) b.carry = !!carry;
      const row = { ...rec, id: rec && rec.id != null ? rec.id : b.next++ };
      if (typeof row.id === 'number' && row.id >= b.next) b.next = row.id + 1;
      const i = b.rows.findIndex(r => r.id === row.id);
      if (i < 0) b.rows.push(row); else b.rows[i] = row;
      try { st.setItem(rkey(cid), JSON.stringify(all)); } catch (e) { // nothing was written: the stored rows are unchanged
        fail('Storage is full: the ' + kind + ' record was not saved. Delete old versions or export a project, then try again. (' + (e && e.name || 'error') + ')');
      }
      return row;
    },
    loadRecords(cid, kind) { return ((readRecs(cid)[kind] || {}).rows || []).map(r => ({ ...r })); },
    deleteRecord(cid, kind, id) {
      const db = read(); const [p] = findCut(db, cid); writable(p, db);
      const all = readRecs(cid), b = all[kind];
      const n = b ? b.rows.length : 0;
      if (b) b.rows = b.rows.filter(r => r.id !== id);
      st.setItem(rkey(cid), JSON.stringify(all));
      return !!b && b.rows.length < n;
    },
    // Read-only portfolio (T-56-08): one snapshot per project (shape: src/portfolio/schema.js), built from its
    // latest TREND_MAX versions. A project that cannot be read becomes a failed snapshot and is listed in
    // `failures`; the others still load. sim(row) → { p80, exposure } | null supplies Monte Carlo results.
    // onProgress(done, total) is called after each project (the screen shows the count); force skips the cache.
    async portfolio({ sim, onProgress, force = false } = {}) {
      const rows = read().projects.filter(p => p.kind !== 'catalog'), old = readPf(), all = {};
      for (const row of rows) if (old[row.id]) all[row.id] = old[row.id]; // deleted projects drop out of the cache
      const snapshots = [];
      for (const row of rows) {
        snapshots.push(cachedSnapshot(row, sim, all, force));
        if (onProgress) { onProgress(snapshots.length, rows.length); await new Promise(res => setTimeout(res, 0)); }
      }
      writePf(all);
      return { snapshots, failures: snapshots.filter(s => s.error).map(s => ({ projectId: s.projectId, name: s.name, error: s.error })) };
    },
    async refreshPortfolio(id, { sim } = {}) { const all = readPf(), snap = cachedSnapshot(find(read(), id), sim, all, true); writePf(all); return snap; },
    session() { try { return JSON.parse(st.getItem(KEY + '.session') || 'null'); } catch { return null; } },
    setSession(project_id, cutoff_id) { st.setItem(KEY + '.session', JSON.stringify({ project_id, cutoff_id, seen: Date.now() })); },
    // the last moment this page was in use (workspace/logic/startOpen.js asks before reopening a session an hour or a day old)
    touchSession() { const s = this.session(); if (s) st.setItem(KEY + '.session', JSON.stringify({ ...s, seen: Date.now() })); },
    audit() { return (planApi && planApi.snapshot && planApi.snapshot.audit) || read().audit || []; },
    // F46: archive frees a slot (at most N per calendar week); un-archive needs a free slot. Both audited.
    async archiveProject(id) {
      const p0 = find(read(), id);
      if (planApi && p0.plan_id != null) await planGate('archive', { projectId: p0.plan_id });
      const db = read(); const p = find(db, id);
      gate(db, 'archive', { projectId: id }, p.name);
      p.archived_at = now(); db.archives = [...(db.archives || []), { at: p.archived_at, id }].slice(-50);
      write(db); await settle(); return p;
    },
    async unarchiveProject(id) {
      const p0 = find(read(), id);
      if (planApi && p0.plan_id != null) await planGate('unarchive', { projectId: p0.plan_id });
      const db = read(); const p = find(db, id);
      gate(db, 'unarchive', { projectId: id }, p.name);
      p.archived_at = null; p.updated_at = now(); write(db); await settle(); return p;
    },
    // G42: one level of folders in this same index. Signed in, the server keeps them and checks the role.
    async folders() {
      if (remoteOn()) return remoteCall('GET', '/project-folders');
      return folderViews(read());
    },
    async createFolder(body = {}) {
      if (remoteOn()) return remoteCall('POST', '/project-folders', { name: body.name });
      const db = read(); const row = createFolderRow(db, body.name, now()); write(db); return row;
    },
    async renameFolder(id, name) {
      if (remoteOn()) return remoteCall('PATCH', '/project-folders/' + encodeURIComponent(id), { name });
      const db = read(); const row = renameFolderRow(db, id, name, now()); write(db); return row;
    },
    async deleteFolder(id) {
      if (remoteOn()) return remoteCall('DELETE', '/project-folders/' + encodeURIComponent(id));
      const db = read(); deleteFolderRow(db, id); write(db); return { deleted: true };
    },
    async moveProject(id, folderId) {
      if (remoteOn()) return remoteCall('PUT', '/projects/' + encodeURIComponent(id) + '/folder', { folderId: folderId == null ? null : folderId });
      const db = read(); const row = moveProjectRow(db, id, folderId, now()); write(db); return row;
    },
    async shareProject(id, grant = {}) {
      if (remoteOn()) {
        const member = grant.memberId || grant.userId;
        return remoteCall(grant.on === false ? 'DELETE' : 'PUT', '/projects/' + encodeURIComponent(id) + '/access/' + encodeURIComponent(member));
      }
      const db = read(); const row = grantProject(db, id, grant); write(db); return row;
    },
    async shareFolder(id, grant = {}) {
      if (remoteOn()) return remoteCall('POST', '/project-folders/' + encodeURIComponent(id) + '/share', { memberId: grant.memberId || grant.userId, on: grant.on !== false });
      const db = read(); const projectIds = shareFolderRows(db, id, grant); write(db); return { projectIds };
    },
    // Plan status for the Plan & limits screen (free-plan rules even when the local build does not enforce them).
    planStatus() {
      const db = read(), snap = planApi && planApi.snapshot;
      if (!snap) return { ...planStatus(db.projects, db.archives || [], clock(), PLAN || FREE_PLAN), enforced: !!PLAN };
      // Counter, allowance and read-only ids from the server (JSON null = unlimited); the lists stay this store's rows.
      const inf = (n) => (n == null ? Infinity : n), ro = new Set(snap.readOnlyIds || []);
      const s = planStatus(db.projects, db.archives || [], clock(), { tier: snap.tier, activeLimit: inf(snap.limit), archivesPerWeek: inf(snap.archivesPerWeek) }, snap.timeZone || undefined);
      const held = new Set(snap.pendingIds || []);
      return { ...s, used: snap.used, limit: inf(snap.limit), free: inf(snap.free), archivesUsed: snap.archivesUsed, archivesLeft: inf(snap.archivesLeft),
        weekOf: snap.weekOf, resetsAt: snap.resetsAt, tz: snap.timeZone || null,
        pending: snap.pending || 0, pendingIds: db.projects.filter(p => held.has(p.plan_id)).map(p => p.id), pendingUntil: snap.pendingUntil || null,
        readOnlyIds: db.projects.filter(p => ro.has(p.plan_id)).map(p => p.id), enforced: true };
    },
    sharedDictsKey() { return KEY + '.shared_dicts'; },
    async sharedDicts() {
      if (remoteOn()) {
        try { return normalizeSharedDicts(await remoteCall('GET', '/shared-dicts')); } catch (e) { bestEffort('remote shared dicts get')(e); }
      }
      try { return normalizeSharedDicts(JSON.parse(st.getItem(KEY + '.shared_dicts') || 'null')); } catch { return normalizeSharedDicts(null); }
    },
    async saveSharedDicts(next) {
      const clean = normalizeSharedDicts(next);
      st.setItem(KEY + '.shared_dicts', JSON.stringify(clean));
      if (remoteOn()) {
        try { return normalizeSharedDicts(await remoteCall('PUT', '/shared-dicts', clean)); } catch (e) { bestEffort('remote shared dicts put')(e); }
      }
      return clean;
    },
    async migrateProjectDicts(project, meta = {}, allProjects = []) {
      const cur = await this.sharedDicts();
      const res = migrateProjectToShared(cur, project, meta, allProjects);
      await this.saveSharedDicts(res.shared);
      return res;
    },
    async deleteSharedDictItem(kind, id, opts = {}) {
      const cur = await this.sharedDicts();
      const res = deleteSharedItem(cur, kind, id, opts);
      if (res.ok) await this.saveSharedDicts(res.shared);
      return res;
    },
    async restoreSharedDictsBackup() {
      const cur = await this.sharedDicts();
      const res = restoreSharedBackup(cur);
      if (res.ok) await this.saveSharedDicts(res.shared);
      return res;
    },
    async epsState(projects = null) {
      const list = projects || read().projects.filter(p => p.kind !== 'catalog');
      if (remoteOn()) {
        try { return normalizeEpsState(await remoteCall('GET', '/eps'), list); } catch (e) { bestEffort('remote eps get')(e); }
      }
      try { return normalizeEpsState(JSON.parse(st.getItem(KEY + '.eps') || 'null'), list); } catch { return normalizeEpsState(null, list); }
    },
    async saveEpsState(next, { force = false } = {}) {
      const list = read().projects.filter(p => p.kind !== 'catalog');
      const clean = normalizeEpsState(next, list);
      st.setItem(KEY + '.eps', JSON.stringify(clean));
      if (remoteOn()) {
        try { return normalizeEpsState(await remoteCall('PUT', '/eps', { ...clean, force }), list); } catch (e) { bestEffort('remote eps put')(e); }
      }
      return clean;
    },
  };
}

export const latestCutoff = (p) => (p.cutoffs || []).reduce((a, b) => (!a || b.cutoff_date > a.cutoff_date ? b : a), null);
