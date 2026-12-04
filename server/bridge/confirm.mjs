// Contract — single-use write confirmation (ClausariumMCP confirm.rs, narrowed to tool + arguments).
// Pure: no filesystem, no network, no clock of its own. The bridge calls this and must not run the tool when issue() returns.
//
//   createConfirmStore({ now, ttlMs, random }) -> store
//   store.issue(tool, args) -> { confirmation_required: true, confirm_token, expires_in, tool, note }
//       Binds a new token to (tool, canonical args). confirm_token is stripped before the hash. Nothing is written here.
//   store.consume(token, tool, args) -> null | string
//       null: the token matched, was inside the 5-minute window, and is now spent.
//       string: an English refusal (unknown, already used, expired, or a different tool or arguments). A presented token is spent either way.
//
// Refusals are strings, not throws. The bridge turns a string into BridgeError forbidden.
// A token from one store is unknown to another. Key order in args does not matter (canonical JSON).
import { randomBytes } from 'node:crypto';
import { canon, sha256 } from './core.mjs';

export const TOKEN_TTL_MS = 5 * 60 * 1000;
const NOTE = 'Nothing was changed. Re-call with the same arguments plus confirm_token within 5 minutes to apply.';

export function argsHash(args) {
  const src = args && typeof args === 'object' && !Array.isArray(args) ? { ...args } : {};
  delete src.confirm_token;
  return sha256(canon(src));
}

export function createConfirmStore({ now = () => Date.now(), ttlMs = TOKEN_TTL_MS, random = () => randomBytes(16).toString('hex') } = {}) {
  const pending = new Map();
  const purge = (t) => { for (const [k, v] of pending) if (v.expiresAt <= t) pending.delete(k); };
  return {
    issue(tool, args) {
      const t = now();
      purge(t);
      const token = random();
      pending.set(token, { tool: String(tool), argsHash: argsHash(args), expiresAt: t + ttlMs });
      return { confirmation_required: true, confirm_token: token, expires_in: Math.round(ttlMs / 1000), tool: String(tool), note: NOTE };
    },
    consume(token, tool, args) {
      const entry = pending.get(token);
      if (!entry) return 'invalid, expired, or already-used confirm_token; call the tool without confirm_token to request a fresh plan';
      pending.delete(token);
      if (now() > entry.expiresAt) return 'confirm_token expired (>5 min); request a fresh confirmation plan';
      if (entry.tool !== String(tool) || entry.argsHash !== argsHash(args)) return 'confirm_token does not match this tool or arguments';
      return null;
    },
  };
}
