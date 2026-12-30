// PLG-051 (PRD 6.14): /mcp on the dev / preview server (modelsetup.mjs plugin) and deploy/serve.mjs, relayed to the open tab. An outside agent
// (Claude Code, Cursor ...) POSTs JSON-RPC to /mcp with `Authorization: Bearer <connection token>`; initialize, ping and tools/list answer here
// (app/src/plugins/mcp.js), a tools/call waits in a queue until a tab where the planner approved "let this agent use this tab" (Settings >
// Agents and MCP, F173) runs it through the guarded host and posts the answer. No tab approved -> the call fails after `waitMs`.
//   GET    /api/mcp/connections               the connections (name, read-only, created, last used, revoked); never a token or its hash
//   POST   /api/mcp/connections { name, readOnly }   -> { id, token } once; only the sha256 of the token is kept (mcp.local.json, gitignored)
//   DELETE /api/mcp/connections/:id           revoke: the token gets 401 from then on
//   GET    /api/mcp/relay?c=<id,id>           the tab's long poll (up to 20 s) for calls of the connections it approved
//   POST   /api/mcp/relay { answers: [{ id, answer }], tools: { <conn>: [descriptors] } }   the tab's answers and its extension agent tools
// A cross-site request is refused (403) like the model setup; the tab endpoints answer the page only, /mcp needs a live token.
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('./mcp.local.json', import.meta.url));
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const POLL_MS = 20000;
const MCP_JS = new URL('./src/plugins/mcp.ts', import.meta.url).href;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 1e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad JSON')); } });
    req.on('error', reject);
  });
}

export function mcpMiddleware({ file = FILE, now = () => Date.now(), waitMs = 30000, pollMs = POLL_MS } = {}) {
  const load = () => { try { const j = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; return { connections: Array.isArray(j && j.connections) ? j.connections : [] }; } catch { return { connections: [] }; } };
  const save = (s) => { writeFileSync(file + '.tmp', JSON.stringify(s, null, 1)); renameSync(file + '.tmp', file); };
  const view = (c) => ({ id: c.id, name: c.name, readOnly: !!c.readOnly, createdAt: c.createdAt, lastUsed: c.lastUsed || null, revoked: !!c.revokedAt });
  const queue = [], waiting = new Map(), polls = new Set(), tabTools = new Map(); // relay state lives in memory: a restart drops pending calls
  let seq = 0;
  const wake = () => { for (const p of [...polls]) p(); };
  const polled = new Map(); // connection id -> when a tab last polled for it
  const clean = (list) => list.slice(0, 50).map(t => ({ name: String(t.name).slice(0, 64), description: String(t.description || '').slice(0, 300), tier: ['T0', 'T1'].includes(t.tier) ? t.tier : 'T1', inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : undefined })).filter(t => /^ext_[\w-]+$/.test(t.name));
  const relay = (conn, kind, payload, wait = waitMs) => new Promise((resolve) => {
    const id = 'c' + (++seq) + '-' + randomBytes(4).toString('hex');
    const timer = setTimeout(() => { waiting.delete(id); const i = queue.findIndex(q => q.id === id); if (i >= 0) queue.splice(i, 1); resolve({ ok: false, error: { code: 'NO_TAB', message: 'No Solvarium tab has let this agent in (Settings > Agents and MCP > Allow in this tab), or it did not answer in time.' } }); }, wait);
    waiting.set(id, (answer) => { clearTimeout(timer); resolve(answer); });
    queue.push({ id, conn: conn.id, name: conn.name, readOnly: !!conn.readOnly, kind, ...payload });
    wake();
  });

  return async function serve(req, res, next) {
    const url = new URL(req.url, 'http://local'), p = url.pathname;
    if (p !== '/mcp' && (!p.startsWith('/api/mcp/') || /^\/api\/mcp\/clients(?:\/|$)/.test(p))) return next();
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(j)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    // the tab endpoints mint tokens and relay calls: a page on another localhost port is same-site, so only this origin (or no browser) may use them
    const sfs = req.headers['sec-fetch-site'], origin = req.headers.origin;
    let foreign = false;
    try { foreign = !!origin && new URL(origin).host !== req.headers.host; } catch { foreign = true; }
    if (p !== '/mcp' && ((sfs && sfs !== 'same-origin' && sfs !== 'none') || foreign)) return send(403, { error: 'same-origin only' });
    try {
      if (p === '/mcp') {
        if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { error: 'POST one JSON-RPC message' }); }
        const tok = (/^Bearer\s+(\S+)/.exec(req.headers.authorization || '') || [])[1];
        const s = load(), conn = tok && s.connections.find(c => c.tokenHash === hash(tok));
        if (!conn || conn.revokedAt) return send(401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: conn ? 'This connection was revoked.' : 'Send the connection token from Settings > Agents and MCP.' } });
        conn.lastUsed = new Date(now()).toISOString(); save(s);
        const msg = await readBody(req);
        if (msg && msg.method === 'tools/list' && now() - (polled.get(conn.id) || -Infinity) < 2 * pollMs) { // a tab is there: ask it for its current extension tools
          const fresh = await relay(conn, 'tools', {}, Math.min(2000, waitMs));
          if (fresh && fresh.ok && Array.isArray(fresh.data)) tabTools.set(conn.id, clean(fresh.data));
        }
        const extra = (tabTools.get(conn.id) || []).map(t => ({ ...t, run: (args) => relay(conn, 'tool', { tool: t.name, args }) }));
        const { createMcp } = await import(MCP_JS); // lazy and not a literal: the vite config bundles this file, the JSX behind mcp.js must stay out
        const srv = createMcp({ call: (method, args) => relay(conn, 'sol', { method, args }), readOnly: !!conn.readOnly, extraTools: extra, name: conn.name });
        const answer = await srv.handle(msg);
        if (!answer) { res.statusCode = 202; return res.end(); }
        return send(200, answer);
      }
      if (p === '/api/mcp/connections' && req.method === 'GET') return send(200, { connections: load().connections.map(view) });
      if (p === '/api/mcp/connections' && req.method === 'POST') {
        const b = await readBody(req), name = String(b.name || '').trim().slice(0, 60);
        if (!name) return send(400, { error: 'a connection needs a name, like the agent it is for' });
        const s = load(), token = 'smcp_' + randomBytes(24).toString('hex'), id = 'm' + now().toString(36) + randomBytes(3).toString('hex');
        s.connections.push({ id, name, readOnly: !!b.readOnly, tokenHash: hash(token), createdAt: new Date(now()).toISOString() });
        save(s);
        return send(200, { id, token, note: 'Shown once; only its hash is stored.' });
      }
      const del = /^\/api\/mcp\/connections\/([\w-]+)$/.exec(p);
      if (del && req.method === 'DELETE') {
        const s = load(), c = s.connections.find(x => x.id === del[1] && !x.revokedAt);
        if (!c) return send(404, { error: 'not found' });
        c.revokedAt = new Date(now()).toISOString(); save(s);
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].conn === c.id) { const q = queue.splice(i, 1)[0], w = waiting.get(q.id); if (w) { waiting.delete(q.id); w({ ok: false, error: { code: 'REVOKED', message: 'the connection was revoked' } }); } }
        return send(200, { revoked: true });
      }
      if (p === '/api/mcp/relay' && req.method === 'GET') {
        const live = new Set(load().connections.filter(c => !c.revokedAt).map(c => c.id));
        const mine = new Set(String(url.searchParams.get('c') || '').split(',').filter(x => live.has(x)));
        for (const id of mine) polled.set(id, now());
        const take = () => { const out = []; for (let i = 0; i < queue.length;) { if (mine.has(queue[i].conn)) out.push(queue.splice(i, 1)[0]); else i++; } return out; };
        let got = take();
        if (!got.length && mine.size) {
          await new Promise((resolve) => { const done = () => { polls.delete(done); clearTimeout(t); resolve(); }; const t = setTimeout(done, pollMs); polls.add(done); req.on('close', done); });
          got = take();
        }
        return send(200, { calls: got });
      }
      if (p === '/api/mcp/relay' && req.method === 'POST') {
        const b = await readBody(req);
        for (const a of Array.isArray(b.answers) ? b.answers : []) { const w = a && waiting.get(a.id); if (w) { waiting.delete(a.id); w(a.answer && typeof a.answer === 'object' ? a.answer : { ok: false, error: { code: 'INTERNAL', message: 'no answer' } }); } }
        if (b.tools && typeof b.tools === 'object') for (const [id, list] of Object.entries(b.tools)) if (Array.isArray(list)) tabTools.set(id, clean(list));
        return send(200, { ok: true });
      }
      return send(404, { error: 'not found' });
    } catch (e) { return send(400, { error: e.message }); }
  };
}
