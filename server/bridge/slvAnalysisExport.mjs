import { readFileSync } from 'node:fs';
import { E, obj, out, str, int, num, bool, arr, date, PROJECT, ENGINE, ann, load, stage, dateOf, finishOf, plan } from './tools.mjs';
import { daysBetween, addDays, projectToGanttWorkbook } from '../../app/src/io/xlsxGantt.js';
import { readSchedule } from '../../app/src/io/readSchedule.js';
import { exportSCurveXlsx, exportEarnedHoursXlsx } from '../../app/src/io/scurveXlsx.js';
import { fail } from './core.mjs';
import { encodeSlvContainer, SLV_DOMAIN_MODULES } from './slvEnvelope.mjs';

const SINCE = '1.8.0';

function fmtDiff(field, before, after) {
  return { field, before: before ?? null, after: after ?? null };
}

function opCostsRecalculate(p, rec) {
  const resMap = new Map((p.resources || []).map(r => [r.id, r]));
  let resourceCost = 0;
  let actualResourceCost = 0;
  let remainingResourceCost = 0;
  for (const act of p.activities || []) {
    const dur = Math.max(0, Number(act.dur) || 0);
    const pct = Math.max(0, Math.min(100, Number(act.pctComplete) || 0)) / 100;
    let actCost = 0;
    for (const [rid, units] of Object.entries(act.req || {})) {
      const r = resMap.get(rid);
      const assignMeta = act.assignments && act.assignments[rid];
      const rate = (assignMeta && assignMeta.costPerUnit != null)
        ? Number(assignMeta.costPerUnit)
        : Number((r && r.costPerUnit) || 0);
      actCost += Number(units || 0) * dur * rate;
    }
    act.budgetCost = Math.round(actCost * 100) / 100;
    act.actualCost = Math.round(actCost * pct * 100) / 100;
    act.remainingCost = Math.round(actCost * (1 - pct) * 100) / 100;
    resourceCost += act.budgetCost;
    actualResourceCost += act.actualCost;
    remainingResourceCost += act.remainingCost;
  }
  const expenses = (p.ext && Array.isArray(p.ext.expenses)) ? p.ext.expenses : [];
  const expenseBudget = expenses.reduce((s, e) => s + Number(e.budgetCost || 0), 0);
  const expenseActual = expenses.reduce((s, e) => s + Number(e.actualCost || 0), 0);
  const expenseRemaining = expenses.reduce((s, e) => s + Number(e.remainingCost || 0), 0);
  const totalBudget = Math.round((resourceCost + expenseBudget) * 100) / 100;
  const totalActual = Math.round((actualResourceCost + expenseActual) * 100) / 100;
  const totalRemaining = Math.round((remainingResourceCost + expenseRemaining) * 100) / 100;
  if (!p.ext || typeof p.ext !== 'object') p.ext = {};
  p.ext.costSummary = { resourceCost, expenseBudget, totalBudget, totalActual, totalRemaining, recalculatedAt: new Date().toISOString() };
  return {
    target: 'costs',
    changes: [fmtDiff('totalBudget', null, totalBudget)],
    summary: 'recalculated costs: budget=' + totalBudget + ', actual=' + totalActual + ', remaining=' + totalRemaining,
    result: { resourceCost, expenseBudget, totalBudget, totalActual, totalRemaining, activities: (p.activities || []).length },
  };
}

function opEstimateTopDown(p, rec, a) {
  const scopeActs = (p.activities || []).filter(act => !a.wbs || act.wbs === a.wbs);
  if (!scopeActs.length) fail('not_found', 'no activities match top-down scope');
  const weights = scopeActs.map(act => Math.max(1, Number(act.dur) || 1));
  const totalW = weights.reduce((s, w) => s + w, 0);
  const allocations = [];
  for (let i = 0; i < scopeActs.length; i++) {
    const act = scopeActs[i];
    const share = weights[i] / totalW;
    const allocatedUnits = Math.round(a.totalUnits * share * 100) / 100;
    if (a.resource) {
      if (!(p.resources || []).some(r => r.id === a.resource)) fail('not_found', 'no resource ' + a.resource);
      if (!act.req || typeof act.req !== 'object') act.req = {};
      const perDay = act.dur > 0 ? Math.round((allocatedUnits / act.dur) * 100) / 100 : allocatedUnits;
      act.req[a.resource] = perDay;
    } else {
      act.estimatedUnits = allocatedUnits;
    }
    allocations.push({ activity: act.id, weight: weights[i], allocatedUnits });
  }
  return {
    target: a.wbs || 'project',
    changes: [fmtDiff('topDownUnits', null, a.totalUnits)],
    summary: 'allocated ' + a.totalUnits + ' units across ' + allocations.length + ' activities',
    result: { wbs: a.wbs || null, resource: a.resource || null, totalUnits: a.totalUnits, count: allocations.length, allocations },
  };
}

function opPathsCompute(p, rec, a) {
  const cpm = plan(p, 'cpm', rec);
  const limit = a.maxCount || 5;
  const acts = p.activities || [];
  const byId = new Map(acts.map(x => [x.id, x]));
  const succs = new Map(acts.map(x => [x.id, []]));
  for (const act of acts) {
    for (const pr of act.preds || []) {
      if (succs.has(pr.id)) succs.get(pr.id).push(act.id);
    }
  }
  const floatOf = id => (a.mode === 'free_float' ? (cpm.ff ? cpm.ff[id] ?? 0 : 0) : (cpm.tf ? cpm.tf[id] ?? 0 : 0));
  const target = a.targetActivity ? byId.get(a.targetActivity) : null;
  if (a.targetActivity && !target) fail('not_found', 'no activity ' + a.targetActivity);
  const ordered = [...acts].sort((x, y) => floatOf(x.id) - floatOf(y.id) || ((cpm.es && cpm.es[x.id]) || 0) - ((cpm.es && cpm.es[y.id]) || 0));
  const visited = new Set();
  const chains = [];
  for (const seed of ordered) {
    if (chains.length >= limit) break;
    if (visited.has(seed.id)) continue;
    const chain = [seed.id];
    visited.add(seed.id);
    let cur = seed.id;
    while (true) {
      const nextList = (succs.get(cur) || []).filter(id => !visited.has(id));
      if (!nextList.length) break;
      nextList.sort((x, y) => floatOf(x) - floatOf(y));
      const pick = nextList[0];
      chain.push(pick);
      visited.add(pick);
      cur = pick;
      if (target && pick === target.id) break;
    }
    chains.push({
      rank: chains.length + 1,
      floatDays: floatOf(chain[0]),
      activities: chain,
      length: chain.length,
    });
  }
  return {
    target: a.targetActivity || 'project',
    changes: [],
    summary: 'computed ' + chains.length + ' float path(s)',
    result: { mode: a.mode || 'total_float', targetActivity: a.targetActivity || null, count: chains.length, chains },
  };
}

function opLookaheadGet(p, rec, a) {
  const engine = a.engine || 'cpm';
  const res = plan(p, engine, rec);
  const fromDate = a.fromDate || rec.dataDate || rec.startDate;
  const horizonDays = a.days ?? 21;
  const toDate = addDays(fromDate, horizonDays);
  const fromOff = daysBetween(rec.startDate, fromDate);
  const toOff = daysBetween(rec.startDate, toDate);
  const items = [];
  for (const act of p.activities || []) {
    if (a.wbs && act.wbs !== a.wbs) continue;
    const es = res.es ? (res.es[act.id] ?? 0) : 0;
    const ef = res.ef ? (res.ef[act.id] ?? (es + act.dur)) : (es + act.dur);
    if (ef < fromOff || es > toOff) continue;
    items.push({
      id: act.id,
      name: act.name,
      wbs: act.wbs || null,
      dur: act.dur,
      start: dateOf(rec, es),
      finish: dateOf(rec, Math.max(es, ef - 1)),
      totalFloat: res.tf ? (res.tf[act.id] ?? 0) : 0,
      resources: Object.keys(act.req || {}),
    });
  }
  items.sort((x, y) => x.start.localeCompare(y.start) || x.id.localeCompare(y.id));
  return {
    target: fromDate + '..' + toDate,
    changes: [],
    summary: items.length + ' activities in ' + horizonDays + '-day lookahead',
    result: { engine, fromDate, toDate, days: horizonDays, count: items.length, activities: items },
  };
}

function escapePdfText(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7e]/g, ' ');
}

function buildSchedulePdfBytes(p, rec, res) {
  const lines = [
    'Solvarium Schedule Report: ' + (rec.name || p.name || 'Project'),
    'Start: ' + rec.startDate + '  Finish: ' + finishOf(rec, res.makespan) + '  Makespan: ' + res.makespan + 'd  Activities: ' + (p.activities || []).length,
    '------------------------------------------------------------------------',
  ];
  for (const act of (p.activities || []).slice(0, 40)) {
    const es = res.es ? (res.es[act.id] ?? 0) : 0;
    const ef = res.ef ? (res.ef[act.id] ?? (es + act.dur)) : (es + act.dur);
    lines.push(act.id.padEnd(10) + ' ' + String(act.name || '').slice(0, 32).padEnd(33) + ' ' + String(act.dur).padStart(3) + 'd  ' + dateOf(rec, es) + ' -> ' + dateOf(rec, Math.max(es, ef - 1)));
  }
  const streamLines = ['BT', '/F1 9 Tf', '40 760 Td', '12 TL'];
  for (let i = 0; i < lines.length; i++) {
    streamLines.push((i === 0 ? '' : 'T* ') + '(' + escapePdfText(lines[i]) + ') Tj');
  }
  streamLines.push('ET');
  const stream = streamLines.join('\n');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    '4 0 obj\n<< /Length ' + Buffer.byteLength(stream, 'utf8') + ' >>\nstream\n' + stream + '\nendstream\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(out, 'utf8'));
    out += o;
  }
  const xrefStart = Buffer.byteLength(out, 'utf8');
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n';
  return Buffer.from(out, 'utf8');
}

export const ANALYSIS_CRUD_OPERATIONS = Object.freeze({
  'costs.recalculate': opCostsRecalculate,
  'estimate.topdown': opEstimateTopDown,
  'paths.compute': opPathsCompute,
  'lookahead.get': opLookaheadGet,
});

export function buildAnalysisExportTools(runMutating) {
  return [
    {
      name: 'solv.costs.recalculate', since: SINCE, title: 'Recalculate schedule and expense costs', annotations: ann.STAGE,
      description: 'Recalculate budgeted, actual, and remaining resource and expense costs across all activities.',
      input: obj({ project: PROJECT }, ['project']),
      output: out({ project: PROJECT, resourceCost: num('resource cost'), expenseBudget: num('expense budget'), totalBudget: num('total budget'), totalActual: num('total actual'), totalRemaining: num('total remaining'), activities: int('activities') }, ['project', 'totalBudget', 'totalActual', 'totalRemaining']),
      run: (a, { ws }) => runMutating('costs.recalculate', a, ws),
    },
    {
      name: 'solv.estimate.topdown', since: SINCE, title: 'Run top-down unit estimation', annotations: ann.STAGE,
      description: 'Distribute a total top-down work/unit estimate proportionally across activities in a project or WBS.',
      input: obj({
        project: PROJECT,
        totalUnits: num('Total units to allocate', { minimum: 0.01 }),
        wbs: str('Optional WBS filter', { maxLength: 64 }),
        resource: str('Optional resource id to update assignments on', { maxLength: 64 }),
      }, ['project', 'totalUnits']),
      output: out({ project: PROJECT, totalUnits: num('total units'), count: int('allocated activities'), allocations: arr({ type: 'object' }) }, ['project', 'totalUnits', 'count']),
      run: (a, { ws }) => runMutating('estimate.topdown', a, ws),
    },
    {
      name: 'solv.paths.compute', since: SINCE, title: 'Compute multiple float paths', annotations: ann.RO,
      description: 'Compute ranked multiple float paths (total float or free float) through the schedule network.',
      input: obj({
        project: PROJECT,
        targetActivity: str('Optional target activity id', { maxLength: 64 }),
        mode: { type: 'string', enum: ['total_float', 'free_float'], default: 'total_float' },
        maxCount: int('Maximum number of float paths to return', { minimum: 1, maximum: 50, default: 5 }),
      }, ['project']),
      output: out({ project: PROJECT, mode: str('float mode'), count: int('path count'), chains: arr({ type: 'object' }) }, ['project', 'mode', 'count', 'chains']),
      run: (a, { ws }) => runMutating('paths.compute', a, ws, true),
    },
    {
      name: 'solv.lookahead.get', since: SINCE, title: 'Extract rolling schedule lookahead', annotations: ann.RO,
      description: 'Return activities active or starting within a rolling lookahead window (e.g. 21 or 42 days) from Data Date.',
      input: obj({
        project: PROJECT,
        days: int('Lookahead window in calendar days', { minimum: 1, maximum: 365, default: 21 }),
        fromDate: date('Window start date YYYY-MM-DD (defaults to Data Date or startDate)'),
        wbs: str('Optional WBS filter', { maxLength: 64 }),
        engine: ENGINE,
      }, ['project']),
      output: out({ project: PROJECT, engine: str('engine'), fromDate: date('from date'), toDate: date('to date'), days: int('window days'), count: int('activity count'), activities: arr({ type: 'object' }) }, ['project', 'fromDate', 'toDate', 'count', 'activities']),
      run: (a, { ws }) => runMutating('lookahead.get', a, ws, true),
    },
    {
      name: 'solv.export.scurve', since: SINCE, title: 'Export S-curve workbook (XLSX)', annotations: ann.STAGE,
      description: 'Generate a multi-sheet S-curve XLSX workbook (planned, earned, actual cumulative units and cost).',
      input: obj({
        project: PROJECT,
        engine: ENGINE,
        inline: bool('Return base64 workbook bytes inline', false),
      }, ['project']),
      output: out({ project: PROJECT, file: { type: ['string', 'null'] }, bytes: int('byte size'), periods: int('period count'), totals: { type: 'object' }, base64: { type: ['string', 'null'] } }, ['project', 'bytes', 'periods']),
      run(a, { ws, remote }) {
        const { rec, p } = load(ws, a.project);
        const res = plan(p, a.engine || 'cpm', rec);
        const wb = exportSCurveXlsx(p, res, { startDate: rec.startDate });
        const buf = Buffer.from(wb.bytes);
        const w = remote ? null : ws.write((rec.name || a.project) + '-scurve', 'xlsx', buf);
        return {
          project: a.project,
          file: w ? w.file : null,
          bytes: buf.length,
          periods: wb.rows.length,
          totals: wb.totals,
          base64: (a.inline || remote) ? buf.toString('base64') : null,
        };
      },
    },
    {
      name: 'solv.export.earnedhours', since: SINCE, title: 'Export earned hours workbook (XLSX)', annotations: ann.STAGE,
      description: 'Generate an Earned Hours & WBS SPI/CPI XLSX workbook.',
      input: obj({
        project: PROJECT,
        engine: ENGINE,
        inline: bool('Return base64 workbook bytes inline', false),
      }, ['project']),
      output: out({ project: PROJECT, file: { type: ['string', 'null'] }, bytes: int('byte size'), periods: int('period count'), wbsCount: int('WBS row count'), base64: { type: ['string', 'null'] } }, ['project', 'bytes', 'periods', 'wbsCount']),
      run(a, { ws, remote }) {
        const { rec, p } = load(ws, a.project);
        const res = plan(p, a.engine || 'cpm', rec);
        const wb = exportEarnedHoursXlsx(p, res, { startDate: rec.startDate });
        const buf = Buffer.from(wb.bytes);
        const w = remote ? null : ws.write((rec.name || a.project) + '-earned-hours', 'xlsx', buf);
        return {
          project: a.project,
          file: w ? w.file : null,
          bytes: buf.length,
          periods: wb.rows.length,
          wbsCount: wb.wbs.length,
          base64: (a.inline || remote) ? buf.toString('base64') : null,
        };
      },
    },
    {
      name: 'solv.export.xlsx', since: SINCE, title: 'Export schedule workbook (XLSX)', annotations: ann.STAGE,
      description: 'Export a staged schedule to an Excel Gantt workbook (.xlsx).',
      input: obj({
        project: PROJECT,
        engine: ENGINE,
        inline: bool('Return base64 workbook bytes inline', false),
      }, ['project']),
      output: out({ project: PROJECT, file: { type: ['string', 'null'] }, bytes: int('byte size'), activities: int('activity count'), base64: { type: ['string', 'null'] } }, ['project', 'bytes', 'activities']),
      run(a, { ws, remote }) {
        const { rec, p } = load(ws, a.project);
        const res = plan(p, a.engine || 'cpm', rec);
        const buf = Buffer.from(projectToGanttWorkbook(p, res, { day0: rec.startDate, title: rec.name }));
        const w = remote ? null : ws.write(rec.name || a.project, 'xlsx', buf);
        return {
          project: a.project,
          file: w ? w.file : null,
          bytes: buf.length,
          activities: (p.activities || []).length,
          base64: (a.inline || remote) ? buf.toString('base64') : null,
        };
      },
    },
    {
      name: 'solv.import.xlsx', since: SINCE, title: 'Import schedule workbook (XLSX)', annotations: ann.STAGE,
      description: 'Import an Excel schedule workbook (.xlsx) from base64 or inbox file into a newly staged project.',
      input: obj({
        base64: str('Base64-encoded XLSX bytes', { minLength: 16 }),
        file: str('Plain filename inside bridge inbox', { minLength: 1, maxLength: 128 }),
        name: str('Optional project name', { maxLength: 160 }),
        startDate: date('Optional start date YYYY-MM-DD'),
      }),
      output: out({ id: PROJECT, name: str('name'), format: str('format'), activities: int('activity count'), startDate: date('startDate') }, ['id', 'name', 'format', 'activities']),
      run(a, { ws, remote }) {
        if (Boolean(a.base64) === Boolean(a.file)) fail('invalid_input', 'provide exactly one of base64 or file');
        if (a.file && remote) fail('forbidden', 'inbox files are local only');
        const bytes = a.base64 ? Buffer.from(a.base64, 'base64') : readFileSync(ws.inboxFile(a.file));
        const fname = a.file || (a.name ? a.name + '.xlsx' : 'import.xlsx');
        const r = readSchedule(bytes, fname);
        const m = r.meta || {};
        const iso = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
        const startDate = a.startDate || iso(m.day0) || iso(m.planStart) || '2024-07-15';
        const staged = stage(ws, r.project, { name: a.name || fname.replace(/\.xlsx$/i, ''), format: 'xlsx', startDate, dataDate: iso(m.dataDate) });
        return { id: staged.id, name: staged.rec.name, format: 'xlsx', activities: r.project.activities.length, startDate };
      },
    },
    {
      name: 'solv.export.pdf', since: SINCE, title: 'Export schedule summary report (PDF)', annotations: ann.STAGE,
      description: 'Export a printable PDF schedule summary report with start/finish dates and activity table.',
      input: obj({
        project: PROJECT,
        engine: ENGINE,
        inline: bool('Return base64 PDF bytes inline', false),
      }, ['project']),
      output: out({ project: PROJECT, file: { type: ['string', 'null'] }, bytes: int('byte size'), activities: int('activity count'), base64: { type: ['string', 'null'] } }, ['project', 'bytes', 'activities']),
      run(a, { ws, remote }) {
        const { rec, p } = load(ws, a.project);
        const res = plan(p, a.engine || 'cpm', rec);
        const buf = buildSchedulePdfBytes(p, rec, res);
        const w = remote ? null : ws.write(rec.name || a.project, 'pdf', buf);
        return {
          project: a.project,
          file: w ? w.file : null,
          bytes: buf.length,
          activities: (p.activities || []).length,
          base64: (a.inline || remote) ? buf.toString('base64') : null,
        };
      },
    },
    {
      name: 'solv.export.slv', since: SINCE, title: 'Export canonical .slv (SLV1) container', annotations: ann.STAGE,
      description: 'Export a staged project to a deterministic lossless .slv (SLV1) ZIP+JSON container preserving all full-Solvarium domain modules and SourceEnvelope.',
      input: obj({
        project: PROJECT,
        inline: bool('Return base64 .slv bytes inline', false),
      }, ['project']),
      output: out({
        project: PROJECT,
        file: { type: ['string', 'null'] },
        bytes: int('byte size'),
        manifest: { type: 'object' },
        slvModulesPreserved: arr({ type: 'string' }),
        envelopePreserved: { type: 'boolean' },
        base64: { type: ['string', 'null'] },
      }, ['project', 'bytes', 'manifest', 'slvModulesPreserved', 'envelopePreserved']),
      run(a, { ws, remote }) {
        const { rec, p } = load(ws, a.project);
        const { bytes, manifest } = encodeSlvContainer(p, rec);
        const w = remote ? null : ws.write(rec.name || a.project, 'slv', bytes);
        const slvModulesPreserved = SLV_DOMAIN_MODULES.filter(k => p[k] !== undefined || (k === 'envelope' && rec.envelope !== undefined));
        return {
          project: a.project,
          file: w ? w.file : null,
          bytes: bytes.length,
          manifest,
          slvModulesPreserved,
          envelopePreserved: manifest.has_source_envelope,
          base64: (a.inline || remote) ? bytes.toString('base64') : null,
        };
      },
    },
  ];
}
