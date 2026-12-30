import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
const repo = fileURLToPath(new URL('../../', import.meta.url));
async function start(args, env, children) {
  const slot = createServer();
  await new Promise((resolve) => slot.listen(0, '127.0.0.1', resolve));
  const port = slot.address().port;
  await new Promise((resolve) => slot.close(resolve));
  const child = spawn(process.env.SOLV_SERVER || join(repo, 'engine-rs/target/release/solvarium-server'), args, {
    cwd: repo,
    env: { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', SCHEDMATE_SIGNUP: 'open', ...env },
    stdio: 'ignore',
  });
  children.push(child);
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error('Local server stopped');
    if (
      await fetch('http://127.0.0.1:' + port + '/healthz').then(
        () => true,
        () => false,
      )
    )
      return { port, pid: child.pid };
    await pause(50);
  }
  throw Error('Local server unavailable');
}

const browser = await chromium.launch({ executablePath: join(homedir(), 'Applications/Aside.app/Contents/MacOS/Aside') });
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ])
    await exercise(viewport);
} finally {
  await browser.close();
}

async function exercise(viewport) {
  const errors = [],
    children = [];
  const dir = await mkdtemp(join(tmpdir(), 'solv-review-'));
  let api, front;
  const srv = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const local = /^\/api\/(desktop\/|storage-targets)/.test(path);
    const port = !local && (path.startsWith('/api/') || path.startsWith('/r/')) ? api.port : front.port;
    const upstream = request(
      { hostname: '127.0.0.1', port, path: req.url, headers: req.headers, method: req.method },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => res.destroy());
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const baseURL = 'http://127.0.0.1:' + srv.address().port;
  const contexts = [];
  async function session() {
    const context = await browser.newContext({ viewport, baseURL });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => errors.push(e.name));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('browser console error');
    });
    async function call(method, path, data, status = 200) {
      const r = await context.request.fetch(path, { method, data });
      const route = path.startsWith('/r/') ? '/r/:token' : path.split('/').slice(0, 3).join('/');
      assert.equal(r.status(), status, method + ' ' + route + ' returned ' + r.status());
      return r.json().catch(() => null);
    }
    return { page, call };
  }

  const database = join(dir, 'accounts.sqlite');
  const serverEnv = { APP_URL: baseURL };
  async function restart() {
    const child = children.find((entry) => entry.pid === api.pid);
    await new Promise((resolve) => { child.once('exit', resolve); child.kill(); });
    api = await start([database], serverEnv, children);
  }
  function pageFits(page, pairs = []) {
    return page.evaluate((pairs) => {
      const overlap = pairs.filter(([a, b]) => {
        const r = document.querySelector(a).getBoundingClientRect();
        const s = document.querySelector(b).getBoundingClientRect();
        return Math.min(r.right, s.right) > Math.max(r.left, s.left) &&
          Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top);
      });
      return { overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth), overlap: overlap.length };
    }, pairs).then(result => assert.deepEqual(result, { overflow: 0, overlap: 0 }));
  }
  async function dismissOnboarding(page) {
    for (const id of ['planner-welcome-dismiss', 'planner-checklist-min']) {
      const control = page.getByTestId(id);
      if (await control.isVisible()) await control.click();
    }
  }
  try {
    api = await start([database], serverEnv, children);
    front = await start(['--dist', join(repo, 'app/dist')], { SCHEDMATE_DATA_DIR: dir, SCHEDMATE_FRONT_AUTH: 'accounts' }, children);
    const director = await session(), planner = await session(), guest = await session(), demo = await session();
    const p = director.page, q = planner.page, g = guest.page, d = demo.page;
    const email = 'director@example.test';
    await director.call('POST', '/api/auth/signup', { email, password: randomUUID() + 'Aa1', name: 'Director', orgName: 'River' });
    const org = (await director.call('GET', '/api/auth/me')).orgs[0].id;
    const url = '/api/orgs/' + org;
    await planner.call('POST', '/api/auth/signup', { email: 'planner@example.test', password: randomUUID() + 'Aa1', name: 'Planner', orgName: 'Z Planner' });
    await q.addInitScript((id) => localStorage.setItem('airl.org.v1', String(id)), org);
    const invite = await director.call('POST', url + '/invites', { email: 'planner@example.test', role: 'editor' });
    await planner.call('POST', '/api/invites/accept', { token: invite.token });
    const editorId = (await planner.call('GET', '/api/auth/me')).user.id;

    const selected = process.env.SOLV_RECOVERY_CASE;
    if (selected === 'storage-ready') {
      for (const storeMode of ['remote', 'local']) {
        const code = storeMode === 'remote' ? 'READY-REMOTE' : 'READY-FALLBACK';
        const name = 'Storage selection ' + storeMode;
        const label = 'First edition';
        const record = url + '/records/project';
        const matches = requestUrl => requestUrl.pathname === record;
        const localRows = () => p.evaluate(code => (JSON.parse(localStorage.getItem('airl.projects.v1') || '{}').projects || []).filter(row => row.code === code), code);
        const remoteRows = async () => {
          const index = await director.call('GET', record + '/index?optional=1');
          return index.missing ? [] : JSON.parse(index.data).projects.filter(row => row.code === code);
        };
        let unblock;
        const pending = new Promise(resolve => { unblock = resolve; });
        const hold = async route => {
          await pending;
          if (storeMode === 'local') await route.fulfill({ json: {} });
          else await route.continue();
        };
        await p.route(matches, hold);
        try {
          await Promise.all([
            p.waitForRequest(request => matches(new URL(request.url()))),
            p.goto('/?early=' + storeMode, { waitUntil: 'commit' }),
          ]);
          await p.getByTestId('home-menubar').or(p.getByTestId('smw-cmd-palette-btn')).first().waitFor({ state: 'attached' });
          await dismissOnboarding(p);
          await p.keyboard.press('Control+k');
          await p.getByTestId('wq-palette-input').fill('F23');
          await p.getByTestId('wq-pal-row-open:F23').click();
          await p.getByTestId('f23').getByTestId('tab-new').click();
          await p.getByTestId('f23-new-code').fill(code);
          await p.getByTestId('f23-new-name').fill(name);
          await p.getByTestId('f23-new-label').fill(label);
          await p.getByTestId('f23-new-next').click();
          await p.getByTestId('f23-create').click();
          await p.waitForFunction(code => {
            const projects = JSON.parse(localStorage.getItem('airl.projects.v1') || '{}').projects || [];
            return projects.some(row => row.code === code) || document.querySelector('[data-testid="f23-create"]')?.disabled === true;
          }, code);
          assert.equal((await localRows()).length, 0, 'F23 wrote to the bootstrap store before storage was selected');
          assert.deepEqual(await remoteRows(), []);
          assert.equal(await p.evaluate(() => document.documentElement.dataset.store ?? null), null);
          const warning = storeMode === 'local' ? p.waitForEvent('console', message => message.type() === 'warning' &&
            message.text().startsWith("[failure] Your projects on the server did not open.")) : Promise.resolve();
          unblock();
          await Promise.all([warning, p.waitForFunction(code => document.querySelector('[data-testid="f23-code"]')?.value === code, code)]);
          assert.equal(await p.evaluate(() => document.documentElement.dataset.store), storeMode);
          await p.reload();
          await p.waitForFunction(code => document.querySelector('[data-testid="f23-code"]')?.value === code, code);
          const readout = await p.getByTestId('f23-code').evaluateAll((inputs, code) => inputs
            .filter(input => input.value === code && input.getClientRects().length)
            .map(input => {
              const pane = input.closest('[data-testid="f23"]');
              return [pane.querySelector('[data-testid="f23-name"]').value, pane.querySelector('[data-testid="f23-version"]').value];
            }), code);
          assert.ok(readout.length);
          for (const values of readout) assert.deepEqual(values, [name, label]);
          const rows = storeMode === 'remote' ? await remoteRows() : await localRows();
          assert.equal(rows.length, 1);
          assert.deepEqual(rows[0].cutoffs.map(cutoff => cutoff.label), [label]);
          assert.deepEqual(storeMode === 'remote' ? await localRows() : await remoteRows(), []);
          await pageFits(p);
          console.log(viewport.width, 'early F23 creation waited for', storeMode, 'storage and reloaded exactly one version');
        } finally {
          unblock();
          await p.unrouteAll({ behavior: 'wait' });
        }
      }
    }
    if (!selected || selected === 'settings') {
      await p.goto('/?settings=first#tab=settings');
      await p.getByTestId('settings-g-lang-id').click();
      await p.waitForFunction(() => document.documentElement.lang === 'id');
      await pageFits(p);
      await p.getByTestId('settings-g-lang-en').click();
      await p.waitForFunction(() => document.documentElement.lang === 'en');
      console.log(viewport.width, 'fresh account settings and locale passed');
    }

    if (!selected || selected === 'static') {
      await d.goto('/demo?r=23');
      await d.getByTestId('f23').getByTestId('tab-new').click();
      await d.getByTestId('f23-new-code').fill('LOCAL');
      await d.getByTestId('f23-new-name').fill('Local review plan');
      await d.getByTestId('f23-new-label').fill('Initial review');
      await d.getByTestId('f23-new-next').click();
      await d.getByTestId('f23-create').click();
      await d.waitForFunction(() => document.querySelector('[data-testid="f23-name"]')?.value === 'Local review plan');
      await d.reload();
      await d.waitForFunction(() => document.querySelector('[data-testid="f23-code"]')?.value === 'LOCAL');
      assert.equal(await d.getByTestId('f23-version').inputValue(), 'Initial review');
      await pageFits(d, [['[data-testid="f23-name"]', '[data-testid="f23-code"]'],
        ['[data-testid="f23-code"]', '[data-testid="f23-version"]']]);
      console.log(viewport.width, 'API-free F23 project and reload passed');
    }

    if (!selected || selected === 'review') {
      await p.goto('/?r=65');
      await p.getByTestId('f65-tab-web').click();
      await p.getByTestId('f65-client-mint').click();
      await p.getByTestId('f65-revoke').waitFor();
      const link = new URL(await p.getByTestId('f65-client-url').innerText());
      const token = link.hash.split('=')[1];
      const path = '/r/' + token;
      const thread = '/api/client-link/' + token + '/comments';
      await guest.call('GET', thread);
      await restart();
      await guest.call('GET', path);
      await g.goto(link.href);
      await g.getByRole('heading', { name: 'Comments' }).waitFor();
      assert.ok((await g.locator('table tbody tr').count()) > 0);
      await g.locator('#ct').fill('Guest review');
      await g.locator('#cadd').click();
      await g.getByText('Guest review', { exact: false }).waitFor();
      await restart();
      await g.reload();
      await g.getByText('Guest review', { exact: false }).waitFor();
      await pageFits(g, [['main>div', '#ct'], ['#ct', '#cadd']]);
      await p.getByTestId('f65-revoke').click();
      await p.getByText('Link revoked.', { exact: true }).waitFor();
      await restart();
      await guest.call('GET', path, undefined, 404);
      await guest.call('GET', thread, undefined, 404);
      await guest.call('POST', thread, { text: 'Late' }, 404);
      console.log(viewport.width, 'guest schedule, comment and revocation survived three server restarts');
    }

    if (!selected || selected === 'team' || selected === 'draft') {
      await p.goto('/?journey=1#tab=projects');
      await p.getByTestId('projects-start-blank').waitFor();
      await dismissOnboarding(p);
      await p.waitForFunction(() => document.documentElement.dataset.store === 'remote');
      await p.getByTestId('projects-start-blank').click();
      await p.getByTestId('version-picker-btn').waitFor();
      const index = JSON.parse((await director.call('GET', url + '/records/project/index')).data);
      const saved = index.projects.find((row) => row.code === 'NEW');
      const edition = saved.cutoffs[0];
      await director.call('PUT', url + '/projects/' + saved.id + '/access/' + editorId, {});
      if (!selected || selected === 'team') {
        const team = '/?r=74#p=NEW&tab=dash';
        await Promise.all([p.goto(team), q.goto(team)]);
        await Promise.all([p, q].map(page => page.getByTestId('f74-com-text').waitFor()));
        await p.getByTestId('f74-here-' + editorId).waitFor();
        await p.getByTestId('f74-com-text').fill('@planner check dates');
        await p.getByTestId('f74-com-post').click();
        await q.getByText('@planner check dates', { exact: true }).waitFor();
        await q.locator('[data-testid^="f74-com-reply-"]').first().click();
        await q.getByTestId('f74-com-text').fill('Dates checked');
        await q.getByTestId('f74-com-post').click();
        await p.getByText('Dates checked', { exact: true }).waitFor();
        const path = url + '/records/version/' + edition.id;
        const before = await planner.call('GET', path);
        await planner.call('PUT', path, { base: before.updatedAt, data: before.data });
        await p.getByTestId('f74-changed').waitFor();
        await pageFits(p, [['[data-testid="f74-com-text"]', '[data-testid="f74-com-post"]']]);
        await p.getByTestId('ws-close-F74').click();
        await p.getByTestId('f74').waitFor({ state: 'detached' });
        await q.goto('/?inbox=1#p=NEW&tab=dash&mode=simple');
        await q.getByTestId('desk-rail-inbox').waitFor();
        await dismissOnboarding(q);
        await q.getByTestId('desk-rail-inbox').click();
        await q.getByTestId('inbox-refresh-btn').click();
        await q.getByTestId('inbox-cat-mentions').click();
        await q.getByTestId('desk-item').filter({ hasText: 'check dates' }).first().waitFor();
        await pageFits(q);
        console.log(viewport.width, 'F74 deep link, presence, mention, reply, save warning and Inbox passed');
      }

      if (!selected || selected === 'draft') {
        await p.goto('/?recovery=1#p=NEW&tab=data');
        const duration = p.getByTestId('dur-A2');
        await duration.waitFor();
        await dismissOnboarding(p);
        const original = await duration.inputValue();
        const write = /\/records\/(scenario\/live\.|version\/)/;
        await p.route(write, route => route.request().method() === 'PUT'
          ? route.fulfill({ status: 200, json: { ignored: true } }) : route.continue());
        p.on('dialog', dialog => dialog.accept());
        async function edit(value, apply) {
          await duration.fill(value);
          await duration.blur();
          if (apply) await p.getByTestId('data-apply').click();
          await p.waitForFunction(([value, apply]) => Object.keys(localStorage).some(key => {
            if (!key.startsWith('airl.ws.F05.auto.account.')) return false;
            const saved = JSON.parse(localStorage.getItem(key));
            const activity = saved.draft?.activities.find(row => row.id === 'A2');
            const committed = JSON.parse(saved.project).activities.find(row => row.id === 'A2');
            return apply ? !saved.draft && String(committed?.dur) === value : String(activity?.dur) === value;
          }), [value, apply]);
        }
        const show = value => p.waitForFunction(value =>
          document.querySelector('[data-testid="dur-A2"]')?.value === value, value);
        const recover = p.getByTestId('draft-recovery-restore');
        const discard = p.getByTestId('draft-recovery-discard');
        const fitRecovery = () => pageFits(p, [
          ['[data-testid="draft-recovery"] span', '[data-testid="draft-recovery-restore"]'],
          ['[data-testid="draft-recovery-restore"]', '[data-testid="draft-recovery-discard"]'],
        ]);
        await edit('13', true);
        await p.reload();
        await recover.waitFor();
        await show(original);
        await fitRecovery();
        await recover.click();
        await show('13');
        await p.keyboard.press('Meta+z');
        await show(original);
        await edit('17', false);
        await p.reload();
        await recover.click();
        await show('17');
        await p.keyboard.press('Meta+z');
        await show(original);
        await edit('19', true);
        await p.reload();
        await discard.click();
        await discard.waitFor({ state: 'detached' });
        await p.reload();
        await show(original);
        assert.equal(await discard.count(), 0);
        const live = await director.call('GET', url + '/records/scenario/live.' + edition.id + '?optional=1');
        assert.equal(live.missing, true);
        await pageFits(p);
        console.log(viewport.width, 'unflushed draft restore, Undo, and discard passed');
      }
    }
    assert.deepEqual(errors, []);
    console.log(viewport.width, '0 console/page errors and 0 measured overlap or overflow');
  } catch (error) {
    for (const context of contexts) {
      for (const page of context.pages()) {
        console.log(await Promise.race([page.evaluate(() => ({
          feature: location.pathname, store: document.documentElement.dataset.store,
          headings: [...document.querySelectorAll('h1,h2')].slice(0, 8).map(element => element.textContent),
          panels: [...document.querySelectorAll('[data-testid]')].map(element => element.dataset.testid)
            .filter(id => /^(settings|planner-welcome|f23-msg|f74-team)/.test(id)).slice(0, 15),
          message: document.querySelector('[data-testid="f23-msg"]')?.textContent,
        })), pause(1500, 'Page did not respond to diagnostics', { ref: false })]));
      }
    }
    throw error;
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    srv.closeAllConnections();
    srv.close();
    await Promise.all(children.filter(child => child.exitCode === null && child.signalCode === null)
      .map(child => new Promise(resolve => { child.once('exit', resolve); child.kill(); })));
    await rm(dir, { recursive: true, force: true });
  }
}
