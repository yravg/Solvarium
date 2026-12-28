// namedActs split out of delayEvents.js so the comment mapper (analysis/drafts/comments.js, reached from the chat answer routes) does not pull the fragnet engine into the entry chunk.

export interface NamedActivityLike {
  id?: string | number | null;
  name?: string | null;
  [key: string]: unknown;
}

export interface NamedActsProjectLike<A extends NamedActivityLike = NamedActivityLike> {
  activities?: ReadonlyArray<A> | null;
}

export const esc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function namedActs<A extends NamedActivityLike>(text: unknown, project?: NamedActsProjectLike<A> | null): A[] {
  const lo = String(text || '').toLowerCase(), out: A[] = [];
  for (const a of (project && project.activities) || []) {
    const id = String(a.id || '');
    const byId = id.length >= 2 && new RegExp('(^|[^a-z0-9_-])' + esc(id.toLowerCase()) + '($|[^a-z0-9_-])').test(lo);
    const byName = Boolean(a.name && a.name.length > 5 && lo.includes(a.name.toLowerCase()));
    if (byId || byName) out.push(a);
    if (out.length >= 12) break;
  }
  return out;
}
