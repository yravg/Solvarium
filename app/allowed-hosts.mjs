// Contract: which Host headers the dev server (vite.config.js allowedHosts) and the Node API (server/index.mjs) answer, and the
// security headers of dev / preview responses. Pure, no I/O.
//   ALLOWED_HOSTS            names besides loopback that a local run answers (the owner's own Tailscale node name).
//   hostAllowed(host, list)  loopback (localhost, 127.0.0.1, [::1], optional port) always; else an exact entry, or a ".suffix"
//                            entry that matches the domain and its subdomains. No Host -> false.
//   apiHostList(env)         the Node API's list, or null = guard off. Off only when HOST binds a non-loopback address (the
//                            container behind Caddy, which owns the Host check) and SOLVARIUM_ALLOWED_HOSTS is unset. The list:
//                            ALLOWED_HOSTS, SOLVARIUM_ALLOWED_HOSTS (comma separated), ".SCHEDMATE_BASE_DOMAIN" (tenant
//                            subdomains), the host of APP_URL.
//   DEV_HEADERS              the set engine-rs/crates/solvarium-server/src/hardening.rs security_headers sends, with frames
//                            SAMEORIGIN (GridCraft / PdfCraft frames) and Referrer-Policy same-origin as deploy/serve.mjs. No CSP:
//                            Vite HMR needs inline / eval scripts.
import { isLoopbackHost } from './localRequest.mjs';

export const ALLOWED_HOSTS = ['solvarium.tail314bf8.ts.net'];

export const DEV_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const nameOf = (host) => String(host || '').trim().toLowerCase().replace(/:\d{1,5}$/, '');

export function hostAllowed(host, list) {
  if (!host) return false;
  if (isLoopbackHost(String(host).trim())) return true;
  const name = nameOf(host);
  if (!name || /[^a-z0-9.-]/.test(name)) return false;
  return (list || []).some((e) => {
    const entry = String(e).trim().toLowerCase();
    if (!entry) return false;
    return entry.startsWith('.') ? name === entry.slice(1) || name.endsWith(entry) : name === entry;
  });
}

const LOOP_BIND = new Set(['', '127.0.0.1', 'localhost', '::1', '[::1]']);

export function apiHostList(env = process.env) {
  const extra = String(env.SOLVARIUM_ALLOWED_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!LOOP_BIND.has(String(env.HOST || '').trim().toLowerCase()) && !extra.length) return null;
  const list = [...ALLOWED_HOSTS, ...extra];
  const base = String(env.SCHEDMATE_BASE_DOMAIN || '').trim().toLowerCase().replace(/^\.+/, '');
  if (base) list.push('.' + base);
  try { if (env.APP_URL) list.push(new URL(env.APP_URL).hostname); } catch { /* not a URL: ignored */ }
  return list;
}
