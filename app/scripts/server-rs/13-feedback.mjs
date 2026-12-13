// F204 feedback inbox (server/feedback.mjs vs engine-rs/crates/solvarium-server/src/feedback.rs): send, who reads, status, export,
// refusals, tenant isolation; the instance-admin read of every note runs in its own pair (SCHEDMATE_ADMIN_EMAILS).
const PW = 'Correct-Horse-13';
const ORG = '{org:Feedback Org}';
const fid = (text) => `{sql:SELECT id FROM feedback WHERE body = '${text}'}`;
const note = { text: 'Total is off', orgId: ORG, screen: 'F12', url: '/?token=t1&x=1#r=12', context: { viewport: { w: 1440, h: 900 }, theme: 'dark', appVersion: '1.0.0', lang: 'id-ID' },
  pins: [{ selector: '[data-testid="f12-total"]', intent: 'wrong', note: '=should be 43', screen: 'F12', label: 'Total' }] };

export const crossRead = [
  { name: 'feedback inbox of Feedback Org', method: 'GET', path: `/api/feedback?org=${ORG}`, as: 'fo', expect: 200, mask: ['id'] },
];

export const pairs = [{
  label: 'F204: an instance admin reads every note',
  env: { SCHEDMATE_ADMIN_EMAILS: 'admin13@fb.test' },
  steps: [
    { name: 'admin signup', method: 'POST', path: '/api/auth/signup', as: 'fa', body: { email: 'admin13@fb.test', password: PW, orgName: 'Admin Org', name: 'Admin' }, expect: 200 },
    { name: 'member signup', method: 'POST', path: '/api/auth/signup', as: 'fm', body: { email: 'member13@fb.test', password: PW, orgName: 'Member Org', name: 'Member' }, expect: 200 },
    { name: 'member sends a loose note', method: 'POST', path: '/api/feedback', as: 'fm', body: { text: 'Loose note' }, expect: 200, mask: ['id'] },
    { name: 'member may not read every note', method: 'GET', path: '/api/feedback', as: 'fm', expect: 403 },
    { name: 'admin reads every note', method: 'GET', path: '/api/feedback', as: 'fa', expect: 200, mask: ['id'] },
    { name: 'admin sets the loose note done', method: 'PATCH', path: `/api/feedback/${fid('Loose note')}`, as: 'fa', body: { status: 'done' }, expect: 200, mask: ['id'] },
    { name: 'member cannot set a loose note', method: 'PATCH', path: `/api/feedback/${fid('Loose note')}`, as: 'fm', body: { status: 'open' }, expect: 404 },
  ],
}];

export default [
  { name: 'feedback owner signup', method: 'POST', path: '/api/auth/signup', as: 'fo', body: { email: 'owner13@fb.test', password: PW, orgName: 'Feedback Org', name: 'Owner' }, expect: 200 },
  { name: 'feedback outsider signup', method: 'POST', path: '/api/auth/signup', as: 'fx', body: { email: 'outsider13@fb.test', password: PW, orgName: 'Outside Org', name: 'Outsider' }, expect: 200 },
  { name: 'feedback signed out', method: 'POST', path: '/api/feedback', body: { text: 'x' }, expect: 401 },
  { name: 'feedback empty text', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: '   ' }, expect: 400 },
  { name: 'feedback text too long', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'x'.repeat(4001) }, expect: 400 },
  { name: 'feedback bad screen', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', screen: 'C109' }, expect: 400 },
  { name: 'feedback pins not a list', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', pins: 'x' }, expect: 400 },
  { name: 'feedback six pins', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', pins: Array.from({ length: 6 }, () => ({ selector: 'a', intent: 'idea' })) }, expect: 400 },
  { name: 'feedback pin without selector', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', pins: [{ intent: 'idea' }] }, expect: 400 },
  { name: 'feedback pin bad intent', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', pins: [{ selector: 'a', intent: 'bug' }] }, expect: 400 },
  { name: 'feedback bad orgId', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'a', orgId: 'abc' }, expect: 400 },
  { name: 'feedback outsider into another org', method: 'POST', path: '/api/feedback', as: 'fx', body: { text: 'a', orgId: ORG }, expect: 404 },
  { name: 'feedback send with a pin', method: 'POST', path: '/api/feedback', as: 'fo', body: note, expect: 200, mask: ['id'] },
  { name: 'feedback send a second note', method: 'POST', path: '/api/feedback', as: 'fo', body: { text: 'Second, "quoted"', orgId: ORG }, expect: 200, mask: ['id'] },
  { name: 'feedback inbox, owner', method: 'GET', path: `/api/feedback?org=${ORG}`, as: 'fo', expect: 200, mask: ['id'] },
  { name: 'feedback inbox, page 2 of 1', method: 'GET', path: `/api/feedback?org=${ORG}&limit=1&page=2`, as: 'fo', expect: 200, mask: ['id'] },
  { name: 'feedback inbox, outsider', method: 'GET', path: `/api/feedback?org=${ORG}`, as: 'fx', expect: 404 },
  { name: 'feedback inbox, no org', method: 'GET', path: '/api/feedback', as: 'fo', expect: 403 },
  { name: 'feedback inbox, bad status', method: 'GET', path: `/api/feedback?org=${ORG}&status=closed`, as: 'fo', expect: 400 },
  { name: 'feedback status, bad value', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fo', body: { status: 'closed' }, expect: 400 },
  { name: 'feedback status, outsider', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fx', body: { status: 'done' }, expect: 404 },
  { name: 'feedback status, triaged', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fo', body: { status: 'triaged' }, expect: 200, mask: ['id'] },
  { name: 'EXT-009 feedback status, bad commit', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fo', body: { status: 'fixed', commit: 'xyz' }, expect: 400 },
  { name: 'EXT-009 feedback status, fixed with note and commit', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fo', body: { status: 'fixed', note: ' totals fixed ', commit: 'abc1234', by: 'worker-1' }, expect: 200, mask: ['id'] },
  { name: 'EXT-009 feedback list by a shared status', method: 'GET', path: '/api/feedback?org={org:Feedback Org}&status=fixed', as: 'fo', expect: 200, mask: ['id'] },
  { name: 'EXT-009 feedback status, in_progress', method: 'PATCH', path: `/api/feedback/${fid('Total is off')}`, as: 'fo', body: { status: 'in_progress' }, expect: 200, mask: ['id'] },
  { name: 'feedback status, unknown id', method: 'PATCH', path: '/api/feedback/FB-000000000000', as: 'fo', body: { status: 'done' }, expect: 404 },
  { name: 'feedback inbox, open only', method: 'GET', path: `/api/feedback?org=${ORG}&status=open`, as: 'fo', expect: 200, mask: ['id'] },
  // the export bodies carry the random note ids (not a JSON answer, so not maskable): their content is checked by
  // tests/feedback.rs (Rust) and scripts/test-feedback-server.mjs (Node) instead
  { name: 'feedback export, outsider', method: 'GET', path: `/api/feedback/export?org=${ORG}`, as: 'fx', expect: 404 },
  { name: 'feedback export bad format', method: 'GET', path: `/api/feedback/export?org=${ORG}&format=xml`, as: 'fo', expect: 400 },
];
