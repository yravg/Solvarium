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
//   targetOf(kind, id)               'schedule' | 'activity:<id>' | 'thread:<id>' in the form the server accepts
//   threads(comments)                the flat list as roots with their replies
export const orgRequest = (fetchImpl = globalThis.fetch) => async (method, path, body) => {
  try {
    const r = await fetchImpl(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch (e) { return { status: 0, body: { error: String((e && e.message) || e) } }; }
};

export const targetOf = (kind, id) => (kind === 'schedule' ? 'schedule' : kind + ':' + String(id).replace(/[^\w.:-]/g, '_').slice(0, 80));
export function threads(comments) {
  const roots = comments.filter(c => c.parentId == null).map(c => ({ ...c, replies: [] })), by = new Map(roots.map(r => [r.id, r]));
  for (const c of comments) if (c.parentId != null && by.has(c.parentId)) by.get(c.parentId).replies.push(c);
  return roots;
}

/** The saved inputs of a hosted workflow (ADM-011): the script, every file of the script's folder as text, the macros in force. */
export const workflowOf = (script, fs, macros = {}) => ({ script, files: Object.fromEntries(fs.list().map(p => [p, fs.text(p)])), macros });
export const workflowId = (name) => String(name).trim().toLowerCase().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'script';

const CHECKS = 'checks.tenant', wfId = (id) => 'workflow.' + id;
export function collabClient(request, org) {
  const at = (o = org) => '/api/orgs/' + encodeURIComponent(o);
  // 200 with a body -> { ok: true, ...pick(body) }; anything else -> the server's own sentence, or one that says the server is not there
  const go = async (method, path, body, pick = (b) => b) => {
    const r = await request(method, path, body);
    if (r.status === 200 && r.body) return { ...pick(r.body), ok: true, status: 200 };
    return { ok: false, status: r.status, error: (r.body && r.body.error) || (r.status ? 'HTTP ' + r.status : 'The server did not answer.'), body: r.body };
  };
  const q = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== ''));
  return {
    requests: () => go('GET', at() + '/access-requests', null, (b) => ({ rows: b.requests })),
    decide: (id, approve, role) => go('POST', at() + '/access-requests/' + id + '/' + (approve ? 'approve' : 'refuse'), { role }, (b) => ({ decision: b.status, role: b.role })),
    ask: (orgId, role, note) => go('POST', at(orgId) + '/access-requests', { role, note }, (b) => ({ id: b.id })),
    comments: (project, target) => go('GET', at() + '/comments' + q({ project, target }), null, (b) => ({ rows: b.comments })),
    post: (c) => go('POST', at() + '/comments', c, (b) => ({ comment: b })),
    removeComment: (id) => go('DELETE', at() + '/comments/' + id),
    beat: (project, focus) => go('POST', at() + '/presence', { project, focus }),
    revision: (kind, id) => go('GET', at() + '/records/' + kind + '/' + encodeURIComponent(id), null, (b) => ({ updatedAt: b.updatedAt, updatedBy: b.updatedBy })),
    saveWorkflow: (id, wf) => go('PUT', at() + '/records/setting/' + wfId(id), { data: wf }, (b) => ({ updatedAt: b.updatedAt })),
    runWorkflow: (id, dryRun) => go('POST', at() + '/workflows/' + encodeURIComponent(id) + '/run', { dryRun: !!dryRun }, (b) => ({ report: b })),
    /** -> { ok, lib (null when the organisation has none yet), base } */
    async loadChecks() {
      const r = await go('GET', at() + '/records/setting/' + CHECKS, null, (b) => ({ lib: b.data, base: b.updatedAt }));
      return r.status === 404 ? { ok: true, status: 404, lib: null, base: '' } : r;
    },
    /** Saves on the revision that was read: someone else's change since then answers { ok: false, status: 409, current: { lib, base } }. */
    async saveChecks(lib, base = '') {
      const r = await go('PUT', at() + '/records/setting/' + CHECKS, { data: lib, base }, (b) => ({ base: b.updatedAt }));
      const cur = r.status === 409 && r.body && r.body.current;
      return cur ? { ...r, current: { lib: cur.data, base: cur.updatedAt } } : r;
    },
  };
}
