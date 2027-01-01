import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
import * as E from '../src/engine/engine.js';
import { blankProject, serializeProject } from '../src/projects/store.ts';

const matrix = JSON.parse(
  readFileSync(new URL('../../engine-rs/crates/solvarium-p6-cpm/tests/matrix.json', import.meta.url)),
);
const cases = matrix.cases.filter((row) => row.name.startsWith('UI ') || row.name.startsWith('Weekend '));
assert.equal(cases.length, 5);
const date = (t) => new Date(Date.UTC(2024, 6, 15) + t * 60000).toISOString().slice(8, 10) + '-Jul-24';
const server = await preview({ build: { outDir: process.env.SOLV_CPM_PREVIEW_DIST || 'dist' }, preview: { host: '127.0.0.1', port: Number(process.env.SOLV_CPM_PREVIEW_PORT || 43729), strictPort: true } });
const origin = server.resolvedUrls.local[0];
const errors = [];
const browser = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
try {
  for (const engine of ['js', 'wasm'])
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ])
      for (const row of cases) {
        const p = await browser.newPage({ viewport: { width, height } });
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        const project = blankProject(E);
        project.name = 'Matrix';
        project.activities = row.tasks.map((t, i) => ({
          id: 'CP' + (i + 1),
          name: 'Task ' + (i + 1),
          dur: t.dur / 480,
          req: {},
          cal: 'wd5',
          kind: t.type === 'loe' ? 'LOE' : undefined,
          preds: row.links
            .filter((l) => l.to === i)
            .map((l) => ({ id: 'CP' + (l.from + 1), type: l.type, lag: l.lag / 480 })),
        }));
        project.ext = { F19: { p6: { multiPath: row.name !== 'Weekend 24hr', ...row.options } } };
        await p.addInitScript(
          (payload) => {
            const k = 'airl.projects.v1';
            localStorage[k] = JSON.stringify({
              seq: 3,
              projects: [
                {
                  id: 1,
                  code: 'CPM',
                  kind: 'my',
                  name: 'Matrix',
                  cutoffs: [{ id: 2, label: 'Baseline', cutoff_date: '2024-07-15', ver: 1 }],
                },
              ],
              audit: [],
            });
            localStorage[k + '.p.2'] = JSON.stringify(payload);
            localStorage[k + '.session'] = JSON.stringify({ project_id: 1, cutoff_id: 2, seen: Date.now() });
            localStorage['solv.plannerOnboarding.v1'] = JSON.stringify({
              welcomeDismissed: true,
              checklistOpen: false,
            });
          },
          { project: serializeProject(project), startDate: '2024-07-15' },
        );
        const route = new URL('/demo', origin);
        route.searchParams.set('engine', engine);
        route.hash = 'p=CPM&v=Baseline&tab=gantt';
        const response = await p.goto(route.href, { waitUntil: 'domcontentloaded' });
        assert.ok(response?.ok(), `Matrix preview returned ${response?.status()} at ${route.href}`);
        try {
          await p.getByTestId('gt-row-CP2').waitFor({ state: 'attached' });
        } catch (error) {
          const boot = await p.evaluate(() => ({
            url: location.href,
            storage: document.documentElement.dataset.store,
            title: document.title,
            headline: document.body.innerText.slice(0, 260),
            workspace: !!document.querySelector('[data-testid="ws-host"]'),
            welcome: !!document.querySelector('[data-testid="planner-welcome"]'),
            login: !!document.querySelector('[data-testid="login-gate"]'),
            rows: [...document.querySelectorAll('[data-testid^="gt-row-"]')].slice(0, 8)
              .map(el => el.getAttribute('data-testid')),
          }));
          throw new Error(`Matrix boot failed for ${engine} ${width}x${height} ${row.name}: ${JSON.stringify({ ...boot, errors })}`, { cause: error });
        }
        if (engine === 'wasm') {
          await p.waitForFunction(() =>
            performance
              .getEntriesByType('resource')
              .some((r) => r.name.includes('solvarium_wasm_bg-') && r.name.endsWith('.wasm') && r.responseEnd > 0),
          );
        }
        await p.keyboard.press('F9');
        await p.getByTestId('f10-dg-row-CP2').waitFor();
        const { ES, EF, TF } = row.expect;
        for (let i = 0; i < row.tasks.length; i++) {
          const id = 'CP' + (i + 1),
            report = p.getByTestId('f10-dg-row-' + id),
            grid = p.getByTestId('gt-row-' + id);
          const cells = await report.locator('td').allTextContents();
          assert.deepEqual(cells.slice(3, 5), [date(ES[i]), date(EF[i])], row.name);
          assert.equal(cells[7], TF[i] / 480 + 'd');
          assert.equal(await report.locator('.c4-chip.bad').count(), Number(TF[i] === 0));
          for (const [key, value] of [
            ['sd', date(ES[i])],
            ['fd', date(EF[i])],
            ['tf', TF[i] / 480 + 'wd'],
          ])
            assert.equal(await grid.getByTestId('gt-cell-' + key).textContent(), value);
          const color = await grid.locator('[data-ckey=id]').evaluate((e) => getComputedStyle(e).color);
          assert.equal(color === 'rgb(194, 65, 12)', TF[i] === 0);
          await report.locator('td').last().scrollIntoViewIfNeeded();
          assert.ok(
            await report.evaluate((tr) => {
              const cells = [...tr.cells].map((c) => c.getBoundingClientRect());
              return (
                cells.every((r, i) => r.width > 0 && (!i || cells[i - 1].right <= r.left + 0.5)) &&
                cells.at(-1).right <= innerWidth + 1 &&
                document.documentElement.scrollWidth <= innerWidth
              );
            }),
            'F10 cell overlap or page overflow',
          );
        }
        const bounds = await p
          .locator('[data-testid^=f10-dg-row-CP]')
          .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().toJSON()));
        assert.equal(bounds.length, row.tasks.length);
        assert.ok(bounds.every((r, i) => !i || bounds[i - 1].bottom <= r.top + 0.5));
        await p.close();
        assert.deepEqual(errors, []);
        console.log('PASS', engine, width, height, row.name);
      }
} finally {
  await browser.close();
  server.httpServer.close();
}
assert.deepEqual(errors, []);
