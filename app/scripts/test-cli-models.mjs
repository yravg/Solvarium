// Home model chooser: model lists, the this-computer-only list route, and what a pick saves. Run from app/: node scripts/test-cli-models.mjs
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { CLI_IDS, safeModelId, parseModelLines, filterModels, savePatch } from '../src/workspace/logic/cliModels.js';
import { cliModels, cliModelsMiddleware, readPicks } from '../cliModels.mjs';
import { applyPatch } from '../modelsetup.mjs';

let n = 0;
const test = async (name, fn) => { await fn(); n += 1; console.log('ok', name); };

await test('safeModelId refuses ids that could act as a CLI flag or carry shell text', () => {
  for (const ok of ['sonnet', 'anthropic/claude-sonnet-5.5', 'qwen3:8b', 'claude-opus-5[1m]']) assert.equal(safeModelId(ok), true, ok);
  for (const bad of ['', '-p', '--model', 'a b', 'x;rm', 'x`y`', '$(x)', 'a'.repeat(121), null, 5]) assert.equal(safeModelId(bad), false, String(bad));
});

await test('parseModelLines keeps provider/model lines once', () => {
  assert.deepEqual(parseModelLines('Models:\n a/one \nb/two\na/one\n--x/y\n'), ['a/one', 'b/two']);
  assert.deepEqual(parseModelLines(undefined), []);
});

await test('filterModels: every word, a cap, and a safe custom id', () => {
  const list = ['a/opus', 'a/sonnet', 'b/sonnet', 'a/opus'];
  assert.deepEqual(filterModels(list, 'son a').matches, ['a/sonnet']);
  assert.equal(filterModels(list, '').total, 3);
  assert.equal(filterModels(list, '', 2).truncated, true);
  assert.equal(filterModels(list, 'c/new').customId, 'c/new');
  assert.equal(filterModels(list, 'a/opus').customId, '');
  assert.equal(filterModels(list, '--help').customId, '');
});

await test('savePatch: a pick saves the model and, when the provider can answer, uses it', () => {
  assert.deepEqual(savePatch('openai', 'gpt-x', true), { on: true, providerId: 'openai', provider: { id: 'openai', model: 'gpt-x' } });
  assert.deepEqual(savePatch('codex-login', 'gpt-5', false), { provider: { id: 'codex-login', model: 'gpt-5' } });
  assert.equal(savePatch('openai', '--x', true), null);
  const cfg = { on: false, providerId: 'ollama', providers: { openai: { apiKey: 'k', connected: true } } };
  const next = applyPatch(cfg, savePatch('openai', 'gpt-x', true));
  assert.equal(next.providers.openai.model, 'gpt-x');
  assert.equal(next.providers.openai.connected, true, 'a model change keeps the connection');
  assert.equal(next.providerId, 'openai');
});

const dir = mkdtempSync(join(tmpdir(), 'solv-cli-models-')), file = join(dir, 'picks.json');
const call = async (mw, { method = 'GET', url = '/api/agents/cli/models', headers = {}, body = '' } = {}) => {
  const out = { passed: false };
  const res = { writeHead: (s) => { out.status = s; }, end: (b) => { out.body = JSON.parse(b); } };
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url, headers, socket: { remoteAddress: '127.0.0.1' } });
  await mw(req, res, () => { out.passed = true; });
  return out;
};
const local = { host: 'localhost:33033' };

await test('the route lists the four CLIs, from the CLI where it can, and caches the list', async () => {
  let runs = 0, t = 0;
  const mw = cliModelsMiddleware({ run: async () => { runs += 1; return 'p/live-one\n'; }, now: () => t, file });
  const r = await call(mw, { headers: local });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.clis.map(c => c.id), CLI_IDS);
  assert.deepEqual(r.body.clis.find(c => c.id === 'opencode'), { id: 'opencode', provider: 'opencode-login', source: 'cli', models: ['p/live-one'], picked: '' });
  assert.equal(r.body.clis[0].source, 'curated');
  assert.ok(r.body.clis[0].models.length > 0);
  await call(mw, { headers: local }); assert.equal(runs, 1);
  t = 700000; await call(mw, { headers: local }); assert.equal(runs, 2);
});

await test('opencode without a list falls back to the curated one', async () => {
  const r = await call(cliModelsMiddleware({ run: async () => '', file }), { headers: local });
  const oc = r.body.clis.find(c => c.id === 'opencode');
  assert.equal(oc.source, 'curated'); assert.ok(oc.models.length > 0);
});

await test('the route is for this computer only and never runs a CLI for anyone else', async () => {
  let runs = 0;
  const mw = cliModelsMiddleware({ run: async () => { runs += 1; return ''; }, file });
  for (const headers of [{ host: 'box.example.net' }, { ...local, 'x-forwarded-for': '1.2.3.4' }, { ...local, 'sec-fetch-site': 'cross-site' }])
    assert.equal((await call(mw, { headers })).status, 403, JSON.stringify(headers));
  assert.equal((await call(mw, { method: 'DELETE', headers: local })).status, 405);
  assert.equal((await call(mw, { url: '/api/agents/cli/sessions', headers: local })).passed, true);
  assert.equal(runs, 0);
});

await test('only an explicit PUT stores a CLI pick; an empty model returns to the CLI default', async () => {
  const mw = cliModelsMiddleware({ run: async () => '', file });
  const headers = { ...local, 'content-type': 'application/json' };
  const put = (body, h = headers) => call(mw, { method: 'PUT', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body) });
  assert.deepEqual(readPicks(file), {}, 'nothing is picked until the page says so');
  assert.equal((await put({ cli: 'claude', model: 'opus' })).status, 200);
  assert.deepEqual(readPicks(file), { claude: 'opus' });
  assert.equal((await call(mw, { headers: local })).body.clis.find(c => c.id === 'claude').picked, 'opus');
  for (const bad of [{ cli: 'bash', model: 'x' }, { cli: 'claude', model: '--dangerous' }, { cli: 'claude', model: 'a b' }, { cli: 'claude' }, '{bad', 'null'])
    assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await put({ cli: 'claude', model: 'opus' }, local)).status, 415);
  assert.equal((await put('x'.repeat(5000))).status, 413);
  assert.equal((await put({ cli: 'claude', model: 'haiku' }, { ...headers, 'x-forwarded-for': '1.1.1.1' })).status, 403);
  assert.deepEqual(readPicks(file), { claude: 'opus' });
  assert.equal((await put({ cli: 'claude', model: '' })).status, 200);
  assert.deepEqual(readPicks(file), {});
  writeFileSync(file, '{"claude":"--x","codex":"gpt-5","evil":"y"}');
  assert.deepEqual(readPicks(file), { codex: 'gpt-5' }, 'a hand-edited file is checked again');
});

await test('the plugin hooks return nothing (Vite calls a returned function as a post hook)', () => {
  const app = () => {}, server = { middlewares: { use: () => app } };
  assert.equal(cliModels.configureServer(server), undefined);
  assert.equal(cliModels.configurePreviewServer(server), undefined);
});

await test('the dev server mounts it before the terminal routes, which would 404 it', () => {
  const v = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  const plugins = v.slice(v.indexOf('plugins: ['));
  assert.ok(plugins.indexOf('cliModels') > 0 && plugins.indexOf('cliModels') < plugins.indexOf('cliPty'));
});

rmSync(dir, { recursive: true, force: true });
console.log(`test-cli-models: ${n} passed`);
