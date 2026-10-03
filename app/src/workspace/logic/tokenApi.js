// F30 personal API token panel (SP-15-14, SP-16-07): the client of the token routes of server/scripts.mjs and the regression harness list.
//   tokenClient(request, org) -> { list(), mint({ role, label }), revoke(id) }   request(method, path, body) -> { status, body } (the window gives a fetch wrapper)
//     every call answers { ok, status, ... } and never throws: a refusal or a missing server is text the user can read
//   maskToken(secret) / roleChoices(memberRole)   the masked look of a token, and the roles a member may give one (never above their own)
//   suitesFrom(scripts)                           the regression harness rows: one per test: script of package.json
import { RANK } from './hostedApi.js';

export const maskToken = (s) => (s ? String(s).slice(0, 4) + '\u2022'.repeat(8) : '');
export const roleChoices = (member) => Object.keys(RANK).filter(r => RANK[r] <= (RANK[member] == null ? 0 : RANK[member]));
const fail = (r, text) => ({ ok: false, status: r ? r.status : 0, error: (r && r.body && r.body.error) || text });

export function tokenClient(request, org) {
  const go = async (method, path, body) => { try { return await request(method, '/api/orgs/' + org + '/tokens' + path, body); } catch (e) { return { status: 0, body: { error: String((e && e.message) || e) } }; } };
  return {
    async list() {
      const r = await go('GET', '');
      return r.status === 200 && r.body && Array.isArray(r.body.tokens) ? { ok: true, status: 200, rows: r.body.tokens.map(t => ({ id: t.id, label: t.label || '', role: t.role, createdAt: t.createdAt, revoked: !!t.revoked, masked: maskToken('smt_') })) } : { ...fail(r, 'The token list could not be read.'), rows: [] };
    },
    async mint({ role, label } = {}) {
      const r = await go('POST', '', { role, label });
      return r.status === 200 && r.body && r.body.token ? { ok: true, status: 200, id: r.body.id, token: r.body.token, role: r.body.role, masked: maskToken(r.body.token), note: r.body.note || '' } : fail(r, 'The token could not be created.');
    },
    async revoke(id) {
      const r = await go('DELETE', '/' + id);
      return r.status === 200 ? { ok: true, status: 200 } : fail(r, 'The token could not be revoked.');
    },
  };
}

const SHORT = (k) => k.replace(/^test:/, '');
/** the suites of the regression harness from the scripts of package.json: [{ id, name, cmd, kind: 'node' | 'browser' }] */
export const suitesFrom = (scripts) => Object.entries(scripts || {}).filter(([k]) => k.startsWith('test:'))
  .map(([k, v]) => ({ id: k, name: SHORT(k), cmd: 'npm run ' + k, kind: /-ui\b|e2e|playwright/i.test(k + ' ' + v) ? 'browser' : 'node' }));
