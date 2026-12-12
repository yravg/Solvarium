// Simple mode in a real browser on the Riverside Depot demo, at 1440 and 1024 wide: the Simple | Full switch and Ctrl+Shift+M, chat width,
// tabs, Open in Full, references panel, Take over / Hand back, and Skedy's levelling proposal (Now <-> Levelled tab, Reject, Apply, Undo).
//   SOLV_API_URL=http://127.0.0.1:9 npx vite --port 33071 --strictPort ; UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const WIDTHS = [1440, 1024];
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen !== undefined && !c ? ' - ' + JSON.stringify(seen) : ''}`); if (c) pass++; else fail++; };
const rect = (pg, id) => pg.$eval(T(id), e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const fits = (pg) => pg.evaluate(() => ({ ok: document.documentElement.scrollWidth <= window.innerWidth + 2 && document.body.scrollWidth <= window.innerWidth + 2, sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
const apart = (a, b) => a.r <= b.x + 1 || b.r <= a.x + 1 || a.b <= b.y + 1 || b.b <= a.y + 1;
const finishText = (pg) => pg.$eval(T('gantt-foot'), e => (e.textContent.match(/finish\s+(\d{1,2}-[A-Za-z]{3}-\d{2})/) || [])[1] || e.textContent).catch(() => '');
const pressed = (pg, id) => pg.getAttribute(T(id), 'aria-pressed');

async function level(pg) {
  await pg.fill(T('simple-input'), 'level resources');
  await pg.click(T('simple-send'));
  await pg.waitForSelector(T('simple-compare'), { timeout: 30000 });
}

const browser = await chromium.launch();
try {
  for (const w of WIDTHS) {
    const tag = w + 'px';
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); localStorage.setItem('airl.ws.F207.mode', JSON.stringify('simple')); } catch { /* none */ } }); // a user who stored #37's old per-window choice
    const pg = await ctx.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
    await pg.goto(BASE + '#tab=gantt', { waitUntil: 'load' });
    await pg.waitForSelector(T('simple-switch'), { timeout: 40000 });
    await pg.waitForTimeout(800);

    // Full is today's app with the switch right after the Mode button
    check(!(await pg.$(T('simple-root'))) && !!(await pg.$(T('level-airl'))) && !!(await pg.$(T('hdr-mode'))), tag + ' starts in Full with its own header');
    const mode = await rect(pg, 'hdr-mode'), sw = await rect(pg, 'simple-switch');
    check(sw.x >= mode.r - 1 && Math.abs((sw.y + sw.h / 2) - (mode.y + mode.h / 2)) < 6, tag + ' switch sits right after Mode in the top bar', { mode, sw });
    check(await pg.getAttribute(T('simple-switch-full'), 'aria-checked') === 'true', tag + ' Full is checked');
    check((await fits(pg)).ok, tag + ' Full has no horizontal overflow', await fits(pg));

    // Ctrl+Shift+M into Simple
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    await pg.waitForSelector(T('gantt-foot-info'), { timeout: 20000 });
    check(await pg.getAttribute(T('simple-switch-simple'), 'aria-checked') === 'true', tag + ' Ctrl+Shift+M opens Simple');
    check(/Riverside/.test(await pg.textContent(T('simple-project'))), tag + ' demo project is Riverside Depot', await pg.textContent(T('simple-project')));
    const chat = await rect(pg, 'simple-chat'), work = await rect(pg, 'simple-work');
    check(Math.round(chat.w) === (w <= 1024 ? 300 : 360), tag + ' chat is ' + (w <= 1024 ? 300 : 360) + ' px wide', chat.w);
    check(chat.x < 1 && apart(chat, work) && work.x >= chat.r - 1, tag + ' chat left, tabs right, no overlap', { chat, work });
    const ids = await pg.$$eval('[data-testid^="simple-tab-btn-"]', (e) => e.map(x => x.dataset.testid.replace('simple-tab-btn-', '')));
    check(ids.join() === 'gantt,res,reports', tag + ' default tabs Gantt, Resources, Reports', ids);
    check(await pg.getAttribute(T('simple-tab-btn-gantt'), 'aria-selected') === 'true' && await pressed(pg, 'gantt-mode-act') === 'true', tag + ' Gantt tab shows the activity Gantt');
    check(!(await pg.$(T('level-airl'))) && !(await pg.$(T('ws-host'))), tag + ' Full chrome is tucked away');
    check((await fits(pg)).ok, tag + ' Simple has no horizontal overflow', await fits(pg));
    const strip = await pg.$eval(T('simple-tabs'), e => ({ sw: e.scrollWidth, cw: e.clientWidth }));
    check(strip.sw <= strip.cw + 2, tag + ' tab strip fits', strip);

    // tabs: switch view, open a new one, close it
    await pg.click(T('simple-tab-btn-res'));
    await pg.waitForFunction(() => document.querySelector('[data-testid="gantt-mode-res"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
    check(true, tag + ' Resources tab shows the resource Gantt');
    await pg.click(T('simple-tab-new'));
    await pg.click(T('simple-open-dash'));
    await pg.waitForSelector(T('simple-tab-btn-dash'));
    check(await pg.getAttribute(T('simple-tab-btn-dash'), 'aria-selected') === 'true' && await pg.getAttribute(T('simple-view'), 'data-kind') === 'dash', tag + ' + opens a Dashboard tab and shows it');
    await pg.click(T('simple-tab-close-dash'));
    check(!(await pg.$(T('simple-tab-btn-dash'))) && await pg.getAttribute(T('simple-tab-btn-res'), 'aria-selected') === 'true', tag + ' closing it returns to Resources');

    // Open in Full lands on the same view; the switch brings Simple back
    await pg.click(T('simple-open-full'));
    await pg.waitForSelector(T('level-airl'), { timeout: 20000 });
    await pg.waitForFunction(() => document.querySelector('[data-testid="gantt-mode-res"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 }).catch(() => {});
    check(!(await pg.$(T('simple-root'))) && await pressed(pg, 'gantt-mode-res') === 'true', tag + ' Open in Full shows the resource Gantt in Full');
    await pg.click(T('simple-switch-simple'));
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    check(await pg.getAttribute(T('simple-tab-btn-res'), 'aria-selected') === 'true', tag + ' back in Simple on the same tab');
    await pg.click(T('simple-tab-btn-gantt'));
    await pg.waitForFunction(() => document.querySelector('[data-testid="gantt-mode-act"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
    const finish0 = await finishText(pg);

    // Skedy proposes levelling: the Now <-> Levelled tab opens next to the others, with both schedules
    await level(pg);
    const ids2 = await pg.$$eval('[data-testid^="simple-tab-btn-"]', (e) => e.map(x => x.dataset.testid.replace('simple-tab-btn-', '')));
    check(ids2.join() === 'gantt,res,reports,compare' && await pg.getAttribute(T('simple-tab-btn-compare'), 'aria-selected') === 'true', tag + ' Now <-> Levelled opens next to the others', ids2);
    const nNow = await pg.$$eval(T('simple-plan-now-row'), e => e.length), nLev = await pg.$$eval(T('simple-plan-lev-row'), e => e.length);
    const pa = await rect(pg, 'simple-plan-now'), pb = await rect(pg, 'simple-plan-lev');
    check(nNow > 5 && nNow === nLev && pb.x > pa.r - 1 && Math.abs(pa.y - pb.y) < 2, tag + ' both schedules side by side', { nNow, nLev, pa, pb });
    const span = await pg.textContent(T('simple-compare-span'));
    check(/→/.test(span), tag + ' duration before and after: ' + span.replace(/\s+/g, ' '));
    check(!!(await pg.$(T('simple-hold-agent'))), tag + ' Skedy is shown acting in the tab');
    await pg.click(T('simple-take-over'));
    check(!!(await pg.$(T('simple-hold-user'))) && !!(await pg.$(T('simple-hand-back'))), tag + ' Take over gives control to the user');
    await pg.click(T('simple-hand-back'));
    check(!!(await pg.$(T('simple-hold-agent'))), tag + ' Hand back returns it to Skedy');

    // a source chip opens and closes the references panel
    const chips = await pg.$$(T('simple-sources'));
    if (chips.length) {
      await chips[chips.length - 1].click();
      await pg.waitForSelector(T('simple-refs'));
      const refs = await rect(pg, 'simple-refs'), work2 = await rect(pg, 'simple-work');
      check(apart(refs, work2) && refs.x >= work2.r - 1 && (await fits(pg)).ok, tag + ' references panel opens on the right, no overflow', { refs, work2 });
      await pg.click(T('simple-refs-close'));
      check(!(await pg.$(T('simple-refs'))), tag + ' references panel closes');
    } else check(false, tag + ' the proposal answer carries a source chip');

    // Reject closes the tab, nothing changes
    await pg.click(T('simple-reject'));
    await pg.waitForSelector(T('simple-tab-btn-compare'), { state: 'detached' });
    await pg.click(T('simple-tab-btn-gantt'));
    await pg.waitForSelector(T('gantt-foot-info'));
    check(await finishText(pg) === finish0 && !(await pg.$(T('simple-undo'))), tag + ' Reject closes the tab and the finish stays ' + finish0, await finishText(pg));

    // Apply closes the tab, the Gantt shows the levelled plan and an Undo button
    await level(pg);
    await pg.click(T('simple-apply'));
    await pg.waitForSelector(T('simple-tab-btn-compare'), { state: 'detached' });
    await pg.waitForSelector(T('simple-undo'), { timeout: 10000 });
    await pg.waitForSelector(T('gantt-foot-info'));
    const finish1 = await finishText(pg);
    check(await pg.getAttribute(T('simple-tab-btn-gantt'), 'aria-selected') === 'true' && finish1 !== finish0, tag + ' Apply closes the tab, Gantt shows finish ' + finish1, { finish0, finish1 });
    await pg.click(T('simple-undo'));
    await pg.waitForFunction((f) => (document.querySelector('[data-testid="gantt-foot"]')?.textContent || '').includes(f), finish0, { timeout: 10000 }).catch(() => {});
    check(await finishText(pg) === finish0 && !(await pg.$(T('simple-undo'))), tag + ' Undo restores finish ' + finish0, await finishText(pg));

    // the proposal tab in Full is screen F208
    await level(pg);
    await pg.click(T('simple-open-full'));
    await pg.waitForSelector(T('f208'), { timeout: 20000 });
    check(!(await pg.$(T('simple-root'))) && !!(await pg.$(T('simple-apply'))), tag + ' Open in Full on Now <-> Levelled opens window F208 with Apply / Reject');
    check((await fits(pg)).ok, tag + ' Full with F208 has no horizontal overflow', await fits(pg));
    await pg.click(T('simple-reject'));
    await pg.waitForSelector(T('f208'), { state: 'detached', timeout: 5000 }).catch(() => {});
    check(!(await pg.$(T('f208'))), tag + ' Reject in F208 closes the F208 window');
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    check(!(await pg.$(T('simple-tab-btn-compare'))), tag + ' Reject in F208 also closes the Simple tab');

    // the choice is remembered across a reload
    await pg.reload({ waitUntil: 'load' });
    await pg.waitForSelector(T('simple-root'), { timeout: 40000 });
    check(true, tag + ' Simple is remembered after reload');
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('level-airl'), { timeout: 20000 });
    check(!(await pg.$(T('simple-root'))), tag + ' Ctrl+Shift+M returns to Full');

    // #37 Pipeline, option B: one app-wide switch. Simple = a tab; Full = a normal workspace window (no own switch, no overlay)
    const switches = () => pg.evaluate(() => ({ app: document.querySelectorAll('[data-testid="simple-switch"]').length, own: document.querySelectorAll('[data-testid^="f207-mode"], .f207-overlay, [data-testid="f207-placeholder"]').length }));
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    await pg.click(T('simple-tab-new'));
    await pg.click(T('simple-open-pipeline'));
    await pg.waitForSelector(T('f207'), { state: 'attached', timeout: 60000 });
    await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="f207-card"]').length > 5, null, { timeout: 30000 });
    const pe = await pg.evaluate(() => ({ inView: !!document.querySelector('[data-testid="simple-view"] [data-testid="f207"]'), cards: document.querySelectorAll('[data-testid^="f207-card"]').length }));
    const sw1 = await switches();
    check(pe.inView && pe.cards > 5 && sw1.app === 1 && sw1.own === 0, tag + ' Simple: Pipeline tab with ' + pe.cards + ' cards, exactly one Simple | Full switch', { pe, sw1 });
    const pv = await rect(pg, 'simple-view'), pr = await rect(pg, 'f207');
    check(pr.x >= pv.x - 1 && pr.r <= pv.r + 1 && (await fits(pg)).ok, tag + ' Pipeline fits inside the tab, no overflow', { pv, pr });
    await pg.click(T('simple-open-full'));
    await pg.waitForSelector(T('ws-host'), { state: 'attached', timeout: 30000 });
    await pg.waitForFunction(() => !document.querySelector('[data-testid="simple-root"]') && document.querySelector('[data-testid^="ws-win-F207"]') && document.querySelectorAll('[data-testid^="f207-card"]').length > 5, null, { timeout: 30000 });
    const key = await pg.$eval('[data-testid^="ws-win-F207"]', e => e.dataset.testid.slice('ws-win-'.length));
    const win = () => pg.$eval(T('ws-win-' + key), e => ({ mode: e.dataset.mode, title: e.textContent.slice(0, 80), x: e.getBoundingClientRect().x, y: e.getBoundingClientRect().y, w: e.getBoundingClientRect().width }));
    const w0 = await win(), sw2 = await switches();
    check(await pg.evaluate(() => localStorage.getItem('airl.ws.F207.mode')) === null, tag + ' the old stored per-window mode is removed');
    check(sw2.app === 1 && sw2.own === 0 && /F207/.test(w0.title) && !!(await pg.$(T('ws-fav-star-' + key))), tag + ' Full: Pipeline is a workspace window titled F207 with a favourite star, exactly one switch', { w0, sw2 });
    await pg.waitForFunction(() => /(^|[#&])r=F207\b/.test(location.hash), null, { timeout: 5000 }).catch(() => {});
    check(/(^|[#&])r=F207\b/.test(await pg.evaluate(() => location.hash)), tag + ' the link carries r=F207', await pg.evaluate(() => location.hash));
    if (w0.mode !== 'float') { await pg.click(T('ws-float-' + key)); await pg.waitForFunction((k) => document.querySelector('[data-testid="ws-win-' + k + '"]')?.dataset.mode === 'float', key, { timeout: 5000 }); }
    await pg.waitForFunction((k) => { const e = document.querySelector('[data-testid="ws-win-' + k + '"]'); return e && !e.getAnimations({ subtree: false }).some(x => x.playState === 'running'); }, key, { timeout: 5000 }).catch(() => {});
    await pg.waitForTimeout(400); // the float enter motion scales the frame in (motion.css)
    const w1 = await win();
    const bar = await pg.$eval(T('ws-win-' + key), e => { const t = e.querySelector('.ws-title'); const r = t.getBoundingClientRect(); for (let x = r.right - 4; x > r.x; x -= 4) { if (document.elementFromPoint(x, r.y + r.height / 2) === t) return { x, y: r.y + r.height / 2 }; } return null; }); // an empty spot of the title bar, not a tab or button
    await pg.mouse.move(bar.x, bar.y); await pg.mouse.down(); await pg.mouse.move(bar.x - 60, bar.y + 40, { steps: 8 }); await pg.mouse.up();
    const w2 = await win();
    check(w1.mode === 'float' && w2.mode === 'float' && Math.abs((w2.x - w1.x) + 60) <= 8 && Math.abs((w2.y - w1.y) - 40) <= 8 && Math.round(w2.w) === Math.round(w1.w) && !!(await pg.$(T('ws-grip-e-' + key))), tag + ' it floats, drags by about -60/+40 px (drag threshold) and has resize grips', { w1, w2 });
    const grip = await pg.$eval(T('ws-grip-e-' + key), e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 200) }; });
    await pg.mouse.move(grip.x, grip.y); await pg.mouse.down(); await pg.mouse.move(grip.x - 80, grip.y, { steps: 8 }); await pg.mouse.up();
    const w3 = await win();
    check(Math.abs((w2.w - w3.w) - 80) <= 8, tag + ' it resizes about 80 px narrower', { w2: w2.w, w3: w3.w });
    await pg.click(T('ws-dock-' + key));
    await pg.click(T('ws-dockto-' + key + '-right'));
    await pg.waitForFunction((k) => document.querySelector('[data-testid="ws-win-' + k + '"]')?.dataset.mode === 'dock', key, { timeout: 5000 }).catch(() => {});
    const w4 = await win();
    check(w4.mode === 'dock' && (await fits(pg)).ok, tag + ' it docks to the right, no overflow', w4);
    await pg.click(T('ws-close-' + key));
    await pg.waitForSelector(T('ws-win-' + key), { state: 'detached', timeout: 5000 });
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    await pg.click(T('simple-tab-close-pipeline'));
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('level-airl'), { timeout: 20000 });

    // #37 Pipeline (F207) together with the app-wide switch
    const openPl = () => pg.evaluate(() => window.dispatchEvent(new CustomEvent('airl-ws-open', { detail: { id: 'F207' } })));
    await pg.waitForSelector(T('ws-host'), { state: 'attached', timeout: 30000 });
    await openPl();
    await pg.waitForSelector(T('f207'), { state: 'attached', timeout: 60000 });
    await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="f207-card"]').length > 5, null, { timeout: 30000 });
    const pl = () => pg.evaluate(() => ({ overlay: !!document.querySelector('.f207-overlay'), simple: !!document.querySelector('[data-testid="simple-root"]'), cards: document.querySelectorAll('[data-testid^="f207-card"]').length }));
    const p0 = await pl();
    check(!p0.simple && !p0.overlay && p0.cards > 5 && (await fits(pg)).ok, tag + ' Pipeline F207 opens in Full with ' + p0.cards + ' cards, no overflow', p0);
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    const p1 = await pl();
    check(p1.simple && !p1.overlay, tag + ' Ctrl+Shift+M from the Pipeline goes to app Simple, no overlay left', p1);
    await openPl();
    await pg.waitForSelector(T('f207'), { state: 'attached', timeout: 30000 });
    await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="f207-card"]').length > 5, null, { timeout: 30000 });
    const p2 = await pl();
    check(!p2.simple && p2.cards > 5, tag + ' opening the Pipeline from app Simple shows it in Full', p2);
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-root'), { timeout: 20000 });
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('level-airl'), { timeout: 20000 });

    check(errs.length === 0, tag + ' 0 page errors', errs);
    await ctx.close();
  }
} catch (e) {
  check(false, 'flow ran to the end', String(e && e.message || e).slice(0, 1500));
} finally {
  await browser.close();
}
console.log(fail ? fail + ' failed, ' + pass + ' passed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);
