// The engine as a service (ENG-012): POST /api/orgs/:org/engine/run { op: 'cpm' | 'level', project, order?, rule? }
// runs the same runEngineJob as the page and its Web Worker (app/src/workspace/logic/engineJob.js) and answers { op, result }.
//   - project: the text of serializeProject (app/src/projects/store.js); calendars are rebuilt here, nothing is read from or written to the database
//   - any member of the organisation may ask; a stranger gets 404
//   - order (level): every activity id once; without it the rule (default LST) makes the order
// ponytail: the job runs on the server's event loop (about 0.8 s for 10,000 activities levelled); a worker thread when schedules of that size are routine.
import * as E from '../app/src/engine/engine.js';
import { reviveProject } from '../app/src/projects/store.js';
import { runEngineJob, wire } from '../app/src/workspace/logic/engineJob.js';
import { validateProject, issueText } from '../app/src/engine/validate.js';
import { HttpError } from './auth.mjs';

const MAX_ACTIVITIES = 20000, RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];

export function engineRoutes({ auth }) {
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/engine\/run$/, async ({ user, m, body }) => {
      if (!await auth.roleIn(user.id, m[1])) throw new HttpError(404, 'Not found.');
      const { op, order, rule } = body || {};
      if (op !== 'cpm' && op !== 'level') throw new HttpError(400, 'op must be cpm or level.');
      let project;
      try { project = reviveProject(E, typeof body.project === 'string' ? body.project : ''); } catch { project = null; }
      if (!project || !Array.isArray(project.activities) || !Array.isArray(project.resources)) throw new HttpError(400, 'project must be the text of a serialized project.');
      if (project.activities.length > MAX_ACTIVITIES) throw new HttpError(413, 'At most ' + MAX_ACTIVITIES + ' activities.');
      const check = validateProject(project); // D2: a precedence loop, a NaN duration ... come back as a 400 that says what, not "could not run"
      if (!check.ok) throw new HttpError(400, 'The project is not valid: ' + issueText(check.errors, 3, check.nErrors));
      if (rule != null && !RULES.includes(rule)) throw new HttpError(400, 'rule must be one of ' + RULES.join(', ') + '.');
      if (order != null) {
        const ids = new Set(project.activities.map(a => a.id));
        if (!Array.isArray(order) || order.length !== ids.size || new Set(order).size !== ids.size || !order.every(id => ids.has(id))) throw new HttpError(400, 'order must list every activity id once.');
      }
      let res;
      try { res = runEngineJob({ op, project, order, rule }); } catch { throw new HttpError(400, 'The engine could not run this project.'); }
      return { op, result: wire(res) };
    }, true],
  ];
}
