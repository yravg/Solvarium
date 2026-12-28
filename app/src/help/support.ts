// Support requests (T-16-03). Pure except the default transport, which keeps the request in a local
// outbox: there is no support backend yet (local only, rule 9). The support address is Enrico's (decision D9, 2026-10-03); the response targets
// below are still DRAFT.
import { bestEffort } from '../util/safe.js';

export type SupportSeverityKey = 'blocker' | 'major' | 'minor' | 'question';

export interface SupportSeverity {
  key: SupportSeverityKey;
  hours: number;
}

export interface SupportProjectCounts {
  activities: number;
  resources: number;
  calendars: number;
}

export interface SupportDiagnosticsInput {
  version: string;
  locale: string;
  tab: string;
  userAgent?: string;
  project?: SupportProjectCounts | null;
}

export interface SupportDiagnostics {
  app: string;
  locale: string;
  tab: string;
  browser: string;
  activities?: number;
  resources?: number;
  calendars?: number;
}

export interface SupportTicket {
  ref: string;
  severity: SupportSeverityKey;
  email: string;
  message: string;
  diagnostics: SupportDiagnostics | null;
  at: string;
}

export interface SupportStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SupportSubmissionInput {
  severity?: string;
  email?: string;
  message?: string;
  includeDiagnostics?: boolean;
  diag?: SupportDiagnostics | null;
}

export interface SendSupportOptions {
  online?: boolean;
  transport?: (ticket: SupportTicket) => Promise<unknown> | unknown;
  now?: number;
  rand?: () => number;
}

export type SendSupportResult =
  | { ok: false; error: 'empty' }
  | { ok: true; ref: string; via: 'app'; ticket: SupportTicket }
  | { ok: true; ref: string; via: 'email'; mailto: string; ticket: SupportTicket };

export const SUPPORT_EMAIL = 'nriico103@gmail.com';
export const SEVERITIES: readonly SupportSeverity[] = [
  { key: 'blocker', hours: 4 },   // DRAFT target: first reply within 4 business hours
  { key: 'major', hours: 8 },     // DRAFT: 1 business day
  { key: 'minor', hours: 24 },    // DRAFT: 3 business days
  { key: 'question', hours: 40 }, // DRAFT: 5 business days
];
export const severityOf = (key: string | undefined): SupportSeverity =>
  SEVERITIES.find((s) => s.key === key) || SEVERITIES[SEVERITIES.length - 1];

// Diagnostics shown in full before sending, and sent only when the user ticks the box.
// No schedule content, file names or activity names: counts and versions only.
export function diagnostics({ version, locale, tab, userAgent, project }: SupportDiagnosticsInput): SupportDiagnostics {
  const d: SupportDiagnostics = { app: 'Solvarium ' + version, locale, tab, browser: userAgent || 'unknown' };
  if (project) Object.assign(d, { activities: project.activities, resources: project.resources, calendars: project.calendars });
  return d;
}

// Reference number: SM-YYMMDD-XXXX (4 base-36 characters).
export function reference(now: number = Date.now(), rand: () => number = Math.random): string {
  const d = new Date(now);
  const p = (n: number): string => String(n).padStart(2, '0');
  const tail = Array.from({ length: 4 }, () => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(rand() * 34)]).join('');
  return `SM-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${tail}`;
}

export function ticketText(t: SupportTicket): string {
  return [
    `Reference: ${t.ref}`,
    `Severity: ${t.severity}`,
    `From: ${t.email || '(no email given)'}`,
    '',
    t.message,
    ...(t.diagnostics ? ['', 'Diagnostics:', ...Object.entries(t.diagnostics).map(([k, v]) => `  ${k}: ${v}`)] : []),
  ].join('\n');
}

export const mailtoUrl = (t: SupportTicket, to = SUPPORT_EMAIL): string =>
  `mailto:${to}?subject=${encodeURIComponent(`[${t.ref}] ${t.severity} · ${t.message.split('\n')[0].slice(0, 60)}`)}&body=${encodeURIComponent(ticketText(t))}`;

// Build and send. Offline (or a failed transport) → the email fallback with the same reference.
export const OUTBOX_KEY = 'schedmate.support.outbox';
export const localOutbox =
  (storage: SupportStorageLike = globalThis.localStorage) =>
  async (t: SupportTicket): Promise<void> => {
    const list = JSON.parse(storage.getItem(OUTBOX_KEY) || '[]') as SupportTicket[];
    storage.setItem(OUTBOX_KEY, JSON.stringify([...list, t].slice(-50)));
  };

export async function sendSupport(
  { severity, email, message, includeDiagnostics, diag }: SupportSubmissionInput,
  { online = true, transport, now, rand }: SendSupportOptions = {},
): Promise<SendSupportResult> {
  if (!String(message || '').trim()) return { ok: false, error: 'empty' };
  const t: SupportTicket = {
    ref: reference(now, rand),
    severity: severityOf(severity).key,
    email: String(email || '').trim(),
    message: String(message).trim(),
    diagnostics: includeDiagnostics ? (diag ?? null) : null,
    at: new Date(now || Date.now()).toISOString(),
  };
  if (online) {
    try {
      await (transport || localOutbox())(t);
      return { ok: true, ref: t.ref, via: 'app', ticket: t };
    } catch (e) {
      bestEffort('support app transport fallback')(e);
    }
  }
  return { ok: true, ref: t.ref, via: 'email', mailto: mailtoUrl(t), ticket: t };
}
