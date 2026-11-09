// Skill Lab (chat shell CH15-CH17, rows CHS-300..333): the 14 task presets (presets.js) are the built-in skills; a person adds custom
// skills, edits a draft version, keeps golden cases per skill, runs evals (skillEval.js) and promotes a draft through a gate. Pure logic
// over one plain document kept in localStorage (STORE_KEY); no network, no DOM. Owner decisions 2026-11-07: a skill never applies on its
// own after training (a person promotes); the gate is "not below Production and at or above the agent-wide floor", no fixed number.
//   doc = { v: 1, seq, skills: { [id]: Skill }, runs: [TrainingRun], settings }
//   Skill = { id, kind: 'builtin'|'custom', name, purpose, from, versions: [Version], production: n|null, draft: n|null, cases: [Case], evals: [EvalRun] }
//   Version = { n, prompt, steps: [{ title, detail, mode: 'read'|'accept' }], tools: [toolId], at, note }
// A built-in is not stored until it changes: allSkills() lays the stored record over the preset. Its shipped version is v1 in Production.
import { PRESETS } from './presets.js';
import { toolGate, tierOf } from './tiers.js';

export const STORE_KEY = 'airl.skilllab.v1';
export const STATUSES = ['production', 'draft', 'needs-eval'];
// Tools a skill may name, in the order the editor lists them. Allowed = a model may call it (toolGate caller 'model', at most T1):
// the rest are shown as not allowed, never hidden (CH16). Every edit comes back as a proposal (normalizeArgs, resolveEditIntent, Accept).
export const SKILL_TOOLS = ['read', 'cpm', 'query', 'health_check', 'kb_answer', 'analysis', 'scenarios', 'q:crash_advice', 'propose', 'edit', 'struct', 'report_draft', 'q:level', 'q:optimize', 'commit', 'export_xer', 'send_email', 'delete_version'];
export const EDIT_TOOLS = ['propose', 'edit', 'struct'];
export const DEFAULT_TOOLS = ['read', 'cpm', 'query', 'propose', 'edit'];
export const SETTINGS0 = { useChats: false, shareOrg: false, jev: false, shareText: false, retentionMonths: 12 };
const MAX_CASES = 200, MAX_EVALS = 30, MAX_RUNS = 50, MAX_TEXT = 4000;

const str = (x, n = 200) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const clone = (x) => JSON.parse(JSON.stringify(x));

export const emptyDoc = () => ({ v: 1, seq: 1, skills: {}, runs: [], settings: { ...SETTINGS0 } });

/** Read the document; a missing, broken or foreign one gives an empty document (never throws). */
export function loadLab(storage) {
  try {
    const d = JSON.parse((storage && storage.getItem(STORE_KEY)) || 'null');
    if (!d || d.v !== 1 || typeof d.skills !== 'object' || !d.skills) return emptyDoc();
    return { ...emptyDoc(), ...d, settings: { ...SETTINGS0, ...(d.settings || {}) }, runs: Array.isArray(d.runs) ? d.runs : [] };
  } catch { return emptyDoc(); }
}
/** → true when written; false when the storage is full or blocked (the document stays in memory). */
export function saveLab(storage, doc) {
  try { storage.setItem(STORE_KEY, JSON.stringify(doc)); return true; } catch { return false; }
}

const builtin = (p) => ({ id: p.id, kind: 'builtin', name: p.label, purpose: p.hint, from: null,
  versions: [{ n: 1, prompt: p.text, steps: [], tools: DEFAULT_TOOLS.slice(), at: null, note: 'shipped' }], production: 1, draft: null, cases: [], evals: [] });

/** Every skill: the presets in their order (stored changes laid over), then custom skills oldest first. */
export function allSkills(doc) {
  const out = PRESETS.map(p => (doc.skills[p.id] ? { ...builtin(p), ...doc.skills[p.id], kind: 'builtin', id: p.id } : builtin(p)));
  const custom = Object.values(doc.skills).filter(s => s.kind === 'custom').sort((a, b) => (a.seq || 0) - (b.seq || 0));
  return out.concat(custom);
}
export const getSkill = (doc, id) => allSkills(doc).find(s => s.id === id) || null;
export const versionOf = (s, n) => (s && s.versions.find(v => v.n === n)) || null;
const lastN = (s) => s.versions.reduce((m, v) => Math.max(m, v.n), 0);

/** Status (CHS-302): an open draft is Draft; with no golden cases the skill is Needs eval (and cannot be promoted). */
export function skillStatus(s) {
  if (!s.cases.length) return 'needs-eval';
  return s.draft != null ? 'draft' : s.production != null ? 'production' : 'needs-eval';
}
/** Latest eval run of version n. */
export const latestEval = (s, n) => [...(s.evals || [])].reverse().find(r => r.version === n) || null;

/** One list row (CH15): pass rate = latest run of the Production version, or of the draft when there is no Production version. */
export function skillRow(s) {
  const run = s.production != null ? latestEval(s, s.production) : latestEval(s, s.draft);
  return {
    id: s.id, name: s.name, purpose: s.purpose, kind: s.kind, status: skillStatus(s),
    version: s.draft != null ? { n: s.draft, draft: true } : { n: s.production, draft: false },
    pass: run ? run.pass : null, total: run ? run.total : null, pct: run && run.total ? Math.round(100 * run.pass / run.total) : null,
    trained: (s.evals || []).reduce((m, r) => Math.max(m, r.at || 0), 0) || null,
  };
}

/** Search and filter (CHS-305). q matches name or purpose, any case; status / kind 'all' or empty keeps every row. */
export function filterRows(rows, { q = '', status = 'all', kind = 'all' } = {}) {
  const t = String(q).trim().toLowerCase();
  return rows.filter(r => (!t || (r.name + ' ' + (r.purpose || '')).toLowerCase().includes(t))
    && (!status || status === 'all' || r.status === status) && (!kind || kind === 'all' || r.kind === kind));
}

/** What Home and Assist may offer (CHS-302): only skills with a Production version, each with that version's prompt. */
export const offeredSkills = (doc) => allSkills(doc).filter(s => s.production != null)
  .map(s => ({ id: s.id, name: s.name, purpose: s.purpose, prompt: versionOf(s, s.production).prompt, version: s.production }));

// ------------------------------------------------------------------ writes (each returns a new document; the input is never changed)
const put = (doc, s) => ({ ...doc, skills: { ...doc.skills, [s.id]: s } });
const check = (s) => { if (!s) throw new Error('unknown skill'); return s; };

function newCustom(doc, { name, purpose, prompt, steps = [], tools = DEFAULT_TOOLS, from = null }, now) {
  const nm = str(name, 80);
  if (!nm) throw new Error('name');
  const seq = doc.seq || 1;
  const s = { id: 'sk' + seq.toString(36), seq, kind: 'custom', name: nm, purpose: str(purpose, 160), from,
    versions: [{ n: 1, prompt: str(prompt, MAX_TEXT), steps: cleanSteps(steps), tools: cleanTools(tools), at: now, note: from ? from.kind : 'blank' }],
    production: null, draft: 1, cases: [], evals: [] };
  return { doc: put({ ...doc, seq: seq + 1 }, s), skill: s };
}
/** New skill from a built-in preset (CHS-303): copies its prompt and placeholders; the built-in is not touched. */
export function newFromPreset(doc, presetId, { name, purpose } = {}, now = Date.now()) {
  const p = PRESETS.find(x => x.id === presetId);
  if (!p) throw new Error('unknown preset');
  return newCustom(doc, { name: name || p.label, purpose: purpose || p.hint, prompt: p.text, from: { kind: 'preset', id: p.id } }, now);
}
export const newBlank = (doc, { name, purpose, prompt = '' } = {}, now = Date.now()) => newCustom(doc, { name, purpose, prompt }, now);

/** What a chat would give a new skill (CHS-303, CHS-322): the user's own messages only; replies, files and schedule data are not copied. */
export function chatUse(session) {
  const msgs = ((session && session.turns) || []).filter(t => t.role === 'user' && typeof t.text === 'string' && t.text.trim()).map(t => str(t.text, 400));
  return { messages: msgs, prompt: msgs[0] || '', steps: msgs.slice(1, 9).map(m => ({ title: m.slice(0, 60), detail: m, mode: 'read' })) };
}
/** New skill from a chat: refused without consent (consent === true, given after the person saw chatUse()). */
export function newFromChat(doc, session, { consent, name } = {}, now = Date.now()) {
  if (consent !== true) throw new Error('consent');
  const u = chatUse(session);
  if (!u.prompt) throw new Error('empty chat');
  return newCustom(doc, { name: name || (session.title || u.prompt).slice(0, 60), prompt: u.prompt, steps: u.steps, from: { kind: 'chat', id: session.id } }, now);
}
export function duplicateSkill(doc, id, now = Date.now()) {
  const s = check(getSkill(doc, id)), v = versionOf(s, s.draft != null ? s.draft : s.production);
  const r = newCustom(doc, { name: s.name + ' (copy)', purpose: s.purpose, prompt: v.prompt, steps: v.steps, tools: v.tools, from: { kind: 'copy', id } }, now);
  const cases = clone(s.cases);
  return { doc: put(r.doc, { ...r.skill, cases }), skill: { ...r.skill, cases } };
}
/** Delete a custom skill; a built-in cannot be deleted (only its stored changes reset, with resetBuiltin). */
export function deleteSkill(doc, id) {
  const s = check(getSkill(doc, id));
  if (s.kind === 'builtin') throw new Error('builtin');
  const skills = { ...doc.skills }; delete skills[id];
  return { ...doc, skills };
}

export const cleanSteps = (steps) => (Array.isArray(steps) ? steps : []).slice(0, 12)
  .map(x => ({ title: str(x && x.title, 80), detail: str(x && x.detail, 240), mode: x && x.mode === 'accept' ? 'accept' : 'read' })).filter(x => x.title);
/** Known tools a model may call, once each, in SKILL_TOOLS order; a tool beyond a proposal (T2 commit, T3 export) is dropped. */
export const cleanTools = (tools) => SKILL_TOOLS.filter(t => (tools || []).includes(t) && toolAllowed(t));
export const toolAllowed = (t) => toolGate(t, 'model').ok;
/** The tool list of the editor (CHS-311): every tool with its tier, allowed or not, and on for this version. */
export const toolRows = (on = []) => SKILL_TOOLS.map(id => ({ id, tier: tierOf(id), allowed: toolAllowed(id), on: on.includes(id) && toolAllowed(id) }));
/** A skill that may propose edits keeps the proposal route; the switch cannot be turned off (CHS-312). */
export const proposesEdits = (v) => !!v && v.tools.some(t => EDIT_TOOLS.includes(t));

/** Save the draft (CHS-310): the open draft changes in place; with none, a new version starts from Production. */
export function saveDraft(doc, id, patch, now = Date.now()) {
  const s = check(getSkill(doc, id));
  const base = versionOf(s, s.draft != null ? s.draft : s.production);
  const next = { ...base,
    prompt: patch.prompt != null ? str(patch.prompt, MAX_TEXT) : base.prompt,
    steps: patch.steps != null ? cleanSteps(patch.steps) : base.steps,
    tools: patch.tools != null ? cleanTools(patch.tools) : base.tools, at: now, note: patch.note != null ? str(patch.note, 160) : base.note };
  const meta = { name: patch.name != null && str(patch.name, 80) ? str(patch.name, 80) : s.name, purpose: patch.purpose != null ? str(patch.purpose, 160) : s.purpose };
  let out;
  if (s.draft != null) out = { ...s, ...meta, versions: s.versions.map(v => (v.n === s.draft ? { ...next, n: s.draft } : v)) };
  else { const n = lastN(s) + 1; out = { ...s, ...meta, versions: [...s.versions, { ...next, n, note: patch.note != null ? next.note : 'draft' }], draft: n }; }
  return put(doc, out);
}
/** Drop the open draft (Production stays). */
export function discardDraft(doc, id) {
  const s = check(getSkill(doc, id));
  if (s.draft == null || s.production == null) return doc;
  return put(doc, { ...s, versions: s.versions.filter(v => v.n !== s.draft), draft: null });
}

/** Golden cases (CHS-314, 413). c = { name, vars: { wbs, act, actName, pct }, ask, text (a full request from the benchmark), expect: { route, kind?, value?, ids? }, from } */
export function addCase(doc, id, c, now = Date.now()) {
  const s = check(getSkill(doc, id));
  if (s.cases.length >= MAX_CASES) throw new Error('too many cases');
  const exp = c && c.expect;
  if (!exp || !['query', 'edit', 'struct', 'whatif', 'none'].includes(exp.route)) throw new Error('expect');
  const vars = {}; for (const k of ['wbs', 'act', 'actName', 'pct']) if (c.vars && c.vars[k] != null && String(c.vars[k]).trim()) vars[k] = str(String(c.vars[k]), 80);
  const nc = { id: 'c' + (now.toString(36)) + s.cases.length.toString(36), name: str(c.name, 120) || 'case ' + (s.cases.length + 1), vars, ask: str(c.ask, 400), ...(str(c.text, 400) ? { text: str(c.text, 400) } : {}),
    expect: { route: exp.route, ...(exp.kind ? { kind: str(exp.kind, 40) } : {}), ...(Number.isFinite(exp.value) ? { value: exp.value } : {}), ...(Array.isArray(exp.ids) ? { ids: exp.ids.map(x => str(String(x), 40)).filter(Boolean) } : {}) },
    from: ['try', 'chat', 'manual', 'training', 'benchmark'].includes(c.from) ? c.from : 'manual', at: now };
  return { doc: put(doc, { ...s, cases: [...s.cases, nc] }), case: nc };
}
export function removeCase(doc, id, caseId) {
  const s = check(getSkill(doc, id));
  return put(doc, { ...s, cases: s.cases.filter(c => c.id !== caseId) });
}
/** Store an eval run (skillEval.runSkillEval) on the skill; the oldest go past MAX_EVALS. */
export function recordEval(doc, id, run) {
  const s = check(getSkill(doc, id));
  return put(doc, { ...s, evals: [...(s.evals || []), run].slice(-MAX_EVALS) });
}

// ------------------------------------------------------------------ the floor, the gate, promotion and rollback
const FLOOR_SETS = ['EVAL_CASES', 'BROAD_CASES', 'DASH_CASES', 'REALWORLD_CASES'];
/** The agent-wide floor (CHS-329): the lowest pass rate of the rule-parser eval sets in ratchet.json (the builder set is not a wording set). */
export function agentFloor(ratchet) {
  let best = null;
  for (const k of FLOOR_SETS) {
    const r = ratchet && ratchet[k];
    if (!r || !(r.total > 0)) continue;
    const pct = 100 * r.pass / r.total;
    if (!best || pct < best.pct) best = { set: k, pct, pass: r.pass, total: r.total };
  }
  return best;
}
const pctOf = (r) => (r && r.total ? 100 * r.pass / r.total : null);

/**
 * The promotion gate (CHS-329, CH17): draftRun and prodRun are eval runs on the same cases. Steps, all must be ok:
 *  cases   the skill has golden cases (Needs eval blocks Promote)
 *  prod    the draft is not below Production (no Production version: passes)
 *  floor   the draft is at or above the agent-wide floor
 *  misses  no case that passes on Production fails on the draft (a new miss blocks)
 *  review  the person reviewed the diff and the misses
 */
export function promotionGate({ skill, draftRun, prodRun, floor, reviewed }) {
  const d = pctOf(draftRun), p = pctOf(prodRun);
  const fresh = draftRun && skill && draftRun.version === skill.draft;
  const prodPass = new Set(prodRun ? prodRun.results.filter(r => r.pass).map(r => r.caseId) : []);
  const newMiss = draftRun && prodRun ? draftRun.results.filter(r => !r.pass && prodPass.has(r.caseId)).map(r => r.caseId) : [];
  const steps = [
    { id: 'cases', ok: !!skill && skill.cases.length > 0, n: skill ? skill.cases.length : 0 },
    { id: 'prod', ok: !!fresh && (skill.production == null || (p != null && d >= p)), draft: d, prod: p, none: !!skill && skill.production == null },
    { id: 'floor', ok: !!fresh && floor != null && d >= floor.pct, draft: d, floor: floor ? floor.pct : null },
    { id: 'misses', ok: !!fresh && (skill.production == null || (!!prodRun && newMiss.length === 0)), newMiss },
    { id: 'review', ok: reviewed === true },
  ];
  return { ok: !!skill && skill.draft != null && steps.every(s => s.ok), steps };
}
/** Promote the draft to Production when the gate is green; a person does this, never training (decision 2026-11-07). */
export function promote(doc, id, gate) {
  const s = check(getSkill(doc, id));
  if (!gate || !gate.ok || s.draft == null) throw new Error('gate');
  return put(doc, { ...s, production: s.draft, draft: null });
}
/** Roll back (CHS-330): a new version restores version n's files and becomes Production; history is kept, as liveTrain.rollback does. */
export function rollback(doc, id, n, now = Date.now()) {
  const s = check(getSkill(doc, id)), v = versionOf(s, n);
  if (!v || n === s.production) throw new Error('version');
  const m = lastN(s) + 1;
  return put(doc, { ...s, versions: [...s.versions, { ...clone(v), n: m, at: now, note: 'rollback to v' + n }], production: m, draft: s.draft });
}

// ------------------------------------------------------------------ diffs (CHS-317 versions, CHS-319 expected and actual)
function lcs(a, b) {
  const m = a.length, n = b.length, t = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { out.push([' ', a[i]]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) out.push(['-', a[i++]]); else out.push(['+', b[j++]]);
  }
  while (i < m) out.push(['-', a[i++]]);
  while (j < n) out.push(['+', b[j++]]);
  return out;
}
/** Line diff of two texts: [{ op: ' '|'-'|'+', text }]. */
export const lineDiff = (a, b) => lcs(String(a || '').split('\n'), String(b || '').split('\n')).map(([op, text]) => ({ op, text }));
/** Word diff: [{ op, text }] with runs of the same op joined by a space. */
export function wordDiff(a, b) {
  const out = [];
  for (const [op, w] of lcs(String(a || '').split(/\s+/).filter(Boolean), String(b || '').split(/\s+/).filter(Boolean))) {
    const l = out[out.length - 1];
    if (l && l.op === op) l.text += ' ' + w; else out.push({ op, text: w });
  }
  return out;
}
/** Text of a version for the version diff: prompt, then numbered steps, then the tools. */
export const versionText = (v) => [v.prompt, ...v.steps.map((s, i) => `Step ${i + 1}  ${s.title}${s.detail ? ': ' + s.detail : ''} [${s.mode}]`), 'Tools: ' + v.tools.join(', ')].join('\n');

/** The changes between two versions, grouped (CHS-333): prompt, each step by number, tools; unchanged parts are left out. */
export function versionChanges(a, b) {
  const out = [];
  if (a.prompt !== b.prompt) out.push({ part: 'prompt', diff: lineDiff(a.prompt, b.prompt) });
  const n = Math.max(a.steps.length, b.steps.length);
  for (let i = 0; i < n; i++) {
    const x = a.steps[i], y = b.steps[i], tx = x ? `${x.title}: ${x.detail} [${x.mode}]` : '', ty = y ? `${y.title}: ${y.detail} [${y.mode}]` : '';
    if (tx !== ty) out.push({ part: 'step', step: i + 1, diff: lineDiff(tx, ty).filter(d => d.text) });
  }
  if (a.tools.join() !== b.tools.join()) out.push({ part: 'tools', added: b.tools.filter(t => !a.tools.includes(t)), removed: a.tools.filter(t => !b.tools.includes(t)) });
  return out;
}

// ------------------------------------------------------------------ training runs list (CHS-320) and settings (CHS-322, 326, 331)
export function recordRun(doc, run) { return { ...doc, runs: [...doc.runs, run].slice(-MAX_RUNS) }; }
export function setSetting(doc, key, value) {
  if (!(key in SETTINGS0)) throw new Error('setting');
  const v = key === 'retentionMonths' ? Math.max(1, Math.min(120, Math.round(Number(value) || 12))) : value === true;
  return { ...doc, settings: { ...doc.settings, [key]: v } };
}

// ------------------------------------------------------------------ memory screen (CHS-323..325)
/** Rows of the memory screen from exportMemory() text: [{ id, q, op, summary, outcome, at }], newest first; a bad text gives []. */
export function memoryRows(text) {
  try {
    const d = JSON.parse(text);
    return (Array.isArray(d && d.records) ? d.records : []).filter(r => r && r.id)
      .map(r => ({ id: r.id, q: r.q || '', op: (r.ed && r.ed.op) || '', summary: (r.ed && r.ed.m) || '', outcome: r.out, at: Number.isFinite(r.t) ? r.t : null }))
      .sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch { return []; }
}
/** The time before which a record is past the retention (months of 30 days). */
export const retentionCutoff = (months, now = Date.now()) => now - Math.max(1, months) * 30 * 86400000;
