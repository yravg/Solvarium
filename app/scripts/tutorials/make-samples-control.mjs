// Deterministic synthetic sample generator for CONTROL cluster tutorial workflows.
// Usage: node scripts/tutorials/make-samples-control.mjs (from app/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../../src/engine/engine.js';
import { projectToXER } from '../../src/io/xer.js';
import { writeXlsx } from '../../src/analysis/quality/xlsx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../public/samples/tutorials/control');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. control-01-cost.xer: A cost-loaded progressed P6 schedule
const base = E.datasets.construction();
const P = {
  ...base,
  dataDate: 20,
  activities: base.activities.map(a => ({
    ...a,
    ...({
      A2: { status: 'Complete', actCost: 3500 },
      A3: { status: 'Complete', actCost: 9100 },
      A4: { status: 'Active', remain: 4, actCost: 8000 },
      A5: { status: 'Active', remain: 5, actCost: 2000 },
    }[a.id] || {}),
  })),
};
const cpm = E.solveCPM(P);
const xer01 = projectToXER(P, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 1)) });
fs.writeFileSync(path.join(OUT_DIR, 'control-01-cost.xer'), xer01, 'utf8');

// 2. control-06-cost-report.xlsx: ERP accounting cost report workbook
const report06 = writeXlsx([{
  name: 'Period 07',
  rows: [
    ['Cost report · period 07 (synthetic)'],
    [],
    ['Cost Code', 'Description', 'Budget', 'Committed', 'Actual to Date (GBP)'],
    ['A2', 'Mobilise & site setup', 3300, 0, 3500],
    ['CC-310', 'Site clearing', 8880, 1000, 9100],
    ['GRD', 'Groundworks & foundations', 112000, 2500, 8000],
    ['SUP', 'Superstructure', 26200, 0, 400],
    ['A14', 'Steel frame A', 6800, 0, 400],
    ['ZZ-900', 'Site insurance', 0, 0, 1200],
    ['', 'Total', 156380, 3500, 22600],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'control-06-cost-report.xlsx'), Buffer.from(report06));

// 3. control-07-control-budget.xlsx: Control budget workbook
const budget07 = writeXlsx([{
  name: 'Budget',
  rows: [
    ['Control budget (synthetic)'],
    ['Cost code', 'Description', 'Approved budget', 'Approved changes'],
    ['CB-01', 'Set-up & enabling', 12180, 0],
    ['CB-02', 'Groundworks & foundations', 100000, 5000],
    ['A14', 'Steel frame A', 7000, 0],
    ['CB-09', 'Site insurance', 4000, 0],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'control-07-control-budget.xlsx'), Buffer.from(budget07));

// 4. control-11-po-register.xlsx: PO commitments register
const pos11 = writeXlsx([{
  name: 'POs',
  rows: [
    ['PO No', 'Supplier', 'WBS', 'Description', 'PO Value'],
    ['PO-1001', 'Supplier A', 'Groundworks & foundations', 'Piling subcontract', 60000],
    ['PO-1002', 'Supplier B', 'A14', 'Steel supply', 9000],
    ['PO-1003', 'Supplier C', 'Groundworks & foundations', 'Concrete', 50000],
    ['PO-1004', 'Supplier D', 'XX', 'Scaffold', 3000],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'control-11-po-register.xlsx'), Buffer.from(pos11));

// 5. control-17-payment-schedule.xlsx: Payment milestones forecast
const pays17 = writeXlsx([{
  name: 'Payments',
  rows: [
    ['Milestone', 'Activity ID', 'Amount', 'Contract date'],
    ['Advance', '', 20000, '2024-07-01'],
    ['Foundations complete', 'A13', 60000, '2024-09-13'],
    ['Handover', 'A30', 100000, '2024-11-29'],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'control-17-payment-schedule.xlsx'), Buffer.from(pays17));

console.log('CONTROL synthetic samples generated in ' + OUT_DIR);
