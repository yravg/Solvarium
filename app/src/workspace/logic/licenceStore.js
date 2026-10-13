// E-02 licence and activation: the device side of the offline licence key (licenceKey.js proves the key, editions.js enforces the edition).
// Pure but for the Storage / fetch the caller passes (never throws): the machine ID of this device, the vendor public key, a check that asks the server first
// (POST /api/licence/check, the verdict of a connected install comes from the server process) and falls back to the offline check on this device,
// and the accepted key kept per device (airl.licence.v1). Editions apply on this device: the page can be edited by its user, so this is the vendor's
// seal on who may switch a paid edition on, not tamper-proof access control (the hosted server is where entitlements are enforced).
// ASSUMED: the machine ID is a random per-device value 'SV-XXXX-XXXX' kept in this browser's storage (the engine takes "whatever string the caller derives");
// the request file is a small JSON the vendor reads; what an expired key does is the `onExpiry` option of the edition record (editions.js effectiveEdition; default 'keep' = the edition stays until a new key is activated);
// Remove licence returns the edition to 'open' (the default; mock E-01 asks the owner: Open or Free).
import { verifyLicence } from './licenceKey.js';
import { writeEdition, LICENCE_KEY } from './editions.js';
import { bestEffort } from '../../util/safe.js';

export const KEY = LICENCE_KEY, MACHINE_KEY = 'airl.machine.v1';
export const FALLBACK_EDITION = 'open';
const DAY = 86400000;
const HEX = '0123456789ABCDEF';

const read = (storage, key) => { try { return storage.getItem(key); } catch { return null; } };
const write = (storage, key, v) => { try { storage.setItem(key, v); return true; } catch (e) { bestEffort('licence: storage blocked, kept for this session')(e); return false; } };

/** this device's machine ID; created once and kept ('SV-7F3A-91C2'). A blocked storage gives a new one per call: the caller shows what it got */
export function machineId(storage, rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  const have = read(storage, MACHINE_KEY);
  if (have && /^SV-[0-9A-F]{4}-[0-9A-F]{4}$/.test(have)) return have;
  const b = rand(4), h = Array.from(b, x => HEX[x >> 4] + HEX[x & 15]).join('');
  const id = 'SV-' + h.slice(0, 4) + '-' + h.slice(4, 8);
  write(storage, MACHINE_KEY, id);
  return id;
}

/** the vendor public key this build trusts: a global set by the host page, else the build variable; '' when none (a check then refuses with 'bad-key') */
export function vendorKey() {
  const g = globalThis.__SOLVARIUM_LICENCE_PUBLIC_KEY__;
  if (typeof g === 'string' && g) return g;
  try { const e = import.meta.env && import.meta.env.VITE_LICENCE_PUBLIC_KEY; return typeof e === 'string' ? e : ''; } catch { return ''; }
}

/**
 * Check a pasted key. The server answers first when it is there (via 'server'); an unreachable server or a host without /api (dev server, static build) falls back to
 * this device (via 'device'). A server verdict is trusted only in the verdict's own shape.
 */
export async function checkLicence(token, { machine, now = Date.now(), publicKey = vendorKey(), fetchFn = globalThis.fetch } = {}) {
  const t = typeof token === 'string' ? token.trim().replace(/\s+/g, '') : '';
  if (!t) return { ok: false, code: 'malformed', text: 'Paste a licence key first.', via: 'device' };
  if (typeof fetchFn === 'function') {
    try {
      const res = await fetchFn('/api/licence/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: t, machine }) });
      const j = res && res.ok ? await res.json() : null;
      if (j && typeof j.ok === 'boolean' && (j.ok ? typeof j.edition === 'string' : typeof j.code === 'string')) return { ...j, via: 'server' };
    } catch (e) { bestEffort('licence: no server, check on this device')(e); }
  }
  return { ...(await verifyLicence(t, publicKey, { now, machine })), via: 'device' };
}

/** the key kept on this device, or null */
export function readLicence(storage) {
  try { const r = JSON.parse(read(storage, KEY) || 'null'); return r && typeof r.token === 'string' && typeof r.edition === 'string' ? r : null; } catch { return null; }
}

/** where the kept licence stands: { state: 'none' | 'active' | 'expired', daysLeft } (perpetual keys have daysLeft null) */
export function licenceState(rec, now = Date.now()) {
  if (!rec) return { state: 'none', daysLeft: null };
  const to = rec.expires ? Date.parse(rec.expires) : null;
  if (to == null || Number.isNaN(to)) return { state: 'active', daysLeft: null };
  const left = Math.ceil((to + DAY - now) / DAY);
  return left > 0 ? { state: 'active', daysLeft: left } : { state: 'expired', daysLeft: 0 };
}

/** activate: only a verdict that is ok is stored and switches the edition; returns the stored record or null */
export function activate(storage, verdict, token, now = Date.now()) {
  if (!verdict || !verdict.ok) return null;
  const rec = { token: String(token).trim().replace(/\s+/g, ''), edition: verdict.edition, holder: verdict.holder, issued: verdict.issued, expires: verdict.expires, machine: verdict.machine, via: verdict.via || 'device', activatedAt: new Date(now).toISOString() };
  write(storage, KEY, JSON.stringify(rec));
  writeEdition(storage, { edition: rec.edition });
  return rec;
}

/** Remove licence: forget the key and return the edition to the fallback */
export function removeLicence(storage) {
  try { storage.removeItem(KEY); } catch (e) { bestEffort('licence: storage blocked')(e); }
  return writeEdition(storage, { edition: FALLBACK_EDITION });
}

/** the request file a vendor needs to bind a key to this machine (ASSUMED layout) */
export function requestFile(machine, now = Date.now()) {
  return JSON.stringify({ product: 'Solvarium', request: 'licence', machine, requested: new Date(now).toISOString() }, null, 2) + '\n';
}

/** the status bar text: null under the open edition (nothing enforced, nothing to say) */
export function statusLine(editionRec, lic, now = Date.now()) {
  if (!editionRec || editionRec.edition === 'open') return null;
  const s = licenceState(lic, now);
  return { edition: editionRec.edition, holder: lic && s.state !== 'none' ? lic.holder : null, expires: lic ? lic.expires : null, expired: s.state === 'expired' };
}
