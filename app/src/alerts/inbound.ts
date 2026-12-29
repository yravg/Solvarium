// Inbound mail on the app side (INT-002, ALR-010): which schedule a mail refers to, and the text the alert starts from.
// The server has already cleaned the mail (server/inboundAlert.mjs); this only routes it. A mail whose schedule cannot be told stays in
// the inbox with a reason instead of landing on a guess (ALR-014 for schedules).
export interface InboundMail {
  subject?: string | null;
  text?: string | null;
}

export interface RoutableProject {
  id: string;
  name?: string | null;
}

export interface RouteMailResult {
  projectId: string | null;
  reason: 'none' | 'name' | 'ambiguous';
}

const norm = (s: unknown): string => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

export function routeMail(mail: InboundMail, projects: readonly RoutableProject[]): RouteMailResult {
  const all = norm(mail.subject) + norm(mail.text);
  const hits = projects.filter(p => norm(p.name).trim() && all.includes(norm(p.name)));
  const top = hits.filter(p => !hits.some(o => o !== p && norm(o.name).includes(norm(p.name))));
  if (!top.length) return { projectId: null, reason: 'none' };
  return top.length === 1 ? { projectId: top[0].id, reason: 'name' } : { projectId: null, reason: 'ambiguous' };
}

export function alertTextOf(mail: InboundMail): string {
  const lines = String(mail.text || '').split(/\r?\n/);
  const cut = lines.findIndex(l => /^--\s*$/.test(l) || /^On .+ wrote:$/.test(l.trim()));
  const body = (cut < 0 ? lines : lines.slice(0, cut)).filter(l => !/^\s*>/.test(l)).join(' ').replace(/\s+/g, ' ').trim();
  return (String(mail.subject || '').trim() + (body ? '. ' + body : '')).slice(0, 1500);
}
