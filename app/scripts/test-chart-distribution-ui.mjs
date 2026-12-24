import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url)), dir = process.env.SHOT_DIR;
const port = Number(process.env.UI_PORT || 38512);
const server = await createServer({ root, server: { port, strictPort: true }, logLevel: 'error', plugins: [{
  name: 'distribution-fixture', enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/scripts/dash-forms/harness.jsx')) return;
    return source + `
      import { setLocale, loadTable } from '../../src/i18n/index.js';
      import { flushSync } from 'react-dom';
      const target = document.createElement('div');
      document.body.prepend(target);
      const mount = createRoot(target);
      window.fixture = async ({w, h, pts, position, mode, locale, title}) => {
        await loadTable(locale || 'en');
        setLocale(locale || 'en');
        const desc = { title: 'Risk', options: {}, form: 'distribution', format: {legend:{position}, axes:{y:{title}}} };
        document.activeElement.blur();
        window.selection = null;
        flushSync(() => mount.render(<div className="dshb" style={{...tokensOf({...look, mode}), width:w, padding:0}}>
          <Chart box={{w,h}} desc={desc} res={{...sampleResult('distribution'), series:[{name:'Runs',pts}]}}
            onMark={m => {window.selection=m;}} />
        </div>));
        return target.querySelector('svg').getAttribute('aria-label');
      };
      target.id='fixture';`;
  },
}] });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://localhost:${port}/scripts/dash-forms/harness.html?group=F11`);
  const tile = page.getByTestId('tile-distribution');
  await tile.locator('svg').waitFor();
  if (dir) {
    await mkdir(dir, { recursive: true });
    await tile.screenshot({ path: join(dir, 'after.png') });
  }
  const chart = page.locator('#fixture svg');
  const bins = (n, peak) => Array.from({length:n}, (_,t) => ({ t, label:'Week ' + t + ' · 工程进度', v:t === peak ? 10000 : 1 }));
  const curve = [10, 50, 80, 100].map(t => ({ t, label:'P' + t, v:1000 + t }));
  const cases = [
    {w:480,h:210,pts:bins(80,40),position:'top',locale:'id',expected:'Week 40'},
    {w:320,h:175,pts:bins(80,0),position:'right',mode:'dark',expected:'Week 0'},
    {w:260,h:145,pts:bins(80,79),position:'bottom',expected:'Week 79'},
    {w:160,h:90,pts:bins(30,29),position:'top',expected:'Week 29'},
    {w:540,h:248,pts:curve,position:'hidden',title:'Frequency',expected:'1,050',p80:'1,080'},
    {w:340,h:180,pts:[{t:1,v:50,label:'A'},{t:2,v:50,label:'B'}],position:'right',expected:'A',p80:'B'},
  ];
  for (const c of cases) {
    const label = await page.evaluate(data => window.fixture(data), { mode:'light', ...c });
    assert.ok(label.includes('P50 ' + c.expected) && label.includes('P80 ' + (c.p80 || c.expected)), label);
    assert.equal(await chart.locator('.bar').count(), c.pts.length);
    if (c.locale) assert.match(await chart.locator('.lg').last().textContent(), /kumulatif/i);
    if (c.title) assert.equal(await chart.getByText(c.title).count(), 1);
    const problems = await chart.evaluate(svg => {
      const rect = el => el.getBoundingClientRect(), box = rect(svg), all = s => [...svg.querySelectorAll(s)];
      const overlap = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const tags = all('.dist-tag').map(rect), curve = svg.querySelector('.dist-cdf'), bad = [];
      if (tags.length !== 2 || overlap(...tags)) bad.push('tag collision');
      for (const el of all('text,.dist-tag,.dist-point')) {
        const r = rect(el);
        if (r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom) bad.push('overflow: ' + el.textContent);
        if (!el.closest('.dist-tag') && tags.some(t => overlap(t,r))) bad.push('tag over ' + el.textContent);
      }
      if (all('.dist-tag tspan').some(t => t.textContent === '…')) bad.push('empty value');
      if (tags.some(t => t.bottom >= rect(curve).top)) bad.push('tag on curve');
      for (const point of all('.dist-point')) {
        const p = point.getBBox(), x = p.x + p.width / 2, y = p.y + p.height / 2;
        let lo = 0, hi = curve.getTotalLength();
        for (let i=0;i<24;i++) {
          const mid = (lo + hi) / 2;
          if (curve.getPointAtLength(mid).y > y) lo = mid; else hi = mid;
        }
        if (Math.abs(curve.getPointAtLength(hi).x - x) > 0.6) bad.push('marker off CDF');
      }
      return bad;
    });
    assert.deepEqual(problems, [], c.w + 'px: ' + problems.join(', '));
    if (dir) await chart.screenshot({path:join(dir, `dist-${c.w}.png`)});
    await chart.locator('.dshb-hit').first().press('Enter');
    assert.deepEqual(await page.evaluate(() => window.selection), {label: c.pts === curve ? '1010' : c.pts[0].label});
    console.log('PASS', c.w, c.position, label);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
