import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo#tab=gantt&mode=p6', process.env.UI_URL || 'http://127.0.0.1:5481');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false })));
  await page.goto(url.href, { waitUntil: 'networkidle' });
  const by = id => page.getByTestId(id);
  const first = selector => page.locator(selector).first();
  const row = first('[data-gt-table][data-aid]');
  const style = locator => locator.evaluate(el => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.color, s.borderBottomColor];
  });
  const presets = {
    'p6-default': ['rgb(255, 255, 255)', 'rgb(226, 231, 239)'],
    'print-hc': ['rgb(255, 255, 255)', 'rgb(229, 231, 235)'],
    ocean: ['rgb(244, 249, 253)', 'rgb(220, 234, 247)'],
    sand: ['rgb(252, 249, 242)', 'rgb(239, 230, 213)'],
    'dark-slate': ['rgb(15, 23, 42)', 'rgb(30, 41, 59)'],
  };
  const header = first('[role="columnheader"]');
  const summary = first('[data-testid="gt-sum-row"] [data-gt-table]');
  const theme = async id => {
    await by('gantt-p6-theme-btn').click();
    assert.match(await by('gantt-visual-switcher').innerText(), /Activity Table/i);
    await by('gt-vis-theme-' + id).click();
    await page.keyboard.press('Escape');
    await page.mouse.move(0, 0);
    await page.locator(`html[data-gantt-theme="${id}"]`).waitFor();
  };
  await row.waitFor();
  for (const skin of ['classic', 'modern']) {
    await by('gantt-p6-skin-' + skin).click();
    await page.locator(`[data-screen="F07"][data-p6-skin="${skin}"]`).waitFor();
    for (const [id, [paper, head]] of Object.entries(presets)) {
      await theme(id);
      const [bg, ink, edge] = await style(row);
      const [chart] = await style(by('gantt-chart-bg'));
      console.log(skin, id, bg, ink, edge, chart, (await style(header))[0]);
      assert.equal(chart, paper);
      assert.equal(bg, paper);
      assert.equal(edge, (await style(first('[data-gt-chart][data-aid]')))[2]);
      assert.equal(ink, (await style(first('[data-ckey="name"]')))[1]);
      if (id === 'dark-slate') {
        assert.equal(ink, 'rgb(226, 232, 240)');
        assert.equal(edge, 'rgb(51, 65, 85)');
        assert.notEqual((await style(first('[data-testid="gt-cell-tf"]')))[1], ink);
        assert.ok(await first('[data-gt-chart][data-aid] > div:visible').isVisible());
      }
      assert.equal((await style(header))[0], head);
      assert.equal((await style(by('gantt-scale')))[0], head);
      assert.notEqual((await style(summary))[0], paper);
    }
  }
  await row.click();
  const selected = first('[aria-selected="true"] > [data-gt-table]');
  await selected.waitFor();
  const [dark, darkHead] = presets['dark-slate'];
  const [selection, selectedInk] = await style(selected);
  assert.notEqual(selection, dark);
  assert.equal(selectedInk, 'rgb(226, 232, 240)');
  assert.notEqual((await style(first('[aria-selected="true"] > [data-gt-chart]')))[0], 'rgba(0, 0, 0, 0)');
  if (process.env.GANTT_PROOF_DIR) await by('gantt-scroll').screenshot({ path: process.env.GANTT_PROOF_DIR + '/native-dark.png' });
  await by('p6bp-mode-table').click();
  assert.equal((await style(first('.native-schedule th')))[0], darkHead);
  assert.equal((await style(first('.native-schedule tr[data-selected] td')))[0], selection);
  assert.equal((await style(first('.native-schedule td input')))[1], selectedInk);
  await by('p6bp-mode-gantt').click();
  assert.equal((await style(by('p6bp-gantt-pane')))[0], dark);
  assert.equal((await style(first('.schedule-dock-head')))[0], darkHead);
  assert.ok(await first('[data-testid^="p6bp-gantt-bar-"]').isVisible());
  await page.goto(new URL('/demo#tab=data&mode=p6',url).href);
  await by('data-scroll').waitFor();
  assert.equal((await style(by('data-scroll')))[0], dark);
  assert.equal((await style(first('.dta-sheet th')))[0], darkHead);
  assert.equal((await style(first('.dta-sheet tr[data-selected] td')))[0], selection);
  assert.equal((await style(first('.dta-sheet tr:not([data-selected]) td')))[0], dark);
  const input = first('.dta-sheet tr:not([data-selected]) td input');
  await input.focus();
  await page.waitForFunction(expected => {
    const focused = document.activeElement;
    return focused?.matches('.dta-sheet input') && getComputedStyle(focused).backgroundColor === expected;
  }, selection);
  assert.deepEqual((await style(input)).slice(0,2), [selection, selectedInk]);
  if (process.env.GANTT_PROOF_DIR) await by('data-scroll').screenshot({ path: process.env.GANTT_PROOF_DIR + '/native-data.png' });
  await page.goto(new URL('/ws-harness.html?f=none',url).href);
  await page.waitForFunction(() => window.__wsApp?.state.ready);
  await page.evaluate(async () => {
    const { getPanels } = await import('/src/workspace/logic/panels.js');
    getPanels().patch('header',{ mode:'p6' });
    window.__wsApp.setState({ tab:'gantt', gantt:{ ganttTheme:'dark-slate', p6Skin:'classic' } });
  });
  const group = first('[data-wbs-lvl] [data-gt-table]');
  await group.waitFor();
  assert.notEqual((await style(group))[0],dark);
  assert.equal((await style(group.locator('span:not(.p6c-tree)').first()))[1], 'rgb(241, 245, 249)');
  if (process.env.GANTT_PROOF_DIR) {
    await page.locator('[data-ws-harness]').evaluate(el => { el.style.display = 'none'; });
    await by('gantt-scroll').screenshot({ path: process.env.GANTT_PROOF_DIR + '/native-wbs.png' });
  }
  await page.evaluate(async () => {
    const { getPanels } = await import('/src/workspace/logic/panels.js');
    getPanels().patch('header',{ mode:'solvarium' });
  });
  await page.locator('html:not([data-gantt-theme])').waitFor();
  assert.equal(await by('gantt-p6-theme-btn').count(),0);
  assert.equal((await style(row))[0], 'rgb(255, 255, 255)');
  assert.deepEqual(errors, []);
  console.log('PASS: native theme, selection, dock, Data, grouped WBS and non-P6 defaults');
} finally { await browser.close(); }
