import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { BUILTIN_DRIVE_PLAYBOOKS } from '../src/views/simple/driveCatalog.ts';
import {
  buildInitialParamValues,
  buildUnifiedDriveItems,
  deleteOrgSharedPlaybook,
  extractTemplateParams,
  filterDriveItems,
  findMissingRequiredParams,
  loadDriveOrgData,
  loadLocalMacros,
  loadLocalOrgPlaybooks,
  persistWorkspaceMacros,
  playbookRecordId,
  renderTemplateWithValues,
  saveOrgSharedPlaybook,
} from '../src/views/simple/driveStore.ts';
import {
  computeWatchdogMetrics,
  evaluateWatchdogRule,
  formatTriggerSummary,
  isCadenceRuleDue,
  mapTriggerToRoutine,
  matchServerTriggerEvents,
} from '../src/views/simple/triggerTypes.ts';
import {
  loadLocalTriggerStore,
  loadTriggerStore,
  persistTriggerStore,
  pollOrgTriggerEvents,
  triggerRecordId,
} from '../src/views/simple/triggerStore.ts';
import { buildInboxItems, inboxStats } from '../src/views/simple/simpleCollabStore.ts';

function memStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

assert.equal(BUILTIN_DRIVE_PLAYBOOKS.length, 29, 'all 29 F206 built-in playbooks are available offline');
assert.equal(BUILTIN_DRIVE_PLAYBOOKS.filter((p) => p.kind === 'Check').length, 19, '19 Check playbooks');
assert.equal(BUILTIN_DRIVE_PLAYBOOKS.filter((p) => p.kind === 'Workflow').length, 10, '10 Workflow playbooks');

const extracted = extractTemplateParams(
  'Audit {{milestone}} slip > {{slip_days}} days for {{contractor}} before {{cutoff_date}}.',
);
assert.deepEqual(
  extracted.map((p) => [p.name, p.type]),
  [
    ['milestone', 'text'],
    ['slip_days', 'number'],
    ['contractor', 'text'],
    ['cutoff_date', 'date'],
  ],
  'typed parameter inference handles text, number, and date tokens',
);

const macros = [
  { key: 'contractor', value: 'Acme Marine', description: 'Main EPC' },
  { key: 'slip_days', value: '7' },
];
const initialVals = buildInitialParamValues(extracted, macros);
assert.equal(initialVals.contractor, 'Acme Marine', 'macro pre-fills contractor');
assert.equal(initialVals.slip_days, '7', 'macro pre-fills slip_days');
assert.deepEqual(findMissingRequiredParams(extracted, initialVals), ['milestone', 'cutoff_date']);

const rendered = renderTemplateWithValues(
  'Audit {{milestone}} slip > {{slip_days}} days for {{contractor}}.',
  { milestone: 'Sail-Away', slip_days: '12' },
  macros,
);
assert.equal(rendered, 'Audit Sail-Away slip > 12 days for Acme Marine.');

const local = memStorage();
const scope = 'warp5-unit-test';
const savedLocal = await saveOrgSharedPlaybook(
  {
    id: 'contractor-escalation',
    name: 'Contractor Slip Escalation',
    description: 'Check slip vs milestone',
    kind: 'Workflow',
    useWhen: 'Weekly review',
    template: 'Escalate {{contractor}} delay of {{slip_days}}d on {{milestone}}.',
    params: [],
  },
  { scope, org: null, local },
);
assert.equal(savedLocal.sync, 'local');
assert.equal(loadLocalOrgPlaybooks(scope, local).length, 1);
assert.equal(savedLocal.playbook.params.length, 3);

await persistWorkspaceMacros(macros, { scope, org: null, local });
assert.equal(loadLocalMacros(scope, local).length, 2);

const orgStore = new Map();
const mockFetch = async (url, init = {}) => {
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  if (method === 'GET' && url === '/api/orgs/42/records/setting') {
    const rows = [...orgStore.entries()].map(([id, data]) => ({
      kind: 'setting',
      id,
      data,
      updatedAt: '2026-12-28T10:00:00Z',
    }));
    return { status: 200, ok: true, json: async () => rows };
  }
  const mSetting = /^\/api\/orgs\/42\/records\/setting\/([^?]+)/.exec(url);
  if (mSetting) {
    const recId = decodeURIComponent(mSetting[1]);
    if (method === 'PUT') {
      orgStore.set(recId, body.data);
      return { status: 200, ok: true, json: async () => ({ id: recId, updatedAt: '2026-12-28T10:05:00Z' }) };
    }
    if (method === 'GET') {
      if (!orgStore.has(recId)) {
        return { status: 200, ok: true, json: async () => ({ missing: true, data: null }) };
      }
      return { status: 200, ok: true, json: async () => ({ id: recId, data: orgStore.get(recId), updatedAt: '2026-12-28T10:05:00Z' }) };
    }
    if (method === 'DELETE') {
      orgStore.delete(recId);
      return { status: 200, ok: true, json: async () => ({ deleted: true }) };
    }
  }
  if (method === 'GET' && url === '/api/orgs/42/triggers') {
    return {
      status: 200,
      ok: true,
      json: async () => ({
        events: [
          { id: 101, kind: 'schedule-update', ref: 'v2@now', at: '2026-12-28T10:00:00Z' },
          { id: 102, kind: 'cadence', ref: '2026-12-28T10', at: '2026-12-28T10:00:00Z' },
        ],
      }),
    };
  }
  if (method === 'POST' && url === '/api/orgs/42/triggers/take') {
    return { status: 200, ok: true, json: async () => ({ taken: body.ids.length }) };
  }
  return { status: 404, ok: false, json: async () => ({ error: 'not found' }) };
};

const orgSave = await saveOrgSharedPlaybook(
  {
    id: 'client-eot-brief',
    name: 'Client EoT Brief',
    description: 'Org-shared EoT narrative',
    kind: 'Workflow',
    useWhen: 'Before claiming EoT',
    template: 'Draft EoT notice for {{milestone}} (+{{slip_days}}d).',
    params: [],
  },
  { scope: 'org-scope', org: 42, local: memStorage(), fetchImpl: mockFetch },
);
assert.equal(orgSave.sync, 'synced');
assert.ok(orgStore.has(playbookRecordId('client-eot-brief')), 'stored under /api/orgs/:org/records/setting/playbook.<id>');

await persistWorkspaceMacros([{ key: 'client', value: 'NorthSea Energy' }], {
  scope: 'org-scope',
  org: 42,
  local: memStorage(),
  fetchImpl: mockFetch,
});
const freshOrgLoad = await loadDriveOrgData({
  scope: 'org-scope',
  org: 42,
  local: memStorage(),
  fetchImpl: mockFetch,
});
assert.equal(freshOrgLoad.sync, 'synced');
assert.equal(freshOrgLoad.orgPlaybooks.length, 1);
assert.equal(freshOrgLoad.orgPlaybooks[0].id, 'client-eot-brief');
assert.equal(freshOrgLoad.macros[0].key, 'client');

const delRes = await deleteOrgSharedPlaybook('client-eot-brief', {
  scope: 'org-scope',
  org: 42,
  local: memStorage(),
  fetchImpl: mockFetch,
});
assert.equal(delRes.sync, 'synced');
assert.equal(orgStore.has(playbookRecordId('client-eot-brief')), false);

const unified = buildUnifiedDriveItems({
  customSkills: [{ id: 'my-vessel-check', name: 'Vessel Weather Check', description: 'Checks vessel window', body: 'Check {{contractor}} vessel.' }],
  orgPlaybooks: loadLocalOrgPlaybooks(scope, local),
});
assert.equal(unified.length, 29 + 1 + 1 + 3, '29 builtins + 1 custom skill + 1 org playbook + 3 blueprints');
assert.equal(filterDriveItems(unified, { query: 'Vessel Weather Check' }).length, 1);
assert.equal(filterDriveItems(unified, { query: 'vessel', source: 'skill' }).length, 1);
assert.equal(filterDriveItems(unified, { source: 'blueprint' }).length, 3);
assert.equal(filterDriveItems(unified, { source: 'org' }).length, 1);
assert.equal(filterDriveItems(unified, { source: 'builtin' }).length, 29);

const cal = E.makeCalendar('wd5', '5-Day Standard', [1, 1, 1, 1, 1, 0, 0], 0, 360);
const proj = {
  name: 'Offshore Watchdog Demo',
  startDate: '2026-06-15',
  dataDate: 5,
  defaultCal: 'wd5',
  horizon: 360,
  calendars: { wd5: cal },
  resources: [{ id: 'CRANE', name: 'Crane', cap: 1, limit: 1 }],
  activities: [
    { id: 'A1', name: 'Fabrication', wbs: '1.0', dur: 10, cal: 'wd5', pct: 20, blFinish: 10, preds: [], req: { CRANE: 2 } },
    { id: 'A2', name: 'Loadout', wbs: '1.0', dur: 8, cal: 'wd5', pct: 0, blFinish: 12, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { CRANE: 1 } },
  ],
};
const cpm = E.solveCPM(proj);
proj.activities[0].blFinish = cpm.F.A1;
proj.activities[1].blFinish = cpm.F.A2 - 6;
const metrics = computeWatchdogMetrics({
  project: proj,
  cpm,
  kpis: { varianceDays: 6, overloads: 2 },
  health: [{ id: 'h1', status: 'fail' }, { id: 'h2', status: 'pass' }],
});
assert.equal(metrics.float_erosion_days, 6, 'detects 6d float erosion / baseline slip');
assert.equal(metrics.finish_slip_days, 6);
assert.equal(metrics.resource_overloads, 2);
assert.ok(metrics.dcma_score_below < 100);

const rules = [
  { id: 'r-imp', bpId: 'weekly', label: 'Import check', kind: 'import', enabled: true, formats: ['xer', 'sprj', 'slv'], createdAt: '2026-12-28T09:00:00Z' },
  { id: 'r-save', bpId: 'weekly', label: 'Save guard', kind: 'schedule-update', enabled: true, createdAt: '2026-12-28T09:00:00Z' },
  { id: 'r-cad', bpId: 'weekly', label: 'Monday review', kind: 'cadence', enabled: true, cadence: 'weekly', dayOfWeek: 'Monday', timeOfDay: '08:00', createdAt: '2026-12-28T09:00:00Z' },
  { id: 'r-wd', bpId: 'weekly', label: 'Float guard', kind: 'watchdog', enabled: true, metric: 'float_erosion_days', threshold: 3, createdAt: '2026-12-28T09:00:00Z' },
];
assert.equal(formatTriggerSummary(rules[0]), 'On XER / SPRJ / SLV import');
assert.equal(formatTriggerSummary(rules[1]), 'On schedule save (schedule-update)');
assert.equal(formatTriggerSummary(rules[2]), 'Weekly Monday 08:00');
assert.equal(formatTriggerSummary(rules[3]), 'Float erosion > 3 days');

const wdEval = evaluateWatchdogRule(rules[3], { project: proj, cpm, kpis: { varianceDays: 6, overloads: 2 }, health: [] });
assert.equal(wdEval.triggered, true, '6d float erosion breaches > 3d watchdog');
assert.ok(wdEval.detail.includes('BREACHED'));

const rtCad = mapTriggerToRoutine(rules[2]);
assert.equal(rtCad.trigger, 'cadence');
assert.equal(rtCad.cadence, 'weekly');
assert.equal(isCadenceRuleDue(rules[2], null, Date.now()), true);

const matchEv = matchServerTriggerEvents(rules, [{ id: 1, kind: 'schedule-update' }, { id: 2, kind: 'cadence' }], {}, Date.now());
assert.equal(matchEv.matchedRules.length, 2, 'routines.js matched both schedule-update and cadence blueprint triggers');
assert.deepEqual(matchEv.takeIds, [1, 2]);

const trigLocal = memStorage();
const wdLog = {
  id: 'wd-1',
  triggerId: 'r-wd',
  triggerLabel: 'Float guard',
  triggerKind: 'watchdog',
  bpId: 'weekly',
  bpLabel: 'Weekly Update (core)',
  runId: 'run-1',
  runStatus: 'Needs review',
  mode: 'test',
  breached: true,
  summary: 'Watchdog breached (6d > 3d)',
  detail: 'logic-audit completed',
  at: '2026-12-28T10:15:00Z',
};
const persisted = await persistTriggerStore(
  { version: 1, rules, logs: [wdLog], updatedAt: '' },
  { scope: 'trg-org', org: 42, local: trigLocal, fetchImpl: mockFetch },
);
assert.equal(persisted.sync, 'synced');
assert.ok(orgStore.has(triggerRecordId('trg-org')), 'triggers persisted to org setting record');
assert.equal(loadLocalTriggerStore('trg-org', trigLocal).rules.length, 4);

const reloadedTrg = await loadTriggerStore({ scope: 'trg-org', org: 42, local: memStorage(), fetchImpl: mockFetch });
assert.equal(reloadedTrg.sync, 'synced');
assert.equal(reloadedTrg.state.rules.length, 4);
assert.equal(reloadedTrg.state.logs.length, 1);

const polled = await pollOrgTriggerEvents({ org: 42, rules, fetchImpl: mockFetch });
assert.equal(polled.ok, true);
assert.equal(polled.events.length, 2);
assert.equal(polled.matchedRules.length, 2);
assert.equal(polled.taken, 2);

const inboxRows = buildInboxItems({ project: proj, health: [], msgs: [], feed: [], watchdogs: [wdLog] });
assert.equal(inboxRows.length, 1);
assert.equal(inboxRows[0].kind, 'Watchdog');
assert.equal(inboxRows[0].to, 'workflows');
const stats = inboxStats(inboxRows, {});
assert.equal(stats.alertCount, 1);

console.log('PASS warp5 unit tests (29 F206 playbooks, typed params, macros, org-shared Drive CRUD, 4 blueprint triggers, watchdog eval, routines.js + /api/orgs/:org/triggers bridge, Inbox integration)');
