import assert from 'node:assert/strict';
import { resolveDateToken, evalTree, evalFilter, describe } from '../src/workspace/logic/filterBuilder.js';
import { runHealth } from '../src/agent/dcma.js';
import { buildSCurveSeries, exportSCurveXlsx, exportEarnedHoursXlsx } from '../src/io/scurveXlsx.js';
import { parseRptText } from '../src/io/rptImport.js';
import { STARTER_REPORTS, runStarterReport, runBatchReports } from '../src/analysis/reports/p6StarterReports.js';

const day0 = Date.UTC(2026, 4, 1);
const proj = {
  id: 'P-W3A',
  name: 'Wave 3A Test Project',
  startDate: '2026-05-01',
  dataDate: 20,
  wbs: [
    { id: 'W1', name: 'Engineering', parentId: null },
    { id: 'W2', name: 'Construction', parentId: null }
  ],
  activities: [
    { id: 'A10', name: 'Design Complete', wbs: 'W1', dur: 10, rem: 0, pct: 100, status: 'completed', actStart: 0, actFinish: 10, cost: 10000, actualCost: 9500, req: { R1: 10 } },
    { id: 'A20', name: 'Foundation Pour', wbs: 'W2', dur: 15, rem: 10, pct: 33, status: 'in_progress', actStart: 10, cost: 20000, actualCost: 7000, req: { R1: 12 } },
    { id: 'A30', name: 'Steel Erection', wbs: 'W2', dur: 20, rem: 20, pct: 0, status: 'not_started', cost: 30000, actualCost: 0, req: { R1: 15 } },
    { id: 'M10', name: 'Handover Milestone', wbs: 'W2', dur: 0, rem: 0, pct: 0, status: 'not_started', isMilestone: true, cost: 0, actualCost: 0, req: {} }
  ],
  links: [
    { from: 'A10', to: 'A20', type: 'FS', lag: 0 },
    { from: 'A20', to: 'A30', type: 'FS', lag: 0 }
  ],
  resources: [
    { id: 'R1', name: 'Crew A', type: 'labor', rate: 100, limit: 20 }
  ]
};

const cpm = {
  makespan: 55,
  S: { A10: 0, A20: 10, A30: 30, M10: 50 },
  F: { A10: 10, A20: 30, A30: 50, M10: 50 },
  ES: { A10: 0, A20: 10, A30: 30, M10: 50 },
  EF: { A10: 10, A20: 30, A30: 50, M10: 50 },
  LS: { A10: 0, A20: 10, A30: 30, M10: 55 },
  LF: { A10: 10, A20: 30, A30: 50, M10: 55 },
  TF: { A10: 0, A20: 0, A30: 0, M10: 5 },
  FF: { A10: 0, A20: 0, A30: 0, M10: 5 },
  critical: new Set(['A10', 'A20', 'A30'])
};

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
}

check('resolveDateToken resolves DD, DD+3W, DD-2D, DD+1M, PS, PF, ISO', () => {
  const ctx = { dataDate: 20, projStart: 0, projEnd: 55, day0 };
  assert.equal(resolveDateToken('DD', ctx), 20);
  assert.equal(resolveDateToken('DD+3W', ctx), 41);
  assert.equal(resolveDateToken('DD-2D', ctx), 18);
  assert.equal(resolveDateToken('DD+1M', ctx), 50);
  assert.equal(resolveDateToken('PS', ctx), 0);
  assert.equal(resolveDateToken('PF', ctx), 55);
  assert.equal(resolveDateToken('2026-05-11', ctx), 10);
});

check('evalTree evaluates nested ALL/ANY groups with DD+3W', () => {
  const tree = {
    mode: 'ALL',
    items: [
      { field: 'dur', op: '>', value: '0' },
      {
        mode: 'ANY',
        items: [
          { field: 'start', op: '≤', value: 'DD+3W' },
          { field: 'tf', op: '>', value: '0' }
        ]
      }
    ]
  };
  const res = evalFilter(proj, { tree }, { cpm, day0 });
  assert.equal(res.ids.has('A10'), true);
  assert.equal(res.ids.has('A20'), true);
  assert.equal(res.ids.has('A30'), true);
  assert.equal(res.ids.has('M10'), false);
  assert.equal(evalTree({ mode: 'ANY', items: [{ field: 'id', op: '=', value: 'A10' }] }, () => true), true);
  assert.ok(describe({ tree }).includes('ALL(2)'));
});

check('evalFilter DD+3W lookahead matches activities starting between DD and DD+3W', () => {
  const def = {
    tree: {
      mode: 'ALL',
      items: [
        { field: 'start', op: '≥', value: 'DD' },
        { field: 'start', op: '≤', value: 'DD+3W' }
      ]
    }
  };
  const res = evalFilter(proj, def, { cpm, day0 });
  assert.deepEqual([...res.ids], ['A30']);
});

check('F85 health check identifies offending activities for click-to-filter', () => {
  const checks = runHealth(proj, cpm);
  assert.ok(Array.isArray(checks) && checks.length > 0);
  const withOffenders = checks.filter(c => Array.isArray(c.ids) && c.ids.length > 0);
  assert.ok(withOffenders.length > 0);
  const offenderSet = new Set(withOffenders[0].ids);
  assert.ok(offenderSet.size > 0);
});

check('buildSCurveSeries + exportSCurveXlsx produce valid monotonic XLSX', () => {
  const series = buildSCurveSeries(proj, cpm, { unit: 'week' });
  assert.ok(series.rows.length > 0);
  assert.ok(series.totals.pvUnits > 0);
  for (let i = 1; i < series.rows.length; i++) {
    assert.ok(series.rows[i].cumPvUnits >= series.rows[i - 1].cumPvUnits);
  }
  const out = exportSCurveXlsx(proj, cpm, { unit: 'week' });
  assert.ok(out.bytes instanceof Uint8Array);
  assert.equal(out.bytes[0], 0x50);
  assert.equal(out.bytes[1], 0x4b);
  assert.ok(out.name.endsWith('.xlsx'));
  assert.equal(out.sheets.length, 2);
});

check('exportEarnedHoursXlsx produces valid Earned Hours XLSX workbook', () => {
  const out = exportEarnedHoursXlsx(proj, cpm);
  assert.ok(out.bytes instanceof Uint8Array);
  assert.equal(out.bytes[0], 0x50);
  assert.equal(out.bytes[1], 0x4b);
  assert.ok(out.rows.length > 0);
  assert.ok(out.wbs.length >= 2);
  assert.equal(out.sheets.length, 2);
});

check('parseRptText parses P6 .rpt, key-value, JSON, and rejects empty input', () => {
  const rpt = 'REPORT_NAME "3-Week Lookahead"\nSUBJECT_AREA "Activities"\nCOLUMNS task_code, task_name, target_start_date, total_float_hr_cnt\nGROUP_BY wbs_id\nSORT_BY target_start_date\n';
  const parsed = parseRptText(rpt);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.name, '3-Week Lookahead');
  assert.equal(parsed.area, 'ACTIVITIES');
  assert.ok(parsed.columns.includes('id'));
  assert.ok(parsed.columns.includes('name'));
  assert.ok(parsed.columns.includes('start'));
  assert.ok(parsed.columns.includes('tf'));
  const parsedJson = parseRptText(JSON.stringify({ name: 'JSON Report', columns: ['id', 'name'], groupBy: ['wbs'] }));
  assert.equal(parsedJson.ok, true);
  assert.equal(parsedJson.name, 'JSON Report');
  assert.equal(parseRptText('   ').ok, false);
});

check('STARTER_REPORTS has 13 reports and all run cleanly individually and in batch', () => {
  assert.equal(STARTER_REPORTS.length, 13);
  for (const r of STARTER_REPORTS) {
    const res = runStarterReport(r.id, proj, cpm);
    assert.equal(res.ok, true, `Report ${r.id} failed`);
    assert.ok(Array.isArray(res.cols) && res.cols.length > 0);
    assert.ok(Array.isArray(res.rows));
  }
  const batch = runBatchReports(STARTER_REPORTS.map(r => r.id), proj, cpm);
  assert.equal(batch.ok, true);
  assert.equal(batch.reports.length, 13);
  assert.equal(batch.summaryRows.length, 14);
});

console.log(`p6-wave3a: ${passed} passed, 0 failed`);
