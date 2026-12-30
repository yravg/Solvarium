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
  const child = spawn(join(repo, 'engine-rs/target/release/solvarium-server'), args, {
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
      return port;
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
    const port = !local && (path.startsWith('/api/') || path.startsWith('/r/')) ? api : front;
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
      assert.equal(r.status(), status, method + ' ' + path.split('/').slice(0, 3).join('/') + ' returned ' + r.status());
      return r.json().catch(() => null);
    }
    return { page, call };
  }
  try {
    api = await start([':memory:'], { APP_URL: baseURL }, children);
    front = await start(
      ['--dist', join(repo, 'app/dist')],
      { SCHEDMATE_DATA_DIR: dir, SCHEDMATE_FRONT_AUTH: 'accounts' },
      children,
    );
    const director = await session(),
      planner = await session(),
      viewer = await session(),
      guest = await session();
    const email = 'director@example.test',
      password = randomUUID() + 'Aa1';
    await director.call('POST', '/api/auth/signup', { email, password, name: 'Director', orgName: 'River' });
    await director.call('POST', '/api/auth/signout', {});
    await director.call('GET', '/api/auth/me', undefined, 401);
    await director.call('POST', '/api/auth/login', { email, password });
    const org = (await director.call('GET', '/api/auth/me')).orgs[0].id;
    const url = '/api/orgs/' + org;
    for (const [user, role, name] of [
      [planner, 'editor', 'Planner'],
      [viewer, 'viewer', 'Viewer'],
    ]) {
      const email = name.toLowerCase() + '@example.test';
      await user.call('POST', '/api/auth/signup', { email, password: randomUUID() + 'Aa1', name, orgName: 'Z ' + name });
      await user.page.addInitScript((id) => localStorage.setItem('airl.org.v1', String(id)), org);
      const inv = await director.call('POST', url + '/invites', { email, role });
      await user.call('POST', '/api/invites/accept', { token: inv.token });
      assert.equal((await user.call('GET', '/api/auth/me')).orgs.find((o) => o.id === org).role, role);
      await user.call('POST', url + '/invites', { email: 'other@example.test', role: 'editor' }, 403);
    }
    const project = 'RIV',
      record = url + '/records/project/' + project;
    const first = await director.call('PUT', record, { data: { name: 'River' } });
    for (const method of ['PUT', 'DELETE'])
      await viewer.call(method, record, method === 'PUT' ? { data: {} } : undefined, 403);
    await viewer.call('PUT', url + '/records/setting/team', { data: {} }, 403);
    await planner.call('PUT', record, { data: { name: 'Revised' }, base: first.updatedAt });
    await director.call('PUT', record, { data: { name: 'Stale' }, base: first.updatedAt }, 409);
    assert.equal((await director.call('GET', record)).data.name, 'Revised');
    for (const user of [planner, director]) await user.call('POST', url + '/presence', { project });
    assert.equal((await planner.call('GET', url + '/presence?project=RIV')).present.length, 2);
    const comment = await director.call('POST', url + '/comments', { project, body: '@planner please check' });
    const reply = await planner.call('POST', url + '/comments', { project, parentId: comment.id, body: 'Checked' });
    assert.equal(reply.parentId, comment.id);
    assert.ok(
      (await planner.call('GET', url + '/feed?project=RIV')).items.some((x) => x.id === comment.id && x.mentionsYou),
    );
    console.log(viewport.width, 'roles, stale write, presence, mention and reply passed');
    const p = director.page,
      v = viewer.page;
    await Promise.all([p.goto('/?r=65'), v.goto('/?r=217'), planner.page.goto('/?r=65')]);
    await v.getByTestId('chat-mode-select').first().waitFor();
    await v.waitForFunction(() => !document.querySelector('[data-testid="chat-mode-select"] option[value="edit"]'));
    assert.equal(await v.getByTestId('wq-save').count(), 0);
    await p.getByTestId('f65-tab-web').click();
    await p.getByTestId('f65-client-mint').click();
    await p.getByTestId('f65-revoke').waitFor();
    const link = new URL(await p.getByTestId('f65-client-url').innerText());
    assert.equal(link.origin, baseURL);
    const path = '/r/' + link.hash.split('=')[1];
    const thread = '/api/client-link/' + path.split('/').pop() + '/comments';
    const g = guest.page;
    await g.goto(link.href);
    await g.getByRole('heading', { name: 'Comments' }).waitFor();
    assert.ok((await g.locator('table tbody tr').count()) > 0);
    const overlap = await g.evaluate(() => {
      const rects = ['main>div', '#ct', '#cadd'].map((k) => document.querySelector(k).getBoundingClientRect());
      return (
        rects[0].bottom > rects[1].top ||
        rects[1].bottom > rects[2].top ||
        rects[1].right > innerWidth ||
        rects[2].right > innerWidth
      );
    });
    assert.equal(overlap, false);
    await g.locator('#ct').fill('Guest review');
    const posted = g.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/comments'));
    await g.locator('#cadd').click();
    assert.ok((await posted).ok());
    assert.equal((await director.call('GET', thread)).comments[0].text, 'Guest review');
    await p.getByTestId('f65-revoke').click();
    await p.getByText('Link revoked.', { exact: true }).waitFor();
    await guest.call('GET', path, undefined, 404);
    await guest.call('POST', thread, { text: 'Late' }, 404);
    if (viewport.width === 1440) {
      await p.getByTestId('ws-sb-theme').click();
      await p.evaluate(() => {
        localStorage.setItem(
          'schedmate.onboarding.local',
          JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }),
        );
        localStorage.setItem(
          'solv.plannerOnboarding.v1',
          JSON.stringify({
            role: 'p6',
            welcomeDismissed: true,
            checklistOpen: false,
            checklistMinimized: true,
            done: {},
            toursDone: {},
            updatedAt: new Date().toISOString(),
          }),
        );
      });
      const settings = '/?prefs=1#tab=settings';
      await p.goto(settings);
      await p.getByTestId('settings-g-lang-id').click();
      await p.getByTestId('ui-mode-new').last().click();
      const pref = async (lang, mode, theme) => {
        await p.getByTestId('settings-g-lang').waitFor();
        await p.waitForFunction(
          ([lang, mode, theme]) => {
            const d = document.documentElement;
            return d.lang === lang && d.dataset.uiMode === mode && d.dataset.theme === theme;
          },
          [lang, mode, theme],
        );
      };
      await p.reload();
      await pref('id', 'new', 'dark');
      const profile = p.context(),
        original = await profile.cookies();
      await p.goto('about:blank');
      await profile.clearCookies();
      await profile.addCookies(await planner.page.context().cookies());
      await p.goto(settings);
      await pref('en', 'old', 'light');
      await p.goto('about:blank');
      await profile.clearCookies();
      await profile.addCookies(original);
      await p.goto(settings);
      await pref('id', 'new', 'dark');
      console.log('Preferences survived reload and a second account in one profile');
      await p.getByTestId('settings-g-lang-en').click();
      await p.goto('/?journey=1#tab=projects');
      await p.waitForFunction(() => document.documentElement.dataset.store === 'remote');
      await p.getByTestId('projects-start-blank').click();
      const picker = p.getByTestId('version-picker-btn');
      await picker.waitFor();
      const firstVersion = await picker.innerText();
      const save = p.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/records/version/'));
      await p.getByTestId('project-header-save').click();
      assert.ok((await save).ok());
      await picker.click();
      await p.getByTestId('picker-new-update').click();
      await p.getByTestId('new-update-label').fill('Weekly review');
      await p.getByTestId('new-update-submit').click();
      await p.waitForFunction(() =>
        document.querySelector('[data-testid="version-picker-btn"]')?.innerText.includes('Weekly review'),
      );
      await p.reload();
      await picker.waitFor();
      assert.match(await picker.innerText(), /Weekly review/);
      await picker.click();
      const versions = p.locator('[data-testid^="ver-pick-"]');
      assert.equal(await versions.count(), 2);
      await versions.filter({ hasText: firstVersion.trim() }).click();
      await p.waitForFunction(
        (v) => document.querySelector('[data-testid="version-picker-btn"]')?.innerText.trim() === v,
        firstVersion.trim(),
      );
      console.log('Saved, reloaded and reopened the first version');
      await p.goto('/?journey=2#tab=projects');
      await p.getByTestId('pf-project-NEW').getByTestId('project-duplicate-NEW').click();
      await picker.waitFor();
      await p.waitForFunction(() => {
        const el = document.querySelector('[data-testid="version-picker-btn"]');
        return el && !el.title.startsWith('NEW · ');
      });
      const copy = (await picker.getAttribute('title')).split(' · ')[0];
      assert.notEqual(copy, 'NEW');
      await p.goto('/?journey=3#tab=projects');
      const other = await profile.newPage();
      other.on('pageerror', (e) => errors.push(e.name));
      other.on('console', (m) => {
        if (m.type() === 'error') errors.push('tab console error');
      });
      await other.goto('/?tabcheck=1#p=NEW&v=Weekly%20review&tab=data');
      await other.waitForFunction(() =>
        document.querySelector('[data-testid="version-picker-btn"]')?.innerText.includes('Weekly review'),
      );
      await other.reload();
      await other.waitForFunction(() =>
        document.querySelector('[data-testid="version-picker-btn"]')?.title.startsWith('NEW · '),
      );
      assert.equal((await picker.getAttribute('title')).split(' · ')[0], copy);
      await other.close();
      console.log('Separate project tabs stayed isolated');
      await p
        .getByTestId('pf-project-' + copy)
        .getByTestId('project-delete-' + copy)
        .click();
      const del = p.locator('.dialog button.danger');
      await p.getByLabel('Project code', { exact: true }).fill('WRONG');
      assert.ok(await del.isDisabled());
      await p.getByLabel('Project code', { exact: true }).fill(copy);
      await del.click();
      await p.getByTestId('pf-project-' + copy).waitFor({ state: 'detached' });
      await p.getByTestId('pf-project-NEW').waitFor();
      await p.reload();
      await p.getByTestId('pf-project-NEW').waitFor();
      assert.equal(await p.getByTestId('pf-project-' + copy).count(), 0);
      console.log('Duplicated and deleted only the copy after typed confirmation');
      const index = JSON.parse((await director.call('GET', url + '/records/project/index')).data);
      const saved = index.projects.find((r) => r.code === 'NEW');
      const edition = saved.cutoffs.find((c) => c.label === 'Weekly review');
      const editorId = (await planner.call('GET', '/api/auth/me')).user.id;
      await director.call('PUT', url + '/projects/' + saved.id + '/access/' + editorId, {});
      const team = '/?journey=4#p=NEW&v=Weekly%20review&tab=dash';
      const second = planner.page;
      for (const page of [p, second]) {
        await page.evaluate(() =>
          localStorage.setItem(
            'solv.plannerOnboarding.v1',
            JSON.stringify({
              role: 'p6',
              welcomeDismissed: true,
              checklistOpen: false,
              checklistMinimized: true,
              done: {},
              toursDone: {},
              updatedAt: new Date().toISOString(),
            }),
          ),
        );
        await page.goto(team);
        await page.waitForFunction(
          () =>
            document.documentElement.dataset.store === 'remote' &&
            document.querySelector('[data-testid="version-picker-btn"]')?.innerText.includes('Weekly review'),
        );
        await page.evaluate(() => {
          window.dispatchEvent(new CustomEvent('airl-ws-open', { detail: { id: 'F74', props: null } }));
        });
        await page.getByTestId('f74-com-text').waitFor();
      }
      await p.getByTestId('f74-here-' + editorId).waitFor();
      await p.getByTestId('f74-com-text').fill('@planner check dates');
      await p.getByTestId('f74-com-post').click();
      await second.getByText('@planner check dates', { exact: true }).first().waitFor();
      await second.locator('[data-testid^="f74-com-reply-"]').first().click();
      await second.getByTestId('f74-com-text').fill('Dates checked');
      await second.getByTestId('f74-com-post').click();
      await p.getByText('Dates checked', { exact: true }).first().waitFor();
      console.log('Live presence, comment and reply arrived');
      const path = url + '/records/version/' + edition.id;
      const before = await planner.call('GET', path);
      await planner.call('PUT', path, { base: before.updatedAt, data: before.data });
      await p.getByTestId('f74-changed').waitFor();
      console.log('Second user save warning arrived');
      await second.goto('/?inbox=1#p=NEW&v=Weekly%20review&tab=dash&mode=simple');
      await second.getByTestId('desk-rail-inbox').click();
      await second.getByTestId('inbox-refresh-btn').click();
      await second.getByTestId('inbox-cat-mentions').click();
      await second.getByTestId('desk-item').filter({ hasText: 'check dates' }).first().waitFor();
      console.log('Mention reached Inbox');
      const viewerId = (await viewer.call('GET', '/api/auth/me')).user.id;
      await director.call('PUT', url + '/projects/' + saved.id + '/access/' + viewerId, {});
      await v.evaluate(() =>
        localStorage.setItem(
          'solv.plannerOnboarding.v1',
          JSON.stringify({
            role: 'p6',
            welcomeDismissed: true,
            checklistOpen: false,
            checklistMinimized: true,
            done: {},
            toursDone: {},
            updatedAt: new Date().toISOString(),
          }),
        ),
      );
      assert.ok(
        JSON.parse((await viewer.call('GET', url + '/records/project/index')).data).projects.some((x) => x.code === 'NEW'),
      );
      await v.goto('/?view=1#p=NEW&tab=projects&mode=p6');
      await v.waitForFunction(() => document.documentElement.dataset.store === 'remote');
      await v.getByTestId('viewer-banner').waitFor();
      assert.ok(await v.getByTestId('project-header-save').isDisabled());
      await v.locator('[data-testid="pf-project-NEW"],[data-testid="project-card-NEW"]').first().waitFor();
      console.log('Viewer access limited');
      for (const action of ['delete', 'duplicate', 'share'])
        assert.equal(await v.getByTestId('project-' + action + '-NEW').count(), 0);
      const activity = { id: 'RECOVER', name: 'Recheck dates', dur: 6, preds: [], req: {}, cal: 'wd5', added: true };
      await planner.call('PUT', url + '/records/scenario/live.' + edition.id, {
        data: JSON.stringify({ rows: [activity] }),
      });
      await p.goto('/?restore=1#p=NEW&v=Weekly%20review&tab=data');
      await p.getByTestId('name-RECOVER').waitFor();
      await p.reload();
      await p.getByTestId('name-RECOVER').waitFor();
      assert.equal(await p.getByTestId('dur-RECOVER').evaluate((el) => el.value ?? el.textContent.trim()), '6');
      console.log('Unsaved shared activity survived reload');
    }
    for (const page of [p, v, g, planner.page])
      assert.equal(await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth)), 0);
    assert.deepEqual(errors, []);
    console.log(viewport.width, 'guest comment, revoke, no console/page errors or document overflow');
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    srv.closeAllConnections();
    srv.close();
    for (const child of children) child.kill();
    await rm(dir, { recursive: true, force: true });
  }
}
