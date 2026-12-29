// NFR-014 software licence keys, offline (no hardware dongle, no activation server). Spider uses a HASP key; here a licence is a signed token the
// vendor issues once and the app checks with the vendor's public key alone, so a machine without a network can activate. Pure: WebCrypto Ed25519
// (browser and Node 20+), no storage, no clock (the caller passes `now`), verifyLicence never throws; signLicence throws on a missing holder or an unreadable private key (vendor side).
//
//   token = base64url(JSON payload) + '.' + base64url(Ed25519 signature of the payload bytes)
//   payload { holder, edition: 'pro' | 'standard' | 'lite', issued?: 'YYYY-MM-DD', expires?: 'YYYY-MM-DD' (absent = perpetual), machine?: string }
//
//   generateLicenceKeys()                 -> { publicKey, privateKey }   base64url (raw 32 bytes, PKCS8); the vendor keeps the private key
//   signLicence(payload, privateKey)      -> token                       vendor side (tests and the issuing tool)
//   verifyLicence(token, publicKey, { now = Date.now(), machine }) -> { ok: true, edition, holder, issued, expires, machine }
//                                                                       | { ok: false, code, text }
//     codes: malformed, bad-key, bad-signature, payload, edition, not-yet, expired, machine
// What the app does with `edition` (the F37 matrix, the free-tier cap) is editions.js: this module only proves who may switch it on. ASSUMED: the
// licence unlocks the three paid editions; the free tier and the viewer need no key; the machine id is whatever string the caller derives.
export type PaidEdition = 'pro' | 'standard' | 'lite';

export interface LicencePayload {
  holder: string;
  edition: PaidEdition;
  issued?: string | null;
  expires?: string | null;
  machine?: string | null;
}

export interface LicenceKeyPair {
  publicKey: string;
  privateKey: string;
}

export interface VerifyLicenceOptions {
  now?: number;
  machine?: string;
}

export type VerifyLicenceResult =
  | { ok: true; edition: PaidEdition; holder: string; issued: string | null; expires: string | null; machine: string | null }
  | { ok: false; code: string; text: string };

const PAID: readonly string[] = ['pro', 'standard', 'lite'];
const DAY = 86400000;
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

const toB64u = (bytes: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s: unknown): Uint8Array<ArrayBuffer> => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('not base64url');
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
const fail = (code: string, text: string): { ok: false; code: string; text: string } => ({ ok: false, code, text });

export async function generateLicenceKeys(): Promise<LicenceKeyPair> {
  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: toB64u(await crypto.subtle.exportKey('raw', kp.publicKey)), privateKey: toB64u(await crypto.subtle.exportKey('pkcs8', kp.privateKey)) };
}

export async function signLicence(payload: LicencePayload, privateKey: string): Promise<string> {
  if (!payload || typeof payload.holder !== 'string' || !payload.holder.trim()) throw new Error('a licence needs a holder');
  const key = await crypto.subtle.importKey('pkcs8', fromB64u(privateKey), { name: 'Ed25519' }, false, ['sign']);
  const body = enc.encode(JSON.stringify(payload));
  return toB64u(body) + '.' + toB64u(await crypto.subtle.sign({ name: 'Ed25519' }, key, body));
}

export async function verifyLicence(token: unknown, publicKey: unknown, o: VerifyLicenceOptions = {}): Promise<VerifyLicenceResult> {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 2 || !parts[0] || !parts[1]) return fail('malformed', 'The licence key is not in the expected form.');
  let body: Uint8Array<ArrayBuffer>, sig: Uint8Array<ArrayBuffer>, key: CryptoKey;
  try { body = fromB64u(parts[0]); sig = fromB64u(parts[1]); } catch { return fail('malformed', 'The licence key is not in the expected form.'); }
  try { key = await crypto.subtle.importKey('raw', fromB64u(publicKey), { name: 'Ed25519' }, false, ['verify']); } catch { return fail('bad-key', 'The vendor key is not readable.'); }
  let good = false;
  try { good = await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, body); } catch { good = false; }
  if (!good) return fail('bad-signature', 'The licence key was not issued for this product or was changed.');
  let lic: any;
  try { lic = JSON.parse(dec.decode(body)); } catch { return fail('payload', 'The licence key carries no readable licence.'); }
  if (!lic || typeof lic.holder !== 'string' || !lic.holder.trim()) return fail('payload', 'The licence key names no holder.');
  if (!PAID.includes(lic.edition)) return fail('edition', 'The licence key names an edition this version does not know.');
  const now = o.now == null ? Date.now() : o.now;
  const from = lic.issued == null ? null : Date.parse(lic.issued), to = lic.expires == null ? null : Date.parse(lic.expires);
  if ((lic.issued != null && Number.isNaN(from)) || (lic.expires != null && Number.isNaN(to))) return fail('payload', 'The licence key has an unreadable date.');
  if (from != null && now < from) return fail('not-yet', 'The licence key starts on ' + lic.issued + '.');
  if (to != null && now >= to + DAY) return fail('expired', 'The licence key expired on ' + lic.expires + '.'); // valid through the whole expiry day
  if (lic.machine != null && lic.machine !== o.machine) return fail('machine', 'The licence key is bound to another machine.');
  return { ok: true, edition: lic.edition, holder: lic.holder, issued: lic.issued ?? null, expires: lic.expires ?? null, machine: lic.machine ?? null };
}
