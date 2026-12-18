// Support requests (T-16-03). Pure except the default transport, which keeps the request in a local
// outbox: there is no support backend yet (local only, rule 9). The support address is Enrico's (decision D9, 2026-10-03); the response targets
// below are still DRAFT.
export const SUPPORT_EMAIL = 'nriico103@gmail.com';
export const SEVERITIES = [
  { key: 'blocker', hours: 4 },   // DRAFT target: first reply within 4 business hours
  { key: 'major', hours: 8 },     // DRAFT: 1 business day
  { key: 'minor', hours: 24 },    // DRAFT: 3 business days
  { key: 'question', hours: 40 }, // DRAFT: 5 business days
];
export const severityOf = (key) => SEVERITIES.find(s => s.key === key) || SEVERITIES[SEVERITIES.length - 1];

// Diagnostics shown in full before sending, and sent only when the user ticks the box.
// No schedule content, file names or activity names: counts and versions only.
export function diagnostics({ version, locale, tab, userAgent, project }) {
  const d = { app: 'Solvarium ' + version, locale, tab, browser: userAgent || 'unknown' };
  if (project) Object.assign(d, { activities: project.activities, resources: project.resources, calendars: project.calendars });
  return d;
}

// Reference number: SM-YYMMDD-XXXX (4 base-36 characters).
export function reference(now = Date.now(), rand = Math.random) {
  const d = new Date(now), p = (n) => String(n).padStart(2, '0');
  const tail = Array.from({ length: 4 }, () => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(rand() * 34)]).join('');
  return `SM-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${tail}`;
}

export function ticketText(t) {
  return [`Reference: ${t.ref}`, `Severity: ${t.severity}`, `From: ${t.email || '(no email given)'}`, '', t.message,
    ...(t.diagnostics ? ['', 'Diagnostics:', ...Object.entries(t.diagnostics).map(([k, v]) => `  ${k}: ${v}`)] : [])].join('\n');
}
export const mailtoUrl = (t, to = SUPPORT_EMAIL) =>
  `mailto:${to}?subject=${encodeURIComponent(`[${t.ref}] ${t.severity} · ${t.message.split('\n')[0].slice(0, 60)}`)}&body=${encodeURIComponent(ticketText(t))}`;

// Build and send. Offline (or a failed transport) → the email fallback with the same reference.
export const OUTBOX_KEY = 'schedmate.support.outbox';
export const localOutbox = (storage = globalThis.localStorage) => async (t) => {
  const list = JSON.parse(storage.getItem(OUTBOX_KEY) || '[]');
  storage.setItem(OUTBOX_KEY, JSON.stringify([...list, t].slice(-50)));
};
import { bestEffort } from '../util/safe.js';

export async function sendSupport({ severity, email, message, includeDiagnostics, diag }, { online = true, transport, now, rand } = {}) {
  if (!String(message || '').trim()) return { ok: false, error: 'empty' };
  const t = { ref: reference(now, rand), severity: severityOf(severity).key, email: String(email || '').trim(), message: String(message).trim(), diagnostics: includeDiagnostics ? diag : null, at: new Date(now || Date.now()).toISOString() };
  if (online) {
    try { await (transport || localOutbox())(t); return { ok: true, ref: t.ref, via: 'app', ticket: t }; } catch (e) { bestEffort('support app transport fallback')(e); }
  }
  return { ok: true, ref: t.ref, via: 'email', mailto: mailtoUrl(t), ticket: t };
}
