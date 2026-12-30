// Home chat inline (owner feedback 2026-11-03, board https://claude.ai/artifact/UkHgrxVMht4frMH3W39jPR, docs/handoff/home-hub.md): the Home
// composer border meets WCAG 1.4.11 (3:1) in light and dark and turns accent on focus; a question sent on Home keeps the user on Home and the
// centre column shows the thread of the same Assist session (reply, proposal card with Accept, composer at the bottom); Back to Home shows the
// hub again with the session kept; Open in Assist shows the same turns; New chat starts a new session.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-thread-ui.mjs
import { chromium } from 'playwright';
import { ratio, darkFilter } from '../src/workspace/logic/a11y.js';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (dark = false) => {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript((d) => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); if (d) localStorage.setItem('airl.ws.F56.theme', JSON.stringify('dark')); } catch { /* none */ } }, dark);
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 20000 }).catch(() => {});
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();
const focused = (pg) => pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
const colours = (pg) => pg.evaluate(() => { // any CSS colour (color-mix gives color(srgb ...)) to #RRGGBB through one canvas pixel
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const hex = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#fff'; cv.fillRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return '#' + [...cv.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const box = document.querySelector('[data-testid=home-composer]'), cs = getComputedStyle(box);
  let el = box.parentElement, bg = 'rgb(255, 255, 255)';
  while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) { bg = c; break; } el = el.parentElement; }
  return { border: hex(cs.borderTopColor), raw: cs.borderTopColor, width: cs.borderTopWidth, style: cs.borderTopStyle, bg: hex(bg) };
});

// ---- HC1: the outline, light and dark (the dark theme is the root invert filter, so what shows is darkFilter of the computed colours)
for (const dark of [false, true]) {
  const { ctx, pg, errs } = await fresh(dark), t = dark ? 'dark' : 'light';
  const c = await colours(pg), border = c.border, bg = c.bg;
  const r = dark ? ratio(darkFilter(border), darkFilter(bg)) : ratio(border, bg);
  ok(c.style === 'solid' && parseFloat(c.width) >= 1, 'HC1 ' + t + ': the composer has a solid border (' + c.width + ' ' + c.style + ')');
  ok(r >= 3, 'HC1 ' + t + ': border ' + border + ' on ' + bg + ' is ' + r + ':1 (WCAG 1.4.11 needs 3:1)');
  if (!dark) {
    await pg.locator('[data-testid=home-cmp-text]').focus();
    const f = await colours(pg), acc = await pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    ok(f.border === acc.toUpperCase(), 'HC1: focus turns the border accent (' + f.border + ' vs ' + acc + ')');
    ok(ratio(f.border, bg) >= 3, 'HC1: the focus colour is 3:1 on the page too');
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- HC2: send stays on Home, the thread shows in the centre, Accept, Back to Home, Open in Assist, New chat
{
  const { ctx, pg, errs } = await fresh();
  ok(await count(pg, '[data-testid=home-thread]') === 0, 'HC2: before a send Home shows the hub, no thread');
  const Q = 'Add 10% to the duration of all #Piling activities';
  await pg.locator('[data-testid=home-cmp-text]').fill(Q); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=home-thread]', { timeout: 10000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'HC2: the send keeps the user on Home');
  ok(await count(pg, '[data-testid=home-thread]') === 1, 'HC2: the centre column shows the thread');
  const messageLog = pg.locator('[data-testid=home-thread] .home-thr-log[role=log]');
  await messageLog.waitFor();
  ok(await messageLog.count() === 1, 'C1: the messages have one log (polite live region)');
  ok(await count(pg, '[data-testid=home-greeting]') === 0 && await count(pg, '[data-testid=home-starts]') === 0, 'HC2: the hub (greeting, starts) gives way to the thread');
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(300);
  ok((await pg.locator('[data-testid=home-thread]').innerText()).includes(Q), 'HC2: the question is in the thread');
  const done = await pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs.filter(x => x.role === 'agent').pop(); return (m && m.steps || []).map(s => s.id + ':' + s.elapsedMs); });
  ok(done.length >= 3 && done[0].startsWith('read:') && done.some(s => s.startsWith('prop:')), 'LS2: the finished reply keeps the steps it really ran (' + done.join(',') + ')');
  ok(await count(pg, '[data-testid=insp-panel]') === 1, 'R1: Home keeps the right Inspector panel like every other tab');
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-open') === '0', 'R2: the Session rail starts closed');
  const replies = await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.role === 'agent').length);
  ok(replies >= 1 && await count(pg, '[data-testid=home-thread] .ag-msg') >= 2, 'HC2: the reply shows on Home (' + replies + ' agent turns)');
  ok(await count(pg, '[data-testid=home-thread] [data-testid=home-composer]') === 1, 'HC2: the composer sits under the thread');
  ok(await focused(pg) === 'home-cmp-text', 'C1: the focus stays in the composer after the send');
  const acc = pg.locator('[data-testid=home-thread] [data-testid=agent-accept]').first();
  ok(await acc.count() === 1, 'HC2: the proposal card with Accept is on Home');
  const rev0 = await pg.evaluate(() => window.__wsApp.state.editRev);
  if (await acc.count()) { await acc.click(); await pg.waitForTimeout(1200); }
  ok(await pg.evaluate(() => window.__wsApp.state.editRev) === rev0 + 1, 'HC2: Accept applies the proposal as one edit (editRev +1)');
  ok(await count(pg, '[data-testid=home-thread] [data-testid=agent-accept]') === 0, 'HC2: no Accept is left on the card');
  await pg.locator('[data-testid=home-cmp-text]').fill('/'); await pg.waitForTimeout(800);
  ok(await count(pg, '[data-testid=home-thread] .smod-slash-host') === 1, 'HC2: / opens the command list in the thread composer');
  await pg.locator('[data-testid=home-cmp-text]').fill('');
  const sid = await pg.evaluate(() => window.__wsApp.state.agent.sessionId), nMsgs = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=home-thread-back]').click(); await pg.waitForTimeout(400);
  ok(await count(pg, '[data-testid=home-thread]') === 0 && await count(pg, '[data-testid=home-greeting]') === 1, 'HC2: Back to Home shows the hub');
  ok(await pg.evaluate(() => window.__wsApp.state.agent.sessionId) === sid && await pg.evaluate(() => window.__wsApp.state.agent.msgs.length) === nMsgs, 'HC2: Back keeps the session and its turns');
  ok(await focused(pg) === 'home-cmp-text', 'C1: after Back the focus is in the composer');
  ok(await count(pg, '[data-testid=home-thread-resume]') === 1, 'HC2: the hub offers a way back into the thread');
  await pg.locator('[data-testid=home-thread-resume]').click(); await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=home-thread]') === 1, 'HC2: Resume shows the thread again');
  await pg.locator('[data-testid=home-thread-assist]').click(); await pg.waitForTimeout(1200);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'agent', 'HC2: Open in Assist opens Assist');
  ok((await pg.locator('body').innerText()).includes(Q), 'HC2: Assist shows the same turns');
  await pg.locator('[data-testid=hdr-group-home]').click();
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 10000 }).catch(() => {});
  if (!(await count(pg, '[data-testid=home-thread]'))) await pg.locator('[data-testid=home-thread-resume]').click().catch(() => {});
  await pg.locator('[data-testid=home-thread-new]').click(); await pg.waitForTimeout(400);
  ok(await count(pg, '[data-testid=home-thread]') === 0 && await pg.evaluate(() => window.__wsApp.state.agent.msgs.length) === 0, 'HC2: New chat starts an empty session and shows the hub');
  ok(await count(pg, '[data-testid=home-thread-resume]') === 0, 'HC2: an empty session offers no Resume');
  ok(await focused(pg) === 'home-cmp-text', 'C1: after New chat the focus is in the composer');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- B1: "create a schedule of a 3 storey building" opens the Schedule Builder with the description, model or not
{
  const { ctx, pg, errs } = await fresh();
  await pg.locator('[data-testid=home-cmp-text]').fill('Can you help me create schedule of 3 story building'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(400);
  const m = await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(x => x.role === 'agent').pop());
  ok(m && m.builder && m.builder.describe === 'Can you help me create schedule of 3 story building' && m.mode === 'rules', 'B1: the reply offers the Schedule Builder with the text, without asking the model (' + (m && m.mode) + ')');
  await pg.locator('[data-testid=home-thread] [data-testid=home-build-open]').click();
  await pg.waitForSelector("[data-testid=schedule-builder]", { timeout: 10000 }).catch(() => {});
  ok(await pg.evaluate(() => /3 story building/.test((document.querySelector("[data-testid=schedule-builder]") || {}).innerText || "")), 'B1: the builder opens with the description filled in');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- MB: the Home menu tabs carry colour icons and the menu panel collapses and expands (remembered)
{
  const { ctx, pg, errs } = await fresh();
  ok(await count(pg, '[data-testid=home-menubar] [role=tab] svg') >= 4, 'MB: the Home menu tabs carry icons');
  ok(await count(pg, '[data-testid^=home-panel-]') === 0, 'MB: the menu panel starts collapsed');
  await pg.locator('[data-testid=home-mt-file]').click(); await pg.waitForTimeout(200);
  ok(await count(pg, '[data-testid^=home-panel-]') === 1, 'MB: the menu panel shows');
  await pg.locator('[data-testid=home-mb-collapse]').click(); await pg.waitForTimeout(200);
  ok(await count(pg, '[data-testid^=home-panel-]') === 0 && await pg.locator('[data-testid=home-mb-collapse]').getAttribute('aria-expanded') === 'false', 'MB: collapse hides the panel (aria-expanded false)');
  await pg.reload(); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 }); await pg.waitForSelector('[data-testid=home-menubar]');
  ok(await count(pg, '[data-testid^=home-panel-]') === 0, 'MB: collapsed is remembered after a reload');
  await pg.locator('[data-testid=home-mt-conn]').click(); await pg.waitForTimeout(200);
  ok(await count(pg, '[data-testid=home-panel-conn]') === 1, 'MB: a tab click expands the panel on that tab');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- C2: a reply still running survives Back to Home; Stop still works there
{
  const { ctx, pg, errs } = await fresh();
  await pg.evaluate(() => { window.__wsApp.agentKnowledge = () => new Promise(() => {}); });
  await pg.locator('[data-testid=home-cmp-text]').fill('Tell me about the roof sequence'); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=home-thread]', { timeout: 10000 }).catch(() => {});
  await pg.waitForFunction(() => window.__wsApp.state.agent.busySteps.some(step => step.id === 'kb'));
  ok(await pg.evaluate(() => window.__wsApp.state.agent.busy), 'C2: the turn is still running');
  const live = await pg.evaluate(() => window.__wsApp.state.agent.busySteps.map(s => s.id));
  ok(live[0] === 'read' && live.includes('kb') && !live.includes('analyze'), 'LS1: the busy log shows the real steps so far (read, kb), not a template (' + live.join(',') + ')');
  const liveSteps = pg.getByTestId('home-thread').getByTestId('ag-steps-live');
  await liveSteps.waitFor();
  ok(await liveSteps.count() === 1 && /Looking in the knowledge base/.test(await liveSteps.innerText()), 'LS1: the thread shows the live knowledge-base step');
  await pg.locator('[data-testid=home-thread-back]').click(); await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=home-cmp-stop]') === 1, 'C2: on the hub the composer still offers Stop');
  await pg.locator('[data-testid=home-cmp-stop]').click(); await pg.waitForTimeout(800);
  const users = await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.role === 'user').length);
  ok(await pg.evaluate(() => !window.__wsApp.state.agent.busy) && users === 1, 'C2: Stop ends the turn, one question in the session (' + users + ')');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
