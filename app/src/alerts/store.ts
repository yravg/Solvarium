// Alert store (ALR-001, 002, 010..014, 018..020): pure functions over one state object { alerts, settings, snapshot }, kept in project.ext.F76
// by the window. Nothing here reads the clock or makes ids: the caller passes `now` and `id`, so every result replays.
import { baselineOf, evaluate, deltas, fingerprint } from './metrics.ts';
import { parseDisruption, applySpec, editSpec, specLine } from './disruption.ts';
import { specFp, isStale, markStale } from './recommend.ts';
import { normalizeSettings } from './rules.ts';

export interface AlertState {
  v: number;
  alerts: any[];
  settings: ReturnType<typeof normalizeSettings>;
  snapshot: any;
}

export const emptyState = (): AlertState => ({ v: 1, alerts: [], settings: normalizeSettings(), snapshot: null });
export const OPEN = ['needs_input', 'open', 'acknowledged'];
export const openCount = (st: { alerts: readonly any[] }): number => st.alerts.filter(a => OPEN.includes(a.status)).length;

const hist = (a: any, by: string, action: string, now?: number, note?: string) => ({ ...a, history: [...(a.history || []), { at: now, by, action, ...(note ? { note } : {}) }] });

export function scoreAlert(E: any, live: any, alert: any) {
  const base = baselineOf(E, live), dn = applySpec(live, alert.spec), m = evaluate(E, dn, E.makeOrder(dn, 'LST'), base);
  if (!m) return { ...alert, status: 'needs_input', question: 'With this change the schedule cannot be placed. Check the disruption.' };
  const { S, ...doNothing } = m;
  return { ...alert, baseline: { cost: base.cost, days: base.days, sdc: 0 }, doNothing, vsBaseline: deltas(doNothing, base), baseFp: fingerprint(live), specFp: specFp(alert.spec), line: specLine(live, alert.spec) };
}

export function createAlert(E: any, live: any, { id, text, source = 'app', from = '', by = '', now, startDate, title }: { id: string; text: string; source?: string; from?: string; by?: string; now?: number; startDate?: string; title?: string }) {
  const base = { id, title: title || String(text).trim().slice(0, 80), text: String(text).trim(), source, from, createdBy: by, createdAt: now, recs: [], history: [] };
  const r = parseDisruption(live, text, { startDate });
  const a = r.ok ? scoreAlert(E, live, { ...base, status: 'open', spec: r.spec }) : { ...base, status: 'needs_input', spec: null, question: r.question };
  return hist(a, by || from || 'system', 'created', now, source === 'app' ? 'created in app' : 'received by e-mail');
}
export const sourceLabel = (a: any): string => (a.source === 'app' ? 'created in app' : a.source === 'rule' ? 'rule ' + a.rule : 'email' + (a.from ? ' from ' + a.from : ''));

export function answerAlert(E: any, live: any, alert: any, answer: string, { by = '', now, startDate }: { by?: string; now?: number; startDate?: string } = {}) {
  const text = alert.text + ' ' + String(answer).trim(), r = parseDisruption(live, text, { startDate });
  if (!r.ok) return hist({ ...alert, text, question: r.question }, by, 'answered', now);
  return hist(scoreAlert(E, live, { ...alert, text, status: 'open', question: undefined, spec: r.spec }), by, 'answered', now);
}

export function changeSpec(E: any, live: any, alert: any, patch: Record<string, any>, { by = '', now }: { by?: string; now?: number } = {}) {
  const r = editSpec(live, alert.spec, patch);
  if (!r.ok) return { ok: false as const, error: r.error };
  const a = scoreAlert(E, live, { ...alert, spec: r.spec, status: alert.status === 'needs_input' ? 'open' : alert.status, question: undefined });
  return { ok: true as const, alert: hist({ ...a, recs: markStale(alert.recs || []) }, by, 'spec edited', now) };
}

export function setStatus(alert: any, action: 'acknowledge' | 'dismiss' | 'reopen' | 'resolve' | string, { by = '', now, note, recId }: { by?: string; now?: number; note?: string; recId?: string } = {}) {
  const to = ({ acknowledge: 'acknowledged', dismiss: 'dismissed', reopen: 'open', resolve: 'resolved' } as Record<string, string>)[action];
  if (!to) return alert;
  const a: any = { ...alert, status: to };
  if (action === 'acknowledge') { a.acknowledgedBy = by; a.acknowledgedAt = now; }
  if (action === 'resolve' && recId) { a.resolvedBy = by; a.resolvedAt = now; a.acceptedRecId = recId; }
  return hist(a, by, action, now, note);
}

export const withStale = (live: any, alert: any) => (alert.spec && isStale(live, alert) ? { ...alert, stale: true } : alert);

const STOP = new Set(['no', 'the', 'a', 'an', 'and', 'of', 'to', 'at', 'in', 'on', 'for', 'access', 'from', 'until', 'by']);
const words = (s: unknown): Set<string> => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, '')).filter(w => !STOP.has(w)));
const jaccard = (x: Set<string>, y: Set<string>): number => { let i = 0; for (const w of x) if (y.has(w)) i++; return x.size + y.size - i ? i / (x.size + y.size - i) : 0; };
const specKey = (a: any): string | null => (a.spec ? [a.spec.kind, a.spec.value, a.spec.resourceId || '', [...a.spec.targets].sort().join(',')].join('|') : null);
export function findDuplicates(alerts: readonly any[]) {
  const out: Array<{ a: string; b: string; reason: string; score: number }> = [];
  for (let i = 0; i < alerts.length; i++) for (let j = i + 1; j < alerts.length; j++) {
    const a = alerts[i], b = alerts[j];
    if (a.status === 'dismissed' || b.status === 'dismissed') continue;
    const k = specKey(a), same = Boolean(k && k === specKey(b)), sim = jaccard(words(a.title || a.text), words(b.title || b.text));
    if (same || sim >= 0.6) out.push({ a: a.id, b: b.id, reason: same ? 'same disruption' : 'similar text', score: same ? 1 : Math.round(sim * 100) / 100 });
  }
  return out;
}
export function recurring(alerts: readonly any[]) {
  const g = new Map<string, { key: string; count: number; ids: string[]; last: number }>();
  for (const a of alerts) {
    if (!a.spec) continue;
    const keys: string[] = a.spec.kind === 'set_capacity' ? ['resource:' + a.spec.resourceId] : a.spec.targets.map((t: string) => 'activity:' + t);
    for (const k of keys) { const e = g.get(k) || { key: k, count: 0, ids: [], last: 0 }; e.count++; e.ids.push(a.id); e.last = Math.max(e.last, a.createdAt || 0); g.set(k, e); }
  }
  return [...g.values()].filter(e => e.count >= 2).sort((x, y) => y.count - x.count || y.last - x.last || x.key.localeCompare(y.key));
}

export function raiseRuleAlert(st: { alerts: readonly any[] }, finding: any, { id, now, by = 'rules' }: { id: string; now?: number; by?: string }) {
  if (st.alerts.some(a => a.ruleKey === finding.key && OPEN.includes(a.status))) return null;
  return hist({ id, title: finding.title, text: finding.detail, source: 'rule', from: '', createdBy: by, createdAt: now, status: 'open', spec: null, ruleKey: finding.key, rule: finding.rule, ids: finding.ids, roles: finding.roles, recs: [], history: [] }, by, 'created', now, 'raised by rule ' + finding.rule);
}

export const upsert = (st: AlertState, alert: any): AlertState => ({ ...st, alerts: st.alerts.some(a => a.id === alert.id) ? st.alerts.map(a => (a.id === alert.id ? alert : a)) : [alert, ...st.alerts] });
