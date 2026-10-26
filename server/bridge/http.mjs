// Solvarium MCP over Streamable HTTP (BRG-7), stateless JSON responses, same pattern as yraverageMilestone tools/yra-mcp-http.mjs.
//   solv serve [--port 55190] [--host 127.0.0.1]        POST /mcp (JSON-RPC), GET /healthz
//   solv key add <label> [--plan free|pro] | list | revoke <id> | plan <id> <free|pro> | usage
// Security: Bearer key `solv_<base64url>` (only its sha256 is stored, compared with timingSafeEqual); an Origin header must be loopback or listed in
// SOLV_ALLOWED_ORIGINS; binds 127.0.0.1 unless SOLV_HTTP_PUBLIC=1; POST only; body cap SOLV_HTTP_MAX_BODY (45 MB, base64 workbooks fit);
// rate limit SOLV_RATE_LIMIT requests a minute per key (HTTP 429, retry-after 60); monthly tool-call quota per plan (free SOLV_FREE_QUOTA = 1000,
// pro unlimited) answered as a tool result "quota_exceeded: ..."; every HTTP caller is remote: no inbox file, no write tool, outputs inline, and each key
// stages into its own workspace (<workspace>/tenants/<key id>).
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { sha256, BridgeError, workspace } from './core.mjs';
import { solvBridge } from './index.mjs';
import { createMcpHandler } from './mcp.mjs';

export const DEFAULT_PORT = 55190;
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i, LOOP_HOST = /^(127\.0\.0\.1|localhost|::1)$/;
export const PLANS = { free: () => +(process.env.SOLV_FREE_QUOTA || 1000), pro: () => Infinity };
const month = () => new Date().toISOString().slice(0, 7);

// ---- key file { keys: [{ id, label, plan, hash, created, revoked, usage: { 'YYYY-MM': calls } }] }
export function keyStore(file) {
  const load = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { keys: [] });
  const save = d => { writeFileSync(file + '.tmp', JSON.stringify(d, null, 2)); renameSync(file + '.tmp', file); };
  const pub = k => ({ id: k.id, label: k.label, plan: k.plan, created: k.created, revoked: !!k.revoked, calls: (k.usage || {})[month()] || 0 });
  const find = (d, id) => { const k = d.keys.find(x => x.id === id); if (!k) throw new BridgeError('not_found', 'no key ' + id); return k; };
  return {
    file,
    add(label, plan = 'free') {
      if (!PLANS[plan]) throw new BridgeError('invalid_input', 'plan is free or pro');
      const d = load(), key = 'solv_' + randomBytes(24).toString('base64url'), id = 'k-' + randomBytes(3).toString('hex');
      d.keys.push({ id, label: String(label || 'key').slice(0, 60), plan, hash: sha256(key), created: new Date().toISOString(), revoked: false, usage: {} });
      save(d); return { id, key, plan }; // the key is shown once; only its hash is kept
    },
    list: () => load().keys.map(pub),
    revoke(id) { const d = load(); find(d, id).revoked = true; save(d); return { id, revoked: true }; },
    plan(id, plan) { if (!PLANS[plan]) throw new BridgeError('invalid_input', 'plan is free or pro'); const d = load(); find(d, id).plan = plan; save(d); return { id, plan }; },
    check(key) {
      if (!/^solv_[\w-]{20,}$/.test(key || '')) return null;
      const h = Buffer.from(sha256(key)), k = load().keys.find(x => { const y = Buffer.from(x.hash); return y.length === h.length && timingSafeEqual(y, h); });
      return k && !k.revoked ? pub(k) : null;
    },
    /** Count one tool call; throws quota_exceeded past the plan's monthly calls. */
    count(id) {
      const d = load(), k = find(d, id), m = month(), n = (k.usage || {})[m] || 0, cap = PLANS[k.plan] ? PLANS[k.plan]() : 0;
      if (n >= cap) throw new BridgeError('quota_exceeded', 'the ' + k.plan + ' plan allows ' + cap + ' tool calls a month; ' + n + ' used in ' + m);
      k.usage = { ...(k.usage || {}), [m]: n + 1 }; save(d);
    },
  };
}

export function createHttpServer({ bridge = solvBridge(), keys = keyStore(process.env.SOLV_KEYS_FILE || join(bridge.ws.root, 'keys.json')), env = process.env } = {}) {
  const maxBody = +(env.SOLV_HTTP_MAX_BODY || 45e6), perMin = +(env.SOLV_RATE_LIMIT || 120);
  const allowed = new Set(String(env.SOLV_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
  const hits = new Map(), tenants = new Map(); // key id -> [minute, count]; key id -> its own workspace (one key never sees another's projects)
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(body == null ? '' : JSON.stringify(body)); };
  const rpcErr = (code, message) => ({ jsonrpc: '2.0', id: null, error: { code, message } });
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, { ok: true, app: 'solvarium', bridge: bridge.manifest().bridgeVersion });
      if (url.pathname !== '/mcp') return send(res, 404, { error: 'not found' });
      const origin = req.headers.origin;
      if (origin && !LOOPBACK.test(origin) && !allowed.has(origin)) return send(res, 403, rpcErr(-32000, 'origin not allowed'));
      if (req.method !== 'POST') return send(res, 405, rpcErr(-32000, 'POST JSON-RPC to /mcp (no SSE stream on this server)'), { allow: 'POST' });
      const key = keys.check((/^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '') || [])[1]);
      if (!key) return send(res, 401, rpcErr(-32001, 'a valid Bearer solv_ key is required (solv key add <label>)'), { 'www-authenticate': 'Bearer realm="solvarium"' });
      const m = Math.floor(Date.now() / 60000), h = hits.get(key.id);
      const n = h && h[0] === m ? h[1] + 1 : 1; hits.set(key.id, [m, n]);
      if (n > perMin) return send(res, 429, rpcErr(-32002, 'rate limit: ' + perMin + ' requests a minute'), { 'retry-after': '60' });
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > maxBody) return send(res, 413, rpcErr(-32600, 'body over ' + maxBody + ' bytes'), { connection: 'close' }); chunks.push(c); }
      let msg; try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, rpcErr(-32700, 'parse error')); }
      if (!tenants.has(key.id)) tenants.set(key.id, workspace(join(bridge.ws.root, 'tenants', key.id)));
      const ctx = { remote: true, write: false, key: key.id, ws: tenants.get(key.id), quota: () => keys.count(key.id) };
      const answer = await createMcpHandler(bridge, ctx).handle(msg);
      if (!answer) { res.writeHead(202); return res.end(); }
      return send(res, 200, answer);
    } catch (e) { if (!res.headersSent) send(res, 500, rpcErr(-32603, String((e && e.message) || e))); }
  });
}

export function listen({ port = +(process.env.SOLV_HTTP_PORT || DEFAULT_PORT), host = process.env.SOLV_HTTP_HOST || '127.0.0.1', ...o } = {}) {
  if (!LOOP_HOST.test(host) && process.env.SOLV_HTTP_PUBLIC !== '1') throw new BridgeError('forbidden', 'binding ' + host + ' exposes the server; set SOLV_HTTP_PUBLIC=1 to allow it (put TLS in front)');
  const srv = createHttpServer(o);
  return new Promise((ok, no) => { srv.once('error', no); srv.listen(port, host, () => ok(srv)); });
}
