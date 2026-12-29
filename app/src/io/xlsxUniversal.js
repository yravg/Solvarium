import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { writeXlsx, XLSX_MIME } from '../analysis/quality/xlsx.ts';
import { engineApi } from '../engine/engineApi.js';
import { unxml } from './xlsxGantt.js';
import { makeCalendar } from '../engine/engine.js';

const UNIVERSAL_SHEETS = ['TASK', 'TASKPRED', 'TASKRSRC', 'RSRC', 'CALENDAR', 'SLV'];
const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

export function projectToUniversalSheets(project) {
  const p = project || {};
  const acts = p.activities || [];
  const f16Codes = (p.ext && p.ext.F16 && p.ext.F16.codes) || {};
  const u04Notes = (p.ext && p.ext.U04 && (p.ext.U04.notes || p.ext.U04)) || {};
  const taskRows = acts.map((a) => ({
    task_code: String(a.id),
    task_name: String(a.name || a.id),
    target_drtn_hr_cnt: Number(a.dur || 0) * 8,
    dur_days: Number(a.dur || 0),
    rem_days: a.remain != null ? Number(a.remain) : (a.status === 'Complete' ? 0 : Number(a.dur || 0)),
    wbs_code: String(a.wbs || ''),
    clndr_id: String(a.cal || p.defaultCal || ''),
    task_type: String(a.p6Type || (Number(a.dur || 0) === 0 ? 'TT_Mile' : 'TT_Task')),
    status_code: String(a.status || 'NotStart'),
    phys_complete_pct: Number(a.phys ?? a.pct ?? a.percentComplete ?? 0),
    cstr_type: a.cstr && a.cstr.type ? String(a.cstr.type) : '',
    cstr_day: a.cstr && a.cstr.day != null ? Number(a.cstr.day) : '',
    act_start: a.actStart != null ? Number(a.actStart) : '',
    act_finish: a.actFinish != null ? Number(a.actFinish) : '',
    bl_start: a.blStart != null ? Number(a.blStart) : '',
    bl_finish: a.blFinish != null ? Number(a.blFinish) : '',
    suspend_day: a.suspendDay != null ? Number(a.suspendDay) : '',
    resume_day: a.resumeDay != null ? Number(a.resumeDay) : '',
    codes_json: f16Codes[a.id] && Object.keys(f16Codes[a.id]).length ? JSON.stringify(f16Codes[a.id]) : '',
    notes: Array.isArray(u04Notes[a.id]) ? u04Notes[a.id].map((n) => String((n && n.text) || '').trim()).filter(Boolean).join(' | ') : '',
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
  const resDefRows = (p.resources || []).map((r) => ({
    rsrc_id: String(r.id),
    rsrc_name: String(r.name || r.id),
    rsrc_type: String(r.type || 'RT_Labor'),
    cap: Number(r.cap || 1),
    rate: Number(r.rate || 0),
  }));
  const calDefRows = Object.entries(p.calendars || {}).map(([id, c]) => {
    const week = Array.isArray(c && c.week) && c.week.length === 7 ? c.week.map((v) => (v ? 1 : 0)).join(',') : '1,1,1,1,1,0,0';
    const nonWork = [];
    if (c && c.isWork && c.isWork.length && Array.isArray(c.week) && c.week.length === 7) {
      const day0 = Number(c.day0 || 0);
      for (let d = 0; d < Math.min(c.isWork.length, 3660); d++) {
        const expected = c.week[(day0 + d) % 7] ? 1 : 0;
        if (!c.isWork[d] && expected) nonWork.push(d);
      }
    } else if (c && Array.isArray(c.nonWorkDays)) {
      for (const d of c.nonWorkDays) nonWork.push(Number(d));
    }
    return {
      clndr_id: String(id),
      clndr_name: String((c && c.name) || id),
      hours_per_day: Number((c && (c.hoursPerDay || c.hpd)) || 8),
      week,
      non_work_days: nonWork.join(','),
    };
  });
  const metaRows = [
    { key: 'format', value: 'SLV1' },
    { key: 'project_name', value: String(p.name || 'Schedule') },
    { key: 'start_date', value: String(p.startDate || '') },
    { key: 'default_cal', value: String(p.defaultCal || '') },
    { key: 'data_date', value: String(p.dataDate ?? 0) },
    { key: 'currency', value: String(p.currency || 'USD') },
  ];
  return { TASK: taskRows, TASKPRED: predRows, TASKRSRC: rsrcRows, RSRC: resDefRows, CALENDAR: calDefRows, SLV: metaRows };
}

function objRowsToGrid(objs, headers) {
  const cols = headers && headers.length ? headers : (objs[0] ? Object.keys(objs[0]) : []);
  return [cols, ...objs.map((o) => cols.map((c) => (o[c] == null ? '' : o[c])))];
}

export function buildUniversalXlsxWorkbook(project) {
  const sheets = projectToUniversalSheets(project);
  const rawSheets = [
    { name: 'TASK', rows: objRowsToGrid(sheets.TASK, ['task_code', 'task_name', 'target_drtn_hr_cnt', 'dur_days', 'rem_days', 'wbs_code', 'clndr_id', 'task_type', 'status_code', 'phys_complete_pct', 'cstr_type', 'cstr_day', 'act_start', 'act_finish', 'bl_start', 'bl_finish', 'suspend_day', 'resume_day', 'codes_json', 'notes']) },
    { name: 'TASKPRED', rows: objRowsToGrid(sheets.TASKPRED, ['task_code', 'pred_task_code', 'pred_type', 'lag_days']) },
    { name: 'TASKRSRC', rows: objRowsToGrid(sheets.TASKRSRC, ['task_code', 'rsrc_id', 'target_qty']) },
    { name: 'RSRC', rows: objRowsToGrid(sheets.RSRC, ['rsrc_id', 'rsrc_name', 'rsrc_type', 'cap', 'rate']) },
    { name: 'CALENDAR', rows: objRowsToGrid(sheets.CALENDAR, ['clndr_id', 'clndr_name', 'hours_per_day', 'week', 'non_work_days']) },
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

  const sheets = { TASK: [], TASKPRED: [], TASKRSRC: [], RSRC: [], CALENDAR: [], SLV: [] };
  const shRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
  let shM;
  while ((shM = shRe.exec(wbXml))) {
    const name = shM[1].toUpperCase();
    const target = relMap.get(shM[2]);
    if (!target) continue;
    const key = target.startsWith('xl/') ? target : `xl/${target.replace(/^\/+/, '')}`;
    if (!files[key]) continue;
    const rows = parseSheetRows(strFromU8(files[key]), shared);
    if (UNIVERSAL_SHEETS.includes(name) || name === 'SPRJ') {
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
  const startDate = String(metaMap.get('start_date') || '');
  const startDow = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? (new Date(startDate + 'T00:00:00Z').getUTCDay() + 6) % 7 : 0;
  const horizon = Math.max(365, sheets.TASK.reduce((s, t) => s + Math.max(1, Number(t.dur_days || 0)) + 10, 120));
  const calendars = {};
  for (const c of sheets.CALENDAR || []) {
    const cid = String(c.clndr_id || '').trim();
    if (!cid) continue;
    const wk = String(c.week || '1,1,1,1,1,0,0').split(',').map((x) => Number(x) !== 0);
    const week = wk.length === 7 ? wk : [true, true, true, true, true, false, false];
    const nonWorkDays = String(c.non_work_days || '').split(',').map((x) => x.trim()).filter(Boolean).map(Number).filter(Number.isFinite);
    const cal = makeCalendar(cid, String(c.clndr_name || cid), week, startDow, horizon, nonWorkDays.length ? { nonWorkDays } : undefined);
    cal.hoursPerDay = Number(c.hours_per_day || 8) || 8;
    calendars[cid] = cal;
  }
  const defaultCal = String(metaMap.get('default_cal') || Object.keys(calendars)[0] || 'wd5');
  if (!calendars[defaultCal]) {
    calendars[defaultCal] = makeCalendar(defaultCal, 'Standard 5-Day', [true, true, true, true, true, false, false], startDow, horizon);
  }
  const restoredCodes = {};
  const restoredNotes = {};
  const optNum = (v) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null);
  const activities = sheets.TASK.map((t) => {
    const id = String(t.task_code || '');
    const dur = t.dur_days !== '' && t.dur_days != null ? Number(t.dur_days) : Math.round(Number(t.target_drtn_hr_cnt || 0) / 8);
    const rem = optNum(t.rem_days);
    const actStart = optNum(t.act_start);
    const actFinish = optNum(t.act_finish);
    const blStart = optNum(t.bl_start);
    const blFinish = optNum(t.bl_finish);
    const suspendDay = optNum(t.suspend_day);
    const resumeDay = optNum(t.resume_day);
    const cstrType = String(t.cstr_type || '').trim();
    const cstrDay = optNum(t.cstr_day);
    if (t.codes_json) {
      try {
        const parsed = JSON.parse(String(t.codes_json));
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) restoredCodes[id] = parsed;
      } catch { /* ignore malformed codes json */ }
    }
    if (t.notes && String(t.notes).trim()) {
      restoredNotes[id] = [{ id: `xlsx_${id}`, text: String(t.notes).trim(), by: 'XLSX', src: 'XLSX' }];
    }
    return {
      id,
      name: String(t.task_name || id),
      dur: Number.isFinite(dur) ? dur : 0,
      wbs: String(t.wbs_code || ''),
      cal: String(t.clndr_id || defaultCal),
      ...(t.task_type ? { p6Type: String(t.task_type) } : {}),
      status: String(t.status_code || 'NotStart'),
      pct: Number(t.phys_complete_pct || 0),
      phys: Number(t.phys_complete_pct || 0),
      ...(rem != null ? { remain: rem } : {}),
      ...(actStart != null ? { actStart } : {}),
      ...(actFinish != null ? { actFinish } : {}),
      ...(blStart != null ? { blStart } : {}),
      ...(blFinish != null ? { blFinish } : {}),
      ...(suspendDay != null ? { suspendDay } : {}),
      ...(resumeDay != null ? { resumeDay } : {}),
      ...(cstrType ? { cstr: { type: cstrType, day: cstrDay ?? 0 } } : {}),
      preds: predByTask.get(id) || [],
      req: reqByTask.get(id) || {},
    };
  }).filter((a) => a.id);

  const rsrcDefMap = new Map((sheets.RSRC || []).map((r) => [String(r.rsrc_id || ''), r]));
  for (const rid of rsrcDefMap.keys()) if (rid) rsrcIds.add(rid);
  const resources = [...rsrcIds].map((id) => {
    const def = rsrcDefMap.get(id);
    return {
      id,
      name: def ? String(def.rsrc_name || id) : id,
      type: def ? String(def.rsrc_type || 'RT_Labor') : 'RT_Labor',
      cap: def && Number(def.cap) > 0 ? Number(def.cap) : 8,
      rate: def && Number(def.rate) > 0 ? Number(def.rate) : 0,
    };
  });

  const project = {
    name: String(metaMap.get('project_name') || 'Imported XLSX'),
    ...(startDate ? { startDate } : {}),
    defaultCal,
    dataDate: Number(metaMap.get('data_date') || 0),
    currency: String(metaMap.get('currency') || 'USD'),
    horizon,
    calendars,
    resources,
    activities,
    ...(Object.keys(restoredCodes).length || Object.keys(restoredNotes).length ? {
      ext: {
        ...(Object.keys(restoredCodes).length ? { F16: { codes: restoredCodes } } : {}),
        ...(Object.keys(restoredNotes).length ? { U04: { notes: restoredNotes } } : {}),
      },
    } : {}),
  };
  return {
    ok: activities.length > 0,
    sheets,
    project,
    meta: { format: 'XLSX_UNIVERSAL', ...(startDate ? { day0: startDate } : {}), sheets: Object.keys(sheets), warnings: [] },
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
