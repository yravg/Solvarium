// solv console: the bridge in a browser (BRG-12). http://127.0.0.1:55191 walks the workflow (import, plan, health, risk, scenario study,
// Excel book, milestone chart) and runs any solv.* tool, showing the same call as CLI and MCP JSON-RPC.
// Loopback only, same tools and context as the CLI (read-only unless SOLV_BRIDGE_WRITE=1). Each start makes a random token the page sends
// on every call; the Host must be this server (DNS rebinding) and an Origin, when sent, must be too, so no other site can drive the tools.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BridgeError } from './core.mjs';
import { solvBridge, localCtx } from './index.mjs';
import { OFFSHORE_FACTORS, OFFSHORE_WEATHER } from './offshore.mjs';

export const CONSOLE_PORT = 55191;
const PAGE = new URL('./console.html', import.meta.url), LOOP_HOST = /^(127\.0\.0\.1|localhost|::1)$/;

export function createConsole({ bridge = solvBridge(), ctx = localCtx(), token = randomBytes(18).toString('base64url'), maxBody = 45e6 } = {}) {
  const send = (res, status, body, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
  const srv = createServer(async (req, res) => {
    try {
      const port = srv.address().port, hosts = ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port];
      if (!hosts.includes(req.headers.host)) return send(res, 403, { error: 'host not allowed' });
      if (req.headers.origin && !hosts.some(h => req.headers.origin === 'http://' + h)) return send(res, 403, { error: 'origin not allowed' });
      const path = new URL(req.url, 'http://x').pathname;
      if (req.method === 'GET' && path === '/') return send(res, 200, readFileSync(PAGE, 'utf8').replace('__SOLV_TOKEN__', token), 'text/html; charset=utf-8');
      if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });
      if (req.method !== 'POST' || !['/call', '/info'].includes(path)) return send(res, 404, { error: 'not found' });
      if (!same(req.headers['x-solv-token'], token)) return send(res, 401, { error: 'console token missing or wrong (reload the page)' });
      if (path === '/info') return send(res, 200, { manifest: bridge.manifest(), tools: bridge.list(ctx), write: !!ctx.write, demo: { factors: OFFSHORE_FACTORS, weather: OFFSHORE_WEATHER } });
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > maxBody) return send(res, 413, { error: 'body over ' + maxBody + ' bytes' }); chunks.push(c); }
      let msg; try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'body is not JSON' }); }
      const t0 = Date.now();
      try { return send(res, 200, { ok: true, ms: Date.now() - t0, result: await bridge.call(String(msg.tool), msg.args || {}, ctx) }); }
      catch (e) { return send(res, 200, { ok: false, code: e instanceof BridgeError ? e.code : 'unavailable', message: String((e && e.message) || e) }); }
    } catch (e) { if (!res.headersSent) send(res, 500, { error: String((e && e.message) || e) }); }
  });
  srv.token = token;
  return srv;
}

export function listenConsole({ port = +(process.env.SOLV_CONSOLE_PORT || CONSOLE_PORT), host = '127.0.0.1', ...o } = {}) {
  if (!LOOP_HOST.test(host)) throw new BridgeError('forbidden', 'the console runs tools as the local user; it binds loopback only');
  const srv = createConsole(o);
  return new Promise((ok, no) => { srv.once('error', no); srv.listen(port, host, () => ok(srv)); });
}
