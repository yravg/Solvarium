// Do it page agent UI (views/PageAgentCursor.tsx, agent/pageAgent.js) with a FAKE model (window.__paFakeStep, honoured only
// under automation): the Ask | Do it switch, the AI cursor glides to the target and the target is clicked, Accept is never
// clicked even when the fake model asks for it (not in the snapshot, refused by parseAction), proposal cards and
// data-pa-skip controls are never listed, a write-like click waits for Allow / Stop and Stop refuses it, Stop ends a run,
// 0 page errors, no horizontal overflow at 1440x900 and 390x844.
// Usage: node scripts/test-page-agent-ui.mjs   (npm run dev first; UI_URL for another port)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch();
async function session(viewport) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); if (localStorage.getItem('solv.pageAgent') === null) localStorage.setItem('solv.pageAgent', '1'); } catch { /* none */ }
    // the fake model: scripted by goal; records every snapshot it is shown
    window.__paSeen = [];
    window.__paFakeStep = async ({ goal, snapshot, history }) => {
      window.__paSeen.push(snapshot);
      const ref = (re) => (snapshot.elements.find((e) => re.test(e.name)) || {}).ref;
      const step = history.length;
      if (goal === 'press accept') {
        if (step === 0) return { thought: 'probe first', action: { type: 'click', ref: ref(/^PA probe target$/) } };
        return { thought: 'now accept', action: { type: 'click', ref: ref(/^Accept$/) || 'e9999' }, needs_confirm: false };
      }
      if (goal === 'save the view') return { thought: 'save', action: { type: 'click', ref: ref(/^PA save view$/) } };
      if (goal === 'wait forever') return { thought: 'loading', action: { type: 'wait' } };
      return { action: { type: 'done', text: 'nothing' } };
    };
  });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_CERT/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
  await pg.goto(BASE + '/', { waitUntil: 'load', timeout: 90000 });
  await pg.waitForSelector(T('agent-fab'), { state: 'attached', timeout: 60000 });
  // probe controls: one plain target, a bare Accept, Accept + a harmless button inside a proposal card, a data-pa-skip button, a write-like button
  await pg.evaluate(() => {
    const box = document.createElement('div');
    box.id = 'pa-probe';
    box.style.cssText = 'position:fixed;left:16px;top:140px;z-index:50;display:flex;flex-direction:column;gap:4px;background:var(--surface)';
    box.innerHTML = '<button id="pa-target">PA probe target</button><button id="pa-accept">Accept</button>'
      + '<div data-testid="agent-proposal"><button id="pa-card-accept">Accept</button><button id="pa-card-other">Card details</button></div>'
      + '<button id="pa-skip" data-pa-skip>PA skipped control</button><button id="pa-save">PA save view</button>';
    window.__paClicks = {};
    box.addEventListener('click', (e) => { const id = e.target.id; if (id) window.__paClicks[id] = (window.__paClicks[id] || 0) + 1; });
    document.body.appendChild(box);
  });
  return { ctx, pg, errors };
}
const openDoIt = async (pg) => {
  if (!(await pg.isVisible(T('agent-drawer')))) await pg.click(T('agent-fab'));
  await pg.waitForSelector(T('pa-mode'));
  await pg.click(T('pa-mode-doit'));
  await pg.waitForSelector(T('pa-panel'));
};
const runGoal = async (pg, goal) => { await pg.fill(T('pa-goal'), goal); await pg.click(T('pa-run')); };
const clicks = (pg) => pg.evaluate(() => ({ ...window.__paClicks }));
const noOverflow = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);

console.log('desktop 1440x900');
{
  const { ctx, pg, errors } = await session({ width: 1440, height: 900 });
  await openDoIt(pg);
  ok(await pg.getAttribute(T('pa-mode-doit'), 'aria-pressed') === 'true', 'Do it switch is pressed');
  ok(!(await pg.isVisible(T('agent-drawer') + ' .ag-input, ' + T('agent-drawer') + ' textarea')), 'the chat is swapped for the Do it panel');

  // run 1: probe target, then the fake model asks for Accept
  await runGoal(pg, 'press accept');
  await pg.waitForSelector(T('ai-cursor'), { state: 'attached' });
  const target = await pg.locator('#pa-target').boundingBox();
  let cur = null;
  for (let i = 0; i < 30 && !cur; i++) {
    const tf = await pg.getAttribute(T('ai-cursor'), 'style');
    const m = /translate\((\d+)px,\s*(\d+)px\)/.exec(tf || '');
    if (m && Math.abs(+m[2] - (target.y + target.height / 2)) <= 2) cur = { x: +m[1], y: +m[2] };
    else await pg.waitForTimeout(50);
  }
  ok(!!cur && cur.x >= target.x && cur.x <= target.x + target.width, 'the AI cursor moved onto the probe target (' + JSON.stringify(cur) + ')');
  await pg.waitForSelector(T('pa-steps') + ' [data-kind="ask"]', { timeout: 15000 });
  const c1 = await clicks(pg);
  ok(c1['pa-target'] === 1, 'the probe target was clicked once');
  ok(!c1['pa-accept'] && !c1['pa-card-accept'], 'Accept was never clicked (bare and in a proposal card)');
  const seen = await pg.evaluate(() => window.__paSeen.flatMap((s) => s.elements.map((e) => e.name)));
  ok(!seen.some((n) => /^accept$/i.test(n)), 'no Accept control was ever shown to the model');
  ok(!seen.includes('Card details') && !seen.includes('PA skipped control'), 'proposal cards and data-pa-skip controls are not listed');
  ok(!seen.some((n) => /^(undo|redo|apply|level|optimi[sz]e|commit|import|delete|publish|send)\b/i.test(n)), 'no schedule-write control was listed');
  const steps1 = await pg.locator(T('pa-steps') + ' li').allInnerTexts();
  ok(steps1.some((t) => /PA probe target/.test(t)), 'the step list shows the click');
  ok(await pg.isVisible(T('pa-run')), 'run 1 ended (Do it button back)');

  // run 2: a write-like click waits for Allow / Stop; Stop refuses it
  await runGoal(pg, 'save the view');
  await pg.waitForSelector(T('pa-confirm'), { timeout: 15000 });
  ok((await pg.innerText(T('pa-confirm'))).includes('PA save view'), 'the confirm names the control');
  await pg.click(T('pa-deny'));
  await pg.waitForSelector(T('pa-steps') + ' [data-kind="stop"]');
  ok(!(await clicks(pg))['pa-save'], 'Stop at the confirm: the write-like control was not clicked');

  // run 3: Stop ends a running loop
  await runGoal(pg, 'wait forever');
  await pg.waitForSelector(T('pa-stop'));
  await pg.waitForTimeout(400);
  await pg.click(T('pa-stop'));
  await pg.waitForSelector(T('pa-run'), { timeout: 5000 });
  const n0 = await pg.evaluate(() => window.__paSeen.length);
  await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__paSeen.length) === n0, 'after Stop no further model step is asked');
  const last = await pg.locator(T('pa-steps') + ' li').last().innerText();
  ok(/Stopped/.test(last), 'Stop ends the run ("' + last + '")');
  const gone = await pg.evaluate(() => document.querySelector('.ai-cursor')?.classList.contains('gone'));
  ok(gone === true, 'the cursor hides when the run ends');

  // layout: the panel sits inside the drawer, nothing overflows
  const d = await pg.locator(T('agent-drawer')).boundingBox(), p = await pg.locator(T('pa-panel')).boundingBox();
  ok(p.x >= d.x - 1 && p.x + p.width <= d.x + d.width + 1, 'the Do it panel fits in the drawer');
  ok(await noOverflow(pg), 'no horizontal overflow at 1440');
  // back to Ask
  await pg.click(T('pa-mode-ask'));
  ok(!(await pg.isVisible(T('pa-panel'))), 'Ask brings the chat back');
  ok(errors.length === 0, '0 page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

console.log('phone 390x844');
{
  const { ctx, pg, errors } = await session({ width: 390, height: 844 });
  if (await pg.isVisible(T('agent-fab'))) {
    await openDoIt(pg);
    const p = await pg.locator(T('pa-panel')).boundingBox();
    ok(p.x >= 0 && p.x + p.width <= 390 + 1, 'the Do it panel fits the phone width');
    const g = await pg.locator(T('pa-goal')).boundingBox(), r = await pg.locator(T('pa-run')).boundingBox();
    ok(g.x + g.width <= r.x + 0.5, 'goal box and Do it button do not overlap');
    ok(await noOverflow(pg), 'no horizontal overflow at 390');
  } else ok(true, 'no agent button on the phone shell (skip)');
  ok(errors.length === 0, '0 page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

console.log('Settings > Capabilities: Do it on/off');
{
  const { ctx, pg, errors } = await session({ width: 1440, height: 900 });
  const openCapabilities = async () => {
    await pg.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'capabilities' } })));
    await pg.locator(T('settings-nav-capabilities') + '[aria-current="page"]').waitFor({ timeout: 20000 });
    await pg.waitForSelector(T('settings-pa-doit'), { timeout: 20000 });
  };
  await openCapabilities();
  ok(await pg.getAttribute(T('settings-pa-doit'), 'aria-checked') === 'true', 'Settings shows Do it on by default');
  await pg.click(T('settings-pa-doit'));
  ok(await pg.getAttribute(T('settings-pa-doit'), 'aria-checked') === 'false', 'the switch turns off');
  ok(await pg.evaluate(() => localStorage.getItem('solv.pageAgent')) === '0', 'off is stored in solv.pageAgent');
  ok(await noOverflow(pg), 'no horizontal overflow on Settings > Capabilities');
  await pg.goto(BASE + '/#tab=home', { waitUntil: 'load' });
  await pg.waitForSelector(T('agent-fab'), { timeout: 60000 });
  await pg.click(T('agent-fab'));
  await pg.waitForSelector(T('agent-drawer'));
  ok(!(await pg.isVisible(T('pa-mode'))), 'turned off in Settings: no Ask | Do it switch in the drawer');
  await openCapabilities();
  await pg.click(T('settings-pa-doit'));
  await pg.goto(BASE + '/#tab=home', { waitUntil: 'load' });
  await pg.waitForSelector(T('agent-fab'), { timeout: 60000 });
  ok(await pg.evaluate(() => localStorage.getItem('solv.pageAgent')) === '1', 'on again is stored');
  if (!(await pg.isVisible(T('agent-drawer')))) await pg.click(T('agent-fab'));
  await pg.waitForSelector(T('pa-mode'), { timeout: 10000 }).catch(() => {});
  ok(await pg.isVisible(T('pa-mode')), 'turned back on: the switch is back');
  ok(errors.length === 0, '0 page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

await browser.close();
console.log(fails ? `FAIL page agent UI: ${fails} failed` : 'PASS page agent UI');
process.exit(fails ? 1 : 0);
