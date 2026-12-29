import { scenarioNameFrom, addMultiPrereqWording, addMultiZoneWording, bulkFindName, bulkIncreasePct, reducePctLine, codeIdentified } from './wording.ts';
import { inferSoftCodes } from './projectSummary.ts';
import { normalizeMessage, clarifyReason } from '../../autoresearch/train.mjs'; // autoresearch tunables: no-op at baseline
import { WANTS_MC_WHATIF } from '../workspace/logic/generativeGate.ts'; // T-04-08: the one gate pattern for the Monte Carlo what-if
import { readCrews, setCrew, crewChangeList } from '../workspace/logic/crews.js'; // F51: a named crew edit is the crew editor's own writer
import { wbsCodes } from '../workspace/logic/wbsCodes.js'; // FEAT-15: "WBS 1.2" in a method what-if
import { methodsOf, scopeIds } from '../workspace/logic/methods.ts';
import { applyExt } from '../plugins/extEdits.ts';
import { expandShorthand, phraseScope } from './shorthand.ts'; // P5: planner shorthand and head-word scope
import { wasmCoreDetectIntent } from '../engine/agentWasmBridge.ts';

// Scheduling agent — deterministic core, ported from the Python
// "Scheduling Agents" backend (intent.py / edits.py / agent.py fallback path)
// and adapted to the AIRL project model:
//   - no activity codes → WBS phases, resources, name-contains, and soft codes
//   - delay_start has no start-constraint in the AIRL engine → mapped to lag on
//     every incoming relationship
//   - durations and lags are integer working days (engine day grid)
// The LLM (when connected) never edits the schedule: it proposes the same
// filter+operation object this module produces, and its arguments are coerced
// through this pipeline so behavior never depends on the model alone.

// ----------------------------------------------------------- entities / chips
export function extractMentions(message) {
  const out = [];
  const re = /#(?:"([^"]+)"|([A-Za-z0-9][\w&./-]*))/g;
  let m;
  while ((m = re.exec(message))) out.push(cleanToken(m[1] || m[2]));
  return out;
}

function cleanToken(tok) {
  return String(tok || '').trim().replace(/^[\s"'([{<]+/, '').replace(/[\s"'.,;:!?)\]}>]+$/g, '');
}
function eqi(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
function inci(hay, needle) { return String(hay).toLowerCase().includes(String(needle).toLowerCase()); }

// P6 import: a.wbs is the short-code path, project.wbsNames maps path -> WBS name. A name scopes its node(s) and everything below.
function wbsByName(project, t, used, match) {
  const names = project.wbsNames; if (!names) return null;
  const hit = Object.keys(names).filter(p => match(names[p], t) || (match === eqi && eqi(p, t))); if (!hit.length) return null;
  const label = new Set(hit.map(p => names[p].toLowerCase())).size === 1 ? names[hit[0]] : t;
  const ids = used.filter(w => hit.some(p => w === p || w.startsWith(p + ' / ')));
  return ids.length ? { id: hit[0], ids, label, kind: 'wbs' } : null;
}

const hashOf = s => (/^[A-Za-z0-9][\w&./-]*$/.test(s) ? '#' + s : '#"' + s + '"');
/** WBS rows of the # picker. With P6 names: every named node that has activities at or below it (title = name, a name used once is the
 *  mention, a repeated one or one with a quote mark goes by its code path); otherwise the WBS values of the activities. */
const wbsEntCache = new WeakMap(); // by activities array: the Agent tab asks on every render
export function wbsEntities(project) {
  const key = project.activities, hit = wbsEntCache.get(key);
  if (hit && hit.names === project.wbsNames) return hit.list;
  const list = buildWbsEntities(project); wbsEntCache.set(key, { names: project.wbsNames, list });
  return list;
}
function buildWbsEntities(project) {
  const used = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))], names = project.wbsNames;
  if (!names) return used.map(w => ({ key: 'w' + w, kind: 'wbs', label: w, insert: w.includes(' ') ? '#"' + w + '"' : '#' + w, detail: 'WBS phase' }));
  const count = {}, seen = {};
  for (const a of project.activities) if (a.wbs) a.wbs.split(' / ').forEach((_, i, s) => { const k = s.slice(0, i + 1).join(' / '); count[k] = (count[k] || 0) + 1; });
  for (const p of Object.keys(names)) seen[names[p].toLowerCase()] = (seen[names[p].toLowerCase()] || 0) + 1;
  return Object.keys(names).filter(p => count[p]).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(p => ({ key: 'w' + p, kind: 'wbs', label: names[p] + ' ' + p, title: names[p],
    insert: hashOf(seen[names[p].toLowerCase()] > 1 || names[p].includes('"') ? p : names[p]), detail: p + ' · ' + count[p] + (count[p] === 1 ? ' activity' : ' activities') }));
}

export function resolveMention(project, token) {
  const t = cleanToken(token);
  if (!t) return null;
  for (const a of project.activities) if (eqi(a.id, t)) return { id: a.id, label: a.id + ' ' + a.name, kind: 'activity' };
  const wbsNames = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  const named = wbsByName(project, t, wbsNames, eqi);
  if (named) return named;
  for (const w of wbsNames) if (eqi(w, t)) return { id: w, label: w, kind: 'wbs' };
  for (const r of project.resources) if (eqi(r.id, t) || eqi(r.name, t)) return { id: r.id, label: r.name, kind: 'resource' };
  for (const a of project.activities) if (eqi(a.name, t)) return { id: a.id, label: a.id + ' ' + a.name, kind: 'activity' };
  // partial wbs / resource
  for (const w of wbsNames) if (inci(w, t)) return { id: w, label: w, kind: 'wbs' };
  const part = wbsByName(project, t, wbsNames, inci);
  if (part) return part;
  for (const r of project.resources) if (inci(r.name, t)) return { id: r.id, label: r.name, kind: 'resource' };
  // Prefer activity-code (seeded codes[] / soft) over ambiguous name fragments —
  // PlanLab #drainage / #CON scopes match many activities by code, not one id.
  for (const a of project.activities) {
    if ((a.codes || []).some(c => eqi(c, t))) return { id: String(t).toLowerCase(), label: String(t).toLowerCase(), kind: 'code' };
  }
  const soft = inferSoftCodes(project);
  for (const c of soft) if (eqi(c.id, t) || (c.short && eqi(c.short, t))) {
    return { id: c.id, label: c.label || c.id, kind: 'code' };
  }
  // a name fragment that matches ≥1 activity becomes a name-contains scope
  const hits = project.activities.filter(a => inci(a.name, t));
  if (hits.length === 1) return { id: hits[0].id, label: hits[0].id + ' ' + hits[0].name, kind: 'activity' };
  if (hits.length > 1) return { id: t, label: t, kind: 'name' };
  // Preserve unresolved code-like mentions as searchable scope.
  if (/^[A-Za-z]*\d[\w./-]*$/.test(t) || /^[A-Za-z]{3,}$/.test(t)) return { id: t, label: t, kind: 'code' };
  return null;
}

/** Resolve a #mention / plain token to matching activities (code / name / id). */
export function activitiesForAnchor(project, token) {
  const tok = cleanToken(String(token || '').replace(/\s+(?:activit(?:y|ies)|activity\s+codes?)\s*$/i, ''));
  if (!tok) return { chip: null, acts: [] };
  const chip = resolveMention(project, tok);
  if (!chip) return { chip: null, acts: [] };
  if (chip.kind === 'activity') {
    const a = project.activities.find(x => eqi(x.id, chip.id));
    return { chip, acts: a ? [a] : [] };
  }
  const acts = filterActivities(project, chipsToFilter([chip]));
  return { chip, acts };
}

export function dedupeChips(chips) {
  const seen = new Set(); const out = [];
  for (const c of chips) { const k = c.kind + ':' + String(c.id).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(c); } }
  return out;
}

// plain-text inference: wbs phases, resources, exact activity names, then
// name fragments ("piling", "excavation") that hit multiple activities
export function inferPlainEntities(project, message, edit = false) { // edit: P5 phrase scope, on the edit path only; a question keeps the per-word scope
  const lower = message.toLowerCase();
  const chips = [];
  const wbsNames = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  // a WBS with no word in it (P6 short codes "1", "8 / 1") is a scope only as an explicit #mention: its digits sit in activity IDs and values
  for (const w of wbsNames) if (/[a-z]{2}/i.test(w) && lower.includes(w.toLowerCase())) chips.push({ id: w, label: w, kind: 'wbs' });
  for (const r of project.resources) if (lower.includes(r.name.toLowerCase())) chips.push({ id: r.id, label: r.name, kind: 'resource' });
  for (const a of project.activities) {
    if (lower.includes(a.name.toLowerCase())) chips.push({ id: a.id, label: a.id + ' ' + a.name, kind: 'activity' });
    else if (new RegExp('\\b' + a.id + '\\b', 'i').test(message)) chips.push({ id: a.id, label: a.id + ' ' + a.name, kind: 'activity' });
  }
  if (!chips.some(c => c.kind === 'activity' || c.kind === 'name')) {
    const phrase = edit ? phraseScope(project, message) : []; // P5: every word of "pile installation", not each word alone
    for (const a of phrase || []) chips.push({ id: a.id, label: a.id + ' ' + a.name, kind: 'activity' });
    const words = phrase === null || phrase.length ? [] : [...new Set((lower.match(/[a-z]{4,}/g) || []))];
    const stop = new Set(['duration', 'days', 'weeks', 'delay', 'every', 'each', 'activities', 'activity', 'add', 'reduce', 'increase', 'after', 'before', 'lag', 'all', 'the', 'with', 'start', 'finish', 'critical', 'path', 'project', 'level', 'resources', 'resource', 'schedule', 'what', 'when', 'does', 'show', 'set', 'zero', 'float', 'optimize', 'weather', 'downtime', 'during', 'there', 'productivity', 'down'].map(String));
    // a word that already named a WBS phase or crew is not also a name filter
    // ("#Envelope" must not narrow to activities called "Envelope …")
    const named = chips.map(c => String(c.label).toLowerCase()).join(' ');
    for (const w of words) {
      if (stop.has(w) || named.includes(w)) continue;
      const hits = project.activities.filter(a => a.name.toLowerCase().includes(w));
      if (hits.length >= 2) chips.push({ id: w, label: w, kind: 'name' });
      else if (hits.length === 1) chips.push({ id: hits[0].id, label: hits[0].id + ' ' + hits[0].name, kind: 'activity' });
    }
  }
  return chips;
}

export function collectChips(project, message, edit = false) {
  const chips = [];
  let plain = message;
  for (const tok of extractMentions(message)) {
    const c = resolveMention(project, tok);
    if (c) chips.push(c);
    // the words of a WBS-name mention are that scope, not also a name filter or an activity called the same
    if (c && c.ids) plain = plain.split(tok).join(' ');
  }
  for (const c of inferPlainEntities(project, plain, edit)) chips.push(c);
  // Building / zone location → AND name constraint (PlanLab disambiguation).
  const loc = parseLocationConstraint(message);
  if (loc) chips.push({ id: loc.token, label: loc.label, kind: 'name', location: true });
  return dedupeChips(chips);
}

/** Parse "in Building N" / "in Zone X" / "— zone A". Building N maps to zone letter (1→A). */
export function parseLocationConstraint(message) {
  const text = String(message || '');
  let m = text.match(/\bin\s+building\s+(\d+)\b/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 26) {
      const letter = String.fromCharCode(64 + n); // 1→A
      return { token: 'zone ' + letter.toLowerCase(), label: 'building ' + n + ' / zone ' + letter, building: n, zone: letter };
    }
  }
  m = text.match(/\bin\s+zone\s+([A-Za-z0-9]+)\b/i);
  if (m) return { token: 'zone ' + m[1].toLowerCase(), label: 'zone ' + m[1], zone: m[1] };
  m = text.match(/[—\-–]\s*zone\s+([A-Za-z0-9]+)\b/i);
  if (m) return { token: 'zone ' + m[1].toLowerCase(), label: 'zone ' + m[1], zone: m[1] };
  return null;
}

// ----------------------------------------------------------- filter
export function chipsToFilter(chips) {
  const f = { wbsIds: [], activityIds: [], resourceIds: [], nameContains: null, nameContainsAll: [], codeContains: [] };
  for (const c of chips) {
    if (c.kind === 'wbs') f.wbsIds.push(...(c.ids || [c.id]));
    else if (c.kind === 'resource') f.resourceIds.push(c.id);
    else if (c.kind === 'activity') f.activityIds.push(c.id);
    else if (c.kind === 'name') {
      if (c.location) f.nameContainsAll.push(c.id);
      else if (!f.nameContains) f.nameContains = c.id;
    }
    else if (c.kind === 'code') f.codeContains.push(c.id);
  }
  return f;
}

export function filterIsEmpty(f) {
  return !(f.wbsIds.length || f.activityIds.length || f.resourceIds.length || f.nameContains || (f.nameContainsAll || []).length || (f.codeContains || []).length);
}

export function filterActivities(project, f) {
  let list = project.activities;
  // Multiple WBS scopes are an OR group; the group remains ANDed with name,
  // resource, code-like, and explicit-activity filters.
  if (f.wbsIds.length) { const set = new Set(f.wbsIds.map(x => x.toLowerCase())); list = list.filter(a => a.wbs && set.has(a.wbs.toLowerCase())); }
  if (f.resourceIds.length) list = list.filter(a => f.resourceIds.some(r => (a.req || {})[r] > 0));
  if (f.nameContains) list = list.filter(a => inci(a.name, f.nameContains) || inci(a.id, f.nameContains));
  if ((f.nameContainsAll || []).length) {
    list = list.filter(a => f.nameContainsAll.every(tok => inci(a.name, tok) || inci(a.id, tok)));
  }
  if ((f.codeContains || []).length) {
    list = list.filter(a => f.codeContains.some(c =>
      inci(a.id, c) || inci(a.name, c) || inci(a.wbs || '', c) || softRootMatch(a.wbs || '', c)
      || (a.codes || []).some(code => eqi(code, c) || inci(code, c))
    ));
  }
  if (f.activityIds.length) {
    const set = new Set(f.activityIds.map(x => x.toLowerCase()));
    if (f.wbsIds.length || f.resourceIds.length || f.nameContains || (f.nameContainsAll || []).length || (f.codeContains || []).length) {
      list = list.filter(a => set.has(a.id.toLowerCase()));
    } else list = project.activities.filter(a => set.has(a.id.toLowerCase()));
  }
  return list;
}

// "every/all X" with a scope chip: drop lone activity ids so siblings aren't lost
const EVERY_CUES = /\b(every|each|all|any)\b/i;
export function impliesEvery(message) { return EVERY_CUES.test(message); }

export function coerceFilter(f, message, kind) {
  const every = impliesEvery(message) || kind === 'add_lag_after' || kind === 'add_lag_before';
  if (every && (f.wbsIds.length || f.resourceIds.length || f.nameContains || (f.nameContainsAll || []).length || (f.codeContains || []).length)) {
    return { ...f, activityIds: [] };
  }
  return f;
}

// ----------------------------------------------------------- intent parsing (regex port of intent.py)
function daysFrom(amount, unit) { return (unit || '').toLowerCase().startsWith('week') ? amount * 7 : amount; }

export function parseLagIntent(message) {
  const lower = message.toLowerCase();
  let m = lower.match(/(?:add|increase|set|put|insert)\s+(\d+(?:\.\d+)?)\s*(day|days|week|weeks)?\s*(?:of\s+)?lag\s+(after|before)\s+(?:every|each|all\s+)?/);
  if (!m) m = lower.match(/lag\s+(?:of\s+)?(\d+(?:\.\d+)?)\s*(day|days|week|weeks)?\s+(after|before)\s+(?:every|each|all\s+)?/);
  if (!m) m = lower.match(/(\d+(?:\.\d+)?)\s*(day|days|week|weeks)\s+lag\s+(after|before)\s+(?:every|each|all\s+)?/);
  // plain-language lag: "a 2 day gap after X", "3 days buffer before X"
  if (!m) m = lower.match(/(\d+(?:\.\d+)?)[\s-]*(day|days|week|weeks)?\s+(?:of\s+)?(?:gap|buffer|wait(?:ing)?(?:\s+time)?)\s+(after|before)\b/);
  if (!m) return null;
  const days = daysFrom(parseFloat(m[1]), m[2] || 'days');
  return { kind: m[3] === 'after' ? 'add_lag_after' : 'add_lag_before', value: days };
}

/** UX-03: duration factor of a productivity drop of pct % (duration = work / productivity), 4 decimals */
export const productivityFactor = (pct) => Math.round(10000 / (1 - pct / 100)) / 10000;
export function parseDurationIntent(message) {
  const lower = message.toLowerCase();
  // Productivity down N% means the same work takes longer: duration = work / productivity, so x 1 / (1 - N) (UX-03: 20% -> x 1.25, not x 1.2).
  let m = lower.match(/\bproductivity\b.+?\b(?:is\s+)?(?:down|drops?|falls?|decreases?|reduced)\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*%/);
  if (m && parseFloat(m[1]) < 100) return { kind: 'multiply_duration', value: productivityFactor(parseFloat(m[1])), source: 'productivity_down', pct: parseFloat(m[1]) };
  m = lower.match(/(?:reduce|decrease|shorten|cut|compress|crash|accelerate)\s+(?:the\s+)?duration\s+of\s+.+?\s+by\s+(\d+(?:\.\d+)?)\s*%/)
    || lower.match(/(?:reduce|decrease|shorten|cut|compress|crash|accelerate)\s+(?:the\s+)?duration\s+by\s+(\d+(?:\.\d+)?)\s*%/)
    || lower.match(/(?:reduce|decrease|shorten|cut|compress|crash|accelerate)\s+.+?\s+by\s+(\d+(?:\.\d+)?)\s*%/);
  if (m) return { kind: 'multiply_duration', value: Math.max(0, 1 - parseFloat(m[1]) / 100) };
  m = lower.match(/(?:add|increase)\s+(\d+(?:\.\d+)?)\s*%\s*(?:to\s+)?(?:the\s+)?duration/)
    || lower.match(/(?:increase|raise)\s+(?:the\s+)?duration\s+(?:of\s+.+?\s+)?by\s+(\d+(?:\.\d+)?)\s*%/);
  if (m) return { kind: 'multiply_duration', value: 1 + parseFloat(m[1]) / 100 };
  if (/\bhalve\b.+\bduration\b|\bduration\b.+\bhalve\b|\bhalf\b.+\bduration\b/.test(lower)) return { kind: 'multiply_duration', value: 0.5 };
  if (/\bdouble\b.+\bduration\b|\bduration\b.+\bdouble\b/.test(lower)) return { kind: 'multiply_duration', value: 2 };
  m = lower.match(/(?:multiply|scale)\s+(?:the\s+)?duration\s+(?:by\s+)?(\d+(?:\.\d+)?)/);
  if (m) return { kind: 'multiply_duration', value: parseFloat(m[1]) };
  m = lower.match(/(?:subtract|remove|cut)\s+(\d+(?:\.\d+)?)\s*(?:day|days)\s+(?:from\s+)?(?:the\s+)?duration/)
    || lower.match(/(?:reduce|decrease|shorten|compress|crash|pull\s+in)\s+(?:the\s+)?duration\s+(?:of\s+.+?\s+)?by\s+(\d+(?:\.\d+)?)\s*(?:day|days)/);
  if (m) return { kind: 'add_duration_days', value: -parseFloat(m[1]) };
  m = lower.match(/(?:add|increase)\s+(\d+(?:\.\d+)?)\s*(?:day|days)\s+(?:to\s+)?(?:the\s+)?duration/);
  if (m) return { kind: 'add_duration_days', value: parseFloat(m[1]) };
  m = lower.match(/set\s+(?:the\s+)?duration\s+(?:to\s+|of\s+)?(\d+(?:\.\d+)?)\s*(?:day|days)?/);
  if (m) return { kind: 'set_duration', value: parseFloat(m[1]) };
  return parsePlainDuration(lower);
}

// Everyday wording the PlanLab templates do not cover. Runs only after every
// canonical pattern missed, so template phrasing keeps its exact meaning.
const N = String.raw`(\d+(?:\.\d+)?)`;
const UNIT = String.raw`\s*(day|days|week|weeks)\b`;
const LONGER = new RegExp(String.raw`\b(?:extend|lengthen|prolong|stretch)\s+.+?\s+by\s+${N}${UNIT}|${N}${UNIT}\s+(?:longer|more)\b|${N}\s+(?:more|extra|additional)\s+(day|days|week|weeks)\b|\badd\s+${N}${UNIT}\s+to\b(?!\s+(?:the\s+)?(?:lag|start|finish))`);
const SHORTER = new RegExp(String.raw`\b(?:reduce|decrease|shorten|cut|compress|crash|accelerate|expedite|speed\s+up|pull\s+in)\s+.+?\s+by\s+${N}${UNIT}|\b(?:cut|take|knock|shave)\s+${N}${UNIT}\s+off\b|${N}${UNIT}\s+(?:shorter|less|fewer|quicker|faster|earlier)\b`);
const PCT_UP = new RegExp(String.raw`\b(?:extend|lengthen|prolong|stretch|increase)\s+.+?\s+by\s+${N}\s*%|${N}\s*%\s+(?:longer|slower|more\s+time)\b`);
const PCT_DOWN = new RegExp(String.raw`\b(?:speed\s+up|expedite)\s+.+?\s+by\s+${N}\s*%|${N}\s*%\s+(?:shorter|faster|quicker|less\s+time)\b`);
const SET_TO = new RegExp(String.raw`\b(?:set|change)\s+(?:the\s+)?duration\s+of\s+.+?\s+to\s+${N}|\b(?:should|will|must|to|make\s+\S+|let\s+\S+)\s+(?:only\s+)?(?:take|last)\s+${N}\s*(?:working\s+)?days?\b|\b(?:change|set|make)\s+.+?\s+(?:duration\s+)?(?:to|into)\s+${N}\s*(?:working\s+)?days?\s*[.!]?$`);
function parsePlainDuration(lower) {
  const num = (m) => { const i = m.findIndex((x, k) => k > 0 && x != null && /^\d/.test(x)); return { v: parseFloat(m[i]), unit: m[i + 1] }; };
  let m = lower.match(LONGER);
  if (m) { const { v, unit } = num(m); return { kind: 'add_duration_days', value: daysFrom(v, unit) }; }
  m = lower.match(SHORTER);
  if (m) { const { v, unit } = num(m); return { kind: 'add_duration_days', value: -daysFrom(v, unit) }; }
  m = lower.match(PCT_UP);
  if (m) return { kind: 'multiply_duration', value: 1 + num(m).v / 100 };
  m = lower.match(PCT_DOWN);
  if (m) return { kind: 'multiply_duration', value: Math.max(0, 1 - num(m).v / 100) };
  if (/\btwice\s+as\s+long\b/.test(lower)) return { kind: 'multiply_duration', value: 2 };
  if (/\bhalf\s+as\s+long\b/.test(lower)) return { kind: 'multiply_duration', value: 0.5 };
  m = lower.match(SET_TO);
  if (m) return { kind: 'set_duration', value: num(m).v };
  return null;
}

export function parseDelayIntent(message) {
  const lower = message.toLowerCase();
  let m = lower.match(/delay\s+.+?\s+by\s+(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
  if (m) return daysFrom(parseFloat(m[1]), m[2]);
  m = lower.match(/(?:push(?:\s+out)?|force)\s+(?:the\s+)?(?:start|finish)\s+(?:of\s+.+?\s+)?(?:by\s+)?(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
  if (m) return daysFrom(parseFloat(m[1]), m[2]);
  m = lower.match(/\b(?:push|move|shift|slip|postpone|defer|hold)\s+.+?\s+(?:back\s+|out\s+|later\s+)?(?:by|for)\s+(\d+(?:\.\d+)?)\s*(day|days|week|weeks)\b/);
  if (m) return daysFrom(parseFloat(m[1]), m[2]);
  m = lower.match(/(?:weather\s+)?(?:downtime|delay|hold|stoppage)\s+(?:of\s+)?(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
  if (m && (lower.includes('weather') || lower.includes('downtime'))) return daysFrom(parseFloat(m[1]), m[2]);
  m = lower.match(/(?:add|insert)\s+(\d+(?:\.\d+)?)\s*(day|days|week|weeks)\s+(?:of\s+)?(?:weather\s+)?(?:downtime|delay)/);
  if (m) return daysFrom(parseFloat(m[1]), m[2]);
  if (/\bweather\b.+\b(downtime|delay|hold|stoppage)\b/.test(lower) || /\bdowntime\b/.test(lower)) {
    m = lower.match(/(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
    return m ? daysFrom(parseFloat(m[1]), m[2]) : 5;
  }
  return null;
}

// ADM-002: date constraints by prompt. "Set #Envelope to start no earlier than day 40", "#A18 must finish on day 90",
// "make #A18 as late as possible", "remove the constraints from #Structure". The day is the grid day (day 0 = project start);
// the engine's primary constraint a.cstr = { type, day } is written, "remove" clears a.cstr and a.cstr2.
const CSTR_WORDS = [
  ['SNET', /start(?:s|ing)?\s+no\s+earlier\s+than|\bsnet\b/], ['SNLT', /start(?:s|ing)?\s+no\s+later\s+than|\bsnlt\b/],
  ['FNET', /finish(?:es|ing)?\s+no\s+earlier\s+than|\bfnet\b/], ['FNLT', /finish(?:es|ing)?\s+no\s+later\s+than|\bfnlt\b/],
  ['MSO', /must\s+start\s+on|\bmso\b/], ['MFO', /must\s+finish\s+on|\bmfo\b/], ['ALAP', /as\s+late\s+as\s+possible|\balap\b/],
  // FEAT-13: Indonesian wording, and a delay to a calendar date reads as start no earlier than that date
  ['SNET', /mulai\s+tidak\s+lebih\s+(?:awal|cepat)\s+dari|(?:delay|postpone|push|defer|tunda)\w*\s+.*?\b(?:to|until|till|sampai|hingga)\s+(?=\d|[a-z]+\s+\d)/], ['SNLT', /mulai\s+tidak\s+lebih\s+lambat\s+dari/],
  ['FNET', /selesai\s+tidak\s+lebih\s+(?:awal|cepat)\s+dari/], ['FNLT', /selesai\s+tidak\s+lebih\s+lambat\s+dari/],
  ['MSO', /harus\s+mulai\s+pada/], ['MFO', /harus\s+selesai\s+pada/],
];
// FEAT-13: calendar dates in the prompt (dd/mm/yyyy, yyyy-mm-dd, 15 Jan 2027, Jan 15 2027, 15 Januari 2027), converted with the project start (day 0)
const MONTHS = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4, may: 5, mei: 5, jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7, aug: 8, agu: 8, agt: 8, agustus: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, october: 10,
  nov: 11, november: 11, dec: 12, des: 12, desember: 12, december: 12 };
const MON = '(' + Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|') + ')\\.?';
const DATE_RES = [
  [new RegExp('\\b(\\d{4})-(\\d{1,2})-(\\d{1,2})\\b'), (m) => [+m[1], +m[2], +m[3]]],
  [new RegExp('\\b(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})\\b'), (m) => [+m[3], +m[2], +m[1]]],
  [new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+' + MON + '[\\s,-]+(\\d{4})\\b'), (m) => [+m[3], MONTHS[m[2]], +m[1]]],
  [new RegExp('\\b' + MON + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b'), (m) => [+m[3], MONTHS[m[1]], +m[2]]],
];
/** the first calendar date in a message -> { iso, utc } or null (an impossible date such as 31/02 is null) */
export function parseCalendarDate(message) {
  const lower = String(message || '').toLowerCase();
  for (const [re, f] of DATE_RES) {
    const m = lower.match(re); if (!m) continue;
    const [y, mo, d] = f(m), utc = Date.UTC(y, mo - 1, d), back = new Date(utc);
    if (!mo || back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    return { iso: back.toISOString().slice(0, 10), utc };
  }
  return null;
}
const startUtcOf = (startDate) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2024, 6, 15); }; // state/schedule.js startUTC
export const CSTR_TYPES = ['SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO', 'ALAP'];
const cstrLabel = (c) => (c && c.type ? (c.type === 'ALAP' ? 'ALAP' : c.type + ' day ' + c.day) : '');
const START_CSTR = ['SNET', 'SO', 'MSO']; // start constraints a delay_start on a start activity moves
export function parseConstraintIntent(message, ctx = {}) { // ctx.startDate: 'yyyy-mm-dd' of day 0 (the app's start date), for a calendar date in the prompt
  const lower = String(message).toLowerCase();
  if (/\b(?:remove|clear|delete|drop|hapus)\b.*\b(?:constraints?|batasan)\b/.test(lower)) return { cstr: null, label: '' };
  const hit = CSTR_WORDS.find(([, re]) => re.test(lower));
  if (!hit) return null;
  const grid = hit[0] === 'ALAP' ? [0, 0] : lower.match(/\b(?:day|hari)\s+(?:ke-?\s*)?(\d+)\b/);
  if (grid) { const cstr = { type: hit[0], day: +grid[1] }; return { cstr, label: cstrLabel(cstr) }; }
  const date = parseCalendarDate(lower);
  if (!date) return null;
  const cstr = { type: hit[0], day: Math.round((date.utc - startUtcOf(ctx.startDate)) / 86400000) };
  return { cstr, label: cstrLabel(cstr) + ' (' + date.iso + ')', date: date.iso };
}

export function detectIntent(message) {
  const w = wasmCoreDetectIntent(String(message || ''));
  if (w && typeof w === 'object' && typeof w.kind === 'string') return w;
  const lag = parseLagIntent(message);
  if (lag) return lag;
  const dur = parseDurationIntent(message);
  if (dur) return dur;
  const delay = parseDelayIntent(message);
  if (delay != null) return { kind: 'delay_start', value: delay };
  return { kind: 'unknown', value: 0 };
}

// ----------------------------------------------------------- crews ("Curing needs 2 laborers")
// Crew demand lives in a.req[resourceId] = units per day. Crew wording is
// parsed against the project's resources, so "2 days" never reads as a crew.
const crewKey = (s) => String(s).toLowerCase().replace(/labour/g, 'labor')
  .split(/\s+/).map(w => w.replace(/ies$/, 'y').replace(/s$/, '')).join(' ');

// Longest leading phrase (up to 3 words) of `words` that names a resource.
function leadingResource(project, words) {
  const toks = String(words || '').trim().split(/\s+/).slice(0, 3);
  for (let k = toks.length; k >= 1; k--) {
    const phrase = cleanToken(toks.slice(0, k).join(' ').replace(/^#/, ''));
    if (!phrase) continue;
    const r = project.resources.find(x => eqi(x.id, phrase) || crewKey(x.name) === crewKey(phrase));
    if (r) return { resource: r, used: toks.slice(0, k).join(' ') };
  }
  return null;
}

/** "X needs 2 laborers" / "assign 2 #LAB to X" / "release laborers from X" →
 *  { qty, resource, scopeText } with the crew words cut out of the scope. */
export function parseCrewIntent(project, message) {
  if (!project.resources || !project.resources.length) return null;
  const text = String(message || '');
  let m = text.match(/\b(?:needs?|requires?|uses?)\s+(\d+)\s+(?:x\s+)?(.+)$/i);
  if (m) {
    const hit = leadingResource(project, m[2]);
    if (hit) return { qty: parseInt(m[1], 10), resource: hit.resource, scopeText: text.slice(0, m.index) + ' ' + m[2].trim().slice(hit.used.length) };
  }
  m = text.match(/\b(?:assign|allocate|add|put)\s+(\d+)\s+(?:x\s+)?(.+?)\s+(?:to|on|onto)\s+(.+)$/i);
  if (m) {
    const hit = leadingResource(project, m[2]);
    if (hit && hit.used.length === m[2].trim().length) return { qty: parseInt(m[1], 10), resource: hit.resource, scopeText: m[3] };
  }
  m = text.match(/\b(?:unassign|release|remove)\s+(?:the\s+|all\s+)?(.+?)\s+from\s+(.+)$/i);
  if (m) {
    const hit = leadingResource(project, m[1]);
    if (hit && hit.used.length === m[1].trim().length) return { qty: 0, resource: hit.resource, scopeText: m[2] };
  }
  return null;
}

/** "… with 2 laborers" on a structural add → { req } or { error }. */
function crewForAdd(project, text) {
  const m = String(text).match(/\bwith\s+(\d+)\s+(?:x\s+)?(.+)$/i);
  const hit = m && leadingResource(project, m[2]);
  if (!hit) return { req: {} };
  const qty = parseInt(m[1], 10);
  if (qty > hit.resource.cap) return { error: `${hit.resource.name} capacity is ${hit.resource.cap} — cannot demand ${qty}.` };
  return { req: qty > 0 ? { [hit.resource.id]: qty } : {}, crewLabel: qty + ' ' + hit.resource.name };
}

// ----------------------------------------------------------- proposal building
function successorsOf(project, id) {
  return project.activities.filter(a => (a.preds || []).some(p => p.id === id));
}

// AIRL day grid is integer working days
const rnd = (v) => Math.max(0, Math.round(v));

export function buildEdits(project, targets, op) {
  const edits = [];
  if (op.kind === 'multiply_duration' || op.kind === 'add_duration_days' || op.kind === 'set_duration') {
    for (const a of targets) {
      if (a.dur <= 0 && op.kind === 'multiply_duration') continue; // milestones
      const before = a.dur;
      const after = op.kind === 'multiply_duration' ? rnd(before * op.value)
        : op.kind === 'add_duration_days' ? rnd(before + op.value) : rnd(op.value);
      if (after === before) continue;
      edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before, after });
    }
    return edits;
  }
  if (op.kind === 'add_lag_after') {
    for (const a of targets) for (const succ of successorsOf(project, a.id)) {
      for (const link of succ.preds) {
        if (link.id !== a.id) continue;
        const before = link.lag || 0, after = Math.round(before + op.value);
        if (before === after) continue;
        edits.push({ activityId: a.id, activityName: a.name, field: 'lag_after', before, after, relatedId: succ.id, relatedName: succ.name });
      }
    }
    return edits;
  }
  if (op.kind === 'add_lag_before' || op.kind === 'delay_start') {
    // delay_start: the AIRL engine has no start constraints — a delay is
    // expressed as extra lag on every incoming relationship
    for (const a of targets) for (const link of (a.preds || [])) {
      const before = link.lag || 0, after = Math.round(before + op.value);
      if (before === after) continue;
      const pred = project.activities.find(x => x.id === link.id);
      edits.push({ activityId: a.id, activityName: a.name, field: 'lag_before', before, after, relatedId: link.id, relatedName: pred ? pred.name : link.id });
    }
    if (op.kind === 'delay_start') { // a start activity (no predecessor, e.g. P6 "Mobilization" held by SNET): its start constraint moves by the delay; without one an SNET at the delayed start (its ES is day 0)
      for (const a of targets) {
        if ((a.preds || []).length || a.actStart != null || Math.round(op.value) === 0) continue;
        const c = a.cstr && START_CSTR.includes(a.cstr.type) ? a.cstr : null;
        if (a.cstr && !c) continue; // a finish or ALAP constraint: not a start to delay
        const cstr = c ? { ...c, day: c.day + Math.round(op.value) } : { type: 'SNET', day: Math.round(op.value) };
        edits.push({ activityId: a.id, activityName: a.name, field: 'constraint', before: cstrLabel(a.cstr) || 'none', after: cstrLabel(cstr), cstr, raw: true });
      }
    }
    return edits;
  }
  if (op.kind === 'set_constraint') {
    for (const a of targets) {
      const before = [a.cstr, a.cstr2].map(cstrLabel).filter(Boolean).join(' + ') || 'none', after = cstrLabel(op.cstr) || 'none';
      if (before === after) continue;
      edits.push({ activityId: a.id, activityName: a.name, field: 'constraint', before, after, cstr: op.cstr, raw: true });
    }
    return edits;
  }
  if (op.kind === 'set_resource') {
    for (const a of targets) {
      if (a.dur <= 0 && op.value > 0) continue; // milestones carry no crew
      const before = (a.req || {})[op.resourceId] || 0;
      if (before === op.value) continue;
      edits.push({ activityId: a.id, activityName: a.name, field: 'resource', before, after: op.value, relatedId: op.resourceId, relatedName: op.resourceName });
    }
    return edits;
  }
  return edits;
}

export function applyEdits(project, edits) {
  // clone activities + links, leave the rest shared (calendars rebuilt by caller)
  const acts = project.activities.map(a => ({
    ...a,
    preds: (a.preds || []).map(p => ({ ...p })),
    req: { ...a.req },
    codes: a.codes ? [...a.codes] : undefined,
  }));
  const byId = new Map(acts.map(a => [a.id, a]));
  for (const e of edits) {
    const a = byId.get(e.activityId);
    if (!a) continue;
    if (e.field === 'duration') a.dur = e.after;
    else if (e.field === 'lag_after') {
      const succ = byId.get(e.relatedId);
      if (succ) { const link = succ.preds.find(p => p.id === e.activityId); if (link) link.lag = e.after; }
    } else if (e.field === 'lag_before') {
      const link = a.preds.find(p => p.id === e.relatedId);
      if (link) link.lag = e.after;
    } else if (e.field === 'add_predecessor') {
      if (!a.preds.some(p => p.id === e.relatedId)) {
        a.preds.push({ id: e.relatedId, type: e.linkType || 'FS', lag: e.lag || 0 });
      }
    } else if (e.field === 'constraint') {
      if (e.cstr) a.cstr = { ...e.cstr }; else { delete a.cstr; delete a.cstr2; }
    } else if (e.field === 'resource') {
      if (e.after > 0) a.req[e.relatedId] = e.after;
      else delete a.req[e.relatedId];
    }
  }
  return { ...project, activities: acts };
}

// ----------------------------------------------------------- summary
export function buildSummary(kind, value, chips, targetCount, every, resourceName) {
  const hash = (list) => list.map(l => '#' + l).join(', ');
  const wbs = chips.filter(c => c.kind === 'wbs').map(c => c.label);
  const res = chips.filter(c => c.kind === 'resource').map(c => c.label);
  const names = chips.filter(c => c.kind === 'name').map(c => c.label);
  const acts = chips.filter(c => c.kind === 'activity').map(c => c.label);
  let scope;
  if (names.length && wbs.length) scope = `all ${hash(names)} activities within ${hash(wbs)}`;
  else if (names.length) scope = `all ${hash(names)} activities`;
  else if (res.length && wbs.length) scope = `all activities using ${hash(res)} within ${hash(wbs)}`;
  else if (res.length) scope = `all activities using ${hash(res)}`;
  else if (wbs.length) scope = `activities within ${hash(wbs)}`;
  else if (acts.length) scope = `${hash(acts)}`;
  else scope = every ? 'every matching activity' : 'the matching activities';

  if (kind === 'multiply_duration') {
    const pct = (value - 1) * 100;
    return pct < 0
      ? `I will reduce the duration of ${scope} by ${Math.abs(pct).toFixed(0)}% (×${value}).`
      : `I will add ${pct.toFixed(0)}% to the duration of ${scope}.`;
  }
  if (kind === 'add_duration_days') {
    return value < 0
      ? `I will subtract ${Math.abs(value)} days from the duration of ${scope}.`
      : `I will add ${value} days to the duration of ${scope}.`;
  }
  if (kind === 'set_duration') return `I will set the duration of ${scope} to ${value} days.`;
  if (kind === 'delay_start') return `I will delay ${scope} by ${value} days (as lag on each incoming relationship — the AIRL grid has no start constraints).`;
  if (kind === 'add_lag_after') return `I will add ${value} days lag after ${scope} on each outgoing relationship (${targetCount} activities).`;
  if (kind === 'add_lag_before') return `I will add ${value} days lag before ${scope} on each incoming relationship (${targetCount} activities).`;
  if (kind === 'set_constraint') return resourceName ? `I will set the constraint ${resourceName} on ${scope}.` : `I will remove the date constraints from ${scope}.`;
  if (kind === 'set_resource') {
    return value > 0
      ? `I will set the ${resourceName} demand of ${scope} to ${value} per day.`
      : `I will release ${resourceName} from ${scope}.`;
  }
  return `Edit ${scope}.`;
}

// ----------------------------------------------------------- full resolution
let seq = 0;
export const EDIT_OPS = ['multiply_duration', 'add_duration_days', 'set_duration', 'delay_start', 'add_lag_after', 'add_lag_before', 'set_resource'];

// opOverride = { kind, value, resourceId? } from a model's tool call. It is
// used only when the rule parser finds no operation in the message, so the
// wording always wins over the model.
export function resolveEditIntent(project, rawMessage, filtOverride, opOverride, ctx = {}) { // ctx.startDate: day 0 for calendar dates (FEAT-13)
  const message = expandShorthand(normalizeMessage(rawMessage, project)); // P5 shorthand; autoresearch rewrites (synonyms, ID, abbreviations); identity at baseline
  let crew = parseCrewIntent(project, message);
  let cons = crew ? null : parseConstraintIntent(message, ctx);
  let { kind, value, source, pct: prodPct } = crew ? { kind: 'set_resource', value: crew.qty } : cons ? { kind: 'set_constraint', value: cons.cstr ? cons.cstr.day : 0 } : detectIntent(message);
  if (kind === 'unknown' && opOverride && EDIT_OPS.includes(opOverride.kind) && Number.isFinite(opOverride.value)) {
    ({ kind, value } = opOverride);
    if (kind === 'set_resource') {
      const r = project.resources.find(x => eqi(x.id, opOverride.resourceId || ''));
      if (!r) return { kind: 'unknown', ok: false };
      crew = { qty: Math.max(0, Math.round(value)), resource: r, scopeText: message };
      value = crew.qty;
    }
  }
  if (kind === 'unknown' && opOverride && opOverride.kind === 'set_constraint' && opOverride.cstr && CSTR_TYPES.includes(opOverride.cstr.type) && Number.isFinite(opOverride.cstr.day)) { // FEAT-14: the model's set_constraint op
    cons = { cstr: { type: opOverride.cstr.type, day: Math.round(opOverride.cstr.day) }, label: cstrLabel(opOverride.cstr) + (opOverride.date ? ' (' + opOverride.date + ')' : ''), date: opOverride.date || null };
    kind = 'set_constraint'; value = cons.cstr.day;
  }
  if (kind === 'unknown') return { kind, ok: false };
  // the crew words name the resource being set, not the scope
  const chips = collectChips(project, crew ? crew.scopeText : message, true);
  let filt = filtOverride || chipsToFilter(chips);
  filt = coerceFilter(filt, message, kind);
  const every = impliesEvery(message) || kind === 'add_lag_after' || kind === 'add_lag_before';
  const targets = filterIsEmpty(filt) ? [] : filterActivities(project, filt);
  const warnings = [];
  if (filterIsEmpty(filt)) warnings.push('Empty scope — name a WBS phase, crew, or activity (use #).');
  else if (!targets.length) warnings.push('The scope matched zero activities.');
  if (cons && cons.date && cons.cstr) { // FEAT-13: a date before day 0, or a non-working day on the calendar of a matched activity
    const t = cons.cstr.day, offCal = targets.filter(a => { const c = (project.calendars || {})[a.cal || project.defaultCal]; return c && c.isWork && t >= 0 && t < c.isWork.length && !c.isWork[t]; });
    if (t < 0) warnings.push(`${cons.date} is before the project start (day 0); the constraint would sit on day ${t}.`);
    else if (offCal.length) warnings.push(`${cons.date} (day ${t}) is not a working day on the calendar of ${offCal.slice(0, 3).map(a => a.id).join(', ')}${offCal.length > 3 ? ' and ' + (offCal.length - 3) + ' more' : ''}; the engine moves the date to the next working day.`);
  }
  const overCap = crew && crew.qty > crew.resource.cap;
  if (overCap) warnings.push(`${crew.resource.name} capacity is ${crew.resource.cap} — a demand of ${crew.qty} can never be scheduled.`);
  const op = crew ? { kind, value, resourceId: crew.resource.id, resourceName: crew.resource.name } : { kind, value, cstr: cons && cons.cstr };
  const clarify = targets.length ? clarifyReason({ raw: rawMessage, message, kind, value, chips, targets, project }) : ''; // autoresearch guard: a question beats a wrong edit
  if (clarify) warnings.push(clarify);
  const edits = targets.length && !overCap && !clarify ? buildEdits(project, targets, op) : [];
  if (targets.length && !edits.length && !overCap && !clarify) {
    warnings.push(kind === 'add_lag_after'
      ? 'No outgoing relationships on the matched activities — nothing to lag.'
      : kind === 'add_lag_before' || kind === 'delay_start'
        ? 'No incoming relationships on the matched activities — nothing to change.'
        : 'The operation changes nothing (values already equal).');
  }
  const summary = buildSummary(kind, value, chips, targets.length, every, crew ? crew.resource.name : cons && cons.label);
  const matches = [];
  for (const c of chips) {
    const sub = filterActivities(project, chipsToFilter([c]));
    matches.push({ label: c.kind === 'code' || c.kind === 'wbs' || c.kind === 'activity' ? (c.kind === 'activity' ? c.id : '#' + String(c.ids ? c.label : c.id).toLowerCase()) : String(c.label || c.id).toLowerCase(), count: c.kind === 'code' || c.kind === 'name' ? sub.length : Math.max(1, sub.length), ids: sub.map(a => a.id) });
  }
  if (!matches.length && targets.length) {
    const nameChip = chips.find(c => c.kind === 'name');
    matches.push({ label: nameChip ? String(nameChip.id).toLowerCase() : 'scope', count: targets.length, ids: targets.map(a => a.id) });
  }
  const codeChip = chips.find(c => c.kind === 'code');
  const nameChip = chips.find(c => c.kind === 'name');
  let narrative = summary;
  if (codeChip && kind === 'multiply_duration') {
    const pct = Math.abs(Math.round((value - 1) * 100));
    narrative = codeIdentified(codeChip.id, targets.length) + '\n' + (value < 1 ? reducePctLine('this activity', pct) : `I will increase the duration of all activities associated with the #${codeChip.id} code by ${pct}%.`);
  } else if (nameChip && kind === 'multiply_duration' && value > 1) {
    const pct = Math.round((value - 1) * 100);
    narrative = bulkFindName(nameChip.id, targets.length) + '\n' + bulkIncreasePct(nameChip.id, targets.length, pct);
  } else if (kind === 'multiply_duration' && value < 1) {
    const pct = Math.round((1 - value) * 100);
    narrative = reducePctLine(summary.replace(/^I will reduce the duration of | by .+$/g, '') || 'the matching activities', pct);
  }
  if (source === 'productivity_down') narrative = `Productivity −${prodPct}% ⇒ duration ×${value} (duration = work ÷ productivity).\n` + narrative; // UX-03: the step trace says the mapping
  const scenarioName = scenarioNameFrom(message, { fallback: 'Agent edits' });
  return {
    kind, value, ok: edits.length > 0, chips, filter: filt, warnings, summary: narrative,
    matches, scenarioName,
    targets: targets.map(a => a.id),
    proposal: edits.length ? {
      id: 'p' + (++seq) + '-' + Date.now(), status: 'pending', summary: narrative, kind, value, edits, chips,
      matches, scenarioName, editCount: edits.length,
    } : null,
  };
}

// ----------------------------------------------------------- structural edits
// add/remove activities from chat — the piece the Python backend classified
// (add-activity-between) but never applied. Deterministic and reviewable like
// every other proposal.
function nextActivityIds(project, count) {
  const prefix = /^[A-Za-z]+/.exec(project.activities[0]?.id || '')?.[0] || 'A';
  let n = project.activities.length + 1;
  const ids = new Set(project.activities.map(x => x.id.toUpperCase()));
  const out = [];
  while (out.length < count) {
    const id = prefix + n++;
    if (!ids.has(id.toUpperCase())) { ids.add(id.toUpperCase()); out.push(id); }
  }
  return out;
}

function zoneTokenFromName(name) {
  const m = String(name || '').match(/\bzone\s*([A-Za-z0-9]+)/i);
  return m ? m[1].toLowerCase() : null;
}

function softRootMatch(wbs, root) {
  if (!root) return true;
  if (inci(wbs, root) || eqi(wbs, root)) return true;
  // PlanLab says "#Construction"; AIRL construction demo uses Groundworks & foundations.
  if (/construct/i.test(root) && /ground|found|construct/i.test(wbs)) return true;
  return false;
}

function parseMultiStructural(project, text) {
  const lower = text.toLowerCase();
  if (!/\b(?:add|insert|create)\b/.test(lower) || !/\bactivity\b/.test(lower) || !/\b(?:each|every)\b/.test(lower) || !/\bbetween\b/.test(lower)) return null;
  const nameM = text.match(/activity\s+(?:called\s+|named\s+)?["']([^"']+)["']/i);
  const anchors = text.match(/between\s+["']([^"']+)["']\s+and\s+["']([^"']+)["']/i);
  const durM = text.match(/(?:it\s+takes|of|for)\s+(\d+(?:\.\d+)?)\s*(?:day|days|d)\b/i)
    || text.match(/(\d+(?:\.\d+)?)[\s-]*(?:day|days|d)\s+activity/i);
  if (!nameM || !anchors) return null;
  // PlanLab heroBanner: "each child of the WBS #Construction"
  const childRootM = text.match(/each\s+child\s+of\s+(?:the\s+)?(?:WBS\s+)?#(?:"([^"]+)"|([A-Za-z0-9][\w&./-]*))/i);
  const rootM = childRootM
    || text.match(/(?:in|of)\s+(?:the\s+)?(?:WBS\s+)?#(?:"([^"]+)"|([A-Za-z0-9][\w&./-]*))/i)
    || text.match(/(?:in|of)\s+(?:the\s+)?(?:WBS\s+)?([A-Za-z][\w&./ -]{1,40}?)(?=\s*[.!]|\s+it\s+takes|\s+between|\s*$)/i);
  const root = cleanToken((rootM && (rootM[1] || rootM[2])) || '');
  const name = nameM[1].trim();
  const dur = Math.max(0, Math.round(parseFloat(durM?.[1] || '5')));
  const beforeName = anchors[1].trim(), afterName = anchors[2].trim();
  const wantZone = /\bzone/.test(lower);
  const wantChild = !!childRootM || /\beach\s+child\b/.test(lower);
  const distinct = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  let groups = distinct.filter(w => /zone/i.test(w) && softRootMatch(w, root));
  if (!groups.length) groups = distinct.filter(w => /zone/i.test(w));
  let nameZoneGroups = null;
  if (!groups.length && (wantZone || wantChild)) {
    let pool = project.activities;
    if (root) {
      const rooted = pool.filter(a => a.wbs && softRootMatch(a.wbs, root));
      if (rooted.length) pool = rooted;
    }
    const byZone = new Map();
    for (const a of pool) {
      const z = zoneTokenFromName(a.name);
      if (!z) continue;
      if (!byZone.has(z)) byZone.set(z, []);
      byZone.get(z).push(a);
    }
    if (byZone.size) {
      nameZoneGroups = [...byZone.entries()].map(([z, acts]) => ({
        key: 'zone ' + z,
        wbs: acts[0].wbs || ('zone ' + z),
        acts,
      }));
    } else if (wantChild && root) {
      // Flat WBS: treat the soft-matched phase as one "child" if both anchors exist;
      // if multiple activities share the same anchor name pattern under the phase,
      // pair by order (before[i] with after[i]).
      const inRoot = pool.filter(a => a.wbs && softRootMatch(a.wbs, root));
      const befores = inRoot.filter(a => inci(a.name, beforeName) || eqi(a.name, beforeName));
      const afters = inRoot.filter(a => inci(a.name, afterName) || eqi(a.name, afterName));
      if (befores.length && afters.length) {
        const n = Math.min(befores.length, afters.length);
        nameZoneGroups = [];
        for (let i = 0; i < n; i++) {
          nameZoneGroups.push({
            key: befores[i].wbs + ' #' + (i + 1),
            wbs: befores[i].wbs,
            acts: [befores[i], afters[i]],
            aId: befores[i].id,
            bId: afters[i].id,
          });
        }
      }
    }
  }
  if (!groups.length && !nameZoneGroups && root) groups = distinct.filter(w => softRootMatch(w, root) && !eqi(w, root));
  if (!groups.length && !nameZoneGroups && root) {
    // Last resort: single soft-matched WBS as one group
    const hit = distinct.filter(w => softRootMatch(w, root));
    if (hit.length) groups = hit;
  }
  const found = [], skipped = [];
  if (nameZoneGroups && nameZoneGroups.length) {
    for (const g of nameZoneGroups) {
      if (g.aId && g.bId) {
        found.push({ wbs: g.wbs, aId: g.aId, bId: g.bId });
        continue;
      }
      const findAnchor = n => g.acts.find(a => eqi(a.name, n)) || g.acts.find(a => inci(a.name, n));
      const a = findAnchor(beforeName), b = findAnchor(afterName);
      if (!a || !b) skipped.push({ wbs: g.key, missing: [!a ? beforeName : null, !b ? afterName : null].filter(Boolean) });
      else found.push({ wbs: a.wbs || g.wbs, aId: a.id, bId: b.id });
    }
  } else {
    for (const wbs of groups) {
      const inGroup = project.activities.filter(a => a.wbs === wbs);
      const findAnchor = n => inGroup.find(a => eqi(a.name, n)) || inGroup.find(a => inci(a.name, n));
      const a = findAnchor(beforeName), b = findAnchor(afterName);
      if (!a || !b) skipped.push({ wbs, missing: [!a ? beforeName : null, !b ? afterName : null].filter(Boolean) });
      else found.push({ wbs, aId: a.id, bId: b.id });
    }
  }
  if (!groups.length && !(nameZoneGroups && nameZoneGroups.length)) {
    return { type: 'add_multi', error: `No repeated WBS children${root ? ` under "${root}"` : ''} were found.` };
  }
  if (!found.length) return { type: 'add_multi', error: `No group contains both "${beforeName}" and "${afterName}".` };
  const ids = nextActivityIds(project, found.length);
  const scenarioName = scenarioNameFrom(text, { name, dur });
  return {
    type: 'add_multi', name, dur, root, beforeName, afterName, skipped, scenarioName, wantChild,
    items: found.map((g, i) => ({ ...g, newId: ids[i], name, dur })),
  };
}

function parseAddAnchor(text) {
  // after|before|between #tok / "tok" [and #tok2], optional trailing "activities" / "activity code"
  const m = text.match(/\b(after|before|between)\s+(?:#"([^"]+)"|#'([^']+)'|#([A-Za-z0-9][\w&./-]*)|([A-Za-z][\w&./-]*))(?:\s+(?:activit(?:y|ies)|activity\s+codes?))?(?:\s+and\s+(?:#"([^"]+)"|#'([^']+)'|#([A-Za-z0-9][\w&./-]*)|([A-Za-z][\w&./-]*)))?/i);
  if (!m) return null;
  return {
    mode: m[1].toLowerCase(),
    aTok: m[2] || m[3] || m[4] || m[5],
    bTok: m[6] || m[7] || m[8] || m[9] || null,
  };
}

function parseAddNameDur(text) {
  const durM = text.match(/(?:of|for|takes?)\s+(\d+(?:\.\d+)?)\s*(?:day|days|d)\b/i)
    || text.match(/(\d+(?:\.\d+)?)[\s-]*(?:day|days|d)\s+(?:activity\b|after\b|before\b|between\b)/i)
    || text.match(/\bactivity\s+(\d+(?:\.\d+)?)\s*(?:day|days|d)\b/i)
    || text.match(/(\d+(?:\.\d+)?)\s*(?:day|days|d)\s+after\b/i);
  const dur = Math.max(0, Math.round(parseFloat(durM?.[1] || '5')));
  let name = null;
  const q = text.match(/activity\s+(?:called\s+|named\s+)?["']([^"']+)["']/i)
    || text.match(/["']([^"']+)["']\s+(?:of|for)\s+\d+/i)
    || text.match(/(?:add|insert|create)\s+(?:a\s+|an\s+|new\s+)?activity\s+["']([^"']+)["']/i);
  if (q) name = q[1].trim();
  if (!name) {
    // "add inspection activity 5 days after …" / "add a 5 day inspection activity after …"
    const bare = text.match(/(?:add|insert|create)\s+(?:a\s+|an\s+|new\s+)?(?:\d+(?:\.\d+)?[\s-]*(?:day|days|d)\s+)?([A-Za-z][\w\s-]{0,40}?)\s+activity\b/i);
    if (bare) {
      const cand = bare[1].trim().replace(/\s+/g, ' ');
      if (cand && !/^(?:new|a|an|the)$/i.test(cand)) name = cand.replace(/\b\w/g, ch => ch.toUpperCase());
    }
  }
  return { name: name || 'New activity', dur };
}

// ----------------------------------------------------------- named crews (F51): "make the concrete crew 5 laborers"
// A crew of the project's F51 store / Spider source (readCrews), not an activity's demand: the change is crews.setCrew, shown as a change list.
const CREW_VERB = /^\s*(?:please\s+|tolong\s+)?(?:make|set|change|update|put|ubah|jadikan|atur|ganti|buat(?:kan)?)\b/i;
const CREW_WORD = /\b(?:crew|kru|regu|tim|team)\b/i;
const nameKey = (s) => crewKey(String(s).replace(/\bcrew\b/gi, '')).trim();
function parseCrewEdit(project, message) {
  const text = String(message || '').trim();
  if (!CREW_VERB.test(text) || !project.resources || !project.resources.length) return null;
  const crews = readCrews(project); if (!crews.length) return null;
  const hash = [...text.matchAll(/#(?:"([^"]+)"|([A-Za-z0-9][\w&./-]*))/g)].map(m => m[1] || m[2]);
  const lower = text.toLowerCase();
  const words = lower.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/);
  const named = (c) => words.includes(c.code.toLowerCase()) || (nameKey(c.name) && nameKey(c.name).split(' ').every(w => words.some(x => crewKey(x) === w)));
  const crew = crews.find(c => hash.some(h => eqi(h, c.code) || nameKey(h) === nameKey(c.name))) || (CREW_WORD.test(text) ? crews.find(named) : null);
  if (!crew) return null;
  const m = text.match(/(?:^|\s)(\d+)\s+(?:x\s+)?([A-Za-z][A-Za-z ]*?)\s*[.!?]*$/);
  if (!m || /^(?:days?|d|wd|weeks?|hari|minggu|percent)\b/i.test(m[2]) || /%\s*$/.test(text.slice(0, m.index + 1 + m[1].length))) return null;
  const units = parseInt(m[1], 10), phrase = m[2].trim();
  const r = project.resources.find(x => eqi(x.id, phrase) || crewKey(x.name) === crewKey(phrase));
  const base = { type: 'crew', crew: crew.code, crewName: crew.name };
  if (!r) return { ...base, error: `The ${crew.name} (${crew.code}) has no member called "${phrase}". Its members: ${crew.members.map(x => x.name).join(', ')}.` };
  if (units > r.cap) return { ...base, error: `${r.name} capacity is ${r.cap} — a ${crew.name} of ${units} can never be scheduled.` };
  if (!(units > 0)) return { ...base, error: `Say how many ${r.name} the ${crew.name} should have (1 or more); to take them out, edit the crew in the Crews window.` };
  const old = crew.members.find(x => x.kind === 'R' && x.code === r.id);
  if (old && old.units === units) return { ...base, error: `The ${crew.name} already has ${units} ${r.name}.` };
  const members = old ? crew.members.map(x => (x === old ? { ...x, units } : x)) : [...crew.members, { kind: 'R', code: r.id, units, load: 100 }];
  return { ...base, member: r.id, memberName: r.name, units, was: old ? old.units : 0, members: members.map(({ kind, code, units: u, load }) => ({ kind, code, units: u, load })) };
}
const startedIds = (project) => project.activities.filter(a => a.status === 'Active' || a.status === 'Complete').map(a => a.id);
function crewProposal(project, parsed) {
  const crew = readCrews(project).find(c => c.code === parsed.crew), started = new Set(startedIds(project));
  const frozen = crew.usedBy.filter(a => started.has(a)), changed = crew.usedBy.filter(a => !started.has(a));
  const cl = crewChangeList(project, parsed.crew, parsed.members, { only: new Set(changed) });
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const rows = [{ key: 'c-crew', name: parsed.crew + ' ' + parsed.crewName, field: 'crew members', before: parsed.memberName + ' ' + parsed.was, after: parsed.memberName + ' ' + parsed.units }];
  for (const r of cl.rows) rows.push({ key: 'c-' + r.act, activityId: r.act, name: r.act + ' ' + (byId.get(r.act) || {}).name, field: 'crew · ' + parsed.crew + ' · ' + parsed.memberName, before: String(r.before[parsed.member] || 0), after: String(r.after[parsed.member] || 0) });
  const summary = `I will change the ${parsed.crewName} (${parsed.crew}): ${parsed.memberName} ${parsed.was} → ${parsed.units} per crew, on ${changed.length} activit${changed.length === 1 ? 'y' : 'ies'}.`
    + (frozen.length ? ` ${frozen.join(', ')} ${frozen.length === 1 ? 'has' : 'have'} already started and keep${frozen.length === 1 ? 's' : ''} the old members.` : '');
  return { structural: { ...parsed, started: [...started] }, rows, matches: [{ label: '#' + parsed.crew.toLowerCase(), count: changed.length, ids: changed }], scenarioName: `Crew ${parsed.crew} ${parsed.memberName} ${parsed.units}`, summary };
}

export function parseStructural(project, message) {
  const ce = parseCrewEdit(project, message);
  if (ce) return ce;
  const s = parseStructuralShape(project, message);
  if (!s || s.error || s.type === 'remove') return s;
  const crew = crewForAdd(project, message);
  if (crew.error) return { type: 'add', error: crew.error };
  return crew.crewLabel ? { ...s, req: crew.req, crewLabel: crew.crewLabel } : s;
}

function parseStructuralShape(project, message) {
  const text = message.trim();
  const lower = text.toLowerCase();

  // remove/delete activity #A12 | "name"
  let m = text.match(/(?:remove|delete|drop)\s+(?:the\s+)?activity\s+(?:#?"([^"]+)"|#?([A-Za-z0-9][\w-]*))/i);
  if (!m && /^(?:remove|delete|drop)\s+#/i.test(text)) m = text.match(/(?:remove|delete|drop)\s+(?:#"([^"]+)"|#([A-Za-z0-9][\w-]*))/i);
  if (m) {
    const tok = m[1] || m[2];
    const c = resolveMention(project, tok);
    if (c && c.kind === 'activity') return { type: 'remove', id: c.id };
    return { type: 'remove', id: null, error: `No activity matches "${tok}".` };
  }

  const multi = parseMultiStructural(project, text);
  if (multi) return multi;

  // add/insert/create … activity … after|before|between #scope
  // Supports soft activity-codes (#drainage) and PlanLab-ish wordings.
  if (!/\b(?:add|insert|create)\b/.test(lower) || !/\bactivity\b/.test(lower)) return null;
  if (parseLagIntent(text)) return null; // "Add 3 days lag after every #Piling activity" edits a lag, it adds no activity
  const anchors = parseAddAnchor(text);
  if (!anchors) {
    // Legacy exact form — keep helpful error when intent is clear
    if (/\b(after|before|between)\b/.test(lower)) {
      return { type: 'add', error: 'Say it like: Add a new activity "Inspection" of 5 days after #drainage — or … between #A9 and #A12.' };
    }
    return null;
  }
  const { name, dur } = parseAddNameDur(text);
  const { mode, aTok, bTok } = anchors;
  const aRes = activitiesForAnchor(project, aTok);
  if (!aRes.acts.length) return { type: 'add', error: `No activity matches "${aTok}".` };

  if (mode === 'between') {
    if (!bTok) return { type: 'add', error: 'Between needs two anchors: … between #A9 and #A12.' };
    const bRes = activitiesForAnchor(project, bTok);
    if (!bRes.acts.length) return { type: 'add', error: `No activity matches "${bTok}".` };
    if (aRes.acts.length === 1 && bRes.acts.length === 1) {
      return { type: 'add', name, dur, mode, aId: aRes.acts[0].id, bId: bRes.acts[0].id };
    }
    return { type: 'add', error: 'Between with activity-code scopes needs a single pair — use #A9 and #A12, or each-child WBS wording.' };
  }

  // Single activity id / unique name → classic one-row add
  if (aRes.acts.length === 1) {
    return { type: 'add', name, dur, mode, aId: aRes.acts[0].id, bId: null };
  }

  // Soft code / name scope with many hits → one insert after (or before) each match
  const ids = nextActivityIds(project, aRes.acts.length);
  const scenarioName = scenarioNameFrom(text, { name, dur });
  return {
    type: 'add_multi',
    mode, // 'after' | 'before'
    name, dur,
    root: aTok,
    beforeName: aTok,
    afterName: mode === 'after' ? name : aTok,
    scenarioName,
    skipped: [],
    items: aRes.acts.map((a, i) => ({
      wbs: a.wbs || '',
      aId: a.id,
      bId: null,
      newId: ids[i],
      name,
      dur,
    })),
  };
}

export function nextActivityId(project) {
  return nextActivityIds(project, 1)[0];
}

export function buildStructuralProposal(project, parsed) {
  if (parsed.type === 'crew') return crewProposal(project, parsed);
  const sp = buildStructuralRows(project, parsed);
  if (!parsed.crewLabel) return sp;
  return {
    ...sp,
    rows: sp.rows.map(r => r.field === 'added' ? { ...r, after: r.after + ' · ' + parsed.crewLabel } : r),
    summary: sp.summary + ` Crew: ${parsed.crewLabel} per day.`,
  };
}

function buildStructuralRows(project, parsed) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  if (parsed.type === 'add_multi') {
    const rows = [];
    const mode = parsed.mode || 'between';
    for (const it of parsed.items) {
      const a = byId.get(it.aId);
      if (mode === 'after' || !it.bId) {
        rows.push({ key: 'm-add-' + it.newId, name: it.newId + ' ' + it.name + (it.wbs ? ' · ' + it.wbs : ''), field: 'added', before: '—', after: it.dur + 'd, after ' + it.aId });
      } else if (mode === 'before') {
        rows.push({ key: 'm-add-' + it.newId, name: it.newId + ' ' + it.name + (it.wbs ? ' · ' + it.wbs : ''), field: 'added', before: '—', after: it.dur + 'd, before ' + it.aId });
        if (a) {
          rows.push({ key: 'm-link-' + it.newId, name: a.id + ' ' + a.name, field: 'predecessors', before: a.preds.map(p => p.id).join(', ') || '—', after: [...a.preds.map(p => p.id), it.newId].join(', ') });
        }
      } else {
        const b = byId.get(it.bId);
        const keep = b.preds.filter(p => p.id !== it.aId).map(p => p.id);
        rows.push({ key: 'm-add-' + it.newId, name: it.newId + ' ' + it.name + ' · ' + it.wbs, field: 'added', before: '—', after: it.dur + 'd, after ' + it.aId });
        rows.push({ key: 'm-link-' + it.newId, name: b.id + ' ' + b.name + ' · ' + it.wbs, field: 'predecessors', before: b.preds.map(p => p.id).join(', ') || '—', after: [...keep, it.newId].join(', ') || it.newId });
      }
    }
    for (const skip of parsed.skipped || []) rows.push({ key: 'm-skip-' + skip.wbs, name: skip.wbs, field: 'warning', before: 'missing anchor', after: 'skipped: ' + skip.missing.join(' + ') });
    const matches = mode === 'between'
      ? [
          { label: parsed.beforeName, count: parsed.items.length, ids: parsed.items.map(it => it.aId).filter(Boolean) },
          { label: parsed.afterName, count: parsed.items.length, ids: parsed.items.map(it => it.bId).filter(Boolean) },
        ]
      : [{ label: '#' + String(parsed.root || parsed.beforeName || '').toLowerCase(), count: parsed.items.length, ids: parsed.items.map(it => it.aId).filter(Boolean) }];
    if (parsed.root && mode === 'between') matches.unshift({ label: '#' + parsed.root.toLowerCase(), count: 1 });
    const summary = mode === 'between'
      ? (addMultiPrereqWording(parsed.beforeName, parsed.name, parsed.afterName)
        + '\n' + addMultiZoneWording(parsed.name, parsed.root || 'Construction', parsed.dur, parsed.beforeName, parsed.afterName))
      : `I will add "${parsed.name}" (${parsed.dur}d) ${mode} each of ${parsed.items.length} activit${parsed.items.length === 1 ? 'y' : 'ies'} matching #${parsed.root || parsed.beforeName}.`;
    return {
      structural: { ...parsed, scenarioName: parsed.scenarioName || scenarioNameFrom('', { name: parsed.name, dur: parsed.dur }) },
      rows,
      matches,
      scenarioName: parsed.scenarioName || scenarioNameFrom('', { name: parsed.name, dur: parsed.dur }),
      summary,
    };
  }
  if (parsed.type === 'remove') {
    const act = byId.get(parsed.id);
    const succs = project.activities.filter(x => (x.preds || []).some(p => p.id === act.id));
    const rows = [{ key: 'r0', name: act.id + ' ' + act.name, field: 'removed', before: act.dur + 'd', after: '—' }];
    for (const s of succs) {
      const keep = s.preds.filter(p => p.id !== act.id).map(p => p.id);
      const bridged = [...new Set([...keep, ...act.preds.map(p => p.id)])];
      rows.push({ key: 'r' + s.id, name: s.id + ' ' + s.name, field: 'predecessors', before: s.preds.map(p => p.id).join(', ') || '—', after: bridged.join(', ') || '—' });
    }
    return {
      structural: parsed, rows,
      summary: `I will remove ${act.id} ${act.name} and bridge its ${succs.length} successor link(s) to its predecessors, so the chain stays connected.`,
    };
  }
  // add
  const newId = nextActivityId(project);
  const a = byId.get(parsed.aId);
  const b = parsed.bId ? byId.get(parsed.bId) : null;
  const rows = [];
  let summary;
  if (parsed.mode === 'between') {
    rows.push({ key: 'n0', name: newId + ' ' + parsed.name, field: 'added', before: '—', after: parsed.dur + 'd, after ' + a.id });
    const keep = b.preds.filter(p => p.id !== a.id).map(p => p.id);
    rows.push({ key: 'n1', name: b.id + ' ' + b.name, field: 'predecessors', before: b.preds.map(p => p.id).join(', ') || '—', after: [...keep, newId].join(', ') });
    summary = `I will insert ${newId} "${parsed.name}" (${parsed.dur}d) between ${a.id} and ${b.id}: it follows ${a.id}, and ${b.id} now waits for it.`;
  } else if (parsed.mode === 'after') {
    rows.push({ key: 'n0', name: newId + ' ' + parsed.name, field: 'added', before: '—', after: parsed.dur + 'd, after ' + a.id });
    summary = `I will add ${newId} "${parsed.name}" (${parsed.dur}d) after ${a.id}. No successors are re-pointed — say "between" to splice into a chain.`;
  } else {
    rows.push({ key: 'n0', name: newId + ' ' + parsed.name, field: 'added', before: '—', after: parsed.dur + 'd, before ' + a.id });
    rows.push({ key: 'n1', name: a.id + ' ' + a.name, field: 'predecessors', before: a.preds.map(p => p.id).join(', ') || '—', after: [...a.preds.map(p => p.id), newId].join(', ') });
    summary = `I will add ${newId} "${parsed.name}" (${parsed.dur}d) as a new predecessor of ${a.id}.`;
  }
  return { structural: { ...parsed, newId }, rows, summary };
}

/** The counts of the kept import data (project.ext.F16), after an edit of it. */
export function keptCounts(k) {
  const sum = (m) => Object.values(m || {}).reduce((s, o) => s + Object.keys(o).length, 0);
  return { ...k, counts: { ...k.counts, udfValues: sum(k.values), ...(k.source === 'MSP' ? { uids: Object.keys(k.uids || {}).length } : { activityCodes: sum(k.codes) }) } };
}
/** The import data kept by activity id (ext.F16: activity codes, user-field values, MS Project UIDs) follows the activity: to = its new id, null = removed. */
export function moveKept(project, id, to) {
  const k = project.ext && project.ext.F16, maps = ['codes', 'values', 'uids'].filter(m => k && k[m] && k[m][id] !== undefined);
  if (!maps.length) return project;
  const next = { ...k };
  for (const m of maps) { const { [id]: v, ...rest } = k[m]; next[m] = to == null ? rest : { ...rest, [to]: v }; }
  return { ...project, ext: { ...project.ext, F16: keptCounts(next) } };
}

export function applyStructural(project, structural) {
  if (structural.type === 'ext') return applyExt(project, structural); // PLG-002: an extension's insert_activity / progress proposal
  if (structural.type === 'crew') { // F51: the crew editor's writer; activities that had started keep the old members
    const r = setCrew(project, structural.crew, { members: structural.members }, { futureOnly: true, started: new Set(structural.started || []) });
    return r.error ? project : r.project;
  }
  const acts = project.activities.map(x => ({ ...x, preds: (x.preds || []).map(p => ({ ...p })), req: { ...x.req } }));
  const byId = new Map(acts.map(x => [x.id, x]));
  if (structural.type === 'add_multi') {
    const mode = structural.mode || 'between';
    // Apply from the end of the source array so earlier insertion indexes stay
    // stable. Every repeated edit is the same deterministic between-splice.
    const work = structural.items.map(it => ({ it, idx: acts.findIndex(a => a.id === it.aId) })).sort((a, b) => b.idx - a.idx);
    for (const { it, idx } of work) {
      const a = byId.get(it.aId);
      if (!a || idx < 0) continue;
      if (mode === 'after' || !it.bId) {
        const neu = {
          id: it.newId, name: it.name, dur: it.dur,
          preds: [{ id: it.aId, type: 'FS', lag: 0 }], req: { ...(structural.req || {}) }, crash: null,
          cal: a.cal || project.defaultCal, wbs: it.wbs || a.wbs,
          codes: [],
        };
        acts.splice(idx + 1, 0, neu);
        byId.set(neu.id, neu);
      } else if (mode === 'before') {
        const neu = {
          id: it.newId, name: it.name, dur: it.dur,
          preds: [...(a.preds || []).map(p => ({ ...p }))], req: { ...(structural.req || {}) }, crash: null,
          cal: a.cal || project.defaultCal, wbs: it.wbs || a.wbs,
          codes: [],
        };
        a.preds = [{ id: neu.id, type: 'FS', lag: 0 }];
        acts.splice(idx, 0, neu);
        byId.set(neu.id, neu);
      } else {
        const b = byId.get(it.bId);
        if (!b) continue;
        const neu = {
          id: it.newId, name: it.name, dur: it.dur,
          preds: [{ id: it.aId, type: 'FS', lag: 0 }], req: { ...(structural.req || {}) }, crash: null,
          cal: a.cal || project.defaultCal, wbs: it.wbs,
          codes: [],
        };
        b.preds = [...b.preds.filter(p => p.id !== it.aId), { id: neu.id, type: 'FS', lag: 0 }];
        acts.splice(idx + 1, 0, neu);
        byId.set(neu.id, neu);
      }
    }
    return { ...project, activities: acts };
  }
  if (structural.type === 'remove') {
    const act = byId.get(structural.id);
    const out = acts.filter(x => x.id !== structural.id);
    for (const s of out) {
      if (!s.preds.some(p => p.id === structural.id)) continue;
      const keep = s.preds.filter(p => p.id !== structural.id);
      const have = new Set(keep.map(p => p.id));
      for (const p of act.preds) if (!have.has(p.id)) { keep.push({ ...p }); have.add(p.id); }
      s.preds = keep;
    }
    return moveKept({ ...project, activities: out }, structural.id, null);
  }
  const a = byId.get(structural.aId);
  const neu = {
    id: structural.newId, name: structural.name, dur: structural.dur,
    preds: [], req: { ...(structural.req || {}) }, crash: null,
    cal: a.cal || project.defaultCal, wbs: a.wbs,
  };
  if (structural.mode === 'between') {
    neu.preds = [{ id: structural.aId, type: 'FS', lag: 0 }];
    const b = byId.get(structural.bId);
    b.preds = [...b.preds.filter(p => p.id !== structural.aId), { id: neu.id, type: 'FS', lag: 0 }];
  } else if (structural.mode === 'after') {
    neu.preds = [{ id: structural.aId, type: 'FS', lag: 0 }];
  } else {
    a.preds = [...a.preds, { id: neu.id, type: 'FS', lag: 0 }];
  }
  const idx = acts.indexOf(a);
  acts.splice(structural.mode === 'before' ? idx : idx + 1, 0, neu);
  return { ...project, activities: acts };
}

// ----------------------------------------------------------- queries (fallback answers)
function scopeFromText(project, text) {
  const clean = String(text || '').replace(/^#+/, '').replace(/^["']|["']$/g, '').trim();
  if (!clean) return null;
  const exact = project.activities.find(a => eqi(a.id, clean) || eqi(a.name, clean));
  if (exact) return { id: exact.id, label: exact.id + ' ' + exact.name, kind: 'activity' };
  const wbs = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))].find(w => eqi(w, clean));
  if (wbs) return { id: wbs, label: wbs, kind: 'wbs' };
  const hits = project.activities.filter(a => inci(a.name, clean));
  if (hits.length === 1) return { id: hits[0].id, label: hits[0].id + ' ' + hits[0].name, kind: 'activity' };
  if (hits.length > 1) return { id: clean, label: clean, kind: 'name' };
  return null;
}

export function queryTargets(project, q) {
  const chips = q.chips || (q.chip ? [q.chip] : []);
  // Prefer compound location match when targetText includes building/zone.
  if (q.targetText) {
    const compound = resolveCompoundName(project, q.targetText);
    if (compound.length) return compound;
  }
  if (chips.length) {
    const f = chipsToFilter(chips);
    if (!filterIsEmpty(f)) {
      const matches = filterActivities(project, f);
      if (matches.length) return matches;
    }
  }
  const c = scopeFromText(project, q.targetText || '');
  if (!c) return [];
  return c.kind === 'activity' ? project.activities.filter(a => a.id === c.id) : filterActivities(project, chipsToFilter([c]));
}

/** Exact / compound name match: "Excavation in Building 2" → zone B excavation. */
export function resolveCompoundName(project, text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const loc = parseLocationConstraint(raw);
  let stem = raw
    .replace(/\bin\s+building\s+\d+\b/ig, '')
    .replace(/\bin\s+zone\s+[A-Za-z0-9]+\b/ig, '')
    .replace(/[—\-–]\s*zone\s+[A-Za-z0-9]+\b/ig, '')
    .replace(/\b(?:is|starting|finishing|ending|so|late|the|start|of|finish|end)\b/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stem && !loc) return [];
  let list = project.activities;
  if (stem) list = list.filter(a => inci(a.name, stem) || eqi(a.name, stem) || inci(a.id, stem));
  if (loc) list = list.filter(a => inci(a.name, loc.token));
  if (list.length) return list;
  // Soft: Building N → elevation letter as well
  if (loc && loc.zone) {
    list = project.activities.filter(a => {
      const okStem = !stem || inci(a.name, stem);
      return okStem && (inci(a.name, 'zone ' + loc.zone.toLowerCase()) || inci(a.name, 'elevation ' + loc.zone.toLowerCase()));
    });
  }
  return list;
}

export function diagnoseLate(project, q, schedule) {
  const targets = queryTargets(project, q);
  if (!targets.length) return { text: 'I could not resolve the late activity scope.', targets: [], predecessors: [] };
  const target = targets.slice().sort((a, b) => ((schedule?.S?.[b.id] ?? 0) - (schedule?.S?.[a.id] ?? 0)))[0];
  const predecessors = (target.preds || []).map(link => {
    const activity = project.activities.find(a => a.id === link.id);
    return { link, activity, finish: schedule?.F?.[link.id] };
  }).filter(x => x.activity);
  predecessors.sort((a, b) => (b.finish ?? -1) - (a.finish ?? -1));
  const driver = predecessors[0] || null;
  const tf = schedule?.TF?.[target.id];
  let text = `${target.id} ${target.name}`;
  if (driver) text += ` is gated by ${driver.activity.id} ${driver.activity.name} via ${driver.link.type || 'FS'}${driver.link.lag ? ` ${driver.link.lag > 0 ? '+' : ''}${driver.link.lag}d` : ''}.`;
  else text += ' has no incoming relationship, so its late start is not explained by predecessor logic.';
  if (tf != null) text += ` Total float is ${tf}d${tf === 0 ? ', so that driving chain is critical.' : '.'}`;
  if (predecessors.length > 1) text += ` Other predecessors: ${predecessors.slice(1, 5).map(x => x.activity.id + ' ' + x.activity.name).join(', ')}.`;
  if (!schedule) text += ' This explanation uses project relationships only because no solved schedule was supplied.';
  return { text, target, targets, predecessors, driver, float: tf };
}

/** Walk predecessor chain by latest finish (PlanLab “driving path”). */
export function drivingPath(project, targetId, schedule) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const target = byId.get(targetId);
  if (!target) return { target: null, path: [] };
  const path = [];
  let cur = target;
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.push(cur);
    const preds = (cur.preds || []).map(link => {
      const activity = byId.get(link.id);
      return activity ? { activity, finish: schedule?.F?.[link.id] ?? -1, link } : null;
    }).filter(Boolean);
    if (!preds.length) break;
    preds.sort((a, b) => b.finish - a.finish);
    cur = preds[0].activity;
  }
  return { target, path };
}

export function activitiesInMonth(project, schedule, scopeChips, monthOffset = 1) {
  const chips = scopeChips || [];
  let list = project.activities;
  if (chips.length) {
    const f = chipsToFilter(chips);
    if (!filterIsEmpty(f)) list = filterActivities(project, f);
  }
  if (!schedule || schedule.S == null) return { activities: list, window: null };
  const start = Math.max(0, 30 * monthOffset);
  const end = 30 * (monthOffset + 1);
  const hit = list.filter(a => {
    const S = schedule.S[a.id], F = schedule.F[a.id];
    if (S == null || F == null) return false;
    return S < end && F > start;
  });
  return { activities: hit, window: { start, end }, allScoped: list };
}

/** "What should I crash?" — best net saving per crashable activity over cuts
 *  1..maxCut, best first. `whatIf(id, cut)` is engine.crashWhatIf bound to the
 *  current order, so the agent never calls the engine itself. */
export function crashAdvice(project, whatIf) {
  const out = [];
  for (const a of project.activities) {
    if (!a.crash || a.dur <= 0) continue;
    let best = null;
    for (let cut = 1; cut <= Math.min(a.crash.maxCut, a.dur); cut++) {
      const r = whatIf(a.id, cut);
      if (r && (!best || r.net > best.net)) best = r;
    }
    if (best) out.push({ ...best, name: a.name, dur: a.dur });
  }
  return out.sort((x, y) => y.net - x.net || y.savedWd - x.savedWd);
}

export function compressionCandidates(project, q, schedule) {
  const target = queryTargets(project, q)[0];
  if (!target) return { target: null, candidates: [], days: q.days || 0, edits: [], summary: '' };
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const seen = new Set(), stack = [target.id];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const a = byId.get(id);
    for (const p of (a?.preds || [])) stack.push(p.id);
  }
  let candidates = [...seen].map(id => byId.get(id)).filter(a => a && a.dur > 0 && a.id !== target.id);
  candidates.sort((a, b) => {
    const ac = schedule?.TF?.[a.id] === 0 ? 1 : 0, bc = schedule?.TF?.[b.id] === 0 ? 1 : 0;
    return bc - ac || b.dur - a.dur || a.id.localeCompare(b.id, undefined, { numeric: true });
  });
  const days = q.days || 0;
  // PlanLab: propose concrete cuts on the longest driving predecessors (halve, min 1d cut).
  let remaining = days;
  const edits = [];
  for (const a of candidates) {
    if (remaining <= 0) break;
    const cut = Math.min(a.dur - 1, Math.max(1, Math.ceil(a.dur / 2)), remaining);
    if (cut <= 0 || a.dur - cut < 0) continue;
    const after = Math.max(0, a.dur - cut);
    if (after === a.dur) continue;
    edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before: a.dur, after });
    remaining -= (a.dur - after);
    if (edits.length >= 6) break;
  }
  return { target, candidates, days, edits };
}

export function matchQuery(project, message, ctx = {}) {
  const lower = message.toLowerCase().trim();
  if (/\b(?:schedule\s+assurance|assurance\s+report|show\s+assurance)\b/.test(lower)
    || /\bassurance\b/.test(lower) && /\b(show|run|schedule|report)\b/.test(lower)) {
    return { type: 'assurance' };
  }
  if (/\bfix\s+(?:open\s+ends|housekeeping|leads)\b/.test(lower)
    || /\b(?:fix|repair)\s+(?:the\s+)?(?:schedule\s+)?housekeeping\b/.test(lower)
    || /\bauto[- ]?fix\s+open\s+ends\b/.test(lower)) {
    return { type: 'fix_housekeeping' };
  }
  if (/\bwhy\b.+\b(?:start|finish|end)\b.+\b(?:late|later|delayed)\b/.test(lower)) {
    const chips = collectChips(project, message);
    const m = message.match(/(?:start|finish|end)\s+of\s+(.+?)(?:\s+(?:is\s+)?(?:starting|finishing|ending)|\s+so\s+late|\?|$)/i);
    return { type: 'diagnose_late', chips, chip: chips[0] || null, targetText: m ? m[1].trim() : '' };
  }
  if (
    (ctx.lastDiagnoseId && /^(yes|yeah|yep|sure|ok|okay|please|show\s+it)\b/.test(lower))
    || /\b(?:show|see|view)\b.+\bdriving\s+path\b/.test(lower)
    || /^driving\s+path\b/.test(lower)
  ) {
    return { type: 'driving_path', activityId: ctx.lastDiagnoseId || null, chips: collectChips(project, message) };
  }
  const cm =message.match(/(?:accelerate|compress|crash|shorten).+?\b(?:get|make)\s+(.+?)\s+(?:to\s+be\s+)?(\d+(?:\.\d+)?)\s*(day|days|week|weeks)\s+earlier/i);
  if (cm) {
    let targetText = cm[1].trim().replace(/^(?:the\s+)?/, '');
    const direct = scopeFromText(project, targetText);
    const chips = direct ? [direct] : collectChips(project, message);
    return { type: 'compress_to', chips, chip: chips[0] || null, targetText, days: daysFrom(parseFloat(cm[2]), cm[3]) };
  }
  if (/\b(?:what|which)\b.*\b(?:crash|compress|accelerate)\b|\bworth\s+crashing\b|\bcrash\s+(?:advice|options|candidates)\b/.test(lower)) {
    return { type: 'crash_advice' };
  }
  const month = message.match(/\bshow\s+(?:me\s+)?(.+?)\s+(?:activities\s+)?(?:for\s+)?next\s+month\b/i);
  if (month) {
    const frag = (month[1] || '').replace(/\bactivities\b/ig, '').trim();
    const chips = frag ? collectChips(project, frag) : collectChips(project, message);
    if (frag && !chips.length) {
      const soft = scopeFromText(project, frag);
      if (soft) chips.push(soft);
      else chips.push({ id: frag.replace(/^#/, ''), label: frag, kind: 'name' });
    }
    return { type: 'list_month', chips, monthOffset: 1 };
  }
  // PDF / modes / CPC before plain "schedule summary" so export phrasing wins.
  if (/\b(?:export|download|generate)\b.+\bpdf\b/.test(lower)
    || /\bpdf\s+(?:export|summary|sample)\b/.test(lower)
    || /\bexport\s+schedule\s+summary\s+pdf\b/.test(lower)
    || /\bschedule\s+summary\s+pdf\b/.test(lower)) {
    return { type: 'pdf_sample' };
  }
  if (/\bcompare\s+critical\s+path\b|\bcritical\s+path\s+comparison\b|\bcritical\s+path\s+diff\b/.test(lower)) {
    return { type: 'compare_critical' };
  }
  if (/\b(?:optimi[sz]e|apply|use|load)\b.+\bmodes?\b/.test(lower)
    || /\bmodes?\s+sample\b/.test(lower)
    || /\bapply\s+modes\b/.test(lower)) {
    return { type: 'modes_sample' };
  }
  if (/\b(?:show|view|open)\b.+\bschedule\s+summary\b/.test(lower) || /\bschedule\s+summary\b/.test(lower)) {
    return { type: 'summary' };
  }
  // rc_duration must come before 'level' which also matches 'resource-constrained'
  if (/\bresource[- ]constrained\s+(duration|makespan|length)\b|\brcpsp\s+(duration|result)\b/.test(lower)) return { type: 'rc_duration' };
  // a question about the resource-constrained finish ('will the resource-constrained finish stay...') asks, it does not level: that needs a command word
  const isHowQuestion = /^\s*(?:how\b(?!\s+(?:many|much|long)\b)|what\s+(?:is|are|does)\b|why\b|where\b|explain\b|tell\s+me\b|bagaimana\b|cara\b)/i.test(lower);
  const rcQuestion = /^\s*(?:will|would|does|do|is|are|can|could|what|how|why|when)\b|\?\s*$/.test(lower) && !/\b(?:level|run|resolve|apply)\b/.test(lower);
  if (!rcQuestion && !isHowQuestion && /\b(level\s+resources?|resource[- ]constrained|run\s+rcs|rcs\s+level|resolve\s+resource\s+(conflicts?|contention)|level\s+the\s+schedule)\b/.test(lower)) return { type: 'level' };
  // optimize_n must come before plain 'optimize'
  const iterMatch = lower.match(/\boptimi[sz]e\s+(?:for\s+)?(\d+)\s+iter(?:ations?)?\b/);
  if (!isHowQuestion && iterMatch) return { type: 'optimize_n', iters: parseInt(iterMatch[1], 10) };
  if (!isHowQuestion && /\b(optimi[sz]e|run\s+the\s+search|search\s+orderings)\b/.test(lower)) return { type: 'optimize' };
  if (/\b(dcma|schedule\s+health|14[- ]point)\b/.test(lower)) return { type: 'dcma' };
  const m = lower.match(/when\s+(?:does|is|will)\s+.+?\s+(start|finish|end)/);
  if (m) {
    const chips = collectChips(project, message);
    if (chips.length) return { type: 'when', qtype: m[1] === 'start' ? 'start' : 'finish', chip: chips[0], chips };
  }
  if (lower.includes('critical path') && !/\bdriving\b/.test(lower)) return { type: 'critical' };
  // "Which activities are critical?" (the insights' own Start here line suggests it): a question form only, so an edit scoped to critical activities stays an edit
  if (/^\s*(?:which|what|list|show(?:\s+me)?)\b[^.?!#]{0,30}\b(?:activities|tasks)\b[^.?!#]{0,12}\b(?:are|is)\s+(?:on\s+the\s+)?critical\b|^\s*(?:list|show(?:\s+me)?)\s+(?:all\s+)?(?:the\s+)?critical\s+(?:activities|tasks)\s*\??\s*$/.test(lower)) return { type: 'critical' };
  if (/\bproject\s+duration\b|\bhow long\b.+\bproject\b/.test(lower)) return { type: 'duration' };
  if (/\bzero\s+float\b|\bno\s+float\b/.test(lower)) return { type: 'zerofloat' };
  // total float of a specific activity
  if (/\b(?:total\s+)?float\s+(?:of|for)\b/.test(lower)) {
    const chips = collectChips(project, message);
    if (chips.length) return { type: 'float_of', chip: chips[0], chips };
  }
  if (/\bdrag\b/.test(lower) && /\b(what|which|show|highest|top|most)\b/.test(lower)) return { type: 'drag' };
  // "causing the most delay" / "most delay" maps to drag
  if (/\bcausing\s+the\s+most\s+delay\b|\b(?:which|what)\s+(?:activity|task)\s+(?:is\s+)?causing\s+(?:the\s+)?(?:most|biggest)\s+delay\b/.test(lower)) return { type: 'drag' };
  // overloaded resource-days
  if (/\boverload(?:ed)?\s+resource[- ]?days?\b|\bhow\s+many\s+overload(?:ed)?\b/.test(lower)) return { type: 'overload_days' };
  if (/\b(which|what|list|show|how many|assigned|capacity)\b/.test(lower) && /\b(crew|rig|excavator|laborer|carpenter|steel|mep|resource)\b/.test(lower)) {
    for (const r of project.resources) {
      const first = r.name.toLowerCase().split(/\s/)[0];
      if (lower.includes(r.name.toLowerCase()) || lower.includes(r.id.toLowerCase()) || (first.length > 3 && lower.includes(first))) return { type: 'resource', resource: r };
    }
  }
  if (/how many.+match/.test(lower)) return { type: 'count', chips: collectChips(project, message) };
  if (['help', 'examples', '?'].includes(lower.trim())) return { type: 'help' };
  return null;
}

/**
 * Build Acceptable housekeeping edits: link open starts/ends, zero-out leads.
 * Requires a solved CPM schedule for sink/start selection.
 */
export function buildHousekeepingProposal(project, cpm) {
  // Lazy import shape — callers pass cpm; open-end helpers live in dcma.js
  // but we recompute lightly here to keep agent.js self-contained for edits.
  const acts = project.activities || [];
  const succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of (a.preds || [])) if (succ.has(p.id)) succ.get(p.id).push(a.id);
  const zeroPred = acts.filter(a => !(a.preds || []).length).sort((x, y) => (x.id < y.id ? -1 : 1));
  const start = zeroPred[0] || null;
  const openStarts = zeroPred.slice(1);
  const zeroSucc = acts.filter(a => !(succ.get(a.id) || []).length);
  const sink = zeroSucc.length && cpm
    ? zeroSucc.reduce((m, a) => (cpm.EF[a.id] > cpm.EF[m.id] || (cpm.EF[a.id] === cpm.EF[m.id] && a.id > m.id) ? a : m))
    : (zeroSucc[0] || null);
  const openEnds = zeroSucc.filter(a => a !== sink);
  const edits = [];
  for (const a of openStarts) {
    if (!start || a.id === start.id) continue;
    edits.push({
      activityId: a.id, activityName: a.name, field: 'add_predecessor',
      before: '—', after: start.id, relatedId: start.id, relatedName: start.name,
      linkType: 'FS', lag: 0,
    });
  }
  for (const a of openEnds) {
    if (!sink || a.id === sink.id) continue;
    edits.push({
      activityId: sink.id, activityName: sink.name, field: 'add_predecessor',
      before: '—', after: a.id, relatedId: a.id, relatedName: a.name,
      linkType: 'FS', lag: 0,
    });
  }
  for (const a of acts) {
    for (const p of (a.preds || [])) {
      if ((p.lag || 0) >= 0) continue;
      const pred = acts.find(x => x.id === p.id);
      edits.push({
        activityId: a.id, activityName: a.name, field: 'lag_before',
        before: p.lag, after: 0, relatedId: p.id, relatedName: pred ? pred.name : p.id,
      });
    }
  }
  if (!edits.length) {
    return { ok: false, summary: 'No open ends or leads to fix — schedule housekeeping looks clean.', proposal: null };
  }
  const summary = `I will fix schedule housekeeping: link ${openStarts.length} open start(s) from ${start ? start.id : 'start'}, link ${openEnds.length} open end(s) into ${sink ? sink.id : 'sink'}, and remove ${edits.filter(e => e.field === 'lag_before').length} lead(s).`;
  const scenarioName = 'Schedule Housekeeping';
  return {
    ok: true,
    summary,
    scenarioName,
    proposal: {
      id: 'hk' + (++seq) + '-' + Date.now(), status: 'pending', summary, kind: 'housekeeping',
      edits, chips: [], matches: [
        { label: 'open starts', count: openStarts.length, ids: openStarts.map(a => a.id) },
        { label: 'open ends', count: openEnds.length, ids: openEnds.map(a => a.id) },
        { label: 'leads', count: edits.filter(e => e.field === 'lag_before').length },
      ],
      scenarioName, editCount: edits.length,
    },
  };
}

/** Dry-run CPM impact for a pending proposal (no AIRL). */
export function estimateProposalImpact(project, proposal, solve, spanFn, measure = null) { // measure(sched, project) -> { cost, over } (UX-17 mini table)
  if (!proposal || (!proposal.edits?.length && !proposal.structural && !proposal.project)) return null;
  try {
    const edited = proposal.project || (proposal.structural
      ? applyStructural(project, proposal.structural)
      : applyEdits(project, proposal.edits));
    const beforeSched = solve(project);
    if (!beforeSched?.ok) return null;
    const totalDur = edited.activities.reduce((s, a) => s + a.dur, 0);
    const horizon = Math.max(project.horizon || 0, Math.ceil(totalDur * 1.6) + 20);
    const proj = { ...edited, horizon, calendars: project.calendars };
    const afterSched = solve(proj);
    if (!afterSched?.ok) return null;
    const before = spanFn ? spanFn(beforeSched) : beforeSched.makespan;
    const after = spanFn ? spanFn(afterSched) : afterSched.makespan;
    let kpi = null; if (measure) { try { kpi = { before: measure(beforeSched, project), after: measure(afterSched, proj) }; } catch { kpi = null; } }
    return { before, after, delta: after - before, finishLabel: null, makespanAfter: afterSched.makespan, ...(kpi ? { kpi } : {}) };
  } catch {
    return null;
  }
}

/**
 * Split text into plain / #pill segments for PlanLab-style mention rendering.
 * Supports #"quoted", #token, and #token\u200B (committed multi-word).
 */
export function splitHashPills(text) {
  const s = String(text || '');
  const re = /#(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9][A-Za-z0-9 &./_-]*?)\u200B|([A-Za-z0-9](?:[\w&/-]|\.(?=[\w&/-]))*))/g; // a dot belongs to the token only when more of it follows (#A1.2, not the stop in "#Jacket.")
  const parts = [];
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) parts.push({ type: 'text', value: s.slice(last, m.index) });
    const label = '#' + (m[1] || m[2] || m[3] || m[4]);
    parts.push({ type: 'pill', value: label, len: m[0].length });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ type: 'text', value: s.slice(last) });
  return parts;
}

/** Build set_duration edits from the bundled modes sample (Modes.xlsx stand-in). */
export function buildModesSampleProposal(project, modesPack) {
  const pack = modesPack || { modes: [] };
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const edits = [];
  const seen = new Set();
  for (const row of pack.modes || []) {
    let targets = [];
    if (row.id && byId.has(row.id)) targets = [byId.get(row.id)];
    else if (row.code) {
      targets = filterActivities(project, {
        wbsIds: [], activityIds: [], resourceIds: [],
        nameContains: null, nameContainsAll: [], codeContains: [row.code],
      });
    }
    for (const a of targets) {
      if (seen.has(a.id)) continue;
      const after = Math.max(0, Math.round(Number(row.duration)));
      if (after === a.dur) continue;
      seen.add(a.id);
      edits.push({
        activityId: a.id, activityName: a.name, field: 'duration',
        before: a.dur, after,
        modeLabel: row.mode || 'sample',
      });
    }
  }
  if (!edits.length) {
    return { ok: false, summary: 'Modes sample had no matching activities on this project.', proposal: null };
  }
  const summary = `Sample modes pack (${pack.name || 'modes-sample'}): proposing ${edits.length} duration change(s) from alternate modes. This is a JSON sample — not a real Modes.xlsx import.`;
  const scenarioName = 'Modes sample';
  return {
    ok: true,
    summary,
    scenarioName,
    proposal: {
      id: 'modes' + (++seq) + '-' + Date.now(), status: 'pending', summary,
      kind: 'set_duration', edits, chips: [], matches: [{ label: 'modes sample', count: edits.length }],
      scenarioName, editCount: edits.length,
    },
  };
}

/** Compare critical sets: baselineCritical ids vs currentCritical ids. */
export function compareCriticalPath(baselineIds, currentIds) {
  const base = new Set((baselineIds || []).map(String));
  const cur = new Set((currentIds || []).map(String));
  const gained = [...cur].filter(id => !base.has(id)).sort();
  const lost = [...base].filter(id => !cur.has(id)).sort();
  const kept = [...cur].filter(id => base.has(id)).sort();
  return {
    baselineCount: base.size,
    currentCount: cur.size,
    gained,
    lost,
    kept,
    text: [
      `Critical path comparison (sample): baseline ${base.size} critical → current ${cur.size} critical.`,
      gained.length ? `Gained TF=0: ${gained.join(', ')}` : 'Gained TF=0: (none)',
      lost.length ? `Lost TF=0: ${lost.join(', ')}` : 'Lost TF=0: (none)',
      kept.length ? `Still critical: ${kept.slice(0, 12).join(', ')}${kept.length > 12 ? ` (+${kept.length - 12})` : ''}` : '',
    ].filter(Boolean).join('\n'),
  };
}

/** Build a print/download-friendly schedule summary HTML (labeled sample PDF). */
export function buildScheduleSummaryPdfHtml(project, schedule, opts = {}) {
  const unit = opts.unit || 'd';
  const name = project.name || 'Schedule';
  const makespan = schedule?.makespan ?? '—';
  const rows = (project.activities || []).slice(0, 80).map(a => {
    const S = schedule?.S?.[a.id];
    const F = schedule?.F?.[a.id];
    const codes = (a.codes || []).join(', ');
    return `<tr><td>${a.id}</td><td>${escapeHtml(a.name)}</td><td>${a.dur}${unit}</td><td>${codes || '—'}</td><td>${S ?? '—'}</td><td>${F ?? '—'}</td></tr>`;
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(name)} — sample PDF</title>
<style>body{font-family:system-ui,sans-serif;padding:24px;color:#171717}h1{font-size:18px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left}.note{color:#666;font-size:12px;margin-top:16px}</style></head>
<body><h1>${escapeHtml(name)}</h1>
<p>Makespan: ${makespan} elapsed · ${project.activities?.length || 0} activities</p>
<p class="note"><strong>SAMPLE</strong> — not a production PDF engine. Print or save as PDF from the browser.</p>
<table><thead><tr><th>ID</th><th>Name</th><th>Dur</th><th>Codes</th><th>Start</th><th>Finish</th></tr></thead>
<tbody>${rows}</tbody></table>
</body></html>`;
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ----------------------------------------------------------- generative what-ifs (GEN-013, PlanLab / ALICE parity; shapes in intents.js)
// Additive: runs only from chatWire on a "what if" wording, never inside resolveEditIntent, so the core edit cases keep their meaning.
// EN + ID. Returns null when the sentence is not one of these what-ifs (a duration edit, a lag, a question), { kind: 'clarify', question }
// when a name does not resolve, else the intent object workspace/logic/generative.js applyIntent takes. Numbers come from the sentence only.
const FILLER = new Set(['the', 'a', 'an', 'crew', 'crews', 'vessel', 'vessels', 'pool', 'resource', 'resources', 'rig', 'barge', 'kapal', 'tim', 'regu', 'unit', 'units', 'of', 'all', 'work', 'activities', 'activity', 'semua', 'pekerjaan', 'aktivitas']);
const sing = (w) => String(w).toLowerCase().replace(/labour/g, 'labor').replace(/ies$/, 'y').replace(/(?<!s)s$/, '');
const words = (s) => String(s || '').toLowerCase().replace(/[^\w&/-]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(sing);
const bare = (s) => words(s).filter(w => !FILLER.has(w));
/** a phrase -> the resource it names (id, name, singular / plural, "crew" / "pool" / "kapal" filler words dropped) or null */
export function resourceByPhrase(project, phrase) {
  const t = cleanToken(String(phrase || '').replace(/^#/, ''));
  if (!t) return null;
  const res = project.resources || [];
  let r = res.find(x => eqi(x.id, t) || eqi(x.name, t)); if (r) return r;
  const b = bare(t); if (!b.length) return null;
  r = res.find(x => { const w = bare(x.name); return w.length && b.every(k => w.includes(k)); }) || res.find(x => { const w = bare(x.name); return w.length && w.every(k => b.includes(k)); });
  if (r) return r;
  return res.find(x => b.length === 1 && eqi(x.id, b[0])) || null;
}
/** a token / phrase -> { label, ids, kind: 'activity' | 'group' } of the open schedule, strict: unknown words are null, never a guess */
export function resolveTargets(project, phrase, scope = '') {
  const raw = String(phrase || '').trim(); if (!raw) return null;
  const tok = cleanToken(raw.replace(/^#/, '').replace(/^"|"$/g, ''));
  if (raw.startsWith('#')) {
    const c = resolveMention(project, tok); if (!c) return null;
    if (c.kind === 'activity') return { label: c.id, ids: [c.id], kind: 'activity' };
    if (c.kind === 'code' && !project.activities.some(a => (a.codes || []).some(k => eqi(k, c.id)))) return null;
    const ids = filterActivities(project, chipsToFilter([c])).map(a => a.id);
    return ids.length ? { label: c.ids ? c.label : tok, ids, kind: 'group' } : null;
  }
  const a = project.activities.find(x => eqi(x.id, tok)); if (a) return { label: a.id, ids: [a.id], kind: 'activity' };
  const paths = [...new Set(project.activities.map(x => x.wbs).filter(Boolean))], names = project.wbsNames || {};
  const hit = paths.filter(w => eqi(w, tok) || (names[w] && eqi(names[w], tok)) || w.toLowerCase().startsWith(tok.toLowerCase() + ' / '));
  if (hit.length) { const set = new Set(hit); return { label: tok, ids: project.activities.filter(x => set.has(x.wbs)).map(x => x.id), kind: 'group' }; }
  const exact = project.activities.find(x => eqi(x.name, tok)); if (exact) return { label: exact.id, ids: [exact.id], kind: 'activity' };
  const need = words(tok).filter((w, i) => !(w === 'the' || w === 'all' || w === 'semua' || (i === 0 && (w === 'a' || w === 'an')))), sc = bare(scope); // "zone A" keeps its letter
  if (!need.length) return null;
  const hits = project.activities.filter(x => { const w = words(x.name); return need.every(k => w.includes(k)) && sc.every(k => w.includes(k)); });
  if (hits.length === 1) return { label: hits[0].id, ids: [hits[0].id], kind: 'activity' };
  if (hits.length > 1) return { label: tok.toLowerCase(), ids: hits.map(x => x.id), kind: 'group' };
  return null;
}
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, a: 1, an: 1 };
const num = (s) => (s == null ? NaN : /^\d/.test(s) ? parseInt(s, 10) : NUM_WORDS[String(s).toLowerCase()] ?? NaN);
const clarify = (question) => ({ kind: 'clarify', question });
const splitList = (s) => String(s).split(/\s*(?:→|->|>|,|;|\bthen\b|\blalu\b|\bkemudian\b|\bdan\b|\band\b)\s*/i).map(x => x.trim()).filter(Boolean);
const unknown = (project, tok) => clarify(`I do not know "${tok}" on this schedule. Use #ids or the WBS and resource names (resources: ${(project.resources || []).map(r => r.name + ' (' + r.id + ')').join(', ')}).`);
const methodWord = (s) => String(s || '').toLowerCase().replace(/^\s*(?:the|a|an|metode|method)\s+/, '').replace(/\s+(?:method|approach|metode|piles?|panels?|option)\b.*$/, '').trim().split(/\s+/)[0] || '';

const MC_OVERALL = /^(?:the\s+|all\s+|whole\s+|entire\s+|overall\s+|seluruh\s+|semua\s+|keseluruhan\s+|total\s+|of\s+)*(?:schedule|project|programme|program|campaign|jadwal|proyek|works?|activities|pekerjaan|aktivitas|durations?|durasi|overall|everything)$/;
/** T-04-08 mc_what_if: "weather risk, about 10% downtime on the overall schedule" -> { kind, pct, shape, scope, text }; shape tri (default) | pert | uni; scope 'overall' | a WBS / activity label | 'res:<id>' */
function mcWhatIfIntent(project, message, t) {
  const lower = t.toLowerCase(), pm = lower.match(/(\d+(?:\.\d+)?)\s*%/); if (!pm) return null;
  const pct = parseFloat(pm[1]);
  if (!(pct > 0 && pct <= 100)) return clarify('What share of the durations can be lost (a percentage above 0 and up to 100)?');
  const shape = /\bpert\b|\bbeta\b/.test(lower) ? 'pert' : /\buniform\b|\bseragam\b/.test(lower) ? 'uni' : 'tri';
  const after = t.slice(pm.index + pm[0].length), tg = after.match(/\b(?:on|for|to|of|untuk|pada|di|bagi)\s+(?:the\s+)?(.+?)\s*(?:[,;]|\bgive\b|\bshow\b|\bwith\b|\bdan\b|\band\b|\bberi\b|\btampilkan\b|$)/i);
  const phrase = tg ? tg[1].replace(/\s+(?:platform|field|work|activities|activity|pekerjaan|aktivitas)$/i, '').trim() : '';
  if (!phrase || MC_OVERALL.test(phrase)) return { kind: 'mc_what_if', pct, shape, scope: 'overall', text: message };
  const hit = resolveTargets(project, phrase); if (hit) return { kind: 'mc_what_if', pct, shape, scope: hit.label, text: message };
  const r = resourceByPhrase(project, phrase); if (r) return { kind: 'mc_what_if', pct, shape, scope: 'res:' + r.id, text: message };
  return unknown(project, phrase);
}

// FEAT-15: the scope of a method what-if -> { scope, ids } (methods.js scope shapes) | clarify | null (then resolveTargets reads it as ids).
// "WBS 1.2 [piling]" (outline code; a name after it must match that node), "WBS Piling" / a WBS name, "code piling" / "kode piling" (activity code value),
// "resource PIL" / "all piling rig work", "location Zone A" / "area" / "lokasi" (a user field), "filter <saved name>" (a filter assignment already stored).
function methodScope(project, phrase) {
  const t = String(phrase || '').trim().replace(/^(?:the|all|semua)\s+/i, '').replace(/\s+(?:work|activities|pekerjaan|aktivitas)$/i, '');
  const out = (scope) => { const ids = scopeIds(project, scope); return ids.length ? { scope, ids } : unknown(project, phrase); };
  let m;
  if ((m = t.match(/^wbs\s+(\d+(?:\.\d+)*)(?:\s+(.+))?$/i))) {
    const codes = wbsCodes(project), path = Object.keys(codes).find(k => codes[k] === m[1]);
    if (!path) return clarify(`There is no WBS ${m[1]} on this schedule. WBS codes: ${Object.entries(codes).slice(0, 12).map(([k, c]) => c + ' ' + ((project.wbsNames || {})[k] || k.split(' / ').pop())).join(', ')}.`);
    const name = String((project.wbsNames || {})[path] || path.split(' / ').pop()).toLowerCase();
    if (m[2] && !words(m[2]).every(w => words(name).includes(w) || name.includes(w))) return clarify(`WBS ${m[1]} is "${name}", not "${m[2]}". Which one did you mean?`);
    return out({ kind: 'wbs', path });
  }
  if ((m = t.match(/^(?:wbs)\s+(.+)$/i))) { const paths = Object.keys(wbsCodes(project)), names = project.wbsNames || {}; const path = paths.find(w => eqi(w, m[1]) || eqi(names[w] || '', m[1]) || eqi(w.split(' / ').pop(), m[1])); return path ? out({ kind: 'wbs', path }) : unknown(project, m[1]); }
  if ((m = t.match(/^(?:activity\s+code|code|kode(?:\s+aktivitas)?)\s+#?(.+)$/i))) { // a bare #mention stays with resolveTargets (#Envelope is the WBS, not the code)
    const v = cleanToken(m[1]); if (project.activities.some(a => (a.codes || []).some(c => eqi(c, v)) || Object.values((((project.ext || {}).F16 || {}).codes || {})[a.id] || {}).some(c => eqi(c, v)))) return out({ kind: 'code', value: v });
    return unknown(project, m[1]);
  }
  if ((m = t.match(/^(?:resource|sumber\s+daya)\s+(.+)$/i))) { const r = resourceByPhrase(project, m[1]); return r ? out({ kind: 'resource', res: r.id }) : unknown(project, m[1]); }
  if ((m = t.match(/^(location|area|lokasi|zone|zona)\s+(.+)$/i))) {
    const defs = ((((project.ext || {}).F49 || {}).fields) || []), want = /^(?:lokasi|location)$/i.test(m[1]) ? /^(?:location|lokasi)$/i : /^(?:area|zone|zona)$/i;
    const f = defs.find(d => want.test(d.code || '') || want.test(d.name || '')), field = f ? f.code : m[1].toLowerCase().replace(/^lokasi$/, 'location').replace(/^zona$/, 'zone');
    return out({ kind: 'field', field, value: m[2].trim() });
  }
  if ((m = t.match(/^(?:filter|saved\s+filter|filter\s+tersimpan)\s+"?(.+?)"?$/i))) {
    const a = methodsOf(project).assign.find(x => x.scope.kind === 'filter' && eqi(x.scope.name, m[1]));
    return a ? { scope: { kind: 'filter', name: a.scope.name, ids: a.scope.ids }, ids: scopeIds(project, a.scope) } : clarify(`Assign the saved filter "${m[1]}" once in Scenarios, tab Methods; the chat reuses it after that.`);
  }
  const paths = Object.keys(wbsCodes(project)), names = project.wbsNames || {}, path = paths.find(w => eqi(w, t) || eqi(names[w] || '', t));
  if (path) return out({ kind: 'wbs', path });
  const r = /\b(?:crew|rig|vessel|barge|kapal|tim|regu)\b/i.test(t) ? resourceByPhrase(project, t) : null;
  return r ? out({ kind: 'resource', res: r.id }) : null;
}

export function resolveGenerativeIntent(project, message) {
  if (!project || !project.activities) return null;
  let t = String(message || '').trim().replace(/[?!.]+$/, '').replace(/^\s*(?:what\s+if|bagaimana\s+(?:jika|kalau|bila))\s*:?\s*/i, '').replace(/^\s*(?:we|they|you|i|kita|kami)\s+/i, '').replace(/^\s*(?:assume|assuming|suppose|asumsikan|anggap)\s+(?:that\s+)?/i, '').trim();
  const lower = t.toLowerCase();
  if (!t || /^\s*compare\b/i.test(t)) return null;
  let m;
  if (WANTS_MC_WHATIF.test(String(message || ''))) { const mc = mcWhatIfIntent(project, message, t); if (mc) return mc; } // risk wording + a percentage: Monte Carlo, never the flat stretch
  // GEN-016 order-only strategies: durations, methods and vessel counts fixed, only the sequence of work varies ("generate 5 sequencing strategies",
  // "keep all durations, only resequence", "resequence into 5 scenarios", "best installation orders", "try the platform order", "buat 5 strategi urutan",
  // "ubah urutan saja, durasi tetap"); an explicit "for / untuk A, B, C" names the groups (every token must resolve, else a question)
  if (!/\b(?:to|as|menjadi|jadi)\s*:?\s+(?:#|[A-Za-z0-9]+\s*(?:,|>|→|->|\bthen\b|\blalu\b))/i.test(t) && (
    /\b(?:generate|explore|enumerate|try|test|buat(?:kan)?|hasilkan|jelajahi|coba|uji)\b.*\b(?:sequenc\w*|re-?sequenc\w*|orders?|ordering|urutan)\b/.test(lower)
    || /\b(?:re-?sequenc\w*|re-?order\w*|urutkan\s+ulang)\s+(?:into|to|as|menjadi|ke|dalam|jadi)\s+\d+/.test(lower)
    || /\b(?:strateg\w*|option\w*|opsi|skenario|scenario\w*|alternati\w*|pilihan)\b.*\b(?:sequenc\w*|re-?sequenc\w*|orders?|urutan)\b/.test(lower)
    || /\bbest\b.*\b(?:orders?|sequences?|sequencing)\b|\b(?:orders?|sequences?|urutan)\b.*\b(?:terbaik|best)\b/.test(lower)
    || /\b(?:keep|fixed|same|unchanged|tetap|pertahankan)\b.*\b(?:durations?|durasi)\b|\b(?:durations?|durasi)\b\s*(?:tetap|fixed|same|unchanged|kept|as\s+is|stay)|\bonly\s+(?:re-?sequenc\w*|re-?order\w*)|\b(?:re-?sequenc\w*|urutan)\s+saja\b/.test(lower))) {
    const n = (m = lower.match(/(\d+)/)) ? parseInt(m[1], 10) : undefined;
    let groups = null;
    const tail = t.match(/\b(?:for|untuk|of|dari|on|pada|among|antara)\s+(.+)$/i);
    if (tail) {
      const toks = splitList(tail[1]).map(x => x.replace(/^(?:the|all|semua)\s+/i, '')), hits = toks.map(x => resolveTargets(project, x));
      if (hits.some(Boolean)) { const bad = toks.filter((x, i) => !hits[i]); if (bad.length) return unknown(project, bad[0]); groups = hits.map(h => h.label); }
    }
    return { kind: 'generate', vary: 'order', n, groups, text: message };
  }
  // FEAT-15 method strategies: only the construction methods vary (the alternatives of each method scope), crews and order as planned
  if (/\b(?:generate|explore|enumerate|try|compare|buat(?:kan)?|hasilkan|jelajahi|coba|bandingkan)\b/.test(lower) && /\b(?:methods?|metode|recipes?)\b/.test(lower) && /\b(?:strateg\w*|options?|opsi|alternati\w*|pilihan|scenarios?|skenario)\b/.test(lower)) {
    const n = (m = lower.match(/(\d+)/)) ? parseInt(m[1], 10) : undefined;
    return { kind: 'generate', vary: 'methods', n, text: message };
  }
  // strategy generation (GEN-015) and saving the front
  if ((m = lower.match(/\b(?:generate|explore|enumerate|buat|buatkan|hasilkan|jelajahi|cari)\b.*?(?:(\d+)\s+)?(?:strateg|option|opsi|alternative|alternatif|pilihan)/))) return { kind: 'generate', n: m[1] ? parseInt(m[1], 10) : undefined, text: message };
  if ((m = lower.match(/^\s*(?:save|keep|simpan)\s+(?:them\s+)?(?:all|semua|semuanya)(?:\s+(?:of\s+them|strategies|strategi|orders|scenarios|skenario))?\s*$/))) return { kind: 'save_top', all: true, text: message };
  if ((m = lower.match(/^\s*(?:save|keep|simpan)\s+(?:the\s+)?(?:top\s+)?(\d+)(?:\s+(?:teratas|terbaik|best|top|strategies|strategi))?\s*$/))) return { kind: 'save_top', n: parseInt(m[1], 10), text: message };
  // weather / monsoon downtime as a share
  if (/\b(?:downtime|down\s+time|waiting\s+on\s+weather|wow|weather|monsoon|musim\s+hujan|cuaca)\b/.test(lower) && (m = lower.match(/(\d+(?:\.\d+)?)\s*%/))) {
    const pct = parseFloat(m[1]);
    const tgt = lower.match(/\b(?:on|for|to|of|untuk|pada|di|bagi)\s+(?:all\s+|the\s+|setiap\s+|semua\s+)?(.+?)(?:\s+(?:work|activities|activity|pekerjaan|aktivitas))?\s*$/);
    const phrase = tgt ? tgt[1].replace(/^(?:the|all)\s+/, '').trim() : '';
    if (phrase && !/^(?:weather|monsoon|downtime|musim hujan|cuaca|the schedule|schedule|jadwal|the project|project)$/.test(phrase)) {
      const r = resourceByPhrase(project, phrase); if (!r) return unknown(project, phrase);
      return { kind: 'weather_downtime', pct, res: r.id, cal: null, text: message };
    }
    return { kind: 'weather_downtime', pct, res: null, cal: project.defaultCal || null, text: message };
  }
  // another / a second vessel or crew (new resource row)
  if ((m = t.match(/^(?:(?:add|bring\s+in|hire|mobili[sz]e|get|charter|use)\s+)?(?:a\s+|an\s+)?(?:another|second|one\s+more|extra|additional)\s+(.+)$/i)) || (m = t.match(/^(?:tambah(?:kan)?|sewa|mobilisasi)\s+(?:satu\s+|sebuah\s+|1\s+)?(?:kapal\s+|tim\s+|regu\s+|unit\s+)?(.+?)(?:\s+(?:lagi|kedua|tambahan|baru))?$/i))) {
    let phrase = m[1].replace(/\s*\(.*\)\s*$/, '').replace(/\s+as\s+a\s+(?:separate|new)\s+resource\s*$/i, '').replace(/\s+(?:sebagai\s+)?(?:sumber\s+daya|resource)\s+(?:baru|terpisah)\s*$/i, '').trim();
    if (/^\d/.test(phrase)) return null; // "add another 2 days": a duration edit
    const lk = phrase.match(/\s+(?:like|as|copied\s+from|same\s+as|seperti|mirip)\s+(?:the\s+)?(\S+)\s*$/i);
    let like = null;
    if (lk) { phrase = phrase.slice(0, lk.index).trim(); like = resourceByPhrase(project, lk[1]); if (!like) return unknown(project, lk[1]); }
    else { like = resourceByPhrase(project, phrase); if (!like) return unknown(project, phrase); }
    const taken = new Set((project.resources || []).map(r => r.name.toLowerCase())); let k = 2; while (taken.has((like.name + ' ' + k).toLowerCase())) k++;
    return { kind: 'add_resource', name: like.name + ' ' + k, cap: like.cap, like: like.id, text: message };
  }
  // capacity of an existing resource
  const scaleOf = (phrase, cap) => { const r = resourceByPhrase(project, phrase); return r && Number.isFinite(cap) && cap > 0 ? { kind: 'scale_resource', res: r.id, cap, text: message } : null; };
  if ((m = lower.match(/(?:run|use|have|with|pakai|gunakan)?\s*(\d+|two|three|four|five|six|dua|tiga|empat|lima|enam)\s+(.+?)\s+(?:in\s+parallel|at\s+once|at\s+the\s+same\s+time|secara\s+paralel|bersamaan|sekaligus)\s*$/))) { const r = resourceByPhrase(project, m[2]); if (r) return scaleOf(m[2], num(m[1]) * r.cap); }
  if ((m = lower.match(/^(?:run|use|have|with|pakai|gunakan)?\s*(\d+|two|three|four|five|six|dua|tiga|empat|lima|enam)\s+(.+)$/))) { const r = resourceByPhrase(project, m[2]); if (r) return scaleOf(m[2], num(m[1]) * r.cap); } // "two steel crews": twice the crew
  if ((m = lower.match(/^(?:double|gandakan|dua\s+kali(?:kan)?)\s+(?:the\s+)?(.+)$/))) { const r = resourceByPhrase(project, m[1]); if (r) return scaleOf(m[1], 2 * r.cap); if (!/\bduration|durasi\b/.test(lower) && !resolveTargets(project, m[1])) return null; }
  if ((m = lower.match(/\b(?:only\s+(?:had|have|has|with|use)|just|hanya(?:\s+ada|\s+punya|\s+pakai)?|cuma)\s+(\d+|one|two|three|four|five|six|satu|dua|tiga|empat|lima|enam)\s+(.+)$/))) { if (resourceByPhrase(project, m[2])) return scaleOf(m[2], num(m[1])); }
  if ((m = lower.match(/^(?:set|make|put|atur|jadikan)\s+(?:the\s+)?(.+?)\s+(?:pool\s+|capacity\s+|cap\s+|count\s+)?(?:to|at|=|menjadi|jadi|ke)\s+(\d+)\s*$/))) { if (resourceByPhrase(project, m[1])) return scaleOf(m[1], parseInt(m[2], 10)); }
  if ((m = lower.match(/^(?:the\s+)?(.+?)\s+(?:capacity|cap|count|pool|kapasitas)\s+(?:is|=|to|of|at|menjadi|jadi|sebesar)?\s*(\d+)\s*$/)) || (m = lower.match(/^(?:capacity|cap|kapasitas)\s+(?:of\s+)?(?:the\s+)?(.+?)\s+(?:is|=|to|menjadi|jadi|sebesar|ke)\s+(\d+)\s*$/))) { if (resourceByPhrase(project, m[1])) return scaleOf(m[1], parseInt(m[2], 10)); }
  // parallel work
  if ((m = t.match(/^(?:(?:run|do|execute|start|kerjakan|jalankan|lakukan|overlap|tumpang\s+tindihkan)\s+)?(?:both\s+)?(.+?)\s+(?:and|dan|&|with|dengan)\s+(.+?)\s+(?:in\s+parallel|at\s+the\s+same\s+time|concurrently|simultaneously|together|secara\s+paralel|secara\s+bersamaan|bersamaan|paralel)\s*$/i)) || (m = t.match(/^(?:overlap|tumpang\s+tindihkan)\s+(.+?)\s+(?:and|dan|with|dengan)\s+(.+)$/i))) {
    const out = []; for (const tok of [m[1], m[2]]) { const g = resolveTargets(project, tok); if (!g) return unknown(project, tok); out.push(...g.ids); }
    return { kind: 'parallelise', ids: [...new Set(out)], text: message };
  }
  if ((m = t.match(/^(?:run|do|execute|kerjakan|jalankan|lakukan)?\s*(?:both|all|semua|kedua)\s+(?:the\s+)?(.+?)\s+(?:in\s+parallel|at\s+the\s+same\s+time|concurrently|simultaneously|together|secara\s+paralel|bersamaan)\s*$/i))) {
    const g = resolveTargets(project, m[1]); if (!g) return unknown(project, m[1]);
    return g.ids.length > 1 ? { kind: 'parallelise', ids: g.ids, text: message } : clarify(`"${m[1]}" is one activity (${g.ids[0]}); name two or more to run in parallel.`);
  }
  // method / mode
  if ((m = t.match(/^(?:use|apply|gunakan|pakai|terapkan)\s+(?:the\s+)?(?:metode\s+|method\s+)?(.+?)\s+(?:method\s+|approach\s+|metode\s+)?(?:on|for|to|pada|untuk|di)\s+(.+)$/i)) || (m = t.match(/^(?:switch|change|convert|move|ubah|ganti)\s+(.+?)\s+(?:to|into|menjadi|jadi|ke)\s+(?!\d)(.+)$/i)) || (m = t.match(/^(.+?)\s+(?:uses?|using|menggunakan|memakai|dengan\s+metode)\s+(?!\d)(.+)$/i))) {
    const [tgt, meth] = /^(?:use|apply|gunakan|pakai|terapkan)/i.test(t) ? [m[2], m[1]] : /^(?:switch|change|convert|move|ubah|ganti)/i.test(t) ? [m[1], m[2]] : [m[1], m[2]];
    if (!/\b(?:duration|durasi|lag|day|days|hari|week|weeks|minggu|%)\b/i.test(t) && !/\bsequence|order|urutan\b/i.test(t)) {
      const mode = methodWord(meth);
      if (mode && !/^\d/.test(mode)) {
        const sc = methodScope(project, tgt); if (sc && sc.kind === 'clarify') return sc;
        if (sc) return { kind: 'change_method', ids: sc.ids, mode, scope: sc.scope, text: message };
        const g = resolveTargets(project, tgt); if (!g) return unknown(project, tgt); return { kind: 'change_method', ids: g.ids, mode, text: message };
      }
    }
  }
  // sequence of several items
  if ((m = t.match(/^(?:change|set|make|run|do|ubah|atur|jadikan)?\s*(?:the\s+)?(?:(.+?)\s+)?(?:installation\s+|install\s+|construction\s+|work\s+|instalasi\s+|pelaksanaan\s+)?(?:sequence|order|urutan)(?:\s+(?:of|for|untuk|dari)\s+(.+?))?(?:\s+(?:instalasi|pelaksanaan|pekerjaan))?\s+(?:to|as|menjadi|jadi|:)\s+(.+)$/i)) || (m = t.match(/^(?:sequence|urutkan|run|do|kerjakan)\s+(?:the\s+)?(.+?)\s+(?:as|in\s+the\s+order|dengan\s+urutan|urutannya)\s+(.+)$/i))) {
    const list = splitList(m[m.length - 1]);
    if (list.length >= 2) {
      const scopeRaw = (m.length === 4 ? (m[2] || (m[1] && !/^(?:the|installation|install|construction|work)$/i.test(m[1]) ? m[1] : '')) : m[1]) || '';
      const scopeTok = scopeRaw.replace(/^(?:the|all|semua)\s+/i, '').trim();
      const scope = scopeTok.startsWith('#') ? cleanToken(scopeTok.slice(1)) : scopeTok.toLowerCase();
      const groups = [];
      for (const tok of list) { const g = resolveTargets(project, tok, scopeTok.startsWith('#') ? '' : scope); if (!g) return unknown(project, tok); groups.push(g); }
      return { kind: 'resequence', ids: groups.flatMap(g => g.ids), groups, scope, mode: 'chain', text: message };
    }
  }
  // X before Y (b runs before a) and swap
  if (!/\b(?:lag|buffer|gap|days?|weeks?|hari|minggu)\b/i.test(t)) {
    if ((m = t.match(/^(?:swap|tukar|exchange)\s+(?:the\s+order\s+of\s+)?(.+?)\s+(?:and|dan|with|dengan)\s+(.+)$/i))) { const A = resolveTargets(project, m[1]), B = resolveTargets(project, m[2]); if (!A) return unknown(project, m[1]); if (!B) return unknown(project, m[2]); return { kind: 'swap_order', a: A.label, b: B.label, text: message }; }
    if ((m = t.match(/^(?:(?:do|run|start|build|install|execute|put|move|kerjakan|lakukan|jalankan|pasang|dahulukan)\s+)?(.+?)\s+(?:(?:goes|go|runs?|comes?|happens?|is\s+done|first,?\s*then)\s+)?(?:before|ahead\s+of|prior\s+to|sebelum|dulu\s+baru|lebih\s+dulu\s+dari)\s+(.+)$/i))) {
      const B = resolveTargets(project, m[1]), A = resolveTargets(project, m[2]); if (!B) return unknown(project, m[1]); if (!A) return unknown(project, m[2]);
      return { kind: 'swap_order', a: A.label, b: B.label, text: message };
    }
  }
  return null;
}
