// E-02 licence key check on the server: the same verifyLicence the page runs offline (app/src/workspace/logic/licenceKey.js), so the verdict of a
// connected install comes from this process and not from the browser. Stateless: nothing is stored, the vendor PUBLIC key is the only input
// (SCHEDMATE_LICENCE_PUBLIC_KEY, base64url raw Ed25519, set by the operator; never in the repo, and the private key never reaches this server).
//   GET  /api/licence/status                 -> { configured }
//   POST /api/licence/check { token, machine } -> verifyLicence's verdict: { ok: true, edition, holder, issued, expires, machine } | { ok: false, code, text }
// An unreadable or missing vendor key answers code 'bad-key' (the same refusal the page shows), never a pass.
import { verifyLicence } from '../app/src/workspace/logic/licenceKey.js';
import { HttpError } from './auth.mjs';

const MAX_TOKEN = 4096, MAX_MACHINE = 64;

export function licenceRoutes({ env = process.env, now = () => Date.now() } = {}) {
  const key = () => String(env.SCHEDMATE_LICENCE_PUBLIC_KEY || '').trim();
  return [
    ['GET', /^\/api\/licence\/status$/, () => ({ configured: !!key() })],
    ['POST', /^\/api\/licence\/check$/, async ({ body }) => {
      const token = body && body.token, machine = body && body.machine;
      if (typeof token !== 'string' || !token.trim()) throw new HttpError(400, 'Paste a licence key first.');
      if (token.length > MAX_TOKEN) throw new HttpError(400, 'The licence key is too long.');
      if (machine != null && (typeof machine !== 'string' || machine.length > MAX_MACHINE)) throw new HttpError(400, 'The machine ID is not valid.');
      return verifyLicence(token.trim(), key(), { now: now(), machine: machine == null ? undefined : machine });
    }],
  ];
}
