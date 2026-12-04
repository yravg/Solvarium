// Solvarium MCP server over stdio (BRG-6): one JSON-RPC message per line in, one per line out; stdout carries only JSON-RPC, logs go to stderr.
//   node server/bridge/stdio.mjs        (or: solv mcp)
// Claude Code: claude mcp add solvarium -- node <repo>/server/bridge/stdio.mjs   ·   writes: add -e SOLV_BRIDGE_WRITE=1
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { solvBridge, localCtx } from './index.mjs';
import { createMcpHandler } from './mcp.mjs';

export function serveStdio({ input = process.stdin, output = process.stdout, bridge = solvBridge(), ctx = localCtx() } = {}) {
  const send = m => { if (m) output.write(JSON.stringify(m) + '\n'); };
  const h = createMcpHandler(bridge, ctx, { notify: send }), rl = createInterface({ input, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on('line', line => {
    if (!line.trim()) return;
    queue = queue.then(async () => { // in order: a call never overtakes the initialize before it
      let msg; try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
      send(await h.handle(msg));
    }).catch(e => process.stderr.write('solv mcp: ' + ((e && e.stack) || e) + '\n'));
  });
  return new Promise(res => rl.on('close', () => queue.then(res)));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) serveStdio();
