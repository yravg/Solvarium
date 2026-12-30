import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { viewerHtml } from '../src/workspace/logic/publish.ts';

const project = { name: 'Handover', activities: [{ id: 'A', name: 'Work', dur: 5 }, { id: 'B', name: 'Close', dur: 0, preds: [{ id: 'A' }] }] };
const cpm = { ES: { A: 0, B: 5 }, EF: { A: 5, B: 5 }, TF: { A: 0, B: 0 }, critical: ['A','B'], makespan: 5 };
const html = viewerHtml({ project, cpm, startISO: '2026-01-26' }, { dataDay: 0 });
const browser = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
try {
  const page = await browser.newPage();
  for (const [width,height] of [[1440,900],[1280,800],[1920,1080],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.setContent(html);
    const open = name => page.getByRole('tab', {name, exact:true}).click();
    await open('Gantt');
    const svg = page.locator('#gantt svg').first();
    assert.equal(await svg.getByText('2026-01-30', {exact:true}).count(), 3);
    assert.ok(await svg.getByText('Data date 2026-01-26').isVisible());
    const endpoint = await svg.evaluate(el => {
      const path = el.querySelector('path[marker-end]');
      const pt = path.getPointAtLength(path.getTotalLength());
      const box = el.querySelector('rect[transform^="rotate(45"]').getBoundingClientRect();
      const end = pt.matrixTransform(path.getScreenCTM());
      return Math.hypot(end.x - box.x - box.width/2, end.y - box.y - box.height/2);
    });
    assert.ok(endpoint < 0.1, String(endpoint));
    if (process.env.SHOT_DIR) await page.screenshot({path: process.env.SHOT_DIR + '/handover-' + width + '.png'});
    await open('Table');
    await page.getByRole('searchbox').fill('Close');
    assert.equal(await page.locator('#tbl tbody tr:visible').count(), 1);
    assert.equal(await page.locator('#tbl tbody tr:visible').getByText('2026-01-30').count(), 2);
    await open('Dashboard');
    assert.ok(await page.locator('#dash').getByText('2026-01-30').isVisible());
    console.log(width, 'Gantt, closing row, dashboard, data date and connector passed');
  }
} finally { await browser.close(); }
