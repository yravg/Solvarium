// test:motion-ui: util/motion.js in the real app (exit copies of removed layers, sliding tab underline) on synthetic elements.
// Usage: node scripts/test-motion-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();

async function open(opts = {}, force = true) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 }, ...opts });
  await ctx.addInitScript((f) => {
    try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* opaque origin */ }
    if (f) document.addEventListener('DOMContentLoaded', () => document.documentElement.setAttribute('data-motion', 'on'));
  }, force);
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop');
  return { ctx, pg, errors };
}

// a modal in a fixed backdrop, as most dialogs here are built; removing the backdrop is what React does on close
const mountModal = (pg) => pg.evaluate(() => {
  const back = document.createElement('div');
  back.id = 'mo-back'; back.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.3);z-index:900';
  back.innerHTML = '<div role="dialog" aria-modal="true" data-testid="mo-dlg" style="background:#fff;padding:20px"><button id="mo-ok">OK</button></div>';
  document.body.appendChild(back);
});
const unmount = (pg) => pg.evaluate(async () => {
  document.getElementById('mo-back').remove();
  await Promise.resolve(); // the MutationObserver callback runs first (queued earlier), before any paint
  const g = document.querySelector('[data-mo-exit]');
  return g && { kind: g.dataset.moExit, hidden: g.getAttribute('aria-hidden'), inert: g.inert, ids: g.querySelectorAll('[id],[data-testid],[role="dialog"]').length + (g.id ? 1 : 0), anim: getComputedStyle(g).animationName, child: getComputedStyle(g.firstElementChild).animationName };
});

{
  const { ctx, pg, errors } = await open();
  await mountModal(pg);
  await pg.waitForTimeout(350);
  const g = await unmount(pg);
  ok(g && g.kind === 'overlay', 'closing a modal leaves an exit copy of its backdrop (' + (g && g.kind) + ')');
  ok(g && g.hidden === 'true' && g.inert, 'the copy is aria-hidden and inert');
  ok(g && g.ids === 0, 'the copy carries no id, data-testid or dialog role');
  ok(g && g.anim === 'mo-fade' && g.child === 'mo-dialog', 'backdrop fades, panel zooms out (' + (g && g.anim + ' / ' + g.child) + ')');
  ok(await pg.getByRole('dialog').count() === 0 && await pg.getByTestId('mo-dlg').count() === 0, 'role and test-id queries no longer find the closed dialog');
  await pg.waitForTimeout(400);
  ok(await pg.locator('[data-mo-exit]').count() === 0, 'the copy is gone after the exit');

  // a removed element in the page flow gets no copy (nothing may shift)
  const flow = await pg.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'menu'); d.textContent = 'x'; document.body.appendChild(d); d.remove(); return document.querySelectorAll('[data-mo-exit]').length; });
  ok(flow === 0, 'a static menu in the page flow is removed at once');

  // tab ink
  await pg.evaluate(() => {
    const l = document.createElement('div');
    l.setAttribute('role', 'tablist'); l.id = 'mo-tabs'; l.style.cssText = 'position:fixed;left:40px;top:300px;display:flex;gap:10px;z-index:900;background:#fff';
    l.innerHTML = '<button role="tab" aria-selected="true" style="width:80px">One</button><button role="tab" aria-selected="false" style="width:120px">Two</button>';
    document.body.appendChild(l);
  });
  await pg.waitForTimeout(100);
  const ink = () => pg.evaluate(() => { const l = document.getElementById('mo-tabs'), i = l.querySelector(':scope > .mo-tab-ink'); if (!i) return null; const r = i.getBoundingClientRect(), t = l.children[1].getBoundingClientRect(); return { w: Math.round(r.width), x: Math.round(r.left - l.getBoundingClientRect().left), h: Math.round(r.height), hidden: i.getAttribute('aria-hidden'), below: Math.round(r.bottom - l.querySelector('[aria-selected="true"]').getBoundingClientRect().bottom), tr: getComputedStyle(i).transitionProperty, x2: Math.round(t.left - l.getBoundingClientRect().left) }; });
  const a = await ink();
  ok(a && a.w === 80 && a.x === 0 && a.h === 2 && a.hidden === 'true', 'the tablist gets one aria-hidden 2 px underline under the selected tab (' + JSON.stringify(a) + ')');
  ok(a && a.below === 0, 'the underline sits on the bottom edge of the tab');
  ok(a && /translate/.test(a.tr) && /width/.test(a.tr), 'translate and width transition, so it slides');
  await pg.evaluate(() => { const [x, y] = document.querySelectorAll('#mo-tabs [role="tab"]'); x.setAttribute('aria-selected', 'false'); y.setAttribute('aria-selected', 'true'); });
  await pg.waitForTimeout(80);
  const mid = await ink();
  ok(mid && mid.x > 0 && mid.x < mid.x2, 'half way it is between the two tabs (x ' + (mid && mid.x) + ' of ' + (mid && mid.x2) + ')');
  await pg.waitForTimeout(450);
  const b = await ink();
  ok(b && b.w === 120 && b.x === b.x2, 'it ends under the newly selected tab (' + JSON.stringify(b) + ')');
  ok(await pg.locator('#mo-tabs .mo-tab-ink').count() === 1, 'still one underline');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

{
  // under WebDriver without the flag (every other UI suite) and under reduced motion: the DOM stays exactly what React renders
  for (const [label, opts, force] of [['WebDriver', {}, false], ['reduced motion', { reducedMotion: 'reduce' }, true]]) {
    const { ctx, pg } = await open(opts, force);
    await mountModal(pg);
    const g = await unmount(pg);
    await pg.evaluate(() => { const l = document.createElement('div'); l.setAttribute('role', 'tablist'); l.id = 'mo-tabs'; l.innerHTML = '<button role="tab" aria-selected="true">One</button>'; document.body.appendChild(l); });
    await pg.waitForTimeout(100);
    const inkN = await pg.locator('.mo-tab-ink').count();
    if (label === 'WebDriver') ok(!g && inkN === 0, label + ': no exit copy and no underline');
    else ok(!g, label + ': no exit copy (no exit keyframes exist)');
    await ctx.close();
  }
}

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
