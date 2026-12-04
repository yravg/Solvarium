// Contract: "is this request really from this computer?" (port of Clausarium share_gate.rs is_local). Pure, no I/O.
//   isLocalRequest(req) -> true only when ALL hold:
//     1. the socket peer is loopback (127.0.0.0/8, ::1, ::ffff:127.x);
//     2. no proxy / tunnel header is present (x-forwarded-*, forwarded, x-real-ip, via, tailscale-*, cf-*, true-client-ip);
//     3. the Host header is loopback: localhost, 127.0.0.1 or [::1], with an optional port.
//   Why all three: behind `tailscale serve`, Funnel, cloudflared or any reverse proxy every request arrives from 127.0.0.1,
//   so the peer alone would hand a remote visitor a terminal on this computer. Fails closed on anything missing or odd.
//   isHostOwner(req, env) -> isLocalRequest(req), or, ONLY when env.SOLV_ACCOUNTS_TAILNET === '1', a direct Tailscale peer
//   (100.64.0.0/10 socket address). That opt-in is a deliberate trust widening for a VPS reached over the tailnet; a request
//   that comes through `tailscale serve` has a loopback peer and is still refused.
// Mirror in Rust: engine-rs/crates/solvarium-server/src/routes/localonly.rs (is_local_request). Test: app/scripts/test-local-request.mjs.

const LOOP_PEER = /^(::1|::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;
const LOOP_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;
const TAILNET = /^(::ffff:)?100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
const PROXY_EXACT = new Set(['forwarded', 'x-real-ip', 'via', 'true-client-ip', 'x-client-ip']);
const PROXY_PREFIX = ['x-forwarded-', 'tailscale-', 'cf-'];

export const isLoopbackPeer = (addr) => LOOP_PEER.test(String(addr || ''));
export const isLoopbackHost = (host) => LOOP_HOST.test(String(host || '').toLowerCase());
export const hasProxyHeader = (headers) => Object.keys(headers || {}).some((k) => {
  const h = k.toLowerCase();
  return PROXY_EXACT.has(h) || PROXY_PREFIX.some((p) => h.startsWith(p));
});

const peerOf = (req) => (req && req.socket && req.socket.remoteAddress) || '';

export function isLocalRequest(req) {
  if (!req || !req.headers) return false;
  return isLoopbackPeer(peerOf(req)) && !hasProxyHeader(req.headers) && isLoopbackHost(req.headers.host);
}

export function isHostOwner(req, env = process.env) {
  return isLocalRequest(req) || (env.SOLV_ACCOUNTS_TAILNET === '1' && TAILNET.test(peerOf(req)));
}
