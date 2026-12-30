import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { Browser, Page, ViewportSize } from 'playwright';
import type { Plugin, UserConfig, ViteDevServer } from 'vite';

type Observation = Record<string, string | number | boolean | null>;
type Metric = { viewport: ViewportSize } & Record<string, Observation[string] | ViewportSize | string[]>;
type Check = (tools: {
  page: Page;
  open: (path: string) => Promise<void>;
  record: (value: Observation) => void;
  shot: (name: string) => Promise<void>;
}) => Promise<void>;

export type FocusedCase = (options: {
  privateOverlay: boolean;
  inspect: (viewport: ViewportSize, checks: Check) => Promise<void>;
}) => Promise<void>;

const started = performance.now();
const { values } = parseArgs({ options: {
  root: { type: 'string', default: fileURLToPath(new URL('../..', import.meta.url)) },
  revision: { type: 'string' },
  case: { type: 'string', default: fileURLToPath(new URL('./focused-ui-planner-strip.ts', import.meta.url)) },
  out: { type: 'string', default: tmpdir() },
  watch: { type: 'boolean' },
  private: { type: 'boolean' },
} });

const root = await realpath(values.root);
const app = join(root, 'app');
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const head = () => git('rev-parse', 'HEAD').toString().trim();
assert.match(values.revision ?? '', /^[a-f0-9]{40}$/, 'Pass the full expected HEAD with --revision');
assert.equal(head(), values.revision, 'Preview HEAD mismatch');
const aside = process.env.ASIDE_EXECUTABLE;
assert.ok(aside?.endsWith('/Aside.app/Contents/MacOS/Aside'), 'Set ASIDE_EXECUTABLE to Aside.app');
const output = resolve(values.out);
await mkdir(output, { recursive: true, mode: 0o700 });
const outputRoot = await realpath(output);
const fromRoot = relative(root, outputRoot);
assert.ok(isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith('../'), 'Keep evidence outside the source tree');

const evidence = await mkdtemp(join(outputRoot, 'solv-focused-ui-'));
const { default: config } = await import(pathToFileURL(join(app, 'bombadil/property-vite.config.mjs')).href) as { default: UserConfig };
const { createServer } = await import(pathToFileURL(join(app, 'node_modules/vite/dist/node/index.js')).href) as typeof import('vite');
const { chromium } = await import(pathToFileURL(join(app, 'node_modules/playwright/index.mjs')).href) as typeof import('playwright');
const { verify } = await import(pathToFileURL(resolve(values.case)).href) as { verify: FocusedCase };

async function sourceState() {
  const revision = head();
  assert.equal(revision, values.revision, 'Preview HEAD changed. Restart with the intended revision.');
  const diff = git('diff', '--binary', '--no-ext-diff', 'HEAD', '--', 'app');
  const hash = createHash('sha256').update(diff);
  const newFiles = git('ls-files', '-z', '--others', '--exclude-standard', '--', 'app').toString().split('\0').filter(Boolean);
  for (const file of newFiles) hash.update(file).update('\0').update(await readFile(join(root, file)));
  return { revision, source: hash.digest('hex') };
}

const fixedInputs = () => git('diff', '--binary', 'HEAD', '--', 'app', ':(exclude)app/src', ':(exclude)app/public').toString();
const initialInputs = fixedInputs();
let token: string | undefined;
const isolate: Plugin = {
  name: 'focused-preview-isolation',
  enforce: 'pre',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (path === '/api' || path.startsWith('/api/') || path.startsWith('/data/') ||
          path.startsWith('/public/data/') || !['GET', 'HEAD'].includes(req.method ?? '')) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader('x-solv-focused-run', token ?? 'idle');
      next();
    });
  },
};

let server: ViteDevServer | undefined;
let listener: ReturnType<typeof createHttpServer> | undefined;
let browser: Browser | undefined;
let sequence = 0;
const msSince = (time: number) => Math.round(performance.now() - time);

async function run(begin: number, server: ViteDevServer, browser: Browser, base: string) {
  const runId = randomUUID();
  token = runId;
  const folder = join(evidence, runId);
  await mkdir(folder, { mode: 0o700 });
  const metrics: Metric[] = [];
  let documents = 0;
  const state = await sourceState();
  assert.equal(fixedInputs(), initialInputs, 'Restart after editing config, dependencies or tooling');
  server.moduleGraph.invalidateAll();
  let failure: string | undefined;
  try {
    await verify({
      privateOverlay: !!values.private,
      inspect: async (viewport, checks) => {
        const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
        try {
          const blocked = new Set<string>();
          let blockedCount = 0;
          await context.route('**/*', route => {
            const url = route.request().url();
            if (new URL(url).origin === base) return route.continue();
            blocked.add(url);
            blockedCount++;
            return route.abort('blockedbyclient');
          });
          const page = await context.newPage();
          page.setDefaultTimeout(15000);
          const faults: string[] = [];
          page.on('pageerror', error => faults.push(values.private ? 'page error' : error.message));
          page.on('console', message => {
            if (blocked.has(message.location().url) &&
                message.text() === 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT') return;
            if (['error', 'warning'].includes(message.type())) faults.push('console ' + message.type());
          });
          page.on('response', response => {
            if (response.status() >= 400) {
              faults.push('HTTP ' + response.status() + (values.private ? '' : ' ' + new URL(response.url()).pathname));
            }
          });
          try {
            await checks({
              page,
              open: async path => {
                const url = new URL(path, base);
                assert.equal(url.origin, base);
                url.searchParams.set('_focused', runId + '-' + ++documents);
                const response = await page.goto(url.href);
                assert.ok(response && response.ok(), 'Preview document did not load');
                assert.equal(await response.headerValue('x-solv-focused-run'), runId, 'Preview response identity mismatch');
              },
              record: value => { metrics.push({ viewport, ...value }); },
              shot: async name => {
                if (values.private) return;
                assert.match(name, /^[a-z0-9-]+$/);
                await page.screenshot({ path: join(folder, name + '.png'), animations: 'disabled' });
              },
            });
          } finally {
            metrics.push({ viewport, blockedRequests: blockedCount, diagnostics: faults.slice(0, 12), diagnosticCount: faults.length });
          }
          assert.deepEqual(faults, [], 'Browser diagnostics');
        } finally {
          await context.close();
        }
      },
    });
    assert.ok(metrics.some(metric => !('diagnosticCount' in metric)), 'The case did not record any observations');
  } catch (error) {
    failure = values.private ? 'Private case failed. Inspect locally without publishing browser details.' :
      error instanceof Error ? error.message : String(error);
  }
  assert.deepEqual(await sourceState(), state, 'Source changed during verification');
  const result = {
    runId, run: ++sequence, ...state, overlay: !!values.private,
    elapsedMs: msSince(begin), passed: !failure, failure, metrics,
  };
  await writeFile(join(folder, 'result.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ ...result, folder }));
  return !failure;
}

try {
  server = await createServer({
    ...config,
    configFile: false,
    root: app,
    cacheDir: join(evidence, 'vite-cache'),
    logLevel: 'silent',
    plugins: [isolate, ...(config.plugins ?? [])],
    server: { ...config.server, middlewareMode: true, ws: false, proxy: {}, fs: { strict: true, allow: [root, evidence] } },
  });
  listener = createHttpServer(server.middlewares).listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  assert.ok(address && typeof address !== 'string', 'Expected a loopback TCP listener');
  const base = 'http://127.0.0.1:' + address.port;
  browser = await chromium.launch({ executablePath: aside, args: ['--disable-extensions'] });
  let passed = await run(started, server, browser, base);
  if (values.watch) {
    console.log('Save an edit and press Enter to verify again. Type q to quit.');
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    try {
      for await (const line of lines) {
        if (line === 'q') break;
        passed = await run(performance.now(), server, browser, base);
      }
    } finally {
      lines.close();
      process.stdin.pause();
    }
  }
  process.exitCode = passed ? 0 : 1;
} finally {
  await browser?.close();
  const activeListener = listener;
  if (activeListener) {
    await new Promise<void>((resolve, reject) => activeListener.close(error => error ? reject(error) : resolve()));
  }
  await server?.close();
}

await new Promise<void>((resolve, reject) => process.stdout.write('', error => error ? reject(error) : resolve()));
process.exit(process.exitCode);
