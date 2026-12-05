// /api/agents/cli/models (this computer only). GET lists the models each local CLI can run and the pick for its terminal; PUT { cli, model } stores that pick.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isHostOwner } from './claudeCli.mjs';
import { CLAUDE_LOGIN_MODELS, CODEX_LOGIN_MODELS, GEMINI_LOGIN_MODELS, OPENCODE_LOGIN_MODELS, LOGIN_PRESET } from './src/agent/models.js';
import { CLI_IDS, parseModelLines, safeModelId } from './src/workspace/logic/cliModels.js';

const CURATED = { claude: CLAUDE_LOGIN_MODELS, codex: CODEX_LOGIN_MODELS, gemini: GEMINI_LOGIN_MODELS, opencode: OPENCODE_LOGIN_MODELS };
const PICKS = fileURLToPath(new URL('./cli-models.local.json', import.meta.url));
const MAX_BODY = 4096;
const runOpencode = () => new Promise((resolve) => execFile('opencode', ['models'], { timeout: 5000, shell: process.platform === 'win32' }, (e, out) => resolve(e ? '' : out)));

export function readPicks(file = PICKS) {
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; }
  return Object.fromEntries(CLI_IDS.filter(id => safeModelId(raw && raw[id])).map(id => [id, raw[id]]));
}

function writePick(file, cli, model) {
  const next = { ...readPicks(file) };
  if (model) next[cli] = model; else delete next[cli];
  writeFileSync(file + '.tmp', JSON.stringify(next, null, 2));
  renameSync(file + '.tmp', file);
}

const readBody = (req) => new Promise((resolve) => {
  let size = 0; const parts = [];
  req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) parts.push(c); });
  req.on('end', () => {
    if (size > MAX_BODY) return resolve({ tooBig: true });
    try { return resolve({ body: JSON.parse(Buffer.concat(parts).toString('utf8')) }); } catch { return resolve({}); }
  });
  req.on('error', () => resolve({}));
});

export function cliModelsMiddleware({ owner = isHostOwner, run = runOpencode, now = Date.now, file = PICKS } = {}) {
  let cache = null; // opencode list, kept 10 minutes
  return async (req, res, next) => {
    if (new URL(req.url, 'http://x').pathname !== '/api/agents/cli/models') return next();
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    if (!owner(req)) return send(403, { error: 'The terminal runs only on this computer.' });
    if (req.method === 'PUT') {
      if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return send(415, { error: 'send JSON' });
      const { body, tooBig } = await readBody(req);
      if (tooBig) return send(413, { error: 'request too large' });
      const { cli, model } = body || {};
      if (!CLI_IDS.includes(cli) || (model !== '' && !safeModelId(model))) return send(400, { error: 'unknown CLI or model id' });
      writePick(file, cli, model);
      return send(200, { cli, picked: model });
    }
    if (req.method !== 'GET') return send(405, { error: 'method not allowed' });
    if (!cache || now() - cache.at > 600000) cache = { at: now(), list: parseModelLines(await run()) };
    const picks = readPicks(file);
    return send(200, { clis: CLI_IDS.map(id => {
      const live = id === 'opencode' && cache.list.length;
      return { id, provider: LOGIN_PRESET[id], source: live ? 'cli' : 'curated', models: live ? cache.list : CURATED[id], picked: picks[id] || '' };
    }) });
  };
}

const use = (s) => { s.middlewares.use(cliModelsMiddleware()); };
export const cliModels = { name: 'cli-models', configureServer: use, configurePreviewServer: use };
