// I-05 / E-06 upload client: the page's side of the server's file-transfer routes (server/transport.mjs, the toftp.exe / tosftp.exe counterpart).
//   GET  /api/orgs/:org/transport/status                 -> { ftp, sftp }
//   POST /api/orgs/:org/transport/ftp | sftp             -> { ok, fileName? }  (testOnly: sign in and open the folder, send nothing; sftp probe: read the host key only)
// A target is the non-secret record the storage-targets layer lists ({ type, host, port, user, folder, mode, hostKey }). The secret (password or private key) is handed in
// per call, held by the caller in memory only, goes into the request body and nowhere else: not into the project, not into a log, not into an error text (every message is
// scrubbed of it). SFTP is pinned on first use: no upload or test goes out without a pinned host key fingerprint, and a key that differs from the pin is reported as 'hostkey'.
// Error codes (TransportError.code): network, noserver, signin, role, org, size, bad, noSftp, remote, timeout, hostkey, nopin, type.
import { readAccount, pickOrg, savedOrg } from '../projects/account.js';

export const MAX_BYTES = 5 * 1024 * 1024;
const BY_STATUS = { 400: 'bad', 401: 'signin', 403: 'role', 404: 'org', 413: 'size', 501: 'noSftp', 502: 'remote', 504: 'timeout' };

export class TransportError extends Error {
  code: string;
  seen?: string;
  pinned?: string;
  constructor(code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'TransportError';
    this.code = code;
    if (extra) Object.assign(this, extra);
  }
}

/** bytes (Uint8Array) or a string (sent as UTF-8) -> base64 */
export function toBase64(bytes: Uint8Array | string) {
  const u8 = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + 0x8000)));
  return btoa(s);
}

/** a host key fingerprint as typed or stored ('SHA256:<base64>' like OpenSSH, or hex with or without colons) -> 64 lower-case hex digits, '' when it is none of those */
export function fpHex(s: any) {
  const v = String(s == null ? '' : s).trim(), m = /^SHA256:([A-Za-z0-9+/]{43})=?$/.exec(v);
  if (m) return [...atob(m[1] + '=')].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const h = v.replace(/:/g, '').toLowerCase();
  return /^[0-9a-f]{64}$/.test(h) ? h : '';
}
/** 64 hex digits -> 'SHA256:<43 base64 chars>' (what ssh-keygen -l prints) */
export const fpLabel = (hex: string) => 'SHA256:' + btoa(String.fromCharCode(...(hex.match(/../g) || []).map(x => parseInt(x, 16)))).replace(/=+$/, '');

/** the signed-in organisation, the way the other hosted features pick it: { state: 'none' | 'signed-out' | 'signed-in' | 'no-org', org } */
export interface FetchOpts { fetchImpl?: typeof fetch; storage?: Storage | { getItem: (k: string) => string | null }; base?: string }

export async function hostedOrg({ fetchImpl = globalThis.fetch, storage = globalThis.localStorage }: FetchOpts = {}) {
  const acct = await readAccount({ fetchImpl });
  if (acct.state !== 'signed-in') return { state: acct.state, org: null };
  const org = pickOrg(acct.me, savedOrg(storage || { getItem: () => null }));
  return { state: org ? 'signed-in' : 'no-org', org };
}

/** which connectors the server offers -> { state: 'ok' | 'no-org' | 'no-server' | 'signed-out' | 'denied', ftp, sftp } ('no-server': a static host, or nothing answers) */
export async function transportStatus(orgId: string | number | null | undefined, { fetchImpl = globalThis.fetch, base = '' }: FetchOpts = {}) {
  const out = (state: string, j?: { ftp?: any; sftp?: any } | null) => ({ state, ftp: !!(j && j.ftp), sftp: !!(j && j.sftp) });
  if (orgId == null || orgId === '') return out('no-org');
  let r; try { r = await fetchImpl(`${base}/api/orgs/${encodeURIComponent(orgId)}/transport/status`, { credentials: 'include' }); } catch { return out('no-server'); }
  const j = await r.json().catch(() => null); // a static host answers with a page
  if (!j || typeof j !== 'object') return out('no-server');
  if (r.status === 401) return out('signed-out');
  if (r.status === 403 || r.status === 404) return out('denied');
  return r.ok && 'ftp' in j ? out('ok', j) : out('no-server');
}

const scrub = (msg: any, secrets: any[]) => secrets.filter((s): s is string => typeof s === 'string' && s.length > 2).reduce((m, s) => m.split(s).join('***'), String(msg));

async function post(orgId: string | number, kind: string, body: Record<string, unknown>, { fetchImpl = globalThis.fetch, base = '' }: FetchOpts = {}, secrets: any[] = []) {
  let r;
  try { r = await fetchImpl(`${base}/api/orgs/${encodeURIComponent(orgId)}/transport/${kind}`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new TransportError('network', 'The server cannot be reached.'); }
  const j = await r.json().catch(() => null);
  if (r.ok && j) return j;
  if (!j) throw new TransportError('noserver', 'The server has no file-transfer connector here.');
  const statusMap = BY_STATUS as Record<number, string>;
  throw new TransportError(statusMap[r.status] || 'remote', scrub((j as { error?: string }).error || 'HTTP ' + r.status, secrets));
}

/** the host key an SFTP server presents -> { hex, label }; no credential is sent (the server stops at the key) */
export interface TransportTarget {
  type?: string;
  host?: string;
  port?: number | string;
  user?: string;
  folder?: string;
  mode?: string;
  hostKey?: string;
}

export async function hostKey(orgId: string | number, t: TransportTarget, opts?: FetchOpts) {
  const j = await post(orgId, 'sftp', { host: t.host, port: t.port, probe: true }, opts) as { hostKeySha256?: string };
  const hex = fpHex(j.hostKeySha256);
  if (!hex) throw new TransportError('remote', 'The server did not return a host key.');
  return { hex, label: fpLabel(hex) };
}

/**
 * Upload bytes to a saved FTP or SFTP target, or with test:true only sign in and open its folder.
 * secret: { password } or (SFTP) { privateKey: PEM text }; it is read here and not kept. -> the server's reply ({ ok, fileName?, tested?, hostKeySha256? })
 */
export async function send(orgId: string | number, t: TransportTarget, { secret = {}, fileName, bytes, test = false }: any = {}, opts?: FetchOpts) {
  const sftp = t.type === 'sftp';
  if (t.type !== 'ftp' && !sftp) throw new TransportError('type', 'Only FTP and SFTP targets upload through the server.');
  const pin = sftp ? fpHex(t.hostKey) : '';
  if (sftp && !pin) throw new TransportError('nopin', 'Pin the host key of this server first.');
  const body: Record<string, unknown> = { host: t.host, port: t.port, user: t.user, remotePath: t.folder || '/' };
  if (test) body.testOnly = true;
  else {
    const u8 = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
    if (!u8 || !u8.length) throw new TransportError('bad', 'There is nothing to upload.');
    if (u8.length > MAX_BYTES) throw new TransportError('size', 'At most ' + MAX_BYTES + ' bytes.');
    body.fileName = fileName; body.bytes = toBase64(u8);
  }
  if (sftp) { body.hostKeySha256 = pin; if (secret.privateKey) body.privateKey = toBase64(secret.privateKey); else body.password = secret.password || ''; }
  else { body.password = secret.password || ''; body.mode = t.mode === 'active' ? 'active' : 'passive'; }
  try { return await post(orgId, sftp ? 'sftp' : 'ftp', body, opts, [secret.password, secret.privateKey]); }
  catch (e) {
    if (!sftp || !(e instanceof TransportError) || e.code !== 'remote') throw e;
    const seen = await hostKey(orgId, t, opts).catch(() => null); // a refused key and a refused sign-in both come back as 'remote': ask the server what key it has now
    if (seen && seen.hex !== pin) throw new TransportError('hostkey', 'The host key is not the pinned one.', { seen: seen.label, pinned: fpLabel(pin) });
    throw e;
  }
}
