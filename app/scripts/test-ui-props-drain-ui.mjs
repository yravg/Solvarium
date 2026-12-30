import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildBombadilUi } from './build-bombadil-ui.mjs';

const executablePath = process.env.ASIDE_EXECUTABLE;
assert.ok(executablePath?.endsWith('/Aside.app/Contents/MacOS/Aside'), 'Set ASIDE_EXECUTABLE to the Aside binary');
const binary = await buildBombadilUi();
const app = fileURLToPath(new URL('../', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'solvarium-bombadil-drain-'));
const events = [];
const server = createServer((request, response) => {
  if (request.method === 'POST') {
    events.push(new URL(request.url, 'http://localhost').searchParams.get('state'));
    response.writeHead(204).end();
  } else {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const typing = request.url === '/?case=typing';
    response.end('<!doctype html><meta charset="utf-8"><title>Driver deadline fixture</title>' +
      (typing ? `<input autofocus id="typing"><script>
        document.querySelector('#typing').addEventListener('input', ({target}) => {
          const until = performance.now() + 35;
          while (performance.now() < until) {}
          document.documentElement.dataset.step = target.value.length === 178 ? 'complete' : 'pending';
        });
      </script>` : ''));
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;

try {
  for (const [mode, expectedCode, finalState] of [
    ['complete', 0, 'complete'], ['violation', 2, 'violation'], ['hung', 1, 'pending'], ['typing', 0, 'complete'],
  ]) {
    events.length = 0;
    const profile = join(root, mode);
    const extensions = join(profile, 'allowed-extensions');
    await mkdir(extensions, { recursive: true });
    const browser = await chromium.launchPersistentContext(profile, {
      executablePath,
      args: ['--remote-debugging-port=0', '--disable-component-extensions-with-background-pages', '--disable-extensions-except=' + extensions],
    });
    try {
      const page = browser.pages()[0] ?? await browser.newPage();
      const url = origin + '/?case=' + mode;
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      const trace = join(root, mode + '.trace');
      const child = spawn(binary, [
        'browser', 'test-external', '--remote-debugger', 'http://127.0.0.1:' + port,
        '--instrument-javascript', 'inline', '--exit-on-violation', '--time-limit', '2s', '--output-path', trace,
        url, 'bombadil/fixtures/deadline-drain.ts',
      ], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, RUST_LOG: 'info' } });
      let log = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log += chunk.toString(); });
      const safeguard = setTimeout(() => child.kill('SIGKILL'), 17000);
      let code, signal;
      try { [code, signal] = await once(child, 'close'); }
      finally { clearTimeout(safeguard); }
      console.log(log);
      assert.equal(signal, null, mode + ' must stop on its own');
      assert.equal(code, expectedCode, mode);
      const rows = (await readFile(join(trace, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
      const last = rows.at(-1);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.step), finalState);
      if (mode === 'typing') assert.equal(await page.locator('#typing').inputValue(), 'x'.repeat(178));
      else assert.deepEqual(events, mode === 'hung' ? ['pending'] : ['pending', finalState]);
      if (mode === 'hung') {
        assert.match(log, /acknowledgement|acknowledg/);
        assert.equal(rows.length, 1, 'A pending action cannot count as an observation');
      } else {
        assert.match(log, /observed final in-flight action after the scheduling deadline/);
        assert.equal(rows.length, 2, 'One action and its completed observation');
        if (mode === 'typing') assert.equal(last.action.TypeText.text, 'x'.repeat(178));
        else assert.equal(last.action.Custom.name, 'delayedObservation');
        assert.equal(last.violations.length, mode === 'violation' ? 1 : 0);
        if (mode === 'violation') assert.equal(last.violations[0].name, 'noDelayedViolation');
      }
      console.log('PASS ' + mode + ' with exit ' + code);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
  await rm(root, { recursive: true, force: true });
}
