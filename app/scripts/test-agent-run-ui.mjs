// Browser check of the chat shell agent run (CH18-CH20) on its harness (scripts/agent-run-harness.html, real AgentRun through the real
// agentRunProps wiring on hand-made agent view values). Needs a dev server:
//   npx vite --port 33155 --host 127.0.0.1 --strictPort   then   UI_URL=http://127.0.0.1:33155 node scripts/test-agent-run-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE + '/scripts/agent-run-harness.html');
await page.waitForSelector('[data-case=pending] [data-testid=agent-run]', { timeout: 60000 });
const calls = () => page.evaluate(() => JSON.stringify(window.__calls.splice(0)));
const C = (id) => page.locator(`[data-case=${id}]`);

console.log('waiting for you (CH19 approval, CH20 summary and diff)');
ok(await C('pending').locator('[data-testid=agr-head]').innerText() === 'waiting for you', 'header label: waiting for you');
ok(await C('pending').locator('[data-testid=agr-summary]').isVisible(), 'change summary shown before Accept');
const sum = await C('pending').locator('[data-testid=agr-summary]').innerText();
ok(/120d to 122d \(\+2d\)/.test(sum) && /2 changes in 2 activities/.test(sum), 'summary rows: duration 120d to 122d (+2d), 2 changes in 2 activities');
const diff = C('pending').locator('[data-testid=agr-diff]');
ok(await diff.locator('del').first().innerText() === '10d' && await diff.locator('ins').first().innerText() === '12d', 'diff: old value struck, new value inserted');
ok(await C('pending').locator('.agr-risk').innerText() === 'Medium impact', 'impact chip: Medium impact (finish later)');
const fs = await C('pending').locator('[data-testid=agr-approval] h3').evaluate(e => getComputedStyle(e).fontSize + ' ' + getComputedStyle(e).fontWeight);
ok(fs === '14px 600', 'approval title 14px / 600 as the board (' + fs + ')');
await C('pending').locator('[data-testid=agr-approval]').focus();
await page.keyboard.press('Escape');
ok(await calls() === JSON.stringify([['decide', 2, false]]), 'Esc on the focused card rejects through onAgentDecide(t, false)');
await page.keyboard.press('Enter');
ok(await calls() === JSON.stringify([['decide', 2, true]]), 'Enter accepts through onAgentDecide(t, true)');
await C('pending').locator('[data-testid=agent-accept]').click();
ok(await calls() === JSON.stringify([['decide', 2, true]]), 'the Accept button: the same call, nothing else');
await C('pending').locator('[role=switch]').click();
ok(await calls() === JSON.stringify([['apply', 'auto']]), 'the auto-apply switch sets the existing apply mode');

console.log('tools, thinking, trace, answer (CH18, CH20)');
await C('pending').locator('[data-testid=agr-think]').click();
ok(await C('pending').locator('.agr-tl li').count() === 3, 'thinking fold opens to the 3 steps that ran');
ok(await C('pending').locator('.agr-src').count() === 4, 'source chips: 3 plus "+1 more"');
await C('pending').locator('[data-testid=agr-tool-row]').click();
const tool = await C('pending').locator('[data-testid=agr-tool]').innerText();
ok(/"applied": false/.test(tool) && /Gate: edit is T1 and a model may go up to T1\. Allowed\./.test(tool), 'tool card: output says applied false, gate line from tiers.js');
await C('pending').locator('[data-testid=agr-trace-toggle]').click();
ok(await C('pending').locator('.agr-r').count() === 4, 'trace: run span + 3 step spans');
ok(await C('pending').locator('.agr-r .slow').count() === 1, 'one span tagged slowest');
await C('pending').locator('.agr-r').nth(2).click();
ok(await C('pending').locator('.agr-dp').isVisible(), 'a span opens its detail');
await C('pending').locator('[data-testid=agr-src]').hover();
ok(await C('pending').locator('[data-testid=agr-src-preview]').innerText().then(t => /A14 Piling · duration/.test(t)), 'hovering a source chip shows its source line');
await C('pending').locator('[data-testid=agr-src]').click();
await C('pending').locator('.agr-fl button').click();
await C('pending').getByRole('button', { name: 'Helpful', exact: true }).click();
ok(await calls() === JSON.stringify([['num', 'A14 Piling · duration'], ['send', 'What if I delay only Slab?'], ['feedback', 2, 'up']]), 'source click, follow-up and thumbs map to the existing handlers');

console.log('accepted, rejected');
ok(await C('accepted').locator('[data-testid=agr-head]').innerText() === 'done', 'accepted: header done');
ok(await C('accepted').locator('[data-testid=agr-diff] del').first().isHidden(), 'applied diff shows only the new value');
ok(!(await C('accepted').locator('[data-testid=agent-accept]').count()), 'no Accept left after Accept');
await C('accepted').locator('[data-testid=agr-undo]').click();
ok(await calls() === JSON.stringify([['undo']]), 'one Undo for the whole proposal');
ok(/Nothing changed/.test(await C('rejected').locator('[data-testid=agr-resolved]').innerText()), 'rejected: one row, nothing changed');
ok(!(await C('rejected').locator('[data-testid=agr-undo]').count()), 'rejected: no Undo');

console.log('plan (Ask first)');
ok(await C('plan').locator('[data-testid=agr-head]').innerText() === 'plan ready', 'header: plan ready');
await C('plan').locator('[data-testid=agr-plan]').focus();
await page.keyboard.press('Enter');
ok(await calls() === JSON.stringify([['runplan', 'Level resources']]), 'Enter on the plan runs it through the host');

console.log('live run, notes and Stop (CHS-501, 502, 509)');
ok(await C('live').locator('[data-testid=agr-head]').innerText() === 'working', 'header: working');
ok(await C('live').locator('[role=status]').innerText() === 'Step 2 of 2: Answering from the schedule', 'live region names the running step');
ok(await C('live').locator('[data-testid=agr-step][data-state=running]').count() === 1, 'one running step');
await C('live').locator('[data-testid=agr-note-input]').fill('Keep A14 where it is');
await C('live').locator('[data-testid=agr-note-input]').press('Enter');
ok(/Queued for when this run ends · 1/i.test(await C('live').locator('[data-testid=agr-steer]').innerText()), 'the note is queued above the box');
ok(await calls() === '[]', 'nothing is sent while the run runs');
await C('live').locator('[data-testid=agr-apply-now]').click();
await page.waitForTimeout(100);
ok(await calls() === JSON.stringify([['stop'], ['send', 'Keep A14 where it is']]), 'Apply now: Stop, then the note is sent as the next message');
ok(await C('live').locator('[data-testid=agr-head]').innerText() === 'stopped', 'header: stopped');
const st = await C('live').locator('[data-testid=agr-step]').evaluateAll(x => x.map(e => e.dataset.state).join());
ok(st === 'done,stopped', 'finished steps stay after Stop (' + st + ')');

console.log('autonomy dial (CHS-514)');
ok(await C('dial').locator('[role=radio][aria-checked=true]').innerText() === 'Propose and accept', 'the dial shows the current apply mode');
ok(await C('dial').locator('[role=radio]').first().isDisabled(), 'Ask first is off until a host runs it');
await C('dial').getByRole('radio', { name: 'Auto-apply small' }).click();
ok(await calls() === JSON.stringify([['apply', 'auto']]), 'Auto-apply small sets the existing auto mode');
ok(await C('dial').locator('.agr-rk').allInnerTexts().then(x => x.join() === 'Allowed,Allowed,Asks you,Always asks,Blocked'), 'tier rows: Allowed, Allowed, Asks you, Always asks, Blocked');

await page.emulateMedia({ reducedMotion: 'reduce' });
ok(await C('pending').locator('.agr-card').first().evaluate(e => getComputedStyle(e).animationName) === 'none', 'Reduce Motion: no animation');
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
