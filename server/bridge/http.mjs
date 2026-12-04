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
import { readFileSync, writeFileSync, existsSync, renameSync, appendFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sha256, BridgeError, workspace } from './core.mjs';
import { solvBridge, TOOLS } from './index.mjs';
import { oauthServer } from './oauth.mjs';
import { createMcpHandler } from './mcp.mjs';

export const DEFAULT_PORT = 55190;
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i, LOOP_HOST = /^(127\.0\.0\.1|localhost|::1)$/;
export const PLANS = { free: () => +(process.env.SOLV_FREE_QUOTA || 1000), pro: () => Infinity };
const month = () => new Date().toISOString().slice(0, 7);
const TOOLSETS = [...new Set(TOOLS.map(t => t.name.split('.')[1]))].sort();

// ---- key file { keys: [{ id, label, plan, toolsets, hash, created, revoked, usage: { 'YYYY-MM': calls } }] }; toolsets ['*'] = every tool (BRG-14)
export function keyStore(file, valid = TOOLSETS) {
  const load = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { keys: [] });
  const save = d => { writeFileSync(file + '.tmp', JSON.stringify(d, null, 2)); renameSync(file + '.tmp', file); };
  const pub = k => ({ id: k.id, label: k.label, plan: k.plan, toolsets: k.toolsets || ['*'], created: k.created, revoked: !!k.revoked, calls: (k.usage || {})[month()] || 0 });
  const find = (d, id) => { const k = d.keys.find(x => x.id === id); if (!k) throw new BridgeError('not_found', 'no key ' + id); return k; };
  return {
    file,
    add(label, plan = 'free', toolsets = ['*']) {
      if (!PLANS[plan]) throw new BridgeError('invalid_input', 'plan is free or pro');
      const bad = toolsets.filter(t => t !== '*' && !valid.includes(t));
      if (!toolsets.length || bad.length) throw new BridgeError('invalid_input', 'unknown toolset ' + (bad.join(', ') || '(none)') + '; toolsets are * or ' + valid.join(', '));
      const d = load(), key = 'solv_' + randomBytes(24).toString('base64url'), id = 'k-' + randomBytes(3).toString('hex');
      d.keys.push({ id, label: String(label || 'key').slice(0, 60), plan, toolsets: [...new Set(toolsets)], hash: sha256(key), created: new Date().toISOString(), revoked: false, usage: {} });
      save(d); return { id, key, plan, toolsets: [...new Set(toolsets)] }; // the key is shown once; only its hash is kept
    },
    list: () => load().keys.map(pub),
    get: id => { const k = load().keys.find(x => x.id === id); return k && !k.revoked ? pub(k) : null; },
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
  const oauth = oauthServer({ file: env.SOLV_OAUTH_FILE || join(bridge.ws.root, 'oauth.json'), keys, toolsets: bridge.toolsets });
  const accessLog = env.SOLV_ACCESS_LOG || join(bridge.ws.root, 'access.log'), stats = new Map(); // "tool\0status" -> [calls, seconds]
  // the public origin: SOLV_PUBLIC_URL behind TLS; on loopback the Host header (a public bind without SOLV_PUBLIC_URL serves no OAuth)
  // the Host header counts only from a loopback peer on a loopback bind; a public bind (SOLV_HTTP_PUBLIC=1) needs SOLV_PUBLIC_URL for any OAuth
  const loopPeer = req => /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/.test(req.socket.remoteAddress || '');
  const baseOf = req => (env.SOLV_PUBLIC_URL ? String(env.SOLV_PUBLIC_URL).replace(/\/+$/, '')
    : env.SOLV_HTTP_PUBLIC !== '1' && loopPeer(req) && LOOP_HOST.test(String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '')) ? 'http://' + req.headers.host : null);
  // the caller's address for the per-IP limits: behind a proxy (SOLV_TRUST_PROXY=1) the last x-forwarded-for hop, else the socket
  const ipOf = req => (env.SOLV_TRUST_PROXY === '1' && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',').pop().trim() : req.socket.remoteAddress || '');
  const logMax = +(env.SOLV_ACCESS_LOG_MAX || 50e6), lbl = v => String(v).replace(/[\\"\n]/g, c => (c === '\n' ? '\\n' : '\\' + c)); // log rotates to .1 past this size
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(body == null ? '' : JSON.stringify(body)); };
  const rpcErr = (code, message) => ({ jsonrpc: '2.0', id: null, error: { code, message } });
  const metrics = () => ['# TYPE solv_tool_calls_total counter', ...[...stats].map(([k, v]) => { const [t, st] = k.split('\0'); return 'solv_tool_calls_total{tool="' + lbl(t) + '",status="' + lbl(st) + '"} ' + v[0]; }),
    '# TYPE solv_tool_duration_seconds_sum counter', ...[...stats].map(([k, v]) => { const [t, st] = k.split('\0'); return 'solv_tool_duration_seconds_sum{tool="' + lbl(t) + '",status="' + lbl(st) + '"} ' + v[1].toFixed(6); })].join('\n') + '\n';
  return createServer(async (req, res) => {
    const t0 = process.hrtime.bigint(), inId = String(req.headers['x-request-id'] || ''), rid = /^[\w.:-]{1,64}$/.test(inId) ? inId : randomBytes(8).toString('hex');
    res.setHeader('x-request-id', rid);
    const entry = { ts: new Date().toISOString(), rid, method: req.method, path: '', key: null, rpc: null, tool: null, status: null, ms: 0 };
    try {
      const url = new URL(req.url, 'http://x'); entry.path = url.pathname;
      if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, { ok: true, app: 'solvarium', bridge: bridge.manifest().bridgeVersion });
      if (req.method === 'GET' && url.pathname === '/metrics') {
        const tok = (/^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '') || [])[1];
        if (!env.SOLV_METRICS_TOKEN || !tok || sha256(tok) !== sha256(env.SOLV_METRICS_TOKEN)) return send(res, 401, { error: 'GET /metrics needs Authorization: Bearer <SOLV_METRICS_TOKEN>' });
        res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' }); return res.end(metrics());
      }
      const base = baseOf(req);
      if (url.pathname !== '/mcp') {
        if (base && await oauth.route(req, res, base, ipOf(req))) return;
        return send(res, 404, { error: 'not found' });
      }
      const origin = req.headers.origin;
      if (origin && !LOOPBACK.test(origin) && !allowed.has(origin)) return send(res, 403, rpcErr(-32000, 'origin not allowed'));
      if (req.method !== 'POST') return send(res, 405, rpcErr(-32000, 'POST JSON-RPC to /mcp (no SSE stream on this server)'), { allow: 'POST' });
      const bearer = (/^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '') || [])[1];
      let key = keys.check(bearer), toolsets = key && key.toolsets;
      if (!key) { const g = oauth.verify(bearer), k = g && keys.get(g.keyId); if (k) { key = k; toolsets = g.scope.includes('*') ? k.toolsets : g.scope.filter(x => k.toolsets.includes('*') || k.toolsets.includes(x)); } }
      if (!key) return send(res, 401, rpcErr(-32001, 'a valid Bearer solv_ key or OAuth access token is required (solv key add <label>)'),
        { 'www-authenticate': 'Bearer realm="solvarium"' + (base ? ', resource_metadata="' + base + '/.well-known/oauth-protected-resource"' : '') });
      entry.key = key.id;
      const m = Math.floor(Date.now() / 60000), h = hits.get(key.id);
      const n = h && h[0] === m ? h[1] + 1 : 1; hits.set(key.id, [m, n]);
      if (n > perMin) return send(res, 429, rpcErr(-32002, 'rate limit: ' + perMin + ' requests a minute'), { 'retry-after': '60' });
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > maxBody) return send(res, 413, rpcErr(-32600, 'body over ' + maxBody + ' bytes'), { connection: 'close' }); chunks.push(c); }
      let msg; try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, rpcErr(-32700, 'parse error')); }
      entry.rpc = msg && typeof msg.method === 'string' ? msg.method.slice(0, 64) : null;
      if (entry.rpc === 'tools/call' && msg.params) entry.tool = typeof msg.params.name === 'string' && bridge.tool(msg.params.name) ? msg.params.name : 'unknown'; // a label set the caller cannot grow
      if (!tenants.has(key.id)) tenants.set(key.id, workspace(join(bridge.ws.root, 'tenants', key.id)));
      const ctx = { remote: true, write: false, key: key.id, toolsets, ws: tenants.get(key.id), quota: () => keys.count(key.id) };
      const answer = await createMcpHandler(bridge, ctx).handle(msg);
      if (entry.tool) {
        const r = answer && answer.result, rpcCode = answer && answer.error && answer.error.code;
        entry.toolStatus = !r ? (entry.tool === 'unknown' && rpcCode === -32602 ? 'unknown_tool' : 'rpc_error') : r.isError ? ((/^([a-z_]+):/.exec((r.content && r.content[0] && r.content[0].text) || '') || [])[1] || 'error') : 'ok';
      }
      if (!answer) { res.writeHead(202); return res.end(); }
      return send(res, 200, answer);
    } catch (e) { if (!res.headersSent) send(res, 500, rpcErr(-32603, String((e && e.message) || e))); }
    finally {
      entry.ms = Number(process.hrtime.bigint() - t0) / 1e6; entry.status = res.statusCode;
      if (entry.tool) { const k = entry.tool + '\0' + entry.toolStatus, v = stats.get(k) || [0, 0]; stats.set(k, [v[0] + 1, v[1] + entry.ms / 1000]); entry.status = entry.toolStatus; }
      delete entry.toolStatus;
      if (entry.status !== 404 || entry.key) try {
        if (existsSync(accessLog) && statSync(accessLog).size > logMax) renameSync(accessLog, accessLog + '.1');
        appendFileSync(accessLog, JSON.stringify(entry) + '\n');
      } catch { /* the log never breaks a call */ }
    }
  });
}

export function listen({ port = +(process.env.SOLV_HTTP_PORT || DEFAULT_PORT), host = process.env.SOLV_HTTP_HOST || '127.0.0.1', ...o } = {}) {
  if (!LOOP_HOST.test(host) && process.env.SOLV_HTTP_PUBLIC !== '1') throw new BridgeError('forbidden', 'binding ' + host + ' exposes the server; set SOLV_HTTP_PUBLIC=1 to allow it (put TLS in front)');
  const srv = createHttpServer(o);
  return new Promise((ok, no) => { srv.once('error', no); srv.listen(port, host, () => ok(srv)); });
}
