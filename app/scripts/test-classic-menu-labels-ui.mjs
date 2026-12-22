import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.UI_URL || 'http://localhost:33033';
const names = ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'AI Agents', 'Admin', 'Help'];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 2040, height: 939 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistDismissed: true })));
  await page.goto(new URL('/demo#tab=gantt&mode=p6', base).href);
  const bar = page.getByTestId('p6-bar');
  await bar.waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => true));

  const labels = await bar.locator(':scope > button:not(.solv)').evaluateAll(buttons => buttons.map(button => {
    const letter = button.querySelector('u');
    const range = document.createRange();
    const bounds = node => { range.selectNodeContents(node); return range.getBoundingClientRect(); };
    const underlined = bounds(letter);
    const gaps = [];
    if (letter.previousSibling?.textContent.trim()) gaps.push(underlined.left - bounds(letter.previousSibling).right);
    if (letter.nextSibling?.textContent.trim()) gaps.push(bounds(letter.nextSibling).left - underlined.right);
    return { label: button.textContent, gaps, decoration: getComputedStyle(letter).textDecorationLine };
  }));
  assert.deepEqual(labels.map(row => row.label), names);
  for (const { label, gaps, decoration } of labels) {
    assert.equal(decoration, 'underline', `${label} shortcut should stay underlined`);
    assert.ok(gaps.length && gaps.every(gap => Math.abs(gap) < 1), `${label}: unexpected gaps ${gaps.join(', ')} px`);
    assert.equal(await bar.getByRole('menuitem', { name: label, exact: true }).count(), 1, `${label} accessible name`);
  }

  const file = bar.getByRole('menuitem', { name: 'File', exact: true });
  const menu = page.getByTestId('p6-menu-file');
  await file.click();
  await menu.getByRole('menuitem', { name: /Open/ }).first().waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await page.keyboard.press('Alt+f');
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await page.locator('[data-screen="F07"] [role="row"] [data-gt-table][data-aid]').first().waitFor();
  assert.deepEqual(errors, []);
  if (process.env.MENU_PROOF) {
    const { x, y, height } = await bar.boundingBox();
    const help = await bar.getByRole('menuitem', { name: 'Help', exact: true }).boundingBox();
    await page.screenshot({ path: process.env.MENU_PROOF, clip: { x, y, width: help.x + help.width - x + 8, height } });
  }
  console.log('PASS: 9 unsplit Classic menu labels and exact accessible names; File click, Alt+F, Escape, and rendered Gantt data.');
} finally {
  await browser.close();
}
