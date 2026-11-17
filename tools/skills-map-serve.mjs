#!/usr/bin/env node
// Serve the skills map locally (like Clausarium /live on :33106).
//   node tools/skills-map-serve.mjs          → http://127.0.0.1:33116/
//   node tools/skills-map-serve.mjs --port 33117
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(REPO, 'docs', 'snapshots');
const portArg = process.argv.indexOf('--port');
const PORT = portArg >= 0 ? Number(process.argv[portArg + 1]) : Number(process.env.SKILLS_MAP_PORT || 33116);

spawnSync(process.execPath, [join(REPO, 'tools', 'skills-map.mjs')], { stdio: 'inherit', cwd: REPO });

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8' };

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  let path = url.pathname === '/' || url.pathname === '/live' || url.pathname === '/live/' ? '/skills-map.html' : url.pathname;
  if (path.includes('..')) { res.writeHead(400); res.end('bad path'); return; }
  const file = join(DIR, path.replace(/^\//, ''));
  if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  const body = readFileSync(file);
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(body);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('skills map: http://127.0.0.1:' + PORT + '/  (also /live/)');
  console.log('LAN tip: http://<tailscale-ip>:' + PORT + '/live/');
});
