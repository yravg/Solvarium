// Local preview of the public site: node site/serve.mjs [port]  (default 33140, bound to 127.0.0.1).
// Serves this folder with the CSP and headers from _headers, so CSP mistakes show up locally.
// POST / stands in for Netlify Forms: it logs the field names it received and answers 200. Nothing is stored.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 33140);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };

async function headerRules() {
  const rules = []; let cur = null;
  for (const line of (await readFile(join(dir, '_headers'), 'utf8')).split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); continue; }
    const i = line.indexOf(':'); if (cur && i > 0) cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return rules;
}
const match = (pattern, path) => pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const headers = {};
  for (const r of await headerRules()) if (match(r.pattern, url.pathname)) Object.assign(headers, r.headers);
  delete headers['Strict-Transport-Security']; // plain http on localhost
  if (headers['Content-Security-Policy']) headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace('; upgrade-insecure-requests', '');
  if (req.method === 'POST' && url.pathname === '/') {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 20000) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      const fields = [...new URLSearchParams(Buffer.concat(chunks).toString()).keys()];
      console.log('[form] received fields:', fields.join(', '));
      res.writeHead(200, { ...headers, 'Content-Type': 'text/plain' }); res.end('ok');
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end('bad request'); return; }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(dir, rel));
  if (!file.startsWith(dir.endsWith(sep) ? dir : dir + sep) || /(^|[/\\])\./.test(rel)) { res.writeHead(404); res.end('not found'); return; }
  try {
    if (!(await stat(file)).isFile()) throw new Error('dir');
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch { res.writeHead(404, headers); res.end('not found'); }
});
server.listen(port, '127.0.0.1', () => console.log(`Solvarium site on http://127.0.0.1:${port}`));
