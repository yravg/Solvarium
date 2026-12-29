// F74 export encryption (SP-04-16): an optional passphrase for exports. AES-GCM 256 with a key derived by PBKDF2-SHA-256 from the passphrase and a random salt (WebCrypto, no dependency).
// The passphrase is kept in this module's memory for the session and never written to storage, to a project, a version or an audit row; only the envelope (salt, iv, ciphertext) leaves.
//   checkPassphrase(p) / setPassphrase(p) / clearPassphrase() / hasPassphrase()   the session passphrase (8+ characters)
//   encryptText(pass, text) -> envelope   decryptEnvelope(pass, env) -> text (throws on a wrong passphrase or a changed file)   isEnvelope(x)
//   encryptWithSession(text) -> envelope | null (null without a passphrase)
export interface EncryptedEnvelope {
  format: 'schedmate-encrypted';
  version: number;
  alg: 'AES-GCM';
  kdf: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export type PassphraseCheck = { ok: true } | { ok: false; error: string };

const ITER = 210000, MIN = 8;
const subtle = (): Crypto => { const c = globalThis.crypto; if (!c || !c.subtle) throw new Error('this browser has no WebCrypto'); return c; };
const b64 = (u8: Uint8Array): string => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
async function keyOf(pass: unknown, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const c = subtle(), base = await c.subtle.importKey('raw', new TextEncoder().encode(String(pass)), 'PBKDF2', false, ['deriveKey']);
  return c.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export function checkPassphrase(p: unknown): PassphraseCheck {
  return String(p || '').length >= MIN ? { ok: true } : { ok: false, error: 'a passphrase is at least ' + MIN + ' characters' };
}
export const isEnvelope = (x: unknown): x is EncryptedEnvelope => !!x && typeof x === 'object' && (x as Record<string, unknown>).format === 'schedmate-encrypted' && typeof (x as Record<string, unknown>).data === 'string' && typeof (x as Record<string, unknown>).iv === 'string' && typeof (x as Record<string, unknown>).salt === 'string';
export async function encryptText(pass: unknown, text: unknown): Promise<EncryptedEnvelope> {
  const c = subtle(), salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12)), key = await keyOf(pass, salt, ITER);
  const ct = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(text))));
  return { format: 'schedmate-encrypted', version: 1, alg: 'AES-GCM', kdf: 'PBKDF2', hash: 'SHA-256', iterations: ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) };
}
export async function decryptEnvelope(pass: unknown, env: unknown): Promise<string> {
  if (!isEnvelope(env)) throw new Error('not an encrypted Solvarium export');
  try {
    const key = await keyOf(pass, unb64(env.salt), (env.iterations | 0) || ITER);
    return new TextDecoder().decode(await subtle().subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data)));
  } catch { throw new Error('wrong passphrase, or the file was changed'); }
}
let session: string | null = null;
export const hasPassphrase = (): boolean => session != null;
export function setPassphrase(p: unknown): PassphraseCheck { const c = checkPassphrase(p); if (c.ok) session = String(p); return c; }
export const clearPassphrase = (): void => { session = null; };
export async function encryptWithSession(text: unknown): Promise<EncryptedEnvelope | null> { return session == null ? null : encryptText(session, text); }
