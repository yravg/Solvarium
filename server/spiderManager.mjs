// Spider engine instance manager — the counterpart of Spider Project Professional's
// AllowMultipleSpiders / AllowMultipleSpidersNet / CurSpider configuration.
//
// The original Spider Project software can run multiple Spider engine instances:
//   AllowMultipleSpiders      — allow multiple engine instances in one process
//   AllowMultipleSpidersNet   — allow multiple networked instances
//   CurSpider                 — the current (active) engine instance
//
// In Solvarium, each "Spider instance" is a computation context: a project + its Spider source +
// the leveling options + the unit. The instance manager tracks them, so a server process can run
// multiple Spider computations for different projects concurrently, and a client can switch
// between them (the CurSpider pattern).
//
//   createSpiderManager({ maxInstances }) -> manager
//   manager.scoped(org) -> the instances of one organisation (an org never sees another org's):
//   .create(project, options)              -> id (a new Spider instance)
//   .get(id)                        -> the instance { id, project, options, analysis?, level? }
//   .current()                      -> the CurSpider (the last created or switched-to instance)
//   .switch(id)                     -> set CurSpider to id
//   .close(id)                      -> remove an instance
//   .list()                         -> all open instances
//   .run(id, op, opts)              -> run a Spider op on an instance (dispatches to requestSpider)
//
// Pure: no database, no storage. Lives in memory for the server process lifetime.
import { requestSpider } from './spiderDispatch.mjs';
import { HttpError } from './auth.mjs';

const DEFAULT_MAX_INSTANCES = 16;
const MAX_PROJECT_BYTES = 8 * 1024 * 1024;

/** One organisation's instances: the manager keeps one of these per org, so an org never sees or runs another org's instance. */
function makeScope(maxInstances) {
  const instances = new Map();
  let cur = null;
  let nextId = 1;
  return {
    get allowMultiple() { return maxInstances > 1; },
    get allowMultipleNet() { return true; }, // networked instances are always allowed (the server is multi-tenant)
    get maxInstances() { return maxInstances; },

    /** Create a new Spider engine instance. Returns the instance id. */
    create(project, options = {}) {
      if (!project || typeof project !== 'object' || Array.isArray(project)) throw new HttpError(400, 'project must be an object.');
      if (options == null || typeof options !== 'object' || Array.isArray(options)) throw new HttpError(400, 'options must be an object.');
      if (JSON.stringify(project).length > MAX_PROJECT_BYTES) throw new HttpError(413, 'The project is too large.');
      if (instances.size >= maxInstances) {
        // close the oldest non-current instance
        const oldest = [...instances.entries()].find(([id]) => id !== cur);
        if (oldest) instances.delete(oldest[0]);
      }
      const id = 'spider-' + String(nextId++).padStart(4, '0');
      instances.set(id, { id, project, options, analysis: null, level: null, createdAt: Date.now() });
      cur = id;
      return id;
    },

    /** Get an instance by id. */
    get(id) { return instances.get(id) || null; },

    /** The current Spider instance (CurSpider). */
    current() { return cur ? instances.get(cur) || null : null; },

    /** Switch CurSpider to a different instance. */
    switch(id) {
      if (!instances.has(id)) return false;
      cur = id;
      return true;
    },

    /** Close an instance. If it was current, the most recent remaining becomes current. */
    close(id) {
      if (!instances.delete(id)) return false;
      if (cur === id) {
        const remaining = [...instances.keys()];
        cur = remaining.length ? remaining[remaining.length - 1] : null;
      }
      return true;
    },

    /** List all open instances (without the project and the cached results). */
    list() {
      return [...instances.values()].map(({ analysis, level, project, ...rest }) => rest);
    },

    /** Run a Spider op on an instance. The project and source come from the instance. */
    run(id, op, opts = {}) {
      const inst = instances.get(id);
      if (!inst) return { ok: false, op, error: 'Instance not found: ' + id };
      const job = { op, source: inst.project && inst.project.spiderSource, project: inst.project, options: { ...inst.options, ...opts } };
      const r = requestSpider(job);
      if (r.ok) {
        if (op === 'analysis') inst.analysis = r.result;
        if (op === 'level') inst.level = r.result;
      }
      return r;
    },
  };
}

export function createSpiderManager({ maxInstances = DEFAULT_MAX_INSTANCES } = {}) {
  const orgs = new Map();
  return {
    get maxInstances() { return maxInstances; },
    /** The instances of one organisation (created on first use). */
    scoped(org) {
      const key = String(org);
      if (!orgs.has(key)) orgs.set(key, makeScope(maxInstances));
      return orgs.get(key);
    },
    /** Clear all instances of all organisations (for testing or shutdown). */
    clear() { orgs.clear(); },
  };
}

/** Server routes for the Spider instance manager. A stranger gets 404; creating, running, switching and closing need an owner or editor. */
export function spiderManagerRoutes({ auth, manager }) {
  const scope = async (user, org, write) => {
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (write && role !== 'owner' && role !== 'editor') throw new HttpError(403, 'Only an owner or editor changes Spider instances.');
    return manager.scoped(org);
  };
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/spider\/instances$/, async ({ user, m }) => {
      const s = await scope(user, m[1], false);
      return { instances: s.list(), current: s.current()?.id || null, allowMultiple: s.allowMultiple };
    }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/spider\/instances$/, async ({ user, m, body }) => {
      const s = await scope(user, m[1], true);
      const b = body || {};
      const id = s.create(b.project, b.options);
      return { id, current: s.current()?.id };
    }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)\/run$/, async ({ user, m, body }) => {
      const s = await scope(user, m[1], true);
      const b = body || {};
      return s.run(m[2], b.op, b.options && typeof b.options === 'object' ? b.options : {});
    }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)\/switch$/, async ({ user, m }) => {
      const s = await scope(user, m[1], true);
      return { ok: s.switch(m[2]), current: s.current()?.id };
    }, true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)$/, async ({ user, m }) => {
      const s = await scope(user, m[1], true);
      return { ok: s.close(m[2]) };
    }, true],
  ];
}
