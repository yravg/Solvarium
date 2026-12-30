import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const root = new URL('/', process.env.SOLVARIUM_PROPERTY_UI_URL || process.env.UI_URL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(root.hostname));
const executablePath = process.env.ASIDE_EXECUTABLE;
if (executablePath !== undefined) assert.ok(executablePath.endsWith('/Aside.app/Contents/MacOS/Aside'));
const browser = await chromium.launch({ executablePath });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const errors = [], api = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (m.type() === 'error' && m.text().includes('Maximum update depth exceeded')) errors.push(m.text());
  });
  p.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/')) api.push(new URL(r.url()).pathname); });
  const id = name => p.getByTestId(name);
  const auth = p.waitForResponse(r => new URL(r.url()).pathname === '/api/auth/me');
  await p.goto(root.href);
  const response = await auth;
  if (response.status() === 401 || response.status() === 200) {
    await p.waitForURL(u => u.pathname === '/login');
    assert.equal(await p.evaluate(() => !!window.__wsApp), false);
    assert.equal(await id('login-try-demo').getAttribute('href'), '/demo');
    await id('login-try-demo').click();
    console.log('Signed-out root → Login → Try the demo');
  } else {
    assert.ok([502,503,504].includes(response.status()), 'Expected signed-out account or offline development API');
    await p.waitForFunction(() => window.__wsApp?.state.ready);
    await p.goto(new URL('/demo', root).href);
    console.log('Offline development root → public demo');
  }
  await p.waitForURL(u => u.pathname === '/demo');
  await id('planner-welcome').waitFor();
  const count = api.length;
  const focused = async name => assert.ok(await id(name).evaluate(d => d.contains(document.activeElement)), name);
  await id('planner-welcome-dismiss').waitFor();
  await p.waitForFunction(() => document.activeElement.closest('[data-testid="planner-welcome"]'));
  await id('hdr-mode').evaluate(el => { el.focus(); el.click(); });
  await p.keyboard.press('Tab');
  assert.equal(await id('mode-pop').count(), 0, 'background picker opened behind Welcome');
  await focused('planner-welcome');
  await p.keyboard.press('Shift+Tab');
  await focused('planner-welcome');
  await id('planner-welcome-dismiss').click();
  await id('hdr-mode').click();
  await focused('mode-pop');
  await id('mode-pop').evaluate(el => el.ownerDocument.activeElement.blur());
  await focused('mode-pop');
  await id('hdr-mode').evaluate(el => el.focus());
  await focused('mode-pop');
  await p.keyboard.press('Escape');
  await id('mode-pop').waitFor({state:'detached'});
  await focused('hdr-mode');
  await p.goto(new URL('/demo#tab=data', root).href);
  const cells = p.locator('input[data-testid^="dur-"]');
  await cells.first().waitFor();
  const rows = () => p.evaluate(() => window.__wsApp.project.activities.map(a => [a.id,a.dur]));
  const before = await rows();
  assert.ok(before.length > 0); assert.equal(await cells.count(), before.length);
  await p.getByRole('button',{name:'+ Add activity', exact:true}).click();
  await id('data-apply').click();
  const added = await rows();
  assert.equal(added.length, before.length + 1);
  const cell = cells.first(), duration = Number(await cell.inputValue());
  await cell.fill(String(duration+1)); await cell.blur(); await id('data-apply').click();
  assert.equal((await rows())[0][1], duration+1);
  await p.keyboard.press('Control+z');
  await p.waitForFunction(expected => window.__wsApp.project.activities[0].dur === expected, duration);
  assert.deepEqual(await rows(), added);
  assert.equal(await cells.count(), added.length);
  const name = p.getByTestId('name-' + added[0][0]);
  const originalName = await name.inputValue();
  const rapidDraft = 'Rapid draft '.repeat(16).trim();
  const input = await p.context().newCDPSession(p);
  try {
    await name.selectText();
    for (const text of rapidDraft) await input.send('Input.insertText', { text });
    assert.equal(await name.inputValue(), rapidDraft, 'Rapid input reaches the uncommitted draft');
    await name.fill(originalName);
  } finally {
    await input.detach();
  }
  await name.focus();
  await name.pressSequentially('Grid edit '.repeat(24).trim());
  await name.press('Escape');
  assert.equal(await name.inputValue(), originalName, 'Escape restores the name after rapid typing');
  assert.deepEqual(await rows(), added, 'Keystrokes and cancellation preserve the schedule');
  assert.equal(api.length, count, 'demo must not contact account APIs');
  assert.deepEqual(errors, []);
  console.log('PASS Welcome, Mode, Add, Apply, edit, Undo, rapid typing, Escape and demo isolation');
} finally { await browser.close(); }
