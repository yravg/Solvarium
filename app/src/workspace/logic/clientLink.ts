export interface ClientComment {
  id: string;
  text: string;
  by: string;
  activity: string | null;
  parent: string | null;
  at: string;
}

export interface ClientCommentThread extends ClientComment {
  replies: ClientCommentThread[];
}

export interface MakeCommentInput {
  text?: unknown;
  by?: unknown;
  activity?: unknown;
  parent?: unknown;
  at?: unknown;
  id?: unknown;
}

export type MakeCommentResult =
  | { ok: true; comment: ClientComment }
  | { ok: false; error: string };

export type AddCommentResult =
  | { ok: true; comment: ClientComment; comments: ClientComment[] }
  | { ok: false; error: string; comments: ClientComment[] };

const TOKEN_ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const TEXT_MAX = 2000, BY_MAX = 80, ACT_MAX = 40;

export function mintToken(rng: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 22; i++) s += TOKEN_ALPH[(rng() * TOKEN_ALPH.length) | 0];
  return s;
}

export const isToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9]{16,48}$/.test(t);

export function makeComment({ text, by, activity, parent, at, id }: MakeCommentInput = {}, clock: () => string = () => new Date().toISOString()): MakeCommentResult {
  const body = String(text == null ? '' : text).trim().slice(0, TEXT_MAX);
  if (!body) return { ok: false, error: 'Write a comment.' };
  return {
    ok: true,
    comment: {
      id: id != null ? String(id) : 'c' + Math.random().toString(36).slice(2, 10),
      text: body,
      by: String(by == null ? '' : by).trim().slice(0, BY_MAX) || 'Guest',
      activity: activity == null || activity === '' ? null : String(activity).slice(0, ACT_MAX),
      parent: parent == null || parent === '' ? null : String(parent).slice(0, 40),
      at: String(at || clock()).slice(0, 40),
    },
  };
}

export function addComment(list: ClientComment[] | null | undefined, input?: MakeCommentInput, clock?: () => string): AddCommentResult {
  const r = makeComment(input, clock);
  if (!r.ok) return { ok: false, error: r.error, comments: list || [] };
  if (r.comment.parent && !(list || []).some((c) => c.id === r.comment.parent)) {
    return { ok: false, error: 'That reply has no parent comment.', comments: list || [] };
  }
  return { ok: true, comment: r.comment, comments: [...(list || []), r.comment] };
}

export function threadOf(list: ClientComment[] | null | undefined): ClientCommentThread[] {
  const rows = list || [], byParent = new Map<string, ClientComment[]>();
  for (const c of rows) {
    const k = c.parent || '';
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k)!.push(c);
  }
  const nest = (parent: string | null): ClientCommentThread[] => (byParent.get(parent || '') || []).map((c) => ({ ...c, replies: nest(c.id) }));
  return nest(null);
}

export function pageUrl(appUrl: string | null | undefined, token: string): string {
  const base = String(appUrl || '').replace(/\/+$/, '');
  return base + '/r/' + encodeURIComponent(token);
}

export function commentsApi(appUrl: string | null | undefined, token: string): string {
  const base = String(appUrl || '').replace(/\/+$/, '');
  return base + '/api/client-link/' + encodeURIComponent(token) + '/comments';
}
