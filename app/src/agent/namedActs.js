// namedActs split out of delayEvents.js so the comment mapper (analysis/drafts/comments.js, reached from the chat answer routes) does not pull the fragnet engine into the entry chunk.
export const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function namedActs(text, project) {
  const lo = String(text || '').toLowerCase(), out = [];
  for (const a of (project && project.activities) || []) {
    const id = String(a.id || '');
    const byId = id.length >= 2 && new RegExp('(^|[^a-z0-9_-])' + esc(id.toLowerCase()) + '($|[^a-z0-9_-])').test(lo);
    const byName = a.name && a.name.length > 5 && lo.includes(a.name.toLowerCase());
    if (byId || byName) out.push(a);
    if (out.length >= 12) break;
  }
  return out;
}

