// POST /api/page-agent/step (server/pageAgent.mjs = routes/pageagent.rs): request check, the /api/ai/chat path it reuses
// (missing key, private URL), the viewer refusal, and signed-out. No model is reachable here, so the success path is
// covered by the shared parser cases (page-agent-cases.json) on both sides.
const PW = 'Correct-Horse-14';
const O = 'owner14@pa14.test', V = 'viewer14@pa14.test';
const ORG = '{org:PA14 Org}';
const snap = { screen: 'F12 Filters', elements: [{ ref: 'e1', role: 'button', name: 'Accept' }, { ref: 'e2', role: 'tab', name: 'Gantt' }], screens: [{ id: 'F12', name: 'Filters' }] };
const many = { elements: Array.from({ length: 301 }, (_, i) => ({ ref: 'e' + (i + 1), role: 'button', name: 'b' })) };

export default [
  { name: 'pa signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o14', body: { email: O, password: PW, orgName: 'PA14 Org', name: 'O14' }, expect: 200 },
  { name: 'pa signup: viewer', method: 'POST', path: '/api/auth/signup', as: 'v14', body: { email: V, password: PW, orgName: 'V14 Org', name: 'V14' }, expect: 200 },
  { name: 'pa invite viewer', method: 'POST', path: `/api/orgs/${ORG}/invites`, as: 'o14', body: { email: V, role: 'viewer' }, expect: 200 },
  { name: 'pa viewer accepts', method: 'POST', path: '/api/invites/accept', as: 'v14', body: { token: `{mail:invite:${V}}` }, expect: 200 },

  { name: 'page agent: signed out 401', method: 'POST', path: '/api/page-agent/step', body: { goal: 'open filters', snapshot: snap }, expect: 401 },
  { name: 'page agent: no goal 400', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'o14', body: { goal: '  ', snapshot: snap }, expect: 400 },
  { name: 'page agent: too many controls 400', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'o14', body: { goal: 'x', snapshot: many }, expect: 400 },
  { name: 'page agent: provider without key 400', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'o14', body: { goal: 'open filters', id: 'deepseek', snapshot: snap }, expect: 400 },
  { name: 'page agent: private ollama url 400', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'o14', body: { goal: 'open filters', id: 'ollama', snapshot: snap }, expect: 400 },
  { name: 'page agent: viewer 403', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'v14', body: { goal: 'open filters', snapshot: snap }, expect: 403 },
  { name: 'page agent: viewer bad request is 400 first', method: 'POST', path: `/api/page-agent/step?org=${ORG}`, as: 'v14', body: { goal: '' }, expect: 400 },
];
