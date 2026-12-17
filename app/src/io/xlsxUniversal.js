import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { writeXlsx, XLSX_MIME } from '../analysis/quality/xlsx.js';
import { engineApi } from '../engine/engineApi.js';
import { unxml } from './xlsxGantt.js';

export const UNIVERSAL_SHEETS = ['TASK', 'TASKPRED', 'TASKRSRC', 'SLV'];
const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

export function projectToUniversalSheets(project) {
  const p = project || {};
  const acts = p.activities || [];
  const taskRows = acts.map((a) => ({
    task_code: String(a.id),
    task_name: String(a.name || a.id),
    target_drtn_hr_cnt: Number(a.dur || 0) * 8,
    dur_days: Number(a.dur || 0),
    wbs_code: String(a.wbs || ''),
    clndr_id: String(a.cal || p.defaultCal || ''),
    status_code: String(a.status || 'Not Started'),
    phys_complete_pct: Number(a.pct ?? a.percentComplete ?? 0),
  }));
  const predRows = [];
  for (const a of acts) {
    for (const pr of a.preds || []) {
      const pid = typeof pr === 'string' ? pr : pr.id;
      if (!pid) continue;
      predRows.push({
        task_code: String(a.id),
        pred_task_code: String(pid),
        pred_type: String((typeof pr === 'object' && pr.type) || 'FS'),
        lag_days: Number((typeof pr === 'object' && pr.lag) || 0),
      });
    }
  }
  const rsrcRows = [];
  for (const a of acts) {
    for (const [rid, qty] of Object.entries(a.req || {})) {
      if (!qty) continue;
      rsrcRows.push({
        task_code: String(a.id),
        rsrc_id: String(rid),
        target_qty: Number(qty),
      });
    }
  }
  const metaRows = [
    { key: 'format', value: 'SLV1' },
    { key: 'project_name', value: String(p.name || 'Schedule') },
    { key: 'default_cal', value: String(p.defaultCal || '') },
    { key: 'data_date', value: String(p.dataDate ?? 0) },
    { key: 'currency', value: String(p.currency || 'USD') },
  ];
  return { TASK: taskRows, TASKPRED: predRows, TASKRSRC: rsrcRows, SLV: metaRows };
}

function objRowsToGrid(objs, headers) {
  const cols = headers && headers.length ? headers : (objs[0] ? Object.keys(objs[0]) : []);
  return [cols, ...objs.map((o) => cols.map((c) => (o[c] == null ? '' : o[c])))];
}

export function buildUniversalXlsxWorkbook(project) {
  const sheets = projectToUniversalSheets(project);
  const rawSheets = [
    { name: 'TASK', rows: objRowsToGrid(sheets.TASK, ['task_code', 'task_name', 'target_drtn_hr_cnt', 'dur_days', 'wbs_code', 'clndr_id', 'status_code', 'phys_complete_pct']) },
    { name: 'TASKPRED', rows: objRowsToGrid(sheets.TASKPRED, ['task_code', 'pred_task_code', 'pred_type', 'lag_days']) },
    { name: 'TASKRSRC', rows: objRowsToGrid(sheets.TASKRSRC, ['task_code', 'rsrc_id', 'target_qty']) },
    { name: 'SLV', rows: objRowsToGrid(sheets.SLV, ['key', 'value']) },
  ];
  const bytes = writeXlsx(rawSheets);
  return { ok: true, bytes, mime: XLSX_MIME, sheets };
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  const out = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xmlText))) {
    const parts = [];
    const tre = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tre.exec(m[1]))) parts.push(unxml(tm[1]));
    out.push(parts.join(''));
  }
  return out;
}

function colRefToIndex(ref) {
  const letters = String(ref || '').replace(/\d+$/, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

function parseSheetRows(xmlText, shared) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xmlText))) {
    const row = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1];
      const inner = cm[2];
      const refM = attrs.match(/\br="([^"]+)"/);
      const typeM = attrs.match(/\bt="([^"]+)"/);
      const ci = refM ? colRefToIndex(refM[1]) : row.length;
      const t = typeM ? typeM[1] : '';
      let val = '';
      if (t === 'inlineStr') {
        const tm = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        val = tm ? unxml(tm[1]) : '';
      } else if (t === 's') {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        val = vm ? (shared[Number(vm[1])] ?? '') : '';
      } else {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        if (vm) {
          const raw = unxml(vm[1]);
          val = t === 'str' ? raw : (raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw);
        }
      }
      row[ci] = val;
    }
    if (row.some((v) => v !== undefined && v !== '')) rows.push(row);
  }
  return rows;
}

function gridToObjs(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((h) => String(h || '').trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    head.forEach((h, i) => { if (h) obj[h] = r[i] ?? ''; });
    return obj;
  });
}

export function isUniversalXlsxWorkbook(buf) {
  try {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const files = safeUnzip(u8);
    if (!files['xl/workbook.xml']) return false;
    const wb = strFromU8(files['xl/workbook.xml']);
    return /name="TASK"/i.test(wb) && (/name="TASKPRED"/i.test(wb) || /name="SLV"/i.test(wb) || /name="SPRJ"/i.test(wb));
  } catch {
    return false;
  }
}

export function parseUniversalXlsxWorkbook(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const files = safeUnzip(u8);
  const wbXml = files['xl/workbook.xml'] ? strFromU8(files['xl/workbook.xml']) : '';
  const relsXml = files['xl/_rels/workbook.xml.rels'] ? strFromU8(files['xl/_rels/workbook.xml.rels']) : '';
  const shared = files['xl/sharedStrings.xml'] ? parseSharedStrings(strFromU8(files['xl/sharedStrings.xml'])) : [];
  const relMap = new Map();
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let relM;
  while ((relM = relRe.exec(relsXml))) relMap.set(relM[1], relM[2]);

  const sheets = { TASK: [], TASKPRED: [], TASKRSRC: [], SLV: [] };
  const shRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
  let shM;
  while ((shM = shRe.exec(wbXml))) {
    const name = shM[1].toUpperCase();
    const target = relMap.get(shM[2]);
    if (!target) continue;
    const key = target.startsWith('xl/') ? target : `xl/${target.replace(/^\/+/, '')}`;
    if (!files[key]) continue;
    const rows = parseSheetRows(strFromU8(files[key]), shared);
    if (name === 'TASK' || name === 'TASKPRED' || name === 'TASKRSRC' || name === 'SLV' || name === 'SPRJ') {
      sheets[name === 'SPRJ' ? 'SLV' : name] = gridToObjs(rows);
    }
  }
  const metaMap = new Map(sheets.SLV.map((r) => [String(r.key || ''), r.value]));
  const predByTask = new Map();
  for (const pr of sheets.TASKPRED) {
    const tid = String(pr.task_code || '');
    const pid = String(pr.pred_task_code || '');
    if (!tid || !pid) continue;
    if (!predByTask.has(tid)) predByTask.set(tid, []);
    predByTask.get(tid).push({ id: pid, type: String(pr.pred_type || 'FS'), lag: Number(pr.lag_days || 0) });
  }
  const reqByTask = new Map();
  const rsrcIds = new Set();
  for (const rr of sheets.TASKRSRC) {
    const tid = String(rr.task_code || '');
    const rid = String(rr.rsrc_id || '');
    const qty = Number(rr.target_qty || 0);
    if (!tid || !rid || qty <= 0) continue;
    rsrcIds.add(rid);
    if (!reqByTask.has(tid)) reqByTask.set(tid, {});
    reqByTask.get(tid)[rid] = qty;
  }
  const activities = sheets.TASK.map((t) => {
    const id = String(t.task_code || '');
    const dur = t.dur_days !== '' && t.dur_days != null ? Number(t.dur_days) : Math.round(Number(t.target_drtn_hr_cnt || 0) / 8);
    return {
      id,
      name: String(t.task_name || id),
      dur: Number.isFinite(dur) ? dur : 0,
      wbs: String(t.wbs_code || ''),
      cal: String(t.clndr_id || metaMap.get('default_cal') || ''),
      status: String(t.status_code || 'Not Started'),
      pct: Number(t.phys_complete_pct || 0),
      preds: predByTask.get(id) || [],
      req: reqByTask.get(id) || {},
    };
  }).filter((a) => a.id);

  const project = {
    name: String(metaMap.get('project_name') || 'Imported XLSX'),
    defaultCal: String(metaMap.get('default_cal') || 'std'),
    dataDate: Number(metaMap.get('data_date') || 0),
    currency: String(metaMap.get('currency') || 'USD'),
    calendars: {},
    resources: [...rsrcIds].map((id) => ({ id, name: id, cap: 8 })),
    activities,
  };
  return {
    ok: activities.length > 0,
    sheets,
    project,
    meta: { format: 'XLSX_UNIVERSAL', sheets: Object.keys(sheets), warnings: [] },
  };
}

export function diffUniversalXlsx(existingProject, incomingSheets) {
  const before = projectToUniversalSheets(existingProject);
  const after = incomingSheets || { TASK: [], TASKPRED: [], TASKRSRC: [], SLV: [] };
  const wasmOut = engineApi.slvDiffXlsx(before, after, () => null);
  if (wasmOut && wasmOut.ok && Array.isArray(wasmOut.diffs)) {
    return { ...wasmOut, engine: engineApi.lastEngine || 'wasm' };
  }
  const diffs = [];
  const bTasks = new Map(before.TASK.map((r) => [String(r.task_code), r]));
  const aTasks = new Map((after.TASK || []).map((r) => [String(r.task_code), r]));
  const taskFields = ['task_name', 'dur_days', 'wbs_code', 'clndr_id', 'status_code', 'phys_complete_pct'];
  for (const [id, row] of aTasks) {
    const prev = bTasks.get(id);
    if (!prev) {
      diffs.push({ key: `TASK:${id}:*`, sheet: 'TASK', rowId: id, field: '*', kind: 'added', before: null, after: row.task_name, row: clone(row), checked: true });
    } else {
      for (const f of taskFields) {
        if (String(prev[f] ?? '') !== String(row[f] ?? '')) {
          diffs.push({ key: `TASK:${id}:${f}`, sheet: 'TASK', rowId: id, field: f, kind: 'modified', before: prev[f], after: row[f], checked: true });
        }
      }
    }
  }
  for (const [id, prev] of bTasks) {
    if (!aTasks.has(id)) {
      diffs.push({ key: `TASK:${id}:delete`, sheet: 'TASK', rowId: id, field: '*', kind: 'deleted', before: prev.task_name, after: null, checked: false });
    }
  }
  const predKey = (r) => `${r.task_code}<-${r.pred_task_code}`;
  const bPreds = new Map(before.TASKPRED.map((r) => [predKey(r), r]));
  const aPreds = new Map((after.TASKPRED || []).map((r) => [predKey(r), r]));
  for (const [k, row] of aPreds) {
    const prev = bPreds.get(k);
    if (!prev) diffs.push({ key: `TASKPRED:${k}:add`, sheet: 'TASKPRED', rowId: k, field: 'link', kind: 'added', before: null, after: `${row.pred_type} +${row.lag_days}d`, row: clone(row), checked: true });
    else if (prev.pred_type !== row.pred_type || Number(prev.lag_days) !== Number(row.lag_days)) {
      diffs.push({ key: `TASKPRED:${k}:mod`, sheet: 'TASKPRED', rowId: k, field: 'link', kind: 'modified', before: `${prev.pred_type} +${prev.lag_days}d`, after: `${row.pred_type} +${row.lag_days}d`, row: clone(row), checked: true });
    }
  }
  for (const [k, prev] of bPreds) {
    if (!aPreds.has(k)) diffs.push({ key: `TASKPRED:${k}:del`, sheet: 'TASKPRED', rowId: k, field: 'link', kind: 'deleted', before: `${prev.pred_type} +${prev.lag_days}d`, after: null, row: clone(prev), checked: false });
  }
  return {
    ok: true,
    diffs,
    counts: {
      added: diffs.filter((d) => d.kind === 'added').length,
      modified: diffs.filter((d) => d.kind === 'modified').length,
      deleted: diffs.filter((d) => d.kind === 'deleted').length,
    },
    engine: 'js',
  };
}

export function applyXlsxFieldDiffs(existingProject, diffs, selectedKeys) {
  const next = clone(existingProject || { activities: [] });
  const keep = new Set(selectedKeys || diffs.filter((d) => d.checked).map((d) => d.key));
  const byId = new Map((next.activities || []).map((a) => [String(a.id), a]));

  for (const d of diffs || []) {
    if (!keep.has(d.key)) continue;
    if (d.sheet === 'TASK') {
      if (d.kind === 'added' && d.row) {
        const a = {
          id: String(d.row.task_code),
          name: String(d.row.task_name || d.row.task_code),
          dur: Number(d.row.dur_days || 0),
          wbs: String(d.row.wbs_code || ''),
          cal: String(d.row.clndr_id || next.defaultCal || ''),
          status: String(d.row.status_code || 'Not Started'),
          pct: Number(d.row.phys_complete_pct || 0),
          preds: [],
          req: {},
        };
        next.activities.push(a);
        byId.set(a.id, a);
      } else if (d.kind === 'deleted') {
        next.activities = next.activities.filter((a) => String(a.id) !== String(d.rowId));
        byId.delete(String(d.rowId));
      } else if (d.kind === 'modified') {
        const a = byId.get(String(d.rowId));
        if (!a) continue;
        if (d.field === 'task_name') a.name = String(d.after);
        else if (d.field === 'dur_days') a.dur = Number(d.after);
        else if (d.field === 'wbs_code') a.wbs = String(d.after);
        else if (d.field === 'clndr_id') a.cal = String(d.after);
        else if (d.field === 'status_code') a.status = String(d.after);
        else if (d.field === 'phys_complete_pct') a.pct = Number(d.after);
      }
    } else if (d.sheet === 'TASKPRED' && d.row) {
      const a = byId.get(String(d.row.task_code));
      if (!a) continue;
      a.preds = Array.isArray(a.preds) ? a.preds : [];
      if (d.kind === 'deleted') {
        a.preds = a.preds.filter((p) => String(typeof p === 'string' ? p : p.id) !== String(d.row.pred_task_code));
      } else {
        const idx = a.preds.findIndex((p) => String(typeof p === 'string' ? p : p.id) === String(d.row.pred_task_code));
        const link = { id: String(d.row.pred_task_code), type: String(d.row.pred_type || 'FS'), lag: Number(d.row.lag_days || 0) };
        if (idx >= 0) a.preds[idx] = link;
        else a.preds.push(link);
      }
    }
  }
  return next;
}
