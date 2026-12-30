import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getUiMode, setUiMode, isNewUi, UI_MODE_KEY } from '../src/workspace/logic/uiMode.ts';
import {
  WORKFLOW_STAGES,
  GROUP_STAGE_IDS,
  WF_COLLAPSED_KEY,
  buildWorkflowStages,
  activeStageFor,
  openWorkflowStage,
  getWorkflowCollapsed,
  setWorkflowCollapsed,
  countScheduleCritical,
  computeStatusMetrics,
} from '../src/workspace/logic/workflowBar.ts';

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

test('workflowBar collapse state defaults to false (visible) and persists', () => {
  const store = makeStore();
  assert.equal(getWorkflowCollapsed(store), false);
  assert.equal(setWorkflowCollapsed(true, store), true);
  assert.equal(store.getItem(WF_COLLAPSED_KEY), '1');
  assert.equal(getWorkflowCollapsed(store), true);
  assert.equal(setWorkflowCollapsed(false, store), false);
  assert.equal(getWorkflowCollapsed(store), false);
});

test('workflowBar defines 7 numbered stages 01..07 with F07 on stage 02 (never stage 05)', () => {
  assert.equal(WORKFLOW_STAGES.length, 7);
  assert.deepEqual(WORKFLOW_STAGES.map(s => s.id), ['01', '02', '03', '04', '05', '06', '07']);
  const s02 = WORKFLOW_STAGES.find(s => s.id === '02');
  const s05 = WORKFLOW_STAGES.find(s => s.id === '05');
  assert.ok(s02.windows.includes('F07'), 'F07 belongs to Stage 02 Build schedule');
  assert.ok(!s05.windows.includes('F07'), 'F07 must not hijack Stage 05 Progress update');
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
  const report = buildWorkflowStages({ tab: 'reports', t: (k) => k });
  assert.deepEqual(report.map(s => s.id), ['07']);
  const agent = buildWorkflowStages({ tab: 'agent', t: (k) => k });
  assert.deepEqual(agent, []);
});

test('buildWorkflowStages computes live status lines from ISO and real engine schedule data', () => {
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
  const stages = buildWorkflowStages({ project, v: { overloadedCount: 1 }, tab: 'gantt', recentExportsCount: 3, t, allStages: true });
  assert.equal(stages[0].sub, 'MeuPredio · 5d cal');
  assert.equal(stages[0].done, true);
  assert.equal(stages[1].active, true);
  assert.equal(stages[1].sub, '3 acts · 2 crit');
  assert.equal(stages[2].sub, '2 crews · 1 over');
  assert.equal(stages[3].sub, 'BL-01 set 01-Dec');
  assert.equal(stages[4].sub, 'Data date 15-Dec');
  assert.equal(stages[5].sub, '3W: 2 tasks');
  assert.equal(stages[6].sub, '3 exports · PDF/XER');

  const engineProj = {
    name: 'Riverside Depot — new build copy',
    dataDate: 0,
    activities: [
      { id: 'A1', dur: 0 },
      { id: 'A2', dur: 15 },
      { id: 'A3', dur: 6 },
      { id: 'A4', dur: 8 },
    ],
    resources: [{ id: 'R1' }, { id: 'R2' }, { id: 'R3' }],
    ext: { F209: { list: [{ name: 'Baseline 1', savedAt: '2024-07-15' }] } },
  };
  const fakeApp = {
    project: engineProj,
    fmtDate: () => '15-Jul-24',
    baseline: {
      critical: new Set(['A1', 'A2', 'A3']),
      S: { A1: 0, A2: 0, A3: 15, A4: 25 },
      F: { A1: 0, A2: 15, A3: 21, A4: 33 },
    },
  };
  const fakeV = {
    startDate: '2024-07-15',
    gtFootRight: 'finish 04-Dec-24 · 30 acts',
    kpis: [
      { key: 'over', value: '29' },
      { key: 'finish', value: '04-Dec-24' },
    ],
  };
  const realStages = buildWorkflowStages({
    project: engineProj,
    v: fakeV,
    app: fakeApp,
    tab: 'gantt',
    focusWinId: 'F07',
    activeViewId: 'tab:gantt',
    t,
  });
  assert.deepEqual(realStages.map(s => s.id), ['02', '03', '04', '05']);
  assert.equal(realStages[0].active, true, 'Stage 02 stays active on Gantt even when F07 is focused');
  assert.equal(realStages[3].active, false, 'Stage 05 is NOT hijacked by F07');
  assert.equal(realStages[0].sub, '4 acts · 3 crit');
  assert.equal(realStages[1].sub, '3 crews · 29 over');
  assert.equal(realStages[2].sub, 'Baseline 1 set 15-Jul');

  const analyseStages = buildWorkflowStages({ project: engineProj, v: fakeV, app: fakeApp, tab: 'drag', t });
  assert.equal(analyseStages.length, 1);
  assert.equal(analyseStages[0].id, '06');
  assert.equal(analyseStages[0].sub, '3W: 3 tasks');

  const sm = computeStatusMetrics(fakeApp, fakeV);
  assert.equal(sm.critical, 3);
  assert.equal(sm.finish, '04-Dec-24', 'No duplicate "finish" word in status strip');
  assert.equal(countScheduleCritical(engineProj.activities, fakeV, fakeApp), 3);
});

test('activeStageFor maps focused F-windows, ViewTabs, and group tabs accurately', () => {
  assert.equal(activeStageFor({ focusWinId: 'F07', tab: 'gantt' }), '02');
  assert.equal(activeStageFor({ focusWinId: 'F209', tab: 'gantt', activeViewId: 'tab:gantt' }), '02');
  assert.equal(activeStageFor({ focusWinId: 'F209', tab: 'gantt', activeViewId: 'win:F209' }), '04');
  assert.equal(activeStageFor({ focusWinId: 'F218', tab: 'gantt' }), '05');
  assert.equal(activeStageFor({ focusWinId: 'F219', tab: 'gantt' }), '02');
  assert.equal(activeStageFor({ focusWinId: 'F219', tab: 'drag' }), '06');
  assert.equal(activeStageFor({ tab: 'reports' }), '07');
  assert.equal(activeStageFor({ tab: 'report' }), '07');
  assert.equal(activeStageFor({ tab: 'data' }), '01');
});

test('openWorkflowStage opens mapped F-numbers and real reports/gantt tabs', () => {
  const opened = [];
  const tabs = [];
  const app = {
    state: { tab: 'reports' },
    wsOpen: (id) => opened.push(id),
    setState: (s) => {
      if (s && s.tab) {
        tabs.push(s.tab);
        app.state.tab = s.tab;
      }
    },
  };
  openWorkflowStage('01', app, {});
  openWorkflowStage('02', app, { '02': { tab: 'data' } });
  openWorkflowStage('03', app, {});
  openWorkflowStage('04', app, {});
  openWorkflowStage('05', app, {});
  openWorkflowStage('06', app, {});
  openWorkflowStage('07', app, {});
  assert.deepEqual(opened, ['F16', 'F17', 'F209', 'F218', 'F219']);
  assert.deepEqual(tabs, ['gantt', 'data', 'reports']);
});

test('Full Settings offers Old/New UI while the quick menu retains its independent controls', () => {
  const headerSrc = fs.readFileSync(path.join(ROOT, 'src/views/Header.tsx'), 'utf8');
  const settingsIdx = headerSrc.indexOf('function SettingsMenu');
  const defaultIdx = headerSrc.indexOf('export default function Header');
  assert.ok(settingsIdx >= 0 && defaultIdx > settingsIdx);
  const settingsFn = headerSrc.slice(settingsIdx, defaultIdx);
  const restHeader = headerSrc.slice(defaultIdx);
  assert.ok(settingsFn.includes('data-testid="settings-open-page"'), 'Quick settings links to full Settings');
  assert.doesNotMatch(settingsFn, /UiModeToggle|settings-ui-mode-row/);
  const general = fs.readFileSync(path.join(ROOT, 'src/views/settings/setupPages.tsx'), 'utf8');
  assert.match(general, /srow="ge_uimode">\s*<UiModeToggle app=\{app\} \/>/);
  assert.ok(!restHeader.includes('<UiModeToggle'), 'Top header rows do not render UiModeToggle directly');
  assert.ok(restHeader.includes('<P6ChromeSwitch app={app} />'), 'Classic | Modern switch stays intact for P6 mode');
});

test('all 12 locales have every ws.ui.* and ws.wf.* key', () => {
  const core = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n/ws/coreScreens.json'), 'utf8'));
  const enKeys = Object.keys(core.en).filter(k => k.startsWith('ws.ui.') || k.startsWith('ws.wf.'));
  assert.ok(enKeys.length >= 20);
  assert.deepEqual(Object.keys(core.id).filter(k => k.startsWith('ws.ui.') || k.startsWith('ws.wf.')).sort(), enKeys.sort());
  const otherLocales = ['zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur'];
  for (const loc of otherLocales) {
    const tbl = JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/${loc}.json`), 'utf8'));
    for (const k of enKeys) {
      assert.ok(typeof tbl[k] === 'string' && tbl[k].length > 0, `locale ${loc} missing ${k}`);
    }
  }
});

console.log(`test-core-screens-wf: ${passed} passed`);
