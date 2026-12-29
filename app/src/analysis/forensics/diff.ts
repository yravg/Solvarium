// F12 · Forensic diff of two revisions (AACE 29R-03 MIP 3.3).
// Activities match on activity code; relationships on (predecessor, successor, type).
// An activity that disappears while one with the same name + WBS appears is a renumber, not delete + add.
import { rowsCsv, rowsMd } from './xlsx.ts';
import { prep, optionsOf, progressMode, optionChanges, finishIso, startIso, dataDateIso, finishActivity, tfWd, wdDiff, fin, sta, sgn, isLOE } from './rev.ts';
import { printPage, escHtml } from './print.ts';
import { TABLES, TABLE_CATS, diffTables } from './diffTables.ts';
import { wasmForensicsDiffMatch } from '../../engine/analysisWasmBridge.ts';

export const MIP_DIFF: any = 'MIP 3.3';
export const CATS: any = [
  ['rollup', 'Project rollup'], ['activities', 'Activities'], ['resources', 'Resources'], ['relationships', 'Relationships'], ['calendars', 'Calendars'],
  ['lags', 'Leads & lags'], ['general', 'General'], ['inputs', 'Inputs'], ['outputs', 'Outputs'], ...TABLE_CATS,
];
export const CAT_LABEL: any = Object.fromEntries(CATS);

// Per-field settings: shown (row appears) and compared (field is diffed at all).
export const FIELDS: any = [
  { key: 'name', cat: 'activities', label: 'Activity name' },
  { key: 'wbs', cat: 'activities', label: 'WBS' },
  { key: 'cal', cat: 'activities', label: 'Calendar' },
  { key: 'kind', cat: 'activities', label: 'Activity type' },
  { key: 'status', cat: 'activities', label: 'Status' },
  { key: 'dur', cat: 'inputs', label: 'Original duration' },
  { key: 'remain', cat: 'inputs', label: 'Remaining duration' },
  { key: 'cstr', cat: 'inputs', label: 'Primary constraint' },
  { key: 'cstr2', cat: 'inputs', label: 'Secondary constraint' },
  { key: 'req', cat: 'resources', label: 'Resource requirement' },
  { key: 'actStart', cat: 'inputs', label: 'Actual start' },
  { key: 'actFinish', cat: 'inputs', label: 'Actual finish' },
  { key: 'calendars', cat: 'calendars', label: 'Calendar definitions' }, // I-08: the calendar rows can be left out of the comparison
  { key: 'ES', cat: 'outputs', label: 'Early start' },
  { key: 'EF', cat: 'outputs', label: 'Early finish' },
  { key: 'TF', cat: 'outputs', label: 'Total float' },
  { key: 'crit', cat: 'outputs', label: 'Critical' },
  ...TABLES.map(t => ({ key: t.key, cat: t.cat, label: t.label })), // W-42: one switch per object table (diffTables.js)
];
// US-FC01 chips: the change types the analyst filters by. A row belongs to at most one chip.
// Added / Deleted = activities; links that appear or go are Logic. Data date, calendar and option changes have no chip.
export const CHIPS: any = [['added', 'Added'], ['deleted', 'Deleted'], ['duration', 'Duration'], ['logic', 'Logic'], ['constraint', 'Constraint'], ['resource', 'Resource']];
export function chipOf(r: any = undefined) {
  if (r.cat === 'activities' && (r.field === 'Added' || r.field === 'Deleted')) return r.field.toLowerCase();
  if (r.cat === 'relationships' || r.cat === 'lags') return 'logic';
  if (r.cat === 'resources' || r.cat === 'resperiods') return 'resource';
  const f: any = r.fkey || '', t = r.field || '';
  if (f === 'dur' || f === 'remain' || /duration$/i.test(t)) return 'duration';
  if (f === 'cstr' || f === 'cstr2' || /constraint$/i.test(t)) return 'constraint';
  return null;
}
export const defaultFieldSettings: any = () => Object.fromEntries(FIELDS.map((f: any) => [f.key, { shown: true, compared: true }]));
const HARD: any = new Set(['SO', 'FO', 'SNLT', 'FNLT', 'MSO', 'MFO']);

const cstrTxt: any = (r: any = undefined, c: any = undefined) => (c && c.type ? c.type + (c.day != null && c.type !== 'ALAP' ? ' ' + (['FO', 'FNLT', 'FNET', 'MFO'].includes(c.type) ? fin : sta)(addIso(r, c.day)) : '') : '—');
const addIso: any = (r: any = undefined, t: any = undefined) => { const d: any = new Date(Date.parse(r.startDate + 'T00:00:00Z') + t * 86400000); return d.toISOString().slice(0, 10); };
const actIso: any = (r: any = undefined, t: any = undefined, finish: any = undefined) => (t == null ? '—' : finish ? fin(addIso(r, t - 1)) : sta(addIso(r, t)));

// renumber map A-code → B-code from activities only in A / only in B with the same name + WBS
export function matchActivities(A: any = undefined, B: any = undefined) {
  const actsA = A.project.activities, actsB = B.project.activities;
  if (actsA.length > 0 && actsB.length > 0) {
    const idMap = new Map<string, number>();
    const nwMap = new Map<string, number>();
    const intern = (m: Map<string, number>, k: string) => { let v = m.get(k); if (v === undefined) { v = m.size + 1; m.set(k, v); } return v; };
    const aId = new Uint32Array(actsA.length), aNw = new Uint32Array(actsA.length);
    const bId = new Uint32Array(actsB.length), bNw = new Uint32Array(actsB.length);
    for (let i = 0; i < actsA.length; i++) {
      aId[i] = intern(idMap, String(actsA[i].id));
      aNw[i] = intern(nwMap, String(actsA[i].name) + '\0' + String(actsA[i].wbs || ''));
    }
    for (let j = 0; j < actsB.length; j++) {
      bId[j] = intern(idMap, String(actsB[j].id));
      bNw[j] = intern(nwMap, String(actsB[j].name) + '\0' + String(actsB[j].wbs || ''));
    }
    const raw = wasmForensicsDiffMatch(aId, bId, aNw, bNw);
    if (raw) {
      const ren = new Map<string, string>();
      const deleted: string[] = [];
      const bUsed = new Uint8Array(actsB.length);
      const samePairs: Array<[string, string]> = [];
      const renPairs: Array<[string, string]> = [];
      for (let i = 0; i < actsA.length; i++) {
        const j = raw[i];
        if (j < 0) deleted.push(actsA[i].id);
        else {
          bUsed[j] = 1;
          if (aId[i] === bId[j]) samePairs.push([actsA[i].id, actsB[j].id]);
          else { ren.set(actsA[i].id, actsB[j].id); renPairs.push([actsA[i].id, actsB[j].id]); }
        }
      }
      const added: string[] = [];
      for (let j = 0; j < actsB.length; j++) if (!bUsed[j]) added.push(actsB[j].id);
      return { ren, deleted, added, pairs: [...samePairs, ...renPairs] };
    }
  }
  const inB: any = new Set(actsB.map((a: any) => a.id)), inA = new Set(actsA.map((a: any) => a.id));
  const onlyA: any = actsA.filter((a: any) => !inB.has(a.id)), onlyB = actsB.filter((a: any) => !inA.has(a.id));
  const ren: any = new Map(), used = new Set();
  for (const a of onlyA) {
    const b: any = onlyB.find((x: any) => !used.has(x.id) && x.name === a.name && (x.wbs || '') === (a.wbs || ''));
    if (b) { ren.set(a.id, b.id); used.add(b.id); }
  }
  return {
    ren,
    deleted: onlyA.filter((a: any) => !ren.has(a.id)).map((a: any) => a.id),
    added: onlyB.filter((b: any) => !used.has(b.id)).map((b: any) => b.id),
    pairs: [...actsA.filter((a: any) => inB.has(a.id)).map((a: any) => [a.id, a.id]), ...[...ren].map(([x, y]: any = undefined) => [x, y])],
  };
}

export function diffRevisions(A0: any = undefined, B0: any = undefined, settings: any = defaultFieldSettings()) {
  const A: any = prep(A0), B = prep(B0);
  const out: any[] = [];
  const push: any = (row: any = undefined) => out.push({ flag: null, id: '—', item: '', note: '', acts: [] as any[], ...row });
  const on: any = (k: any = undefined) => !settings[k] || settings[k].compared !== false;
  const la: any = A.label || 'A', lb = B.label || 'B';

  // ---- general: data date + scheduling options
  const ddA: any = dataDateIso(A), ddB = dataDateIso(B);
  if (ddA !== ddB) push({ cat: 'general', item: 'Project', field: 'Data date', a: sta(ddA), b: sta(ddB), note: sgn(wdDiff(B, ddA, ddB)) + ' wd' });
  // US-SO01: every scheduling option the importer recorded is compared; a change is a red flag
  const oA: any = optionsOf(A), oB = optionsOf(B);
  if (oA && oB) {
    if (progressMode(oA) !== progressMode(oB)) push({ cat: 'general', flag: 'red', item: 'Scheduling options', field: 'Progressed activities', a: progressMode(oA), b: progressMode(oB), note: 'option changed between updates' });
    for (const c of optionChanges(oA, oB)) push({ cat: 'general', flag: 'red', item: 'Scheduling options', field: c.label, a: c.a, b: c.b, note: 'option changed between updates' });
  } else if (oA || oB) push({ cat: 'general', item: 'Scheduling options', field: 'Recorded in file', a: oA ? 'yes' : 'not recorded', b: oB ? 'yes' : 'not recorded', note: 'options cannot be compared' });

  // ---- activities: added / deleted / renumbered, then per-field
  const m: any = matchActivities(A, B);
  for (const [x, y] of m.ren) {
    const a: any = A.byId.get(x);
    push({ cat: 'activities', flag: 'renumbered', id: x + ' → ' + y, item: a.name, field: 'Activity code', a: x, b: y, note: 'same name + WBS · not delete+add', acts: [y] });
  }
  for (const id of m.added) { const b: any = B.byId.get(id); push({ cat: 'activities', id, item: b.name, field: 'Added', a: '—', b: b.dur + ' d', acts: [id] }); }
  for (const id of m.deleted) { const a: any = A.byId.get(id); push({ cat: 'activities', id, item: a.name, field: 'Deleted', a: a.dur + ' d', b: '—' }); }
  for (const [x, y] of m.pairs) {
    const a: any = A.byId.get(x), b = B.byId.get(y), F = (k: any = undefined, cat: any = undefined, av: any = undefined, bv: any = undefined, note: any = undefined) => { if (on(k) && String(av) !== String(bv)) push({ cat, id: y, item: b.name, field: FIELDS.find((f: any) => f.key === k).label, fkey: k, a: av, b: bv, note: note || '', acts: [y] }); };
    F('name', 'activities', a.name, b.name);
    F('wbs', 'activities', a.wbs || '—', b.wbs || '—');
    F('cal', 'activities', a.cal || A.project.defaultCal, b.cal || B.project.defaultCal);
    F('kind', 'activities', a.kind || (a.dur === 0 ? 'Milestone' : 'Task'), b.kind || (b.dur === 0 ? 'Milestone' : 'Task'));
    F('status', 'activities', a.status || 'NotStart', b.status || 'NotStart');
    F('dur', 'inputs', a.dur + ' d', b.dur + ' d');
    if (a.status === 'Active' || b.status === 'Active') F('remain', 'inputs', a.remain != null ? a.remain + ' d' : '—', b.remain != null ? b.remain + ' d' : '—');
    F('cstr', 'inputs', cstrTxt(A, a.cstr), cstrTxt(B, b.cstr), b.cstr && HARD.has(b.cstr.type) ? 'hard constraint' : '');
    F('cstr2', 'inputs', cstrTxt(A, a.cstr2), cstrTxt(B, b.cstr2), b.cstr2 && HARD.has(b.cstr2.type) ? 'hard constraint' : '');
    if (on('req')) {
      const ra: any = a.req || {}, rb = b.req || {}, rn = (id: any = undefined) => { const r: any = (B.project.resources || []).find((x: any) => x.id === id) || (A.project.resources || []).find((x: any) => x.id === id); return (r && r.name) || id; };
      for (const rid of [...new Set([...Object.keys(ra), ...Object.keys(rb)])].sort()) {
        const qa: any = +ra[rid] || 0, qb = +rb[rid] || 0;
        if (qa !== qb) push({ cat: 'resources', id: y, item: b.name, field: 'Resource ' + rn(rid), fkey: 'req', a: qa ? String(qa) : '—', b: qb ? String(qb) : '—', note: !qa ? 'assigned' : !qb ? 'released' : sgn(qb - qa) + ' units', acts: [y] });
      }
    }
    F('actStart', 'inputs', actIso(A, a.actStart), actIso(B, b.actStart));
    F('actFinish', 'inputs', actIso(A, a.actFinish, true), actIso(B, b.actFinish, true));
    if (isLOE(a) && isLOE(b)) continue;
    F('ES', 'outputs', sta(startIso(A, x)), sta(startIso(B, y)));
    const eA: any = finishIso(A, x), eB = finishIso(B, y);
    if (on('EF') && eA !== eB) push({ cat: 'outputs', id: y, item: b.name, field: 'Early finish', fkey: 'EF', a: fin(eA), b: fin(eB), note: sgn(wdDiff(B, eA, eB, b.cal)) + ' wd', dir: eB > eA ? 1 : -1, acts: [y] });
    const tA: any = tfWd(A, x), tB = tfWd(B, y);
    if (on('TF') && tA !== tB) push({ cat: 'outputs', id: y, item: b.name, field: 'Total float', fkey: 'TF', a: tA == null ? '—' : tA + ' d', b: tB == null ? '—' : tB + ' d', note: tA != null && tB != null ? sgn(tB - tA) + ' wd' : '', acts: [y] });
    const cA: any = tA != null && tA <= 0, cB = tB != null && tB <= 0; // critical = total float ≤ 0 wd, as history.js
    if (on('crit') && cA !== cB) push({ cat: 'outputs', id: y, item: b.name, field: 'Critical', fkey: 'crit', a: cA ? 'yes' : 'no', b: cB ? 'yes' : 'no', note: cB ? 'became critical' : 'left the critical path', acts: [y] });
  }

  // ---- relationships: key (pred, succ) in B's codes; type change and lag change
  const mapA: any = (id: any = undefined) => m.ren.get(id) || id;
  const links: any = (r: any = undefined, f: any = undefined) => { const s: any = new Map(); for (const a of r.project.activities) for (const p of a.preds || []) s.set(f(p.id) + '|' + f(a.id), { pred: f(p.id), succ: f(a.id), type: p.type || 'FS', lag: p.lag || 0 }); return s; };
  const LA: any = links(A, mapA), LB = links(B, (x: any) => x);
  const nm: any = (r: any = undefined, id: any = undefined) => (r.byId.get(id) || { name: id }).name;
  for (const [k, l] of LB) {
    const o: any = LA.get(k), item = nm(B, l.pred) + ' → ' + nm(B, l.succ), id = l.pred + ' → ' + l.succ, acts = [l.pred, l.succ];
    if (!o) push({ cat: 'relationships', id, item, field: 'Added', a: '—', b: l.type + (l.lag ? ' ' + sgn(l.lag) : ''), acts });
    else {
      if (o.type !== l.type) push({ cat: 'relationships', id, item, field: 'Type', a: o.type, b: l.type, acts });
      if (o.lag !== l.lag) push({ cat: 'lags', id, item, field: l.lag < 0 || o.lag < 0 ? 'Lead / lag' : 'Lag', a: o.lag + ' d', b: l.lag + ' d', acts });
    }
  }
  for (const [k, l] of LA) if (!LB.has(k)) push({ cat: 'relationships', id: l.pred + ' → ' + l.succ, item: nm(A, l.pred) + ' → ' + nm(A, l.succ), field: 'Deleted', a: l.type, b: '—' });
  for (const [k, l] of LB) { const o: any = LA.get(k); if (!o && l.lag) push({ cat: 'lags', id: l.pred + ' → ' + l.succ, item: nm(B, l.pred) + ' → ' + nm(B, l.succ), field: l.lag < 0 ? 'Lead' : 'Lag', a: '—', b: l.lag + ' d', acts: [l.pred, l.succ] }); }

  // ---- calendars: work week and non-work days
  const cA: any = A.project.calendars, cB = B.project.calendars;
  if (on('calendars')) for (const id of new Set([...Object.keys(cA), ...Object.keys(cB)])) {
    const a: any = cA[id], b = cB[id];
    if (!a || !b) { push({ cat: 'calendars', id, item: (a || b).name, field: a ? 'Deleted' : 'Added', a: a ? 'yes' : '—', b: b ? 'yes' : '—' }); continue; }
    if (String(a.week) !== String(b.week)) push({ cat: 'calendars', id, item: b.name, field: 'Work week', a: a.week.filter(Boolean).length + ' d', b: b.week.filter(Boolean).length + ' d' });
    const nA: any = (a.exceptions || []).length, nB = (b.exceptions || []).length;
    const isoA: any = new Set((a.exceptions || []).map((t: any) => addIso(A, t))), added = (b.exceptions || []).map((t: any) => addIso(B, t)).filter((d: any) => !isoA.has(d));
    if (nA !== nB || added.length) push({ cat: 'calendars', id, item: b.name, field: 'Non-work days', a: String(nA), b: String(nB), note: added.length ? '+ ' + added.slice(0, 2).map((d: any) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4)).join(', ') + (added.length > 2 ? ' …' : '') : '' });
  }

  // ---- object tables: resource periods, overtime, cost and material tables (W-42)
  diffTables(A.project, B.project, on, push);

  // ---- project rollup
  const fa: any = finishActivity(A), fb = finishActivity(B), pfA = finishIso(A, fa), pfB = finishIso(B, fb);
  if (pfA !== pfB) push({ cat: 'rollup', item: 'Project', field: 'Finish', a: fin(pfA), b: fin(pfB), note: sgn(wdDiff(B, pfA, pfB)) + ' wd', dir: pfB > pfA ? 1 : -1, bold: true });
  if (A.project.activities.length !== B.project.activities.length) push({ cat: 'rollup', item: 'Project', field: 'Activity count', a: String(A.project.activities.length), b: String(B.project.activities.length) });
  if (LA.size !== LB.size) push({ cat: 'rollup', item: 'Project', field: 'Relationship count', a: String(LA.size), b: String(LB.size) });

  const shown: any = out.filter(r => !r.fkey || !settings[r.fkey] || settings[r.fkey].shown !== false);
  const rank: any = (r: any = undefined) => (r.flag === 'red' ? 0 : r.cat === 'general' ? 1 : r.flag ? 2 : 3);
  shown.sort((x: any = undefined, y: any = undefined) => rank(x) - rank(y)); // stable: red flags, general, renumbers, then discovery order
  const counts: any = Object.fromEntries(CATS.map(([k]: any = undefined) => [k, 0]));
  const chips: any = Object.fromEntries(CHIPS.map(([k]: any = undefined) => [k, 0]));
  for (const r of shown) { counts[r.cat]++; r.chip = chipOf(r); if (r.chip) chips[r.chip]++; }
  const changedIds: any = [...new Set(shown.flatMap((r: any) => r.acts).filter((id: any) => B.byId.has(id)))];
  // summary statistics (US-FC01): matched = activities present in both files (renumbered ones included);
  // pctChanged = matched activities named by at least one row ÷ matched; durShiftWd = Σ (new − old original duration)
  // over matched activities, in working days of each activity's own calendar.
  const matchedB: any = new Set(m.pairs.map(([, y]: any = undefined) => y));
  const pctChanged: any = m.pairs.length ? changedIds.filter((id: any) => matchedB.has(id)).length / m.pairs.length : 0;
  const durShiftWd: any = on('dur') ? m.pairs.reduce((t: any = undefined, [x, y]: any = undefined) => t + ((B.byId.get(y).dur || 0) - (A.byId.get(x).dur || 0)), 0) : 0;
  return {
    mip: MIP_DIFF, base: la, compare: lb, baseDd: ddA, compareDd: ddB, changes: shown, counts, chips, total: shown.length,
    redFlags: shown.filter((r: any) => r.flag === 'red').length, renumbers: m.ren, changedIds, matched: m.pairs.length, pctChanged, durShiftWd,
  };
}

// Change register rows for the .xlsx export (MIP label on every row).
export function registerRows(d: any = undefined) {
  return [['Method', 'Flag', 'Type', 'ID', 'Activity / item', 'Field', d.base, d.compare, 'Note'],
    ...d.changes.map((r: any) => [d.mip, r.flag === 'red' ? 'red flag' : r.flag || '', CAT_LABEL[r.cat], r.id, r.item, r.field, r.a, r.b, r.note])];
}

// T-30-10 · change list as Markdown (one section per non-empty group, with its count) and as CSV
// (a header line naming both revisions and their data dates, then the register rows).
const revName: any = (d: any = undefined) => [d.base + (d.baseDd ? ' (DD ' + d.baseDd + ')' : ''), d.compare + (d.compareDd ? ' (DD ' + d.compareDd + ')' : '')];
export function changeListMd(d: any = undefined) {
  const [a, b] = revName(d), out = [`# Change list: ${a} → ${b}`, '', `${d.mip} · ${d.total} change${d.total === 1 ? '' : 's'}`, ''];
  if (!d.total) return out.concat('No differences between these revisions.', '').join('\n');
  for (const [k, label] of CATS) {
    const rows: any = d.changes.filter((r: any) => r.cat === k);
    if (!rows.length) continue;
    out.push(`## ${label} (${rows.length})`, '', rowsMd([['Flag', 'ID', 'Activity / item', 'Field', d.base, d.compare, 'Note'], ...rows.map((r: any) => [r.flag === 'red' ? 'red flag' : r.flag || '', r.id, r.item, r.field, r.a, r.b, r.note])]));
  }
  return out.join('\n');
}
// US-FC01 · print / PDF of the full change register: every change grouped by type, the red flags first, labelled MIP 3.3.
// Returns an HTML page the screen opens and prints (print.js).
export function registerHtml(d: any = undefined, { demo = false, now = new Date() } = {}) {
  const [a, b] = revName(d), pc = d.pctChanged == null ? '—' : (d.pctChanged * 100).toFixed(1) + '%';
  const stats: any = d.pctChanged == null ? '' : `<p class="stats"><span><b>${pc}</b> of ${d.matched} matched activities changed</span><span><b>${d.durShiftWd > 0 ? '+' : ''}${d.durShiftWd ?? 0} wd</b> total duration shift</span><span><b>${d.redFlags || 0}</b> red flag${d.redFlags === 1 ? '' : 's'}</span></p>`;
  let body: any = `<h1>Change register · ${escHtml(a)} → ${escHtml(b)}</h1><p><span class="tag">AACE 29R-03 ${escHtml(d.mip)}</span>${escHtml(d.mip)} forensic diff · ${d.total} change${d.total === 1 ? '' : 's'}${demo ? ' · demo data' : ''}</p>${stats}`;
  if (!d.total) body += '<p>No differences between these revisions.</p>';
  for (const [k, label] of CATS) {
    const rows: any = d.changes.filter((r: any) => r.cat === k);
    if (!rows.length) continue;
    body += `<h2>${escHtml(label)} (${rows.length})</h2><table><thead><tr>${['Flag', 'ID', 'Activity / item', 'Field', d.base, d.compare, 'Note'].map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead><tbody>`
      + rows.map((r: any) => `<tr class="${r.flag === 'red' ? 'red' : r.flag === 'renumbered' ? 'ren' : ''}">${[r.flag === 'red' ? 'red flag' : r.flag || '', r.id, r.item, r.field, r.a, r.b, r.note].map(c => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  }
  return printPage('Change register ' + a + ' to ' + b, body, `Solvarium · ${d.mip} · ${a} → ${b} · printed ${now.toISOString().slice(0, 10)}`);
}
export const changeListCsv: any = (d: any = undefined) => { const [a, b] = revName(d); return rowsCsv([['Change list', a, b, d.total + ' changes'], ...registerRows(d)]); };
