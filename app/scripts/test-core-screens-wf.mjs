// Unit tests for PR1: Old UI / New UI toggle (uiMode.js), S06 Planner Workflow Bar (workflowBar.js),
// and 12-locale i18n coverage (coreScreens.json + all 10 locale files).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getUiMode, setUiMode, isNewUi, UI_MODE_KEY } from '../src/workspace/logic/uiMode.js';
import { WORKFLOW_STAGES, GROUP_STAGE_IDS, buildWorkflowStages, activeStageFor, openWorkflowStage } from '../src/workspace/logic/workflowBar.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS ', name);
}

function makeStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('uiMode defaults to old and persists per store', () => {
  const store = makeStore();
  assert.equal(getUiMode(store), 'old');
  assert.equal(isNewUi(store), false);
  assert.equal(setUiMode('new', store), 'new');
  assert.equal(store.getItem(UI_MODE_KEY), 'new');
  assert.equal(getUiMode(store), 'new');
  assert.equal(isNewUi(store), true);
  assert.equal(setUiMode('invalid-value', store), 'old');
  assert.equal(getUiMode(store), 'old');
});

test('workflowBar defines 7 numbered stages 01..07', () => {
  assert.equal(WORKFLOW_STAGES.length, 7);
  assert.deepEqual(WORKFLOW_STAGES.map(s => s.id), ['01', '02', '03', '04', '05', '06', '07']);
});

test('each header menubar keeps only its own workflow stages', () => {
  assert.deepEqual(GROUP_STAGE_IDS.schedule, ['02', '03', '04', '05']);
  assert.deepEqual(GROUP_STAGE_IDS.plan, ['01']);
  assert.deepEqual(GROUP_STAGE_IDS.report, ['07']);
  assert.deepEqual(GROUP_STAGE_IDS.analyse, ['06']);
  const gantt = buildWorkflowStages({ tab: 'gantt', t: (k) => k });
  assert.deepEqual(gantt.map(s => s.id), ['02', '03', '04', '05']);
  assert.equal(gantt.every(s => s.group === 'schedule'), true);
  const plan = buildWorkflowStages({ tab: 'projects', t: (k) => k });
  assert.deepEqual(plan.map(s => s.id), ['01']);
  const report = buildWorkflowStages({ tab: 'report', t: (k) => k });
  assert.deepEqual(report.map(s => s.id), ['07']);
  const agent = buildWorkflowStages({ tab: 'agent', t: (k) => k });
  assert.deepEqual(agent, []);
});

test('buildWorkflowStages computes real live status lines from project data', () => {
  const core = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n/ws/coreScreens.json'), 'utf8')).en;
  const t = (k, vars = {}) => (core[k] || k).replace(/\{(\w+)\}/g, (_, n) => (vars[n] != null ? String(vars[n]) : ''));
  const project = {
    name: 'MeuPredio',
    workweek: [true, true, true, true, true, false, false],
    dataDate: '2026-12-15',
    activities: [
      { id: 'A1', critical: true, earlyStartDate: '2026-12-16' },
      { id: 'A2', totalFloat: 0, earlyStartDate: '2026-12-20' },
      { id: 'A3', totalFloat: 5, earlyStartDate: '2027-02-01' },
    ],
    resources: [{ id: 'R1' }, { id: 'R2' }],
    baselines: [{ code: 'BL-01', savedAt: '2026-12-01' }],
  };
  const stages = buildWorkflowStages({ project, v: { overloadedCount: 1 }, tab: 'gantt', recentExportsCount: 3, t });
  assert.deepEqual(stages.map(s => s.id), ['02', '03', '04', '05']);
  assert.equal(stages[0].active, true);
  assert.equal(stages[0].sub, '3 acts · 2 crit');
  assert.equal(stages[1].sub, '2 crews · 1 over');
  assert.equal(stages[2].sub, 'BL-01 set 01-Dec');
  assert.equal(stages[3].sub, 'Data date 15-Dec');
  const reports = buildWorkflowStages({ project, tab: 'report', recentExportsCount: 3, t });
  assert.equal(reports.length, 1);
  assert.equal(reports[0].id, '07');
  assert.equal(reports[0].sub, '3 exports · PDF/XER');
});

test('activeStageFor maps focused F-windows and tabs to stages', () => {
  assert.equal(activeStageFor({ focusWinId: 'F209', tab: 'gantt' }), '04');
  assert.equal(activeStageFor({ focusWinId: 'F218', tab: 'gantt' }), '05');
  assert.equal(activeStageFor({ focusWinId: 'F219', tab: 'gantt' }), '02');
  assert.equal(activeStageFor({ tab: 'report' }), '07');
  assert.equal(activeStageFor({ tab: 'data' }), '01');
});

test('openWorkflowStage opens mapped F-numbers and tabs', () => {
  const opened = [];
  const tabs = [];
  const app = {
    wsOpen: (id) => opened.push(id),
    setState: (s) => { if (s && s.tab) tabs.push(s.tab); },
  };
  openWorkflowStage('01', app, {});
  openWorkflowStage('02', app, { '02': { tab: 'data' } });
  openWorkflowStage('03', app, {});
  openWorkflowStage('04', app, {});
  openWorkflowStage('05', app, {});
  openWorkflowStage('06', app, {});
  openWorkflowStage('07', app, {});
  assert.deepEqual(opened, ['F16', 'F17', 'F209', 'F218', 'F219']);
  assert.deepEqual(tabs, ['gantt', 'report']);
});

test('all 12 locales have every ws.ui.* and ws.wf.* key', () => {
  const core = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n/ws/coreScreens.json'), 'utf8'));
  const keys = Object.keys(core.en);
  assert.ok(keys.length >= 30);
  for (const k of keys) {
    assert.ok(core.id[k] && String(core.id[k]).trim().length > 0, `id missing ${k}`);
  }
  const others = ['zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur'];
  for (const loc of others) {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n', loc + '.json'), 'utf8'));
    for (const k of keys) {
      assert.ok(data[k] && String(data[k]).trim().length > 0, `${loc} missing ${k}`);
    }
  }
});

console.log(`all passed (${passed}/${passed})`);
