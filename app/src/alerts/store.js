// Alert store (ALR-001, 002, 010..014, 018..020): pure functions over one state object { alerts, settings, snapshot }, kept in project.ext.F76
// by the window. Nothing here reads the clock or makes ids: the caller passes `now` and `id`, so every result replays.
import { baselineOf, evaluate, deltas, fingerprint } from './metrics.js';
import { parseDisruption, applySpec, editSpec, specLine } from './disruption.js';
import { specFp, isStale, markStale } from './recommend.js';
import { normalizeSettings } from './rules.js';

export const emptyState = () => ({ v: 1, alerts: [], settings: normalizeSettings(), snapshot: null });
export const OPEN = ['needs_input', 'open', 'acknowledged'];
/** the number the tab badge shows (ALR-019) */
export const openCount = (st) => st.alerts.filter(a => OPEN.includes(a.status)).length;

const hist = (a, by, action, now, note) => ({ ...a, history: [...(a.history || []), { at: now, by, action, ...(note ? { note } : {}) }] });

/** cost, days and start-days-change of the baseline and of the do-nothing scenario, unrounded (ALR-001) */
export function scoreAlert(E, live, alert) {
  const base = baselineOf(E, live), dn = applySpec(live, alert.spec), m = evaluate(E, dn, E.makeOrder(dn, 'LST'), base);
  if (!m) return { ...alert, status: 'needs_input', question: 'With this change the schedule cannot be placed. Check the disruption.' };
  const { S, ...doNothing } = m;
  return { ...alert, baseline: { cost: base.cost, days: base.days, sdc: 0 }, doNothing, vsBaseline: deltas(doNothing, base), baseFp: fingerprint(live), specFp: specFp(alert.spec), line: specLine(live, alert.spec) };
}

/** a new alert from text: "created in app" or "email from x". A text that names no activity is kept as "needs input" with a question. */
export function createAlert(E, live, { id, text, source = 'app', from = '', by = '', now, startDate, title }) {
  const base = { id, title: title || String(text).trim().slice(0, 80), text: String(text).trim(), source, from, createdBy: by, createdAt: now, recs: [], history: [] };
  const r = parseDisruption(live, text, { startDate });
  const a = r.ok ? scoreAlert(E, live, { ...base, status: 'open', spec: r.spec }) : { ...base, status: 'needs_input', spec: null, question: r.question };
  return hist(a, by || from || 'system', 'created', now, source === 'app' ? 'created in app' : 'received by e-mail');
}
export const sourceLabel = (a) => (a.source === 'app' ? 'created in app' : a.source === 'rule' ? 'rule ' + a.rule : 'email' + (a.from ? ' from ' + a.from : ''));

/** the user answers the question: the answer is added to the text and parsed again; still unclear = the next question, no guess (ALR-014) */
export function answerAlert(E, live, alert, answer, { by = '', now, startDate } = {}) {
  const text = alert.text + ' ' + String(answer).trim(), r = parseDisruption(live, text, { startDate });
  if (!r.ok) return hist({ ...alert, text, question: r.question }, by, 'answered', now);
  return hist(scoreAlert(E, live, { ...alert, text, status: 'open', question: undefined, spec: r.spec }), by, 'answered', now);
}

/** the user edits the spec (ALR-012): rescored, and every recommendation of the alert goes stale (REC-004) */
export function changeSpec(E, live, alert, patch, { by = '', now } = {}) {
  const r = editSpec(live, alert.spec, patch);
  if (!r.ok) return { ok: false, error: r.error };
  const a = scoreAlert(E, live, { ...alert, spec: r.spec, status: alert.status === 'needs_input' ? 'open' : alert.status, question: undefined });
  return { ok: true, alert: hist({ ...a, recs: markStale(alert.recs || []) }, by, 'spec edited', now) };
}

/** one status step with who and when (ALR-018). A resolved alert keeps the accepted recommendation. */
export function setStatus(alert, action, { by = '', now, note, recId } = {}) {
  const to = { acknowledge: 'acknowledged', dismiss: 'dismissed', reopen: 'open', resolve: 'resolved' }[action];
  if (!to) return alert;
  const a = { ...alert, status: to };
  if (action === 'acknowledge') { a.acknowledgedBy = by; a.acknowledgedAt = now; }
  if (action === 'resolve' && recId) { a.resolvedBy = by; a.resolvedAt = now; a.acceptedRecId = recId; }
  return hist(a, by, action, now, note);
}

/** results are old when the live plan or the spec moved (REC-004): the alert carries a flag the window shows */
export const withStale = (live, alert) => (alert.spec && isStale(live, alert) ? { ...alert, stale: true } : alert);

// ---- duplicates (ALR-020) and recurring issues (ALR-018)
const STOP = new Set(['no', 'the', 'a', 'an', 'and', 'of', 'to', 'at', 'in', 'on', 'for', 'access', 'from', 'until', 'by']);
const words = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, '')).filter(w => !STOP.has(w)));
const jaccard = (x, y) => { let i = 0; for (const w of x) if (y.has(w)) i++; return x.size + y.size - i ? i / (x.size + y.size - i) : 0; };
const specKey = (a) => (a.spec ? [a.spec.kind, a.spec.value, a.spec.resourceId || '', [...a.spec.targets].sort().join(',')].join('|') : null);
/** pairs of alerts that probably describe one event: the same spec, or at least 60 % shared meaningful words (the demo pair "Piers 1, 2 No Access Nov 2025" / "No Pier 1 & 2 Nov 2025") */
export function findDuplicates(alerts) {
  const out = [];
  for (let i = 0; i < alerts.length; i++) for (let j = i + 1; j < alerts.length; j++) {
    const a = alerts[i], b = alerts[j];
    if (a.status === 'dismissed' || b.status === 'dismissed') continue;
    const k = specKey(a), same = k && k === specKey(b), sim = jaccard(words(a.title || a.text), words(b.title || b.text));
    if (same || sim >= 0.6) out.push({ a: a.id, b: b.id, reason: same ? 'same disruption' : 'similar text', score: same ? 1 : Math.round(sim * 100) / 100 });
  }
  return out;
}
/** issues that came up again: alerts grouped by what they hit (the targets, or the resource) ; count >= 2 only, most frequent first */
export function recurring(alerts) {
  const g = new Map();
  for (const a of alerts) {
    if (!a.spec) continue;
    const keys = a.spec.kind === 'set_capacity' ? ['resource:' + a.spec.resourceId] : a.spec.targets.map(t => 'activity:' + t);
    for (const k of keys) { const e = g.get(k) || { key: k, count: 0, ids: [], last: 0 }; e.count++; e.ids.push(a.id); e.last = Math.max(e.last, a.createdAt || 0); g.set(k, e); }
  }
  return [...g.values()].filter(e => e.count >= 2).sort((x, y) => y.count - x.count || y.last - x.last || x.key.localeCompare(y.key));
}

/** a rule finding (rules.js) as an alert; null when an open alert already carries the same key, so a repeat run raises nothing twice */
export function raiseRuleAlert(st, finding, { id, now, by = 'rules' }) {
  if (st.alerts.some(a => a.ruleKey === finding.key && OPEN.includes(a.status))) return null;
  return hist({ id, title: finding.title, text: finding.detail, source: 'rule', from: '', createdBy: by, createdAt: now, status: 'open', spec: null, ruleKey: finding.key, rule: finding.rule, ids: finding.ids, roles: finding.roles, recs: [], history: [] }, by, 'created', now, 'raised by rule ' + finding.rule);
}

export const upsert = (st, alert) => ({ ...st, alerts: st.alerts.some(a => a.id === alert.id) ? st.alerts.map(a => (a.id === alert.id ? alert : a)) : [alert, ...st.alerts] });
