// Scheduling agent — deterministic core, ported from the Python
// "Scheduling Agents" backend (intent.py / edits.py / agent.py fallback path)
// and adapted to the AIRL project model:
//   - no activity codes → WBS phases, resources, and name-contains take that role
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
  while ((m = re.exec(message))) out.push(m[1] || m[2]);
  return out;
}

function eqi(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
function inci(hay, needle) { return String(hay).toLowerCase().includes(String(needle).toLowerCase()); }

export function resolveMention(project, token) {
  const t = String(token).trim();
  if (!t) return null;
  for (const a of project.activities) if (eqi(a.id, t)) return { id: a.id, label: a.id + ' ' + a.name, kind: 'activity' };
  const wbsNames = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  for (const w of wbsNames) if (eqi(w, t)) return { id: w, label: w, kind: 'wbs' };
  for (const r of project.resources) if (eqi(r.id, t) || eqi(r.name, t)) return { id: r.id, label: r.name, kind: 'resource' };
  for (const a of project.activities) if (eqi(a.name, t)) return { id: a.id, label: a.id + ' ' + a.name, kind: 'activity' };
  // partial wbs / resource
  for (const w of wbsNames) if (inci(w, t)) return { id: w, label: w, kind: 'wbs' };
  for (const r of project.resources) if (inci(r.name, t)) return { id: r.id, label: r.name, kind: 'resource' };
  // a name fragment that matches ≥1 activity becomes a name-contains scope
  const hits = project.activities.filter(a => inci(a.name, t));
  if (hits.length === 1) return { id: hits[0].id, label: hits[0].id + ' ' + hits[0].name, kind: 'activity' };
  if (hits.length > 1) return { id: t, label: t, kind: 'name' };
  return null;
}

export function dedupeChips(chips) {
  const seen = new Set(); const out = [];
  for (const c of chips) { const k = c.kind + ':' + String(c.id).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(c); } }
  return out;
}

// plain-text inference: wbs phases, resources, exact activity names, then
// name fragments ("piling", "excavation") that hit multiple activities
export function inferPlainEntities(project, message) {
  const lower = message.toLowerCase();
  const chips = [];
  const wbsNames = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
  for (const w of wbsNames) if (lower.includes(w.toLowerCase())) chips.push({ id: w, label: w, kind: 'wbs' });
  for (const r of project.resources) if (lower.includes(r.name.toLowerCase())) chips.push({ id: r.id, label: r.name, kind: 'resource' });
  for (const a of project.activities) {
    if (lower.includes(a.name.toLowerCase())) chips.push({ id: a.id, label: a.id + ' ' + a.name, kind: 'activity' });
    else if (new RegExp('\\b' + a.id + '\\b', 'i').test(message)) chips.push({ id: a.id, label: a.id + ' ' + a.name, kind: 'activity' });
  }
  if (!chips.some(c => c.kind === 'activity' || c.kind === 'name')) {
    const words = [...new Set((lower.match(/[a-z]{4,}/g) || []))];
    const stop = new Set(['duration', 'days', 'weeks', 'delay', 'every', 'each', 'activities', 'activity', 'add', 'reduce', 'increase', 'after', 'before', 'lag', 'all', 'the', 'with', 'start', 'finish', 'critical', 'path', 'project', 'level', 'resources', 'resource', 'schedule', 'what', 'when', 'does', 'show', 'set', 'zero', 'float', 'optimize', 'weather', 'downtime', 'during', 'there'].map(String));
    for (const w of words) {
      if (stop.has(w)) continue;
      const hits = project.activities.filter(a => a.name.toLowerCase().includes(w));
      if (hits.length >= 2) chips.push({ id: w, label: w, kind: 'name' });
      else if (hits.length === 1) chips.push({ id: hits[0].id, label: hits[0].id + ' ' + hits[0].name, kind: 'activity' });
    }
  }
  return chips;
}

export function collectChips(project, message) {
  const chips = [];
  for (const tok of extractMentions(message)) {
    const c = resolveMention(project, tok);
    if (c) chips.push(c);
  }
  for (const c of inferPlainEntities(project, message)) chips.push(c);
  return dedupeChips(chips);
}

// ----------------------------------------------------------- filter
export function chipsToFilter(chips) {
  const f = { wbsIds: [], activityIds: [], resourceIds: [], nameContains: null };
  for (const c of chips) {
    if (c.kind === 'wbs') f.wbsIds.push(c.id);
    else if (c.kind === 'resource') f.resourceIds.push(c.id);
    else if (c.kind === 'activity') f.activityIds.push(c.id);
    else if (c.kind === 'name' && !f.nameContains) f.nameContains = c.id;
  }
  return f;
}

export function filterIsEmpty(f) {
  return !(f.wbsIds.length || f.activityIds.length || f.resourceIds.length || f.nameContains);
}

export function filterActivities(project, f) {
  let list = project.activities;
  if (f.wbsIds.length) { const set = new Set(f.wbsIds.map(x => x.toLowerCase())); list = list.filter(a => a.wbs && set.has(a.wbs.toLowerCase())); }
  if (f.resourceIds.length) list = list.filter(a => f.resourceIds.some(r => (a.req || {})[r] > 0));
  if (f.nameContains) list = list.filter(a => inci(a.name, f.nameContains) || inci(a.id, f.nameContains));
  if (f.activityIds.length) {
    const set = new Set(f.activityIds.map(x => x.toLowerCase()));
    if (f.wbsIds.length || f.resourceIds.length || f.nameContains) list = list.filter(a => set.has(a.id.toLowerCase()));
    else list = project.activities.filter(a => set.has(a.id.toLowerCase()));
  }
  return list;
}

// "every/all X" with a scope chip: drop lone activity ids so siblings aren't lost
const EVERY_CUES = /\b(every|each|all|any)\b/i;
export function impliesEvery(message) { return EVERY_CUES.test(message); }

export function coerceFilter(f, message, kind) {
  const every = impliesEvery(message) || kind === 'add_lag_after' || kind === 'add_lag_before';
  if (every && (f.wbsIds.length || f.resourceIds.length || f.nameContains)) {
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
  if (!m) return null;
  const days = daysFrom(parseFloat(m[1]), m[2] || 'days');
  return { kind: m[3] === 'after' ? 'add_lag_after' : 'add_lag_before', value: days };
}

export function parseDurationIntent(message) {
  const lower = message.toLowerCase();
  let m = lower.match(/(?:reduce|decrease|shorten|cut|compress|crash|accelerate)\s+(?:the\s+)?duration\s+of\s+.+?\s+by\s+(\d+(?:\.\d+)?)\s*%/)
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
  return null;
}

export function parseDelayIntent(message) {
  const lower = message.toLowerCase();
  let m = lower.match(/delay\s+.+?\s+by\s+(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
  if (m) return daysFrom(parseFloat(m[1]), m[2]);
  m = lower.match(/(?:push(?:\s+out)?|force)\s+(?:the\s+)?(?:start|finish)\s+(?:of\s+.+?\s+)?(?:by\s+)?(\d+(?:\.\d+)?)\s*(day|days|week|weeks)/);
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

export function detectIntent(message) {
  const lag = parseLagIntent(message);
  if (lag) return lag;
  const dur = parseDurationIntent(message);
  if (dur) return dur;
  const delay = parseDelayIntent(message);
  if (delay != null) return { kind: 'delay_start', value: delay };
  return { kind: 'unknown', value: 0 };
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
    return edits;
  }
  return edits;
}

export function applyEdits(project, edits) {
  // clone activities + links, leave the rest shared (calendars rebuilt by caller)
  const acts = project.activities.map(a => ({ ...a, preds: (a.preds || []).map(p => ({ ...p })), req: { ...a.req } }));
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
    }
  }
  return { ...project, activities: acts };
}

// ----------------------------------------------------------- summary
export function buildSummary(kind, value, chips, targetCount, every) {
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
  return `Edit ${scope}.`;
}

// ----------------------------------------------------------- full resolution
let seq = 0;
export function resolveEditIntent(project, message, filtOverride) {
  const { kind, value } = detectIntent(message);
  if (kind === 'unknown') return { kind, ok: false };
  const chips = collectChips(project, message);
  let filt = filtOverride || chipsToFilter(chips);
  filt = coerceFilter(filt, message, kind);
  const every = impliesEvery(message) || kind === 'add_lag_after' || kind === 'add_lag_before';
  const targets = filterIsEmpty(filt) ? [] : filterActivities(project, filt);
  const warnings = [];
  if (filterIsEmpty(filt)) warnings.push('Empty scope — name a WBS phase, crew, or activity (use #).');
  else if (!targets.length) warnings.push('The scope matched zero activities.');
  const edits = targets.length ? buildEdits(project, targets, { kind, value }) : [];
  if (targets.length && !edits.length) {
    warnings.push(kind === 'add_lag_after'
      ? 'No outgoing relationships on the matched activities — nothing to lag.'
      : kind === 'add_lag_before' || kind === 'delay_start'
        ? 'No incoming relationships on the matched activities — nothing to change.'
        : 'The operation changes nothing (values already equal).');
  }
  const summary = buildSummary(kind, value, chips, targets.length, every);
  return {
    kind, value, ok: edits.length > 0, chips, filter: filt, warnings, summary,
    targets: targets.map(a => a.id),
    proposal: edits.length ? { id: 'p' + (++seq) + '-' + Date.now(), status: 'pending', summary, kind, value, edits, chips } : null,
  };
}

// ----------------------------------------------------------- structural edits
// add/remove activities from chat — the piece the Python backend classified
// (add-activity-between) but never applied. Deterministic and reviewable like
// every other proposal.
export function parseStructural(project, message) {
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

  // add/insert/create [new] [N day] activity "Name" [of N days] (after|before) #X | between #X and #Y
  if (!/\b(?:add|insert|create)\b/.test(lower) || !/\bactivity\b/.test(lower)) return null;
  m = text.match(/(?:add|insert|create)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:(\d+(?:\.\d+)?)[\s-]*(?:day|days|d)\s+)?activity\s+(?:called\s+|named\s+)?(?:"([^"]+)"|'([^']+)')?\s*(?:of\s+(\d+(?:\.\d+)?)\s*(?:day|days|d)\s*)?(after|before|between)\s+(?:#"([^"]+)"|#?([A-Za-z0-9][\w-]*))(?:\s+and\s+(?:#"([^"]+)"|#?([A-Za-z0-9][\w-]*)))?/i);
  if (!m) return { type: 'add', error: 'Say it like: Add a new activity "Curing" of 5 days after #A9 — or … between #A9 and #A12.' };
  const dur = Math.max(0, Math.round(parseFloat(m[1] || m[4] || '5')));
  const name = (m[2] || m[3] || 'New activity').trim();
  const mode = m[5].toLowerCase();
  const aTok = m[6] || m[7];
  const bTok = m[8] || m[9];
  const a = resolveMention(project, aTok);
  if (!a || a.kind !== 'activity') return { type: 'add', error: `No activity matches "${aTok}".` };
  let b = null;
  if (mode === 'between') {
    if (!bTok) return { type: 'add', error: 'Between needs two anchors: … between #A9 and #A12.' };
    b = resolveMention(project, bTok);
    if (!b || b.kind !== 'activity') return { type: 'add', error: `No activity matches "${bTok}".` };
  }
  return { type: 'add', name, dur, mode, aId: a.id, bId: b ? b.id : null };
}

export function nextActivityId(project) {
  const prefix = /^[A-Za-z]+/.exec(project.activities[0].id)?.[0] || 'A';
  let n = project.activities.length + 1;
  const ids = new Set(project.activities.map(x => x.id.toUpperCase()));
  while (ids.has((prefix + n).toUpperCase())) n++;
  return prefix + n;
}

export function buildStructuralProposal(project, parsed) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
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

export function applyStructural(project, structural) {
  const acts = project.activities.map(x => ({ ...x, preds: (x.preds || []).map(p => ({ ...p })), req: { ...x.req } }));
  const byId = new Map(acts.map(x => [x.id, x]));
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
    return { ...project, activities: out };
  }
  const a = byId.get(structural.aId);
  const neu = {
    id: structural.newId, name: structural.name, dur: structural.dur,
    preds: [], req: {}, crash: null,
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
export function matchQuery(project, message) {
  const lower = message.toLowerCase();
  if (/\b(level\s+resources?|resource[- ]constrained|run\s+rcs|rcs\s+level|resolve\s+resource\s+(conflicts?|contention)|level\s+the\s+schedule)\b/.test(lower)) return { type: 'level' };
  if (/\b(optimi[sz]e|run\s+the\s+search|search\s+orderings)\b/.test(lower)) return { type: 'optimize' };
  if (/\b(dcma|schedule\s+health|14[- ]point)\b/.test(lower)) return { type: 'dcma' };
  const m = lower.match(/when\s+(?:does|is|will)\s+.+?\s+(start|finish|end)/);
  if (m) {
    const chips = collectChips(project, message);
    if (chips.length) return { type: 'when', qtype: m[1] === 'start' ? 'start' : 'finish', chip: chips[0], chips };
  }
  if (lower.includes('critical path')) return { type: 'critical' };
  if (/\bproject\s+duration\b|\bhow long\b.+\bproject\b/.test(lower)) return { type: 'duration' };
  if (/\bzero\s+float\b|\bno\s+float\b/.test(lower)) return { type: 'zerofloat' };
  if (/\bdrag\b/.test(lower) && /\b(what|which|show|highest|top|most)\b/.test(lower)) return { type: 'drag' };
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
