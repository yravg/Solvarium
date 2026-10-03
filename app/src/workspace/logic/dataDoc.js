// "Data structure and API description" (SP-AA-27): the project tables and fields, and the HTTP endpoints, as data the Help page renders.
// Kept next to a test (scripts/test-ws-w3.mjs) that checks every field against a real project and every endpoint against the server
// sources, so the page cannot drift from the code.
// field: [name, type, meaning]
export const TABLES = [
  { id: 'activities', what: 'One row per activity (project.activities)', fields: [
    ['id', 'string', 'Activity id, unique in the project'], ['name', 'string', 'Activity name'], ['dur', 'integer', 'Duration in working days of its calendar'],
    ['preds', 'array', 'Predecessor links: { id, type FS|SS|FF|SF, lag }'], ['req', 'object', 'Resource demand per day: { resourceId: units }'],
    ['cal', 'string', 'Calendar id (wd5 = 5-day week, all7 = 24/7, or a project calendar)'], ['wbs', 'string', 'WBS phase name'], ['crash', 'object|null', 'Crash option: days cut and cost'],
  ] },
  { id: 'resources', what: 'One row per resource (project.resources)', fields: [
    ['id', 'string', 'Resource id'], ['name', 'string', 'Resource name'], ['cap', 'integer', 'Capacity: units available per day'], ['rate', 'number', 'Cost per unit per day'], ['color', 'string', 'Chart colour'],
  ] },
  { id: 'project', what: 'The project object', fields: [
    ['name', 'string', 'Project name'], ['defaultCal', 'string', 'Calendar used by activities without their own'], ['calendars', 'object', 'Calendars by id (working weekdays, exceptions)'],
    ['horizon', 'integer', 'Length of the day grid'], ['deadlineWd', 'integer|null', 'Deadline in working days'], ['ext', 'object', 'Data of feature screens, saved with every version: ext[featureId]'],
  ] },
];

// endpoint: [method, path, where, what]; `where` names the source file that serves it (checked by the test)
export const ENDPOINTS = [
  ['GET', '/api/library', 'app/library.mjs', 'List the schedule files under the configured project folders (dev and preview server)'],
  ['GET', '/api/library/file', 'app/library.mjs', 'Read one schedule file from a project folder'],
  ['GET', '/api/model-setup', 'app/modelsetup.mjs', 'AI model setup: providers and whether a key is set (keys are never returned)'],
  ['PUT', '/api/model-setup', 'app/modelsetup.mjs', 'Save the model setup (a blank key keeps the stored one; keys never leave the server)'],
  ['POST', '/api/model-setup/test', 'app/modelsetup.mjs', 'Save and test one model provider'],
  ['POST', '/api/llm/chat', 'app/modelsetup.mjs', 'Chat with the connected model through the server'],
  ['POST', '/api/orgs/:org/audit', 'server/audit.mjs', 'Append an entry to the organisation audit trail'],
  ['GET', '/api/orgs/:org/audit', 'server/audit.mjs', 'Read the audit trail'],
  ['POST', '/api/orgs/:org/reports/pdf', 'server/pdf.mjs', 'Render a report page to PDF (501 when no headless Chromium)'],
  ['POST', '/api/orgs/:org/usage', 'server/usage.mjs', 'Report browser-side usage to the operations page'],
];
