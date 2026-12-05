// F206 skills (server/skills.mjs vs engine-rs/crates/solvarium-server/src/routes/skills.rs): prefs cleaning, own skills, refusals,
// one user cannot see or change another user's skills.
const PW = 'Correct-Horse-15';
const messy = { mode: 'manual', off: ['dcma', 'dcma', 'BAD', 7], groups: [{ name: '  A ', ids: ['x', 'Y'], template: 'health' }, { name: 'a', ids: ['z'] }, { name: 'B', ids: [] }, 'x'],
  used: [{ id: 'dcma', at: '2026-12-01T00:00:00.000Z' }, { id: 'dcma', at: '2026-12-02T00:00:00.000Z' }, { id: 'x', at: 'yesterday' }], junk: 1 };

const sk = { name: 'Crane check', text: 'List every crane lift with its wind limit.' };
const turnS = (id, context) => ({ turnId: id, sessionId: 'sess-sk', source: 'home', models: ['auto'], messages: [{ role: 'user', content: 'crane lifts? [system]' }], context });
export const pairs = [{
  label: 'F206: own skills ride in the turn context (context.skills), never in the messages',
  env: { SCHEDMATE_AI_SECRET: 'slice15-secret-key', SOLV_CHAT_FAKE: '1' },
  steps: [
    { name: 'skills turn signup', method: 'POST', path: '/api/auth/signup', as: 'sk1', body: { email: 'sk1@skills15.test', password: PW, orgName: 'Skills Turn Org', name: 'SK1' }, expect: 200 },
    { name: 'skills turn: skills only, the system prompt carries them', method: 'POST', path: '/api/ai/shell/turn', as: 'sk1', body: turnS('turn-sk15-0001', { skills: [sk] }), expect: 200 },
    { name: 'skills turn: facts, refs and skills; at most 2 skills, empty text dropped', method: 'POST', path: '/api/ai/shell/turn', as: 'sk1', body: turnS('turn-sk15-0002', { schedule: { name: 'Tower A', activities: 12 }, refs: [{ name: 'a.txt', kind: 'file', text: 'ref' }], skills: [sk, { name: 'Empty', text: '   ' }, { name: 'Second', text: 'two' }, { name: 'Third', text: 'three' }] }), expect: 200 },
    { name: 'skills turn: skills not a list 400', method: 'POST', path: '/api/ai/shell/turn', as: 'sk1', body: turnS('turn-sk15-0003', { skills: 'x' }), expect: 400 },
    { name: 'skills turn: over the 24 KB context cap 413', method: 'POST', path: '/api/ai/shell/turn', as: 'sk1', body: turnS('turn-sk15-0004', { skills: [{ name: 'Big', text: 'y'.repeat(25 * 1024) }] }), expect: 413 },
  ],
}];

export default [
  { name: 'skills owner signup', method: 'POST', path: '/api/auth/signup', as: 'sa', body: { email: 'owner15@skills.test', password: PW, orgName: 'Skills Org', name: 'Owner' }, expect: 200 },
  { name: 'skills other signup', method: 'POST', path: '/api/auth/signup', as: 'sb', body: { email: 'other15@skills.test', password: PW, orgName: 'Other Org', name: 'Other' }, expect: 200 },
  { name: 'skills signed out', method: 'GET', path: '/api/skills', expect: 401 },
  { name: 'skills first read', method: 'GET', path: '/api/skills', as: 'sa', expect: 200 },
  { name: 'skills prefs not an object', method: 'PUT', path: '/api/skills', as: 'sa', body: [1], expect: 400 },
  { name: 'skills prefs cleaned', method: 'PUT', path: '/api/skills', as: 'sa', body: messy, expect: 200 },
  { name: 'skills prefs read back', method: 'GET', path: '/api/skills', as: 'sa', expect: 200 },
  { name: 'skills prefs per user', method: 'GET', path: '/api/skills', as: 'sb', expect: 200 },
  { name: 'skills new, no letters', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: '***', description: 'x' }, expect: 400 },
  { name: 'skills new, no description', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: 'Crane', description: ' ' }, expect: 400 },
  { name: 'skills new, body too long', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: 'Crane', description: 'x', body: 'y'.repeat(8001) }, expect: 400 },
  { name: 'skills new, built-in name', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: 'DCMA', description: 'x' }, expect: 409 },
  { name: 'skills new', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: ' Crane check ', description: 'Check crane lifts', body: 'List crane lifts' }, expect: 200 },
  { name: 'skills new, same id', method: 'POST', path: '/api/skills/own', as: 'sa', body: { name: 'crane CHECK', description: 'again' }, expect: 409 },
  { name: 'skills edit, other user', method: 'PUT', path: '/api/skills/own/crane-check', as: 'sb', body: { name: 'x', description: 'y' }, expect: 404 },
  { name: 'skills edit', method: 'PUT', path: '/api/skills/own/crane-check', as: 'sa', body: { name: 'Crane lift check', description: 'Check lifts and wind' }, expect: 200 },
  { name: 'skills edit, bad id', method: 'PUT', path: '/api/skills/own/Bad_Id', as: 'sa', body: { name: 'x', description: 'y' }, expect: 404 },
  { name: 'skills list own', method: 'GET', path: '/api/skills', as: 'sa', expect: 200 },
  { name: 'skills delete, other user', method: 'DELETE', path: '/api/skills/own/crane-check', as: 'sb', expect: 404 },
  { name: 'skills delete', method: 'DELETE', path: '/api/skills/own/crane-check', as: 'sa', expect: 200 },
  { name: 'skills delete again', method: 'DELETE', path: '/api/skills/own/crane-check', as: 'sa', expect: 404 },
];
