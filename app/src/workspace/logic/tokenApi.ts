// F30 personal API token panel (SP-15-14, SP-16-07): the client of the token routes of server/scripts.mjs and the regression harness list.
//   tokenClient(request, org) -> { list(), mint({ role, label }), revoke(id) }   request(method, path, body) -> { status, body } (the window gives a fetch wrapper)
//     every call answers { ok, status, ... } and never throws: a refusal or a missing server is text the user can read
//   maskToken(secret) / roleChoices(memberRole)   the masked look of a token, and the roles a member may give one (never above their own)
//   suitesFrom(scripts)                           the regression harness rows: one per test: script of package.json
import { RANK } from './hostedApi.ts';

export interface TokenRequestResponse {
  status: number;
  body?: {
    error?: string;
    tokens?: Array<{ id: string; label?: string; role: string; createdAt?: string; revoked?: boolean }>;
    token?: string;
    id?: string;
    role?: string;
    note?: string;
  };
}

export type TokenRequestFn = (method: string, path: string, body?: unknown) => Promise<TokenRequestResponse>;

export interface TokenRow {
  id: string;
  label: string;
  role: string;
  createdAt?: string;
  revoked: boolean;
  masked: string;
}

export interface RegressionSuiteRow {
  id: string;
  name: string;
  cmd: string;
  kind: 'node' | 'browser';
}

export const maskToken = (s: unknown): string => (s ? String(s).slice(0, 4) + '\u2022'.repeat(8) : '');
export const roleChoices = (member: string): string[] => { const rank = RANK as Record<string, number>; return Object.keys(rank).filter(r => rank[r] <= (rank[member] == null ? 0 : rank[member])); };
const fail = (r: TokenRequestResponse | null | undefined, text: string) => ({ ok: false as const, status: r ? r.status : 0, error: (r && r.body && r.body.error) || text });

export function tokenClient(request: TokenRequestFn, org: string) {
  const go = async (method: string, path: string, body?: unknown): Promise<TokenRequestResponse> => { try { return await request(method, '/api/orgs/' + org + '/tokens' + path, body); } catch (e) { return { status: 0, body: { error: String((e && (e as Error).message) || e) } }; } };
  return {
    async list(): Promise<{ ok: boolean; status: number; rows: TokenRow[]; error?: string }> {
      const r = await go('GET', '');
      return r.status === 200 && r.body && Array.isArray(r.body.tokens) ? { ok: true, status: 200, rows: r.body.tokens.map(t => ({ id: t.id, label: t.label || '', role: t.role, createdAt: t.createdAt, revoked: !!t.revoked, masked: maskToken('smt_') })) } : { ...fail(r, 'The token list could not be read.'), rows: [] };
    },
    async mint({ role, label }: { role?: string; label?: string } = {}) {
      const r = await go('POST', '', { role, label });
      return r.status === 200 && r.body && r.body.token ? { ok: true as const, status: 200, id: r.body.id, token: r.body.token, role: r.body.role, masked: maskToken(r.body.token), note: r.body.note || '' } : fail(r, 'The token could not be created.');
    },
    async revoke(id: string) {
      const r = await go('DELETE', '/' + id);
      return r.status === 200 ? { ok: true as const, status: 200 } : fail(r, 'The token could not be revoked.');
    },
  };
}

const SHORT = (k: string): string => k.replace(/^test:/, '');
/** the suites of the regression harness from the scripts of package.json: [{ id, name, cmd, kind: 'node' | 'browser' }] */
export const suitesFrom = (scripts?: Record<string, string> | null): RegressionSuiteRow[] => Object.entries(scripts || {}).filter(([k]) => k.startsWith('test:'))
  .map(([k, v]) => ({ id: k, name: SHORT(k), cmd: 'npm run ' + k, kind: /-ui\b|e2e|playwright/i.test(k + ' ' + v) ? 'browser' : 'node' }));
