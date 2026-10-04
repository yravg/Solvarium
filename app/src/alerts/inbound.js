// Inbound mail on the app side (INT-002, ALR-010): which schedule a mail refers to, and the text the alert starts from.
// The server has already cleaned the mail (server/inboundAlert.mjs); this only routes it. A mail whose schedule cannot be told stays in
// the inbox with a reason instead of landing on a guess (ALR-014 for schedules).
const norm = (s) => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

/** the project a mail refers to: its name appears in the subject or body as whole words. A name inside a longer matching name ("Harbour" in
 *  "Harbour Tower") is the same hit; two different schedules named = ambiguous, never a guess. */
export function routeMail(mail, projects) {
  const all = norm(mail.subject) + norm(mail.text);
  const hits = projects.filter(p => norm(p.name).trim() && all.includes(norm(p.name)));
  const top = hits.filter(p => !hits.some(o => o !== p && norm(o.name).includes(norm(p.name))));
  if (!top.length) return { projectId: null, reason: 'none' };
  return top.length === 1 ? { projectId: top[0].id, reason: 'name' } : { projectId: null, reason: 'ambiguous' };
}

/** subject + body without quoted reply lines and the signature, capped */
export function alertTextOf(mail) {
  const lines = String(mail.text || '').split(/\r?\n/);
  const cut = lines.findIndex(l => /^--\s*$/.test(l) || /^On .+ wrote:$/.test(l.trim()));
  const body = (cut < 0 ? lines : lines.slice(0, cut)).filter(l => !/^\s*>/.test(l)).join(' ').replace(/\s+/g, ' ').trim();
  return (String(mail.subject || '').trim() + (body ? '. ' + body : '')).slice(0, 1500);
}
