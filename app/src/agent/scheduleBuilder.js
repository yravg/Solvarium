// AI schedule builder (T-61-12..15): the planner describes the project, answers up to six scope
// questions (each skippable), picks a detail level, sees a summary, then Generate returns a schedule
// spec from the configured model (or sample data). The spec is turned into an engine project and
// checked with the engine before anything can be opened.
// Pure JS: no React, no fetch. The screen (views/ScheduleBuilder.jsx) and node tests share it.
import en from '../i18n/en.ts';
import id from '../i18n/id.ts';
import { fmt } from '../i18n/index.ts';
import { isoAddDays as addDays } from '../util/dates.ts'; // CODE-17
import { actFinishDay, actStartDay } from '../util/finishDay.js';
import { packById, detectIndustry } from './industry/index.ts';
import { requireAgentWasm, wasmAgentScheduleBuilder } from '../engine/agentWasmBridge.ts';

const TABLES = { en, id };
/** String in the builder's own language (the language the planner writes in), English per missing key. */
export const trIn = (lang, key, vals) => fmt((TABLES[lang] || en)[key] ?? en[key] ?? key, vals);

export const SCOPE = ['type', 'location', 'start', 'calendar', 'milestones', 'exclude'];
export const STEPS = ['describe', ...SCOPE, 'detail'];
export const DETAILS = ['activities', 'resources', 'materials', 'cost'];
const SUMMARY = STEPS.length; // step index of the summary screen

export function detectLang(text) {
  return requireAgentWasm('detectLang', wasmAgentScheduleBuilder({ fn: 'detect_lang', text: String(text || '') }), () => 'en');
}

export const startBuilder = (lang = 'en') =>
  requireAgentWasm('startBuilder', wasmAgentScheduleBuilder({ fn: 'start_builder', lang }), () => ({ step: 0, answers: {}, lang, editing: false }));
export const stepKey = (st) =>
  requireAgentWasm('stepKey', wasmAgentScheduleBuilder({ fn: 'step_key', st }), () => STEPS[st.step] || 'summary');
export const atSummary = (st) =>
  requireAgentWasm('atSummary', wasmAgentScheduleBuilder({ fn: 'at_summary', st }), () => st.step >= SUMMARY);

export function answerStep(st, value) {
  const key = stepKey(st), v = String(value ?? '').trim();
  if (key === 'summary' || (key === 'describe' && !v) || (key === 'detail' && !DETAILS.includes(v))) return st;
  return requireAgentWasm('answerStep', wasmAgentScheduleBuilder({ fn: 'answer_step', st, value: String(value ?? '') }));
}
export function skipStep(st) {
  if (!SCOPE.includes(stepKey(st))) return st;
  return requireAgentWasm('skipStep', wasmAgentScheduleBuilder({ fn: 'skip_step', st }));
}
export const editStep = (st, key) =>
  requireAgentWasm('editStep', wasmAgentScheduleBuilder({ fn: 'edit_step', st, key: String(key || '') }));

export function summaryRows(st) {
  return STEPS.map(key => {
    const v = st.answers[key];
    const shown = key === 'detail' ? (v ? trIn(st.lang, 'builder.detail_' + v) : null) : v;
    return { key, label: trIn(st.lang, 'builder.label_' + key), value: shown || trIn(st.lang, 'builder.not_given'), given: !!shown, edit: key };
  });
}

export function columnsFor(detail) {
  return requireAgentWasm('columnsFor', wasmAgentScheduleBuilder({ fn: 'columns_for', detail: String(detail || 'activities') }), () => ['id', 'name', 'dur', 'preds']);
}

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
export const startOf = (answers, today) =>
  requireAgentWasm('startOf', wasmAgentScheduleBuilder({ fn: 'start_of', start: answers?.start ?? null, today: String(today || '') }), () => today);
export function workdaysOf(answers) {
  return requireAgentWasm('workdaysOf', wasmAgentScheduleBuilder({ fn: 'workdays_of', calendar: answers?.calendar ?? null }), () => 5);
}

// ---------- sample (mock) schedule ----------
// [id, [en, id] name, wbs index, duration, preds, [resource, qty] | null, [material, qty, unit] | null, cost]
const WBS = [['Preparation', 'Persiapan'], ['Foundation', 'Pondasi'], ['Structure', 'Struktur'], ['Finishes and MEP', 'Finishing dan MEP'], ['Handover', 'Serah terima']];
const RES = { crew: ['General crew', 'Tim umum'], exc: ['Excavator', 'Ekskavator'], conc: ['Concrete crew', 'Tim beton'], mep: ['MEP crew', 'Tim MEP'], fin: ['Finishing crew', 'Tim finishing'] };
const MAT = { conc: ['Concrete', 'Beton'], rebar: ['Rebar', 'Besi tulangan'], brick: ['Bricks', 'Bata'], pipe: ['Pipes and cable', 'Pipa dan kabel'], paint: ['Paint', 'Cat'] };
const SAMPLE = [
  ['A10', ['Project start', 'Mulai proyek'], 0, 0, [], null, null, 0],
  ['A20', ['Site mobilisation', 'Mobilisasi lapangan'], 0, 5, ['A10'], ['crew', 4], null, 6000],
  ['A30', ['Site clearing and setting out', 'Pembersihan dan pematokan lahan'], 0, 4, ['A20'], ['crew', 4], null, 4000],
  ['A40', ['Excavation', 'Galian tanah'], 1, 6, ['A30'], ['exc', 1], null, 9000],
  ['A50', ['Foundation concrete', 'Pengecoran pondasi'], 1, 8, ['A40'], ['conc', 6], ['conc', 40, 'm3'], 28000],
  ['A60', ['Columns and beams', 'Kolom dan balok'], 2, 12, ['A50'], ['conc', 6], ['rebar', 8, 't'], 42000],
  ['A70', ['Slab and roof', 'Pelat dan atap'], 2, 10, ['A60'], ['conc', 6], ['conc', 60, 'm3'], 38000],
  ['A80', ['Walls', 'Pasangan dinding'], 3, 10, ['A70'], ['fin', 5], ['brick', 12000, 'pcs'], 21000],
  ['A90', ['MEP installation', 'Instalasi MEP'], 3, 9, ['A70'], ['mep', 3], ['pipe', 1, 'lot'], 26000],
  ['A100', ['Finishes', 'Pekerjaan finishing'], 3, 8, ['A80', 'A90'], ['fin', 5], ['paint', 300, 'l'], 17000],
  ['A110', ['Testing and commissioning', 'Uji dan komisioning'], 4, 3, ['A100'], ['mep', 2], null, 5000],
  ['A120', ['Handover', 'Serah terima'], 4, 0, ['A110'], null, null, 0],
];
/** The industry pack the answers describe (description, type, location, milestones), or null. */
export const packOf = (answers) => packById(detectIndustry(['describe', 'type', 'location', 'milestones'].map(k => answers[k] || '').join(' . ')));
/** Sample schedule spec for the answers (no model): same shape a model must return. A matching industry pack gives its reference schedule and calendar. */
export function mockSpec(answers, lang = 'en') {
  const L = lang === 'id' ? 1 : 0, pack = packOf(answers);
  if (pack) return trimToDetail({ ...structuredClone(pack.reference.spec), name: projectName(answers, lang), workdays: pack.calendar.workdays }, answers.detail);
  return trimToDetail({
    name: projectName(answers, lang),
    workdays: workdaysOf(answers),
    wbs: WBS.map(w => w[L]),
    activities: SAMPLE.map(([aid, nm, w, dur, preds, r, m, cost]) => ({
      id: aid, name: nm[L], wbs: WBS[w][L], dur, preds: [...preds],
      resources: r ? [{ name: RES[r[0]][L], qty: r[1] }] : [],
      materials: m ? [{ name: MAT[m[0]][L], qty: m[1], unit: m[2] }] : [],
      cost,
    })),
  }, answers.detail);
}
function projectName(answers, lang) {
  const d = String(answers.describe || '').replace(/\s+/g, ' ').trim();
  return (d.length > 48 ? d.slice(0, 47) + '…' : d) || trIn(lang, 'builder.default_name');
}
export function trimToDetail(spec, detail) {
  return requireAgentWasm('trimToDetail', wasmAgentScheduleBuilder({ fn: 'trim_to_detail', spec, detail: String(detail || 'activities') }));
}

// ---------- model prompt and reply ----------
/** System prompt and user message for the configured model. temperature 0 and the seed keep replies repeatable. */
export function builderPrompt(answers, lang, seed = 1) {
  const cols = columnsFor(answers.detail);
  const extra = [
    cols.includes('resources') ? '"resources":[{"name":"Concrete crew","qty":4}]' : null,
    cols.includes('materials') ? '"materials":[{"name":"Concrete","qty":40,"unit":"m3"}]' : null,
    cols.includes('cost') ? '"cost":28000' : null,
  ].filter(Boolean);
  const pack = packOf(answers);
  const system = [
    'You build ' + (pack ? pack.label.split(' (')[0].toLowerCase() : 'construction') + ' project schedules. Reply with ONE JSON object and nothing else: no prose, no code fence, no tool call.',
    'Shape: {"name":"...","workdays":' + (pack ? pack.calendar.workdays : workdaysOf(answers)) + ',"wbs":["..."],"activities":[{"id":"A10","name":"...","wbs":"...","dur":5,"preds":["A5"]' + (extra.length ? ',' + extra.join(',') : '') + '}]}',
    'Rules: ids are unique; dur is a whole number of working days (0 for milestones); preds lists ids of this schedule (finish-to-start), or {"id":"A5","type":"SS"|"FF","lag":0} for a start-to-start or finish-to-finish link (lag in working days).',
    'Exactly one activity has no preds (the start milestone) and exactly one has no successor (the finish milestone); every other activity has at least one predecessor and one successor. No loops.',
    'Keep what the description states: "start" / "finish" (YYYY-MM-DD) when it dates an activity, "constraint":{"type":"SNET","date":"YYYY-MM-DD"} (SNET SNLT FNET FNLT MSO MFO) for a fixed date, top-level "caps":{"Concrete crew":4} for a limit on a resource, "source":{"doc":"...","page":3,"table":"2"} when it comes from a document.',
    'Use the key milestones and leave out what the planner excludes. 8 to 40 activities.',
    cols.length > 4 ? 'Include only these optional fields: ' + cols.slice(4).join(', ') + '.' : 'Do not include resources, materials or cost.',
    'Write every name in ' + (lang === 'id' ? 'Indonesian' : 'English') + '.',
  ].join('\n');
  const facts = Object.fromEntries(STEPS.map(k => [k, answers[k] ?? 'not given']));
  return { system, messages: [{ role: 'user', content: JSON.stringify({ ...facts, seed }) }] };
}

export function parseReply(out) {
  const w = requireAgentWasm('parseReply', wasmAgentScheduleBuilder({ fn: 'parse_reply', out: out ?? null }));
  if (!w.ok) { const e = new Error(w.error || 'invalid_json'); e.problem = w.error || 'invalid_json'; throw e; }
  return w.spec;
}

// ---------- spec → engine project, checked by the engine ----------
/**
 * Build the engine project and list every problem: { kind, id, pred? } with kind
 * bad_duration | missing_pred | duplicate | no_logic | loop | unsolvable | bad_constraint | over_cap. A spec with problems can not be opened.
 * Constraint-aware (GEN-005): activity.constraint { type, date } becomes the engine constraint, spec.caps { resource: n } the capacity,
 * and with caps the dates are the levelled ones (AIRL, LST order). → dates { id: { start, finish } } ISO.
 */
export function checkSpec(schedule, spec, answers, today) {
  const problems = [];
  const raw = (a) => (Array.isArray(a.preds) ? a.preds : []);
  // a predecessor is an ID (FS, no lag) or { id, type, lag } (a template, GEN-006)
  const acts = (spec.activities || []).map(a => ({ ...a, id: String(a.id || '').trim(), preds: raw(a).map(p => String(typeof p === 'object' && p ? p.id : p)), links: raw(a).filter(p => p && typeof p === 'object') }));
  const linkOf = (a, p) => { const l = a.links.find(x => String(x.id) === p) || {}; return { id: p, type: ['FS', 'SS', 'FF', 'SF'].includes(l.type) ? l.type : 'FS', lag: Number.isInteger(l.lag) ? l.lag : 0 }; };
  const ids = new Set();
  for (const a of acts) { if (!a.id || ids.has(a.id)) problems.push({ kind: 'duplicate', id: a.id || '?' }); ids.add(a.id); }
  for (const a of acts) {
    if (!Number.isInteger(a.dur) || a.dur < 0) problems.push({ kind: 'bad_duration', id: a.id });
    for (const p of a.preds) if (!ids.has(p)) problems.push({ kind: 'missing_pred', id: a.id, pred: p });
  }
  const hasSucc = new Set(acts.flatMap(a => a.preds));
  // the first activity is the start and the last the finish; any other open end is an activity without logic
  acts.forEach((a, i) => { if ((!a.preds.length && i > 0) || (!hasSucc.has(a.id) && i < acts.length - 1)) problems.push({ kind: 'no_logic', id: a.id }); });
  for (const lid of loopMembers(acts, ids)) problems.push({ kind: 'loop', id: lid });

  const start = startOf(answers, today), wd = [5, 6, 7].includes(spec.workdays) ? spec.workdays : workdaysOf(answers);
  const week = [1, 1, 1, 1, 1, wd >= 6 ? 1 : 0, wd >= 7 ? 1 : 0];
  const total = acts.reduce((s, a) => s + (Number.isInteger(a.dur) && a.dur > 0 ? a.dur : 0), 0);
  const H = Math.ceil(total * 7 / wd) + 60;
  const day0 = (new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7; // Mon = 0
  const resIds = new Map(), caps = spec.caps && typeof spec.caps === 'object' ? spec.caps : null;
  const cstrOf = (a) => {
    const c = a.constraint; if (!c) return null;
    if (!schedule.constraintTypes().includes(c.type) || !isIso(c.date)) { problems.push({ kind: 'bad_constraint', id: a.id }); return null; }
    return { cstr: { type: c.type, day: Math.round((Date.parse(c.date) - Date.parse(start)) / 864e5) + (/^M?F/.test(c.type) ? 1 : 0) } }; // a finish day is exclusive
  };
  for (const a of acts) for (const r of a.resources || []) if (r && r.name && !resIds.has(r.name)) resIds.set(r.name, 'R' + (resIds.size + 1));
  const project = {
    key: 'ai-built', name: String(spec.name || trIn(answers.lang || 'en', 'builder.default_name')), unit: 'wd', horizon: H, defaultCal: 'main',
    calendars: { main: schedule.calendar('main', wd + '-day week', week, day0, H) },
    resources: [...resIds].map(([name, rid]) => ({ id: rid, name, cap: caps && caps[name] != null && Number.isFinite(+caps[name]) ? Math.max(0, +caps[name]) : Math.max(1, ...acts.flatMap(a => (a.resources || []).filter(r => r.name === name).map(r => Number(r.qty) || 1))), rate: 0, color: '#3E7CB1' })),
    activities: acts.map(a => ({
      id: a.id, name: String(a.name || a.id), wbs: a.wbs ? String(a.wbs) : undefined, dur: Number.isInteger(a.dur) && a.dur >= 0 ? a.dur : 0,
      preds: a.preds.filter(p => ids.has(p)).map(p => linkOf(a, p)),
      req: Object.fromEntries((a.resources || []).filter(r => r && resIds.has(r.name)).map(r => [resIds.get(r.name), Number(r.qty) || 1])),
      crash: null, cal: 'main', ...cstrOf(a),
      ...(a.materials ? { materials: a.materials } : {}), ...(a.cost != null ? { cost: Number(a.cost) || 0 } : {}),
    })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: answers.lang === 'id' ? 'Rp' : '$', aiBuilt: true,
  };
  for (const a of project.activities) for (const r of project.resources) if ((a.req[r.id] || 0) > r.cap) problems.push({ kind: 'over_cap', id: a.id, pred: r.name });
  let finish = null, dates = null;
  if (!problems.some(p => p.kind === 'loop')) {
    const cpm = schedule.cpm(project);
    if (!cpm.ok) problems.push({ kind: 'unsolvable', id: '—' });
    else {
      for (const a of project.activities) if (!Number.isFinite(cpm.F[a.id]) || cpm.F[a.id] > H) problems.push({ kind: 'unsolvable', id: a.id });
      const lev = caps && !problems.length ? schedule.level(schedule.order(project, 'LST'), project) : null, sch = lev && lev.ok ? lev : cpm;
      const last = Math.max(0, ...project.activities.map(a => sch.F[a.id] || 0));
      finish = addDays(start, Math.max(0, last - 1));
      dates = Object.fromEntries(project.activities.map(a => [a.id, { start: addDays(start, actStartDay(a, sch.S[a.id])), finish: addDays(start, a.dur ? sch.F[a.id] - 1 : actFinishDay(a, sch.S[a.id])) }]));
    }
  }
  return { project, problems, startDate: start, finish, dates };
}

export const changeCount = (project) =>
  requireAgentWasm('changeCount', wasmAgentScheduleBuilder({ fn: 'change_count', project: { activities: project.activities, resources: project.resources } }));

function loopMembers(acts) {
  return requireAgentWasm('loopMembers', wasmAgentScheduleBuilder({ fn: 'loop_members', acts: acts.map((a) => ({ id: a.id, preds: a.preds })) }), () => []);
}

/** Plain message for one problem, in the builder's language. */
export const problemText = (lang, p) => trIn(lang, 'builder.p_' + p.kind, { id: p.id, pred: p.pred || '' });

// ponytail: in-memory memo so the same answers + model + seed return the same list within a session;
// persist it when repeatability across reloads is asked for (temperature 0 covers most providers).
const memo = new Map();
/**
 * Generate: with `chat` (system, messages) → Promise<{ text, toolArgs }> the configured model builds it,
 * else sample data. → { spec, project, problems, startDate, finish, dates, source } and, when the source gave dates (activity start / finish),
 * diffs + diffText (GEN-004); an activity's source { doc, page, table } becomes its srcRef and a note line (GEN-007).
 */
export async function generate({ schedule, answers, lang, chat = null, modelId = '', seed = 1, today }) {
  const a = { ...answers, lang };
  let spec, source = chat ? 'model' : 'sample';
  if (!chat) spec = mockSpec(a, lang);
  else {
    const key = JSON.stringify([answers, lang, modelId, seed]);
    if (!memo.has(key)) {
      const { system, messages } = builderPrompt(a, lang, seed);
      let raw;
      try { raw = parseReply(await chat(system, messages)); } catch (e) {
        if (e.problem) return { spec: null, project: null, problems: [{ kind: 'invalid_json', id: '—' }], startDate: startOf(a, today), finish: null, source };
        throw e;
      }
      memo.set(key, JSON.stringify(raw));
    }
    spec = trimToDetail(JSON.parse(memo.get(key)), answers.detail);
  }
  const res = { spec, ...checkSpec(schedule, spec, a, today), source }, acts = spec.activities || [], sid = (x) => String(x.id || '').trim();
  if (res.dates && acts.some(x => x.start || x.finish || x.source)) {
    const G = await import('../workspace/logic/genSource.ts');
    if (acts.some(x => x.start || x.finish)) {
      res.diffs = G.compareSourceDates(res.project.activities.map(p => ({ id: p.id, name: p.name, ...res.dates[p.id] })), Object.fromEntries(acts.map(x => [sid(x), x])));
      res.diffText = G.differenceReply(res.diffs, lang);
    }
    res.project = G.withSourceRef(res.project, Object.fromEntries(acts.filter(x => x.source).map(x => [sid(x), x.source])));
  }
  return res;
}

/**
 * Open a checked result (T-61-14): mode 'new' creates a project tagged ai_built (its creation date),
 * 'version' adds a version to the open one (cutoffId). → { projectId, cutoffId, undo } where undo()
 * removes exactly what was added. A result with problems is refused.
 */
export async function openBuilt(store, res, mode, { cutoffId = null, today } = {}) {
  if (!res || !res.project || (res.problems || []).length) throw new Error('The schedule has problems and cannot be opened');
  if (mode === 'version') {
    const c = await store.saveVersion(cutoffId, { project: res.project, startDate: res.startDate, notes: 'Built with AI' });
    return { projectId: c.project_id, cutoffId: c.id, undo: () => store.deleteCutoff(c.id) };
  }
  const p = await store.createProject({ project: res.project, code: res.code || 'AI', name: res.project.name, startDate: res.startDate, ...(res.code ? {} : { ai_built: today }) }); // the New schedule wizard passes its own code and is not ai_built
  return { projectId: p.id, cutoffId: p.cutoffs[0].id, undo: () => store.deleteProject(p.id, p.code, { allowLast: true }) };
}
