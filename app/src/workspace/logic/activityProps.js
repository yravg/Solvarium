// F01 Activity properties: the pure model behind the 14-page dialog (no React). Everything the dialog shows or changes goes
// through here, so node tests cover it:
//
//   checkCode(code, project, selfId)        -> { ok, reason, key }   SP-05-50 / SP-21-03 / SP-05-01: identity by code, dotted codes
//   activityState(a, project)               -> { key, factStart, factFin }   SP-05-48: Not started / In progress / Interrupted / Completed / Cancelled
//   propsOf(project, id, ctx)               -> the editable values of one activity (form shape: strings and booleans)
//   applyProps(project, id, form, ctx)      -> { project, errors, changed, notCarried }   writes only what differs from propsOf
//   renameActivity(project, oldId, newId)   -> project with the id and every link / user-field value that names it renamed
//   pagesFor(project, id, ext)              -> the 14 pages, the data-dependent ones hidden when the project has no such data
//
// ctx = { E, day0 (ms of day 0), spider (true when the project carries a Spider source) }. Day indices: day 0 = project start,
// actual finish and NLT finish are stored exclusive on the day grid (the engine's convention) and shown inclusive (the last working day).
import { cloneProject, withHorizon, isoOfDay, dayOfIso, workDaysBetween } from './projectEdit.js';
import { freeFloats } from '../../analysis/gantt/layers.js';
import { moveKept } from '../../agent/agent.js';

export const CODE_CHARS = 'letters, digits, # $ % & @ _ - ~ and dots';
const CODE_RE = /^[A-Za-z0-9#$%&@_\-~.]+$/;

/** SP-05-50: a code is letters, digits, # $ % & @ _ - ~ and dots (4.3.1 is fine); no space, no empty dotted segment, unique in the project. */
export function checkCode(code, project, selfId) {
  const c = String(code == null ? '' : code);
  if (!c.trim()) return { ok: false, key: 'empty', reason: 'A code is required' };
  if (/\s/.test(c)) return { ok: false, key: 'space', reason: 'Space is not allowed in a code' };
  if (!CODE_RE.test(c)) { const bad = [...c].find(ch => !CODE_RE.test(ch)); return { ok: false, key: 'char', reason: 'Character "' + bad + '" is not allowed in a code (' + CODE_CHARS + ')' }; }
  if (/^\.|\.$|\.\./.test(c)) return { ok: false, key: 'dots', reason: 'A dotted code needs text between the dots (4.3.1)' };
  const other = project.activities.find(a => String(a.id) === c && a.id !== selfId);
  if (other) return { ok: false, key: 'dup', reason: 'Code ' + c + ' is already used by "' + other.name + '"', by: other.id };
  return { ok: true, key: 'ok', reason: '' };
}

/** SP-05-48: the state is derived, never edited. Cancelled = a switch branch not taken (a.cancelled); Interrupted = in progress and suspended
 *  (a.suspendDay set, not resumed by the data date); Completed = actual finish; In progress = actual start; else Not started. */
export function activityState(a, project) {
  const dd = (project && project.dataDate) | 0;
  const factStart = a.actStart != null ? a.actStart : null, factFin = a.status === 'Complete' ? (a.actFinish != null ? a.actFinish : null) : null;
  let key = 'notStarted';
  if (a.cancelled) key = 'cancelled';
  else if (a.status === 'Complete') key = 'completed';
  else if (a.status === 'Active' || factStart != null) key = (a.suspendDay != null && a.suspendDay <= dd && !(a.resumeDay != null && a.resumeDay <= dd)) ? 'interrupted' : 'inProgress';
  return { key, factStart, factFin };
}
export const STATE_KEYS = ['notStarted', 'inProgress', 'interrupted', 'completed', 'cancelled'];

const cstrs = (a) => [a.cstr, a.cstr2].filter(c => c && c.type);
const cstrDay = (a, type) => { const c = cstrs(a).find(x => x.type === type); return c ? c.day : null; };
export const dphOf = (a) => (a.dph === 'Productivity' && a.kind !== 'LOE' ? 'Productivity' : a.kind === 'LOE' ? 'Hammock' : (a.dur || 0) === 0 ? 'Milestone' : 'Duration');
const s = (v) => (v == null ? '' : String(v));

/** The form of one activity (every value a string or boolean, so a field compares as typed). */
export function propsOf(project, id, ctx = {}) {
  const a = project.activities.find(x => x.id === id);
  if (!a) return null;
  const d0 = ctx.day0 || 0, iso = (d) => (d == null ? '' : isoOfDay(d, d0));
  const fnlt = cstrDay(a, 'FNLT'), st = activityState(a, project);
  return {
    id: a.id, name: s(a.name), code: s(a.id), shortName: s(a.shortName), typeCode: s((a.codes || [])[1] || (a.codes || [])[0] || ''),
    snet: iso(cstrDay(a, 'SNET')), fnlt: fnlt == null ? '' : iso(fnlt - 1),
    factStart: iso(st.factStart), factFin: st.factFin == null ? '' : iso(st.factFin - 1),
    volume: s(a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : ''), volUnit: s(a.volUnit != null ? a.volUnit : a.spider && a.spider.unit ? a.spider.unit : ''),
    priority: s(a.priority != null ? a.priority : ''), dph: dphOf(a), dur: s(a.dur), remain: s(a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.status === 'Complete' ? 0 : a.dur),
    cal: s(a.cal || project.defaultCal), alap: cstrs(a).some(c => c.type === 'ALAP'), scalable: !!a.scalable, keyVolume: !!a.keyVolume,
    color: s(a.color), font: s(a.font), fontDefault: !a.font, notes: s(a.notes), wbs: s(a.wbs),
    req: Object.fromEntries((project.resources || []).map(r => [r.id, s((a.req || {})[r.id] || '')])),
    crashCut: a.crash ? s(a.crash.maxCut) : '', crashCost: a.crash ? s(a.crash.costPerDay) : '',
    preds: (a.preds || []).map(l => ({ id: l.id, type: l.type || 'FS', lag: s(l.lag || 0) })),
  };
}

/** Old id -> new id everywhere it is named: the activity, every link, user-field values (ext.F49), the kept import data (ext.F16) and group-property memory. */
export function renameActivity(project, oldId, newId) {
  const p = cloneProject(project);
  for (const a of p.activities) { if (a.id === oldId) a.id = newId; for (const l of a.preds) if (l.id === oldId) l.id = newId; }
  const uf = p.ext && p.ext.F49;
  if (uf && uf.values && uf.values[oldId]) { const values = { ...uf.values, [newId]: uf.values[oldId] }; delete values[oldId]; p.ext = { ...p.ext, F49: { ...uf, values } }; }
  return moveKept(p, oldId, newId);
}

const num = (v) => { const t = String(v == null ? '' : v).trim().replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN; };

/**
 * Write the form back: only the fields that differ from propsOf(project, id) change, everything else the activity carries rides along.
 * Returns { project, errors: [{ field, msg }], changed: [field...], notCarried: [field...] }. With errors the project is the input.
 * notCarried names edits the Spider source cannot hold (they stay on the day grid, the Spider view is flagged stale when the CPM depends on them).
 */
export function applyProps(project, id, form, ctx = {}) {
  const base = propsOf(project, id, ctx), errors = [], changed = [], notCarried = [];
  if (!base) return { project, errors: [{ field: 'id', msg: 'Activity ' + id + ' not found' }], changed, notCarried };
  const d0 = ctx.day0 || 0, err = (field, msg) => errors.push({ field, msg });
  const diff = (k) => form[k] !== undefined && String(form[k]) !== String(base[k]);
  let p = cloneProject(project), a = p.activities.find(x => x.id === id);
  const dd = project.dataDate | 0;

  if (diff('name')) { if (!String(form.name).trim()) err('name', 'A name is required'); else { a.name = String(form.name); changed.push('name'); } }
  if (diff('shortName')) { a.shortName = String(form.shortName).trim() || undefined; if (!a.shortName) delete a.shortName; changed.push('shortName'); }
  if (diff('typeCode')) {
    const code = String(form.typeCode).trim(), known = project.activities.find(x => (x.codes || [])[1] === code || (x.codes || [])[0] === code);
    a.codes = code ? (known && known.codes[1] === code ? [...known.codes] : [code.toLowerCase(), code]) : [];
    changed.push('typeCode'); if (ctx.spider) notCarried.push('typeCode');
  }
  if (diff('wbs')) { const w = String(form.wbs).split('/').map(x => x.trim()).filter(Boolean).join(' / '); if (w) a.wbs = w; else delete a.wbs; changed.push('wbs'); if (ctx.spider) notCarried.push('wbs'); }
  for (const k of ['volUnit', 'color', 'font', 'notes']) if (diff(k)) { const v = String(form[k]); if (v) a[k] = v; else delete a[k]; changed.push(k); }
  if (form.fontDefault === true && a.font) { delete a.font; if (!changed.includes('font')) changed.push('font'); }
  for (const k of ['scalable', 'keyVolume']) if (form[k] !== undefined && !!form[k] !== !!base[k]) { if (form[k]) a[k] = true; else delete a[k]; changed.push(k); }
  for (const k of ['volume', 'priority']) if (diff(k)) {
    const n = num(form[k]);
    if (n === null) { delete a[k]; changed.push(k); } else if (Number.isNaN(n) || n < 0) err(k, (k === 'volume' ? 'Volume' : 'Priority') + ' must be a number of 0 or more'); else { a[k] = n; changed.push(k); }
    if (ctx.spider && k === 'priority') notCarried.push('priority');
  }
  // type and duration (Duration / Milestone / Hammock = level of effort on the day grid)
  let dur = a.dur;
  if (diff('dur')) { const n = num(form.dur); if (n === null || Number.isNaN(n) || n < 0 || Math.round(n) !== n) err('dur', 'Duration must be a whole number of working days, 0 or more'); else { dur = n; changed.push('dur'); } }
  const dph = form.dph !== undefined ? form.dph : base.dph;
  if (dph !== base.dph) {
    changed.push('dph');
    delete a.dph; if (base.dph === 'Productivity') delete a.durH;
    if (dph === 'Milestone') { dur = 0; delete a.kind; }
    else if (dph === 'Hammock') { a.kind = 'LOE'; if (ctx.spider) notCarried.push('dph'); }
    else { delete a.kind; if (!(dur > 0)) dur = 5; if (dph === 'Productivity') { a.dph = 'Productivity'; if (!a.vol) a.vol = { plan: a.volume || 0, done: 0, unit: a.volUnit || '' }; if (ctx.spider) notCarried.push('dph'); } }
  } else if (dph === 'Milestone' && dur > 0) { err('dur', 'A milestone has no duration: change Type to Duration first'); }
  a.dur = dur;
  if (diff('cal')) { if (!(project.calendars || {})[form.cal] && form.cal !== 'wd5' && form.cal !== 'all7') err('cal', 'Unknown calendar ' + form.cal); else { a.cal = form.cal; changed.push('cal'); } }
  // date imposition (NET / NLT) and ASAP / ALAP: the engine holds two constraints per activity (P6); other types an import brought stay
  const dayOf = (k) => { const v = String(form[k] || '').trim(); if (!v) return null; const d = dayOfIso(v, d0); if (d == null) err(k, 'Date must be YYYY-MM-DD'); return d; };
  const cs = { snet: diff('snet') ? dayOf('snet') : cstrDay(a, 'SNET'), fnltIncl: diff('fnlt') ? dayOf('fnlt') : null };
  const fnlt = diff('fnlt') ? (cs.fnltIncl == null ? null : cs.fnltIncl + 1) : cstrDay(a, 'FNLT');
  const alap = form.alap !== undefined ? !!form.alap : base.alap;
  if (diff('snet')) changed.push('snet');
  if (diff('fnlt')) changed.push('fnlt');
  if (alap !== base.alap) { changed.push('alap'); if (ctx.spider) notCarried.push('alap'); }
  if (cs.snet != null && fnlt != null && cs.snet >= fnlt) err('fnlt', 'Finish [NLT] must be on or after Start [NET]');
  if (diff('snet') || diff('fnlt') || alap !== base.alap) {
    const keep = cstrs(a).filter(c => !['SNET', 'FNLT', 'ALAP'].includes(c.type));
    if (cs.snet != null) keep.push({ type: 'SNET', day: cs.snet });
    if (fnlt != null) keep.push({ type: 'FNLT', day: fnlt });
    if (alap) keep.push({ type: 'ALAP', day: 0 });
    if (keep.length > 2) err(alap ? 'alap' : 'snet', 'An activity holds at most two constraints (' + keep.map(c => c.type).join(', ') + ')');
    delete a.cstr; delete a.cstr2;
    if (keep[0]) a.cstr = keep[0];
    if (keep[1]) a.cstr2 = keep[1];
  }
  // actual dates (SP-05-20): FactStart makes it In progress, FactFin Completed; both on or before the data date
  if (diff('factStart') || diff('factFin') || diff('remain')) {
    const fs = dayOf('factStart'), ffIncl = dayOf('factFin'), cal = (project.calendars || {})[a.cal || project.defaultCal];
    if (ffIncl != null && fs == null) err('factStart', 'An actual finish needs an actual start');
    else if (fs != null && ffIncl != null && ffIncl < fs) err('factFin', 'FactFin must be on or after FactStart');
    else if (fs != null && fs > dd) err('factStart', 'FactStart ' + isoOfDay(fs, d0) + ' is after the data date ' + isoOfDay(dd, d0) + ': move the data date first');
    else if (ffIncl != null && ffIncl + 1 > dd) err('factFin', 'FactFin ' + isoOfDay(ffIncl, d0) + ' is not before the data date ' + isoOfDay(dd, d0));
    else {
      delete a.actStart; delete a.actFinish; delete a.remain; delete a.status;
      if (fs != null && ffIncl != null) { a.status = 'Complete'; a.actStart = fs; a.actFinish = ffIncl + 1; }
      else if (fs != null) {
        a.status = 'Active'; a.actStart = fs;
        const done = workDaysBetween(cal, fs, dd), r = diff('remain') ? num(form.remain) : null;
        if (r != null && (Number.isNaN(r) || r < 0)) err('remain', 'Remaining duration must be 0 or more');
        a.remain = r != null && !Number.isNaN(r) ? Math.round(r) : Math.max(0, a.dur - done);
      }
      changed.push('actuals'); if (ctx.spider) notCarried.push('actuals');
    }
  }
  // resources (demand) and crash
  if (form.req) for (const r of project.resources || []) {
    const v = form.req[r.id]; if (v === undefined || String(v) === String(base.req[r.id])) continue;
    const n = num(v);
    if (n === null || n === 0) delete a.req[r.id]; else if (Number.isNaN(n) || n < 0 || Math.round(n) !== n) err('req.' + r.id, r.id + ': units must be a whole number'); else a.req[r.id] = n;
    changed.push('req.' + r.id);
  }
  if (diff('crashCut') || diff('crashCost')) {
    const c = num(form.crashCut), k = num(form.crashCost);
    if (c === null && k === null) a.crash = null;
    else if (Number.isNaN(c) || Number.isNaN(k) || c == null || k == null || c < 0 || k < 0) err('crash', 'Crash needs a max cut (days) and a cost per day');
    else if (c > a.dur) err('crash', 'Max cut ' + c + ' is longer than the duration ' + a.dur);
    else a.crash = { ...(a.crash || {}), maxCut: Math.round(c), costPerDay: k };
    changed.push('crash');
  }
  // links (predecessors) from the Links page
  if (form.preds) {
    const before = JSON.stringify(base.preds), now = JSON.stringify(form.preds.map(l => ({ id: l.id, type: l.type || 'FS', lag: s(l.lag) })));
    if (before !== now) {
      const ids = new Set(project.activities.map(x => x.id)), out = [];
      for (const l of form.preds) {
        const lag = num(l.lag);
        if (!ids.has(l.id) || l.id === id) { err('preds', 'Unknown predecessor ' + l.id); continue; }
        if (!['FS', 'SS', 'FF', 'SF'].includes(l.type || 'FS')) { err('preds', 'Link type must be FS, SS, FF or SF'); continue; }
        if (lag === null || Number.isNaN(lag) || Math.round(lag) !== lag) { err('preds', 'Lag of ' + l.id + ' must be whole working days'); continue; }
        const old = (a.preds || []).find(x => x.id === l.id && (x.type || 'FS') === (l.type || 'FS'));
        out.push({ ...(old || {}), id: l.id, type: l.type || 'FS', lag });
      }
      a.preds = out; changed.push('preds');
    }
  }
  // the code last: it renames the activity everywhere
  if (diff('code')) {
    const chk = checkCode(form.code, project, id);
    if (!chk.ok) err('code', chk.reason);
    else if (ctx.spider) err('code', 'The Spider source keys activities by Code: rename it in Spider and import again');
    else { p = renameActivity(p, id, String(form.code)); changed.push('code'); }
  }
  if (errors.length) return { project, errors, changed, notCarried };
  if (!changed.length) return { project, errors, changed, notCarried };
  return { project: ctx.E ? withHorizon(ctx.E, p, project) : p, errors, changed, notCarried: [...new Set(notCarried)] };
}

/** The page tree (SP-17-16): 14 pages; Resources / Resource production / Cost components / Materials / Material sets / User fields show only
 *  when the project has that data (hidden pages are listed dimmed with `none`). */
export const PAGE_IDS = ['data', 'additional', 'links', 'resources', 'production', 'costs', 'materials', 'materialSets', 'userFields', 'switch', 'performance', 'references', 'calculated', 'notes'];
export function pagesFor(project, id, ext) {
  const a = project.activities.find(x => x.id === id) || {};
  const res = (project.resources || []).length > 0, cost = res && (project.resources || []).some(r => r.rate > 0) || !!a.crash;
  const has = { resources: res, production: res, costs: cost, materials: (project.materials || []).length > 0, materialSets: (project.materialSets || []).length > 0, userFields: !!(ext && ext.F49 && (ext.F49.fields || []).length) };
  return PAGE_IDS.map((pid, i) => ({ id: pid, n: i + 1, available: has[pid] !== undefined ? has[pid] : true, readOnly: pid === 'calculated' || pid === 'references' }));
}

/** Read-only numbers of the Calculated data page from the CPM the screens show (api.cpm(): Spider under the Spider profile). */
export function calculatedOf(project, cpm, id) {
  if (!cpm || !cpm.S || cpm.S[id] === undefined) return null;
  const a = project.activities.find(x => x.id === id) || {};
  const S = cpm.S[id], F = cpm.F[id], LS = cpm.LS ? cpm.LS[id] : null, LF = cpm.LF ? cpm.LF[id] : null;
  const ff = cpm.ES && cpm.EF ? freeFloats(project, cpm)[id] : null; // the Gantt's free float (layers.js, per link type, working days)
  return { S, F, LS, LF, TF: cpm.TF ? cpm.TF[id] : null, FF: ff == null ? null : ff, critical: !!(cpm.critical && (cpm.critical.has ? cpm.critical.has(id) : cpm.critical[id])), dur: a.dur };
}
