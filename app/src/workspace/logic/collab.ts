// The collaboration client of the windows (PlanLab COL-001, COL-004, COL-006, ADM-011, HCK-003): the organisation routes of server/collab.mjs,
// server/scripts.mjs and the organisation records, as calls a window can show the answer of. Pure: the window gives the fetch.
//
//   orgRequest(fetchImpl)            -> request(method, path, body) -> { status, body }; never throws (no server = status 0 with the reason)
//   collabClient(request, org)       every call answers { ok, status, error?, ... } and never throws: a refusal is text the person can read
//     requests() / decide(id, approve, role) / ask(orgId, role, note)        access requests (COL-004)
//     comments(project, target) / post({ project, target, body, parentId }) / removeComment(id)   comments (COL-006)
//     beat(project, focus)           presence heartbeat: who has the schedule open now (COL-001)
//     revision(kind, id)             who last saved a record and when (COL-001: a change by someone else is noticed by polling)
//     saveWorkflow(id, wf) / runWorkflow(id, dryRun)                         hosted re-runnable workflows (ADM-011)
//     loadChecks() / saveChecks(lib, base)                                   the organisation's own health checks (HCK-003)
//     shareReport(title, summary, to)  mail a report summary to members of the organisation (HCK-007)
//     triggers() / takeTriggers(ids)   the trigger events waiting for the routines (ENG-004)
//     streamUrl(project)             the address of the organisation's event stream (COL-001 push channel, server/collab.mjs)
//   liveChannel({ url, on, poll })   the push transport with polling as its fallback: events arrive over the browser's EventSource; while the
//                                    stream is not open (no EventSource, an older server, a dropped connection) `poll` runs every pollMs instead
//   savedByOther(event, id, me)      a 'record' event that says someone else saved the version this editor has open
//   targetOf(kind, id)              'schedule' | 'activity:<id>' | 'phase:<code>' | 'thread:<id>' in the form the server accepts
//   commentCounts(rows)              comments per target (the count on a Gantt phase row)
//   threads(comments)                the flat list as roots with their replies
export type OrgRequestFn = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>;

export interface CollabComment {
  id: string | number;
  target?: string;
  parentId?: string | number | null;
  body?: string;
  [k: string]: any;
}

export interface CollabThread extends CollabComment {
  replies: CollabComment[];
}

export interface LiveChannelOptions {
  url?: string;
  on: (type: string, data: any) => void;
  poll: () => void;
  pollMs?: number;
  onMode?: (mode: 'push' | 'poll') => void;
  EventSourceImpl?: typeof EventSource;
}

export interface LiveChannelHandle {
  close: () => void;
  mode: () => 'push' | 'poll';
}

export const orgRequest = (fetchImpl: typeof fetch = globalThis.fetch): OrgRequestFn => async (method, path, body) => {
  try {
    const r = await fetchImpl(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch (e: any) { return { status: 0, body: { error: String((e && e.message) || e) } }; }
};

/** G-06: the activities a phase (a WBS node) holds, for the line under the Phase select. */
export const phaseInfo = (node: { all: string[] } | null | undefined) => (node ? { n: node.all.length, ids: node.all.slice(0, 6).join(', ') + (node.all.length > 6 ? ', ...' : '') } : null);
/** G-06: a server older than the app refuses a phase target with its own list of targets, which has no phase in it. */
export const oldServerRefusal = (kind: string, status: number, error?: string): boolean => kind === 'phase' && status === 400 && /target is/i.test(error || '') && !/phase/i.test(error || '');
export const targetOf = (kind: string, id?: unknown): string => (kind === 'schedule' ? 'schedule' : kind + ':' + String(id).replace(/[^\w.:-]/g, '_').slice(0, 80));
/** G-06: how many comments (replies included) each target holds, for the optional count on a Gantt phase row. ASSUMED: replies count. */
export const commentCounts = (rows: CollabComment[] | null | undefined): Record<string, number> => (rows || []).reduce<Record<string, number>>((o, c) => { if (c && c.target) o[c.target] = (o[c.target] || 0) + 1; return o; }, {});
/** G-06: a comment time as on the board, "09 Jan 09:14" (the clock the server wrote, no zone shift). Anything else is shown as it came. */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const commentStamp = (iso: unknown): string => { const m = /^\d{4}-(\d\d)-(\d\d)[T ](\d\d:\d\d)/.exec(String(iso || '')); return m && MON[Number(m[1]) - 1] ? m[2] + ' ' + MON[Number(m[1]) - 1] + ' ' + m[3] : String(iso || ''); };
/** G-06: the "Here now" chip: name, where they are (the schedule too), a tick when that is the thread this person has open. */
export const hereChip = (u: { name: string; focus?: string | null }, target?: string | null): string => (u.focus && u.focus === target ? '✓ ' : '') + u.name + (u.focus ? ' · ' + u.focus.replace(':', ' ') : '');
export function threads(comments: CollabComment[]): CollabThread[] {
  const roots: CollabThread[] = comments.filter(c => c.parentId == null).map(c => ({ ...c, replies: [] })), by = new Map(roots.map(r => [r.id, r]));
  for (const c of comments) if (c.parentId != null && by.has(c.parentId)) by.get(c.parentId)!.replies.push(c);
  return roots;
}

// FEAT-21: the schedule key the server files comments under (the F74 Team rule), shared by the inspector's activity comments
export const scheduleKey = (app: Record<string, any> | null | undefined): string => { const a = app && app.projActive ? app.projActive() : null; return (a && a.project.code) || (app && app.project && app.project.name) || 'schedule'; };

export const LIVE_EVENTS = ['hello', 'record', 'presence', 'comment', 'audit', 'change'] as const;
/**
 * on(type, data) gets every event of LIVE_EVENTS; poll() is the fallback (and the first read). It runs once at the start, every pollMs while the
 * stream is not open, and once each time the stream opens again (what was missed while it was down). onMode('push' | 'poll') says which one
 * is in force. -> { close(), mode() }
 */
export function liveChannel({ url, on, poll, pollMs = 20000, onMode = () => {}, EventSourceImpl = globalThis.EventSource }: LiveChannelOptions): LiveChannelHandle {
  let timer: ReturnType<typeof setInterval> | null = null, es: EventSource | null = null, closed = false;
  const polling = (yes: boolean) => { if (yes && !timer && !closed) { timer = setInterval(poll, pollMs); onMode('poll'); } else if (!yes && timer) { clearInterval(timer); timer = null; if (!closed) onMode('push'); } };
  poll(); polling(true);
  if (EventSourceImpl && url) {
    try {
      es = new EventSourceImpl(url, { withCredentials: true });
      es.onopen = () => { polling(false); if (!closed) poll(); };
      es.onerror = () => polling(true); // the browser reconnects by itself unless the server refused (then polling is what is left)
      for (const type of LIVE_EVENTS) es.addEventListener(type, (e: MessageEvent) => { let d = null; try { d = JSON.parse(e.data); } catch { return; } if (!closed) on(type, d); });
    } catch { es = null; }
  }
  return { close() { closed = true; polling(false); if (es) es.close(); }, mode: () => (timer ? 'poll' : 'push') };
}
export const savedByOther = (d: Record<string, any> | null | undefined, versionId: string | number, me: string | number | null | undefined): boolean => !!d && d.kind === 'version' && String(d.id) === String(versionId) && !d.deleted && d.updatedBy !== me;

/** The saved inputs of a hosted workflow (ADM-011): the script, every file of the script's folder as text, the macros in force. */
export const workflowOf = (script: string, fs: { list: () => string[]; text: (p: string) => string }, macros: Record<string, unknown> = {}) => ({ script, files: Object.fromEntries(fs.list().map(p => [p, fs.text(p)])), macros });
export const workflowId = (name: string): string => String(name).trim().toLowerCase().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'script';

const CHECKS = 'checks.tenant', wfId = (id: string) => 'workflow.' + id;
export function collabClient(request: OrgRequestFn, org: string | number | null | undefined) {
  const at = (o: string | number | null | undefined = org) => '/api/orgs/' + encodeURIComponent(String(o ?? ''));
  // 200 with a body -> { ok: true, ...pick(body) }; anything else -> the server's own sentence, or one that says the server is not there
  const go = async (method: string, path: string, body?: unknown, pick: (b: any) => Record<string, any> = (b) => b): Promise<any> => {
    const r = await request(method, path, body);
    if (r.status === 200 && r.body) return { ...pick(r.body), ok: true, status: 200 };
    return { ok: false, status: r.status, error: (r.body && r.body.error) || (r.status ? 'HTTP ' + r.status : 'The server did not answer.'), body: r.body };
  };
  const q = (o: Record<string, unknown>) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
  return {
    requests: () => go('GET', at() + '/access-requests', null, (b) => ({ rows: b.requests })),
    decide: (id: string | number, approve: boolean, role?: string | null) => go('POST', at() + '/access-requests/' + id + '/' + (approve ? 'approve' : 'refuse'), { role }, (b) => ({ decision: b.status, role: b.role })),
    ask: (orgId: string, role: string, note?: string | null) => go('POST', at(orgId) + '/access-requests', { role, note }, (b) => ({ id: b.id })),
    comments: (project: string | number, target?: string | null) => go('GET', at() + '/comments' + q({ project, target }), null, (b) => ({ rows: b.comments })),
    post: (c: Record<string, unknown>) => go('POST', at() + '/comments', c, (b) => ({ comment: b })),
    removeComment: (id: string | number) => go('DELETE', at() + '/comments/' + id),
    beat: (project: string | number, focus?: string | null) => go('POST', at() + '/presence', { project, focus }),
    /** HCK-007: mail a report summary to members of the organisation -> { ok, sent, delivered } (delivered false: no mail provider on the server) */
    shareReport: (title: string, summary: string, to: string[]) => go('POST', at() + '/reports/share', { title, summary, to }, (b) => ({ sent: b.sent, delivered: b.delivered })),
    /** ENG-004: trigger events waiting for the app (cadence from the host's cron, schedule-update on a version save, email on an inbound mail) */
    triggers: () => go('GET', at() + '/triggers', null, (b) => ({ events: b.events })),
    takeTriggers: (ids: Array<string | number>) => go('POST', at() + '/triggers/take', { ids }, (b) => ({ taken: b.taken })),
    streamUrl: (project: string | number) => at() + '/stream' + q({ project }),
    revision: (kind: string, id: string | number | null) => go('GET', at() + '/records/' + kind + '/' + encodeURIComponent(String(id ?? '')), null, (b) => ({ updatedAt: b.updatedAt, updatedBy: b.updatedBy })),
    loadWorkflow: (id: string | number) => go('GET', at() + '/records/setting/' + wfId(String(id)) + '?optional=1', null, (b) => ({ data: b.missing ? null : b.data, updatedAt: b.updatedAt || null })),
    saveWorkflow: (id: string | number, wf: unknown) => go('PUT', at() + '/records/setting/' + wfId(String(id)), { data: wf }, (b) => ({ updatedAt: b.updatedAt })),
    runWorkflow: (id: string | number, dryRun?: boolean) => go('POST', at() + '/workflows/' + encodeURIComponent(String(id)) + '/run', { dryRun: !!dryRun }, (b) => ({ report: b })),
    /** -> { ok, lib (null when the organisation has none yet), base } */
    async loadChecks() {
      const r = await go('GET', at() + '/records/setting/' + CHECKS, null, (b) => ({ lib: b.data, base: b.updatedAt }));
      return r.status === 404 ? { ok: true, status: 404, lib: null, base: '' } : r;
    },
    /** Saves on the revision that was read: someone else's change since then answers { ok: false, status: 409, current: { lib, base } }. */
    async saveChecks(lib: unknown, base = '') {
      const r = await go('PUT', at() + '/records/setting/' + CHECKS, { data: lib, base }, (b) => ({ base: b.updatedAt }));
      const cur = r.status === 409 && r.body && r.body.current;
      return cur ? { ...r, current: { lib: cur.data, base: cur.updatedAt } } : r;
    },
  };
}
