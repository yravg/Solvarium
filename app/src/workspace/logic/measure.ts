// F67 Measurement round: distribute a form per manager, take their returns back, consolidate them into the Performance Input (F34) draft, and the
// sub-file split / merge with a conflict report. Pure over day-grid projects; the schedule is only changed by F34's Apply.
//
//   defaultManagers(project)                 one manager per top-level WBS phase (name, address, access, channel to be filled)
//   buildForm / formCsv / formJson           the form of one manager: its open activities with plan dates and empty entry cells
//   parseReturn(text, o)                     a returned form (CSV or JSON): entries + refusals (wrong round / project, view-only manager, activity outside the phase)
//   consolidate(project, round, returns)     one row per returned value: From, Act, Field, Returned, Now, Flag, Decision
//   inputFrom(rec, rows, periodEnd)          the F34 record with the accepted rows merged into its input
//   notices(project, round, manager, o)      start / finish notices for work planned in the next days
//   splitPhase / mergePreview / applyMerge   a WBS node as a sub-file and its three-way merge back (base snapshot, sub-file, master now)
import * as E from '../../engine/engine.js';
import { dayOf, isoOf } from './projectProps.js';
import { kindOf, isWork, emptyInput } from './perfInput.js';
import { safeUnzip } from '../../io/safeZip.ts';
import { toU8, listSheets, parseSharedStrings, parseSheet, serialToIso } from '../../io/xlsxGantt.js';

export const CHANNELS = [
  { id: 'files', label: 'Files', ok: true }, { id: 'json', label: 'JSON', ok: true }, { id: 'web', label: 'WEB', ok: true },
  { id: 'ftp', label: 'FTP', ok: false, reason: 'needs the Solvarium server with a file-transfer connector and a saved target (Targets tab); see /api/orgs/:org/transport/status' },
  { id: 'sftp', label: 'SFTP', ok: false, reason: 'needs the Solvarium server with a file-transfer connector and a saved target (Targets tab); see /api/orgs/:org/transport/status' },
  { id: 'cloud', label: 'Cloud folder', ok: false, reason: 'needs a cloud-folder connector on the server; none is configured' },
];
/** I-05 / E-06: CHANNELS with FTP / SFTP switched on by what the server reports (io/transportClient.js transportStatus: { state, ftp, sftp }). No status or a server that is not ok: the static list. */
export const channelsFor = (st?: any) => CHANNELS.map((c?: any) => (st && st.state === 'ok' && st[c.id] === true && (c.id === 'ftp' || c.id === 'sftp') ? { ...c, ok: true, reason: undefined } : c));
export const ACCESS = ['enter', 'view'];
export const FIELDS = ['pct', 'actStart', 'actFinish', 'durSpentH'];
export const phaseOf = (a?: any) => String(a.wbs || '').split(' / ')[0] || '';
const inPhase = (a?: any, phase?: any) => phase === '' || phaseOf(a) === phase;

export function defaultManagers(project?: any) {
  const phases = [...new Set(project.activities.filter(isWork).map(phaseOf))];
  return phases.map((phase?: any, i?: any) => ({ id: 'M' + (i + 1), name: '', phase, address: '', access: 'enter', channel: 'files', sentAt: null, returnedAt: null }));
}
export const openActivities = (project?: any, manager?: any) => project.activities.filter((a?: any) => isWork(a) && a.status !== 'Complete' && inPhase(a, manager.phase));
export const nextRoundId = (rounds?: any) => 'R-' + String((rounds || []).length + 1).padStart(2, '0');

// ---------------------------------------------------------------- the form
export function buildForm(project?: any, round?: any, manager?: any, { startDate, plan = {} }: any = {}) {
  const cpm = E.solveCPM(project), iso = (d?: any) => (d == null || !startDate ? '' : isoOf(d, startDate));
  const rows = openActivities(project, manager).map((a?: any) => ({ id: a.id, name: a.name, planStart: iso(cpm.ok ? cpm.S[a.id] : null), planFinish: iso(cpm.ok && cpm.F[a.id] != null ? cpm.F[a.id] - (cpm.F[a.id] > cpm.S[a.id] ? 1 : 0) : null), kind: kindOf(a, plan), pct: '', actStart: '', actFinish: '', durSpentH: '' }));
  return { v: 1, kind: 'schedmate-progress-form', round: { id: round.id, dataDate: round.dataDate, project: project.name }, manager: { id: manager.id, name: manager.name, phase: manager.phase }, rows };
}
const cell = (v?: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const FORM_HEAD = ['Activity ID', 'Activity', 'Plan start', 'Plan finish', 'Done %', 'Actual start', 'Actual finish', 'Dur. h spent'];
export function formCsv(form?: any) {
  return ['# round: ' + form.round.id, '# project: ' + form.round.project, '# manager: ' + form.manager.id, '# data date: ' + form.round.dataDate, FORM_HEAD.join(','),
    ...form.rows.map((r?: any) => [r.id, r.name, r.planStart, r.planFinish, r.pct, r.actStart, r.actFinish, r.durSpentH].map(cell).join(','))].join('\n') + '\n';
}
export const formJson = (form?: any) => JSON.stringify(form, null, 1);
export function formSheets(form?: any) { return [{ name: 'Form', rows: [['Round', form.round.id, 'Data date', form.round.dataDate, 'Manager', form.manager.id, 'Project', form.round.project], FORM_HEAD, ...form.rows.map((r?: any) => [r.id, r.name, r.planStart, r.planFinish, r.pct, r.actStart, r.actFinish, r.durSpentH])] }]; }

// ---------------------------------------------------------------- the return
// A returned workbook (the form sheet written by formSheets, filled in Excel) -> the same text parseReturn reads as CSV. Dates typed in Excel come back as serials.
export function readFormXlsx(input?: any) {
  const pkg = safeUnzip(toU8(input)), sh = listSheets(pkg)[0]; if (!sh || !pkg[sh.path]) throw new Error('The workbook has no sheet');
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] ? new TextDecoder().decode(pkg['xl/sharedStrings.xml']) : '');
  const { rows } = parseSheet(new TextDecoder().decode(pkg[sh.path]), sst);
  const grid = [...rows.keys()].sort((a?: any, b?: any) => a - b).map((r?: any) => { const cells = rows.get(r), out: any[] = []; for (const [c, v] of cells) out[c - 1] = v.v; return out; });
  const meta = grid[0] || [], tag = (k?: any) => { const i = meta.findIndex((x?: any) => String(x).toLowerCase() === k); return i >= 0 ? String(meta[i + 1] ?? '') : ''; };
  const head = (grid[1] || []).map((h?: any) => String(h ?? '')), dateCols = head.map((h?: any, i?: any) => (/actual (start|finish)/i.test(h) ? i : -1)).filter((i?: any) => i >= 0);
  const line = (r?: any) => head.map((_?: any, i?: any) => { let v = r[i]; if (v == null) v = ''; if (dateCols.includes(i) && typeof v === 'number' && v > 20000) v = serialToIso(v); return cell(v); }).join(',');
  return ['# round: ' + tag('round'), '# manager: ' + tag('manager'), tag('project') ? '# project: ' + tag('project') : '', head.map(cell).join(','), ...grid.slice(2).filter((r?: any) => r.some((v?: any) => v != null && v !== '')).map(line)].filter((l?: any) => l !== '').join('\n') + '\n';
}
const splitCsv = (l?: any) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c?: any) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
const isoOk = (s?: any) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const numOk = (s?: any) => s !== '' && Number.isFinite(+s);
// -> { entries: [{ id, pct, actStart, actFinish, durSpentH }], errors: [{ code, id?, text }], format }; a refusal in errors with code 'file' stages nothing
export function parseReturn(text: any, { project, round, manager }: any) {
  const raw = String(text == null ? '' : text), errors: any[] = [], entries: any[] = [];
  const refuse = (code?: any, msg?: any) => ({ entries: [], errors: [{ code, text: msg }], format: null });
  if (!raw.trim() || /\u0000/.test(raw) || raw.startsWith('PK')) return refuse('file', 'The file is not a readable form (CSV or JSON)');
  if (manager.access === 'view') return refuse('access', (manager.name || manager.id) + ' has view-only access: a return cannot be taken');
  let rows: any[] = [], format = 'csv';
  if (raw.trim().startsWith('{')) {
    format = 'json';
    let j: any; try { j = JSON.parse(raw); } catch { return refuse('file', 'The JSON is not readable'); }
    if (!j || j.kind !== 'schedmate-progress-form') return refuse('file', 'The JSON is not a progress form');
    if (j.round && j.round.id !== round.id) return refuse('round', 'This form is for round ' + j.round.id + ', not ' + round.id);
    if (j.round && j.round.project && project.name && j.round.project !== project.name) return refuse('project', 'This form is for project ' + j.round.project);
    if (j.manager && j.manager.id !== manager.id) return refuse('manager', 'This form belongs to manager ' + j.manager.id + ', not ' + manager.id);
    rows = (j.rows || []).map((r?: any) => ({ id: String(r.id), pct: r.pct, actStart: r.actStart, actFinish: r.actFinish, durSpentH: r.durSpentH }));
  } else {
    const lines = raw.split(/\r?\n/).filter((l?: any) => l.trim());
    const tag = (k?: any) => { const l = lines.find((x?: any) => new RegExp('^#\\s*' + k + ':', 'i').test(x)); return l ? l.replace(/^#[^:]*:/, '').trim() : ''; };
    if (tag('round') && tag('round') !== round.id) return refuse('round', 'This form is for round ' + tag('round') + ', not ' + round.id);
    if (tag('project') && project.name && tag('project') !== project.name) return refuse('project', 'This form is for project ' + tag('project'));
    if (tag('manager') && tag('manager') !== manager.id) return refuse('manager', 'This form belongs to manager ' + tag('manager') + ', not ' + manager.id);
    const body = lines.filter((l?: any) => !l.startsWith('#')), head = splitCsv(body.shift() || '').map((h?: any) => h.toLowerCase());
    const ix = (re?: any) => head.findIndex((h?: any) => re.test(h));
    const c = { id: ix(/^activity id$/), pct: ix(/done/), s: ix(/actual start/), f: ix(/actual finish/), d: ix(/dur/) };
    if (c.id < 0 || (c.pct < 0 && c.s < 0 && c.f < 0 && c.d < 0)) return refuse('columns', 'The form needs an "Activity ID" column and at least one entry column');
    rows = body.map((l?: any) => { const x = splitCsv(l); return { id: x[c.id], pct: c.pct >= 0 ? x[c.pct] : '', actStart: c.s >= 0 ? x[c.s] : '', actFinish: c.f >= 0 ? x[c.f] : '', durSpentH: c.d >= 0 ? x[c.d] : '' }; });
  }
  const mine = new Map(openActivities(project, manager).map((a?: any) => [a.id, a])), all = new Map(project.activities.map((a?: any) => [a.id, a]));
  for (const r of rows) {
    const e = { id: r.id }, has = (v?: any) => v !== '' && v != null;
    if (!all.has(r.id)) { errors.push({ code: 'unknown', id: r.id, text: r.id + ' is not an activity of this project' }); continue; }
    if (!mine.has(r.id)) { errors.push({ code: 'phase', id: r.id, text: r.id + ' is not an open activity of ' + (manager.phase || 'this manager') }); continue; }
    if (has(r.pct)) { if (!numOk(r.pct) || +r.pct < 0 || +r.pct > 100) { errors.push({ code: 'value', id: r.id, text: r.id + ': Done % must be 0 to 100' }); continue; } (e as any).pct = +r.pct; }
    if (has(r.actStart)) { if (!isoOk(r.actStart)) { errors.push({ code: 'value', id: r.id, text: r.id + ': Actual start must be yyyy-mm-dd' }); continue; } (e as any).actStart = r.actStart; }
    if (has(r.actFinish)) { if (!isoOk(r.actFinish)) { errors.push({ code: 'value', id: r.id, text: r.id + ': Actual finish must be yyyy-mm-dd' }); continue; } (e as any).actFinish = r.actFinish; }
    if (has(r.durSpentH)) { if (!numOk(r.durSpentH) || +r.durSpentH < 0) { errors.push({ code: 'value', id: r.id, text: r.id + ': Dur. h spent must be a number' }); continue; } (e as any).durSpentH = +r.durSpentH; }
    if (FIELDS.some((k?: any) => k in e)) entries.push(e);
  }
  return { entries, errors, format };
}

// ---------------------------------------------------------------- consolidation
// returns: [{ managerId, name, entries }]; rows: one per returned value, newest decision default Accept (Ignored for an input the rules ignore)
export const FIELD_LABEL = { pct: 'Done %', actStart: 'Actual start', actFinish: 'Actual finish', durSpentH: 'Dur. h spent' };
export function consolidate(project?: any, round?: any, returns?: any, { startDate, plan = {} }: any = {}) {
  const cpm = E.solveCPM(project), byId = new Map(project.activities.map((a?: any) => [a.id, a])), out: any[] = [];
  const planStart = (id?: any) => (cpm.ok && cpm.S[id] != null && startDate ? isoOf(cpm.S[id], startDate) : null);
  for (const r of returns) for (const e of r.entries) {
    const a = byId.get(e.id); if (!a) continue;
    for (const f of FIELDS) {
      if (!(f in e)) continue;
      let flag = '', decision = 'accept';
      if (f === 'durSpentH' && kindOf(a, plan) === 'duration') { flag = 'ignored: Duration activity'; decision = 'ignored'; }
      if (f === 'actStart') { const ps = planStart(e.id); if (ps && startDate) { const d = (dayOf as any)(e.actStart, startDate) - (dayOf as any)(ps, startDate); if (d < 0) flag = Math.abs(d) + ' d before plan'; } }
      const now = f === 'pct' ? ((a as any).p6 && (a as any).p6.phys != null ? (a as any).p6.phys + ' %' : '') : f === 'actStart' && (a as any).actStart != null && startDate ? isoOf((a as any).actStart, startDate) : f === 'actFinish' && (a as any).actFinish != null && startDate ? isoOf((a as any).actFinish - 1, startDate) : '';
      out.push({ key: r.managerId + ':' + e.id + ':' + f, from: r.name || r.managerId, managerId: r.managerId, id: e.id, name: (a as any).name, field: f, label: (FIELD_LABEL as Record<string, any>)[f], returned: e[f], now, flag, decision });
    }
  }
  return out;
}
// the accepted rows merged into the Performance Input record (F34): returns the new record; period end = the round's data date
export function inputFrom(rec?: any, rows?: any, periodEnd?: any) {
  const input = { ...emptyInput(periodEnd), ...rec.input, periodEnd: periodEnd || rec.input.periodEnd, rows: { ...rec.input.rows }, ids: [...(rec.input.ids || [])] };
  for (const r of rows) {
    if (r.decision !== 'accept') continue;
    input.rows[r.id] = { ...(input.rows[r.id] || {}), [r.field]: r.returned };
    if (!input.ids.includes(r.id)) input.ids.push(r.id);
  }
  return { ...rec, input };
}
export const accepted = (rows?: any) => rows.filter((r?: any) => r.decision === 'accept');

// ---------------------------------------------------------------- notices
export function notices(project?: any, round?: any, manager?: any, { startDate, days = 1, plan = {} }: any = {}) {
  const cpm = E.solveCPM(project); if (!cpm.ok || !startDate) return [];
  const dd = dayOf(round.dataDate, startDate), out: any[] = [];
  for (const a of openActivities(project, manager)) {
    const s = cpm.S[a.id], f = (cpm.F[a.id] > s ? cpm.F[a.id] - 1 : cpm.F[a.id]);
    if (a.status !== 'Active' && s >= (dd as any) && s <= dd + days) out.push({ id: a.id, name: a.name, kind: 'start', date: isoOf(s, startDate) });
    if (f >= (dd as any) && f <= dd + days) out.push({ id: a.id, name: a.name, kind: 'finish', date: isoOf(f, startDate) });
  }
  return out;
}
export function noticeText(manager?: any, round?: any, items?: any) {
  const lines = items.map((n?: any) => n.id + ' ' + n.name + ': planned ' + n.kind + ' ' + n.date + '. Please enter the actual ' + n.kind + ' in round ' + round.id + '.');
  return { to: manager.address, subject: 'Progress round ' + round.id + ': ' + items.length + ' notice' + (items.length === 1 ? '' : 's'), body: lines.join('\n') };
}

// ---------------------------------------------------------------- reminders for a return that has not come back
/** managers that enter progress, were sent the form and have no return yet; with view access nobody is expected to return anything */
export const outstanding = (round?: any, managers?: any) => managers.filter((m?: any) => m.access === 'enter' && m.sentAt && !(round.returns && round.returns[m.id]));
/** the reminder to copy: { to, subject, body } - the open activities of the manager's phase, the data date of the round and what to send back */
export function reminderText(project?: any, round?: any, manager?: any) {
  const open = openActivities(project, manager), who = manager.name || manager.id;
  const body = ['Dear ' + who + ',', '', 'The progress return for round ' + round.id + ' (data date ' + round.dataDate + ') has not reached us yet' + (manager.phase ? ' for ' + manager.phase : '') + '.',
    open.length ? 'It covers ' + open.length + ' open ' + (open.length === 1 ? 'activity' : 'activities') + ': ' + open.slice(0, 8).map((a?: any) => a.id).join(', ') + (open.length > 8 ? ', ...' : '') + '.' : 'There are no open activities in your phase; please confirm that nothing changed.',
    'Please fill in the form (Done %, actual start, actual finish) and send it back through the channel it came by.', '', 'Thank you.'].join('\n');
  return { to: manager.address || '', subject: 'Reminder: progress round ' + round.id + ' return outstanding', body };
}

// ---------------------------------------------------------------- sub-file split and merge
const FIELDS_M = ['name', 'dur', 'cal', 'wbs'];
const linkKey = (p?: any) => p.id + '|' + (p.type || 'FS') + '|' + (p.lag || 0);
const snap = (a?: any) => ({ id: a.id, name: a.name, dur: a.dur, cal: a.cal || null, wbs: a.wbs || '', req: { ...(a.req || {}) }, preds: (a.preds || []).map((p?: any) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })) });
const same = (x?: any, y?: any) => JSON.stringify(x) === JSON.stringify(y);
export function fingerprint(project?: any) {
  const text = JSON.stringify(project.activities.map(snap)); let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'U1-' + h.toString(16).padStart(8, '0');
}
// a WBS node (path prefix, e.g. 'Groundworks') as a sub-file: its activities and the links they carry, with the base snapshot the merge compares against
export function splitPhase(project?: any, node?: any, { baseVersion = null }: any = {}) {
  const inNode = (a?: any) => a.wbs === node || String(a.wbs || '').startsWith(node + ' / ');
  const acts = project.activities.filter(inNode), ids = new Set(acts.map((a?: any) => a.id));
  const links = acts.reduce((n?: any, a?: any) => n + (a.preds || []).filter((p?: any) => ids.has(p.id)).length, 0);
  return { v: 1, kind: 'schedmate-subfile', node, baseId: fingerprint(project), baseVersion, carries: { activities: acts.length, links }, base: acts.map(snap), project: { activities: acts.map((a?: any) => ({ ...a, preds: (a.preds || []).map((p?: any) => ({ ...p })), req: { ...(a.req || {}) } })) } };
}
// three-way: base (split time), sub (returned), master (now). Rows: kind 'changed' | 'added' | 'removed' | 'conflict' | 'link+' | 'link-'; a conflict keeps the master value
export function mergePreview(master?: any, sub?: any) {
  const baseBy = new Map(sub.base.map((a?: any) => [a.id, a])), subBy = new Map(sub.project.activities.map((a?: any) => [a.id, snap(a)])), masBy = new Map(master.activities.map((a?: any) => [a.id, snap(a)]));
  const rows: any[] = [];
  const add = (r?: any) => rows.push({ result: '', ...r });
  for (const [id, s] of subBy) {
    const b = baseBy.get(id), m = masBy.get(id);
    if (!b) { if (!m) add({ kind: 'added', id, item: (s as any).name, sub: (s as any).dur + ' wd', result: 'added to ' + sub.node, act: s }); continue; }
    if (!m) { add({ kind: 'conflict', id, item: (s as any).name, base: 'present', sub: 'changed', master: 'removed', result: 'removed in master: master kept' }); continue; }
    for (const f of [...FIELDS_M, 'req']) {
      const bv = f === 'req' ? JSON.stringify((b as any).req) : (b as Record<string, any>)[f], sv = f === 'req' ? JSON.stringify((s as any).req) : (s as any)[f], mv = f === 'req' ? JSON.stringify((m as any).req) : (m as Record<string, any>)[f];
      if (sv === bv) continue;
      const label = f === 'dur' ? 'duration' : f === 'req' ? 'resources' : f;
      if (mv !== bv && mv !== sv) add({ kind: 'conflict', id, field: f, item: (s as any).name + ': ' + label, base: bv, sub: sv, master: mv, result: 'changed in both: master kept' });
      else if (mv === sv) continue;
      else add({ kind: 'changed', id, field: f, item: (s as any).name + ': ' + label, base: bv, sub: sv, master: mv, result: 'sub-file ' + label + ' ' + sv });
    }
    const bl = new Map((b as any).preds.map((p?: any) => [linkKey(p), p])), sl = new Map((s as any).preds.map((p?: any) => [linkKey(p), p])), ml = new Map((m as any).preds.map((p?: any) => [linkKey(p), p]));
    for (const [k, p] of sl) if (!bl.has(k) && !ml.has(k)) add({ kind: 'link+', id, item: (p as any).id + ' → ' + id, result: 'link added' });
    for (const [k, p] of bl) if (!sl.has(k) && ml.has(k)) add({ kind: 'link-', id, item: (p as any).id + ' → ' + id, result: 'link removed' });
  }
  for (const [id, b] of baseBy) if (!subBy.has(id) && masBy.has(id)) { const m = masBy.get(id); add(same(m, b) ? { kind: 'removed', id, item: (b as any).name, result: 'removed from master' } : { kind: 'conflict', id, item: (b as any).name, base: 'present', sub: 'removed', master: 'changed', result: 'changed in master: master kept' }); }
  const count = (k?: any) => rows.filter((r?: any) => r.kind === k).length;
  return { rows, changed: count('changed'), added: count('added'), removed: count('removed'), linksAdded: count('link+'), linksRemoved: count('link-'), conflicts: count('conflict'), stale: sub.baseId !== fingerprint(master) };
}
// accept as a whole: every non-conflict row is applied to the master; conflicts keep the master value
export function applyMerge(master?: any, sub?: any, preview?: any) {
  const rows = preview.rows.filter((r?: any) => r.kind !== 'conflict');
  let acts = master.activities.map((a?: any) => ({ ...a, preds: (a.preds || []).map((p?: any) => ({ ...p })), req: { ...(a.req || {}) } }));
  const by = () => new Map(acts.map((a?: any) => [a.id, a])), subBy = new Map(sub.project.activities.map((a?: any) => [a.id, a]));
  for (const r of rows) {
    const a = by().get(r.id), s = subBy.get(r.id);
    if (r.kind === 'changed' && a && s) { if (r.field === 'req') (a as any).req = { ...((s as any).req || {}) }; else (a as Record<string, any>)[r.field] = (s as Record<string, any>)[r.field]; }
    else if (r.kind === 'added' && s) acts.push({ ...s, preds: ((s as any).preds || []).filter((p?: any) => by().has(p.id) || subBy.has(p.id)).map((p?: any) => ({ ...p })), req: { ...((s as any).req || {}) } });
    else if (r.kind === 'removed') { acts = acts.filter((x?: any) => x.id !== r.id).map((x?: any) => ({ ...x, preds: (x.preds || []).filter((p?: any) => p.id !== r.id) })); }
    else if (r.kind === 'link+' && a && s) { const p = ((s as any).preds || []).find((q?: any) => q.id === r.item.split(' ')[0]); if (p && !((a as any).preds || []).some((q?: any) => linkKey(q) === linkKey(p))) (a as any).preds = [...((a as any).preds || []), { ...p }]; }
    else if (r.kind === 'link-' && a) (a as any).preds = ((a as any).preds || []).filter((p?: any) => p.id !== r.item.split(' ')[0]);
  }
  return { ...master, activities: acts };
}

// ---------------------------------------------------------------- phase as a sub-project, and its way back (script commands PROJDISTRIBUTEPHASE / PROJCONSOLIDATEPHASE, F75 group work)
/** the sub-project of a WBS node: its activities with the links inside the node (links to work outside stay with the master; the base snapshot keeps them), the F67sub record that travels with it.
 *  o = { RES, CALEN } keep only the resources / calendars the phase uses; dropExt lists ext keys not copied (the F75 programme must not be copied into its own sub-projects). -> { sub, sp } or null for an empty node. */
export function subprojectOf(P: any, node: any, { master, masterVer, nodeCode, baseVersion = null, o = {}, dropExt = [] }: any) {
  const sp = splitPhase(P, node, { baseVersion }); if (!sp.carries.activities) return null;
  const ids = new Set(sp.project.activities.map((x?: any) => x.id));
  const acts = sp.project.activities.map((x?: any) => ({ ...x, preds: x.preds.filter((p?: any) => ids.has(p.id)) }));
  const used = new Set(acts.flatMap((x?: any) => Object.keys(x.req || {}))), cals = new Set([P.defaultCal, ...acts.map((x?: any) => x.cal).filter(Boolean)]);
  const ext = { ...(P.ext || {}) }; for (const k of dropExt) delete ext[k];
  const sub = { ...P, activities: acts, spiderSource: undefined, spiderFp: undefined, spiderFpR: undefined,
    resources: o.RES ? (P.resources || []).filter((r?: any) => used.has(r.id)) : P.resources,
    calendars: o.CALEN ? Object.fromEntries((Object.entries(P.calendars) as [string, any][]).filter(([k]: any) => cals.has(k) || (P.resources || []).some((r?: any) => r.cal === k && used.has(r.id)))) : P.calendars,
    ext: { ...ext, F67sub: { master, masterVer, node, nodeCode, baseId: sp.baseId, base: sp.base, baseObjects: objectSnap(P) } } };
  return { sub, sp };
}
/** the sub-file a returned sub-project makes: its activities, the links to work outside the phase coming back from the base snapshot; null when the project is not a sub-project */
export function subFileOf(sub?: any) {
  const f = sub.ext && sub.ext.F67sub; if (!f) return null;
  const baseIds = new Set(f.base.map((x?: any) => x.id)), baseBy = new Map(f.base.map((x?: any) => [x.id, x]));
  const acts = sub.activities.map((x?: any) => { const b = baseBy.get(x.id); return b ? { ...x, preds: [...(x.preds || []), ...(b as any).preds.filter((p?: any) => !baseIds.has(p.id))] } : x; });
  return { kind: 'schedmate-subfile', node: f.node, baseId: f.baseId, base: f.base, baseObjects: f.baseObjects || null, objects: objectSnap(sub), project: { activities: acts } };
}
// ---------------------------------------------------------------- Merging objects: resources, materials and cost centres (help 9, 10, 151)
// Each kind is a list matched by its code. Three-way against the snapshot taken when the phase was sent (a sub-project sent before that has none: a difference then counts as a conflict).
const OBJ = {
  resources: { get: (p?: any) => p.resources || [], set: (p?: any, l?: any) => ({ ...p, resources: l }), key: (x?: any) => x.id },
  materials: { get: (p?: any) => (((p.ext || {}).F59) || {}).materials || [], set: (p?: any, l?: any) => ({ ...p, ext: { ...p.ext, F59: { ...((p.ext || {}).F59), materials: l } } }), key: (x?: any) => x.code },
  centres: { get: (p?: any) => (((p.ext || {}).F58) || {}).centres || [], set: (p?: any, l?: any) => ({ ...p, ext: { ...p.ext, F58: { ...((p.ext || {}).F58), centres: l } } }), key: (x?: any) => x.code },
};
export const OBJECT_KINDS = Object.keys(OBJ);
export const objectSnap = (P?: any) => Object.fromEntries(OBJECT_KINDS.map((k?: any) => [k, JSON.parse(JSON.stringify((OBJ as Record<string, any>)[k].get(P)))]));
const J = JSON.stringify;
/** the objects of the kinds chosen that the sub-project added or changed. -> { project, rows: [{ kind: 'added' | 'changed' | 'conflict', type, key }], created }
 *  MERGE: added are added, changed (master still as sent) replace the master object, both changed keeps the master. EXIST: added only. NEW: added, and changed ones come in as <code>_2.
 *  Objects the sub-project removed are not removed from the master (assignments may use them). */
export function mergeObjects(master?: any, sf?: any, mode?: any, kinds = OBJECT_KINDS) {
  const rows: any[] = [], created: any[] = []; let p = master;
  for (const k of kinds) {
    const o = (OBJ as Record<string, any>)[k]; if (!o || !sf.objects) continue;
    const base = sf.baseObjects ? new Map(sf.baseObjects[k].map((x?: any) => [o.key(x), x])) : null;
    let list = [...o.get(p)]; const by = new Map(list.map((x?: any, i?: any) => [o.key(x), i])), used = new Set(list.map((x?: any) => x.id));
    const fresh = (x?: any, key?: any) => { let id = x.id; if (k !== 'resources' && used.has(id)) { let n = list.length + 1; while (used.has('X' + n)) n++; id = 'X' + n; } used.add(id); return { ...x, id, ...(k === 'resources' ? {} : { code: key }) }; };
    for (const x of sf.objects[k]) {
      const key = o.key(x), at = by.get(key), b = base ? base.get(key) : undefined;
      if (at == null) { if (b) { rows.push({ kind: 'conflict', type: k, key }); continue; } list.push(fresh(x, key)); by.set(key, list.length - 1); rows.push({ kind: 'added', type: k, key }); continue; }
      if (J(x) === J(list[at]) || (b && J(x) === J(b))) continue;
      if (!b || J(list[at]) !== J(b)) { rows.push({ kind: 'conflict', type: k, key }); continue; }
      if (mode === 'EXIST') continue;
      if (mode === 'NEW') { let n = 2; while (by.has(key + '_' + n)) n++; const nk = key + '_' + n; list.push(fresh({ ...x, ...(k === 'resources' ? { id: nk } : { code: nk }) }, nk)); by.set(nk, list.length - 1); created.push(k + ':' + nk); }
      else list[at] = { ...x, id: list[at].id };
      rows.push({ kind: 'changed', type: k, key });
    }
    p = o.set(p, list);
  }
  return { project: p, rows, created };
}
export const MERGE_MODES = ['MERGE', 'EXIST', 'NEW'];
/** the Merging objects choice: MERGE merges changes of existing objects, EXIST leaves existing objects and adds new ones only, NEW creates changed objects as new ones (id_2, ...).
 *  -> { merged, pv (the full preview), mp (the rows applied), created } */
export function mergeByMode(master?: any, sf?: any, mode?: any) {
  const pv = mergePreview(master, sf), created: any[] = [];
  let mp = pv, merged: any;
  if (mode === 'EXIST') mp = { ...pv, rows: pv.rows.filter((r?: any) => r.kind === 'added') };
  if (mode === 'NEW') {
    const ids = [...new Set(pv.rows.filter((r?: any) => r.kind === 'changed' || r.kind === 'conflict').map((r?: any) => r.id))], taken = new Set(master.activities.map((x?: any) => x.id)), add: any[] = [];
    for (const id of ids) { let k = 2; while (taken.has(id + '_' + k)) k++; const nid = id + '_' + k; taken.add(nid); created.push(nid); add.push({ ...sf.project.activities.find((x?: any) => x.id === id), id: nid }); }
    mp = { ...pv, rows: pv.rows.filter((r?: any) => r.kind === 'added') };
    merged = applyMerge(master, sf, mp); merged = { ...merged, activities: [...merged.activities, ...add] };
  } else merged = applyMerge(master, sf, mp);
  return { merged, pv, mp, created };
}
